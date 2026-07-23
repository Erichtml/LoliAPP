#define LOG_MODULE "SystemManager"

#include "SystemManager.h"

#include "SystemManagerCommand.h"
#include "SystemManagerCore.h"
#include "JQuickContext.h"
#include "PageContext.h"
#include "loli_log.h"
#include "looper/FunctionalTask.h"

#include <algorithm>
#include <atomic>
#include <chrono>
#include <condition_variable>
#include <cctype>
#include <cerrno>
#include <csignal>
#include <cstdio>
#include <cstring>
#include <dirent.h>
#include <fcntl.h>
#include <fstream>
#include <functional>
#include <glob.h>
#include <limits.h>
#include <map>
#include <memory>
#include <mutex>
#include <poll.h>
#include <set>
#include <sstream>
#include <string>
#include <sys/resource.h>
#include <sys/stat.h>
#include <sys/syscall.h>
#include <sys/types.h>
#include <sys/wait.h>
#include <thread>
#include <unistd.h>
#include <unordered_map>
#include <utility>
#include <vector>

namespace {

using Bson = JQUTIL_NS::Bson;
using Clock = std::chrono::steady_clock;

constexpr const char* kCalculatorAppId = "8001687764241341";
constexpr const char* kSettingsPage = "tools_settings";
constexpr const char* kLegacySettingsPage = "tools_settings_legacy";
constexpr const char* kPackagePolicyPath = "/etc/miniapp/resources/local_packages.json";
constexpr int kMemoryCacheMs = 10000;
constexpr int kLowModeCloseDelayMs = 250;
constexpr int kExitCalculatorDelayMs = 250;
constexpr size_t kMaxCommandOutput = 4 * 1024 * 1024;

bool isSystemSettingsPage(JSContext* context) {
    return PageContext::Instance().IsCurrentPage(context, kSettingsPage) ||
           PageContext::Instance().IsCurrentPage(context, kLegacySettingsPage);
}

#ifndef SYS_pidfd_send_signal
#define SYS_pidfd_send_signal 424
#endif
#ifndef SYS_pidfd_open
#define SYS_pidfd_open 434
#endif

class ScopedFd {
public:
    explicit ScopedFd(int fd = -1) : fd_(fd) {}
    ~ScopedFd() {
        if (fd_ >= 0) close(fd_);
    }
    ScopedFd(const ScopedFd&) = delete;
    ScopedFd& operator=(const ScopedFd&) = delete;
    int get() const { return fd_; }

private:
    int fd_;
};

int openPidFd(int pid) {
    const int fd = static_cast<int>(syscall(SYS_pidfd_open, pid, 0U));
    if (fd >= 0) fcntl(fd, F_SETFD, FD_CLOEXEC);
    return fd;
}

int sendPidFdSignal(int pidFd, int signal) {
    return static_cast<int>(syscall(SYS_pidfd_send_signal, pidFd, signal, nullptr, 0U));
}

using CommandResult = system_manager::CapturedCommandResult;

struct PackageInfo {
    std::string name;
    bool isSystem = false;
};

struct PackagePolicy {
    bool valid = false;
    std::map<std::string, PackageInfo> packages;
    std::string error;
};

struct MemoryCacheSnapshot {
    std::vector<system_manager::AppMemory> apps;
    int64_t ageMs = -1;
    bool available = false;
    std::string error;
};

struct ProcessMemoryCache {
    std::mutex mutex;
    bool initialized = false;
    bool available = false;
    bool hasSuccess = false;
    Clock::time_point sampledAt;
    Clock::time_point successAt;
    std::vector<system_manager::AppMemory> apps;
    std::string error;
};

ProcessMemoryCache& processMemoryCache() {
    static ProcessMemoryCache cache;
    return cache;
}

struct ProcessView {
    system_manager::ProcessStat stat;
    std::string executable;
    std::string commandLine;
    double cpuPercent = -1.0;
    int64_t rssBytes = 0;
    bool canTerminate = false;
};

struct PreviousProcessSample {
    uint64_t startTime = 0;
    uint64_t processTicks = 0;
    uint64_t systemTicks = 0;
};

struct ModeState {
    std::mutex mutex;
    std::string mode = "balanced";
    system_manager::PowerModeConfig config;
    bool visible = true;
    uint64_t visibilityGeneration = 0;
    bool partial = false;
    bool governorApplied = false;
    bool niceApplied = false;
    bool cleanerActive = false;
    bool systemPolicyValid = false;
    std::string systemPolicyError;
    bool appScanAvailable = false;
    std::string appScanError;
    std::string message = "Balanced mode";
};

std::string trim(std::string value) {
    while (!value.empty() && std::isspace(static_cast<unsigned char>(value.front()))) value.erase(value.begin());
    while (!value.empty() && std::isspace(static_cast<unsigned char>(value.back()))) value.pop_back();
    return value;
}

bool isValidAppId(const std::string& appId) {
    return appId.size() == 16 &&
           std::all_of(appId.begin(), appId.end(), [](unsigned char ch) { return ch >= '0' && ch <= '9'; });
}

bool readWholeFile(const std::string& path, std::string& output, size_t maxBytes = 2 * 1024 * 1024) {
    std::ifstream file(path, std::ios::binary);
    if (!file.is_open()) return false;
    output.clear();
    char buffer[4096];
    while (file.good()) {
        file.read(buffer, sizeof(buffer));
        const std::streamsize count = file.gcount();
        if (count <= 0) break;
        if (output.size() + static_cast<size_t>(count) > maxBytes) return false;
        output.append(buffer, static_cast<size_t>(count));
    }
    return !file.bad();
}

bool readFirstLine(const std::string& path, std::string& output) {
    std::ifstream file(path);
    if (!file.is_open() || !std::getline(file, output)) return false;
    output = trim(output);
    return true;
}

bool writeTextFile(const std::string& path, const std::string& value) {
    const int fd = open(path.c_str(), O_WRONLY | O_CLOEXEC);
    if (fd < 0) return false;
    const char* data = value.data();
    size_t remaining = value.size();
    bool ok = true;
    while (remaining > 0) {
        const ssize_t written = write(fd, data, remaining);
        if (written < 0) {
            if (errno == EINTR) continue;
            ok = false;
            break;
        }
        data += written;
        remaining -= static_cast<size_t>(written);
    }
    close(fd);
    return ok;
}

bool atomicWriteFile(const std::string& path, const std::string& contents) {
    if (path.empty()) return false;
    const std::string tempPath = path + ".tmp." + std::to_string(getpid());
    const int fd = open(tempPath.c_str(), O_WRONLY | O_CREAT | O_TRUNC | O_CLOEXEC, 0600);
    if (fd < 0) return false;

    const char* data = contents.data();
    size_t remaining = contents.size();
    bool ok = true;
    while (remaining > 0) {
        const ssize_t written = write(fd, data, remaining);
        if (written < 0) {
            if (errno == EINTR) continue;
            ok = false;
            break;
        }
        data += written;
        remaining -= static_cast<size_t>(written);
    }
    if (ok && fsync(fd) != 0) ok = false;
    if (close(fd) != 0) ok = false;
    if (ok && rename(tempPath.c_str(), path.c_str()) != 0) ok = false;
    if (!ok) unlink(tempPath.c_str());
    return ok;
}

std::vector<std::string> discoverGovernorPaths() {
    glob_t matches = {};
    std::vector<std::string> paths;
    if (glob("/sys/devices/system/cpu/cpufreq/policy*/scaling_governor", 0, nullptr, &matches) == 0) {
        for (size_t i = 0; i < matches.gl_pathc; ++i) {
            const std::string path = matches.gl_pathv[i];
            if (system_manager::isAllowedGovernorPath(path)) paths.push_back(path);
        }
    }
    globfree(&matches);
    std::sort(paths.begin(), paths.end());
    paths.erase(std::unique(paths.begin(), paths.end()), paths.end());
    return paths;
}

std::string baseName(const std::string& path) {
    const size_t slash = path.find_last_of('/');
    return slash == std::string::npos ? path : path.substr(slash + 1);
}

bool readLink(const std::string& path, std::string& output) {
    char buffer[PATH_MAX + 1];
    const ssize_t count = readlink(path.c_str(), buffer, PATH_MAX);
    if (count < 0) return false;
    buffer[count] = '\0';
    output.assign(buffer, static_cast<size_t>(count));
    return true;
}

bool readProcessStat(int pid, system_manager::ProcessStat& stat) {
    std::string line;
    return readFirstLine("/proc/" + std::to_string(pid) + "/stat", line) &&
           system_manager::parseProcessStatLine(line, stat) && stat.pid == pid;
}

std::string readCommandLine(int pid, const std::string& fallback) {
    std::string command;
    if (!readWholeFile("/proc/" + std::to_string(pid) + "/cmdline", command, 64 * 1024) || command.empty()) {
        return fallback;
    }
    for (char& ch : command) {
        if (ch == '\0' || (static_cast<unsigned char>(ch) < 32 && ch != '\t')) ch = ' ';
    }
    return trim(command);
}

int64_t readPssBytes(int pid) {
    std::ifstream file("/proc/" + std::to_string(pid) + "/smaps_rollup");
    if (!file.is_open()) return -1;
    std::string line;
    while (std::getline(file, line)) {
        if (line.compare(0, 4, "Pss:") != 0) continue;
        std::istringstream stream(line.substr(4));
        uint64_t kilobytes = 0;
        if (stream >> kilobytes) return static_cast<int64_t>(kilobytes * 1024ULL);
    }
    return -1;
}

std::string processStateName(char state) {
    switch (state) {
        case 'R': return "running";
        case 'S': return "sleeping";
        case 'D': return "disk-sleep";
        case 'T':
        case 't': return "stopped";
        case 'Z': return "zombie";
        case 'I': return "idle";
        default: return "unknown";
    }
}

bool parentChainBelongsToHost(const system_manager::ProcessStat& process, int hostPid) {
    int parent = process.parentPid;
    std::set<int> visited;
    for (int depth = 0; depth < 64; ++depth) {
        if (parent == hostPid) return true;
        if (parent <= 1 || parent == process.pid || !visited.insert(parent).second) return false;
        system_manager::ProcessStat parentStat;
        if (!readProcessStat(parent, parentStat)) return false;
        parent = parentStat.parentPid;
    }
    return false;
}

bool validateHelperProcess(int pid,
                           uint64_t expectedStartTime,
                           int hostPid,
                           ProcessView* view,
                           std::string& error) {
    if (pid <= 1 || pid == hostPid) {
        error = "Protected process";
        return false;
    }
    system_manager::ProcessStat stat;
    if (!readProcessStat(pid, stat)) {
        error = "Process no longer exists";
        return false;
    }
    std::string executable;
    if (!readLink("/proc/" + std::to_string(pid) + "/exe", executable)) {
        error = "Cannot verify process executable";
        return false;
    }
    const system_manager::HelperIdentity identity = {
        stat.pid,
        stat.startTime,
        stat.name,
        baseName(executable),
        parentChainBelongsToHost(stat, hostPid)
    };
    switch (system_manager::validateHelperIdentity(identity, pid, expectedStartTime, hostPid)) {
        case system_manager::HelperIdentityValidation::Valid:
            break;
        case system_manager::HelperIdentityValidation::ProtectedProcess:
            error = "Protected process";
            return false;
        case system_manager::HelperIdentityValidation::StartTimeMismatch:
            error = "Process token expired";
            return false;
        case system_manager::HelperIdentityValidation::NameNotAllowed:
        case system_manager::HelperIdentityValidation::ExecutableMismatch:
            error = "Process is not in the helper allowlist";
            return false;
        case system_manager::HelperIdentityValidation::ParentChainMismatch:
            error = "Process does not belong to the miniapp host";
            return false;
    }
    if (view) {
        view->stat = stat;
        view->executable = executable;
        view->commandLine = readCommandLine(pid, stat.name);
        view->canTerminate = true;
    }
    return true;
}

bool validateFalconHostProcess(int pid,
                               uint64_t expectedStartTime,
                               int hostPid,
                               ProcessView* view,
                               std::string& code,
                               std::string& error) {
    system_manager::ProcessStat stat;
    if (!readProcessStat(pid, stat)) {
        code = "PROCESS_CHANGED";
        error = "Falcon host no longer exists";
        return false;
    }
    std::string executable;
    if (!readLink("/proc/" + std::to_string(pid) + "/exe", executable)) {
        code = "PROCESS_REJECTED";
        error = "Cannot verify Falcon host executable";
        return false;
    }
    const system_manager::HostProcessIdentity identity = {
        stat.pid,
        stat.startTime,
        stat.name,
        baseName(executable)
    };
    switch (system_manager::validateHostIdentity(identity, pid, expectedStartTime, hostPid)) {
        case system_manager::HostIdentityValidation::Valid:
            break;
        case system_manager::HostIdentityValidation::StartTimeMismatch:
            code = "PROCESS_CHANGED";
            error = "Falcon host token expired";
            return false;
        case system_manager::HostIdentityValidation::ProtectedProcess:
        case system_manager::HostIdentityValidation::NotHostProcess:
            code = "PROCESS_REJECTED";
            error = "Target is not the current Falcon host";
            return false;
        case system_manager::HostIdentityValidation::ExecutableMismatch:
            code = "PROCESS_REJECTED";
            error = "Target executable is not the Falcon host";
            return false;
    }
    if (view) {
        view->stat = stat;
        view->executable = executable;
        view->commandLine = readCommandLine(pid, stat.name);
    }
    return true;
}

bool readSystemCpu(system_manager::CpuTicks& ticks) {
    std::ifstream file("/proc/stat");
    std::string line;
    return file.is_open() && std::getline(file, line) && system_manager::parseCpuStatLine(line, ticks);
}

void readSystemMemory(uint64_t& totalBytes, uint64_t& availableBytes) {
    totalBytes = 0;
    availableBytes = 0;
    std::ifstream file("/proc/meminfo");
    std::string key;
    uint64_t value = 0;
    std::string unit;
    uint64_t freeBytes = 0;
    uint64_t buffersBytes = 0;
    uint64_t cachedBytes = 0;
    while (file >> key >> value >> unit) {
        const uint64_t bytes = value * 1024ULL;
        if (key == "MemTotal:") totalBytes = bytes;
        else if (key == "MemAvailable:") availableBytes = bytes;
        else if (key == "MemFree:") freeBytes = bytes;
        else if (key == "Buffers:") buffersBytes = bytes;
        else if (key == "Cached:") cachedBytes = bytes;
    }
    if (availableBytes == 0) availableBytes = freeBytes + buffersBytes + cachedBytes;
}

void readBattery(int& level, std::string& status) {
    static const char* directories[] = {
        "/sys/devices/platform/ff200000.i2c/i2c-0/0-0020/rk817-battery/power_supply/battery",
        "/sys/class/power_supply/battery",
        "/sys/class/power_supply/BAT0",
        "/sys/class/power_supply/maxfg"
    };
    level = -1;
    status.clear();
    for (const char* directory : directories) {
        std::string capacity;
        if (!readFirstLine(std::string(directory) + "/capacity", capacity)) continue;
        errno = 0;
        char* end = nullptr;
        const long parsed = std::strtol(capacity.c_str(), &end, 10);
        if (errno != 0 || !end || *end != '\0') continue;
        level = std::max(0L, std::min(100L, parsed));
        readFirstLine(std::string(directory) + "/status", status);
        return;
    }
}

CommandResult runMemoryAppCommand() {
    const char* executable = nullptr;
    for (const char* candidate : {"/usr/bin/miniapp_cli", "/bin/miniapp_cli"}) {
        if (access(candidate, X_OK) == 0) {
            executable = candidate;
            break;
        }
    }
    if (!executable) {
        CommandResult result;
        result.error = "miniapp_cli is unavailable";
        return result;
    }
    CommandResult result = system_manager::runCapturedCommand(
        executable, {"memoryApp"}, 4000, kMaxCommandOutput);

    if (result.timedOut) {
        result.error = "miniapp_cli memoryApp timed out";
    } else if (result.exitCode != 0 && result.error.empty()) {
        result.error = "miniapp_cli memoryApp failed";
    }
    return result;
}

PackagePolicy loadPackagePolicy() {
    PackagePolicy policy;
    std::string json;
    if (!readWholeFile(kPackagePolicyPath, json)) {
        policy.error = "Cannot read system app policy";
        return policy;
    }
    std::string parseError;
    const Bson root = Bson::parse(json, parseError);
    if (!parseError.empty() || !root.is_object() || !root["PackageList"].is_array()) {
        policy.error = "Invalid system app policy";
        return policy;
    }

    const auto& packages = root["PackageList"].array_items();
    std::vector<system_manager::PackagePolicyEntry> entries;
    entries.reserve(packages.size());
    for (const Bson& item : packages) {
        if (!item.is_object() || !item["id"].is_string() || !item["SystemApp"].is_bool()) {
            policy.error = "Unsupported system app policy schema";
            return policy;
        }
        const std::string appId = item["id"].string_value();
        PackageInfo package;
        package.name = item["Name"].is_string() ? item["Name"].string_value() : appId;
        package.isSystem = item["SystemApp"].bool_value();
        entries.push_back({appId, package.name, package.isSystem});
        policy.packages[appId] = package;
    }
    switch (system_manager::validatePackagePolicyEntries(entries)) {
        case system_manager::PackagePolicyValidation::Valid:
            break;
        case system_manager::PackagePolicyValidation::Empty:
            policy.error = "System app policy is empty";
            return policy;
        case system_manager::PackagePolicyValidation::NoSystemApps:
            policy.error = "System app policy contains no protected apps";
            return policy;
        case system_manager::PackagePolicyValidation::InvalidAppId:
        case system_manager::PackagePolicyValidation::DuplicateAppId:
            policy.error = "Invalid app id in system app policy";
            return policy;
    }
    policy.valid = true;
    return policy;
}

Bson resultObject(bool ok, const std::string& code, const std::string& message) {
    Bson::object result;
    result["ok"] = ok;
    result["code"] = code;
    result["message"] = message;
    return Bson(result);
}

Bson::object resultMap(bool ok, const std::string& code, const std::string& message) {
    Bson::object result;
    result["ok"] = ok;
    result["code"] = code;
    result["message"] = message;
    return result;
}

bool postMainTask(std::function<void()> task, int delayMs = 0) {
    JQuick::sp<JQuick::Looper> looper = JQuick::Looper::getMainLooper();
    if (!looper.get()) return false;
    JQuick::sp<JQuick::Handler> handler = new JQuick::Handler(looper);
    return handler->postDelayed(new JQuick::std::FunctionalTask(std::move(task)), delayMs);
}

bool postCloseApp(const std::string& appId, int delayMs = 0) {
    return postMainTask([appId]() {
        LOG_I("Closing Falcon app %s", appId.c_str());
        JQuick::closeAppForce(appId, true);
    }, delayMs);
}

bool spawnFixedPowerCommand(const std::string& executable) {
    sync();
    const bool reboot = executable == "/sbin/reboot";
    const char* path = reboot ? "/sbin/reboot" : "/sbin/poweroff";
    const char* name = reboot ? "reboot" : "poweroff";
    const pid_t first = fork();
    if (first < 0) return false;
    if (first == 0) {
        const pid_t second = fork();
        if (second < 0) _exit(126);
        if (second > 0) _exit(0);
        setsid();
        execl(path, name, static_cast<char*>(nullptr));
        _exit(127);
    }
    int status = 0;
    while (waitpid(first, &status, 0) < 0 && errno == EINTR) {}
    return WIFEXITED(status) && WEXITSTATUS(status) == 0;
}

}  // namespace

class SystemManagerBridge::Impl {
public:
    static std::shared_ptr<Impl> acquire() {
        static system_manager::ProcessSingletonRegistry<Impl> registry;
        return registry.acquire([]() { return std::shared_ptr<Impl>(new Impl()); });
    }

    Impl()
        : state_(std::make_shared<ModeState>()),
          dataDir_(JQuick::getDataDir(kCalculatorAppId)) {
        configPath_ = dataDir_.empty()
            ? std::string()
            : dataDir_ + (dataDir_.back() == '/' ? "" : "/") + "power_mode.conf";
        initializeMode();
    }

    ~Impl() {
        system_manager::PowerModeConfig config;
        bool wasHigh = false;
        {
            std::lock_guard<std::mutex> lock(state_->mutex);
            wasHigh = state_->mode == "high";
            config = state_->config;
            if (wasHigh) state_->mode = "balanced";
        }
        stopCleaner();
        if (wasHigh) restoreBaseline(config);
    }

    Bson getSnapshot(bool includeTasks, const std::string& sort) {
        uint64_t memoryTotal = 0;
        uint64_t memoryAvailable = 0;
        readSystemMemory(memoryTotal, memoryAvailable);
        int batteryLevel = -1;
        std::string batteryStatus;
        readBattery(batteryLevel, batteryStatus);

        system_manager::CpuTicks currentCpu;
        const bool cpuAvailable = readSystemCpu(currentCpu);
        double systemCpuPercent = -1.0;
        std::vector<ProcessView> processes;
        ProcessView hostProcess;
        bool haveHost = false;
        const int hostPid = getpid();

        {
            std::lock_guard<std::mutex> lock(sampleMutex_);
            if (cpuAvailable && havePreviousCpu_) {
                const uint64_t currentBusy = currentCpu.total - currentCpu.idle;
                const uint64_t previousBusy = previousCpu_.total - previousCpu_.idle;
                systemCpuPercent = system_manager::calculateCpuPercent(
                    currentBusy, previousBusy, currentCpu.total, previousCpu_.total);
            }

            std::vector<int> pids;
            if (includeTasks) {
                DIR* directory = opendir("/proc");
                if (directory) {
                    while (dirent* entry = readdir(directory)) {
                        const char* name = entry->d_name;
                        if (!name[0] || !std::all_of(name, name + std::strlen(name),
                                                    [](unsigned char ch) { return ch >= '0' && ch <= '9'; })) {
                            continue;
                        }
                        errno = 0;
                        char* end = nullptr;
                        const long value = std::strtol(name, &end, 10);
                        if (errno == 0 && end && *end == '\0' && value > 0 && value <= INT_MAX) {
                            pids.push_back(static_cast<int>(value));
                        }
                    }
                    closedir(directory);
                }
            } else {
                pids.push_back(hostPid);
            }

            std::set<int> seen;
            for (int pid : pids) {
                system_manager::ProcessStat stat;
                if (!readProcessStat(pid, stat)) continue;
                seen.insert(pid);
                ProcessView process;
                process.stat = stat;
                process.rssBytes = std::max<int64_t>(0, stat.rssPages) * static_cast<int64_t>(pageSize_);
                process.commandLine = readCommandLine(pid, stat.name);

                const auto previous = previousProcesses_.find(pid);
                if (cpuAvailable && previous != previousProcesses_.end() &&
                    previous->second.startTime == stat.startTime) {
                    process.cpuPercent = system_manager::calculateCpuPercent(
                        stat.cpuTicks,
                        previous->second.processTicks,
                        currentCpu.total,
                        previous->second.systemTicks);
                }
                if (cpuAvailable) {
                    previousProcesses_[pid] = {stat.startTime, stat.cpuTicks, currentCpu.total};
                }

                std::string helperError;
                process.canTerminate = includeTasks &&
                    system_manager::isAllowedHelperName(stat.name) &&
                    validateHelperProcess(pid, stat.startTime, hostPid, nullptr, helperError);
                if (pid == hostPid) {
                    hostProcess = process;
                    haveHost = true;
                }
                if (includeTasks) processes.push_back(std::move(process));
            }
            if (includeTasks) {
                for (auto it = previousProcesses_.begin(); it != previousProcesses_.end();) {
                    if (seen.find(it->first) == seen.end()) it = previousProcesses_.erase(it);
                    else ++it;
                }
            }
            if (cpuAvailable) {
                previousCpu_ = currentCpu;
                havePreviousCpu_ = true;
            }
        }

        if (includeTasks) {
            std::stable_sort(processes.begin(), processes.end(), [&sort](const ProcessView& left, const ProcessView& right) {
                if (sort == "memory") {
                    if (left.rssBytes != right.rssBytes) return left.rssBytes > right.rssBytes;
                } else {
                    if (left.cpuPercent != right.cpuPercent) return left.cpuPercent > right.cpuPercent;
                }
                return left.stat.pid < right.stat.pid;
            });
        }

        Bson::array processItems;
        if (includeTasks) {
            for (const ProcessView& process : processes) {
                const bool isFalconHost = process.stat.pid == hostPid;
                Bson::object item;
                item["token"] = system_manager::makeProcessToken(process.stat.pid, process.stat.startTime);
                item["pid"] = process.stat.pid;
                item["name"] = process.stat.name;
                item["commandLine"] = process.commandLine;
                item["state"] = processStateName(process.stat.state);
                item["cpuPercent"] = process.cpuPercent;
                item["rssBytes"] = static_cast<double>(process.rssBytes);
                item["threadCount"] = process.stat.threadCount;
                item["nice"] = process.stat.nice;
                item["canTerminate"] = process.canTerminate;
                item["isFalconHost"] = isFalconHost;
                item["canManagePriority"] = isFalconHost;
                item["canExitCalculator"] = isFalconHost;
                processItems.push_back(Bson(item));
            }
        }

        std::string topAppId;
        try {
            topAppId = JQuick::getTopApp();
        } catch (...) {
            topAppId.clear();
        }

        MemoryCacheSnapshot memoryApps;
        PackagePolicy policy;
        Bson::array appItems;
        if (includeTasks) {
            memoryApps = refreshMemoryApps();
            policy = loadPackagePolicy();
            for (const auto& app : memoryApps.apps) {
                const bool isCalculator = app.appId == kCalculatorAppId;
                const auto known = policy.packages.find(app.appId);
                const bool isSystem = known != policy.packages.end() && known->second.isSystem;
                std::string name = known != policy.packages.end() ? known->second.name : app.appId;
                if (isCalculator) name = "计算器";

                Bson::object item;
                item["appId"] = app.appId;
                item["name"] = name;
                item["state"] = app.appId == topAppId ? "foreground" : "background";
                item["isSystem"] = isSystem;
                item["isCalculator"] = isCalculator;
                item["componentBytes"] = static_cast<double>(app.componentBytes);
                item["memoryAgeMs"] = static_cast<double>(memoryApps.ageMs);
                item["canClose"] = policy.valid && !isSystem && !isCalculator;
                item["cpuShared"] = true;
                item["memoryEstimated"] = true;
                appItems.push_back(Bson(item));
            }
        }

        std::string governor;
        const auto governorPaths = discoverGovernorPaths();
        if (!governorPaths.empty()) readFirstLine(governorPaths.front(), governor);

        Bson::object system;
        system["cpuPercent"] = systemCpuPercent;
        system["memoryTotal"] = static_cast<double>(memoryTotal);
        system["memoryAvailable"] = static_cast<double>(memoryAvailable);
        system["batteryLevel"] = batteryLevel;
        system["batteryStatus"] = batteryStatus;

        Bson::object falcon;
        falcon["pid"] = hostPid;
        falcon["cpuPercent"] = haveHost ? hostProcess.cpuPercent : -1.0;
        falcon["rssBytes"] = static_cast<double>(haveHost ? hostProcess.rssBytes : 0);
        falcon["pssBytes"] = static_cast<double>(readPssBytes(hostPid));
        falcon["threadCount"] = haveHost ? hostProcess.stat.threadCount : 0;
        falcon["nice"] = haveHost ? hostProcess.stat.nice : 0;
        falcon["governor"] = governor;
        falcon["topAppId"] = topAppId;

        Bson::object response = resultMap(true, "OK", "Snapshot ready");
        response["system"] = Bson(system);
        response["falcon"] = Bson(falcon);
        response["apps"] = Bson(appItems);
        response["processes"] = Bson(processItems);
        appendModeState(response);
        if (!cpuAvailable) {
            response["ok"] = false;
            response["code"] = "PROC_UNAVAILABLE";
            response["message"] = "Cannot read /proc/stat";
        } else if (includeTasks && (!memoryApps.available || !policy.valid)) {
            response["code"] = "PARTIAL";
            response["message"] = !memoryApps.available ? memoryApps.error : policy.error;
        }
        return Bson(response);
    }

    Bson setPowerMode(const std::string& mode) {
        std::lock_guard<std::mutex> operationLock(modeOperationMutex_);
        return setPowerModeLocked(mode);
    }

    Bson setPowerModeLocked(const std::string& mode) {
        if (mode != "high" && mode != "balanced" && mode != "low") {
            return resultObject(false, "INVALID_MODE", "Expected high, balanced, or low");
        }

        std::string currentMode;
        system_manager::PowerModeConfig previousConfig;
        {
            std::lock_guard<std::mutex> lock(state_->mutex);
            currentMode = state_->mode;
            previousConfig = state_->config;
        }
        const bool hasPendingRestore = currentMode != "high" && previousConfig.baselineValid;
        if (mode == currentMode && !hasPendingRestore) {
            if (mode == "high") startCleaner();
            Bson::object response = resultMap(true, "UNCHANGED", "Power mode is already active");
            appendModeState(response);
            return Bson(response);
        }

        bool partial = false;
        std::string message;
        if (mode == "high") {
            const PackagePolicy policy = loadPackagePolicy();
            if (!policy.valid) {
                Bson::object response = resultMap(false, "SYSTEM_POLICY_UNAVAILABLE", policy.error);
                appendModeState(response);
                return Bson(response);
            }

            system_manager::PowerModeConfig config = previousConfig;
            config.mode = "high";
            if (!config.baselineValid) {
                errno = 0;
                const int originalNice = getpriority(PRIO_PROCESS, getpid());
                if (errno != 0) {
                    Bson::object response = resultMap(false, "BASELINE_UNAVAILABLE", "Cannot read process priority");
                    appendModeState(response);
                    return Bson(response);
                }
                config.baselineValid = true;
                config.baselineNice = originalNice;
                config.baselineGovernors.clear();
                for (const std::string& path : discoverGovernorPaths()) {
                    std::string governor;
                    if (readFirstLine(path, governor)) config.baselineGovernors.push_back({path, governor});
                }
            }

            if (!persistConfig(config)) {
                Bson::object response = resultMap(
                    false, "PERSIST_FAILED", "High mode was not enabled because its baseline could not be saved");
                appendModeState(response);
                return Bson(response);
            }
            {
                std::lock_guard<std::mutex> lock(state_->mutex);
                state_->mode = "high";
                state_->config = config;
                state_->partial = false;
                state_->governorApplied = false;
                state_->niceApplied = false;
                state_->systemPolicyValid = true;
                state_->systemPolicyError.clear();
                state_->appScanAvailable = false;
                state_->appScanError = "Falcon app scan has not completed";
                state_->message = "Applying high mode";
            }

            int governorSuccess = 0;
            for (const auto& governor : config.baselineGovernors) {
                if (writeTextFile(governor.first, "performance")) ++governorSuccess;
            }
            const bool governorApplied = !config.baselineGovernors.empty() &&
                                         governorSuccess == static_cast<int>(config.baselineGovernors.size());
            const bool niceApplied = setpriority(PRIO_PROCESS, getpid(), -19) == 0;
            partial = !governorApplied || !niceApplied;
            message = partial ? "High mode enabled with partial system tuning" : "High mode enabled";

            {
                std::lock_guard<std::mutex> lock(state_->mutex);
                state_->mode = "high";
                state_->config = config;
                state_->partial = partial;
                state_->governorApplied = governorApplied;
                state_->niceApplied = niceApplied;
                state_->systemPolicyValid = true;
                state_->systemPolicyError.clear();
                state_->message = message;
            }
            startCleaner();
        } else {
            const bool needsRestore = previousConfig.baselineValid;
            system_manager::PowerModeConfig pendingConfig;
            if (needsRestore) pendingConfig = previousConfig;
            pendingConfig.mode = mode;
            if (!persistConfig(pendingConfig)) {
                Bson::object response = resultMap(
                    false, "PERSIST_FAILED", "Power mode was not changed because its recovery state could not be saved");
                appendModeState(response);
                return Bson(response);
            }
            {
                std::lock_guard<std::mutex> lock(state_->mutex);
                state_->mode = mode;
                state_->config = pendingConfig;
            }
            stopCleaner();
            bool restored = true;
            if (needsRestore) restored = restoreBaseline(pendingConfig);

            system_manager::PowerModeConfig config = pendingConfig;
            bool recoveryStateCleared = !needsRestore;
            if (restored && needsRestore) {
                system_manager::PowerModeConfig cleanConfig;
                cleanConfig.mode = mode;
                if (persistConfig(cleanConfig)) {
                    config = cleanConfig;
                    recoveryStateCleared = true;
                }
            }
            partial = !restored;
            message = mode == "low" ? "Low mode enabled" : "Balanced mode enabled";
            if (!restored) message += "; some baseline settings could not be restored";
            if (restored && !recoveryStateCleared) {
                partial = true;
                message += "; restored settings are still marked for recovery because cleanup could not be saved";
            }
            {
                std::lock_guard<std::mutex> lock(state_->mutex);
                state_->mode = mode;
                state_->config = config;
                state_->partial = partial;
                state_->governorApplied = false;
                state_->niceApplied = false;
                state_->systemPolicyValid = false;
                state_->systemPolicyError.clear();
                state_->appScanAvailable = false;
                state_->appScanError.clear();
                state_->message = message;
            }
        }

        Bson::object response = resultMap(true, partial ? "PARTIAL" : "OK", message);
        appendModeState(response);
        return Bson(response);
    }

    Bson notifyVisibility(const std::string& visibility) {
        if (visibility != "foreground" && visibility != "background") {
            return resultObject(false, "INVALID_VISIBILITY", "Expected foreground or background");
        }
        uint64_t generation = 0;
        bool shouldClose = false;
        {
            std::lock_guard<std::mutex> lock(state_->mutex);
            state_->visible = visibility == "foreground";
            generation = ++state_->visibilityGeneration;
            shouldClose = !state_->visible && state_->mode == "low";
        }
        if (!shouldClose) {
            return resultObject(true, "OK", "Visibility updated");
        }

        const std::weak_ptr<ModeState> weakState(state_);
        const bool scheduled = postMainTask([weakState, generation]() {
            const std::shared_ptr<ModeState> state = weakState.lock();
            if (!state) return;
            {
                std::lock_guard<std::mutex> lock(state->mutex);
                if (state->visibilityGeneration != generation || state->visible || state->mode != "low") return;
            }
            LOG_I("Low mode background timeout reached; closing calculator");
            JQuick::closeAppForce(kCalculatorAppId, true);
        }, kLowModeCloseDelayMs);
        return resultObject(scheduled,
                            scheduled ? "SCHEDULED" : "MAIN_LOOPER_UNAVAILABLE",
                            scheduled ? "Background shutdown scheduled" : "Cannot schedule background shutdown");
    }

    Bson requestAction(const std::string& action, const Bson& target) {
        if (action == "close-app") return closeApp(target);
        if (action == "terminate-helper") return terminateHelper(target);
        if (action == "exit-calculator") return exitCalculator(target);
        if (action == "set-priority") return setHostPriority(target);
        if (action == "reboot" || action == "poweroff") return schedulePowerAction(action);
        return resultObject(false, "INVALID_ACTION", "Unknown SystemManager action");
    }

private:
    void initializeMode() {
        std::string contents;
        const bool fileAvailable = !configPath_.empty() &&
            readWholeFile(configPath_, contents, 64 * 1024);
        bool loaded = false;
        system_manager::PowerModeConfig config =
            system_manager::parsePowerModeConfigOrBalanced(contents, fileAvailable, loaded);
        bool fallbackPersisted = true;
        if (!loaded) {
            fallbackPersisted = persistConfig(config);
        }

        if (config.mode == "high") {
            const PackagePolicy policy = loadPackagePolicy();
            if (!config.baselineValid || !policy.valid) {
                system_manager::PowerModeConfig pendingConfig = config;
                pendingConfig.mode = "balanced";
                const bool pendingPersisted = persistConfig(pendingConfig);
                const bool restored = restoreBaseline(config);
                bool cleared = false;
                if (restored) {
                    const system_manager::PowerModeConfig cleanConfig;
                    if (persistConfig(cleanConfig)) {
                        pendingConfig = cleanConfig;
                        cleared = true;
                    }
                }
                config = pendingConfig;
                std::lock_guard<std::mutex> lock(state_->mutex);
                state_->mode = "balanced";
                state_->config = config;
                state_->partial = !restored || !pendingPersisted || (restored && !cleared);
                state_->systemPolicyValid = policy.valid;
                state_->systemPolicyError = policy.valid ? std::string() : policy.error;
                state_->message = policy.valid
                    ? "Invalid high-mode recovery state; balanced mode was restored"
                    : "High mode was refused because the system app policy is unavailable";
                if (!restored) state_->message += "; baseline recovery remains pending";
                return;
            } else {
                int governorSuccess = 0;
                const auto currentPaths = discoverGovernorPaths();
                const std::set<std::string> currentPathSet(currentPaths.begin(), currentPaths.end());
                for (const auto& governor : config.baselineGovernors) {
                    if (currentPathSet.find(governor.first) != currentPathSet.end() &&
                        writeTextFile(governor.first, "performance")) {
                        ++governorSuccess;
                    }
                }
                const bool governorApplied = !config.baselineGovernors.empty() &&
                    governorSuccess == static_cast<int>(config.baselineGovernors.size());
                const bool niceApplied = setpriority(PRIO_PROCESS, getpid(), -19) == 0;
                {
                    std::lock_guard<std::mutex> lock(state_->mutex);
                    state_->mode = "high";
                    state_->config = config;
                    state_->partial = !governorApplied || !niceApplied;
                    state_->governorApplied = governorApplied;
                    state_->niceApplied = niceApplied;
                    state_->systemPolicyValid = true;
                    state_->systemPolicyError.clear();
                    state_->appScanAvailable = false;
                    state_->appScanError = "Falcon app scan has not completed";
                    state_->message = state_->partial ? "Restored high mode with partial system tuning" : "Restored high mode";
                }
                startCleaner();
                return;
            }
        }

        bool restored = true;
        bool recoveryStateCleared = !config.baselineValid;
        if (config.baselineValid) {
            restored = restoreBaseline(config);
            if (restored) {
                system_manager::PowerModeConfig cleanConfig;
                cleanConfig.mode = config.mode;
                if (persistConfig(cleanConfig)) {
                    config = cleanConfig;
                    recoveryStateCleared = true;
                }
            }
        }

        {
            std::lock_guard<std::mutex> lock(state_->mutex);
            state_->mode = config.mode == "low" ? "low" : "balanced";
            state_->config = config;
            state_->partial = !fallbackPersisted || !restored || !recoveryStateCleared;
            state_->appScanAvailable = false;
            state_->appScanError.clear();
            state_->message = state_->mode == "low" ? "Low mode" : "Balanced mode";
            if (!restored) state_->message += "; baseline recovery remains pending";
            else if (!recoveryStateCleared) state_->message += "; recovery cleanup remains pending";
            else if (!fallbackPersisted) state_->message += "; fallback config could not be saved";
        }
    }

    bool persistConfig(const system_manager::PowerModeConfig& config) const {
        if (configPath_.empty()) {
            LOG_W("Power mode data directory is unavailable");
            return false;
        }
        const bool ok = atomicWriteFile(configPath_, system_manager::serializePowerModeConfig(config));
        if (!ok) {
            LOG_W("Cannot persist power mode config to %s", configPath_.c_str());
        }
        return ok;
    }

    bool restoreBaseline(const system_manager::PowerModeConfig& config) const {
        if (!config.baselineValid) return false;
        bool ok = setpriority(PRIO_PROCESS, getpid(), config.baselineNice) == 0;
        const auto currentPaths = discoverGovernorPaths();
        const std::set<std::string> currentPathSet(currentPaths.begin(), currentPaths.end());
        for (const auto& governor : config.baselineGovernors) {
            if (currentPathSet.find(governor.first) == currentPathSet.end() ||
                !writeTextFile(governor.first, governor.second)) {
                ok = false;
            }
        }
        return ok;
    }

    MemoryCacheSnapshot refreshMemoryApps() {
        ProcessMemoryCache& cache = processMemoryCache();
        std::lock_guard<std::mutex> lock(cache.mutex);
        const auto now = Clock::now();
        if (cache.initialized) {
            const int64_t age =
                std::chrono::duration_cast<std::chrono::milliseconds>(now - cache.sampledAt).count();
            if (!system_manager::isMemoryRefreshDue(true, age, kMemoryCacheMs)) {
                const int64_t memoryAge = cache.hasSuccess
                    ? std::chrono::duration_cast<std::chrono::milliseconds>(now - cache.successAt).count()
                    : -1;
                return {cache.apps, memoryAge, cache.available, cache.error};
            }
        }

        const CommandResult command = runMemoryAppCommand();
        cache.sampledAt = Clock::now();
        cache.initialized = true;
        if (command.exitCode == 0 && !command.timedOut) {
            cache.apps = system_manager::parseMemoryAppOutput(command.output);
            cache.available = true;
            cache.error.clear();
            cache.hasSuccess = true;
            cache.successAt = cache.sampledAt;
        } else {
            cache.available = false;
            cache.error = command.error.empty() ? "Cannot read Falcon app memory" : command.error;
        }
        const int64_t memoryAge = cache.hasSuccess
            ? std::chrono::duration_cast<std::chrono::milliseconds>(cache.sampledAt - cache.successAt).count()
            : -1;
        return {cache.apps, memoryAge, cache.available, cache.error};
    }

    void startCleaner() {
        std::lock_guard<std::mutex> lock(cleanerMutex_);
        if (cleanerThread_.joinable() || appScanThread_.joinable()) return;
        cleanerStop_ = false;
        {
            std::lock_guard<std::mutex> closeLock(highCloseMutex_);
            lastHighClose_.clear();
        }
        cleanerThread_ = std::thread([this]() { cleanerLoop(); });
        appScanThread_ = std::thread([this]() { appScanLoop(); });
    }

    void stopCleaner() {
        {
            std::lock_guard<std::mutex> lock(cleanerMutex_);
            cleanerStop_ = true;
        }
        cleanerCondition_.notify_all();
        if (cleanerThread_.joinable()) cleanerThread_.join();
        if (appScanThread_.joinable()) appScanThread_.join();
        {
            std::lock_guard<std::mutex> closeLock(highCloseMutex_);
            lastHighClose_.clear();
        }
        {
            std::lock_guard<std::mutex> lock(state_->mutex);
            state_->cleanerActive = false;
        }
    }

    bool shouldCloseApp(const std::string& appId, const PackagePolicy& policy) const {
        if (!policy.valid || !isValidAppId(appId) || appId == kCalculatorAppId) return false;
        const auto package = policy.packages.find(appId);
        return package == policy.packages.end() || !package->second.isSystem;
    }

    bool postHighModeClose(const std::string& appId) {
        const std::weak_ptr<ModeState> weakState(state_);
        return postMainTask([weakState, appId]() {
            const std::shared_ptr<ModeState> state = weakState.lock();
            if (!state) return;
            {
                std::lock_guard<std::mutex> lock(state->mutex);
                if (state->mode != "high") return;
            }
            LOG_I("High mode closing Falcon app %s", appId.c_str());
            JQuick::closeAppForce(appId, true);
        });
    }

    bool closeHighModeAppIfDue(const std::string& appId,
                               const PackagePolicy& policy,
                               Clock::time_point now) {
        if (!shouldCloseApp(appId, policy)) return false;
        std::lock_guard<std::mutex> lock(highCloseMutex_);
        const auto previous = lastHighClose_.find(appId);
        if (previous != lastHighClose_.end() && now - previous->second <= std::chrono::seconds(2)) {
            return false;
        }
        if (!postHighModeClose(appId)) return false;
        lastHighClose_[appId] = now;
        return true;
    }

    void updateCleanerPolicyState(const PackagePolicy& policy) {
        std::lock_guard<std::mutex> lock(state_->mutex);
        state_->systemPolicyValid = policy.valid;
        state_->systemPolicyError = policy.valid ? std::string() : policy.error;
    }

    void cleanerLoop() {
        {
            std::lock_guard<std::mutex> lock(state_->mutex);
            state_->cleanerActive = true;
        }
        while (true) {
            {
                std::lock_guard<std::mutex> lock(cleanerMutex_);
                if (cleanerStop_) break;
            }
            std::string mode;
            {
                std::lock_guard<std::mutex> lock(state_->mutex);
                mode = state_->mode;
            }
            if (mode != "high") break;

            const PackagePolicy policy = loadPackagePolicy();
            updateCleanerPolicyState(policy);
            if (policy.valid) {
                std::string topApp;
                try {
                    topApp = JQuick::getTopApp();
                } catch (...) {
                    topApp.clear();
                }
                const auto now = Clock::now();
                closeHighModeAppIfDue(topApp, policy, now);
            }

            std::unique_lock<std::mutex> lock(cleanerMutex_);
            cleanerCondition_.wait_for(lock, std::chrono::seconds(1), [this]() { return cleanerStop_; });
        }
        std::lock_guard<std::mutex> lock(state_->mutex);
        state_->cleanerActive = false;
    }

    void appScanLoop() {
        while (true) {
            {
                std::lock_guard<std::mutex> lock(cleanerMutex_);
                if (cleanerStop_) break;
            }
            {
                std::lock_guard<std::mutex> lock(state_->mutex);
                if (state_->mode != "high") break;
            }

            const PackagePolicy policy = loadPackagePolicy();
            updateCleanerPolicyState(policy);
            if (policy.valid) {
                const MemoryCacheSnapshot apps = refreshMemoryApps();
                {
                    std::lock_guard<std::mutex> stateLock(state_->mutex);
                    state_->appScanAvailable = apps.available;
                    state_->appScanError = apps.available ? std::string() : apps.error;
                }
                if (apps.available) {
                    const auto now = Clock::now();
                    for (const auto& app : apps.apps) {
                        closeHighModeAppIfDue(app.appId, policy, now);
                    }
                }
            }

            std::unique_lock<std::mutex> lock(cleanerMutex_);
            cleanerCondition_.wait_for(
                lock, std::chrono::milliseconds(kMemoryCacheMs), [this]() { return cleanerStop_; });
        }
    }

    void appendModeState(Bson::object& object) const {
        Bson::object detail;
        std::lock_guard<std::mutex> lock(state_->mutex);
        const bool high = state_->mode == "high";
        const bool partial = system_manager::calculatePowerModePartial(
            state_->partial, state_->mode, state_->systemPolicyValid, state_->appScanAvailable);
        std::string message = state_->message;
        if (high && !state_->systemPolicyValid) {
            message = state_->systemPolicyError.empty()
                ? "System app policy is unavailable; high-mode cleanup is paused"
                : state_->systemPolicyError;
        } else if (high && !state_->appScanAvailable) {
            message = state_->appScanError.empty()
                ? "Falcon app scan is unavailable; full high-mode cleanup is paused"
                : state_->appScanError;
        }
        object["powerMode"] = state_->mode;
        detail["partial"] = partial;
        detail["message"] = message;
        detail["governorApplied"] = state_->governorApplied;
        detail["niceApplied"] = state_->niceApplied;
        detail["cleanerActive"] = state_->cleanerActive;
        detail["systemPolicyValid"] = state_->systemPolicyValid;
        detail["systemPolicyError"] = state_->systemPolicyError;
        detail["appScanAvailable"] = state_->appScanAvailable;
        detail["appScanError"] = state_->appScanError;
        detail["lowBackgroundExit"] = state_->mode == "low";
        object["powerModeDetail"] = Bson(detail);
    }

    Bson closeApp(const Bson& target) {
        if (!target.is_object() || !target["appId"].is_string()) {
            return resultObject(false, "INVALID_TARGET", "close-app requires target.appId");
        }
        const std::string appId = target["appId"].string_value();
        if (!isValidAppId(appId)) return resultObject(false, "INVALID_APP_ID", "Invalid app id");
        if (appId == kCalculatorAppId) return resultObject(false, "PROTECTED_APP", "Calculator is protected");
        const PackagePolicy policy = loadPackagePolicy();
        if (!policy.valid) return resultObject(false, "SYSTEM_POLICY_UNAVAILABLE", policy.error);
        const auto package = policy.packages.find(appId);
        if (package != policy.packages.end() && package->second.isSystem) {
            return resultObject(false, "PROTECTED_APP", "System app is protected");
        }
        if (!postCloseApp(appId)) {
            return resultObject(false, "MAIN_LOOPER_UNAVAILABLE", "Cannot schedule app close");
        }
        return resultObject(true, "SCHEDULED", "App close scheduled");
    }

    Bson terminateHelper(const Bson& target) {
        if (!target.is_object() || !target["token"].is_string()) {
            return resultObject(false, "INVALID_TARGET", "terminate-helper requires target.token");
        }
        int pid = -1;
        uint64_t startTime = 0;
        if (!system_manager::parseProcessToken(target["token"].string_value(), pid, startTime)) {
            return resultObject(false, "INVALID_TOKEN", "Invalid process token");
        }
        const int pidFdValue = openPidFd(pid);
        if (pidFdValue < 0) {
            if (errno == ENOSYS || errno == EINVAL) {
                return resultObject(false, "PIDFD_UNAVAILABLE", "Kernel pidfd support is required");
            }
            if (errno == ESRCH) {
                return resultObject(false, "PROCESS_CHANGED", "Process no longer exists");
            }
            return resultObject(false, "PIDFD_OPEN_FAILED", std::strerror(errno));
        }
        ScopedFd pidFd(pidFdValue);
        std::string validationError;
        ProcessView process;
        if (!validateHelperProcess(pid, startTime, getpid(), &process, validationError)) {
            return resultObject(false, "PROCESS_REJECTED", validationError);
        }
        if (sendPidFdSignal(pidFd.get(), SIGTERM) != 0) {
            if (errno == ESRCH) {
                return resultObject(true, "TERMINATED", "Helper process already exited");
            }
            return resultObject(false, "SIGNAL_FAILED", std::strerror(errno));
        }
        struct pollfd waitFd = {pidFd.get(), POLLIN, 0};
        int waitResult = 0;
        do {
            waitResult = poll(&waitFd, 1, 1500);
        } while (waitResult < 0 && errno == EINTR);
        if (waitResult > 0 && (waitFd.revents & (POLLIN | POLLHUP)) != 0) {
            return resultObject(true, "TERMINATED", "Helper process terminated");
        }
        if (waitResult < 0) {
            return resultObject(false, "PIDFD_WAIT_FAILED", std::strerror(errno));
        }
        if (!validateHelperProcess(pid, startTime, getpid(), nullptr, validationError)) {
            if (validationError == "Process no longer exists") {
                return resultObject(true, "TERMINATED", "Helper process terminated");
            }
            return resultObject(false, "PROCESS_CHANGED", validationError);
        }
        if (sendPidFdSignal(pidFd.get(), SIGKILL) != 0) {
            if (errno == ESRCH) {
                return resultObject(true, "TERMINATED", "Helper process terminated");
            }
            return resultObject(false, "SIGNAL_FAILED", std::strerror(errno));
        }
        return resultObject(true, "KILLED", "Helper process force-stopped after timeout");
    }

    Bson exitCalculator(const Bson& target) {
        if (!target.is_object() || !target["token"].is_string()) {
            return resultObject(false, "INVALID_TARGET", "exit-calculator requires target.token");
        }
        int pid = -1;
        uint64_t startTime = 0;
        if (!system_manager::parseProcessToken(target["token"].string_value(), pid, startTime)) {
            return resultObject(false, "INVALID_TOKEN", "Invalid Falcon host token");
        }
        std::string code;
        std::string error;
        if (!validateFalconHostProcess(pid, startTime, getpid(), nullptr, code, error)) {
            return resultObject(false, code, error);
        }
        if (!postCloseApp(kCalculatorAppId, kExitCalculatorDelayMs)) {
            return resultObject(false, "MAIN_LOOPER_UNAVAILABLE", "Cannot schedule calculator exit");
        }
        Bson::object response = resultMap(true, "SCHEDULED", "Calculator exit scheduled");
        response["pid"] = pid;
        return Bson(response);
    }

    Bson setHostPriority(const Bson& target) {
        if (!target.is_object() || !target["token"].is_string() || !target["level"].is_string()) {
            return resultObject(false, "INVALID_TARGET", "set-priority requires target.token and target.level");
        }
        int niceValue = 0;
        const std::string level = target["level"].string_value();
        if (!system_manager::resolvePriorityNice(level, niceValue)) {
            return resultObject(false, "INVALID_PRIORITY", "Priority must be high, normal, or low");
        }
        int pid = -1;
        uint64_t startTime = 0;
        if (!system_manager::parseProcessToken(target["token"].string_value(), pid, startTime)) {
            return resultObject(false, "INVALID_TOKEN", "Invalid Falcon host token");
        }
        std::lock_guard<std::mutex> operationLock(modeOperationMutex_);
        const int hostPid = getpid();
        std::string code;
        std::string error;
        if (!validateFalconHostProcess(pid, startTime, hostPid, nullptr, code, error)) {
            return resultObject(false, code, error);
        }
        if (setpriority(PRIO_PROCESS, hostPid, niceValue) != 0) {
            Bson::object response = resultMap(false, "PRIORITY_CHANGE_FAILED", std::strerror(errno));
            response["requestedNice"] = niceValue;
            return Bson(response);
        }

        system_manager::ProcessStat updated;
        if (!readProcessStat(hostPid, updated) || updated.startTime != startTime) {
            return resultObject(false, "PROCESS_CHANGED", "Falcon host changed after priority update");
        }
        {
            std::lock_guard<std::mutex> lock(state_->mutex);
            if (state_->mode == "high") {
                state_->niceApplied = updated.nice == -19;
                state_->partial = system_manager::calculatePowerModePartial(
                    !state_->governorApplied || !state_->niceApplied,
                    state_->mode,
                    state_->systemPolicyValid,
                    state_->appScanAvailable);
                state_->message = state_->niceApplied
                    ? (state_->partial ? "High mode priority restored; other tuning is partial"
                                       : "High mode priority restored")
                    : "High mode remains active; Falcon priority was manually changed";
            }
        }

        Bson::object response = resultMap(true, "PRIORITY_CHANGED", "Falcon host priority changed");
        response["pid"] = pid;
        response["level"] = level;
        response["nice"] = updated.nice;
        appendModeState(response);
        return Bson(response);
    }

    Bson schedulePowerAction(const std::string& action) {
        const std::string executable = action == "reboot" ? "/sbin/reboot" : "/sbin/poweroff";
        if (access(executable.c_str(), X_OK) != 0) {
            return resultObject(false, "UNSUPPORTED", executable + " is unavailable");
        }
        const bool scheduled = postMainTask([executable]() {
            if (!spawnFixedPowerCommand(executable)) {
                LOG_E("Failed to launch %s", executable.c_str());
            }
        }, 600);
        return resultObject(scheduled,
                            scheduled ? "SCHEDULED" : "MAIN_LOOPER_UNAVAILABLE",
                            scheduled ? action + " scheduled" : "Cannot schedule power action");
    }

    std::shared_ptr<ModeState> state_;
    std::string dataDir_;
    std::string configPath_;
    const long pageSize_ = std::max<long>(1, sysconf(_SC_PAGESIZE));

    std::mutex modeOperationMutex_;

    std::mutex sampleMutex_;
    bool havePreviousCpu_ = false;
    system_manager::CpuTicks previousCpu_;
    std::unordered_map<int, PreviousProcessSample> previousProcesses_;

    std::mutex cleanerMutex_;
    std::condition_variable cleanerCondition_;
    bool cleanerStop_ = false;
    std::thread cleanerThread_;
    std::thread appScanThread_;
    std::mutex highCloseMutex_;
    std::map<std::string, Clock::time_point> lastHighClose_;
};

SystemManagerBridge::SystemManagerBridge(const std::string& ownerAppId, JSContext* ownerContext)
    : ownerAppId_(ownerAppId),
      ownerContext_(ownerContext),
      impl_(ownerAppId_ == kCalculatorAppId && ownerContext_ ? Impl::acquire() : nullptr) {}

SystemManagerBridge::~SystemManagerBridge() = default;

bool SystemManagerBridge::hasOwnerAccess() const {
    return impl_ && ownerContext_ && ownerAppId_ == kCalculatorAppId;
}

void SystemManagerBridge::getSnapshotAsync(JQUTIL_NS::JQAsyncInfo& info) {
    if (!hasOwnerAccess() || !isSystemSettingsPage(ownerContext_)) {
        info.post(resultObject(false, "PERMISSION_DENIED", "System settings page is required"));
        return;
    }
    bool includeTasks = false;
    std::string sort = "cpu";
    if (info.Length() > 0) {
        if (!info[0].is_object()) {
            info.post(resultObject(false, "INVALID_OPTIONS", "Options must be an object"));
            return;
        }
        const Bson options = info[0];
        if (options["includeTasks"].is_bool()) includeTasks = options["includeTasks"].bool_value();
        if (options["sort"].is_string()) sort = options["sort"].string_value();
    }
    if (sort != "cpu" && sort != "memory") {
        info.post(resultObject(false, "INVALID_SORT", "Sort must be cpu or memory"));
        return;
    }
    info.post(impl_->getSnapshot(includeTasks, sort));
}

void SystemManagerBridge::setPowerMode(JQUTIL_NS::JQAsyncInfo& info) {
    if (!hasOwnerAccess() || !isSystemSettingsPage(ownerContext_)) {
        info.post(resultObject(false, "PERMISSION_DENIED", "System settings page is required"));
        return;
    }
    if (info.Length() < 1 || !info[0].is_string()) {
        info.post(resultObject(false, "INVALID_MODE", "Power mode must be a string"));
        return;
    }
    info.post(impl_->setPowerMode(info[0].string_value()));
}

void SystemManagerBridge::notifyCalculatorVisibility(JQUTIL_NS::JQFunctionInfo& info) {
    if (!hasOwnerAccess() || info.GetContext() != ownerContext_) {
        info.GetReturnValue().Set(resultObject(false, "PERMISSION_DENIED", "Calculator app context is required"));
        return;
    }
    JSContext* ctx = info.GetContext();
    if (info.Length() < 1 || !JS_IsString(info[0])) {
        info.GetReturnValue().Set(resultObject(false, "INVALID_VISIBILITY", "Visibility must be a string"));
        return;
    }
    const char* raw = JS_ToCString(ctx, info[0]);
    if (!raw) {
        info.GetReturnValue().Set(resultObject(false, "INVALID_VISIBILITY", "Cannot read visibility"));
        return;
    }
    const std::string visibility(raw);
    JS_FreeCString(ctx, raw);
    info.GetReturnValue().Set(impl_->notifyVisibility(visibility));
}

void SystemManagerBridge::requestAction(JQUTIL_NS::JQAsyncInfo& info) {
    if (!hasOwnerAccess() || !isSystemSettingsPage(ownerContext_)) {
        info.post(resultObject(false, "PERMISSION_DENIED", "System settings page is required"));
        return;
    }
    if (info.Length() < 1 || !info[0].is_string()) {
        info.post(resultObject(false, "INVALID_ACTION", "Action must be a string"));
        return;
    }
    const Bson target = info.Length() > 1 ? info[1] : Bson();
    info.post(impl_->requestAction(info[0].string_value(), target));
}

JSValue SystemManagerBridge::CreateClass(JQUTIL_NS::JQModuleEnv* env) {
    JQUTIL_NS::JQFunctionTemplateRef tpl = JQUTIL_NS::JQFunctionTemplate::New(env, "SystemManager");
    const std::string ownerAppId = JQuick::getAppid(env->getContext());
    JSContext* const ownerContext = env->getContext();
    tpl->InstanceTemplate()->setObjectCreator([ownerAppId, ownerContext]() {
        return new SystemManagerBridge(ownerAppId, ownerContext);
    });
    tpl->SetProtoMethodPromise("getSnapshotAsync", &SystemManagerBridge::getSnapshotAsync);
    tpl->SetProtoMethodPromise("setPowerMode", &SystemManagerBridge::setPowerMode);
    tpl->SetProtoMethod("notifyCalculatorVisibility", &SystemManagerBridge::notifyCalculatorVisibility);
    tpl->SetProtoMethodPromise("requestAction", &SystemManagerBridge::requestAction);
    return tpl->CallConstructor();
}

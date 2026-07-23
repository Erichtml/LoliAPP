#pragma once

#include <cstddef>
#include <cstdint>
#include <memory>
#include <mutex>
#include <string>
#include <utility>
#include <vector>

namespace system_manager {

template <typename T>
class ProcessSingletonRegistry {
public:
    ProcessSingletonRegistry() = default;
    ~ProcessSingletonRegistry() { shutdown(); }
    ProcessSingletonRegistry(const ProcessSingletonRegistry&) = delete;
    ProcessSingletonRegistry& operator=(const ProcessSingletonRegistry&) = delete;

    template <typename Factory>
    std::shared_ptr<T> acquire(Factory&& factory) {
        std::lock_guard<std::mutex> lock(mutex_);
        if (shutDown_) return nullptr;
        if (!instance_) instance_ = factory();
        return instance_;
    }

    void shutdown() {
        std::lock_guard<std::mutex> lock(mutex_);
        if (shutDown_) return;
        shutDown_ = true;
        instance_.reset();
    }

private:
    std::mutex mutex_;
    std::shared_ptr<T> instance_;
    bool shutDown_ = false;
};

struct CpuTicks {
    uint64_t total = 0;
    uint64_t idle = 0;
};

struct ProcessStat {
    int pid = -1;
    int parentPid = -1;
    char state = '?';
    uint64_t cpuTicks = 0;
    uint64_t startTime = 0;
    int nice = 0;
    int threadCount = 0;
    int64_t rssPages = 0;
    std::string name;
};

struct AppMemory {
    std::string appId;
    uint64_t componentBytes = 0;
};

struct PackagePolicyEntry {
    std::string appId;
    std::string name;
    bool isSystem = false;
};

enum class PackagePolicyValidation {
    Valid,
    Empty,
    InvalidAppId,
    DuplicateAppId,
    NoSystemApps
};

struct HelperIdentity {
    int pid = -1;
    uint64_t startTime = 0;
    std::string processName;
    std::string executableName;
    bool parentChainBelongsToHost = false;
};

struct HostProcessIdentity {
    int pid = -1;
    uint64_t startTime = 0;
    std::string processName;
    std::string executableName;
};

enum class HostIdentityValidation {
    Valid,
    ProtectedProcess,
    NotHostProcess,
    StartTimeMismatch,
    ExecutableMismatch
};

enum class HelperIdentityValidation {
    Valid,
    ProtectedProcess,
    StartTimeMismatch,
    NameNotAllowed,
    ExecutableMismatch,
    ParentChainMismatch
};

struct PowerModeConfig {
    std::string mode = "balanced";
    bool baselineValid = false;
    int baselineNice = 0;
    std::vector<std::pair<std::string, std::string>> baselineGovernors;
};

bool parseCpuStatLine(const std::string& line, CpuTicks& out);
bool parseProcessStatLine(const std::string& line, ProcessStat& out);
double calculateCpuPercent(uint64_t currentWork,
                           uint64_t previousWork,
                           uint64_t currentTotal,
                           uint64_t previousTotal);

std::string makeProcessToken(int pid, uint64_t startTime);
bool parseProcessToken(const std::string& token, int& pid, uint64_t& startTime);
bool isAllowedHelperName(const std::string& name);
bool resolvePriorityNice(const std::string& level, int& niceValue);
bool isAllowedGovernorPath(const std::string& path);
HostIdentityValidation validateHostIdentity(const HostProcessIdentity& identity,
                                            int expectedPid,
                                            uint64_t expectedStartTime,
                                            int hostPid);
HelperIdentityValidation validateHelperIdentity(const HelperIdentity& identity,
                                                int expectedPid,
                                                uint64_t expectedStartTime,
                                                int hostPid);
PackagePolicyValidation validatePackagePolicyEntries(
    const std::vector<PackagePolicyEntry>& entries);
bool isProtectedSystemApp(const std::vector<PackagePolicyEntry>& entries,
                          const std::string& appId);
bool isMemoryRefreshDue(bool initialized, int64_t ageMs, int64_t minimumIntervalMs);
bool calculatePowerModePartial(bool basePartial,
                               const std::string& mode,
                               bool systemPolicyValid,
                               bool appScanAvailable);
std::vector<AppMemory> parseMemoryAppOutput(const std::string& output);

bool parsePowerModeConfig(const std::string& text, PowerModeConfig& out);
std::string serializePowerModeConfig(const PowerModeConfig& config);
PowerModeConfig parsePowerModeConfigOrBalanced(const std::string& text,
                                               bool fileAvailable,
                                               bool& loaded);

}  // namespace system_manager

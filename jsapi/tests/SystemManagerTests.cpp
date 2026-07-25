#include "SystemManager/SystemManagerCore.h"
#include "SystemManager/SystemManagerCommand.h"

#include <atomic>
#include <cerrno>
#include <chrono>
#include <csignal>
#include <condition_variable>
#include <cmath>
#include <cstdlib>
#include <fstream>
#include <iostream>
#include <memory>
#include <mutex>
#include <string>
#include <thread>
#include <unistd.h>

namespace {

void expect(bool condition, const char* message) {
    if (!condition) {
        std::cerr << "FAIL: " << message << std::endl;
        std::exit(1);
    }
}

struct RegistryTestState {
    std::mutex mutex;
    std::condition_variable condition;
    bool destructorEntered = false;
    bool allowDestructorExit = false;
    std::atomic<int> created{0};
    std::atomic<int> destroyed{0};
};

struct RegistryTestObject {
    explicit RegistryTestObject(std::shared_ptr<RegistryTestState> state)
        : state(std::move(state)) {
        ++this->state->created;
    }

    ~RegistryTestObject() {
        ++state->destroyed;
        std::unique_lock<std::mutex> lock(state->mutex);
        state->destructorEntered = true;
        state->condition.notify_all();
        state->condition.wait(lock, [this]() { return state->allowDestructorExit; });
    }

    std::shared_ptr<RegistryTestState> state;
};

void testCpuAndProcessParsing() {
    system_manager::CpuTicks cpu;
    expect(system_manager::parseCpuStatLine("cpu  100 20 30 400 50 6 7 8 0 0", cpu),
           "parse aggregate CPU line");
    expect(cpu.total == 621 && cpu.idle == 450, "CPU totals include idle and iowait");
    expect(std::fabs(system_manager::calculateCpuPercent(30, 10, 1200, 1000) - 10.0) < 0.001,
           "process CPU is calculated from matching tick deltas");
    expect(system_manager::calculateCpuPercent(10, 20, 1200, 1000) < 0,
           "counter rollback is reported as unavailable");

    system_manager::ProcessStat process;
    const std::string stat =
        "283 (mini app) S 1 2 3 4 5 6 7 8 9 10 100 50 16 17 18 -19 50 21 9999 100000 123";
    expect(system_manager::parseProcessStatLine(stat, process), "parse /proc pid stat with spaces");
    expect(process.pid == 283 && process.name == "mini app" && process.parentPid == 1,
           "process identity fields");
    expect(process.cpuTicks == 150 && process.nice == -19 && process.threadCount == 50,
           "process scheduling fields");
    expect(process.startTime == 9999 && process.rssPages == 123,
           "process token and RSS fields");
}

void testTokensAndWhitelist() {
    const std::string token = system_manager::makeProcessToken(412, 987654321ULL);
    int pid = -1;
    uint64_t startTime = 0;
    expect(token == "412:987654321", "stable PID token format");
    expect(system_manager::parseProcessToken(token, pid, startTime), "parse valid token");
    expect(pid == 412 && startTime == 987654321ULL, "token values round trip");
    expect(!system_manager::parseProcessToken("412:987654321:1", pid, startTime),
           "reject malformed token");
    expect(!system_manager::parseProcessToken("1:99", pid, startTime), "reject protected PID");
    expect(system_manager::isAllowedHelperName("ffmpeg"), "allow explicit helper");
    expect(!system_manager::isAllowedHelperName("miniapp"), "reject shared host");
    expect(!system_manager::isAllowedHelperName("ffmpeg-wrapper"), "reject prefix tricks");

    const system_manager::HelperIdentity valid = {
        412, 987654321ULL, "ffmpeg", "ffmpeg", true
    };
    expect(system_manager::validateHelperIdentity(valid, 412, 987654321ULL, 100) ==
               system_manager::HelperIdentityValidation::Valid,
           "accept a matching allowlisted helper identity");
    system_manager::HelperIdentity reused = valid;
    reused.startTime += 1;
    expect(system_manager::validateHelperIdentity(reused, 412, 987654321ULL, 100) ==
               system_manager::HelperIdentityValidation::StartTimeMismatch,
           "reject a reused PID with a different start time");
    system_manager::HelperIdentity replaced = valid;
    replaced.executableName = "curl";
    expect(system_manager::validateHelperIdentity(replaced, 412, 987654321ULL, 100) ==
               system_manager::HelperIdentityValidation::ExecutableMismatch,
           "reject an executable that does not match proc stat");
    system_manager::HelperIdentity detached = valid;
    detached.parentChainBelongsToHost = false;
    expect(system_manager::validateHelperIdentity(detached, 412, 987654321ULL, 100) ==
               system_manager::HelperIdentityValidation::ParentChainMismatch,
           "reject a helper outside the miniapp parent chain");
}

void testHostManagementPolicy() {
    int niceValue = 999;
    expect(system_manager::resolvePriorityNice("high", niceValue) && niceValue == -19,
           "high priority maps to a fixed nice value");
    expect(system_manager::resolvePriorityNice("normal", niceValue) && niceValue == 0,
           "normal priority maps to a fixed nice value");
    expect(system_manager::resolvePriorityNice("low", niceValue) && niceValue == 10,
           "low priority maps to a fixed nice value");
    expect(!system_manager::resolvePriorityNice("-20", niceValue),
           "arbitrary nice values are rejected");

    const system_manager::HostProcessIdentity host = {
        2671, 2932596ULL, "miniapp", "miniapp"
    };
    expect(system_manager::validateHostIdentity(host, 2671, 2932596ULL, 2671) ==
               system_manager::HostIdentityValidation::Valid,
           "accept the current Falcon host identity");

    system_manager::HostProcessIdentity reused = host;
    reused.startTime += 1;
    expect(system_manager::validateHostIdentity(reused, 2671, 2932596ULL, 2671) ==
               system_manager::HostIdentityValidation::StartTimeMismatch,
           "reject a Falcon host token after PID reuse");

    system_manager::HostProcessIdentity differentProcess = host;
    differentProcess.executableName = "guardian";
    expect(system_manager::validateHostIdentity(differentProcess, 2671, 2932596ULL, 2671) ==
               system_manager::HostIdentityValidation::ExecutableMismatch,
           "reject a non-Falcon executable using the host PID");

    expect(system_manager::validateHostIdentity(host, 2700, 2932596ULL, 2671) ==
               system_manager::HostIdentityValidation::NotHostProcess,
           "reject a token targeting a different process");
}

void testPackagePolicyAndRateLimit() {
    const std::vector<system_manager::PackagePolicyEntry> packages = {
        {"8000000000000001", "Desktop", true},
        {"8000000000000002", "User app", false}
    };
    expect(system_manager::validatePackagePolicyEntries(packages) ==
               system_manager::PackagePolicyValidation::Valid,
           "accept a package policy containing protected system apps");
    expect(system_manager::isProtectedSystemApp(packages, "8000000000000001"),
           "classify SystemApp true as protected");
    expect(!system_manager::isProtectedSystemApp(packages, "8000000000000002"),
           "classify user apps as closable by policy");
    expect(system_manager::validatePackagePolicyEntries({
               {"8000000000000002", "One", false},
               {"8000000000000002", "Two", true}}) ==
               system_manager::PackagePolicyValidation::DuplicateAppId,
           "reject duplicate app ids in the policy");
    expect(system_manager::validatePackagePolicyEntries({
               {"8000000000000002", "Only user app", false}}) ==
               system_manager::PackagePolicyValidation::NoSystemApps,
           "fail closed when the policy protects no system apps");

    expect(system_manager::isMemoryRefreshDue(false, 0, 10000),
           "an uninitialized memory cache must be sampled");
    expect(!system_manager::isMemoryRefreshDue(true, 9999, 10000),
           "all callers share the ten-second memoryApp limit");
    expect(system_manager::isMemoryRefreshDue(true, 10000, 10000),
           "memoryApp becomes eligible at the cache boundary");
    expect(system_manager::calculatePowerModePartial(false, "high", true, false),
           "high mode is partial while the app scan is unavailable");
    expect(!system_manager::calculatePowerModePartial(false, "high", true, true),
           "a successful scan clears the runtime scan warning");
    expect(system_manager::calculatePowerModePartial(true, "high", true, true),
           "scan recovery does not erase governor or nice failures");
    expect(!system_manager::calculatePowerModePartial(false, "balanced", false, false),
           "inactive high-mode services do not mark balanced mode partial");

}

void testProcessSingletonRegistry() {
    system_manager::ProcessSingletonRegistry<RegistryTestObject> registry;
    const auto state = std::make_shared<RegistryTestState>();
    auto factory = [state]() { return std::make_shared<RegistryTestObject>(state); };

    std::shared_ptr<RegistryTestObject> first = registry.acquire(factory);
    RegistryTestObject* const identity = first.get();
    first.reset();
    std::shared_ptr<RegistryTestObject> second = registry.acquire(factory);
    expect(second.get() == identity && state->created.load() == 1,
           "registry retains one process controller after clients release it");
    second.reset();

    std::thread shutdown([&registry]() { registry.shutdown(); });
    {
        std::unique_lock<std::mutex> lock(state->mutex);
        state->condition.wait(lock, [&state]() { return state->destructorEntered; });
    }

    std::atomic<bool> acquireAttempted{false};
    std::atomic<bool> acquiredAfterShutdown{false};
    std::thread concurrentAcquire([&]() {
        acquireAttempted = true;
        acquiredAfterShutdown = static_cast<bool>(registry.acquire(factory));
    });
    while (!acquireAttempted.load()) std::this_thread::yield();

    {
        std::lock_guard<std::mutex> lock(state->mutex);
        state->allowDestructorExit = true;
    }
    state->condition.notify_all();
    shutdown.join();
    concurrentAcquire.join();

    expect(state->destroyed.load() == 1, "registry shutdown destroys the controller once");
    expect(!acquiredAfterShutdown.load() && state->created.load() == 1,
           "concurrent acquire cannot overlap teardown or recreate a stopped controller");
}

void testMemoryAppAndConfigParsing() {
    const std::string output =
        "MemoryApp:\n"
        "Mallinfo before trim arena=123\n"
        "App(8080252464522508) size(me)=616 size(all)=50716\n"
        "\tPage(foo) size(me)=999 size(all)=999999\n"
        "App(8001687764241341) size(me)=626 size(all)=1074640\n";
    const auto apps = system_manager::parseMemoryAppOutput(output);
    expect(apps.size() == 2, "only anchored App summary rows are parsed");
    expect(apps[0].appId == "8080252464522508" && apps[0].componentBytes == 50716,
           "size(all) is the component-memory estimate");
    expect(apps[1].componentBytes == 1074640, "parse calculator memory");

    system_manager::PowerModeConfig config;
    expect(!system_manager::parsePowerModeConfig("version=1\nmode=turbo\n", config),
           "damaged mode config fails closed");
    bool loaded = true;
    const auto fallback = system_manager::parsePowerModeConfigOrBalanced(
        "version=1\nmode=turbo\n", true, loaded);
    expect(!loaded && fallback.mode == "balanced" && !fallback.baselineValid,
           "damaged persisted config falls back to balanced");
    config.mode = "high";
    config.baselineValid = true;
    config.baselineNice = 0;
    config.baselineGovernors.push_back({
        "/sys/devices/system/cpu/cpufreq/policy0/scaling_governor", "ondemand"});
    const std::string encoded = system_manager::serializePowerModeConfig(config);
    system_manager::PowerModeConfig decoded;
    expect(system_manager::parsePowerModeConfig(encoded, decoded), "round trip valid mode config");
    expect(decoded.mode == "high" && decoded.baselineValid &&
               decoded.baselineGovernors.size() == 1 &&
               decoded.baselineGovernors[0].second == "ondemand",
           "mode config values round trip");
    expect(!system_manager::parsePowerModeConfig(
               "version=1\nmode=high\nbaselineValid=1\nbaselineNice=0\n"
               "governor=/sys/devices/system/cpu/cpufreq/policy0/scaling_governor|bad value\n",
               decoded),
           "unsafe governor text is rejected");
    expect(system_manager::parsePowerModeConfig(
               "version=1\nmode=balanced\nbaselineValid=1\nbaselineNice=0\n",
               decoded),
           "balanced mode can retain a pending restore baseline");
    expect(decoded.mode == "balanced" && decoded.baselineValid,
           "pending restore state survives parsing");
    expect(!system_manager::parsePowerModeConfig(
               "version=1\nmode=high\nbaselineValid=0\nbaselineNice=0\n",
               decoded),
           "high mode always requires a recovery baseline");
    expect(!system_manager::isAllowedGovernorPath("/tmp/scaling_governor"),
           "persisted config cannot redirect sysfs writes");
}

void testCapturedCommandWhenSigchldIsIgnored() {
    struct sigaction previous = {};
    struct sigaction ignored = {};
    ignored.sa_handler = SIG_IGN;
    sigemptyset(&ignored.sa_mask);
    expect(sigaction(SIGCHLD, &ignored, &previous) == 0,
           "install ignored SIGCHLD disposition for command regression test");

    const auto started = std::chrono::steady_clock::now();
    const auto result = system_manager::runCapturedCommand(
        "/usr/bin/printf", {"captured-output\n"}, 1000, 4096);
    const auto failed = system_manager::runCapturedCommand(
        "/usr/bin/false", {}, 1000, 4096);
    const auto elapsed = std::chrono::duration_cast<std::chrono::milliseconds>(
        std::chrono::steady_clock::now() - started).count();

    expect(sigaction(SIGCHLD, &previous, nullptr) == 0,
           "restore SIGCHLD disposition after command regression test");
    expect(!result.timedOut,
           "a completed command is not misreported as timed out when SIGCHLD is ignored");
    expect(result.exitCode == 0 && result.output == "captured-output\n",
           "capture command output and exit status when the host auto-reaps children");
    expect(failed.exitCode == 1 && !failed.timedOut,
           "preserve nonzero exit status when the host auto-reaps children");
    expect(elapsed < 750, "completed command returns before its timeout");
}

void testCapturedCommandTimeoutStopsDescendants() {
    char pidPath[] = "/tmp/system_manager_timeout_XXXXXX";
    const int pidFile = mkstemp(pidPath);
    expect(pidFile >= 0, "create timeout descendant PID fixture");
    close(pidFile);

    const std::string script =
        std::string("/usr/bin/sleep 5 & child=$!; echo $child > ") + pidPath + "; wait";
    const auto result = system_manager::runCapturedCommand(
        "/bin/sh", {"-c", script}, 300, 4096);

    int descendantPid = -1;
    {
        std::ifstream pidInput(pidPath);
        pidInput >> descendantPid;
    }
    unlink(pidPath);

    expect(result.timedOut, "long-running command reports its timeout");
    expect(descendantPid > 1, "timeout fixture records its descendant PID");

    bool descendantGone = false;
    for (int attempt = 0; attempt < 100; ++attempt) {
        errno = 0;
        if (kill(descendantPid, 0) != 0 && errno == ESRCH) {
            descendantGone = true;
            break;
        }
        std::this_thread::sleep_for(std::chrono::milliseconds(10));
    }
    expect(descendantGone, "timeout kills the command supervisor process group");
}

}  // namespace

int main() {
    testCpuAndProcessParsing();
    testTokensAndWhitelist();
    testHostManagementPolicy();
    testPackagePolicyAndRateLimit();
    testProcessSingletonRegistry();
    testMemoryAppAndConfigParsing();
    testCapturedCommandWhenSigchldIsIgnored();
    testCapturedCommandTimeoutStopsDescendants();
    std::cout << "SystemManager core tests passed" << std::endl;
    return 0;
}

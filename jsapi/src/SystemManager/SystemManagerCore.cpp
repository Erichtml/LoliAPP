#include "SystemManagerCore.h"

#include <algorithm>
#include <cerrno>
#include <climits>
#include <cstdlib>
#include <regex>
#include <set>
#include <sstream>

namespace system_manager {
namespace {

bool parseUnsigned(const std::string& text, uint64_t& value) {
    if (text.empty() ||
        !std::all_of(text.begin(), text.end(), [](unsigned char ch) { return ch >= '0' && ch <= '9'; })) {
        return false;
    }
    errno = 0;
    char* end = nullptr;
    const unsigned long long parsed = std::strtoull(text.c_str(), &end, 10);
    if (errno != 0 || !end || *end != '\0') return false;
    value = static_cast<uint64_t>(parsed);
    return true;
}

bool isSafeGovernorValue(const std::string& value) {
    if (value.empty() || value.size() > 64) return false;
    return std::all_of(value.begin(), value.end(), [](unsigned char ch) {
        return (ch >= 'a' && ch <= 'z') || (ch >= 'A' && ch <= 'Z') ||
               (ch >= '0' && ch <= '9') || ch == '_' || ch == '-';
    });
}

}  // namespace

bool parseCpuStatLine(const std::string& line, CpuTicks& out) {
    std::istringstream stream(line);
    std::string label;
    if (!(stream >> label) || label != "cpu") return false;

    uint64_t fields[8] = {};
    for (uint64_t& field : fields) {
        if (!(stream >> field)) return false;
    }
    out.total = 0;
    for (uint64_t field : fields) out.total += field;
    out.idle = fields[3] + fields[4];
    return out.total >= out.idle;
}

bool parseProcessStatLine(const std::string& line, ProcessStat& out) {
    const size_t open = line.find('(');
    const size_t close = line.rfind(')');
    if (open == std::string::npos || close == std::string::npos || close <= open || open == 0) return false;

    std::string pidText = line.substr(0, open);
    while (!pidText.empty() && pidText.back() == ' ') pidText.pop_back();
    uint64_t pidValue = 0;
    if (!parseUnsigned(pidText, pidValue) || pidValue > static_cast<uint64_t>(INT_MAX)) return false;

    std::istringstream fields(line.substr(close + 1));
    std::vector<std::string> tokens;
    std::string token;
    while (fields >> token) tokens.push_back(token);
    if (tokens.size() < 22 || tokens[0].size() != 1) return false;

    uint64_t parent = 0;
    uint64_t userTicks = 0;
    uint64_t systemTicks = 0;
    uint64_t threadCount = 0;
    uint64_t startTime = 0;
    if (!parseUnsigned(tokens[1], parent) || parent > static_cast<uint64_t>(INT_MAX) ||
        !parseUnsigned(tokens[11], userTicks) || !parseUnsigned(tokens[12], systemTicks) ||
        !parseUnsigned(tokens[17], threadCount) || threadCount > static_cast<uint64_t>(INT_MAX) ||
        !parseUnsigned(tokens[19], startTime)) {
        return false;
    }

    errno = 0;
    char* niceEnd = nullptr;
    const long niceValue = std::strtol(tokens[16].c_str(), &niceEnd, 10);
    if (errno != 0 || !niceEnd || *niceEnd != '\0' || niceValue < INT_MIN || niceValue > INT_MAX) return false;

    errno = 0;
    char* rssEnd = nullptr;
    const long long rssPages = std::strtoll(tokens[21].c_str(), &rssEnd, 10);
    if (errno != 0 || !rssEnd || *rssEnd != '\0') return false;
    out.pid = static_cast<int>(pidValue);
    out.parentPid = static_cast<int>(parent);
    out.name = line.substr(open + 1, close - open - 1);
    out.state = tokens[0][0];
    out.cpuTicks = userTicks + systemTicks;
    out.nice = static_cast<int>(niceValue);
    out.threadCount = static_cast<int>(threadCount);
    out.startTime = startTime;
    out.rssPages = static_cast<int64_t>(rssPages);
    return true;
}

double calculateCpuPercent(uint64_t currentWork,
                           uint64_t previousWork,
                           uint64_t currentTotal,
                           uint64_t previousTotal) {
    if (currentWork < previousWork || currentTotal <= previousTotal) return -1.0;
    const uint64_t totalDelta = currentTotal - previousTotal;
    const uint64_t workDelta = currentWork - previousWork;
    if (totalDelta == 0 || workDelta > totalDelta) return -1.0;
    return (static_cast<double>(workDelta) * 100.0) / static_cast<double>(totalDelta);
}

std::string makeProcessToken(int pid, uint64_t startTime) {
    return std::to_string(pid) + ":" + std::to_string(startTime);
}

bool parseProcessToken(const std::string& token, int& pid, uint64_t& startTime) {
    const size_t colon = token.find(':');
    if (colon == std::string::npos || colon == 0 || colon != token.rfind(':') || colon + 1 >= token.size()) {
        return false;
    }
    uint64_t pidValue = 0;
    uint64_t startValue = 0;
    if (!parseUnsigned(token.substr(0, colon), pidValue) ||
        !parseUnsigned(token.substr(colon + 1), startValue) ||
        pidValue <= 1 || pidValue > static_cast<uint64_t>(INT_MAX) || startValue == 0) {
        return false;
    }
    pid = static_cast<int>(pidValue);
    startTime = startValue;
    return true;
}

bool isAllowedHelperName(const std::string& name) {
    static const std::set<std::string> allowed = {
        "ffmpeg", "ffprobe", "arecord", "aplay", "curl", "wget"
    };
    return allowed.find(name) != allowed.end();
}

bool resolvePriorityNice(const std::string& level, int& niceValue) {
    if (level == "high") {
        niceValue = -19;
        return true;
    }
    if (level == "normal") {
        niceValue = 0;
        return true;
    }
    if (level == "low") {
        niceValue = 10;
        return true;
    }
    return false;
}

bool isAllowedGovernorPath(const std::string& path) {
    static const std::string prefix = "/sys/devices/system/cpu/cpufreq/policy";
    static const std::string suffix = "/scaling_governor";
    if (path.size() <= prefix.size() + suffix.size() || path.compare(0, prefix.size(), prefix) != 0 ||
        path.compare(path.size() - suffix.size(), suffix.size(), suffix) != 0) {
        return false;
    }
    const std::string policy = path.substr(prefix.size(), path.size() - prefix.size() - suffix.size());
    return !policy.empty() &&
           std::all_of(policy.begin(), policy.end(), [](unsigned char ch) { return ch >= '0' && ch <= '9'; });
}

HostIdentityValidation validateHostIdentity(const HostProcessIdentity& identity,
                                            int expectedPid,
                                            uint64_t expectedStartTime,
                                            int hostPid) {
    if (identity.pid <= 1 || hostPid <= 1) {
        return HostIdentityValidation::ProtectedProcess;
    }
    if (expectedPid != hostPid || identity.pid != expectedPid || identity.pid != hostPid) {
        return HostIdentityValidation::NotHostProcess;
    }
    if (expectedStartTime == 0 || identity.startTime != expectedStartTime) {
        return HostIdentityValidation::StartTimeMismatch;
    }
    if (identity.processName != "miniapp" || identity.executableName != "miniapp") {
        return HostIdentityValidation::ExecutableMismatch;
    }
    return HostIdentityValidation::Valid;
}

HelperIdentityValidation validateHelperIdentity(const HelperIdentity& identity,
                                                int expectedPid,
                                                uint64_t expectedStartTime,
                                                int hostPid) {
    if (identity.pid <= 1 || identity.pid == hostPid || identity.pid != expectedPid) {
        return HelperIdentityValidation::ProtectedProcess;
    }
    if (expectedStartTime != 0 && identity.startTime != expectedStartTime) {
        return HelperIdentityValidation::StartTimeMismatch;
    }
    if (!isAllowedHelperName(identity.processName)) {
        return HelperIdentityValidation::NameNotAllowed;
    }
    if (identity.executableName != identity.processName) {
        return HelperIdentityValidation::ExecutableMismatch;
    }
    if (!identity.parentChainBelongsToHost) {
        return HelperIdentityValidation::ParentChainMismatch;
    }
    return HelperIdentityValidation::Valid;
}

PackagePolicyValidation validatePackagePolicyEntries(
    const std::vector<PackagePolicyEntry>& entries) {
    if (entries.empty()) return PackagePolicyValidation::Empty;
    std::set<std::string> appIds;
    bool hasSystemApp = false;
    for (const PackagePolicyEntry& entry : entries) {
        if (entry.appId.size() != 16 ||
            !std::all_of(entry.appId.begin(), entry.appId.end(),
                         [](unsigned char ch) { return ch >= '0' && ch <= '9'; })) {
            return PackagePolicyValidation::InvalidAppId;
        }
        if (!appIds.insert(entry.appId).second) {
            return PackagePolicyValidation::DuplicateAppId;
        }
        hasSystemApp = hasSystemApp || entry.isSystem;
    }
    return hasSystemApp ? PackagePolicyValidation::Valid
                        : PackagePolicyValidation::NoSystemApps;
}

bool isProtectedSystemApp(const std::vector<PackagePolicyEntry>& entries,
                          const std::string& appId) {
    const auto found = std::find_if(entries.begin(), entries.end(), [&appId](const auto& entry) {
        return entry.appId == appId;
    });
    return found != entries.end() && found->isSystem;
}

bool isMemoryRefreshDue(bool initialized, int64_t ageMs, int64_t minimumIntervalMs) {
    if (!initialized) return true;
    if (ageMs < 0 || minimumIntervalMs < 0) return false;
    return ageMs >= minimumIntervalMs;
}

bool calculatePowerModePartial(bool basePartial,
                               const std::string& mode,
                               bool systemPolicyValid,
                               bool appScanAvailable) {
    return basePartial ||
           (mode == "high" && (!systemPolicyValid || !appScanAvailable));
}

std::vector<AppMemory> parseMemoryAppOutput(const std::string& output) {
    static const std::regex appLine(
        R"(^\s*App\(([0-9]+)\)\s+size\(me\)=([0-9]+)\s+size\(all\)=([0-9]+)\s*$)");
    std::vector<AppMemory> apps;
    std::istringstream lines(output);
    std::string line;
    while (std::getline(lines, line)) {
        if (!line.empty() && line.back() == '\r') line.pop_back();
        std::smatch match;
        if (!std::regex_match(line, match, appLine)) continue;
        uint64_t componentBytes = 0;
        if (!parseUnsigned(match[3].str(), componentBytes)) continue;
        apps.push_back({match[1].str(), componentBytes});
    }
    return apps;
}

bool parsePowerModeConfig(const std::string& text, PowerModeConfig& out) {
    PowerModeConfig parsed;
    bool sawVersion = false;
    bool sawMode = false;
    bool sawBaselineValid = false;
    bool sawBaselineNice = false;

    std::istringstream lines(text);
    std::string line;
    while (std::getline(lines, line)) {
        if (!line.empty() && line.back() == '\r') line.pop_back();
        if (line.empty()) continue;
        const size_t equals = line.find('=');
        if (equals == std::string::npos || equals == 0) return false;
        const std::string key = line.substr(0, equals);
        const std::string value = line.substr(equals + 1);
        if (key == "version") {
            if (sawVersion || value != "1") return false;
            sawVersion = true;
        } else if (key == "mode") {
            if (sawMode || (value != "high" && value != "balanced" && value != "low")) return false;
            parsed.mode = value;
            sawMode = true;
        } else if (key == "baselineValid") {
            if (sawBaselineValid || (value != "0" && value != "1")) return false;
            parsed.baselineValid = value == "1";
            sawBaselineValid = true;
        } else if (key == "baselineNice") {
            if (sawBaselineNice || value.empty()) return false;
            errno = 0;
            char* end = nullptr;
            const long niceValue = std::strtol(value.c_str(), &end, 10);
            if (errno != 0 || !end || *end != '\0' || niceValue < -20 || niceValue > 19) return false;
            parsed.baselineNice = static_cast<int>(niceValue);
            sawBaselineNice = true;
        } else if (key == "governor") {
            const size_t separator = value.rfind('|');
            if (separator == std::string::npos || separator == 0 || separator + 1 >= value.size()) return false;
            const std::string path = value.substr(0, separator);
            const std::string governor = value.substr(separator + 1);
            if (!isAllowedGovernorPath(path) || !isSafeGovernorValue(governor)) return false;
            const auto duplicate = std::find_if(parsed.baselineGovernors.begin(), parsed.baselineGovernors.end(),
                                                [&path](const auto& item) { return item.first == path; });
            if (duplicate != parsed.baselineGovernors.end()) return false;
            parsed.baselineGovernors.push_back({path, governor});
        } else {
            return false;
        }
    }

    if (!sawVersion || !sawMode || !sawBaselineValid || !sawBaselineNice) return false;
    if (!parsed.baselineValid && !parsed.baselineGovernors.empty()) return false;
    if (parsed.mode == "high" && !parsed.baselineValid) return false;
    out = std::move(parsed);
    return true;
}

std::string serializePowerModeConfig(const PowerModeConfig& config) {
    std::ostringstream output;
    output << "version=1\n"
           << "mode=" << config.mode << "\n"
           << "baselineValid=" << (config.baselineValid ? 1 : 0) << "\n"
           << "baselineNice=" << config.baselineNice << "\n";
    if (config.baselineValid) {
        for (const auto& governor : config.baselineGovernors) {
            if (isAllowedGovernorPath(governor.first) && isSafeGovernorValue(governor.second)) {
                output << "governor=" << governor.first << '|' << governor.second << "\n";
            }
        }
    }
    return output.str();
}

PowerModeConfig parsePowerModeConfigOrBalanced(const std::string& text,
                                               bool fileAvailable,
                                               bool& loaded) {
    PowerModeConfig config;
    loaded = fileAvailable && parsePowerModeConfig(text, config);
    return loaded ? config : PowerModeConfig();
}

}  // namespace system_manager

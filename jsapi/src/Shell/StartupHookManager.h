#ifndef LOLI_STARTUP_HOOK_MANAGER_H
#define LOLI_STARTUP_HOOK_MANAGER_H

#include <cstdint>
#include <string>

namespace loli::startup {

struct StartupHookConfig {
    bool adbVerified = false;
    bool disableSystemWhitelist = false;
    int bluetoothQuality = -1;

    bool enabled() const {
        return adbVerified || disableSystemWhitelist || bluetoothQuality >= 0;
    }
};

struct StartupHookStatus {
    std::string state = "absent";
    bool managed = false;
    bool backupAvailable = false;
    std::string errorCategory;
};

struct StartupHookResult {
    bool ok = false;
    std::string result = "error";
    bool originalPreserved = false;
    bool backupCreated = false;
    std::string errorCategory;
};

class StartupHookManager {
public:
    explicit StartupHookManager(std::string root = "/userdisk/skip_re");

    StartupHookStatus Inspect() const;
    StartupHookResult Reconcile(const StartupHookConfig& config) const;

    const std::string& root() const { return root_; }

private:
    std::string root_;
};

}  // namespace loli::startup

#endif

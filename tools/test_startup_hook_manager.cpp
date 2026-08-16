#include "Shell/StartupHookManager.h"

#include <cassert>
#include <filesystem>
#include <fstream>
#include <iostream>
#include <string>
#include <sys/stat.h>
#include <thread>
#include <unistd.h>
#include <vector>

namespace fs = std::filesystem;
using loli::startup::StartupHookConfig;
using loli::startup::StartupHookManager;

namespace {

std::string MakeTempRoot() {
    char pattern[] = "/tmp/loli-startup-hook-XXXXXX";
    char* value = mkdtemp(pattern);
    assert(value != nullptr);
    std::string root = std::string(value) + "/skip_re";
    fs::create_directories(root);
    return root;
}

void Write(const std::string& path, const std::string& data, mode_t mode = 0755) {
    std::ofstream output(path, std::ios::binary | std::ios::trunc);
    assert(output.good());
    output.write(data.data(), static_cast<std::streamsize>(data.size()));
    output.close();
    assert(chmod(path.c_str(), mode) == 0);
}

std::string Read(const std::string& path) {
    std::ifstream input(path, std::ios::binary);
    assert(input.good());
    return std::string((std::istreambuf_iterator<char>(input)), std::istreambuf_iterator<char>());
}

size_t Count(const std::string& text, const std::string& needle) {
    size_t result = 0, pos = 0;
    while ((pos = text.find(needle, pos)) != std::string::npos) { ++result; pos += needle.size(); }
    return result;
}

void Cleanup(const std::string& root) {
    fs::remove_all(fs::path(root).parent_path());
}

void TestDisabledDoesNotCreateAnything() {
    char pattern[] = "/tmp/loli-startup-hook-empty-XXXXXX";
    char* base = mkdtemp(pattern);
    assert(base != nullptr);
    const std::string root = std::string(base) + "/skip_re";
    StartupHookManager manager(root);
    auto result = manager.Reconcile({});
    assert(result.ok && result.result == "unchanged");
    assert(!fs::exists(root));
    fs::remove_all(base);
}

void TestExternalRoundTrip() {
    const std::string root = MakeTempRoot();
    const std::string main = root + "/skip_login.sh";
    const std::string original = "#!/bin/sh\necho original\nexec /usr/bin/original-service\n";
    Write(main, original, 0751);
    StartupHookManager manager(root);
    StartupHookConfig config;
    config.adbVerified = true;
    auto installed = manager.Reconcile(config);
    assert(installed.ok && installed.result == "installed");
    assert(installed.originalPreserved && installed.backupCreated);
    const std::string managed = Read(main);
    assert(managed.rfind("#!/bin/sh\n# >>> LOLIAPP", 0) == 0);
    assert(managed.find("exec /usr/bin/original-service") > managed.find("# <<< LOLIAPP"));
    assert(Count(managed, "# >>> LOLIAPP MANAGED STARTUP v1 >>>") == 1);
    assert(Read(root + "/loliapp_startup.sh").find("touch /tmp/.adb_auth_verified") != std::string::npos);
    struct stat st{};
    assert(stat(main.c_str(), &st) == 0 && (st.st_mode & 07777) == 0751);
    auto status = manager.Inspect();
    assert(status.state == "managed_external" && status.managed && status.backupAvailable);
    auto unchanged = manager.Reconcile(config);
    assert(unchanged.ok && unchanged.result == "unchanged");
    assert(Read(main) == managed);
    auto removed = manager.Reconcile({});
    assert(removed.ok && removed.result == "removed" && removed.originalPreserved);
    assert(Read(main) == original);
    assert(!fs::exists(root + "/loliapp_startup.sh"));
    assert(stat(main.c_str(), &st) == 0 && (st.st_mode & 07777) == 0751);
    Cleanup(root);
}

void TestNoShebangAndNoTrailingNewline() {
    const std::string root = MakeTempRoot();
    const std::string main = root + "/skip_login.sh";
    const std::string original = "echo no-shebang";
    Write(main, original);
    StartupHookManager manager(root);
    StartupHookConfig config;
    config.disableSystemWhitelist = true;
    assert(manager.Reconcile(config).ok);
    const std::string managed = Read(main);
    assert(managed.rfind("#!/bin/sh\n# >>> LOLIAPP", 0) == 0);
    assert(managed.find("# LOLIAPP ADDED SHEBANG: 1") != std::string::npos);
    assert(manager.Reconcile({}).ok);
    assert(Read(main) == original);
    Cleanup(root);
}

void TestCreatedFileLifecycleAndSyntax() {
    const std::string root = MakeTempRoot();
    StartupHookManager manager(root);
    StartupHookConfig config;
    config.disableSystemWhitelist = true;
    config.bluetoothQuality = 3;
    auto installed = manager.Reconcile(config);
    assert(installed.ok && installed.result == "installed");
    assert(manager.Inspect().state == "loli_created");
    assert(std::system(("sh -n '" + root + "/skip_login.sh'").c_str()) == 0);
    assert(std::system(("sh -n '" + root + "/loliapp_startup.sh'").c_str()) == 0);
    auto removed = manager.Reconcile({});
    assert(removed.ok && removed.result == "removed");
    assert(!fs::exists(root + "/skip_login.sh"));
    assert(!fs::exists(root + "/loliapp_startup.sh"));
    assert(fs::exists(root));
    Cleanup(root);
}

void TestExternalEditWhileManaged() {
    const std::string root = MakeTempRoot();
    const std::string main = root + "/skip_login.sh";
    Write(main, "#!/bin/sh\necho first\n");
    StartupHookManager manager(root);
    StartupHookConfig config;
    config.adbVerified = true;
    assert(manager.Reconcile(config).ok);
    std::string edited = Read(main);
    edited += "echo external-after-install\n";
    Write(main, edited);
    config.bluetoothQuality = 2;
    auto updated = manager.Reconcile(config);
    assert(updated.ok && updated.backupCreated);
    auto removed = manager.Reconcile({});
    assert(removed.ok);
    const std::string finalText = Read(main);
    assert(finalText.find("echo first") != std::string::npos);
    assert(finalText.find("echo external-after-install") != std::string::npos);
    assert(finalText.find("LOLIAPP MANAGED") == std::string::npos);
    Cleanup(root);
}

void TestLegacyAndMixedFiles() {
    {
        const std::string root = MakeTempRoot();
        const std::string main = root + "/skip_login.sh";
        Write(main, "touch /tmp/.adb_auth_verified\n");
        StartupHookManager manager(root);
        assert(manager.Inspect().state == "legacy_loli");
        StartupHookConfig config;
        config.adbVerified = true;
        auto migrated = manager.Reconcile(config);
        assert(migrated.ok && migrated.result == "legacy_migrated" && migrated.backupCreated);
        assert(manager.Inspect().state == "loli_created");
        Cleanup(root);
    }
    {
        const std::string root = MakeTempRoot();
        const std::string main = root + "/skip_login.sh";
        const std::string mixed = "touch /tmp/.adb_auth_verified\necho owner-command\n";
        Write(main, mixed);
        StartupHookManager manager(root);
        assert(manager.Inspect().state == "external");
        assert(manager.Reconcile({}).ok);
        assert(Read(main) == mixed);
        Cleanup(root);
    }
}

void TestConflictsAreUntouched() {
    {
        const std::string root = MakeTempRoot();
        const std::string main = root + "/skip_login.sh";
        const std::string bad = "#!/bin/sh\n# >>> LOLIAPP MANAGED STARTUP v1 >>>\necho incomplete\n";
        Write(main, bad);
        StartupHookManager manager(root);
        StartupHookConfig config;
        config.adbVerified = true;
        auto result = manager.Reconcile(config);
        assert(!result.ok && result.errorCategory == "marker_conflict");
        assert(Read(main) == bad);
        Cleanup(root);
    }
    {
        const std::string root = MakeTempRoot();
        const std::string target = root + "/real.sh";
        const std::string main = root + "/skip_login.sh";
        Write(target, "#!/bin/sh\necho real\n");
        assert(symlink(target.c_str(), main.c_str()) == 0);
        StartupHookManager manager(root);
        StartupHookConfig config;
        config.adbVerified = true;
        auto result = manager.Reconcile(config);
        assert(!result.ok && result.errorCategory == "unsafe_file_type");
        assert(Read(target) == "#!/bin/sh\necho real\n");
        Cleanup(root);
    }
    {
        const std::string root = MakeTempRoot();
        const std::string main = root + "/skip_login.sh";
        Write(main, std::string(256U * 1024U + 1U, 'x'));
        StartupHookManager manager(root);
        StartupHookConfig config;
        config.adbVerified = true;
        auto result = manager.Reconcile(config);
        assert(!result.ok && result.errorCategory == "file_too_large");
        Cleanup(root);
    }
}

void TestConcurrentReconcile() {
    const std::string root = MakeTempRoot();
    Write(root + "/skip_login.sh", "#!/bin/sh\necho owner\n");
    StartupHookManager manager(root);
    std::vector<std::thread> threads;
    for (int i = 0; i < 8; ++i) {
        threads.emplace_back([&, i]() {
            StartupHookConfig config;
            config.adbVerified = (i % 2) == 0;
            config.disableSystemWhitelist = (i % 3) == 0;
            config.bluetoothQuality = i;
            assert(manager.Reconcile(config).ok);
        });
    }
    for (auto& thread : threads) thread.join();
    const std::string content = Read(root + "/skip_login.sh");
    assert(Count(content, "# >>> LOLIAPP MANAGED STARTUP v1 >>>") == 1);
    assert(Count(content, "# <<< LOLIAPP MANAGED STARTUP v1 <<<") == 1);
    assert(content.find("echo owner") != std::string::npos);
    assert(std::system(("sh -n '" + root + "/skip_login.sh'").c_str()) == 0);
    Cleanup(root);
}

}  // namespace

int main() {
    TestDisabledDoesNotCreateAnything();
    TestExternalRoundTrip();
    TestNoShebangAndNoTrailingNewline();
    TestCreatedFileLifecycleAndSyntax();
    TestExternalEditWhileManaged();
    TestLegacyAndMixedFiles();
    TestConflictsAreUntouched();
    TestConcurrentReconcile();
    std::cout << "Startup hook manager tests passed" << std::endl;
    return 0;
}

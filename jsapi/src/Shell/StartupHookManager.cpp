#include "Shell/StartupHookManager.h"

#include <algorithm>
#include <array>
#include <cerrno>
#include <cctype>
#include <cstdint>
#include <cstring>
#include <dirent.h>
#include <fcntl.h>
#include <mutex>
#include <sstream>
#include <string>
#include <sys/file.h>
#include <sys/stat.h>
#include <unistd.h>
#include <vector>

namespace loli::startup {
namespace {

constexpr size_t kMaximumScriptBytes = 256U * 1024U;
constexpr const char* kBeginMarker = "# >>> LOLIAPP MANAGED STARTUP v1 >>>";
constexpr const char* kEndMarker = "# <<< LOLIAPP MANAGED STARTUP v1 <<<";
constexpr const char* kCreatedMarker = "# LOLIAPP CREATED FILE v1";

std::mutex& ProcessMutex() {
    static std::mutex mutex;
    return mutex;
}

class Sha256 {
public:
    Sha256() { Reset(); }
    void Update(const unsigned char* data, size_t length) {
        total_ += length;
        while (length) {
            const size_t take = std::min(length, block_.size() - used_);
            std::memcpy(block_.data() + used_, data, take);
            used_ += take;
            data += take;
            length -= take;
            if (used_ == block_.size()) {
                Transform(block_.data());
                used_ = 0;
            }
        }
    }
    std::string Finish() {
        const uint64_t bitLength = static_cast<uint64_t>(total_) * 8;
        block_[used_++] = 0x80;
        if (used_ > 56) {
            std::fill(block_.begin() + used_, block_.end(), 0);
            Transform(block_.data());
            used_ = 0;
        }
        std::fill(block_.begin() + used_, block_.begin() + 56, 0);
        for (int i = 0; i < 8; ++i) block_[63 - i] = static_cast<unsigned char>(bitLength >> (i * 8));
        Transform(block_.data());
        static const char* digits = "0123456789abcdef";
        std::string output;
        output.reserve(64);
        for (uint32_t word : state_) {
            for (int shift = 28; shift >= 0; shift -= 4) output.push_back(digits[(word >> shift) & 15]);
        }
        return output;
    }
private:
    static uint32_t Rotate(uint32_t value, int amount) {
        return (value >> amount) | (value << (32 - amount));
    }
    void Reset() {
        state_ = {0x6a09e667,0xbb67ae85,0x3c6ef372,0xa54ff53a,
                  0x510e527f,0x9b05688c,0x1f83d9ab,0x5be0cd19};
        block_.fill(0);
        used_ = total_ = 0;
    }
    void Transform(const unsigned char* input) {
        static const uint32_t constants[64] = {
            0x428a2f98,0x71374491,0xb5c0fbcf,0xe9b5dba5,0x3956c25b,0x59f111f1,0x923f82a4,0xab1c5ed5,
            0xd807aa98,0x12835b01,0x243185be,0x550c7dc3,0x72be5d74,0x80deb1fe,0x9bdc06a7,0xc19bf174,
            0xe49b69c1,0xefbe4786,0x0fc19dc6,0x240ca1cc,0x2de92c6f,0x4a7484aa,0x5cb0a9dc,0x76f988da,
            0x983e5152,0xa831c66d,0xb00327c8,0xbf597fc7,0xc6e00bf3,0xd5a79147,0x06ca6351,0x14292967,
            0x27b70a85,0x2e92c6df,0x4d2c6dfc,0x53380d13,0x650a7354,0x766a0abb,0x81c2c92e,0x92722c85,
            0xa2bfe8a1,0xa81a664b,0xc24b8b70,0xc76c51a3,0xd192e819,0xd6990624,0xf40e3585,0x106aa070,
            0x19a4c116,0x1e376c08,0x2748774c,0x34b0bcb5,0x391c0cb3,0x4ed8aa4a,0x5b9cca4f,0x682e6ff3,
            0x748f82ee,0x78a5636f,0x84c87814,0x8cc70208,0x90befffa,0xa4506ceb,0xbef9a3f7,0xc67178f2};
        uint32_t words[64] = {};
        for (int i = 0; i < 16; ++i) {
            words[i] = (uint32_t(input[i*4]) << 24) | (uint32_t(input[i*4+1]) << 16) |
                       (uint32_t(input[i*4+2]) << 8) | uint32_t(input[i*4+3]);
        }
        for (int i = 16; i < 64; ++i) {
            const uint32_t s0 = Rotate(words[i-15],7) ^ Rotate(words[i-15],18) ^ (words[i-15] >> 3);
            const uint32_t s1 = Rotate(words[i-2],17) ^ Rotate(words[i-2],19) ^ (words[i-2] >> 10);
            words[i] = words[i-16] + s0 + words[i-7] + s1;
        }
        uint32_t a=state_[0],b=state_[1],c=state_[2],d=state_[3],e=state_[4],f=state_[5],g=state_[6],h=state_[7];
        for (int i = 0; i < 64; ++i) {
            const uint32_t s1=Rotate(e,6)^Rotate(e,11)^Rotate(e,25), ch=(e&f)^((~e)&g);
            const uint32_t t1=h+s1+ch+constants[i]+words[i];
            const uint32_t s0=Rotate(a,2)^Rotate(a,13)^Rotate(a,22), maj=(a&b)^(a&c)^(b&c);
            const uint32_t t2=s0+maj;
            h=g; g=f; f=e; e=d+t1; d=c; c=b; b=a; a=t1+t2;
        }
        state_[0]+=a; state_[1]+=b; state_[2]+=c; state_[3]+=d;
        state_[4]+=e; state_[5]+=f; state_[6]+=g; state_[7]+=h;
    }
    std::array<uint32_t,8> state_{};
    std::array<unsigned char,64> block_{};
    size_t used_ = 0;
    size_t total_ = 0;
};

std::string Sha256Text(const std::string& text) {
    Sha256 hash;
    hash.Update(reinterpret_cast<const unsigned char*>(text.data()), text.size());
    return hash.Finish();
}

std::string Join(const std::string& root, const std::string& child) {
    return root + (root.empty() || root.back() == '/' ? "" : "/") + child;
}

bool EnsureDirectory(const std::string& path, mode_t mode) {
    if (path.empty() || path[0] != '/') return false;
    std::string current;
    for (size_t i = 0; i < path.size(); ++i) {
        current.push_back(path[i]);
        if (path[i] != '/' || current == "/") continue;
        if (mkdir(current.c_str(), mode) != 0 && errno != EEXIST) return false;
        struct stat st{};
        if (lstat(current.c_str(), &st) != 0 || !S_ISDIR(st.st_mode) || S_ISLNK(st.st_mode)) return false;
    }
    if (mkdir(path.c_str(), mode) != 0 && errno != EEXIST) return false;
    struct stat st{};
    return lstat(path.c_str(), &st) == 0 && S_ISDIR(st.st_mode) && !S_ISLNK(st.st_mode);
}

bool ReadRegularFile(const std::string& path, std::string* output, struct stat* metadata, std::string* error) {
    struct stat st{};
    if (lstat(path.c_str(), &st) != 0) {
        if (errno == ENOENT) {
            if (error) *error = "missing";
            return false;
        }
        if (error) *error = "stat_failed";
        return false;
    }
    if (!S_ISREG(st.st_mode) || S_ISLNK(st.st_mode)) {
        if (error) *error = "unsafe_file_type";
        return false;
    }
    if (st.st_size < 0 || static_cast<uint64_t>(st.st_size) > kMaximumScriptBytes) {
        if (error) *error = "file_too_large";
        return false;
    }
    const int fd = open(path.c_str(), O_RDONLY | O_CLOEXEC | O_NOFOLLOW);
    if (fd < 0) {
        if (error) *error = "read_failed";
        return false;
    }
    std::string content(static_cast<size_t>(st.st_size), '\0');
    size_t offset = 0;
    while (offset < content.size()) {
        const ssize_t count = read(fd, &content[offset], content.size() - offset);
        if (count < 0 && errno == EINTR) continue;
        if (count <= 0) { close(fd); if (error) *error = "read_failed"; return false; }
        offset += static_cast<size_t>(count);
    }
    close(fd);
    if (output) *output = std::move(content);
    if (metadata) *metadata = st;
    return true;
}

bool IsSafeText(const std::string& content) {
    for (unsigned char ch : content) {
        if (ch == 0) return false;
        if (ch < 0x20 && ch != '\n' && ch != '\r' && ch != '\t') return false;
    }
    return true;
}

bool AtomicWrite(const std::string& path, const std::string& content, mode_t mode, uid_t uid, gid_t gid) {
    const size_t slash = path.find_last_of('/');
    if (slash == std::string::npos || slash == 0 || slash + 1 >= path.size()) return false;
    const std::string dir = path.substr(0, slash);
    const std::string base = path.substr(slash + 1);
    const std::string temp = Join(dir, "." + base + ".loliapp-" + std::to_string(getpid()) + ".tmp");
    const int fd = open(temp.c_str(), O_WRONLY | O_CREAT | O_EXCL | O_CLOEXEC | O_NOFOLLOW, 0600);
    if (fd < 0) return false;
    bool ok = true;
    size_t offset = 0;
    while (offset < content.size()) {
        const ssize_t count = write(fd, content.data() + offset, content.size() - offset);
        if (count < 0 && errno == EINTR) continue;
        if (count <= 0) { ok = false; break; }
        offset += static_cast<size_t>(count);
    }
    if (ok && fchmod(fd, mode & 07777) != 0) ok = false;
    if (ok && fchown(fd, uid, gid) != 0 && errno != EPERM) ok = false;
    if (ok && fsync(fd) != 0) ok = false;
    if (close(fd) != 0) ok = false;
    if (ok && rename(temp.c_str(), path.c_str()) != 0) ok = false;
    if (!ok) unlink(temp.c_str());
    if (ok) {
        const int dirFd = open(dir.c_str(), O_RDONLY | O_DIRECTORY | O_CLOEXEC);
        if (dirFd < 0 || fsync(dirFd) != 0) ok = false;
        if (dirFd >= 0) close(dirFd);
    }
    return ok;
}

size_t Count(const std::string& text, const std::string& needle) {
    size_t count = 0;
    size_t pos = 0;
    while ((pos = text.find(needle, pos)) != std::string::npos) { ++count; pos += needle.size(); }
    return count;
}

struct ParsedScript {
    bool valid = true;
    bool managed = false;
    bool created = false;
    bool addedShebang = false;
    std::string originalHash;
    std::string withoutManagedBlock;
    std::string error;
};

ParsedScript ParseScript(const std::string& content) {
    ParsedScript parsed;
    const size_t beginCount = Count(content, kBeginMarker);
    const size_t endCount = Count(content, kEndMarker);
    if (beginCount == 0 && endCount == 0) {
        parsed.created = content.find(kCreatedMarker) != std::string::npos;
        parsed.withoutManagedBlock = content;
        return parsed;
    }
    if (beginCount != 1 || endCount != 1) {
        parsed.valid = false;
        parsed.error = "marker_conflict";
        return parsed;
    }
    const size_t begin = content.find(kBeginMarker);
    const size_t endMarker = content.find(kEndMarker);
    if (endMarker < begin) {
        parsed.valid = false;
        parsed.error = "marker_conflict";
        return parsed;
    }
    size_t end = endMarker + std::strlen(kEndMarker);
    if (end < content.size() && content[end] == '\r') ++end;
    if (end < content.size() && content[end] == '\n') ++end;
    const std::string block = content.substr(begin, end - begin);
    parsed.managed = true;
    parsed.created = block.find(kCreatedMarker) != std::string::npos;
    parsed.addedShebang = block.find("# LOLIAPP ADDED SHEBANG: 1") != std::string::npos;
    const std::string hashPrefix = "# LOLIAPP ORIGINAL SHA256: ";
    const size_t hashAt = block.find(hashPrefix);
    if (hashAt != std::string::npos && hashAt + hashPrefix.size() + 64 <= block.size()) {
        parsed.originalHash = block.substr(hashAt + hashPrefix.size(), 64);
    }
    parsed.withoutManagedBlock = content.substr(0, begin) + content.substr(end);
    if (parsed.addedShebang && parsed.withoutManagedBlock.rfind("#!/bin/sh\n", 0) == 0) {
        parsed.withoutManagedBlock.erase(0, std::strlen("#!/bin/sh\n"));
    }
    return parsed;
}

std::string TrimLine(const std::string& input) {
    size_t start = 0, end = input.size();
    while (start < end && std::isspace(static_cast<unsigned char>(input[start]))) ++start;
    while (end > start && std::isspace(static_cast<unsigned char>(input[end - 1]))) --end;
    return input.substr(start, end - start);
}

bool IsDigits(const std::string& text) {
    return !text.empty() && std::all_of(text.begin(), text.end(), [](unsigned char ch) { return std::isdigit(ch); });
}

bool IsLegacyLoliLine(const std::string& line) {
    static const char* exact[] = {
        "mount --bind /userdisk/myhosts /etc/hosts",
        "touch /tmp/.adb_auth_verified",
        "mkdir -p /data/local/bluealsa_custom && chmod 700 /data/local/bluealsa_custom",
        "umount /usr/bin/bluealsa 2>/dev/null",
        "cp /usr/bin/bluealsa /data/local/bluealsa_custom/bluealsa_orig 2>/dev/null",
        "chmod 755 /data/local/bluealsa_custom/bluealsa_orig",
        "chmod 755 /data/local/bluealsa_custom/bluealsa_proxy",
        "mount --bind /data/local/bluealsa_custom/bluealsa_proxy /usr/bin/bluealsa",
        "killall -9 bluealsa bluealsa_orig 2>/dev/null"
    };
    for (const char* value : exact) if (line == value) return true;
    const std::string prefix = "printf \"%s\\n%s\\n\" \"#!/bin/sh\" \"exec /data/local/bluealsa_custom/bluealsa_orig --profile=a2dp-source --profile=hfp-ag --a2dp-volume --sbc-quality=";
    const std::string suffix = "\" > /data/local/bluealsa_custom/bluealsa_proxy";
    if (line.size() > prefix.size() + suffix.size() && line.rfind(prefix, 0) == 0 &&
        line.compare(line.size() - suffix.size(), suffix.size(), suffix) == 0) {
        return IsDigits(line.substr(prefix.size(), line.size() - prefix.size() - suffix.size()));
    }
    return false;
}

bool IsLegacyLoliScript(const std::string& content) {
    if (content.empty() || !IsSafeText(content)) return false;
    std::istringstream stream(content);
    std::string line;
    bool sawLine = false;
    while (std::getline(stream, line)) {
        if (!line.empty() && line.back() == '\r') line.pop_back();
        line = TrimLine(line);
        if (line.empty()) continue;
        if (!IsLegacyLoliLine(line)) return false;
        sawLine = true;
    }
    return sawLine;
}

std::string BuildCompanion(const StartupHookConfig& config) {
    std::ostringstream out;
    out << "#!/bin/sh\n";
    out << "# Generated by LoliAPP. User commands belong in skip_login.sh.\n";
    if (config.disableSystemWhitelist) out << "mount --bind /userdisk/myhosts /etc/hosts 2>/dev/null || true\n";
    if (config.adbVerified) out << "touch /tmp/.adb_auth_verified 2>/dev/null || true\n";
    if (config.bluetoothQuality >= 0) {
        out << "mkdir -p /data/local/bluealsa_custom && chmod 700 /data/local/bluealsa_custom || true\n";
        out << "umount /usr/bin/bluealsa 2>/dev/null || true\n";
        out << "cp /usr/bin/bluealsa /data/local/bluealsa_custom/bluealsa_orig 2>/dev/null || true\n";
        out << "chmod 755 /data/local/bluealsa_custom/bluealsa_orig 2>/dev/null || true\n";
        out << "printf '%s\\n%s\\n' '#!/bin/sh' 'exec /data/local/bluealsa_custom/bluealsa_orig --profile=a2dp-source --profile=hfp-ag --a2dp-volume --sbc-quality=" << config.bluetoothQuality << "' > /data/local/bluealsa_custom/bluealsa_proxy\n";
        out << "chmod 755 /data/local/bluealsa_custom/bluealsa_proxy || true\n";
        out << "mount --bind /data/local/bluealsa_custom/bluealsa_proxy /usr/bin/bluealsa || true\n";
        out << "killall -9 bluealsa bluealsa_orig 2>/dev/null || true\n";
    }
    return out.str();
}

std::string BuildHookBlock(const std::string& originalHash, bool addedShebang, bool created) {
    std::ostringstream out;
    out << kBeginMarker << "\n";
    out << "# LOLIAPP ORIGINAL SHA256: " << originalHash << "\n";
    out << "# LOLIAPP ADDED SHEBANG: " << (addedShebang ? 1 : 0) << "\n";
    if (created) out << kCreatedMarker << "\n";
    out << "if [ -x /userdisk/skip_re/loliapp_startup.sh ]; then\n";
    out << "  /userdisk/skip_re/loliapp_startup.sh || true\n";
    out << "fi\n";
    out << kEndMarker << "\n";
    return out.str();
}

std::string InsertHook(const std::string& original, const std::string& hash, bool created) {
    const bool hasShebang = original.rfind("#!", 0) == 0;
    const bool addedShebang = !hasShebang;
    const std::string block = BuildHookBlock(hash, addedShebang, created);
    if (!hasShebang) return std::string("#!/bin/sh\n") + block + original;
    const size_t newline = original.find('\n');
    if (newline == std::string::npos) return original + "\n" + block;
    return original.substr(0, newline + 1) + block + original.substr(newline + 1);
}

bool WriteBackup(const std::string& root, const std::string& content, const struct stat& st, bool* created) {
    const std::string backupDir = Join(root, ".loliapp-backups");
    if (!EnsureDirectory(backupDir, 0700)) return false;
    const std::string hash = Sha256Text(content);
    const std::string backup = Join(backupDir, "skip_login." + hash + ".bak");
    if (access(backup.c_str(), F_OK) == 0) {
        std::string existing;
        struct stat existingStat{};
        std::string error;
        if (!ReadRegularFile(backup, &existing, &existingStat, &error) || Sha256Text(existing) != hash) return false;
        if (created) *created = false;
        return true;
    }
    if (!AtomicWrite(backup, content, 0600, st.st_uid, st.st_gid)) return false;
    std::ostringstream meta;
    meta << "mode=" << std::oct << (st.st_mode & 07777) << "\nuid=" << std::dec << st.st_uid << "\ngid=" << st.st_gid << "\n";
    if (!AtomicWrite(backup + ".meta", meta.str(), 0600, st.st_uid, st.st_gid)) return false;
    if (created) *created = true;
    return true;
}

bool BackupExists(const std::string& root, const std::string& hash) {
    return hash.size() == 64 && access(Join(Join(root, ".loliapp-backups"), "skip_login." + hash + ".bak").c_str(), R_OK) == 0;
}

bool RestoreBackup(const std::string& root, const std::string& hash, const struct stat& current) {
    const std::string backup = Join(Join(root, ".loliapp-backups"), "skip_login." + hash + ".bak");
    std::string content;
    struct stat ignored{};
    std::string error;
    if (!ReadRegularFile(backup, &content, &ignored, &error) || Sha256Text(content) != hash) return false;
    return AtomicWrite(Join(root, "skip_login.sh"), content, current.st_mode, current.st_uid, current.st_gid);
}

bool RemoveFileAndSync(const std::string& path, const std::string& dir) {
    if (unlink(path.c_str()) != 0 && errno != ENOENT) return false;
    const int fd = open(dir.c_str(), O_RDONLY | O_DIRECTORY | O_CLOEXEC);
    if (fd < 0) return false;
    const bool ok = fsync(fd) == 0;
    close(fd);
    return ok;
}

class ScopedFileLock {
public:
    explicit ScopedFileLock(const std::string& path) {
        fd_ = open(path.c_str(), O_RDWR | O_CREAT | O_CLOEXEC | O_NOFOLLOW, 0600);
        if (fd_ >= 0 && flock(fd_, LOCK_EX) != 0) { close(fd_); fd_ = -1; }
    }
    ~ScopedFileLock() { if (fd_ >= 0) { flock(fd_, LOCK_UN); close(fd_); } }
    bool ok() const { return fd_ >= 0; }
private:
    int fd_ = -1;
};

}  // namespace

StartupHookManager::StartupHookManager(std::string root) : root_(std::move(root)) {}

StartupHookStatus StartupHookManager::Inspect() const {
    StartupHookStatus status;
    const std::string path = Join(root_, "skip_login.sh");
    std::string content;
    struct stat st{};
    std::string error;
    if (!ReadRegularFile(path, &content, &st, &error)) {
        if (error == "missing") return status;
        status.state = (error == "unsafe_file_type" || error == "file_too_large") ? "conflict" : "error";
        status.errorCategory = error;
        return status;
    }
    if (!IsSafeText(content)) { status.state = "conflict"; status.errorCategory = "invalid_text"; return status; }
    const ParsedScript parsed = ParseScript(content);
    if (!parsed.valid) { status.state = "conflict"; status.errorCategory = parsed.error; return status; }
    status.managed = parsed.managed;
    status.backupAvailable = parsed.managed && BackupExists(root_, parsed.originalHash);
    if (parsed.managed) status.state = parsed.created ? "loli_created" : "managed_external";
    else if (IsLegacyLoliScript(content)) status.state = "legacy_loli";
    else status.state = "external";
    return status;
}

StartupHookResult StartupHookManager::Reconcile(const StartupHookConfig& config) const {
    std::lock_guard<std::mutex> processLock(ProcessMutex());
    StartupHookResult result;
    const std::string mainPath = Join(root_, "skip_login.sh");
    const std::string companionPath = Join(root_, "loliapp_startup.sh");
    std::string content;
    struct stat st{};
    std::string readError;
    const bool exists = ReadRegularFile(mainPath, &content, &st, &readError);
    if (!exists && readError != "missing") {
        result.errorCategory = readError;
        return result;
    }
    if (!config.enabled() && !exists) {
        result.ok = true;
        result.result = "unchanged";
        result.originalPreserved = true;
        return result;
    }
    if (exists && !IsSafeText(content)) { result.errorCategory = "invalid_text"; return result; }
    ParsedScript parsed;
    if (exists) parsed = ParseScript(content);
    if (!parsed.valid) { result.errorCategory = parsed.error; return result; }
    const bool legacy = exists && !parsed.managed && IsLegacyLoliScript(content);
    if (!config.enabled() && exists && !parsed.managed && !legacy) {
        result.ok = true;
        result.result = "unchanged";
        result.originalPreserved = true;
        return result;
    }

    if (!EnsureDirectory(root_, 0755)) { result.errorCategory = "directory_unavailable"; return result; }
    ScopedFileLock fileLock(Join(root_, ".loliapp.lock"));
    if (!fileLock.ok()) { result.errorCategory = "lock_failed"; return result; }

    // Re-read under the cross-process lock.
    content.clear();
    readError.clear();
    const bool lockedExists = ReadRegularFile(mainPath, &content, &st, &readError);
    if (!lockedExists && readError != "missing") { result.errorCategory = readError; return result; }
    if (lockedExists && !IsSafeText(content)) { result.errorCategory = "invalid_text"; return result; }
    parsed = lockedExists ? ParseScript(content) : ParsedScript{};
    if (!parsed.valid) { result.errorCategory = parsed.error; return result; }
    const bool lockedLegacy = lockedExists && !parsed.managed && IsLegacyLoliScript(content);

    if (!config.enabled()) {
        if (lockedLegacy) {
            if (!WriteBackup(root_, content, st, &result.backupCreated)) { result.errorCategory = "backup_failed"; return result; }
            if (!RemoveFileAndSync(mainPath, root_)) { result.errorCategory = "remove_failed"; return result; }
            RemoveFileAndSync(companionPath, root_);
            result.ok = true;
            result.result = "legacy_migrated";
            result.originalPreserved = false;
            return result;
        }
        if (!parsed.managed) {
            result.ok = true;
            result.result = "unchanged";
            result.originalPreserved = true;
            return result;
        }
        bool restored = false;
        if (!parsed.originalHash.empty() && Sha256Text(parsed.withoutManagedBlock) == parsed.originalHash &&
            BackupExists(root_, parsed.originalHash)) {
            restored = RestoreBackup(root_, parsed.originalHash, st);
            if (!restored) { result.errorCategory = "restore_failed"; return result; }
        } else if (parsed.created && TrimLine(parsed.withoutManagedBlock).empty()) {
            restored = RemoveFileAndSync(mainPath, root_);
            if (!restored) { result.errorCategory = "remove_failed"; return result; }
        } else {
            restored = AtomicWrite(mainPath, parsed.withoutManagedBlock, st.st_mode, st.st_uid, st.st_gid);
            if (!restored) { result.errorCategory = "write_failed"; return result; }
        }
        if (!RemoveFileAndSync(companionPath, root_)) { result.errorCategory = "companion_remove_failed"; return result; }
        result.ok = true;
        result.result = "removed";
        result.originalPreserved = !parsed.created;
        return result;
    }

    bool created = !lockedExists || lockedLegacy || parsed.created;
    std::string original = lockedExists ? (parsed.managed ? parsed.withoutManagedBlock : content) : std::string();
    mode_t mode = lockedExists ? st.st_mode : 0755;
    uid_t uid = lockedExists ? st.st_uid : geteuid();
    gid_t gid = lockedExists ? st.st_gid : getegid();
    if (lockedExists && !parsed.managed) {
        if (!WriteBackup(root_, content, st, &result.backupCreated)) { result.errorCategory = "backup_failed"; return result; }
        if (lockedLegacy) original.clear();
    } else if (lockedExists && parsed.managed && !parsed.created &&
               !parsed.originalHash.empty() && Sha256Text(original) != parsed.originalHash) {
        // Another owner edited its part while our hook was installed.  Preserve
        // this new external baseline before refreshing our metadata block.
        if (!WriteBackup(root_, original, st, &result.backupCreated)) { result.errorCategory = "backup_failed"; return result; }
    }
    const std::string originalHash = Sha256Text(original);
    const std::string nextMain = InsertHook(original, originalHash, created);
    const std::string nextCompanion = BuildCompanion(config);
    if (parsed.managed && nextMain == content) {
        std::string oldCompanion;
        struct stat companionStat{};
        std::string companionError;
        if (ReadRegularFile(companionPath, &oldCompanion, &companionStat, &companionError) && oldCompanion == nextCompanion) {
            result.ok = true;
            result.result = "unchanged";
            result.originalPreserved = !created;
            return result;
        }
    }
    std::string oldCompanion;
    struct stat oldCompanionStat{};
    std::string oldCompanionError;
    const bool hadCompanion = ReadRegularFile(companionPath, &oldCompanion, &oldCompanionStat, &oldCompanionError);
    if (!hadCompanion && oldCompanionError != "missing") { result.errorCategory = oldCompanionError; return result; }
    if (!AtomicWrite(companionPath, nextCompanion, 0755, uid, gid)) { result.errorCategory = "companion_write_failed"; return result; }
    if (!AtomicWrite(mainPath, nextMain, mode, uid, gid)) {
        if (hadCompanion) {
            AtomicWrite(companionPath, oldCompanion, oldCompanionStat.st_mode, oldCompanionStat.st_uid, oldCompanionStat.st_gid);
        } else {
            RemoveFileAndSync(companionPath, root_);
        }
        result.errorCategory = "write_failed";
        return result;
    }
    result.ok = true;
    result.result = lockedLegacy ? "legacy_migrated" : (lockedExists ? (parsed.managed ? "updated" : "installed") : "installed");
    result.originalPreserved = lockedExists && !lockedLegacy;
    return result;
}

}  // namespace loli::startup

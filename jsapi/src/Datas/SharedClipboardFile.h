#pragma once
#include <sys/file.h>
#include <sys/stat.h>
#include <fcntl.h>
#include <unistd.h>
#include <cerrno>
#include <cstdio>
#include <cstdlib>
#include <stdexcept>
#include <string>
#include <vector>

// This lock name is also used by CloudBrowser's isolated keyboard module.
// Keep the lock inode stable when atomically replacing the history file.
class SharedClipboardFile {
public:
    explicit SharedClipboardFile(const std::string& directory)
        : directory_(directory), path_(directory + "tools_clipboard_history.db"), lock_(-1) {
        lock_ = ::open((directory_ + ".cloudbrowser-keyboard.lock").c_str(),
                       O_CREAT | O_RDWR | O_NOFOLLOW | O_CLOEXEC, 0600);
        if (lock_ < 0) throw std::runtime_error("Clipboard lock unavailable");
        struct stat st;
        if (::fstat(lock_, &st) != 0 || !S_ISREG(st.st_mode)) {
            ::close(lock_); lock_ = -1; throw std::runtime_error("Invalid clipboard lock");
        }
        int result;
        do { result = ::flock(lock_, LOCK_EX); } while (result < 0 && errno == EINTR);
        if (result < 0) { ::close(lock_); lock_ = -1; throw std::runtime_error("Clipboard lock failed"); }
    }
    ~SharedClipboardFile() { if (lock_ >= 0) { ::flock(lock_, LOCK_UN); ::close(lock_); } }
    SharedClipboardFile(const SharedClipboardFile&) = delete;
    SharedClipboardFile& operator=(const SharedClipboardFile&) = delete;

    std::string read() const {
        int fd = ::open(path_.c_str(), O_RDONLY | O_NOFOLLOW | O_CLOEXEC | O_NONBLOCK);
        if (fd < 0) {
            if (errno == ENOENT) return "[]";
            throw std::runtime_error("Clipboard read failed");
        }
        struct stat st;
        if (::fstat(fd, &st) != 0 || !S_ISREG(st.st_mode) || st.st_size > 1024 * 1024) {
            ::close(fd); throw std::runtime_error("Invalid clipboard file");
        }
        std::string value; char buffer[4096];
        while (true) {
            ssize_t count = ::read(fd, buffer, sizeof(buffer));
            if (count < 0 && errno == EINTR) continue;
            if (count < 0) { ::close(fd); throw std::runtime_error("Clipboard read failed"); }
            if (!count) break;
            value.append(buffer, static_cast<size_t>(count));
            if (value.size() > 1024 * 1024) { ::close(fd); throw std::runtime_error("Clipboard file too large"); }
        }
        ::close(fd);
        return value;
    }

    void write(const std::string& value) const {
        if (value.size() > 1024 * 1024) throw std::runtime_error("Clipboard file too large");
        std::string name = path_ + ".tmp.XXXXXX";
        std::vector<char> temporary(name.begin(), name.end()); temporary.push_back('\0');
        int fd = ::mkstemp(temporary.data());
        if (fd < 0) throw std::runtime_error("Clipboard write unavailable");
        bool ok = true; size_t offset = 0;
        while (offset < value.size()) {
            ssize_t count = ::write(fd, value.data() + offset, value.size() - offset);
            if (count < 0 && errno == EINTR) continue;
            if (count <= 0) { ok = false; break; }
            offset += static_cast<size_t>(count);
        }
        if (::fsync(fd) != 0) ok = false;
        if (::close(fd) != 0) ok = false;
        if (!ok || ::rename(temporary.data(), path_.c_str()) != 0) {
            ::unlink(temporary.data()); throw std::runtime_error("Clipboard commit failed");
        }
        syncDirectory();
    }

    void remove() const {
        if (::unlink(path_.c_str()) != 0 && errno != ENOENT) throw std::runtime_error("Clipboard remove failed");
        syncDirectory();
    }

private:
    void syncDirectory() const {
        int fd = ::open(directory_.c_str(), O_RDONLY | O_DIRECTORY | O_CLOEXEC);
        if (fd >= 0) { ::fsync(fd); ::close(fd); }
    }
    std::string directory_, path_;
    int lock_;
};

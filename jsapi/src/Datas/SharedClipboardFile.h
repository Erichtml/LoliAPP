#pragma once
#include <sys/file.h>
#include <sys/stat.h>
#include <fcntl.h>
#include <unistd.h>
#include <cerrno>
#include <cstdlib>
#include <stdexcept>
#include <string>
#include <vector>
#include <cstdio>

// Calculator-only TXT store. All callers hold this stable lock across read/modify/commit.
class SharedClipboardFile {
public:
    explicit SharedClipboardFile(const std::string& directory)
        : directory_(directory), path_(directory + "tools_clipboard_history.txt"), lock_(-1) {
        lock_ = ::open((directory_ + ".calculator-clipboard.lock").c_str(), O_CREAT | O_RDWR | O_NOFOLLOW | O_CLOEXEC, 0600);
        if (lock_ < 0) throw std::runtime_error("CLIPBOARD_LOCK_UNAVAILABLE");
        struct stat st;
        if (::fstat(lock_, &st) != 0 || !S_ISREG(st.st_mode)) { ::close(lock_); lock_=-1; throw std::runtime_error("CLIPBOARD_LOCK_INVALID"); }
        int result;
        do { result=::flock(lock_, LOCK_EX | LOCK_NB); } while(result<0 && errno==EINTR);
        if(result<0) { ::close(lock_); lock_=-1; throw std::runtime_error("CLIPBOARD_BUSY"); }
    }
    ~SharedClipboardFile() { if(lock_>=0) { ::flock(lock_,LOCK_UN); ::close(lock_); } }
    SharedClipboardFile(const SharedClipboardFile&)=delete;
    SharedClipboardFile& operator=(const SharedClipboardFile&)=delete;
    bool read(std::string& value) const { return readPath(path_,value); }
    bool readLegacy(std::string& value) const { return readPath(directory_+"tools_clipboard_history.db",value); }
    void backupLegacy(const std::string& raw) const {
        const std::string backup=directory_+"tools_clipboard_history.db.backup";
        int fd=::open(backup.c_str(),O_WRONLY | O_CREAT | O_EXCL | O_NOFOLLOW | O_CLOEXEC,0600);
        if(fd<0) {
            // Reuse only a complete backup of this exact source; never overwrite one.
            if(errno==EEXIST) { std::string existing; if(readPath(backup,existing) && existing==raw) { syncDirectory(false); return; } }
            throw std::runtime_error("CLIPBOARD_BACKUP_FAILED");
        }
        bool ok=writeAll(fd,raw); if(::fsync(fd)!=0)ok=false; if(::close(fd)!=0)ok=false;
        if(!ok) { ::unlink(backup.c_str()); throw std::runtime_error("CLIPBOARD_BACKUP_FAILED"); }
        syncDirectory(false);
    }
    void write(const std::string& value) const {
        if(value.size()>1024*1024) throw std::runtime_error("CLIPBOARD_FILE_TOO_LARGE");
        std::string name=path_+".tmp.XXXXXX";
        std::vector<char> tmp(name.begin(),name.end());tmp.push_back('\0');
        int fd=::mkstemp(tmp.data());
        if(fd<0)throw std::runtime_error("CLIPBOARD_WRITE_FAILED");
        bool ok=writeAll(fd,value);if(::fsync(fd)!=0)ok=false;if(::close(fd)!=0)ok=false;
        if(!ok || ::rename(tmp.data(),path_.c_str())!=0) { ::unlink(tmp.data());throw std::runtime_error("CLIPBOARD_COMMIT_FAILED"); }
        // Rename already happened: do not claim the previous contents survived this error.
        syncDirectory(true);
    }
private:
    static bool writeAll(int fd,const std::string& value) {
        size_t offset=0;
        while(offset<value.size()) { ssize_t n=::write(fd,value.data()+offset,value.size()-offset);if(n<0 && errno==EINTR)continue;if(n<=0)return false;offset+=static_cast<size_t>(n); }
        return true;
    }
    static bool readPath(const std::string& path,std::string& value) {
        int fd=::open(path.c_str(),O_RDONLY | O_NOFOLLOW | O_CLOEXEC | O_NONBLOCK);
        if(fd<0) { if(errno==ENOENT)return false;throw std::runtime_error("CLIPBOARD_READ_FAILED"); }
        struct stat st;
        if(::fstat(fd,&st)!=0 || !S_ISREG(st.st_mode) || st.st_size>1024*1024) { ::close(fd);throw std::runtime_error("CLIPBOARD_FILE_INVALID"); }
        value.clear();char buffer[4096];
        try {
            for(;;) { ssize_t n=::read(fd,buffer,sizeof(buffer));if(n<0 && errno==EINTR)continue;if(n<0)throw std::runtime_error("CLIPBOARD_READ_FAILED");if(!n)break;value.append(buffer,static_cast<size_t>(n));if(value.size()>1024*1024)throw std::runtime_error("CLIPBOARD_FILE_TOO_LARGE"); }
        } catch(...) { ::close(fd);throw; }
        ::close(fd);return true;
    }
    void syncDirectory(bool committed) const {
        int fd=::open(directory_.c_str(),O_RDONLY | O_DIRECTORY | O_CLOEXEC);
        bool ok=fd>=0;
        if(fd>=0) { int result;do {result=::fsync(fd);}while(result<0 && errno==EINTR);if(result<0)ok=false;if(::close(fd)!=0)ok=false; }
        if(!ok)throw std::runtime_error(committed?"CLIPBOARD_COMMITTED_DURABILITY_UNKNOWN":"CLIPBOARD_BACKUP_DURABILITY_UNKNOWN");
    }
    std::string directory_,path_;
    int lock_;
};

#include "CurlRuntime.hpp"

#include <cstdlib>
#include <sstream>
#include <unordered_set>
#include <vector>

#include <dlfcn.h>
#include <unistd.h>

namespace {

std::string DirName(const char* path) {
    if (path == nullptr || *path == '\0') {
        return {};
    }

    std::string value(path);
    const size_t slash = value.find_last_of('/');
    if (slash == std::string::npos) {
        return ".";
    }
    if (slash == 0) {
        return "/";
    }
    return value.substr(0, slash);
}

std::string JoinPath(const std::string& base, const std::string& leaf) {
    if (base.empty()) {
        return leaf;
    }
    if (leaf.empty()) {
        return base;
    }
    if (base.back() == '/') {
        return base + leaf;
    }
    return base + "/" + leaf;
}

std::string GetSelfDir() {
    Dl_info info{};
    if (dladdr(reinterpret_cast<void*>(&GetSelfDir), &info) == 0 || info.dli_fname == nullptr) {
        return {};
    }
    return DirName(info.dli_fname);
}

std::string GetCurrentDir() {
    char buffer[4096];
    if (getcwd(buffer, sizeof(buffer)) == nullptr) {
        return {};
    }
    return buffer;
}

std::vector<std::string> BuildCandidates(const char* soname) {
    std::vector<std::string> candidates;
    std::unordered_set<std::string> seen;

    auto pushUnique = [&](const std::string& candidate) {
        if (candidate.empty() || !seen.insert(candidate).second) {
            return;
        }
        candidates.push_back(candidate);
    };

    if (const char* envDir = std::getenv("LOLIAPP_JSAPI_LIBDIR"); envDir && *envDir) {
        pushUnique(JoinPath(envDir, soname));
    }

    const std::string selfDir = GetSelfDir();
    if (!selfDir.empty()) {
        pushUnique(JoinPath(selfDir, soname));
        pushUnique(JoinPath(selfDir, std::string("../lib/") + soname));
        pushUnique(JoinPath(selfDir, std::string("../../jsapi/lib/") + soname));
    }

    const std::string cwd = GetCurrentDir();
    if (!cwd.empty()) {
        pushUnique(JoinPath(cwd, soname));
        pushUnique(JoinPath(cwd, std::string("ui/libs/") + soname));
        pushUnique(JoinPath(cwd, std::string("jsapi/lib/") + soname));
    }

    pushUnique(soname);
    return candidates;
}

}  // namespace

CurlRuntime& CurlRuntime::Instance() {
    static CurlRuntime runtime;
    return runtime;
}

bool CurlRuntime::EnsureLoaded() {
    std::lock_guard<std::mutex> lock(mutex_);
    if (loaded_) {
        return true;
    }
    if (attempted_) {
        return false;
    }
    attempted_ = true;
    return LoadLocked();
}

CURL* CurlRuntime::EasyInit() {
    if (!EnsureLoaded()) {
        return nullptr;
    }
    return easy_init_ ? easy_init_() : nullptr;
}

CURLcode CurlRuntime::EasyPerform(CURL* handle) const {
    return easy_perform_ ? easy_perform_(handle) : CURLE_FAILED_INIT;
}

void CurlRuntime::EasyCleanup(CURL* handle) const {
    if (easy_cleanup_) {
        easy_cleanup_(handle);
    }
}

const char* CurlRuntime::EasyStrerror(CURLcode code) const {
    if (easy_strerror_) {
        return easy_strerror_(code);
    }
    if (!loadError_.empty()) {
        return loadError_.c_str();
    }
    return "libcurl runtime is not loaded";
}

curl_slist* CurlRuntime::SlistAppend(curl_slist* list, const char* header) const {
    return slist_append_ ? slist_append_(list, header) : nullptr;
}

void CurlRuntime::SlistFreeAll(curl_slist* list) const {
    if (slist_free_all_) {
        slist_free_all_(list);
    }
}

CURLcode CurlRuntime::EasySend(CURL* handle, const void* buffer, size_t len, size_t* sent) const {
    return easy_send_ ? easy_send_(handle, buffer, len, sent) : CURLE_FAILED_INIT;
}

CURLcode CurlRuntime::EasyRecv(CURL* handle, void* buffer, size_t len, size_t* received) const {
    return easy_recv_ ? easy_recv_(handle, buffer, len, received) : CURLE_FAILED_INIT;
}

bool CurlRuntime::LoadLocked() {
    std::vector<std::string> errors;

    for (const auto& candidate : BuildCandidates("libcurl.so")) {
        dlerror();
        handle_ = dlopen(candidate.c_str(), RTLD_NOW | RTLD_LOCAL);
        if (handle_ != nullptr) {
            break;
        }

        const char* err = dlerror();
        std::ostringstream oss;
        oss << candidate << ": " << (err ? err : "unknown dlopen error");
        errors.push_back(oss.str());
    }

    if (handle_ == nullptr) {
        std::ostringstream oss;
        oss << "Failed to load libcurl.so";
        if (!errors.empty()) {
            oss << " (tried: ";
            for (size_t i = 0; i < errors.size(); ++i) {
                if (i > 0) {
                    oss << " | ";
                }
                oss << errors[i];
            }
            oss << ")";
        }
        loadError_ = oss.str();
        return false;
    }

    if (!LoadSymbol("curl_easy_init", reinterpret_cast<void**>(&easy_init_)) ||
        !LoadSymbol("curl_easy_setopt", reinterpret_cast<void**>(&easy_setopt_)) ||
        !LoadSymbol("curl_easy_perform", reinterpret_cast<void**>(&easy_perform_)) ||
        !LoadSymbol("curl_easy_cleanup", reinterpret_cast<void**>(&easy_cleanup_)) ||
        !LoadSymbol("curl_easy_getinfo", reinterpret_cast<void**>(&easy_getinfo_)) ||
        !LoadSymbol("curl_easy_strerror", reinterpret_cast<void**>(&easy_strerror_)) ||
        !LoadSymbol("curl_slist_append", reinterpret_cast<void**>(&slist_append_)) ||
        !LoadSymbol("curl_slist_free_all", reinterpret_cast<void**>(&slist_free_all_)) ||
        !LoadSymbol("curl_easy_send", reinterpret_cast<void**>(&easy_send_)) ||
        !LoadSymbol("curl_easy_recv", reinterpret_cast<void**>(&easy_recv_))) {
        dlclose(handle_);
        handle_ = nullptr;
        return false;
    }

    loaded_ = true;
    loadError_.clear();
    return true;
}

bool CurlRuntime::LoadSymbol(const char* name, void** target) {
    dlerror();
    void* symbol = dlsym(handle_, name);
    const char* err = dlerror();
    if (err != nullptr) {
        loadError_ = std::string("Failed to resolve libcurl symbol ") + name + ": " + err;
        if (target) {
            *target = nullptr;
        }
        return false;
    }

    if (target) {
        *target = symbol;
    }
    return true;
}

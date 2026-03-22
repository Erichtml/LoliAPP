#pragma once

#include <curl/curl.h>

#include <mutex>
#include <string>

class CurlRuntime {
public:
    static CurlRuntime& Instance();

    bool EnsureLoaded();
    const std::string& GetLoadError() const { return loadError_; }

    CURL* EasyInit();

    template <typename T>
    CURLcode EasySetopt(CURL* handle, CURLoption option, T value) const {
        return easy_setopt_ ? easy_setopt_(handle, option, value) : CURLE_FAILED_INIT;
    }

    CURLcode EasyPerform(CURL* handle) const;
    void EasyCleanup(CURL* handle) const;

    template <typename T>
    CURLcode EasyGetinfo(CURL* handle, CURLINFO info, T* value) const {
        return easy_getinfo_ ? easy_getinfo_(handle, info, value) : CURLE_FAILED_INIT;
    }

    const char* EasyStrerror(CURLcode code) const;
    curl_slist* SlistAppend(curl_slist* list, const char* header) const;
    void SlistFreeAll(curl_slist* list) const;
    CURLcode EasySend(CURL* handle, const void* buffer, size_t len, size_t* sent) const;
    CURLcode EasyRecv(CURL* handle, void* buffer, size_t len, size_t* received) const;

private:
    CurlRuntime() = default;

    bool LoadLocked();
    bool LoadSymbol(const char* name, void** target);

    using EasyInitFn = CURL* (*)(void);
    using EasySetoptFn = CURLcode (*)(CURL*, CURLoption, ...);
    using EasyPerformFn = CURLcode (*)(CURL*);
    using EasyCleanupFn = void (*)(CURL*);
    using EasyGetinfoFn = CURLcode (*)(CURL*, CURLINFO, ...);
    using EasyStrerrorFn = const char* (*)(CURLcode);
    using SlistAppendFn = curl_slist* (*)(curl_slist*, const char*);
    using SlistFreeAllFn = void (*)(curl_slist*);
    using EasySendFn = CURLcode (*)(CURL*, const void*, size_t, size_t*);
    using EasyRecvFn = CURLcode (*)(CURL*, void*, size_t, size_t*);

    mutable std::mutex mutex_;
    bool attempted_ = false;
    bool loaded_ = false;
    void* handle_ = nullptr;
    std::string loadError_;

    EasyInitFn easy_init_ = nullptr;
    EasySetoptFn easy_setopt_ = nullptr;
    EasyPerformFn easy_perform_ = nullptr;
    EasyCleanupFn easy_cleanup_ = nullptr;
    EasyGetinfoFn easy_getinfo_ = nullptr;
    EasyStrerrorFn easy_strerror_ = nullptr;
    SlistAppendFn slist_append_ = nullptr;
    SlistFreeAllFn slist_free_all_ = nullptr;
    EasySendFn easy_send_ = nullptr;
    EasyRecvFn easy_recv_ = nullptr;
};

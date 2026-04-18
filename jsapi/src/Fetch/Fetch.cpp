#include "Fetch.hpp"
#include "CurlRuntime.hpp"
#include "loli_log.h"
#include <algorithm>
#include <iostream>
#include <cstring>
#include <random>
#include <sstream>
#include <iomanip>
#include <memory>
#include <chrono>

#ifdef _WIN32
#include <winsock2.h>
#include <ws2tcpip.h>
#else
#include <sys/select.h>
#include <unistd.h>
#include <poll.h>
#endif

// ============================================================
// Base64 编码（用于 WebSocket 握手）
// ============================================================

static const char base64_chars[] =
    "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";

static std::string Base64Encode(const unsigned char* data, size_t len) {
    std::string ret;
    int i = 0;
    unsigned char char_array_3[3];
    unsigned char char_array_4[4];

    while (len--) {
        char_array_3[i++] = *(data++);
        if (i == 3) {
            char_array_4[0] = (char_array_3[0] & 0xfc) >> 2;
            char_array_4[1] = ((char_array_3[0] & 0x03) << 4) + ((char_array_3[1] & 0xf0) >> 4);
            char_array_4[2] = ((char_array_3[1] & 0x0f) << 2) + ((char_array_3[2] & 0xc0) >> 6);
            char_array_4[3] = char_array_3[2] & 0x3f;
            for (i = 0; i < 4; i++) ret += base64_chars[char_array_4[i]];
            i = 0;
        }
    }
    if (i) {
        for (int j = i; j < 3; j++) char_array_3[j] = '\0';
        char_array_4[0] = (char_array_3[0] & 0xfc) >> 2;
        char_array_4[1] = ((char_array_3[0] & 0x03) << 4) + ((char_array_3[1] & 0xf0) >> 4);
        char_array_4[2] = ((char_array_3[1] & 0x0f) << 2) + ((char_array_3[2] & 0xc0) >> 6);
        for (int j = 0; j < i + 1; j++) ret += base64_chars[char_array_4[j]];
        while (i++ < 3) ret += '=';
    }
    return ret;
}

// 生成 16 字节随机 WebSocket key (修复: 使用 thread_local 防止 std::random_device 卡顿)
static std::string GenerateWSKey() {
    unsigned char bytes[16];
    static thread_local std::mt19937 gen(std::random_device{}());
    std::uniform_int_distribution<> dis(0, 255);
    for (int i = 0; i < 16; i++) bytes[i] = (unsigned char)dis(gen);
    return Base64Encode(bytes, 16);
}

// ============================================================
// URL 解析辅助
// ============================================================

struct ParsedURL {
    std::string scheme;  // "ws", "wss", "http", "https"
    std::string host;
    int port;
    std::string path;
};

static ParsedURL ParseWebSocketURL(const std::string& url) {
    ParsedURL result;
    result.port = 80;
    result.path = "/";

    std::string remaining = url;

    // scheme
    size_t schemeEnd = remaining.find("://");
    if (schemeEnd != std::string::npos) {
        result.scheme = remaining.substr(0, schemeEnd);
        remaining = remaining.substr(schemeEnd + 3);
    } else {
        result.scheme = "ws";
    }

    if (result.scheme == "wss" || result.scheme == "https") {
        result.port = 443;
    }

    // path
    size_t pathStart = remaining.find('/');
    if (pathStart != std::string::npos) {
        result.path = remaining.substr(pathStart);
        remaining = remaining.substr(0, pathStart);
    }

    // host:port
    size_t colonPos = remaining.find(':');
    if (colonPos != std::string::npos) {
        result.host = remaining.substr(0, colonPos);
        result.port = std::atoi(remaining.substr(colonPos + 1).c_str());
    } else {
        result.host = remaining;
    }

    return result;
}

static bool EnsureCurlRuntime(std::string* errorOut = nullptr) {
    CurlRuntime& curl = CurlRuntime::Instance();
    if (curl.EnsureLoaded()) {
        return true;
    }
    if (errorOut != nullptr) {
        *errorOut = curl.GetLoadError().empty() ? "Failed to load libcurl.so" : curl.GetLoadError();
    }
    return false;
}

#ifdef curl_easy_setopt
#undef curl_easy_setopt
#endif
#ifdef curl_easy_getinfo
#undef curl_easy_getinfo
#endif
#define curl_easy_init CurlRuntime::Instance().EasyInit
#define curl_easy_cleanup CurlRuntime::Instance().EasyCleanup
#define curl_easy_perform CurlRuntime::Instance().EasyPerform
#define curl_easy_strerror CurlRuntime::Instance().EasyStrerror
#define curl_easy_setopt CurlRuntime::Instance().EasySetopt
#define curl_easy_getinfo CurlRuntime::Instance().EasyGetinfo
#define curl_slist_append CurlRuntime::Instance().SlistAppend
#define curl_slist_free_all CurlRuntime::Instance().SlistFreeAll
#define curl_easy_send CurlRuntime::Instance().EasySend
#define curl_easy_recv CurlRuntime::Instance().EasyRecv

// ============================================================
// 1. LibCurl 核心执行逻辑 (同步，普通 fetch)
// ============================================================

static size_t WriteCallback(void* contents, size_t size, size_t nmemb, void* userp) {
    ((std::string*)userp)->append((char*)contents, size * nmemb);
    return size * nmemb;
}

static size_t HeaderCallback(char* buffer, size_t size, size_t nitems, void* userp) {
    auto* headers = (std::unordered_map<std::string, std::string>*)userp;
    std::string line(buffer, size * nitems);
    size_t colon = line.find(':');
    if (colon != std::string::npos) {
        std::string key = line.substr(0, colon);
        std::string val = line.substr(colon + 1);
        
        // 安全的 trim
        auto trim = [](std::string& s) {
            size_t start = s.find_first_not_of(" \t\r\n");
            if (start == std::string::npos) {
                s.clear();
                return;
            }
            size_t end = s.find_last_not_of(" \t\r\n");
            s = s.substr(start, end - start + 1);
        };
        
        trim(key);
        trim(val);
        
        if (!key.empty()) {
            (*headers)[key] = val;
        }
    }
    return size * nitems;
}

static FetchResponseData ExecuteCurlInternal(const std::string& url, const FetchOptionsData& options) {
    FetchResponseData result;
    result.url = url;
    result.success = false;
    if (!options.body.empty()) {
        std::string bodyPreview = options.body.substr(0, 512);
        LOG_N("[Fetch] >> %s %s | body(%zu): %s",
              options.method.c_str(), url.c_str(), options.body.size(), bodyPreview.c_str());
    } else {
        LOG_N("[Fetch] >> %s %s", options.method.c_str(), url.c_str());
    }

    if (!EnsureCurlRuntime(&result.errorMsg)) {
        LOG_E("[Fetch] %s", result.errorMsg.c_str());
        return result;
    }

    CURL* curl = curl_easy_init();
    if (!curl) {
        result.errorMsg = "Failed to initialize CURL";
        LOG_E("[Fetch] CURL 初始化失败");
        return result;
    }

    struct curl_slist* headerList = nullptr;

    auto cleanup = [&]() {
        if (headerList) {
            curl_slist_free_all(headerList);
            headerList = nullptr;
        }
        if (curl) {
            curl_easy_cleanup(curl);
            curl = nullptr;
        }
    };

    curl_easy_setopt(curl, CURLOPT_URL, url.c_str());
    curl_easy_setopt(curl, CURLOPT_TIMEOUT, options.timeout);
    curl_easy_setopt(curl, CURLOPT_FOLLOWLOCATION, options.followRedirects ? 1L : 0L);
    curl_easy_setopt(curl, CURLOPT_SSL_VERIFYPEER, 0L);
    curl_easy_setopt(curl, CURLOPT_SSL_VERIFYHOST, 0L);
    curl_easy_setopt(curl, CURLOPT_NOSIGNAL, 1L);

    curl_easy_setopt(curl, CURLOPT_WRITEFUNCTION, WriteCallback);
    curl_easy_setopt(curl, CURLOPT_WRITEDATA, &result.body);
    curl_easy_setopt(curl, CURLOPT_HEADERFUNCTION, HeaderCallback);
    curl_easy_setopt(curl, CURLOPT_HEADERDATA, &result.headers);

    for (const auto& [k, v] : options.headers) {
        headerList = curl_slist_append(headerList, (k + ": " + v).c_str());
    }
    if (headerList) {
        curl_easy_setopt(curl, CURLOPT_HTTPHEADER, headerList);
    }

    std::string method = options.method;
    std::transform(method.begin(), method.end(), method.begin(), ::toupper);

    if (method == "POST" || method == "PUT" || method == "PATCH") {
        if (method == "POST") {
            curl_easy_setopt(curl, CURLOPT_POST, 1L);
        } else {
            curl_easy_setopt(curl, CURLOPT_CUSTOMREQUEST, method.c_str());
        }
        if (!options.body.empty()) {
            curl_easy_setopt(curl, CURLOPT_COPYPOSTFIELDS, options.body.c_str());
        }
    } else if (method != "GET") {
        curl_easy_setopt(curl, CURLOPT_CUSTOMREQUEST, method.c_str());
    }

    CURLcode res = curl_easy_perform(curl);
    if (res == CURLE_OK) {
        result.success = true;
        curl_easy_getinfo(curl, CURLINFO_RESPONSE_CODE, &result.status);
        std::string bodyPreview = result.body.substr(0, 512);
        LOG_N("[Fetch] %s %s -> HTTP %ld (%zu bytes) | %s",
              options.method.c_str(), url.c_str(), result.status,
              result.body.size(), bodyPreview.c_str());
    } else {
        result.success = false;
        LOG_E("[Fetch] %s %s -> CURL error: %s",
              options.method.c_str(), url.c_str(), curl_easy_strerror(res));
        result.errorMsg = curl_easy_strerror(res);
    }

    cleanup();
    return result;
}

// ============================================================
// 2. StreamSession 实现
// ============================================================

StreamSession::StreamSession(uint32_t id) : sessionId(id) {}

StreamSession::~StreamSession() {
    Abort();
    if (workerThread.joinable()) {
        workerThread.join();
    }
}

void StreamSession::PushEvent(StreamEvent evt) {
    std::lock_guard<std::mutex> lock(eventMutex);
    pendingEvents.push_back(std::move(evt));
}

std::vector<StreamEvent> StreamSession::DrainEvents() {
    std::lock_guard<std::mutex> lock(eventMutex);
    std::vector<StreamEvent> result;
    result.swap(pendingEvents);
    return result;
}

size_t StreamSession::StreamWriteCallback(void* contents, size_t size, size_t nmemb, void* userp) {
    auto* session = static_cast<StreamSession*>(userp);
    if (session->aborted.load()) {
        return 0;
    }

    size_t totalSize = size * nmemb;

    if (!session->headerSent) {
        session->headerSent = true;
        
        long code = 0;
        CURL* handle = session->GetCurlHandle();
        if (handle) {
            curl_easy_getinfo(handle, CURLINFO_RESPONSE_CODE, &code);
        }
        session->currentStatus = code;

        StreamEvent hdrEvt;
        hdrEvt.type = StreamEventType::HEADER;
        hdrEvt.statusCode = code;
        hdrEvt.headers = session->currentHeaders;
        session->PushEvent(std::move(hdrEvt));
    }

    StreamEvent dataEvt;
    dataEvt.type = StreamEventType::DATA;
    dataEvt.data.assign((char*)contents, totalSize);
    session->PushEvent(std::move(dataEvt));

    return totalSize;
}

size_t StreamSession::StreamHeaderCallback(char* buffer, size_t size, size_t nitems, void* userp) {
    auto* session = static_cast<StreamSession*>(userp);
    std::string line(buffer, size * nitems);
    
    size_t colon = line.find(':');
    if (colon != std::string::npos) {
        std::string key = line.substr(0, colon);
        std::string val = line.substr(colon + 1);
        
        auto trim = [](std::string& s) {
            size_t start = s.find_first_not_of(" \t\r\n");
            if (start == std::string::npos) {
                s.clear();
                return;
            }
            size_t end = s.find_last_not_of(" \t\r\n");
            s = s.substr(start, end - start + 1);
        };
        
        trim(key);
        trim(val);
        
        if (!key.empty()) {
            session->currentHeaders[key] = val;
        }
    }
    
    return size * nitems;
}

CURL* StreamSession::GetCurlHandle() {
    std::lock_guard<std::mutex> lock(curlMutex);
    return curlHandle;
}

void StreamSession::SetCurlHandle(CURL* handle) {
    std::lock_guard<std::mutex> lock(curlMutex);
    curlHandle = handle;
}

void StreamSession::Start(const std::string& url, const FetchOptionsData& opts) {
    workerThread = std::thread([this, url, opts]() {
        std::string loadError;
        if (!EnsureCurlRuntime(&loadError)) {
            LOG_E("[Fetch] %s", loadError.c_str());
            PushEvent({StreamEventType::ERROR, loadError, 0, {}});
            finished.store(true);
            return;
        }

        CURL* curl = curl_easy_init();
        if (!curl) {
            LOG_E("[Fetch] Stream CURL 初始化失败");
            PushEvent({StreamEventType::ERROR, "Failed to initialize CURL", 0, {}});
            finished.store(true);
            return;
        }
        
        SetCurlHandle(curl);
        struct curl_slist* headerList = nullptr;

        auto cleanup = [&]() {
            if (headerList) {
                curl_slist_free_all(headerList);
                headerList = nullptr;
            }
            if (curl) {
                curl_easy_cleanup(curl);
                SetCurlHandle(nullptr);
            }
        };

        curl_easy_setopt(curl, CURLOPT_URL, url.c_str());
        curl_easy_setopt(curl, CURLOPT_FOLLOWLOCATION, opts.followRedirects ? 1L : 0L);
        curl_easy_setopt(curl, CURLOPT_SSL_VERIFYPEER, 0L);
        curl_easy_setopt(curl, CURLOPT_SSL_VERIFYHOST, 0L);
        curl_easy_setopt(curl, CURLOPT_NOSIGNAL, 1L);
        curl_easy_setopt(curl, CURLOPT_CONNECTTIMEOUT, opts.timeout > 0 ? opts.timeout : 30L);
        curl_easy_setopt(curl, CURLOPT_LOW_SPEED_LIMIT, 1L);
        curl_easy_setopt(curl, CURLOPT_LOW_SPEED_TIME, 300L);

        curl_easy_setopt(curl, CURLOPT_WRITEFUNCTION, StreamSession::StreamWriteCallback);
        curl_easy_setopt(curl, CURLOPT_WRITEDATA, this);
        curl_easy_setopt(curl, CURLOPT_HEADERFUNCTION, StreamSession::StreamHeaderCallback);
        curl_easy_setopt(curl, CURLOPT_HEADERDATA, this);

        for (const auto& [k, v] : opts.headers) {
            headerList = curl_slist_append(headerList, (k + ": " + v).c_str());
        }
        if (headerList) {
            curl_easy_setopt(curl, CURLOPT_HTTPHEADER, headerList);
        }

        std::string method = opts.method;
        std::transform(method.begin(), method.end(), method.begin(), ::toupper);

        if (method == "POST" || method == "PUT" || method == "PATCH") {
            if (method == "POST") {
                curl_easy_setopt(curl, CURLOPT_POST, 1L);
            } else {
                curl_easy_setopt(curl, CURLOPT_CUSTOMREQUEST, method.c_str());
            }
            if (!opts.body.empty()) {
                curl_easy_setopt(curl, CURLOPT_COPYPOSTFIELDS, opts.body.c_str());
            }
        } else if (method != "GET") {
            curl_easy_setopt(curl, CURLOPT_CUSTOMREQUEST, method.c_str());
        }

        CURLcode res = curl_easy_perform(curl);

        if (res == CURLE_OK || res == CURLE_WRITE_ERROR) {
            if (aborted.load()) {
                PushEvent({StreamEventType::ERROR, "Aborted", 0, {}});
            } else {
                PushEvent({StreamEventType::DONE, "", 0, {}});
            }
        } else {
            PushEvent({StreamEventType::ERROR, curl_easy_strerror(res), 0, {}});
        }

        cleanup();
        finished.store(true);
    });
}

void StreamSession::Abort() {
    aborted.store(true);
}

// ============================================================
// 2b. DownloadSession 实现 (直写磁盘，零内存缓冲)
// ============================================================

static uint64_t GetCurrentTimeMs() {
    return (uint64_t)std::chrono::duration_cast<std::chrono::milliseconds>(
        std::chrono::steady_clock::now().time_since_epoch()).count();
}

DownloadSession::DownloadSession(uint32_t id, const std::string& path)
    : sessionId(id), savePath(path) {}

DownloadSession::~DownloadSession() {
    Abort();
    if (workerThread.joinable()) {
        workerThread.join();
    }
    // fp 在 worker 线程结束时已关闭
}

void DownloadSession::PushEvent(DownloadEvent evt) {
    std::lock_guard<std::mutex> lock(eventMutex);
    pendingEvents.push_back(std::move(evt));
}

std::vector<DownloadEvent> DownloadSession::DrainEvents() {
    std::lock_guard<std::mutex> lock(eventMutex);
    std::vector<DownloadEvent> result;
    result.swap(pendingEvents);
    return result;
}

size_t DownloadSession::FileWriteCallback(void* contents, size_t size, size_t nmemb, void* userp) {
    auto* session = static_cast<DownloadSession*>(userp);
    if (session->aborted.load()) {
        return 0; // 返回 0 让 curl 中止
    }
    size_t written = fwrite(contents, size, nmemb, session->fp);
    return written;
}

int DownloadSession::ProgressCallback(void* clientp, curl_off_t dltotal, curl_off_t dlnow,
                                       curl_off_t ultotal, curl_off_t ulnow) {
    (void)ultotal; (void)ulnow;
    auto* session = static_cast<DownloadSession*>(clientp);
    if (session->aborted.load()) return 1; // 非零值中止传输

    // 节流：每 200ms 或每 256KB 才推送一次进度
    uint64_t now = GetCurrentTimeMs();
    int64_t bytesDelta = dlnow - session->lastReportedBytes;
    uint64_t timeDelta = now - session->lastReportTimeMs;

    if (timeDelta >= 200 || bytesDelta >= 256 * 1024) {
        DownloadEvent evt;
        evt.type = DownloadEventType::PROGRESS;
        evt.bytesDownloaded = (int64_t)dlnow;
        evt.totalBytes = dltotal > 0 ? (int64_t)dltotal : -1;
        session->PushEvent(std::move(evt));

        session->lastReportedBytes = dlnow;
        session->lastReportTimeMs = now;
    }
    return 0;
}

void DownloadSession::Start(const std::string& url, const FetchOptionsData& opts) {
    LOG_E("[Download] Start id=%u url=%s -> %s", sessionId, url.c_str(), savePath.c_str());
    workerThread = std::thread([this, url, opts]() {
        std::string loadError;
        if (!EnsureCurlRuntime(&loadError)) {
            LOG_E("[Download] CurlRuntime load failed: %s", loadError.c_str());
            PushEvent({DownloadEventType::ERROR, loadError, 0, -1, 0});
            finished.store(true);
            return;
        }

        // 打开目标文件
        fp = fopen(savePath.c_str(), "wb");
        if (!fp) {
            std::string err = "Failed to open file: " + savePath;
            LOG_E("[Download] %s (errno=%d: %s)", err.c_str(), errno, strerror(errno));
            PushEvent({DownloadEventType::ERROR, err, 0, -1, 0});
            finished.store(true);
            return;
        }
        LOG_E("[Download] File opened: %s", savePath.c_str());

        CURL* curl = curl_easy_init();
        if (!curl) {
            fclose(fp); fp = nullptr;
            LOG_E("[Download] CURL init failed");
            PushEvent({DownloadEventType::ERROR, "Failed to initialize CURL", 0, -1, 0});
            finished.store(true);
            return;
        }

        struct curl_slist* headerList = nullptr;

        curl_easy_setopt(curl, CURLOPT_URL, url.c_str());
        curl_easy_setopt(curl, CURLOPT_FOLLOWLOCATION, opts.followRedirects ? 1L : 0L);
        curl_easy_setopt(curl, CURLOPT_SSL_VERIFYPEER, 0L);
        curl_easy_setopt(curl, CURLOPT_SSL_VERIFYHOST, 0L);
        curl_easy_setopt(curl, CURLOPT_NOSIGNAL, 1L);
        curl_easy_setopt(curl, CURLOPT_CONNECTTIMEOUT, 30L);
        // 不设全局 TIMEOUT —— 大文件传输可能很慢
        curl_easy_setopt(curl, CURLOPT_LOW_SPEED_LIMIT, 1L);
        curl_easy_setopt(curl, CURLOPT_LOW_SPEED_TIME, 120L);

        // 核心：写回调直接 fwrite 到磁盘
        curl_easy_setopt(curl, CURLOPT_WRITEFUNCTION, DownloadSession::FileWriteCallback);
        curl_easy_setopt(curl, CURLOPT_WRITEDATA, this);

        // 进度回调
        curl_easy_setopt(curl, CURLOPT_XFERINFOFUNCTION, DownloadSession::ProgressCallback);
        curl_easy_setopt(curl, CURLOPT_XFERINFODATA, this);
        curl_easy_setopt(curl, CURLOPT_NOPROGRESS, 0L);

        // 请求头
        for (const auto& [k, v] : opts.headers) {
            headerList = curl_slist_append(headerList, (k + ": " + v).c_str());
        }
        if (headerList) {
            curl_easy_setopt(curl, CURLOPT_HTTPHEADER, headerList);
        }

        lastReportTimeMs = GetCurrentTimeMs();
        lastReportedBytes = 0;

        LOG_E("[Download] Starting curl_easy_perform...");
        CURLcode res = curl_easy_perform(curl);
        LOG_E("[Download] curl_easy_perform returned: %d (%s)", (int)res, curl_easy_strerror(res));

        // 先关闭文件确保刷盘
        if (fp) { fclose(fp); fp = nullptr; }

        if (res == CURLE_OK) {
            long httpCode = 0;
            curl_easy_getinfo(curl, CURLINFO_RESPONSE_CODE, &httpCode);
            LOG_E("[Download] HTTP %ld -> %s", httpCode, savePath.c_str());

            if (httpCode >= 200 && httpCode < 300) {
                DownloadEvent doneEvt;
                doneEvt.type = DownloadEventType::DONE;
                doneEvt.statusCode = httpCode;
                PushEvent(std::move(doneEvt));
            } else {
                remove(savePath.c_str());
                std::string err = "HTTP " + std::to_string(httpCode);
                LOG_E("[Download] Failed: %s", err.c_str());
                PushEvent({DownloadEventType::ERROR, err, 0, -1, httpCode});
            }
        } else if (res == CURLE_WRITE_ERROR && aborted.load()) {
            remove(savePath.c_str());
            LOG_E("[Download] Aborted by user");
            PushEvent({DownloadEventType::ERROR, "Aborted", 0, -1, 0});
        } else {
            remove(savePath.c_str());
            LOG_E("[Download] Failed: %s", curl_easy_strerror(res));
            PushEvent({DownloadEventType::ERROR, curl_easy_strerror(res), 0, -1, 0});
        }

        if (headerList) { curl_slist_free_all(headerList); headerList = nullptr; }
        if (curl) { curl_easy_cleanup(curl); curl = nullptr; }
        finished.store(true);
    });
}

void DownloadSession::Abort() {
    aborted.store(true);
}

// ============================================================
// 3. WebSocketSession 实现 (手动 WebSocket 帧协议)
// ============================================================

static const uint8_t WS_OPCODE_CONTINUATION = 0x0;
static const uint8_t WS_OPCODE_TEXT   = 0x1;
static const uint8_t WS_OPCODE_BINARY = 0x2;
static const uint8_t WS_OPCODE_CLOSE  = 0x8;
static const uint8_t WS_OPCODE_PING   = 0x9;
static const uint8_t WS_OPCODE_PONG   = 0xA;

// (修复: 提取无锁安全 Socket 阻塞方法)
static bool WaitSocket(curl_socket_t fd, bool waitForRead, int timeoutMs) {
    if (fd == CURL_SOCKET_BAD) return false;

#ifndef _WIN32
    if (fd >= FD_SETSIZE) {
        struct pollfd pfd;
        pfd.fd = fd;
        pfd.events = waitForRead ? POLLIN : POLLOUT;
        pfd.revents = 0;
        int ret = poll(&pfd, 1, timeoutMs);
        return ret > 0;
    }
#endif

    fd_set fds;
    FD_ZERO(&fds);
    FD_SET(fd, &fds);

    struct timeval tv;
    tv.tv_sec = timeoutMs / 1000;
    tv.tv_usec = (timeoutMs % 1000) * 1000;

    int ret;
    if (waitForRead) {
        ret = select((int)fd + 1, &fds, nullptr, nullptr, &tv);
    } else {
        ret = select((int)fd + 1, nullptr, &fds, nullptr, &tv);
    }
    return ret > 0;
}

WebSocketSession::WebSocketSession(uint32_t id) : sessionId(id) {}

WebSocketSession::~WebSocketSession() {
    shouldClose.store(true);
    if (recvThread.joinable()) {
        recvThread.join();
    }
    
    std::lock_guard<std::mutex> lock(curlMutex);
    if (curlHandle) {
        curl_easy_cleanup(curlHandle);
        curlHandle = nullptr;
    }
}

void WebSocketSession::PushEvent(WSEvent evt) {
    std::lock_guard<std::mutex> lock(eventMutex);
    pendingEvents.push_back(std::move(evt));
}

std::vector<WSEvent> WebSocketSession::DrainEvents() {
    std::lock_guard<std::mutex> lock(eventMutex);
    std::vector<WSEvent> result;
    result.swap(pendingEvents);
    return result;
}

// (修复: 防止 select 持有 Mutex 引发的主线程通讯互斥卡死)
bool WebSocketSession::WaitReadable(int timeoutMs) {
    curl_socket_t fd = CURL_SOCKET_BAD;
    {
        std::lock_guard<std::mutex> lock(curlMutex);
        fd = sockfd;
    }
    return WaitSocket(fd, true, timeoutMs);
}

bool WebSocketSession::RawSend(const void* data, size_t len) {
    const char* ptr = (const char*)data;
    size_t remaining = len;

    while (remaining > 0) {
        size_t sent = 0;
        CURLcode res;
        curl_socket_t fd = CURL_SOCKET_BAD;

        {
            // 在实际 Send 之前释放锁，避免由于粘包等导致网络拥塞睡眠时锁死主线程
            std::lock_guard<std::mutex> lock(curlMutex);
            if (!curlHandle) return false;
            fd = sockfd;
            res = curl_easy_send(curlHandle, ptr, remaining, &sent);
        }

        if (res == CURLE_OK) {
            ptr += sent;
            remaining -= sent;
        } else if (res == CURLE_AGAIN) {
            if (!WaitSocket(fd, false, 50)) {
                if (shouldClose.load()) return false;
            }
        } else {
            return false;
        }
    }
    return true;
}

bool WebSocketSession::RawRecv(void* buf, size_t len) {
    char* ptr = (char*)buf;
    size_t remaining = len;

    while (remaining > 0) {
        {
            std::lock_guard<std::mutex> lock(recvBufferMutex);
            if (!recvBuffer.empty()) {
                size_t take = std::min(remaining, recvBuffer.size());
                memcpy(ptr, recvBuffer.data(), take);
                recvBuffer.erase(0, take);
                ptr += take;
                remaining -= take;
                continue;
            }
        }

        char tmp[8192];
        size_t nread = 0;
        
        {
            std::lock_guard<std::mutex> lock(curlMutex);
            if (!curlHandle) return false;
            
            CURLcode res = curl_easy_recv(curlHandle, tmp, sizeof(tmp), &nread);

            if (res == CURLE_OK && nread > 0) {
                std::lock_guard<std::mutex> bufLock(recvBufferMutex);
                recvBuffer.append(tmp, nread);
            } else if (res == CURLE_AGAIN) {
                // 等待释放锁
            } else {
                return false;
            }
        }
        
        if (nread == 0) {
            if (!WaitReadable(50)) {
                if (shouldClose.load()) return false;
            }
        }
    }
    return true;
}

bool WebSocketSession::DoHandshake(const std::string& host, const std::string& path, int port,
                                    const std::vector<std::string>& protocols,
                                    const std::unordered_map<std::string, std::string>& extraHeaders) {
    std::string wsKey = GenerateWSKey();

    std::ostringstream req;
    req << "GET " << path << " HTTP/1.1\r\n";
    req << "Host: " << host;
    if (port != 80 && port != 443) req << ":" << port;
    req << "\r\n";
    req << "Upgrade: websocket\r\n";
    req << "Connection: Upgrade\r\n";
    req << "Sec-WebSocket-Key: " << wsKey << "\r\n";
    req << "Sec-WebSocket-Version: 13\r\n";

    if (!protocols.empty()) {
        req << "Sec-WebSocket-Protocol: ";
        for (size_t i = 0; i < protocols.size(); i++) {
            if (i > 0) req << ", ";
            req << protocols[i];
        }
        req << "\r\n";
    }

    for (const auto& [k, v] : extraHeaders) {
        req << k << ": " << v << "\r\n";
    }

    req << "\r\n";

    std::string reqStr = req.str();
    if (!RawSend(reqStr.data(), reqStr.size())) {
        return false;
    }

    std::string response;
    while (true) {
        char c;
        if (!RawRecv(&c, 1)) return false;
        response += c;
        if (response.size() >= 4 && response.substr(response.size() - 4) == "\r\n\r\n") {
            break;
        }
        if (response.size() > 16384) return false;
    }

    if (response.find("101") == std::string::npos) {
        return false;
    }

    return true;
}

bool WebSocketSession::SendFrame(uint8_t opcode, const void* data, size_t len) {
    std::vector<uint8_t> frame;

    frame.push_back(0x80 | opcode);

    if (len < 126) {
        frame.push_back(0x80 | (uint8_t)len);
    } else if (len <= 65535) {
        frame.push_back(0x80 | 126);
        frame.push_back((uint8_t)(len >> 8));
        frame.push_back((uint8_t)(len & 0xFF));
    } else {
        frame.push_back(0x80 | 127);
        for (int i = 7; i >= 0; i--) {
            frame.push_back((uint8_t)((len >> (i * 8)) & 0xFF));
        }
    }

    // (修复: 使用 thread_local mt19937，防止由于主线程调用重复产生 device 初始化导致的卡顿)
    uint8_t mask[4];
    static thread_local std::mt19937 gen(std::random_device{}());
    std::uniform_int_distribution<> dis(0, 255);
    for (int i = 0; i < 4; i++) mask[i] = (uint8_t)dis(gen);

    frame.insert(frame.end(), mask, mask + 4);

    const uint8_t* src = (const uint8_t*)data;
    for (size_t i = 0; i < len; i++) {
        frame.push_back(src[i] ^ mask[i % 4]);
    }

    std::lock_guard<std::mutex> lock(sendMutex);
    return RawSend(frame.data(), frame.size());
}

bool WebSocketSession::ReadFrame(uint8_t& opcode, std::string& payload) {
    uint8_t header[2];
    if (!RawRecv(header, 2)) return false;

    bool fin = (header[0] & 0x80) != 0;
    opcode = header[0] & 0x0F;
    bool masked = (header[1] & 0x80) != 0;
    uint64_t payloadLen = header[1] & 0x7F;

    if (payloadLen == 126) {
        uint8_t ext[2];
        if (!RawRecv(ext, 2)) return false;
        payloadLen = ((uint64_t)ext[0] << 8) | ext[1];
    } else if (payloadLen == 127) {
        uint8_t ext[8];
        if (!RawRecv(ext, 8)) return false;
        payloadLen = 0;
        for (int i = 0; i < 8; i++) {
            payloadLen = (payloadLen << 8) | ext[i];
        }
    }

    if (payloadLen > 64 * 1024 * 1024) return false;

    uint8_t mask[4] = {0};
    if (masked) {
        if (!RawRecv(mask, 4)) return false;
    }

    payload.resize((size_t)payloadLen);
    if (payloadLen > 0) {
        if (!RawRecv(&payload[0], (size_t)payloadLen)) return false;
        if (masked) {
            for (size_t i = 0; i < payloadLen; i++) {
                payload[i] ^= mask[i % 4];
            }
        }
    }

    if (!fin && opcode != WS_OPCODE_CLOSE && opcode != WS_OPCODE_PING && opcode != WS_OPCODE_PONG) {
        while (!fin) {
            uint8_t contHeader[2];
            if (!RawRecv(contHeader, 2)) return false;
            fin = (contHeader[0] & 0x80) != 0;

            bool contMasked = (contHeader[1] & 0x80) != 0;
            uint64_t contLen = contHeader[1] & 0x7F;

            if (contLen == 126) {
                uint8_t ext[2];
                if (!RawRecv(ext, 2)) return false;
                contLen = ((uint64_t)ext[0] << 8) | ext[1];
            } else if (contLen == 127) {
                uint8_t ext[8];
                if (!RawRecv(ext, 8)) return false;
                contLen = 0;
                for (int i = 0; i < 8; i++) contLen = (contLen << 8) | ext[i];
            }

            if (contLen > 64 * 1024 * 1024) return false;

            uint8_t contMask[4] = {0};
            if (contMasked) {
                if (!RawRecv(contMask, 4)) return false;
            }

            std::string contPayload((size_t)contLen, '\0');
            if (contLen > 0) {
                if (!RawRecv(&contPayload[0], (size_t)contLen)) return false;
                if (contMasked) {
                    for (size_t i = 0; i < contLen; i++) contPayload[i] ^= contMask[i % 4];
                }
            }

            payload += contPayload;
        }
    }

    return true;
}

void WebSocketSession::Connect(const std::string& url,
                                const std::vector<std::string>& protocols,
                                const std::unordered_map<std::string, std::string>& headers,
                                bool verifySSL) {
    readyState.store(WSReadyState::CONNECTING);

    recvThread = std::thread([this, url, protocols, headers, verifySSL]() {
        (void)verifySSL;
        std::string loadError;
        if (!EnsureCurlRuntime(&loadError)) {
            PushEvent({WSEventType::ERROR, loadError, 0});
            readyState.store(WSReadyState::CLOSED);
            return;
        }

        ParsedURL parsed = ParseWebSocketURL(url);

        std::string curlUrl;
        if (parsed.scheme == "wss") curlUrl = "https://";
        else curlUrl = "http://";
        curlUrl += parsed.host;
        if ((parsed.scheme == "ws" && parsed.port != 80) ||
            (parsed.scheme == "wss" && parsed.port != 443)) {
            curlUrl += ":" + std::to_string(parsed.port);
        }
        curlUrl += parsed.path;

        CURL* curl = curl_easy_init();
        if (!curl) {
            PushEvent({WSEventType::ERROR, "Failed to initialize CURL", 0});
            readyState.store(WSReadyState::CLOSED);
            return;
        }

        curl_easy_setopt(curl, CURLOPT_URL, curlUrl.c_str());
        curl_easy_setopt(curl, CURLOPT_SSL_VERIFYPEER, 0L);
        curl_easy_setopt(curl, CURLOPT_SSL_VERIFYHOST, 0L);
        curl_easy_setopt(curl, CURLOPT_NOSIGNAL, 1L);
        curl_easy_setopt(curl, CURLOPT_CONNECTTIMEOUT, 30L);
        curl_easy_setopt(curl, CURLOPT_CONNECT_ONLY, 1L);

        // (修复: 防止从前端销毁时被 curl_easy_perform 强行挂起引发主线程通讯卡顿长达 30 秒)
        curl_easy_setopt(curl, CURLOPT_NOPROGRESS, 0L);
        typedef int (*xferinfo_cb)(void *, curl_off_t, curl_off_t, curl_off_t, curl_off_t);
        xferinfo_cb progressCb = [](void *clientp, curl_off_t, curl_off_t, curl_off_t, curl_off_t) -> int {
            auto* ws = static_cast<WebSocketSession*>(clientp);
            return ws->shouldClose.load() ? 1 : 0;
        };
        curl_easy_setopt(curl, CURLOPT_XFERINFOFUNCTION, progressCb);
        curl_easy_setopt(curl, CURLOPT_XFERINFODATA, this);

        CURLcode res = curl_easy_perform(curl);
        
        if (shouldClose.load() || res != CURLE_OK) {
            if (res != CURLE_OK && res != CURLE_ABORTED_BY_CALLBACK) {
                std::string errMsg = "WebSocket TCP connect failed: ";
                errMsg += curl_easy_strerror(res);
                PushEvent({WSEventType::ERROR, errMsg, 0});
            }
            readyState.store(WSReadyState::CLOSED);
            curl_easy_cleanup(curl);
            return;
        }

        // （修复: 连接确立完成前强行把句柄暴露给 Send 可能会引发指针异常或数据污染）
        {
            std::lock_guard<std::mutex> lock(curlMutex);
            curlHandle = curl;

            long sockLong = -1;
            curl_easy_getinfo(curl, CURLINFO_LASTSOCKET, &sockLong);
            sockfd = (curl_socket_t)sockLong;

            if (sockfd == CURL_SOCKET_BAD) {
#ifdef CURLINFO_ACTIVESOCKET
                curl_easy_getinfo(curl, CURLINFO_ACTIVESOCKET, &sockfd);
#endif
            }

            if (sockfd == CURL_SOCKET_BAD) {
                PushEvent({WSEventType::ERROR, "Failed to get socket", 0});
                readyState.store(WSReadyState::CLOSED);
                curlHandle = nullptr;
                curl_easy_cleanup(curl);
                return;
            }
        }

        if (!DoHandshake(parsed.host, parsed.path, parsed.port, protocols, headers)) {
            PushEvent({WSEventType::ERROR, "WebSocket handshake failed", 0});
            readyState.store(WSReadyState::CLOSED);
            
            std::lock_guard<std::mutex> lock(curlMutex);
            curl_easy_cleanup(curl);
            curlHandle = nullptr;
            return;
        }

        readyState.store(WSReadyState::OPEN);
        PushEvent({WSEventType::OPEN, "", 0});

        RecvLoop();

        readyState.store(WSReadyState::CLOSED);
    });
}

void WebSocketSession::RecvLoop() {
    while (!shouldClose.load()) {
        if (!WaitReadable(50)) {
            continue;
        }

        uint8_t opcode = 0;
        std::string payload;

        if (!ReadFrame(opcode, payload)) {
            if (!shouldClose.load()) {
                PushEvent({WSEventType::ERROR, "WebSocket read error", 0});
            }
            break;
        }

        switch (opcode) {
            case WS_OPCODE_TEXT:
                PushEvent({WSEventType::MESSAGE, std::move(payload), 0});
                break;
            case WS_OPCODE_BINARY:
                PushEvent({WSEventType::BINARY, std::move(payload), 0});
                break;
            case WS_OPCODE_CLOSE: {
                uint16_t code = 1000;
                std::string reason;
                if (payload.size() >= 2) {
                    code = (uint16_t)((unsigned char)payload[0] << 8 | (unsigned char)payload[1]);
                    if (payload.size() > 2) reason = payload.substr(2);
                }
                if (readyState.load() != WSReadyState::CLOSING) {
                    SendFrame(WS_OPCODE_CLOSE, payload.data(), payload.size());
                }
                PushEvent({WSEventType::CLOSE, reason, code});
                shouldClose.store(true);
                break;
            }
            case WS_OPCODE_PING:
                SendFrame(WS_OPCODE_PONG, payload.data(), payload.size());
                break;
            case WS_OPCODE_PONG:
                PushEvent({WSEventType::PONG, std::move(payload), 0});
                break;
            default:
                break;
        }
    }
}

void WebSocketSession::Send(const std::string& data, bool binary) {
    if (readyState.load() != WSReadyState::OPEN) return;
    SendFrame(binary ? WS_OPCODE_BINARY : WS_OPCODE_TEXT, data.data(), data.size());
}

void WebSocketSession::Close(uint16_t code, const std::string& reason) {
    // （修复: 未完成握手时前强行触发 Close 会使其主调锁死并无法更改状态的问题）
    WSReadyState state = readyState.load();
    if (state == WSReadyState::CONNECTING) {
        readyState.store(WSReadyState::CLOSING);
        shouldClose.store(true);
        return;
    }

    WSReadyState expected = WSReadyState::OPEN;
    if (!readyState.compare_exchange_strong(expected, WSReadyState::CLOSING)) {
        return; 
    }

    std::string closePayload;
    closePayload += (char)(code >> 8);
    closePayload += (char)(code & 0xFF);
    closePayload += reason;

    SendFrame(WS_OPCODE_CLOSE, closePayload.data(), closePayload.size());
    shouldClose.store(true);
}

void WebSocketSession::Ping(const std::string& data) {
    if (readyState.load() != WSReadyState::OPEN) return;
    SendFrame(WS_OPCODE_PING, data.data(), data.size());
}

// ============================================================
// 4. FetchAsyncManager 实现
// ============================================================

std::mutex FetchAsyncManager::queueMutex;
std::queue<FetchAsyncManager::TaskResult> FetchAsyncManager::resultQueue;
std::mutex FetchAsyncManager::streamMutex;
std::unordered_map<uint32_t, std::unique_ptr<StreamSession>> FetchAsyncManager::streams;
std::mutex FetchAsyncManager::downloadMutex;
std::unordered_map<uint32_t, std::unique_ptr<DownloadSession>> FetchAsyncManager::downloads;
std::mutex FetchAsyncManager::wsMutex;
std::unordered_map<uint32_t, std::unique_ptr<WebSocketSession>> FetchAsyncManager::webSockets;
std::atomic<uint32_t> FetchAsyncManager::nextId{1};

void FetchAsyncManager::EnqueueRequest(const std::string& url, const FetchOptionsData& opts,
                                       JSContext* ctx, JSValue resolveFunc, JSValue rejectFunc) {
    std::thread([=]() {
        FetchResponseData data = ExecuteCurlInternal(url, opts);
        std::lock_guard<std::mutex> lock(queueMutex);
        resultQueue.push({ctx, resolveFunc, rejectFunc, data});
    }).detach();
}

uint32_t FetchAsyncManager::CreateStream(const std::string& url, const FetchOptionsData& opts) {
    uint32_t id = nextId.fetch_add(1);
    auto session = std::make_unique<StreamSession>(id);
    session->Start(url, opts);
    
    std::lock_guard<std::mutex> lock(streamMutex);
    streams[id] = std::move(session);
    return id;
}

StreamSession* FetchAsyncManager::GetStream(uint32_t id) {
    std::lock_guard<std::mutex> lock(streamMutex);
    auto it = streams.find(id);
    return (it != streams.end()) ? it->second.get() : nullptr;
}

void FetchAsyncManager::DestroyStream(uint32_t id) {
    std::unique_ptr<StreamSession> session;
    {
        std::lock_guard<std::mutex> lock(streamMutex);
        auto it = streams.find(id);
        if (it != streams.end()) {
            session = std::move(it->second);
            streams.erase(it);
        }
    }
    session.reset();
}

// ---- Download Management ----

uint32_t FetchAsyncManager::CreateDownload(const std::string& url, const FetchOptionsData& opts,
                                            const std::string& savePath) {
    uint32_t id = nextId.fetch_add(1);
    auto session = std::make_unique<DownloadSession>(id, savePath);
    session->Start(url, opts);
    std::lock_guard<std::mutex> lock(downloadMutex);
    downloads[id] = std::move(session);
    return id;
}

DownloadSession* FetchAsyncManager::GetDownload(uint32_t id) {
    std::lock_guard<std::mutex> lock(downloadMutex);
    auto it = downloads.find(id);
    return (it != downloads.end()) ? it->second.get() : nullptr;
}

void FetchAsyncManager::DestroyDownload(uint32_t id) {
    std::unique_ptr<DownloadSession> session;
    {
        std::lock_guard<std::mutex> lock(downloadMutex);
        auto it = downloads.find(id);
        if (it != downloads.end()) {
            session = std::move(it->second);
            downloads.erase(it);
        }
    }
    session.reset();
}

uint32_t FetchAsyncManager::CreateWebSocket(const std::string& url,
                                             const std::vector<std::string>& protocols,
                                             const std::unordered_map<std::string, std::string>& headers,
                                             bool verifySSL) {
    uint32_t id = nextId.fetch_add(1);
    auto session = std::make_unique<WebSocketSession>(id);
    session->Connect(url, protocols, headers, verifySSL);
    
    std::lock_guard<std::mutex> lock(wsMutex);
    webSockets[id] = std::move(session);
    return id;
}

WebSocketSession* FetchAsyncManager::GetWebSocket(uint32_t id) {
    std::lock_guard<std::mutex> lock(wsMutex);
    auto it = webSockets.find(id);
    return (it != webSockets.end()) ? it->second.get() : nullptr;
}

void FetchAsyncManager::DestroyWebSocket(uint32_t id) {
    std::unique_ptr<WebSocketSession> session;
    {
        std::lock_guard<std::mutex> lock(wsMutex);
        auto it = webSockets.find(id);
        if (it != webSockets.end()) {
            session = std::move(it->second);
            webSockets.erase(it);
        }
    }
    if (session) {
        session->Close(1000, "");
    }
    session.reset();
}

void FetchAsyncManager::Update() {
    std::lock_guard<std::mutex> lock(queueMutex);
    while (!resultQueue.empty()) {
        TaskResult task = resultQueue.front();
        resultQueue.pop();

        JSContext* ctx = task.ctx;

        if (task.data.success) {
            JSValue resObj = JS_NewObject(ctx);
            JS_SetPropertyStr(ctx, resObj, "status", JS_NewInt32(ctx, task.data.status));
            JS_SetPropertyStr(ctx, resObj, "ok",
                JS_NewBool(ctx, task.data.status >= 200 && task.data.status < 300));
            JS_SetPropertyStr(ctx, resObj, "url", JS_NewString(ctx, task.data.url.c_str()));
            JS_SetPropertyStr(ctx, resObj, "_body", JS_NewString(ctx, task.data.body.c_str()));

            JS_SetPropertyStr(ctx, resObj, "text", JS_NewCFunction(ctx,
                [](JSContext* ctx, JSValueConst this_val, int, JSValueConst*) -> JSValue {
                    return JS_GetPropertyStr(ctx, this_val, "_body");
                }, "text", 0));

            JS_SetPropertyStr(ctx, resObj, "json", JS_NewCFunction(ctx,
                [](JSContext* ctx, JSValueConst this_val, int, JSValueConst*) -> JSValue {
                    JSValue bodyVal = JS_GetPropertyStr(ctx, this_val, "_body");
                    const char* cstr = JS_ToCString(ctx, bodyVal);
                    JSValue jsonVal = JS_ParseJSON(ctx, cstr, strlen(cstr), "<fetch>");
                    JS_FreeCString(ctx, cstr);
                    JS_FreeValue(ctx, bodyVal);
                    return jsonVal;
                }, "json", 0));

            JSValue ret = JS_Call(ctx, task.resolveFunc, JS_UNDEFINED, 1, &resObj);
            JS_FreeValue(ctx, ret);
            JS_FreeValue(ctx, resObj);
        } else {
            JSValue errorMsg = JS_NewString(ctx, task.data.errorMsg.c_str());
            JSValue ret = JS_Call(ctx, task.rejectFunc, JS_UNDEFINED, 1, &errorMsg);
            JS_FreeValue(ctx, ret);
            JS_FreeValue(ctx, errorMsg);
        }

        JS_FreeValue(ctx, task.resolveFunc);
        JS_FreeValue(ctx, task.rejectFunc);
    }
}

// ============================================================
// 5. 辅助函数
// ============================================================

static FetchOptionsData SafeParseOptions(JSContext* ctx, JSValueConst jsOpts) {
    FetchOptionsData opts;
    if (!JS_IsObject(jsOpts)) return opts;

    auto safeGetStr = [&](const char* prop) {
        JSValue v = JS_GetPropertyStr(ctx, jsOpts, prop);
        std::string res;
        if (JS_IsString(v)) {
            const char* cstr = JS_ToCString(ctx, v);
            if (cstr) { res = cstr; JS_FreeCString(ctx, cstr); }
        }
        JS_FreeValue(ctx, v);
        return res;
    };

    opts.method = safeGetStr("method");
    if (opts.method.empty()) opts.method = "GET";
    opts.body = safeGetStr("body");

    JSValue timeoutVal = JS_GetPropertyStr(ctx, jsOpts, "timeout");
    if (JS_IsNumber(timeoutVal)) {
        int64_t t;
        JS_ToInt64(ctx, &t, timeoutVal);
        opts.timeout = (long)t;
    }
    JS_FreeValue(ctx, timeoutVal);

    JSValue sslVal = JS_GetPropertyStr(ctx, jsOpts, "verifySSL");
    if (JS_IsBool(sslVal)) {
        opts.verifySSL = JS_ToBool(ctx, sslVal);
    }
    JS_FreeValue(ctx, sslVal);

    JSValue h = JS_GetPropertyStr(ctx, jsOpts, "headers");
    if (JS_IsObject(h)) {
        JSPropertyEnum* tab;
        uint32_t len;
        if (JS_GetOwnPropertyNames(ctx, &tab, &len, h, JS_GPN_STRING_MASK) >= 0) {
            for (uint32_t i = 0; i < len; i++) {
                const char* key = JS_AtomToCString(ctx, tab[i].atom);
                JSValue val = JS_GetProperty(ctx, h, tab[i].atom);
                const char* vstr = JS_ToCString(ctx, val);
                if (key && vstr) opts.headers[key] = vstr;
                if (key) JS_FreeCString(ctx, key);
                if (vstr) JS_FreeCString(ctx, vstr);
                JS_FreeValue(ctx, val);
                JS_FreeAtom(ctx, tab[i].atom);
            }
            js_free(ctx, tab);
        }
    }
    JS_FreeValue(ctx, h);

    return opts;
}

static uint32_t GetSessionId(JSContext* ctx, JSValueConst this_val) {
    JSValue idVal = JS_GetPropertyStr(ctx, this_val, "_sessionId");
    uint32_t id = 0;
    if (JS_IsNumber(idVal)) {
        int64_t v;
        JS_ToInt64(ctx, &v, idVal);
        id = (uint32_t)v;
    }
    JS_FreeValue(ctx, idVal);
    return id;
}

void FetchAsyncManager::ReleaseAll() {
    {
        std::lock_guard<std::mutex> lock(streamMutex);
        for (auto& pair : streams) {
            if (pair.second) pair.second->Abort();
        }
        streams.clear();
    }
    {
        std::lock_guard<std::mutex> lock(downloadMutex);
        for (auto& pair : downloads) {
            if (pair.second) pair.second->Abort();
        }
        downloads.clear();
    }
    {
        std::lock_guard<std::mutex> lock(wsMutex);
        for (auto& pair : webSockets) {
            if (pair.second) pair.second->Close(1000, "App Exiting");
        }
        webSockets.clear();
    }
    {
        std::lock_guard<std::mutex> lock(queueMutex);
        while (!resultQueue.empty()) resultQueue.pop();
    }
}

// ============================================================
// 6. FetchBridge 实现
// ============================================================

JSValue FetchBridge::CreateClass(JQUTIL_NS::JQModuleEnv* env) {
    JSContext* ctx = env->getContext();
    JSValue obj = JS_NewObject(ctx);

    JS_SetPropertyStr(ctx, obj, "fetch",
        JS_NewCFunction(ctx, FetchBridge::JsFetch, "fetch", 2));

    JS_SetPropertyStr(ctx, obj, "fetchStream",
        JS_NewCFunction(ctx, FetchBridge::JsFetchStream, "fetchStream", 2));

    JS_SetPropertyStr(ctx, obj, "downloadToFile",
        JS_NewCFunction(ctx, FetchBridge::JsDownloadToFile, "downloadToFile", 3));

    JS_SetPropertyStr(ctx, obj, "WebSocket",
        JS_NewCFunction2(ctx, FetchBridge::JsWebSocketConstructor, "WebSocket", 3,
                         JS_CFUNC_constructor, 0));

    JS_SetPropertyStr(ctx, obj, "__update",
        JS_NewCFunction(ctx, [](JSContext*, JSValueConst, int, JSValueConst*) -> JSValue {
            FetchAsyncManager::Update();
            return JS_UNDEFINED;
        }, "__update", 0));

    JS_SetPropertyStr(ctx, obj, "release",
        JS_NewCFunction(ctx, [](JSContext*, JSValueConst, int, JSValueConst*) -> JSValue {
            FetchAsyncManager::ReleaseAll();
            return JS_UNDEFINED;
        }, "release", 0));

    return obj;
}

JSValue FetchBridge::JsFetch(JSContext* ctx, JSValueConst this_val, int argc, JSValueConst* argv) {
    JSValue resolving_funcs[2];
    JSValue promise = JS_NewPromiseCapability(ctx, resolving_funcs);

    if (argc < 1) {
        JSValue err = JS_NewString(ctx, "fetch: URL is required");
        JS_Call(ctx, resolving_funcs[1], JS_UNDEFINED, 1, &err);
        JS_FreeValue(ctx, err);
        JS_FreeValue(ctx, resolving_funcs[0]);
        JS_FreeValue(ctx, resolving_funcs[1]);
        return promise;
    }

    const char* urlCStr = JS_ToCString(ctx, argv[0]);
    if (!urlCStr) {
        JSValue err = JS_NewString(ctx, "fetch: Invalid URL");
        JS_Call(ctx, resolving_funcs[1], JS_UNDEFINED, 1, &err);
        JS_FreeValue(ctx, err);
        JS_FreeValue(ctx, resolving_funcs[0]);
        JS_FreeValue(ctx, resolving_funcs[1]);
        return promise;
    }
    std::string url = urlCStr;
    JS_FreeCString(ctx, urlCStr);

    FetchOptionsData opts;
    if (argc >= 2) opts = SafeParseOptions(ctx, argv[1]);

    FetchAsyncManager::EnqueueRequest(url, opts, ctx,
        JS_DupValue(ctx, resolving_funcs[0]),
        JS_DupValue(ctx, resolving_funcs[1]));

    JS_FreeValue(ctx, resolving_funcs[0]);
    JS_FreeValue(ctx, resolving_funcs[1]);

    return promise;
}

JSValue FetchBridge::JsFetchStream(JSContext* ctx, JSValueConst this_val, int argc, JSValueConst* argv) {
    if (argc < 1) return JS_ThrowTypeError(ctx, "fetchStream: URL required");

    const char* urlCStr = JS_ToCString(ctx, argv[0]);
    if (!urlCStr) return JS_ThrowTypeError(ctx, "fetchStream: Invalid URL");
    std::string url = urlCStr;
    JS_FreeCString(ctx, urlCStr);

    FetchOptionsData opts;
    if (argc >= 2) opts = SafeParseOptions(ctx, argv[1]);

    uint32_t id = FetchAsyncManager::CreateStream(url, opts);

    JSValue handle = JS_NewObject(ctx);
    JS_SetPropertyStr(ctx, handle, "_sessionId", JS_NewInt32(ctx, (int32_t)id));

    JS_SetPropertyStr(ctx, handle, "poll",
        JS_NewCFunction(ctx, FetchBridge::JsStreamPoll, "poll", 0));
    JS_SetPropertyStr(ctx, handle, "abort",
        JS_NewCFunction(ctx, FetchBridge::JsStreamAbort, "abort", 0));
    JS_SetPropertyStr(ctx, handle, "destroy",
        JS_NewCFunction(ctx, FetchBridge::JsStreamDestroy, "destroy", 0));
    JS_SetPropertyStr(ctx, handle, "isFinished",
        JS_NewCFunction(ctx, FetchBridge::JsStreamIsFinished, "isFinished", 0));

    return handle;
}

JSValue FetchBridge::JsStreamPoll(JSContext* ctx, JSValueConst this_val, int argc, JSValueConst* argv) {
    uint32_t id = GetSessionId(ctx, this_val);
    StreamSession* session = FetchAsyncManager::GetStream(id);
    if (!session) return JS_NewArray(ctx);

    auto events = session->DrainEvents();
    JSValue arr = JS_NewArray(ctx);

    for (size_t i = 0; i < events.size(); i++) {
        JSValue evt = JS_NewObject(ctx);

        const char* typeStr = "data";
        switch (events[i].type) {
            case StreamEventType::DATA:   typeStr = "data";   break;
            case StreamEventType::HEADER: typeStr = "header"; break;
            case StreamEventType::ERROR:  typeStr = "error";  break;
            case StreamEventType::DONE:   typeStr = "done";   break;
        }
        JS_SetPropertyStr(ctx, evt, "type", JS_NewString(ctx, typeStr));
        JS_SetPropertyStr(ctx, evt, "data", JS_NewString(ctx, events[i].data.c_str()));
        JS_SetPropertyStr(ctx, evt, "status", JS_NewInt32(ctx, (int32_t)events[i].statusCode));

        if (events[i].type == StreamEventType::HEADER) {
            JSValue hdrs = JS_NewObject(ctx);
            for (const auto& [k, v] : events[i].headers) {
                JS_SetPropertyStr(ctx, hdrs, k.c_str(), JS_NewString(ctx, v.c_str()));
            }
            JS_SetPropertyStr(ctx, evt, "headers", hdrs);
        }

        JS_SetPropertyUint32(ctx, arr, (uint32_t)i, evt);
    }

    return arr;
}

JSValue FetchBridge::JsStreamAbort(JSContext* ctx, JSValueConst this_val, int argc, JSValueConst* argv) {
    uint32_t id = GetSessionId(ctx, this_val);
    StreamSession* session = FetchAsyncManager::GetStream(id);
    if (session) session->Abort();
    return JS_UNDEFINED;
}

JSValue FetchBridge::JsStreamDestroy(JSContext* ctx, JSValueConst this_val, int argc, JSValueConst* argv) {
    uint32_t id = GetSessionId(ctx, this_val);
    FetchAsyncManager::DestroyStream(id);
    return JS_UNDEFINED;
}

JSValue FetchBridge::JsStreamIsFinished(JSContext* ctx, JSValueConst this_val, int argc, JSValueConst* argv) {
    uint32_t id = GetSessionId(ctx, this_val);
    StreamSession* session = FetchAsyncManager::GetStream(id);
    if (!session) return JS_TRUE;
    return JS_NewBool(ctx, session->IsFinished());
}

JSValue FetchBridge::JsWebSocketConstructor(JSContext* ctx, JSValueConst new_target,
                                             int argc, JSValueConst* argv) {
    if (argc < 1) return JS_ThrowTypeError(ctx, "WebSocket: URL required");

    const char* urlCStr = JS_ToCString(ctx, argv[0]);
    if (!urlCStr) return JS_ThrowTypeError(ctx, "WebSocket: Invalid URL");
    std::string url = urlCStr;
    JS_FreeCString(ctx, urlCStr);

    std::vector<std::string> protocols;
    if (argc >= 2) {
        if (JS_IsString(argv[1])) {
            const char* p = JS_ToCString(ctx, argv[1]);
            if (p) { protocols.push_back(p); JS_FreeCString(ctx, p); }
        } else if (JS_IsArray(ctx, argv[1])) {
            JSValue lenVal = JS_GetPropertyStr(ctx, argv[1], "length");
            int64_t len = 0;
            JS_ToInt64(ctx, &len, lenVal);
            JS_FreeValue(ctx, lenVal);
            for (int64_t i = 0; i < len; i++) {
                JSValue item = JS_GetPropertyUint32(ctx, argv[1], (uint32_t)i);
                const char* s = JS_ToCString(ctx, item);
                if (s) { protocols.push_back(s); JS_FreeCString(ctx, s); }
                JS_FreeValue(ctx, item);
            }
        }
    }

    std::unordered_map<std::string, std::string> headers;
    bool verifySSL = false;
    if (argc >= 3 && JS_IsObject(argv[2])) {
        JSValue sslVal = JS_GetPropertyStr(ctx, argv[2], "verifySSL");
        if (JS_IsBool(sslVal)) verifySSL = JS_ToBool(ctx, sslVal);
        JS_FreeValue(ctx, sslVal);

        JSValue h = JS_GetPropertyStr(ctx, argv[2], "headers");
        if (JS_IsObject(h)) {
            JSPropertyEnum* tab;
            uint32_t len;
            if (JS_GetOwnPropertyNames(ctx, &tab, &len, h, JS_GPN_STRING_MASK) >= 0) {
                for (uint32_t i = 0; i < len; i++) {
                    const char* key = JS_AtomToCString(ctx, tab[i].atom);
                    JSValue val = JS_GetProperty(ctx, h, tab[i].atom);
                    const char* vstr = JS_ToCString(ctx, val);
                    if (key && vstr) headers[key] = vstr;
                    if (key) JS_FreeCString(ctx, key);
                    if (vstr) JS_FreeCString(ctx, vstr);
                    JS_FreeValue(ctx, val);
                    JS_FreeAtom(ctx, tab[i].atom);
                }
                js_free(ctx, tab);
            }
        }
        JS_FreeValue(ctx, h);
    }

    uint32_t id = FetchAsyncManager::CreateWebSocket(url, protocols, headers, verifySSL);

    JSValue wsObj = JS_NewObject(ctx);
    JS_SetPropertyStr(ctx, wsObj, "_sessionId", JS_NewInt32(ctx, (int32_t)id));
    JS_SetPropertyStr(ctx, wsObj, "url", JS_NewString(ctx, url.c_str()));

    JS_SetPropertyStr(ctx, wsObj, "CONNECTING", JS_NewInt32(ctx, 0));
    JS_SetPropertyStr(ctx, wsObj, "OPEN", JS_NewInt32(ctx, 1));
    JS_SetPropertyStr(ctx, wsObj, "CLOSING", JS_NewInt32(ctx, 2));
    JS_SetPropertyStr(ctx, wsObj, "CLOSED", JS_NewInt32(ctx, 3));

    JS_SetPropertyStr(ctx, wsObj, "send",
        JS_NewCFunction(ctx, FetchBridge::JsWsSend, "send", 2));
    JS_SetPropertyStr(ctx, wsObj, "close",
        JS_NewCFunction(ctx, FetchBridge::JsWsClose, "close", 2));
    JS_SetPropertyStr(ctx, wsObj, "ping",
        JS_NewCFunction(ctx, FetchBridge::JsWsPing, "ping", 1));
    JS_SetPropertyStr(ctx, wsObj, "poll",
        JS_NewCFunction(ctx, FetchBridge::JsWsPoll, "poll", 0));
    JS_SetPropertyStr(ctx, wsObj, "getReadyState",
        JS_NewCFunction(ctx, FetchBridge::JsWsGetReadyState, "getReadyState", 0));
    JS_SetPropertyStr(ctx, wsObj, "destroy",
        JS_NewCFunction(ctx, FetchBridge::JsWsDestroy, "destroy", 0));

    return wsObj;
}

JSValue FetchBridge::JsWsSend(JSContext* ctx, JSValueConst this_val, int argc, JSValueConst* argv) {
    uint32_t id = GetSessionId(ctx, this_val);
    WebSocketSession* ws = FetchAsyncManager::GetWebSocket(id);
    if (!ws) return JS_ThrowInternalError(ctx, "WebSocket session not found");

    if (argc < 1) return JS_ThrowTypeError(ctx, "send: data required");

    bool binary = false;
    if (argc >= 2 && JS_IsBool(argv[1])) {
        binary = JS_ToBool(ctx, argv[1]);
    }

    size_t bufLen;
    uint8_t* buf = JS_GetArrayBuffer(ctx, &bufLen, argv[0]);
    if (buf) {
        ws->Send(std::string((char*)buf, bufLen), true);
    } else {
        const char* str = JS_ToCString(ctx, argv[0]);
        if (!str) return JS_ThrowTypeError(ctx, "send: invalid data");
        ws->Send(str, binary);
        JS_FreeCString(ctx, str);
    }

    return JS_UNDEFINED;
}

JSValue FetchBridge::JsWsClose(JSContext* ctx, JSValueConst this_val, int argc, JSValueConst* argv) {
    uint32_t id = GetSessionId(ctx, this_val);
    WebSocketSession* ws = FetchAsyncManager::GetWebSocket(id);
    if (!ws) return JS_UNDEFINED;

    uint16_t code = 1000;
    std::string reason;

    if (argc >= 1 && JS_IsNumber(argv[0])) {
        int64_t c;
        JS_ToInt64(ctx, &c, argv[0]);
        code = (uint16_t)c;
    }
    if (argc >= 2 && JS_IsString(argv[1])) {
        const char* r = JS_ToCString(ctx, argv[1]);
        if (r) { reason = r; JS_FreeCString(ctx, r); }
    }

    ws->Close(code, reason);
    return JS_UNDEFINED;
}

JSValue FetchBridge::JsWsPing(JSContext* ctx, JSValueConst this_val, int argc, JSValueConst* argv) {
    uint32_t id = GetSessionId(ctx, this_val);
    WebSocketSession* ws = FetchAsyncManager::GetWebSocket(id);
    if (!ws) return JS_UNDEFINED;

    std::string data;
    if (argc >= 1 && JS_IsString(argv[0])) {
        const char* d = JS_ToCString(ctx, argv[0]);
        if (d) { data = d; JS_FreeCString(ctx, d); }
    }

    ws->Ping(data);
    return JS_UNDEFINED;
}

JSValue FetchBridge::JsWsPoll(JSContext* ctx, JSValueConst this_val, int argc, JSValueConst* argv) {
    uint32_t id = GetSessionId(ctx, this_val);
    WebSocketSession* ws = FetchAsyncManager::GetWebSocket(id);
    if (!ws) return JS_NewArray(ctx);

    auto events = ws->DrainEvents();
    JSValue arr = JS_NewArray(ctx);

    for (size_t i = 0; i < events.size(); i++) {
        JSValue evt = JS_NewObject(ctx);

        const char* typeStr = "message";
        switch (events[i].type) {
            case WSEventType::OPEN:    typeStr = "open";    break;
            case WSEventType::MESSAGE: typeStr = "message"; break;
            case WSEventType::BINARY:  typeStr = "binary";  break;
            case WSEventType::CLOSE:   typeStr = "close";   break;
            case WSEventType::ERROR:   typeStr = "error";   break;
            case WSEventType::PONG:    typeStr = "pong";    break;
        }

        JS_SetPropertyStr(ctx, evt, "type", JS_NewString(ctx, typeStr));
        JS_SetPropertyStr(ctx, evt, "data", JS_NewString(ctx, events[i].data.c_str()));
        JS_SetPropertyStr(ctx, evt, "code", JS_NewInt32(ctx, events[i].closeCode));

        JS_SetPropertyUint32(ctx, arr, (uint32_t)i, evt);
    }

    return arr;
}

JSValue FetchBridge::JsWsGetReadyState(JSContext* ctx, JSValueConst this_val, int argc, JSValueConst* argv) {
    uint32_t id = GetSessionId(ctx, this_val);
    WebSocketSession* ws = FetchAsyncManager::GetWebSocket(id);
    if (!ws) return JS_NewInt32(ctx, 3);
    return JS_NewInt32(ctx, (int32_t)ws->GetReadyState());
}

JSValue FetchBridge::JsWsDestroy(JSContext* ctx, JSValueConst this_val, int argc, JSValueConst* argv) {
    uint32_t id = GetSessionId(ctx, this_val);
    FetchAsyncManager::DestroyWebSocket(id);
    return JS_UNDEFINED;
}

// ============================================================
// 8. Download-to-File Bridge 方法
// ============================================================

// JS: Fetch.downloadToFile(url, savePath, options?) → handle
JSValue FetchBridge::JsDownloadToFile(JSContext* ctx, JSValueConst this_val, int argc, JSValueConst* argv) {
    if (argc < 2) return JS_ThrowTypeError(ctx, "downloadToFile: url and savePath required");

    const char* urlCStr = JS_ToCString(ctx, argv[0]);
    if (!urlCStr) return JS_ThrowTypeError(ctx, "downloadToFile: Invalid URL");
    std::string url = urlCStr;
    JS_FreeCString(ctx, urlCStr);

    const char* pathCStr = JS_ToCString(ctx, argv[1]);
    if (!pathCStr) return JS_ThrowTypeError(ctx, "downloadToFile: Invalid savePath");
    std::string savePath = pathCStr;
    JS_FreeCString(ctx, pathCStr);

    FetchOptionsData opts;
    if (argc >= 3) opts = SafeParseOptions(ctx, argv[2]);

    uint32_t id = FetchAsyncManager::CreateDownload(url, opts, savePath);

    JSValue handle = JS_NewObject(ctx);
    JS_SetPropertyStr(ctx, handle, "_sessionId", JS_NewInt32(ctx, (int32_t)id));

    JS_SetPropertyStr(ctx, handle, "poll",
        JS_NewCFunction(ctx, FetchBridge::JsDownloadPoll, "poll", 0));
    JS_SetPropertyStr(ctx, handle, "abort",
        JS_NewCFunction(ctx, FetchBridge::JsDownloadAbort, "abort", 0));
    JS_SetPropertyStr(ctx, handle, "destroy",
        JS_NewCFunction(ctx, FetchBridge::JsDownloadDestroy, "destroy", 0));
    JS_SetPropertyStr(ctx, handle, "isFinished",
        JS_NewCFunction(ctx, FetchBridge::JsDownloadIsFinished, "isFinished", 0));

    return handle;
}

JSValue FetchBridge::JsDownloadPoll(JSContext* ctx, JSValueConst this_val, int argc, JSValueConst* argv) {
    uint32_t id = GetSessionId(ctx, this_val);
    DownloadSession* session = FetchAsyncManager::GetDownload(id);
    if (!session) return JS_NewArray(ctx);

    auto events = session->DrainEvents();
    JSValue arr = JS_NewArray(ctx);

    for (size_t i = 0; i < events.size(); i++) {
        JSValue evt = JS_NewObject(ctx);

        const char* typeStr = "progress";
        switch (events[i].type) {
            case DownloadEventType::PROGRESS: typeStr = "progress"; break;
            case DownloadEventType::DONE:     typeStr = "done";     break;
            case DownloadEventType::ERROR:    typeStr = "error";    break;
        }
        JS_SetPropertyStr(ctx, evt, "type", JS_NewString(ctx, typeStr));
        JS_SetPropertyStr(ctx, evt, "downloaded", JS_NewFloat64(ctx, (double)events[i].bytesDownloaded));
        JS_SetPropertyStr(ctx, evt, "total", JS_NewFloat64(ctx, (double)events[i].totalBytes));
        JS_SetPropertyStr(ctx, evt, "status", JS_NewInt32(ctx, (int32_t)events[i].statusCode));

        if (!events[i].errorMsg.empty()) {
            JS_SetPropertyStr(ctx, evt, "error", JS_NewString(ctx, events[i].errorMsg.c_str()));
        }

        JS_SetPropertyUint32(ctx, arr, (uint32_t)i, evt);
    }

    return arr;
}

JSValue FetchBridge::JsDownloadAbort(JSContext* ctx, JSValueConst this_val, int argc, JSValueConst* argv) {
    uint32_t id = GetSessionId(ctx, this_val);
    DownloadSession* session = FetchAsyncManager::GetDownload(id);
    if (session) session->Abort();
    return JS_UNDEFINED;
}

JSValue FetchBridge::JsDownloadDestroy(JSContext* ctx, JSValueConst this_val, int argc, JSValueConst* argv) {
    uint32_t id = GetSessionId(ctx, this_val);
    FetchAsyncManager::DestroyDownload(id);
    return JS_UNDEFINED;
}

JSValue FetchBridge::JsDownloadIsFinished(JSContext* ctx, JSValueConst this_val, int argc, JSValueConst* argv) {
    uint32_t id = GetSessionId(ctx, this_val);
    DownloadSession* session = FetchAsyncManager::GetDownload(id);
    if (!session) return JS_TRUE;
    return JS_NewBool(ctx, session->IsFinished());
}

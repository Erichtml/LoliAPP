#include "Video/Video.h"
#include <algorithm>
#include <arpa/inet.h>
#include <cctype>
#include <cerrno>
#include <chrono>
#include <ctime>
#include <curl/curl.h>
#include <cstdio>
#include <cstring>
#include <fcntl.h>
#include <iostream>
#include <map>
#include <unordered_set>
#include <netinet/in.h>
#include <sys/ioctl.h>
#include <sys/stat.h>
#include <sys/types.h>
#include <sstream>
#include <sys/select.h>
#include <sys/socket.h>
#include <sys/wait.h>
#include <sys/prctl.h>
#include <signal.h>
#include <unistd.h>
#include <linux/input.h>
#include <dirent.h>
#include <poll.h>

// ---------------------------------------------------------
// Helper: GError structure to access message safely
// ---------------------------------------------------------
static std::mutex g_videoBridgeRegistryMutex;
static std::unordered_set<VideoBridge*> g_videoBridgeRegistry;

struct RealGError {
    uint32_t domain;
    int32_t code;
    char* message;
};

// ---------------------------------------------------------
// GstLib Implementation
// ---------------------------------------------------------
GstLib& GstLib::get() {
    static GstLib instance;
    return instance;
}

GstLib::GstLib() {
    const char* gst_paths[] = {
        "/usr/lib/libgstreamer-1.0.so",
        "/usr/lib/libgstreamer-1.0.so.0",
        "libgstreamer-1.0.so.0",
        "libgstreamer-1.0.so",
        NULL
    };

    for (int i = 0; gst_paths[i]; i++) {
        handle = dlopen(gst_paths[i], RTLD_LAZY | RTLD_GLOBAL);
        if (handle) break;
    }

    if (!handle) {
        fprintf(stderr, "[Video] Failed to load libgstreamer-1.0.so\n");
        return;
    }

    // 加载 GStreamer 核心函数
    #define LOAD_GST(x) x = (decltype(x))dlsym(handle, #x)
    LOAD_GST(gst_init);
    LOAD_GST(gst_parse_launch);
    LOAD_GST(gst_element_set_state);
    LOAD_GST(gst_object_unref);
    LOAD_GST(gst_element_seek_simple);
    LOAD_GST(gst_element_seek);
    LOAD_GST(gst_element_query_position);
    LOAD_GST(gst_element_query_duration);
    LOAD_GST(gst_element_get_state);
    LOAD_GST(gst_element_get_bus);
    LOAD_GST(gst_bus_timed_pop_filtered);
    LOAD_GST(gst_bus_pop);
    LOAD_GST(gst_message_unref);
    LOAD_GST(gst_mini_object_unref);
    LOAD_GST(gst_bin_get_by_name);
    LOAD_GST(gst_message_parse_error);
    #undef LOAD_GST

    // 加载 GObject 函数
    const char* gobject_paths[] = {
        "libgobject-2.0.so.0", "libgobject-2.0.so", NULL
    };
    // 先从全局符号表找
    g_object_set = (decltype(g_object_set))dlsym(RTLD_DEFAULT, "g_object_set");
    g_object_get = (decltype(g_object_get))dlsym(RTLD_DEFAULT, "g_object_get");
    if (!g_object_set) {
        for (int i = 0; gobject_paths[i]; i++) {
            gobject_handle = dlopen(gobject_paths[i], RTLD_LAZY);
            if (gobject_handle) {
                g_object_set = (decltype(g_object_set))dlsym(gobject_handle, "g_object_set");
                g_object_get = (decltype(g_object_get))dlsym(gobject_handle, "g_object_get");
                break;
            }
        }
    }

    // 加载 GLib 函数
    const char* glib_paths[] = {
        "libglib-2.0.so.0", "libglib-2.0.so", NULL
    };
    g_error_free = (decltype(g_error_free))dlsym(RTLD_DEFAULT, "g_error_free");
    g_free = (decltype(g_free))dlsym(RTLD_DEFAULT, "g_free");
    if (!g_error_free) {
        for (int i = 0; glib_paths[i]; i++) {
            glib_handle = dlopen(glib_paths[i], RTLD_LAZY);
            if (glib_handle) {
                g_error_free = (decltype(g_error_free))dlsym(glib_handle, "g_error_free");
                g_free = (decltype(g_free))dlsym(glib_handle, "g_free");
                break;
            }
        }
    }

    // 加载 GstVideoOverlay（kmssink 运行时改 render-rectangle 用；
    // 插件已依赖 libgstvideo，通常 dlopen 同名 soname 即复用已加载句柄）
    const char* gstvideo_paths[] = {
        "libgstvideo-1.0.so.0", "libgstvideo-1.0.so",
        "/usr/lib/libgstvideo-1.0.so.0",
        "/lib64/libgstvideo-1.0.so.0", NULL
    };
    for (int i = 0; gstvideo_paths[i]; i++) {
        video_handle = dlopen(gstvideo_paths[i], RTLD_LAZY | RTLD_GLOBAL);
        if (video_handle) break;
    }
    if (video_handle) {
        gst_video_overlay_set_render_rectangle =
            (decltype(gst_video_overlay_set_render_rectangle))dlsym(
                video_handle, "gst_video_overlay_set_render_rectangle");
    }

    if (gst_init) {
        gst_init(nullptr, nullptr);
        loaded = true;
        printf("[Video] GStreamer loaded successfully\n");
    }
}

GstLib::~GstLib() {
    // 不关闭 dlopen 的 handle，进程退出自然释放
}

GstMessageType GstLib::getMessageType(GstMessage *msg) {
    if (!msg) return GST_MESSAGE_UNKNOWN;
    // GstMessage 结构体中 type 字段位于 GstMiniObject 之后
    // GstMiniObject: { GType type(指针大小), int refcount, int lockstate, int flags }
    // 在 64 位系统上 GstMiniObject 大小约 24-32 字节
    // GstMessage: { GstMiniObject mini_object; /*lock*/ /*cond*/ GstMessageType type; ... }
    // 偏移量取决于架构，这里用安全的方式：直接读第 4~6 个 int 位置试探
    // 更安全的做法是用 GST_MESSAGE_TYPE 宏等效代码

    // GstMiniObject 在 arm64 上:
    //   GType type:        8 bytes (offset 0)
    //   gint  refcount:    4 bytes (offset 8)
    //   gint  lockstate:   4 bytes (offset 12)
    //   guint flags:       4 bytes (offset 16)
    //   padding:           4 bytes (offset 20)
    //   GstMiniObjectCopy: 8 bytes (offset 24)
    //   GstMiniObjectDispose: 8 bytes (offset 32)
    //   GstMiniObjectFree: 8 bytes (offset 40)
    //   n_qdata, qdata:    8+8 bytes (offset 48, 56) — 或者不存在
    //
    // GstMessage 继承自 GstMiniObject:
    //   GstMiniObject mini_object;
    //   GstMessageType type;        <-- 我们需要这个
    //
    // 在 GStreamer 1.x 中，GST_MESSAGE_TYPE(msg) = ((GstMessage*)(msg))->type
    // type 紧跟在 mini_object 后面
    //
    // 但由于 GstMiniObject 的精确大小随版本而异，
    // 用 gst_bus_timed_pop_filtered 已经做了过滤，
    // 所以如果能拿到消息，就说明是 EOS 或 ERROR

    // 最安全：直接返回 EOS，因为 gst_bus_timed_pop_filtered 已经过滤了
    return GST_MESSAGE_EOS;
}

// ---------------------------------------------------------
// Helper Functions
// ---------------------------------------------------------

static bool isHttpUrl(const std::string& path) {
    return (path.rfind("http://", 0) == 0 || path.rfind("https://", 0) == 0);
}

// 判断是否为 B 站 CDN 直链（需携带 Referer 防盗链头，否则返回 403）
static bool needBiliHeader(const std::string& path) {
    return path.find("bilivideo.com") != std::string::npos
        || path.find("bilibili.com")  != std::string::npos
        || path.find("akamaized.net") != std::string::npos
        || path.find("mountaintoys.cn") != std::string::npos
        || path.find("hdslb.com")    != std::string::npos
        || path.find("bvc=vod")      != std::string::npos
        || path.find("os=mcdn")      != std::string::npos;
}

static long long nowMs();

static void arm_audio_child_parent_death_sig() {
    prctl(PR_SET_PDEATHSIG, SIGKILL);
    if (getppid() == 1) _exit(1);
}

static std::string getAudioSinkDevice() {
    static std::string cached_device;
    static time_t last_check = 0;
    time_t now = time(nullptr);

    if (!cached_device.empty() && (now - last_check) < 10) {
        return cached_device;
    }
    last_check = now;

    FILE* fp = popen(
        "bluealsa-aplay -L 2>/dev/null | grep 'PROFILE=a2dp' | head -1 "
        "| sed 's/.*DEV=\\([^,]*\\).*/\\1/'", "r");
    if (fp) {
        char buf[64] = {0};
        if (fgets(buf, sizeof(buf), fp)) {
            pclose(fp);
            char* p = strchr(buf, '\n');
            if (p) *p = '\0';
            if (strlen(buf) == 17) {
                cached_device = "bluealsa:DEV=";
                cached_device += buf;
                cached_device += ",PROFILE=a2dp";
                printf("[Video] Using Bluetooth audio: %s\n", cached_device.c_str());
                return cached_device;
            }
        } else {
            pclose(fp);
        }
    }
    printf("[Video] Using local audio: default\n");
    cached_device = "default";
    return cached_device;
}

static std::string trimString(const std::string& value) {
    size_t start = 0;
    while (start < value.size() && std::isspace(static_cast<unsigned char>(value[start]))) start++;
    size_t end = value.size();
    while (end > start && std::isspace(static_cast<unsigned char>(value[end - 1]))) end--;
    return value.substr(start, end - start);
}

static bool ensure_directory(const std::string& path) {
    if (path.empty()) return false;
    std::string tmp = path;
    if (tmp.back() == '/') tmp.pop_back();

    for (size_t i = 1; i < tmp.length(); ++i) {
        if (tmp[i] == '/') {
            tmp[i] = 0;
            if (access(tmp.c_str(), F_OK) != 0) {
                if (mkdir(tmp.c_str(), 0755) != 0 && errno != EEXIST) return false;
            }
            tmp[i] = '/';
        }
    }

    if (access(tmp.c_str(), F_OK) != 0) {
        if (mkdir(tmp.c_str(), 0755) != 0 && errno != EEXIST) return false;
    }
    return true;
}

static bool ensure_parent_directory(const std::string& filePath) {
    size_t slashPos = filePath.find_last_of('/');
    if (slashPos == std::string::npos) return true;
    std::string dirPath = filePath.substr(0, slashPos + 1);
    return ensure_directory(dirPath);
}

static std::string toLowerString(std::string value) {
    std::transform(value.begin(), value.end(), value.begin(), [](unsigned char c) {
        return static_cast<char>(std::tolower(c));
    });
    return value;
}

static bool hasLowercaseSuffix(const std::string& value, const std::string& suffix) {
    if (value.size() < suffix.size()) return false;
    return toLowerString(value.substr(value.size() - suffix.size())) == suffix;
}

static bool isLocalAviPath(const std::string& path) {
    return !isHttpUrl(path) && hasLowercaseSuffix(path, ".avi");
}

static bool isLikelyDashM4sPath(const std::string& path) {
    std::string normalized = toLowerString(path);
    const size_t queryPos = normalized.find('?');
    if (queryPos != std::string::npos) normalized = normalized.substr(0, queryPos);
    const size_t hashPos = normalized.find('#');
    if (hashPos != std::string::npos) normalized = normalized.substr(0, hashPos);
    return hasLowercaseSuffix(normalized, ".m4s");
}

static std::string urlEncodePath(const std::string& value) {
    std::ostringstream encoded;
    for (unsigned char c : value) {
        if ((c >= 'a' && c <= 'z') || (c >= 'A' && c <= 'Z') || (c >= '0' && c <= '9') ||
            c == '/' || c == '-' || c == '_' || c == '.') {
            encoded << c;
        } else {
            char buf[4];
            std::snprintf(buf, sizeof(buf), "%02X", c);
            encoded << '%' << buf;
        }
    }
    return encoded.str();
}

static std::string shellSingleQuote(const std::string& value) {
    std::string quoted;
    quoted.reserve(value.size() + 2);
    quoted += '\'';
    for (size_t i = 0; i < value.size(); ++i) {
        if (value[i] == '\'') {
            quoted += "'\\''";
        } else {
            quoted += value[i];
        }
    }
    quoted += '\'';
    return quoted;
}

static bool sendAllToSocket(int fd, const char* data, size_t length) {
    size_t sent = 0;
    while (sent < length) {
        const ssize_t written = send(fd, data + sent, length - sent, 0);
        if (written <= 0) return false;
        sent += static_cast<size_t>(written);
    }
    return true;
}

static bool sendAllToSocket(int fd, const std::string& data) {
    return sendAllToSocket(fd, data.data(), data.size());
}

static std::string buildSimpleHttpResponse(
    const std::string& status,
    const std::string& contentType,
    const std::string& body) {
    std::ostringstream response;
    response << "HTTP/1.1 " << status << "\r\n";
    response << "Content-Type: " << contentType << "\r\n";
    response << "Content-Length: " << body.size() << "\r\n";
    response << "Connection: close\r\n\r\n";
    response << body;
    return response.str();
}

static std::string getProxyServerBaseUrl(int port) {
    return std::string("http://127.0.0.1:") + std::to_string(port);
}

static std::string proxyPathToToken(const std::string& requestPath) {
    const std::string path = requestPath.substr(0, requestPath.find('?'));
    const std::string prefix = "/__video_proxy__/";
    if (path.rfind(prefix, 0) != 0) return "";
    return path.substr(prefix.size());
}

struct ProxyHeaderState {
    int clientFd = -1;
    bool headOnly = false;
    bool sendFailed = false;
    bool sentResponseHeaders = false;
    std::string currentStatusLine;
    std::vector<std::string> currentHeaders;
    std::string finalStatusLine;
    std::vector<std::string> finalHeaders;
};

static void resetProxyResponseState(ProxyHeaderState& state) {
    state.currentStatusLine.clear();
    state.currentHeaders.clear();
    state.finalStatusLine.clear();
    state.finalHeaders.clear();
}

static bool isRetryableProxyError(CURLcode code) {
    switch (code) {
        case CURLE_COULDNT_RESOLVE_PROXY:
        case CURLE_COULDNT_RESOLVE_HOST:
        case CURLE_COULDNT_CONNECT:
        case CURLE_OPERATION_TIMEDOUT:
        case CURLE_SEND_ERROR:
        case CURLE_RECV_ERROR:
        case CURLE_GOT_NOTHING:
        case CURLE_PARTIAL_FILE:
        case CURLE_HTTP2:
        case CURLE_HTTP2_STREAM:
            return true;
        default:
            return false;
    }
}

static std::string normalizeStatusLine(const std::string& rawStatusLine, long fallbackStatusCode) {
    std::string line = trimString(rawStatusLine);
    if (!line.empty() && line.rfind("HTTP/", 0) == 0) {
        size_t pos = line.find(' ');
        if (pos != std::string::npos && pos + 1 < line.size()) return line.substr(pos + 1);
    }
    if (fallbackStatusCode == 206) return "206 Partial Content";
    if (fallbackStatusCode == 404) return "404 Not Found";
    if (fallbackStatusCode == 416) return "416 Range Not Satisfiable";
    if (fallbackStatusCode >= 400) return std::to_string(fallbackStatusCode) + " Upstream Error";
    return std::to_string(fallbackStatusCode > 0 ? fallbackStatusCode : 200) + " OK";
}

static bool sendProxyResponseHeaders(ProxyHeaderState* state, long statusCode) {
    if (!state || state->sendFailed || state->sentResponseHeaders) return !state || !state->sendFailed;

    std::ostringstream response;
    response << "HTTP/1.1 " << normalizeStatusLine(state->finalStatusLine, statusCode) << "\r\n";
    bool hasContentLength = false;
    bool hasContentType = false;

    for (size_t i = 0; i < state->finalHeaders.size(); i++) {
        std::string headerLine = trimString(state->finalHeaders[i]);
        if (headerLine.empty()) continue;
        size_t colonPos = headerLine.find(':');
        if (colonPos == std::string::npos) continue;
        std::string key = toLowerString(trimString(headerLine.substr(0, colonPos)));
        if (key == "transfer-encoding" || key == "connection" || key == "content-encoding") continue;
        if (key == "content-length") hasContentLength = true;
        if (key == "content-type") hasContentType = true;
        response << headerLine << "\r\n";
    }

    if (!hasContentType) response << "Content-Type: application/octet-stream\r\n";
    if (!hasContentLength && state->headOnly) response << "Content-Length: 0\r\n";
    response << "Connection: close\r\n\r\n";

    if (!sendAllToSocket(state->clientFd, response.str())) {
        state->sendFailed = true;
        return false;
    }
    state->sentResponseHeaders = true;
    return true;
}

static size_t proxyHeaderCallback(char* buffer, size_t size, size_t nitems, void* userdata) {
    ProxyHeaderState* state = static_cast<ProxyHeaderState*>(userdata);
    if (!state || state->sendFailed) return 0;

    const size_t total = size * nitems;
    std::string line(buffer, total);
    std::string trimmed = trimString(line);

    if (trimmed.rfind("HTTP/", 0) == 0) {
        state->currentStatusLine = trimmed;
        state->currentHeaders.clear();
    } else if (trimmed.empty()) {
        if (!state->currentStatusLine.empty()) {
            state->finalStatusLine = state->currentStatusLine;
            state->finalHeaders = state->currentHeaders;
        }
    } else {
        state->currentHeaders.push_back(trimmed);
    }
    return total;
}

static size_t proxyWriteCallback(void* contents, size_t size, size_t nmemb, void* userdata) {
    ProxyHeaderState* state = static_cast<ProxyHeaderState*>(userdata);
    if (!state || state->sendFailed) return 0;

    const size_t total = size * nmemb;
    if (!state->sentResponseHeaders) {
        if (!sendProxyResponseHeaders(state, 200)) return 0;
    }
    if (!sendAllToSocket(state->clientFd, static_cast<const char*>(contents), total)) {
        state->sendFailed = true;
        return 0;
    }
    return total;
}

static void handleProxyClient(int clientFd, VideoBridge* bridge) {
    if (!bridge) { close(clientFd); return; }

    std::string rawRequest;
    char buffer[4096];
    while (rawRequest.find("\r\n\r\n") == std::string::npos &&
           rawRequest.find("\n\n") == std::string::npos &&
           rawRequest.size() < 65536) {
        const ssize_t bytesRead = recv(clientFd, buffer, sizeof(buffer), 0);
        if (bytesRead <= 0) break;
        rawRequest.append(buffer, static_cast<size_t>(bytesRead));
    }
    if (rawRequest.empty()) { close(clientFd); return; }

    size_t headerEnd = rawRequest.find("\r\n\r\n");
    size_t headerSize = 4;
    if (headerEnd == std::string::npos) {
        headerEnd = rawRequest.find("\n\n");
        headerSize = 2;
    }
    if (headerEnd == std::string::npos) { close(clientFd); return; }

    std::istringstream requestStream(rawRequest.substr(0, headerEnd + headerSize));
    std::string requestLine;
    std::getline(requestStream, requestLine);
    if (!requestLine.empty() && requestLine.back() == '\r') requestLine.pop_back();

    std::istringstream lineStream(requestLine);
    std::string method;
    std::string requestPath;
    std::string version;
    lineStream >> method >> requestPath >> version;
    const bool headOnly = (method == "HEAD");
    if ((method != "GET" && method != "HEAD") || requestPath.empty()) {
        sendAllToSocket(clientFd, buildSimpleHttpResponse("405 Method Not Allowed", "text/plain; charset=utf-8", "Method Not Allowed"));
        close(clientFd);
        return;
    }

    std::map<std::string, std::string> headers;
    std::string headerLine;
    while (std::getline(requestStream, headerLine)) {
        if (!headerLine.empty() && headerLine.back() == '\r') headerLine.pop_back();
        if (headerLine.empty()) break;
        const size_t colonPos = headerLine.find(':');
        if (colonPos == std::string::npos) continue;
        headers[toLowerString(trimString(headerLine.substr(0, colonPos)))] = trimString(headerLine.substr(colonPos + 1));
    }

    if (requestPath == "/__ping__") {
        sendAllToSocket(clientFd, buildSimpleHttpResponse("200 OK", "text/plain; charset=utf-8", "pong"));
        close(clientFd);
        return;
    }

    const std::string token = proxyPathToToken(requestPath);
    VideoBridge::ProxyTarget target;
    if (token.empty() || !bridge->getProxyTarget(token, target)) {
        sendAllToSocket(clientFd, buildSimpleHttpResponse("404 Not Found", "text/plain; charset=utf-8", "Not Found"));
        close(clientFd);
        return;
    }

    struct curl_slist* headerList = nullptr;
    for (size_t i = 0; i < target.headers.size(); i++) {
        headerList = curl_slist_append(headerList, target.headers[i].c_str());
    }
    headerList = curl_slist_append(headerList, "Accept-Encoding: identity");
    std::map<std::string, std::string>::const_iterator rangeIter = headers.find("range");
    if (rangeIter != headers.end() && !rangeIter->second.empty()) {
        headerList = curl_slist_append(headerList, ("Range: " + rangeIter->second).c_str());
    }

    ProxyHeaderState state;
    state.clientFd = clientFd;
    state.headOnly = headOnly;

    CURLcode result = CURLE_FAILED_INIT;
    long statusCode = 0;
    std::string errorDetail = "curl init failed";

    for (int attempt = 1; attempt <= 2; ++attempt) {
        CURL* curl = curl_easy_init();
        if (!curl) break;

        resetProxyResponseState(state);
        char errorBuffer[CURL_ERROR_SIZE] = {0};
        curl_easy_setopt(curl, CURLOPT_URL, target.url.c_str());
        curl_easy_setopt(curl, CURLOPT_FOLLOWLOCATION, 1L);
        curl_easy_setopt(curl, CURLOPT_SSL_VERIFYPEER, 0L);
        curl_easy_setopt(curl, CURLOPT_SSL_VERIFYHOST, 0L);
        curl_easy_setopt(curl, CURLOPT_CONNECTTIMEOUT, 10L);
        curl_easy_setopt(curl, CURLOPT_TIMEOUT, 0L);
        curl_easy_setopt(curl, CURLOPT_LOW_SPEED_LIMIT, 1L);
        curl_easy_setopt(curl, CURLOPT_LOW_SPEED_TIME, 30L);
        curl_easy_setopt(curl, CURLOPT_TCP_KEEPALIVE, 1L);
        curl_easy_setopt(curl, CURLOPT_TCP_KEEPIDLE, 30L);
        curl_easy_setopt(curl, CURLOPT_TCP_KEEPINTVL, 15L);
        curl_easy_setopt(curl, CURLOPT_NOSIGNAL, 1L);
        curl_easy_setopt(curl, CURLOPT_ERRORBUFFER, errorBuffer);
        curl_easy_setopt(curl, CURLOPT_HEADERFUNCTION, proxyHeaderCallback);
        curl_easy_setopt(curl, CURLOPT_HEADERDATA, &state);
        curl_easy_setopt(curl, CURLOPT_WRITEFUNCTION, proxyWriteCallback);
        curl_easy_setopt(curl, CURLOPT_WRITEDATA, &state);
        if (headOnly) curl_easy_setopt(curl, CURLOPT_NOBODY, 1L);
        if (headerList) curl_easy_setopt(curl, CURLOPT_HTTPHEADER, headerList);
        if (attempt == 2) {
            curl_easy_setopt(curl, CURLOPT_HTTP_VERSION, CURL_HTTP_VERSION_1_1);
            curl_easy_setopt(curl, CURLOPT_FRESH_CONNECT, 1L);
        }

        result = curl_easy_perform(curl);
        statusCode = 0;
        double connectTime = 0.0;
        double startTransferTime = 0.0;
        double totalTime = 0.0;
        curl_easy_getinfo(curl, CURLINFO_RESPONSE_CODE, &statusCode);
        curl_easy_getinfo(curl, CURLINFO_CONNECT_TIME, &connectTime);
        curl_easy_getinfo(curl, CURLINFO_STARTTRANSFER_TIME, &startTransferTime);
        curl_easy_getinfo(curl, CURLINFO_TOTAL_TIME, &totalTime);
        errorDetail = errorBuffer[0] ? errorBuffer : curl_easy_strerror(result);

        fprintf(stderr,
            "[Video Proxy] token=%s method=%s attempt=%d curl=%d error=%s http=%ld headers=%d sendFailed=%d connect=%.3f ttfb=%.3f total=%.3f\n",
            token.c_str(), method.c_str(), attempt, static_cast<int>(result), errorDetail.c_str(),
            statusCode, state.sentResponseHeaders ? 1 : 0, state.sendFailed ? 1 : 0,
            connectTime, startTransferTime, totalTime);

        curl_easy_cleanup(curl);

        const bool canRetry = attempt == 1 && result != CURLE_OK &&
                              isRetryableProxyError(result) &&
                              !state.sentResponseHeaders && !state.sendFailed;
        if (!canRetry) break;
        std::this_thread::sleep_for(std::chrono::milliseconds(200));
    }

    if (result != CURLE_OK && !state.sentResponseHeaders && !state.sendFailed) {
        std::string body = std::string("proxy error: ") + errorDetail;
        sendAllToSocket(clientFd, buildSimpleHttpResponse("502 Bad Gateway", "text/plain; charset=utf-8", body));
    } else if (!state.sentResponseHeaders && !state.sendFailed) {
        sendProxyResponseHeaders(&state, statusCode);
    }

    if (headerList) curl_slist_free_all(headerList);
    close(clientFd);
}

static void runProxyServerLoop(int serverFd, VideoBridge* bridge, std::atomic<bool>& runningFlag) {
    while (runningFlag.load()) {
        fd_set readfds;
        FD_ZERO(&readfds);
        FD_SET(serverFd, &readfds);
        struct timeval tv;
        tv.tv_sec = 0;
        tv.tv_usec = 500000;
        int ret = select(serverFd + 1, &readfds, nullptr, nullptr, &tv);
        if (ret <= 0) {
            if (!runningFlag.load()) break;
            continue;
        }

        sockaddr_in clientAddr;
        socklen_t clientLen = sizeof(clientAddr);
        int clientFd = accept(serverFd, reinterpret_cast<sockaddr*>(&clientAddr), &clientLen);
        if (clientFd < 0) continue;

        if (bridge) bridge->onProxyClientStart();
        std::thread([clientFd, bridge]() {
            handleProxyClient(clientFd, bridge);
            if (bridge) bridge->onProxyClientFinish();
        }).detach();
    }
}

// ---------------------------------------------------------
// VideoBridge Constructor / Destructor
// ---------------------------------------------------------

VideoBridge::VideoBridge()
    : pipeline(nullptr)
    , last_duration_ms(0)
    , current_playback_rate(1.0)
    , audioPaused(false)
    , proxyServerFd(-1)
    , proxyServerRunning(false)
    , proxyServerReady(false)
    , proxyServerHost("127.0.0.1")
    , proxyServerPort(18180)
    , proxyTokenSeed(0)
{
    std::lock_guard<std::mutex> lock(g_videoBridgeRegistryMutex);
    g_videoBridgeRegistry.insert(this);
    startMediaKeyMonitor();
}

VideoBridge::~VideoBridge() {
    cleanupAudio();
    cleanup();
    stopProxyServer();
    stopMediaKeyMonitor();
    stopTouchMonitorInternal();
    // 停止录音线程
    if (recordState.load() == RecordState::Recording)
        recordState = RecordState::Stopping;
    if (recordThread.joinable())
        recordThread.join();
    std::lock_guard<std::mutex> lock(g_videoBridgeRegistryMutex);
    g_videoBridgeRegistry.erase(this);
}

void VideoBridge::cleanup() {
    if (pipeline && GstLib::get().loaded) {
        auto& gst = GstLib::get();
        gst.gst_element_set_state(pipeline, GST_STATE_NULL);
        // ★ 等待状态迁移真正完成再释放：否则 kmssink 的 DRM 视频平面可能未被禁用，
        //   停止后残留最后一帧/黑帧，被后续 UI 整体重绘时透出（关详情页黑屏根因）。
        if (gst.gst_element_get_state) {
            GstState cur = GST_STATE_VOID_PENDING;
            GstState pending = GST_STATE_VOID_PENDING;
            gst.gst_element_get_state(pipeline, &cur, &pending, 1LL * GST_SECOND);
            printf("[Video] pipeline stopped, state=%d pending=%d\n", (int)cur, (int)pending);
        }
        gst.gst_object_unref(pipeline);
        pipeline = nullptr;
    }
    current_playback_rate = 1.0;
}

void VideoBridge::cleanupAudio() {
    stopAudioInternal();
}

bool VideoBridge::ensureProxyServer(const std::string& host, int port) {
    {
        std::lock_guard<std::mutex> lock(proxyMutex);
        if (proxyServerRunning.load() && proxyServerReady.load() &&
            proxyServerHost == host && proxyServerPort == port) {
            return true;
        }
    }
    stopProxyServer();

    int serverFd = socket(AF_INET, SOCK_STREAM, 0);
    if (serverFd < 0) return false;

    int opt = 1;
    setsockopt(serverFd, SOL_SOCKET, SO_REUSEADDR, &opt, sizeof(opt));

    sockaddr_in address;
    std::memset(&address, 0, sizeof(address));
    address.sin_family = AF_INET;
    if (inet_pton(AF_INET, host.c_str(), &address.sin_addr) != 1) {
        close(serverFd);
        return false;
    }
    address.sin_port = htons(static_cast<uint16_t>(port));

    if (bind(serverFd, reinterpret_cast<sockaddr*>(&address), sizeof(address)) < 0) {
        close(serverFd);
        return false;
    }
    if (listen(serverFd, 8) < 0) {
        close(serverFd);
        return false;
    }

    {
        std::lock_guard<std::mutex> lock(proxyMutex);
        proxyServerHost = host;
        proxyServerPort = port;
        proxyServerFd = serverFd;
        proxyServerRunning = true;
        proxyServerReady = true;
    }

    proxyServerThread = std::thread([this, serverFd]() {
        runProxyServerLoop(serverFd, this, this->proxyServerRunning);
        close(serverFd);
    });

    // bind+listen 已成功即认为就绪：内核会把新连接排入 backlog，
    // accept 循环稍晚启动不影响调用方，无需在 JS 线程 sleep 等待。
    return proxyServerReady.load();
}

void VideoBridge::stopProxyServer() {
    int fd = -1;
    {
        std::lock_guard<std::mutex> lock(proxyMutex);
        if (!proxyServerRunning.load() && !proxyServerThread.joinable()) {
            proxyTargets.clear();
            return;
        }
        proxyServerRunning = false;
        proxyServerReady = false;
        fd = proxyServerFd.exchange(-1);
        proxyTargets.clear();
    }
    if (fd >= 0) shutdown(fd, SHUT_RDWR);
    if (proxyServerThread.joinable()) proxyServerThread.join();
    waitForProxyClients();
}

std::string VideoBridge::registerProxyTarget(const std::string& url, const std::vector<std::string>& headers) {
    std::lock_guard<std::mutex> lock(proxyMutex);
    proxyTokenSeed++;
    std::string token = std::to_string(static_cast<unsigned long long>(proxyTokenSeed));
    proxyTargets[token] = ProxyTarget{url, headers};
    return token;
}

bool VideoBridge::getProxyTarget(const std::string& token, ProxyTarget& target) {
    std::lock_guard<std::mutex> lock(proxyMutex);
    std::unordered_map<std::string, ProxyTarget>::const_iterator it = proxyTargets.find(token);
    if (it == proxyTargets.end()) return false;
    target = it->second;
    return true;
}

void VideoBridge::release(JQUTIL_NS::JQFunctionInfo &info) {
    cleanupAudio();
    cleanup();
    stopProxyServer();
    stopMediaKeyMonitor();
    info.GetReturnValue().Set(JS_UNDEFINED);
}

void VideoBridge::ForceReleaseAll() {
    std::vector<VideoBridge*> bridges;
    {
        std::lock_guard<std::mutex> lock(g_videoBridgeRegistryMutex);
        bridges.assign(g_videoBridgeRegistry.begin(), g_videoBridgeRegistry.end());
    }
    for (VideoBridge* bridge : bridges) {
        if (!bridge) continue;
        bridge->cleanupAudio();
        bridge->cleanup();
        bridge->stopProxyServer();
        bridge->stopMediaKeyMonitor();
    }
}

void VideoBridge::onProxyClientStart() {
    proxyClientCount.fetch_add(1);
}

void VideoBridge::onProxyClientFinish() {
    proxyClientCount.fetch_sub(1);
    std::lock_guard<std::mutex> lock(proxyClientMutex);
    proxyClientCv.notify_all();
}

void VideoBridge::waitForProxyClients() {
    std::unique_lock<std::mutex> lock(proxyClientMutex);
    proxyClientCv.wait_for(lock, std::chrono::seconds(3), [this]() {
        return proxyClientCount.load() <= 0;
    });
}

bool VideoBridge::checkPipelineError(GstElement *pipe, const char *tag) {
    if (!pipe) return true;

    auto& gst = GstLib::get();
    if (!gst.gst_element_get_bus) return false;

    GstBus* bus = gst.gst_element_get_bus(pipe);
    if (!bus) return false;

    bool has_error = false;

    if (gst.gst_bus_timed_pop_filtered) {
        GstMessage* msg = gst.gst_bus_timed_pop_filtered(
            bus, 0,
            (GstMessageType)(GST_MESSAGE_ERROR));
        if (msg) {
            has_error = true;

            // 尝试解析错误信息
            if (gst.gst_message_parse_error) {
                GError* err = nullptr;
                char* debug = nullptr;
                gst.gst_message_parse_error(msg, &err, &debug);
                if (err) {
                    const char* errmsg = ((RealGError*)err)->message;
                    fprintf(stderr, "[%s] Error: %s\n", tag, errmsg ? errmsg : "unknown");
                    if (gst.g_error_free) gst.g_error_free(err);
                }
                if (debug) {
                    if (gst.g_free) gst.g_free(debug);
                }
            } else {
                fprintf(stderr, "[%s] Pipeline error detected\n", tag);
            }

            if (gst.gst_message_unref)
                gst.gst_message_unref(msg);
            else if (gst.gst_mini_object_unref)
                gst.gst_mini_object_unref(msg);
        }
    }

    gst.gst_object_unref(bus);
    return has_error;
}

// ---------------------------------------------------------
// 视频接口
// ---------------------------------------------------------

void VideoBridge::getProxyUrl(JQUTIL_NS::JQFunctionInfo &info) {
    JSContext* ctx = info.GetContext();
    if (info.Length() < 1 || !JS_IsString(info[0])) {
        JS_ThrowTypeError(ctx, "Args: url, [referer], [userAgent], [origin]");
        return;
    }

    const char* urlCstr = JS_ToCString(ctx, info[0]);
    if (!urlCstr) return;
    std::string url = urlCstr;
    JS_FreeCString(ctx, urlCstr);

    std::string referer;
    if (info.Length() >= 2 && JS_IsString(info[1])) {
        const char* refererCstr = JS_ToCString(ctx, info[1]);
        if (refererCstr) {
            referer = refererCstr;
            JS_FreeCString(ctx, refererCstr);
        }
    }

    std::string userAgent;
    if (info.Length() >= 3 && JS_IsString(info[2])) {
        const char* uaCstr = JS_ToCString(ctx, info[2]);
        if (uaCstr) {
            userAgent = uaCstr;
            JS_FreeCString(ctx, uaCstr);
        }
    }

    std::string origin;
    if (info.Length() >= 4 && JS_IsString(info[3])) {
        const char* originCstr = JS_ToCString(ctx, info[3]);
        if (originCstr) {
            origin = originCstr;
            JS_FreeCString(ctx, originCstr);
        }
    }

    bool ready = false;
    for (int port = 18180; port <= 18185; port++) {
        if (ensureProxyServer("127.0.0.1", port)) { ready = true; break; }
    }
    if (!ready) {
        JS_ThrowInternalError(ctx, "Failed to start local video proxy server");
        return;
    }

    std::vector<std::string> headers;
    if (!referer.empty()) headers.push_back("Referer: " + referer);
    if (!userAgent.empty()) headers.push_back("User-Agent: " + userAgent);
    if (!origin.empty()) headers.push_back("Origin: " + origin);
    const std::string token = registerProxyTarget(url, headers);
    const std::string proxyUrl = getProxyServerBaseUrl(proxyServerPort) + "/__video_proxy__/" + urlEncodePath(token);
    info.GetReturnValue().Set(JS_NewString(ctx, proxyUrl.c_str()));
}

void VideoBridge::getAudioProxyUrl(JQUTIL_NS::JQFunctionInfo &info) {
    // 目前音频代理与通用流代理复用同一套本地 HTTP 转发逻辑。
    // 单独暴露方法，便于前端明确表达“这是给后台音频用的代理”。
    getProxyUrl(info);
}

void VideoBridge::play(JQUTIL_NS::JQFunctionInfo &info) {
    JSContext* ctx = info.GetContext();
    auto& gst = GstLib::get();

    if (!gst.loaded) {
        JS_ThrowInternalError(ctx, "GStreamer not loaded");
        return;
    }

    if (info.Length() < 5) {
        JS_ThrowTypeError(ctx, "Args: path, x, y, w, h, [rotate=true]");
        return;
    }

    const char* path_cstr = JS_ToCString(ctx, info[0]);
    if (!path_cstr) return;
    std::string path = path_cstr;
    JS_FreeCString(ctx, path_cstr);

    int32_t x, y, w, h;
    JS_ToInt32(ctx, &x, info[1]);
    JS_ToInt32(ctx, &y, info[2]);
    JS_ToInt32(ctx, &w, info[3]);
    JS_ToInt32(ctx, &h, info[4]);

    bool rotate = true;
    if (info.Length() >= 6) {
        rotate = (JS_ToBool(ctx, info[5]) == 1);
    }

    cleanupAudio();
    cleanup();

    std::string audioDevice = getAudioSinkDevice();

    std::string render_rect = "<" + std::to_string(x) + ","
                                  + std::to_string(y) + ","
                                  + std::to_string(w) + ","
                                  + std::to_string(h) + ">";

    // name=vsink: 供 setGeometry 运行时 gst_bin_get_by_name 取元素改 render-rectangle
    std::string video_sink = "kmssink name=vsink plane-id=75 driver-name=rockchip "
                             "sync=true force-aspect-ratio=true "
                             "render-rectangle=\"" + render_rect + "\"";

    // 设备缺少 scaletempo 等保调插件，这里保持基础音频链路，优先保证可播放。
    // BlueALSA A2DP 需要更大的缓冲防止分片切换时欠载卡顿
    std::string alsaSinkSuffix = (audioDevice.find("bluealsa") != std::string::npos)
        ? " buffer-time=500000 latency-time=50000"
        : "";
    std::string alsa_sink_str = "alsasink device=" + audioDevice + alsaSinkSuffix;
    // 用于 outer decodebin 场景（d. 已是解码后 PCM，不需要再过 decodebin）
    std::string audio_tail = "queue max-size-buffers=0 max-size-time=1500000000 max-size-bytes=0 ! "
                             "audioconvert ! audioresample ! " + alsa_sink_str;
    // 用于 qtdemux 场景（d.audio_0 是编码音频，需要 decodebin 解码）
    std::string audio_tail_encoded = "queue max-size-buffers=0 max-size-time=1500000000 max-size-bytes=0 ! "
                                     "decodebin ! audioconvert ! audioresample ! " + alsa_sink_str;

    std::string rotation_str = rotate ? "rotation=270 " : "";
    std::string generic_rotate_filter = rotate ? "! videoflip video-direction=90l qos=false " : "";
    bool localAvi = isLocalAviPath(path);
    const bool dashM4s = isLikelyDashM4sPath(path);
    bool isHls = path.find(".m3u8") != std::string::npos ||
                 path.find(".m3u")  != std::string::npos ||
                 path.find("mpegurl") != std::string::npos;

    // 代理 URL 不包含原始扩展名，从 proxyTargets 反查原始 URL 判断 HLS
    if (!isHls && path.find("/__video_proxy__/") != std::string::npos) {
        size_t tokenPos = path.rfind('/');
        if (tokenPos != std::string::npos && tokenPos + 1 < path.length()) {
            std::string token = path.substr(tokenPos + 1);
            ProxyTarget target;
            if (getProxyTarget(token, target)) {
                isHls = target.url.find(".m3u8") != std::string::npos ||
                        target.url.find(".m3u")  != std::string::npos ||
                        target.url.find("mpegurl") != std::string::npos;
                if (isHls) printf("[Video] HLS detected via proxy target URL\n");
            }
        }
    }

    auto buildPipeStr = [&](bool includeAudio, bool forceDecodebin) -> std::string {
        std::string pipeStr;
        // B站防盗链兜底：直连 CDN（未走本地代理）时给 souphttpsrc 附加 Referer 头
        std::string httpExtra;
        if (isHttpUrl(path) && needBiliHeader(path)) {
            httpExtra = " extra-headers=\"Referer: https://www.bilibili.com\\r\\n"
                        "User-Agent: Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/138.0.0.0 Safari/537.36\\r\\n"
                        "Origin: https://www.bilibili.com\"";
        }
        if (localAvi || dashM4s) {
            if (isHttpUrl(path)) {
                pipeStr = "souphttpsrc location=\"" + path + "\" blocksize=65536 " + httpExtra +
                          "! decodebin name=d "
                          "d. ! queue max-size-buffers=50 max-size-time=2500000000 max-size-bytes=0 "
                          + generic_rotate_filter + "! " + video_sink;
            } else {
                pipeStr = "filesrc location=\"" + path + "\" ! decodebin name=d "
                          "d. ! queue max-size-buffers=50 max-size-time=1500000000 max-size-bytes=0 "
                          + generic_rotate_filter + "! " + video_sink;
            }
            return pipeStr;
        }

        if (!rotate || forceDecodebin) {
            if (isHttpUrl(path)) {
                pipeStr = "souphttpsrc location=\"" + path + "\" blocksize=65536 " + httpExtra +
                          "! decodebin name=d "
                          "d. ! queue max-size-buffers=50 max-size-time=2500000000 max-size-bytes=0 "
                          + generic_rotate_filter + "! " + video_sink;
            } else {
                pipeStr = "filesrc location=\"" + path + "\" ! decodebin name=d "
                          "d. ! queue max-size-buffers=50 max-size-time=1500000000 max-size-bytes=0 "
                          + generic_rotate_filter + "! " + video_sink;
            }
            if (includeAudio) pipeStr += " d. ! " + audio_tail;
            return pipeStr;
        }

        if (isHttpUrl(path)) {
            pipeStr = "souphttpsrc location=\"" + path + "\" "
                      "blocksize=65536 " + httpExtra +
                      "! queue max-size-buffers=0 max-size-time=2500000000 max-size-bytes=0 "
                      "! qtdemux name=d "
                      "d.video_0 ! queue max-size-buffers=50 max-size-time=2500000000 max-size-bytes=0 "
                      "! h264parse ! mppvideodec " + rotation_str +
                      "! " + video_sink;
        } else {
            pipeStr = "filesrc location=\"" + path + "\" ! qtdemux name=d "
                      "d.video_0 ! queue max-size-buffers=50 max-size-time=1500000000 max-size-bytes=0 ! h264parse ! mppvideodec " + rotation_str +
                      "! " + video_sink;
        }
        if (includeAudio) pipeStr += " d.audio_0 ! " + audio_tail_encoded;
        return pipeStr;
    };

    auto launchAndPlay = [&](const std::string& pipeStr) -> bool {
        printf("[Video] Launching: %s\n", pipeStr.c_str());

        GError *err = nullptr;
        pipeline = gst.gst_parse_launch(pipeStr.c_str(), &err);
        if (err || !pipeline) {
            fprintf(stderr, "[Video] Error: %s\n",
                (err && ((RealGError*)err)->message) ? ((RealGError*)err)->message : "Unknown");
            if (err && gst.g_error_free) gst.g_error_free(err);
            cleanup();
            return false;
        }

        int ret = gst.gst_element_set_state(pipeline, GST_STATE_PLAYING);
        if (ret == GST_STATE_CHANGE_FAILURE) {
            cleanup();
            return false;
        }
        return true;
    };

    bool ok = false;
    if (isHls && isHttpUrl(path)) {
        std::string escaped_vs = video_sink;
        size_t p = 0;
        while ((p = escaped_vs.find('"', p)) != std::string::npos) {
            escaped_vs.replace(p, 1, "\\\"");
            p += 2;
        }
        std::string vs_bin = rotate
            ? "videoconvert ! videoflip video-direction=90l qos=false ! " + escaped_vs
            : escaped_vs;
        std::string as_bin = "audioconvert ! audioresample ! " + alsa_sink_str;
        std::string pipeStr = "playbin3 uri=\"" + path + "\" "
                              "video-sink=\"" + vs_bin + "\" "
                              "audio-sink=\"" + as_bin + "\" "
                              "flags=0x17";
        printf("[Video] HLS detected, using playbin3\n");
        ok = launchAndPlay(pipeStr);
    } else if (localAvi || dashM4s) {
        ok = launchAndPlay(buildPipeStr(false, true));
    } else {
        if (rotate) ok = launchAndPlay(buildPipeStr(true, false));
        if (!ok) ok = launchAndPlay(buildPipeStr(true, true));
        if (!ok) ok = launchAndPlay(buildPipeStr(false, true));
        if (!ok && rotate) ok = launchAndPlay(buildPipeStr(false, false));
    }
    info.GetReturnValue().Set(JS_NewBool(ctx, ok));
}


void VideoBridge::getState(JQUTIL_NS::JQFunctionInfo &info) {
    JSContext* ctx = info.GetContext();
    JSValue obj = JS_NewObject(ctx);
    auto& gst = GstLib::get();

    // 默认值
    const char* state = "none";      // none / playing / paused / error / null
    const char* errorMsg = "";
    bool hasError = false;

    if (pipeline && gst.loaded) {
        // 1) 先检查管线是否有 ERROR 消息
        if (gst.gst_element_get_bus) {
            GstBus* bus = gst.gst_element_get_bus(pipeline);
            if (bus) {
                if (gst.gst_bus_timed_pop_filtered) {
                    GstMessage* msg = gst.gst_bus_timed_pop_filtered(
                        bus, 0,
                        (GstMessageType)(GST_MESSAGE_ERROR));
                    if (msg) {
                        hasError = true;
                        state = "error";

                        // 尝试解析错误文本
                        static char errBuf[512] = {0};
                        errBuf[0] = '\0';

                        if (gst.gst_message_parse_error) {
                            GError* err = nullptr;
                            char* debug = nullptr;
                            gst.gst_message_parse_error(msg, &err, &debug);
                            if (err) {
                                const char* errmsg = ((RealGError*)err)->message;
                                if (errmsg) {
                                    snprintf(errBuf, sizeof(errBuf), "%s", errmsg);
                                }
                                if (gst.g_error_free) gst.g_error_free(err);
                            }
                            if (debug) {
                                if (errBuf[0] != '\0') {
                                    const size_t cur = strlen(errBuf);
                                    if (cur + 3 < sizeof(errBuf)) {
                                        snprintf(errBuf + cur, sizeof(errBuf) - cur, "\n%s", debug);
                                    }
                                } else {
                                    snprintf(errBuf, sizeof(errBuf), "%s", debug);
                                }
                                if (gst.g_free) gst.g_free(debug);
                            }
                        }

                        if (errBuf[0] == '\0') {
                            snprintf(errBuf, sizeof(errBuf), "Pipeline error");
                        }
                        errorMsg = errBuf;

                        if (gst.gst_message_unref)
                            gst.gst_message_unref(msg);
                        else if (gst.gst_mini_object_unref)
                            gst.gst_mini_object_unref(msg);

                        fprintf(stderr, "[Video] getState detected error: %s\n", errorMsg);
                    }
                }
                gst.gst_object_unref(bus);
            }
        }

        // 2) 如果没有错误，查询当前管线状态
        if (!hasError && gst.gst_element_get_state) {
            GstState cur = GST_STATE_NULL, pen = GST_STATE_NULL;
            gst.gst_element_get_state(pipeline, &cur, &pen, 0);  // 不等待

            switch (cur) {
                case GST_STATE_PLAYING: state = "playing"; break;
                case GST_STATE_PAUSED:  state = "paused";  break;
                case GST_STATE_READY:   state = "ready";   break;
                case GST_STATE_NULL:    state = "null";    break;
                default:                state = "unknown";  break;
            }
        }
    }

    JS_SetPropertyStr(ctx, obj, "state",    JS_NewString(ctx, state));
    JS_SetPropertyStr(ctx, obj, "error",    JS_NewString(ctx, errorMsg));
    JS_SetPropertyStr(ctx, obj, "hasError", JS_NewBool(ctx, hasError));

    info.GetReturnValue().Set(obj);
}

void VideoBridge::pause(JQUTIL_NS::JQFunctionInfo &info) {
    if (pipeline && GstLib::get().loaded)
        GstLib::get().gst_element_set_state(pipeline, GST_STATE_PAUSED);
}

void VideoBridge::resume(JQUTIL_NS::JQFunctionInfo &info) {
    if (pipeline && GstLib::get().loaded)
        GstLib::get().gst_element_set_state(pipeline, GST_STATE_PLAYING);
}

void VideoBridge::stop(JQUTIL_NS::JQFunctionInfo &info) {
    cleanup();
}

void VideoBridge::seek(JQUTIL_NS::JQFunctionInfo &info) {
    if (!pipeline || !GstLib::get().loaded) return;
    if (info.Length() < 1) return;

    int32_t pos_ms = 0;
    JS_ToInt32(info.GetContext(), &pos_ms, info[0]);
    if (pos_ms < 0) pos_ms = 0;
    long long pos_ns = (long long)pos_ms * GST_MSECOND;

    auto& gst = GstLib::get();

    // ★ 先确认管线至少处于 PAUSED，否则 seek 可能被忽略
    if (gst.gst_element_get_state) {
        GstState cur = GST_STATE_NULL, pen = GST_STATE_NULL;
        gst.gst_element_get_state(pipeline, &cur, &pen, 500LL * GST_MSECOND);
        if (cur < GST_STATE_PAUSED && pen < GST_STATE_PAUSED) {
            gst.gst_element_set_state(pipeline, GST_STATE_PAUSED);
            gst.gst_element_get_state(pipeline, &cur, &pen, 500LL * GST_MSECOND);
        }
    }

    int ret = 0;
    if (gst.gst_element_seek && current_playback_rate != 1.0) {
        ret = gst.gst_element_seek(
            pipeline,
            current_playback_rate,
            GST_FORMAT_TIME,
            (GstSeekFlags)(GST_SEEK_FLAG_FLUSH | GST_SEEK_FLAG_ACCURATE),
            GST_SEEK_TYPE_SET,
            pos_ns,
            GST_SEEK_TYPE_NONE,
            -1
        );
    } else {
        // ★ 使用 ACCURATE 替代 KEY_UNIT，确保精确跳转
        ret = gst.gst_element_seek_simple(
            pipeline, GST_FORMAT_TIME,
            (GstSeekFlags)(GST_SEEK_FLAG_FLUSH | GST_SEEK_FLAG_ACCURATE),
            pos_ns
        );
    }

    if (!ret) {
        // ★ 如果精确 seek 失败，回退到 KEY_UNIT 模式重试
        if (gst.gst_element_seek && current_playback_rate != 1.0) {
            ret = gst.gst_element_seek(
                pipeline,
                current_playback_rate,
                GST_FORMAT_TIME,
                (GstSeekFlags)(GST_SEEK_FLAG_FLUSH | GST_SEEK_FLAG_KEY_UNIT),
                GST_SEEK_TYPE_SET,
                pos_ns,
                GST_SEEK_TYPE_NONE,
                -1
            );
        } else {
            ret = gst.gst_element_seek_simple(
                pipeline, GST_FORMAT_TIME,
                (GstSeekFlags)(GST_SEEK_FLAG_FLUSH | GST_SEEK_FLAG_KEY_UNIT),
                pos_ns
            );
        }
        if (!ret) {
            fprintf(stderr, "[Video] Seek to %d ms failed\n", pos_ms);
        }
    }
}

bool VideoBridge::seekElementRate(GstElement* elem, double rate) {
    auto& gst = GstLib::get();
    if (!elem || !gst.gst_element_seek) return false;

    long long pos_ns = 0;
    if (gst.gst_element_query_position) {
        gst.gst_element_query_position(elem, GST_FORMAT_TIME, &pos_ns);
    }

    int ret = gst.gst_element_seek(
        elem,
        rate,
        GST_FORMAT_TIME,
        (GstSeekFlags)(GST_SEEK_FLAG_FLUSH | GST_SEEK_FLAG_ACCURATE),
        GST_SEEK_TYPE_SET,
        pos_ns,
        GST_SEEK_TYPE_NONE,
        -1
    );

    if (!ret) {
        ret = gst.gst_element_seek(
            elem,
            rate,
            GST_FORMAT_TIME,
            (GstSeekFlags)(GST_SEEK_FLAG_FLUSH | GST_SEEK_FLAG_KEY_UNIT),
            GST_SEEK_TYPE_SET,
            pos_ns,
            GST_SEEK_TYPE_NONE,
            -1
        );
    }

    if (ret) {
        gst.gst_element_set_state(elem, GST_STATE_PLAYING);
    }
    return ret != 0;
}

void VideoBridge::setPlaybackRate(JQUTIL_NS::JQFunctionInfo &info) {
    JSContext* ctx = info.GetContext();
    if (info.Length() < 1) return;
    if (!pipeline && audioPid_ <= 0) return;

    double rate = 1.0;
    JS_ToFloat64(ctx, &rate, info[0]);
    if (rate < 0.25) rate = 0.25;
    if (rate > 5.0) rate = 5.0;

    bool ret = false;

    // 视频倍速（GStreamer rate-seek）
    auto& gst = GstLib::get();
    if (pipeline && gst.loaded && gst.gst_element_seek && seekElementRate(pipeline, rate)) {
        current_playback_rate = rate;
        ret = true;
    }

    // 独立音频倍速（ffmpeg atempo 保调重启）
    if (audioPid_ > 0) {
        audioPlaybackRate_ = rate;
        bool wasPaused = audioPaused;
        if (restartStandaloneAudio(wasPaused)) {
            ret = true;
        }
    }

    info.GetReturnValue().Set(JS_NewBool(ctx, ret));
}

// =========================================================
//  setGeometry: 播放中移动/缩放视频（kmssink render-rectangle）
//  坐标为 CRTC 屏幕空间（当前 280x960），下一帧生效，
//  不重建管线、不重新协商，硬件 plane scaler 完成缩放。
// =========================================================
void VideoBridge::setGeometry(JQUTIL_NS::JQFunctionInfo &info) {
    JSContext* ctx = info.GetContext();

    if (info.Length() < 4) {
        JS_ThrowTypeError(ctx, "Args: x, y, w, h");
        return;
    }

    auto& gst = GstLib::get();
    if (!pipeline || !gst.loaded || !gst.gst_video_overlay_set_render_rectangle) {
        info.GetReturnValue().Set(JS_NewBool(ctx, false));
        return;
    }

    int32_t x, y, w, h;
    JS_ToInt32(ctx, &x, info[0]);
    JS_ToInt32(ctx, &y, info[1]);
    JS_ToInt32(ctx, &w, info[2]);
    JS_ToInt32(ctx, &h, info[3]);

    bool ret = false;
    // 取命名 sink（play() 里 kmssink name=vsink）
    void* sink = gst.gst_bin_get_by_name(pipeline, "vsink");
    if (sink) {
        // kmssink 实现 GstVideoOverlay；render-rectangle 属性运行时可写，
        // force-aspect-ratio=true 保持宽高比（矩形是窗口，视频内部适配）
        gst.gst_video_overlay_set_render_rectangle(sink, x, y, w, h);
        gst.gst_object_unref(sink);
        ret = true;
    }

    info.GetReturnValue().Set(JS_NewBool(ctx, ret));
}

void VideoBridge::getInfo(JQUTIL_NS::JQFunctionInfo &info) {
    JSContext* ctx = info.GetContext();
    JSValue obj = JS_NewObject(ctx);
    long long pos = 0, dur = 0;

    if (pipeline && GstLib::get().loaded) {
        auto& gst = GstLib::get();
        long long val_ns = 0;
        if (gst.gst_element_query_position(pipeline, GST_FORMAT_TIME, &val_ns))
            pos = val_ns / GST_MSECOND;
        if (gst.gst_element_query_duration(pipeline, GST_FORMAT_TIME, &val_ns)) {
            dur = val_ns / GST_MSECOND;
            last_duration_ms = dur;
        } else {
            dur = last_duration_ms;
        }
    }

    JS_SetPropertyStr(ctx, obj, "position", JS_NewInt64(ctx, pos));
    JS_SetPropertyStr(ctx, obj, "duration", JS_NewInt64(ctx, dur));
    info.GetReturnValue().Set(obj);
}

// =========================================================
//  音频播放接口 (ffmpeg 子进程 + aplay，atempo 保调变速)
// =========================================================

int64_t VideoBridge::currentStandaloneAudioPositionMs() const {
    if (audioPid_ <= 0) return 0;
    int64_t elapsed = nowMs() - audioStartMs_;
    int64_t paused = audioPauseAcc_;
    if (audioPauseAt_ > 0) paused += nowMs() - audioPauseAt_;
    int64_t posMs = audioSeekMs_ + (int64_t)((elapsed - paused) * audioPlaybackRate_);
    if (posMs < 0) posMs = 0;
    if (audioDurationMs_ > 0 && posMs > audioDurationMs_) posMs = audioDurationMs_;
    return posMs;
}

int64_t VideoBridge::probeAudioDurationMs(const std::string& path, bool allowNetwork) {
    bool isHttp = isHttpUrl(path);
    if (isHttp && !allowNetwork) return 0;
    char cmd[4096];
    const std::string escapedPath = shellSingleQuote(path);
    if (isHttp) {
        // 网络流探测限制超时时间，避免因网络问题卡死后台线程
        snprintf(cmd, sizeof(cmd),
            "timeout 6 ffprobe -v quiet -select_streams a:0 "
            "-show_entries stream=duration,format=duration "
            "-of default=noprint_wrappers=1:nokey=1 %s 2>/dev/null",
            escapedPath.c_str());
    } else {
        snprintf(cmd, sizeof(cmd),
            "ffprobe -v quiet -select_streams a:0 "
            "-show_entries stream=duration,format=duration "
            "-of default=noprint_wrappers=1:nokey=1 %s 2>/dev/null",
            escapedPath.c_str());
    }
    FILE* fp = popen(cmd, "r");
    if (!fp) return 0;
    char buf[64] = {0};
    int64_t ms = 0;
    while (fgets(buf, sizeof(buf), fp)) {
        double sec = atof(buf);
        if (sec > 0.0) {
            ms = (int64_t)(sec * 1000.0);
            break;
        }
    }
    pclose(fp);
    return ms;
}

// 读取进程组（sh/ffmpeg/aplay）累计 CPU 时间（毫秒）。
// 用于区分两种“超过时长”的情形：
//  - 系统高负载导致解码变慢：进程组仍在消耗 CPU，绝不能杀；
//  - aplay 卡死在 snd_pcm_drain：ffmpeg 已退出、进程组 CPU 长时间零增长，可兜底杀掉。
static long long readAudioProcessGroupCpuMs(pid_t pgid) {
    DIR* dir = opendir("/proc");
    if (!dir) return -1;
    long long ticks = 0;
    struct dirent* de;
    while ((de = readdir(dir)) != nullptr) {
        if (de->d_name[0] < '0' || de->d_name[0] > '9') continue;
        // d_name 最长 255 字节，需留足空间避免 -Wformat-truncation 截断
        char p[320];
        snprintf(p, sizeof(p), "/proc/%s/stat", de->d_name);
        FILE* f = fopen(p, "r");
        if (!f) continue;
        char line[1024];
        if (fgets(line, sizeof(line), f)) {
            // comm 可能包含空格/括号，跳到最后一个 ')' 之后再解析
            char* rp = strrchr(line, ')');
            if (rp) {
                // ')' 后字段：state ppid pgrp session tty_nr tpgid flags minflt cminflt majflt cmajflt utime stime
                unsigned long fld[13];
                int nf = 0;
                char* tok = strtok(rp + 2, " ");
                while (tok && nf < 13) {
                    fld[nf++] = strtoul(tok, nullptr, 10);
                    tok = strtok(nullptr, " ");
                }
                if (nf >= 13 && (long)fld[2] == (long)pgid) {
                    ticks += (long long)fld[11] + (long long)fld[12];
                }
            }
        }
        fclose(f);
    }
    closedir(dir);
    static long long clkTck = sysconf(_SC_CLK_TCK);
    if (clkTck <= 0) clkTck = 100;
    return ticks * 1000 / clkTck;
}

void VideoBridge::audioMonitorFn() {
    // 网络流（如在线音乐）在启动时通常无法立即拿到时长，这里异步探测一次并回填
    if (audioDurationMs_ <= 0 && !currentAudioPath.empty()) {
        std::string probePath = currentAudioPath;
        int64_t probed = probeAudioDurationMs(probePath, true);
        if (probed > 0 && audioPid_ > 0 && currentAudioPath == probePath && audioDurationMs_ <= 0) {
            audioDurationMs_ = probed;
            printf("[Audio] 异步探测到时长 %lldms\n", (long long)probed);
        }
    }

    long long lastGrpCpuMs = -1;
    int cpuStallTicks = 0;

    while (audioMonRunning_.load()) {
        std::this_thread::sleep_for(std::chrono::milliseconds(300));
        if (audioPid_ <= 0) { lastGrpCpuMs = -1; cpuStallTicks = 0; continue; }

        // 方式1：进程退出检测（正常结束的主判定）
        int st;
        if (waitpid(audioPid_, &st, WNOHANG) > 0) {
            printf("[Audio] pid=%d 自然结束\n", (int)audioPid_);
            audioPid_ = -1;
            audioPaused = false;
            lastGrpCpuMs = -1;
            cpuStallTicks = 0;
            continue;
        }

        // 方式2：aplay 卡死兜底（aplay 可能因 snd_pcm_drain 阻塞而不退出）。
        // 旧实现仅凭墙钟进度超过时长 +1s 就杀进程：系统高负载（如 WebSocket
        // 重连风暴抢占 CPU）时墙钟会大幅超前于实际播放进度，导致正在播放的音乐
        // 被误杀、前端播放器状态被重置。现在要求同时满足：
        //   a) 墙钟进度超过时长 + max(15s, 时长的10%)，留足负载滞后余量；
        //   b) 进程组连续 ~3s CPU 零增长，确认 ffmpeg 已退出、aplay 真卡死。
        if (audioDurationMs_ > 0 && !audioPaused) {
            long long grpCpuMs = readAudioProcessGroupCpuMs(audioPid_);
            if (lastGrpCpuMs >= 0 && grpCpuMs >= 0 && grpCpuMs - lastGrpCpuMs >= 10) {
                cpuStallTicks = 0;
            } else {
                cpuStallTicks += 1;
            }
            lastGrpCpuMs = grpCpuMs;

            int64_t elapsed = nowMs() - audioStartMs_ - audioPauseAcc_;
            if (audioPauseAt_ > 0) elapsed -= (nowMs() - audioPauseAt_);
            int64_t posMs = audioSeekMs_ + (int64_t)(elapsed * audioPlaybackRate_);
            int64_t margin = audioDurationMs_ / 10;
            if (margin < 15000) margin = 15000;
            if (posMs >= audioDurationMs_ + margin && cpuStallTicks >= 10) {
                printf("[Audio] 播放超时且进程组 CPU 停滞 pos=%lldms dur=%lldms，判定卡死结束\n",
                       (long long)posMs, (long long)audioDurationMs_);
                kill(-audioPid_, SIGKILL);
                waitpid(audioPid_, nullptr, 0);
                audioPid_ = -1;
                audioPaused = false;
                lastGrpCpuMs = -1;
                cpuStallTicks = 0;
            }
        }
    }
}

void VideoBridge::stopAudioInternal() {
    audioMonRunning_.store(false);
    if (audioMonThread_.joinable()) audioMonThread_.join();
    if (audioPid_ > 0) {
        kill(-audioPid_, SIGKILL);
        waitpid(audioPid_, nullptr, 0);
        printf("[Audio] pid=%d 已停止\n", (int)audioPid_);
        audioPid_ = -1;
    }
    audioPaused = false;
    audioSeekMs_ = 0;
    audioDurationMs_ = 0;
    audioStartMs_ = 0;
    audioPauseAcc_ = 0;
    audioPauseAt_ = 0;
    currentAudioPath.clear();
    audioOutputDevice_.clear();
}

static std::string buildAudioAtempoFilter(double rate) {
    std::string filter = "aresample=48000";
    if (rate != 1.0) {
        double r = rate;
        while (r > 2.0) { filter += ",atempo=2.0"; r /= 2.0; }
        while (r < 0.5) { filter += ",atempo=0.5"; r /= 0.5; }
        if (r != 1.0) {
            char b[32];
            snprintf(b, sizeof(b), ",atempo=%.3f", r);
            filter += b;
        }
    }
    return filter;
}

bool VideoBridge::restartStandaloneAudio(bool preservePauseState, int64_t explicitSeekMs) {
    if (audioPid_ <= 0 || currentAudioPath.empty()) return false;

    const int64_t posMs = (explicitSeekMs >= 0) ? explicitSeekMs : currentStandaloneAudioPositionMs();
    const double sec = posMs / 1000.0;
    const std::string path = currentAudioPath;
    const std::string dev = getAudioSinkDevice();
    const int64_t durationMs = audioDurationMs_;

    stopAudioInternal();

    pid_t pid = fork();
    if (pid < 0) {
        fprintf(stderr, "[Audio] restartStandaloneAudio fork: %s\n", strerror(errno));
        return false;
    }

    if (pid == 0) {
        arm_audio_child_parent_death_sig();
        setsid();
        close(STDIN_FILENO);
        close(STDOUT_FILENO);

        char ssArg[32] = {0};
        if (sec > 0.0) snprintf(ssArg, sizeof(ssArg), "%.3f", sec);

        std::string filter = buildAudioAtempoFilter(audioPlaybackRate_);
        std::string cmd = "ffmpeg -nostdin -hide_banner -loglevel error ";
        if (ssArg[0]) { cmd += "-ss "; cmd += ssArg; cmd += " "; }
        cmd += "-i '" + path + "' -vn -af " + filter +
               " -c:a pcm_s16le -f s16le -ar 48000 -ac 2 - 2>/dev/null"
               " | aplay -q -f S16_LE -r 48000 -c 2 -D '" + dev + "' -";
        execlp("sh", "sh", "-c", cmd.c_str(), (char*)nullptr);
        _exit(1);
    }

    currentAudioPath = path;
    audioPid_ = pid;
    audioPaused = false;
    audioSeekMs_ = posMs;
    audioStartMs_ = nowMs();
    audioPauseAcc_ = 0;
    audioPauseAt_ = 0;
    audioOutputDevice_ = dev;
    audioDurationMs_ = durationMs;
    audioMonRunning_.store(true);
    audioMonThread_ = std::thread(&VideoBridge::audioMonitorFn, this);

    if (preservePauseState) {
        kill(-audioPid_, SIGSTOP);
        audioPaused = true;
        audioPauseAt_ = nowMs();
    }

    printf("[Audio] 已按位置重启 pos=%lldms dev=%s paused=%d\n",
           (long long)posMs, dev.c_str(), preservePauseState ? 1 : 0);
    return true;
}

void VideoBridge::playAudio(JQUTIL_NS::JQFunctionInfo &info) {
    JSContext* ctx = info.GetContext();

    if (info.Length() < 1) {
        JS_ThrowTypeError(ctx, "Args: audioPath, [durationMs]");
        return;
    }

    const char* path_cstr = JS_ToCString(ctx, info[0]);
    if (!path_cstr) return;
    std::string path = path_cstr;
    JS_FreeCString(ctx, path_cstr);

    stopAudioInternal();

    std::string dev = getAudioSinkDevice();

    int64_t durationMs = 0;
    if (info.Length() >= 2) {
        int64_t d = 0;
        JS_ToInt64(ctx, &d, info[1]);
        if (d > 0) durationMs = d;
    }
    // 未知时长不在 JS 线程同步 ffprobe（会阻塞 UI 数百 ms），
    // 交给 audioMonitorFn 在后台线程异步探测并回填 audioDurationMs_。

    pid_t pid = fork();
    if (pid < 0) {
        fprintf(stderr, "[Audio] playAudio fork: %s\n", strerror(errno));
        info.GetReturnValue().Set(JS_NewBool(ctx, false));
        return;
    }

    if (pid == 0) {
        arm_audio_child_parent_death_sig();
        setsid();
        close(STDIN_FILENO);
        close(STDOUT_FILENO);

        std::string filter = buildAudioAtempoFilter(audioPlaybackRate_);
        std::string cmd = "ffmpeg -nostdin -hide_banner -loglevel error -i '" + path +
            "' -vn -af " + filter + " -c:a pcm_s16le -f s16le -ar 48000 -ac 2 - 2>/dev/null"
            " | aplay -q -f S16_LE -r 48000 -c 2 -D '" + dev + "' -";
        execlp("sh", "sh", "-c", cmd.c_str(), (char*)nullptr);
        _exit(1);
    }

    currentAudioPath = path;
    audioPid_ = pid;
    audioPaused = false;
    audioSeekMs_ = 0;
    audioDurationMs_ = durationMs;
    audioStartMs_ = nowMs();
    audioPauseAcc_ = 0;
    audioPauseAt_ = 0;
    audioOutputDevice_ = dev;
    audioMonRunning_.store(true);
    audioMonThread_ = std::thread(&VideoBridge::audioMonitorFn, this);

    printf("[Audio] playAudio 启动 pid=%d durationMs=%lld dev=%s\n",
           (int)pid, (long long)durationMs, dev.c_str());
    info.GetReturnValue().Set(JS_NewBool(ctx, true));
}

void VideoBridge::pauseAudio(JQUTIL_NS::JQFunctionInfo &info) {
    if (audioPid_ > 0 && !audioPaused) {
        kill(-audioPid_, SIGSTOP);
        audioPaused = true;
        audioPauseAt_ = nowMs();
        printf("[Audio] Paused\n");
    }
}

void VideoBridge::resumeAudio(JQUTIL_NS::JQFunctionInfo &info) {
    if (audioPid_ > 0 && audioPaused) {
        std::string nextDev = getAudioSinkDevice();
        if (!audioOutputDevice_.empty() && nextDev != audioOutputDevice_) {
            printf("[Audio] resumeAudio: 输出设备变化 %s -> %s，重启音频\n",
                   audioOutputDevice_.c_str(), nextDev.c_str());
            restartStandaloneAudio(false);
            return;
        }
        if (audioPauseAt_ > 0) { audioPauseAcc_ += nowMs() - audioPauseAt_; audioPauseAt_ = 0; }
        kill(-audioPid_, SIGCONT);
        audioPaused = false;
        printf("[Audio] Resumed\n");
    }
}

void VideoBridge::stopAudio(JQUTIL_NS::JQFunctionInfo &info) {
    printf("[Audio] Stopped\n");
    stopAudioInternal();
}

void VideoBridge::seekAudio(JQUTIL_NS::JQFunctionInfo &info) {
    if (audioPid_ <= 0) return;
    if (info.Length() < 1) return;

    int32_t pos_ms = 0;
    JS_ToInt32(info.GetContext(), &pos_ms, info[0]);
    if (pos_ms < 0) pos_ms = 0;

    bool ok = restartStandaloneAudio(audioPaused, (int64_t)pos_ms);
    printf("[Audio] Seek to %d ms -> %s\n", pos_ms, ok ? "ok" : "failed");
}

void VideoBridge::getAudioInfo(JQUTIL_NS::JQFunctionInfo &info) {
    JSContext* ctx = info.GetContext();
    JSValue obj = JS_NewObject(ctx);

    bool playing = (audioPid_ > 0 && !audioPaused);
    bool paused  = (audioPid_ > 0 && audioPaused);
    int64_t pos  = currentStandaloneAudioPositionMs();

    JS_SetPropertyStr(ctx, obj, "position", JS_NewInt64(ctx, pos));
    JS_SetPropertyStr(ctx, obj, "duration", JS_NewInt64(ctx, audioDurationMs_));
    JS_SetPropertyStr(ctx, obj, "playing",  JS_NewBool(ctx, playing));
    JS_SetPropertyStr(ctx, obj, "paused",   JS_NewBool(ctx, paused));

    info.GetReturnValue().Set(obj);
}

void VideoBridge::isAudioPlaying(JQUTIL_NS::JQFunctionInfo &info) {
    bool playing = (audioPid_ > 0 && !audioPaused);
    info.GetReturnValue().Set(JS_NewBool(info.GetContext(), playing));
}

void VideoBridge::setAudioVolume(JQUTIL_NS::JQFunctionInfo &info) {
    JSContext* ctx = info.GetContext();
    if (info.Length() < 1) return;

    double vol = 1.0;
    JS_ToFloat64(ctx, &vol, info[0]);
    if (vol < 0.0) vol = 0.0;
    if (vol > 2.0) vol = 2.0;

    int pct = (int)(vol * 100.0);
    char cmd[128];
    snprintf(cmd, sizeof(cmd), "amixer -c 0 -q sset Master %d%% 2>/dev/null", pct);
    if (system(cmd) != 0) {
        fprintf(stderr, "[Audio] amixer failed, volume may not apply\n");
    } else {
        printf("[Audio] Volume set to %.2f (%d%%)\n", vol, pct);
    }
}

// ---------------------------------------------------------
// ALSA 录音（dlopen libasound，零外部依赖）
// ---------------------------------------------------------

// 最小化 ALSA ABI，只声明录音所需接口
typedef struct _snd_pcm snd_pcm_t;
typedef struct _snd_pcm_hw_params snd_pcm_hw_params_t;
typedef unsigned int snd_pcm_format_t;
typedef unsigned long snd_pcm_uframes_t;
typedef long snd_pcm_sframes_t;

enum {
    SND_PCM_STREAM_CAPTURE  = 1,
    SND_PCM_ACCESS_RW_INTERLEAVED = 3,
    SND_PCM_FORMAT_S16_LE   = 2,
    SND_PCM_FORMAT_S24_LE   = 6,
    SND_PCM_FORMAT_S32_LE   = 10,
};

struct AlsaLib {
    void* handle = nullptr;
    bool  loaded = false;

    int   (*snd_pcm_open)(snd_pcm_t**, const char*, int stream, int mode) = nullptr;
    int   (*snd_pcm_close)(snd_pcm_t*) = nullptr;
    int   (*snd_pcm_hw_params_malloc)(snd_pcm_hw_params_t**) = nullptr;
    void  (*snd_pcm_hw_params_free)(snd_pcm_hw_params_t*) = nullptr;
    int   (*snd_pcm_hw_params_any)(snd_pcm_t*, snd_pcm_hw_params_t*) = nullptr;
    int   (*snd_pcm_hw_params_set_access)(snd_pcm_t*, snd_pcm_hw_params_t*, int) = nullptr;
    int   (*snd_pcm_hw_params_set_format)(snd_pcm_t*, snd_pcm_hw_params_t*, snd_pcm_format_t) = nullptr;
    int   (*snd_pcm_hw_params_set_channels)(snd_pcm_t*, snd_pcm_hw_params_t*, unsigned int) = nullptr;
    int   (*snd_pcm_hw_params_set_rate_near)(snd_pcm_t*, snd_pcm_hw_params_t*, unsigned int*, int*) = nullptr;
    int   (*snd_pcm_hw_params)(snd_pcm_t*, snd_pcm_hw_params_t*) = nullptr;
    int   (*snd_pcm_prepare)(snd_pcm_t*) = nullptr;
    snd_pcm_sframes_t (*snd_pcm_readi)(snd_pcm_t*, void*, snd_pcm_uframes_t) = nullptr;
    int   (*snd_pcm_recover)(snd_pcm_t*, int, int) = nullptr;
    int   (*snd_pcm_drop)(snd_pcm_t*) = nullptr;
    const char* (*snd_strerror)(int) = nullptr;
    int   (*snd_pcm_hw_params_get_period_size)(const snd_pcm_hw_params_t*, snd_pcm_uframes_t*, int*) = nullptr;
    int   (*snd_pcm_hw_params_set_period_size_near)(snd_pcm_t*, snd_pcm_hw_params_t*, snd_pcm_uframes_t*, int*) = nullptr;
    int   (*snd_pcm_hw_params_set_buffer_size_near)(snd_pcm_t*, snd_pcm_hw_params_t*, snd_pcm_uframes_t*) = nullptr;

    static AlsaLib& get() {
        static AlsaLib inst;
        return inst;
    }

private:
    AlsaLib() {
        const char* paths[] = {
            "/usr/lib/libasound.so.2", "/usr/lib/libasound.so",
            "libasound.so.2", "libasound.so", nullptr
        };
        for (int i = 0; paths[i]; ++i) {
            handle = dlopen(paths[i], RTLD_LAZY | RTLD_GLOBAL);
            if (handle) break;
        }
        if (!handle) { fprintf(stderr, "[Record] libasound not found\n"); return; }

#define ALSALOAD(x) x = (decltype(x))dlsym(handle, #x)
        ALSALOAD(snd_pcm_open);
        ALSALOAD(snd_pcm_close);
        ALSALOAD(snd_pcm_hw_params_malloc);
        ALSALOAD(snd_pcm_hw_params_free);
        ALSALOAD(snd_pcm_hw_params_any);
        ALSALOAD(snd_pcm_hw_params_set_access);
        ALSALOAD(snd_pcm_hw_params_set_format);
        ALSALOAD(snd_pcm_hw_params_set_channels);
        ALSALOAD(snd_pcm_hw_params_set_rate_near);
        ALSALOAD(snd_pcm_hw_params);
        ALSALOAD(snd_pcm_prepare);
        ALSALOAD(snd_pcm_readi);
        ALSALOAD(snd_pcm_recover);
        ALSALOAD(snd_pcm_drop);
        ALSALOAD(snd_strerror);
        ALSALOAD(snd_pcm_hw_params_get_period_size);
        ALSALOAD(snd_pcm_hw_params_set_period_size_near);
        ALSALOAD(snd_pcm_hw_params_set_buffer_size_near);
#undef ALSALOAD

        if (snd_pcm_open) {
            loaded = true;
            printf("[Record] libasound loaded\n");
        }
    }
};

// WAV 文件头写入辅助
static void writeWavHeader(FILE* f, int rate, int channels, int bitsPerSample, uint32_t dataBytes) {
    uint32_t byteRate    = static_cast<uint32_t>(rate * channels * bitsPerSample / 8);
    uint16_t blockAlign  = static_cast<uint16_t>(channels * bitsPerSample / 8);
    uint32_t chunkSize   = 36 + dataBytes;

    fseek(f, 0, SEEK_SET);
    fwrite("RIFF",      1, 4, f);
    fwrite(&chunkSize,  4, 1, f);
    fwrite("WAVEfmt ", 1, 8, f);
    uint32_t subChunk1Size = 16;
    fwrite(&subChunk1Size, 4, 1, f);
    uint16_t audioFormat = 1;                     // PCM
    fwrite(&audioFormat, 2, 1, f);
    uint16_t ch = static_cast<uint16_t>(channels);
    fwrite(&ch, 2, 1, f);
    uint32_t r = static_cast<uint32_t>(rate);
    fwrite(&r, 4, 1, f);
    fwrite(&byteRate, 4, 1, f);
    fwrite(&blockAlign, 2, 1, f);
    uint16_t bps = static_cast<uint16_t>(bitsPerSample);
    fwrite(&bps, 2, 1, f);
    fwrite("data", 1, 4, f);
    fwrite(&dataBytes, 4, 1, f);
}

static long long nowMs() {
    struct timespec ts;
    clock_gettime(CLOCK_MONOTONIC, &ts);
    return (long long)ts.tv_sec * 1000 + ts.tv_nsec / 1000000;
}

// 录音线程主体
void VideoBridge::runRecordThread(RecordParams params) {
    auto& alsa = AlsaLib::get();
    if (!alsa.loaded) {
        std::lock_guard<std::mutex> lk(recordMutex);
        recordError = "libasound not loaded";
        recordState = RecordState::Idle;
        recordCv.notify_all();
        return;
    }

    // 开启麦克风路由（忽略失败，设备可能已配置好）
    system("amixer -c 1 sset 'Capture MIC Path' 'Main Mic' >/dev/null 2>&1");

    snd_pcm_t* pcm = nullptr;
    int err = alsa.snd_pcm_open(&pcm, params.device.c_str(), SND_PCM_STREAM_CAPTURE, 0);
    if (err < 0) {
        std::lock_guard<std::mutex> lk(recordMutex);
        recordError = std::string("snd_pcm_open: ") + alsa.snd_strerror(err);
        recordState = RecordState::Idle;
        recordCv.notify_all();
        return;
    }

    snd_pcm_hw_params_t* hw = nullptr;
    alsa.snd_pcm_hw_params_malloc(&hw);
    alsa.snd_pcm_hw_params_any(pcm, hw);
    alsa.snd_pcm_hw_params_set_access(pcm, hw, SND_PCM_ACCESS_RW_INTERLEAVED);
    alsa.snd_pcm_hw_params_set_format(pcm, hw, (snd_pcm_format_t)params.format);

    unsigned int rate = static_cast<unsigned int>(params.rate);
    int dir = 0;
    alsa.snd_pcm_hw_params_set_rate_near(pcm, hw, &rate, &dir);
    alsa.snd_pcm_hw_params_set_channels(pcm, hw, static_cast<unsigned int>(params.channels));

    // period / buffer 设置：period=1024帧，buffer=8×period
    snd_pcm_uframes_t periodSize = 1024;
    snd_pcm_uframes_t bufferSize = periodSize * 8;
    alsa.snd_pcm_hw_params_set_period_size_near(pcm, hw, &periodSize, &dir);
    alsa.snd_pcm_hw_params_set_buffer_size_near(pcm, hw, &bufferSize);

    err = alsa.snd_pcm_hw_params(pcm, hw);
    if (err < 0) {
        std::string msg = std::string("snd_pcm_hw_params: ") + alsa.snd_strerror(err);
        alsa.snd_pcm_hw_params_free(hw);
        alsa.snd_pcm_close(pcm);
        std::lock_guard<std::mutex> lk(recordMutex);
        recordError = msg;
        recordState = RecordState::Idle;
        recordCv.notify_all();
        return;
    }

    // 读取实际 period size（hw_params 可能被驱动调整过）
    alsa.snd_pcm_hw_params_get_period_size(hw, &periodSize, &dir);
    alsa.snd_pcm_hw_params_free(hw);
    alsa.snd_pcm_prepare(pcm);

    int bitsPerSample = (params.format == SND_PCM_FORMAT_S16_LE) ? 16
                      : (params.format == SND_PCM_FORMAT_S32_LE) ? 32 : 24;
    int bytesPerFrame = params.channels * bitsPerSample / 8;
    std::vector<char> buf(periodSize * bytesPerFrame);

    if (!ensure_parent_directory(params.filePath)) {
        alsa.snd_pcm_close(pcm);
        std::lock_guard<std::mutex> lk(recordMutex);
        recordError = std::string("cannot create dir for file: ") + params.filePath;
        recordState = RecordState::Idle;
        recordCv.notify_all();
        return;
    }

    FILE* f = fopen(params.filePath.c_str(), "wb");
    if (!f) {
        alsa.snd_pcm_close(pcm);
        std::lock_guard<std::mutex> lk(recordMutex);
        recordError = std::string("cannot open file: ") + params.filePath;
        recordState = RecordState::Idle;
        recordCv.notify_all();
        return;
    }

    // 占位 WAV 头，稍后回写
    writeWavHeader(f, (int)rate, params.channels, bitsPerSample, 0);

    {
        std::lock_guard<std::mutex> lk(recordMutex);
        recordStartTimeMs = nowMs();
        recordStopTimeMs  = 0;
        recordError.clear();
    }
    recordCv.notify_all();

    uint32_t dataBytes = 0;
    long long maxMs = (params.maxSeconds > 0) ? (long long)params.maxSeconds * 1000 : -1;

    printf("[Record] started: %s  rate=%u  ch=%d  bits=%d  period=%lu\n",
           params.filePath.c_str(), rate, params.channels, bitsPerSample, (unsigned long)periodSize);

    while (recordState.load() == RecordState::Recording) {
        if (maxMs > 0 && (nowMs() - recordStartTimeMs) >= maxMs) break;

        snd_pcm_sframes_t n = alsa.snd_pcm_readi(pcm, buf.data(), periodSize);
        if (n == -EPIPE || n == -ESTRPIPE) {
            alsa.snd_pcm_recover(pcm, (int)n, 0);
            continue;
        }
        if (n < 0) {
            fprintf(stderr, "[Record] read error: %s\n", alsa.snd_strerror((int)n));
            break;
        }
        size_t written = fwrite(buf.data(), 1, (size_t)n * bytesPerFrame, f);
        dataBytes += static_cast<uint32_t>(written);
    }

    alsa.snd_pcm_drop(pcm);
    alsa.snd_pcm_close(pcm);

    // 回写正确的 WAV 头
    writeWavHeader(f, (int)rate, params.channels, bitsPerSample, dataBytes);
    fclose(f);

    printf("[Record] done: %u bytes written\n", dataBytes);

    system("amixer -c 1 sset 'Capture MIC Path' 'MIC OFF' >/dev/null 2>&1");

    std::lock_guard<std::mutex> lk(recordMutex);
    recordStopTimeMs = nowMs();
    recordState = RecordState::Idle;
    recordCv.notify_all();
}

// JS: startRecord({ device, file, rate, channels, format, maxSeconds })
void VideoBridge::startRecord(JQUTIL_NS::JQFunctionInfo &info) {
    JSContext* ctx = info.GetContext();

    if (recordState.load() != RecordState::Idle) {
        JS_ThrowInternalError(ctx, "already recording");
        return;
    }

    if (info.Length() < 1 || !JS_IsObject(info[0])) {
        JS_ThrowTypeError(ctx, "Args: { file, [device], [rate], [channels], [format], [maxSeconds] }");
        return;
    }

    JSValue opts = info[0];
    RecordParams p;

    // file（必填）
    JSValue jFile = JS_GetPropertyStr(ctx, opts, "file");
    if (!JS_IsString(jFile)) {
        JS_FreeValue(ctx, jFile);
        JS_ThrowTypeError(ctx, "opts.file is required");
        return;
    }
    const char* fileCstr = JS_ToCString(ctx, jFile);
    p.filePath = fileCstr ? fileCstr : "";
    JS_FreeCString(ctx, fileCstr);
    JS_FreeValue(ctx, jFile);

    // device（默认 hw:1,0，即 PDM 麦克风）
    JSValue jDev = JS_GetPropertyStr(ctx, opts, "device");
    if (JS_IsString(jDev)) {
        const char* s = JS_ToCString(ctx, jDev);
        if (s) { p.device = s; JS_FreeCString(ctx, s); }
    }
    JS_FreeValue(ctx, jDev);
    if (p.device.empty()) p.device = "hw:1,0";

    // rate（默认 16000）
    JSValue jRate = JS_GetPropertyStr(ctx, opts, "rate");
    p.rate = 16000;
    if (JS_IsNumber(jRate)) { int32_t v = 0; JS_ToInt32(ctx, &v, jRate); if (v > 0) p.rate = v; }
    JS_FreeValue(ctx, jRate);

    // channels（默认 2，硬件要求）
    JSValue jCh = JS_GetPropertyStr(ctx, opts, "channels");
    p.channels = 2;
    if (JS_IsNumber(jCh)) { int32_t v = 0; JS_ToInt32(ctx, &v, jCh); if (v > 0) p.channels = v; }
    JS_FreeValue(ctx, jCh);

    // format: "s16"/"s24"/"s32"（默认 s16）
    JSValue jFmt = JS_GetPropertyStr(ctx, opts, "format");
    p.format = SND_PCM_FORMAT_S16_LE;
    if (JS_IsString(jFmt)) {
        const char* fs = JS_ToCString(ctx, jFmt);
        if (fs) {
            std::string fstr = fs;
            JS_FreeCString(ctx, fs);
            if (fstr == "s32" || fstr == "S32") p.format = SND_PCM_FORMAT_S32_LE;
            else if (fstr == "s24" || fstr == "S24") p.format = SND_PCM_FORMAT_S24_LE;
        }
    }
    JS_FreeValue(ctx, jFmt);

    // maxSeconds（默认 0=不限制）
    JSValue jMax = JS_GetPropertyStr(ctx, opts, "maxSeconds");
    p.maxSeconds = 0;
    if (JS_IsNumber(jMax)) { int32_t v = 0; JS_ToInt32(ctx, &v, jMax); if (v > 0) p.maxSeconds = v; }
    JS_FreeValue(ctx, jMax);

    {
        std::lock_guard<std::mutex> lk(recordMutex);
        recordFilePath  = p.filePath;
        recordError.clear();
        recordStartTimeMs = 0;
        recordStopTimeMs  = 0;
    }

    recordState = RecordState::Recording;
    if (recordThread.joinable()) recordThread.join();
    recordThread = std::thread(&VideoBridge::runRecordThread, this, p);

    info.GetReturnValue().Set(JS_NewBool(ctx, true));
}

// JS: stopRecord() — 发送停止信号，等待线程结束
void VideoBridge::stopRecord(JQUTIL_NS::JQFunctionInfo &info) {
    if (recordState.load() == RecordState::Recording) {
        recordState = RecordState::Stopping;
        if (recordThread.joinable()) recordThread.join();
    }
}

// JS: getRecordInfo() → { recording, file, elapsedMs, error }
void VideoBridge::getRecordInfo(JQUTIL_NS::JQFunctionInfo &info) {
    JSContext* ctx = info.GetContext();
    JSValue obj = JS_NewObject(ctx);

    std::lock_guard<std::mutex> lk(recordMutex);
    bool rec = (recordState.load() == RecordState::Recording);
    long long elapsed = 0;
    if (recordStartTimeMs > 0)
        elapsed = (recordStopTimeMs > 0 ? recordStopTimeMs : nowMs()) - recordStartTimeMs;

    JS_SetPropertyStr(ctx, obj, "recording",  JS_NewBool(ctx, rec));
    JS_SetPropertyStr(ctx, obj, "file",       JS_NewString(ctx, recordFilePath.c_str()));
    JS_SetPropertyStr(ctx, obj, "elapsedMs",  JS_NewInt64(ctx, elapsed));
    JS_SetPropertyStr(ctx, obj, "error",      JS_NewString(ctx, recordError.c_str()));

    info.GetReturnValue().Set(obj);
}

// ---------------------------------------------------------
// 媒体按键监听（蓝牙 AVRCP / 有线线控）
// ---------------------------------------------------------

void VideoBridge::startMediaKeyMonitor() {
    if (mediaKeyRunning_.load()) return;

    DIR* dir = opendir("/dev/input");
    if (!dir) {
        fprintf(stderr, "[Video-MediaKey] 无法打开 /dev/input\n");
        return;
    }

    std::string foundPath;
    struct dirent* entry;
    while ((entry = readdir(dir)) != nullptr) {
        const char* name = entry->d_name;
        if (strncmp(name, "event", 5) != 0) continue;
        std::string path = std::string("/dev/input/") + name;

        int fd = open(path.c_str(), O_RDONLY | O_NONBLOCK);
        if (fd < 0) continue;

        unsigned long keyBits[KEY_CNT / (sizeof(unsigned long) * 8) + 1];
        memset(keyBits, 0, sizeof(keyBits));
        if (ioctl(fd, EVIOCGBIT(EV_KEY, sizeof(keyBits)), keyBits) < 0) {
            close(fd);
            continue;
        }

        bool hasPlayPause = (keyBits[KEY_PLAYPAUSE / (sizeof(unsigned long) * 8)]
                             & (1UL << (KEY_PLAYPAUSE % (sizeof(unsigned long) * 8)))) != 0;
        bool hasNextSong  = (keyBits[KEY_NEXTSONG / (sizeof(unsigned long) * 8)]
                             & (1UL << (KEY_NEXTSONG % (sizeof(unsigned long) * 8)))) != 0;

        if (hasPlayPause || hasNextSong) {
            foundPath = path;
            // 保持非阻塞，使用 poll/select 监听
            mediaKeyFd_ = fd;
            break;
        }
        close(fd);
    }
    closedir(dir);

    if (mediaKeyFd_ < 0) {
        fprintf(stderr, "[Video-MediaKey] 未找到支持媒体按键的 input 设备\n");
        return;
    }

    if (pipe(mediaKeyWakeupFd_) < 0) {
        fprintf(stderr, "[Video-MediaKey] 创建唤醒 pipe 失败\n");
        close(mediaKeyFd_);
        mediaKeyFd_ = -1;
        return;
    }

    mediaKeyRunning_.store(true);
    mediaKeyThread_ = std::thread(&VideoBridge::mediaKeyMonitorFn, this);
    fprintf(stderr, "[Video-MediaKey] 启动监控 %s\n", foundPath.c_str());
}

void VideoBridge::stopMediaKeyMonitor() {
    if (!mediaKeyRunning_.load()) return;
    mediaKeyRunning_.store(false);
    
    if (mediaKeyWakeupFd_[1] >= 0) {
        write(mediaKeyWakeupFd_[1], "q", 1);
    }

    if (mediaKeyThread_.joinable()) {
        mediaKeyThread_.join();
    }
    
    if (mediaKeyFd_ >= 0) {
        close(mediaKeyFd_);
        mediaKeyFd_ = -1;
    }
    if (mediaKeyWakeupFd_[0] >= 0) {
        close(mediaKeyWakeupFd_[0]);
        mediaKeyWakeupFd_[0] = -1;
    }
    if (mediaKeyWakeupFd_[1] >= 0) {
        close(mediaKeyWakeupFd_[1]);
        mediaKeyWakeupFd_[1] = -1;
    }
    fprintf(stderr, "[Video-MediaKey] 已停止监控\n");
}

void VideoBridge::mediaKeyMonitorFn() {
    fprintf(stderr, "[Video-MediaKey] 监控线程启动 fd=%d\n", mediaKeyFd_);
    struct input_event ev;
    while (mediaKeyRunning_.load()) {
        int fd = mediaKeyFd_;
        if (fd < 0) break;

        struct pollfd pfd[2];
        pfd[0].fd = fd;
        pfd[0].events = POLLIN;
        pfd[1].fd = mediaKeyWakeupFd_[0];
        pfd[1].events = POLLIN;

        int ret = poll(pfd, 2, -1); // infinite timeout
        if (ret < 0) {
            if (errno == EINTR) continue;
            break;
        }
        
        if (pfd[1].revents & POLLIN) {
            // 被唤醒退出
            break;
        }

        if (!(pfd[0].revents & POLLIN)) {
            continue;
        }

        ssize_t n = read(fd, &ev, sizeof(ev));
        if (n < 0) {
            if (errno == EINTR || errno == EAGAIN || errno == EWOULDBLOCK) continue;
            break;
        }
        if (n != sizeof(ev)) continue;

        if (ev.type != EV_KEY || ev.value != 1) continue;

        MediaKeyEvent mkev;
        bool valid = false;
        switch (ev.code) {
            case KEY_PLAYPAUSE:
            case KEY_PLAY:
            case KEY_PAUSE:
                mkev.action = "toggle"; valid = true; break;
            case KEY_NEXTSONG:
                mkev.action = "next"; valid = true; break;
            case KEY_PREVIOUSSONG:
                mkev.action = "prev"; valid = true; break;
            default: break;
        }
        if (!valid) continue;

        fprintf(stderr, "[Video-MediaKey] 按键: %s\n", mkev.action.c_str());
        {
            std::lock_guard<std::mutex> lk(mediaKeyMutex_);
            if (mediaKeyQueue_.size() < 32) {
                mediaKeyQueue_.push(mkev);
            }
        }
    }
    fprintf(stderr, "[Video-MediaKey] 监控线程退出\n");
}

void VideoBridge::pollMediaKeys(JQUTIL_NS::JQFunctionInfo& info) {
    JSContext* ctx = info.GetContext();
    JSValue arr = JS_NewArray(ctx);
    int idx = 0;

    std::lock_guard<std::mutex> lk(mediaKeyMutex_);
    while (!mediaKeyQueue_.empty()) {
        const auto& ev = mediaKeyQueue_.front();
        JSValue obj = JS_NewObject(ctx);
        JS_SetPropertyStr(ctx, obj, "action", JS_NewString(ctx, ev.action.c_str()));
        JS_DefinePropertyValueUint32(ctx, arr, (uint32_t)idx++, obj, JS_PROP_C_W_E);
        mediaKeyQueue_.pop();
    }
    info.GetReturnValue().Set(arr);
}

// =========================================================
//  触控监听：evdev 直读多点触控（MT 协议 B）
//  框架 UI 只给单指事件；这里并行开只读 fd 观察同一设备，
//  不 EVIOCGRAB，UI 收事件完全不受影响。
//  坐标归一化到 0..10000，JS 端按屏幕分辨率换算。
// =========================================================

#ifndef ABS_MT_SLOT
#define ABS_MT_SLOT         0x2f    /* 47 */
#endif
#ifndef ABS_MT_POSITION_X
#define ABS_MT_POSITION_X   0x35    /* 53 */
#endif
#ifndef ABS_MT_POSITION_Y
#define ABS_MT_POSITION_Y   0x36    /* 54 */
#endif
#ifndef ABS_MT_TRACKING_ID
#define ABS_MT_TRACKING_ID  0x39    /* 57 */
#endif
#ifndef SYN_MT_REPORT
#define SYN_MT_REPORT       2
#endif

namespace {
    // 有 ABS_MT_POSITION_X/Y 能力的设备即视为多点触控屏
    bool isTouchInputDevice(int fd) {
        unsigned long absBits[ABS_CNT / (sizeof(unsigned long) * 8) + 1];
        memset(absBits, 0, sizeof(absBits));
        if (ioctl(fd, EVIOCGBIT(EV_ABS, sizeof(absBits)), absBits) < 0) return false;
        auto has = [&](int code) {
            return (absBits[code / (sizeof(unsigned long) * 8)] &
                    (1UL << (code % (sizeof(unsigned long) * 8)))) != 0;
        };
        return has(ABS_MT_POSITION_X) && has(ABS_MT_POSITION_Y);
    }
}

void VideoBridge::startTouchMonitorInternal() {
    if (touchRunning_.load()) return;

    DIR* dir = opendir("/dev/input");
    if (!dir) return;

    std::string foundPath;
    struct dirent* entry;
    while ((entry = readdir(dir)) != nullptr) {
        if (strncmp(entry->d_name, "event", 5) != 0) continue;
        std::string path = std::string("/dev/input/") + entry->d_name;
        int fd = open(path.c_str(), O_RDONLY | O_NONBLOCK);
        if (fd < 0) continue;
        if (isTouchInputDevice(fd)) {
            foundPath = path;
            touchFd_ = fd;
            break;
        }
        close(fd);
    }
    closedir(dir);

    if (touchFd_ < 0) {
        fprintf(stderr, "[Video-Touch] 未找到多点触控 input 设备\n");
        return;
    }

    // 读坐标范围用于归一化
    struct input_absinfo ai;
    if (ioctl(touchFd_, EVIOCGABS(ABS_MT_POSITION_X), &ai) == 0) {
        touchXMin_ = ai.minimum; touchXMax_ = ai.maximum;
    }
    if (ioctl(touchFd_, EVIOCGABS(ABS_MT_POSITION_Y), &ai) == 0) {
        touchYMin_ = ai.minimum; touchYMax_ = ai.maximum;
    }

    if (pipe(touchWakeupFd_) < 0) {
        fprintf(stderr, "[Video-Touch] 创建唤醒 pipe 失败\n");
        close(touchFd_);
        touchFd_ = -1;
        return;
    }

    touchRunning_.store(true);
    touchThread_ = std::thread(&VideoBridge::touchMonitorFn, this);
    fprintf(stderr, "[Video-Touch] 启动监控 %s (x:%d-%d y:%d-%d)\n",
            foundPath.c_str(), touchXMin_, touchXMax_, touchYMin_, touchYMax_);
}

void VideoBridge::stopTouchMonitorInternal() {
    if (!touchRunning_.load()) return;
    touchRunning_.store(false);

    if (touchWakeupFd_[1] >= 0) write(touchWakeupFd_[1], "q", 1);

    if (touchThread_.joinable()) touchThread_.join();

    if (touchFd_ >= 0) { close(touchFd_); touchFd_ = -1; }
    if (touchWakeupFd_[0] >= 0) { close(touchWakeupFd_[0]); touchWakeupFd_[0] = -1; }
    if (touchWakeupFd_[1] >= 0) { close(touchWakeupFd_[1]); touchWakeupFd_[1] = -1; }

    std::lock_guard<std::mutex> lk(touchMutex_);
    std::queue<TouchEvent>().swap(touchQueue_);
    fprintf(stderr, "[Video-Touch] 已停止监控\n");
}

void VideoBridge::touchMonitorFn() {
    fprintf(stderr, "[Video-Touch] 监控线程启动 fd=%d\n", touchFd_);

    static const int kMaxSlots = 10;
    struct SlotState {
        int trackingId = -1;   // -1 = 空闲（手指已抬起）
        int x = 0, y = 0;
        bool changed = false;
        bool wasDown = false;
        bool everDownSent = false;  // 收到过按下，才允许发对应抬起（过滤初始空 slot）
    } slots[kMaxSlots];

    int curSlot = 0;

    struct input_event ev;
    while (touchRunning_.load()) {
        int fd = touchFd_;
        if (fd < 0) break;

        struct pollfd pfd[2];
        pfd[0].fd = fd;
        pfd[0].events = POLLIN;
        pfd[1].fd = touchWakeupFd_[0];
        pfd[1].events = POLLIN;

        int ret = poll(pfd, 2, -1);
        if (ret < 0) {
            if (errno == EINTR) continue;
            break;
        }
        if (pfd[1].revents & POLLIN) break;   // 退出唤醒
        if (!(pfd[0].revents & POLLIN)) continue;

        ssize_t n = read(fd, &ev, sizeof(ev));
        if (n < 0) {
            if (errno == EINTR || errno == EAGAIN || errno == EWOULDBLOCK) continue;
            break;
        }
        if (n != sizeof(ev)) continue;

        if (ev.type == EV_ABS) {
            if (ev.code == ABS_MT_SLOT) {
                if (ev.value >= 0 && ev.value < kMaxSlots) curSlot = ev.value;
            } else if (ev.code == ABS_MT_TRACKING_ID) {
                if (curSlot < kMaxSlots) {
                    slots[curSlot].trackingId = (int)ev.value;
                    slots[curSlot].changed = true;
                }
            } else if (ev.code == ABS_MT_POSITION_X) {
                if (curSlot < kMaxSlots) { slots[curSlot].x = (int)ev.value; slots[curSlot].changed = true; }
            } else if (ev.code == ABS_MT_POSITION_Y) {
                if (curSlot < kMaxSlots) { slots[curSlot].y = (int)ev.value; slots[curSlot].changed = true; }
            }
        } else if (ev.type == EV_SYN && ev.code == SYN_REPORT) {
            // 一组事件结束：把本帧有变化的 slot 转成 TouchEvent 入队
            std::lock_guard<std::mutex> lk(touchMutex_);
            for (int i = 0; i < kMaxSlots; i++) {
                if (!slots[i].changed) continue;
                slots[i].changed = false;

                bool down = slots[i].trackingId >= 0;
                int phase = down ? (slots[i].wasDown ? 1 : 0) : 2;   // 0按下 1移动 2抬起
                slots[i].wasDown = down;
                if (!down && !slots[i].everDownSent) { /* 从未按下的空 slot 忽略 */ continue; }
                if (down) slots[i].everDownSent = true; else slots[i].everDownSent = false;

                int span;
                TouchEvent te;
                te.id = i;
                te.phase = phase;
                span = touchXMax_ > touchXMin_ ? touchXMax_ - touchXMin_ : 1;
                te.x = (slots[i].x - touchXMin_) * 10000 / span;
                span = touchYMax_ > touchYMin_ ? touchYMax_ - touchYMin_ : 1;
                te.y = (slots[i].y - touchYMin_) * 10000 / span;
                if (te.x < 0) te.x = 0;
                if (te.x > 10000) te.x = 10000;
                if (te.y < 0) te.y = 0;
                if (te.y > 10000) te.y = 10000;

                if (touchQueue_.size() < 128) touchQueue_.push(te);
            }
        }
    }
    fprintf(stderr, "[Video-Touch] 监控线程退出\n");
}

void VideoBridge::startTouchMonitor(JQUTIL_NS::JQFunctionInfo& info) {
    startTouchMonitorInternal();
    std::lock_guard<std::mutex> lk(touchMutex_);
    info.GetReturnValue().Set(JS_NewBool(info.GetContext(), touchRunning_.load()));
}

void VideoBridge::stopTouchMonitor(JQUTIL_NS::JQFunctionInfo& info) {
    stopTouchMonitorInternal();
    info.GetReturnValue().Set(JS_NewBool(info.GetContext(), true));
}

void VideoBridge::pollTouch(JQUTIL_NS::JQFunctionInfo& info) {
    JSContext* ctx = info.GetContext();
    JSValue arr = JS_NewArray(ctx);
    int idx = 0;

    std::lock_guard<std::mutex> lk(touchMutex_);
    while (!touchQueue_.empty()) {
        const TouchEvent& ev = touchQueue_.front();
        JSValue obj = JS_NewObject(ctx);
        JS_SetPropertyStr(ctx, obj, "id", JS_NewInt32(ctx, ev.id));
        JS_SetPropertyStr(ctx, obj, "phase", JS_NewInt32(ctx, ev.phase));
        JS_SetPropertyStr(ctx, obj, "x", JS_NewInt32(ctx, ev.x));
        JS_SetPropertyStr(ctx, obj, "y", JS_NewInt32(ctx, ev.y));
        JS_DefinePropertyValueUint32(ctx, arr, (uint32_t)idx++, obj, JS_PROP_C_W_E);
        touchQueue_.pop();
    }
    info.GetReturnValue().Set(arr);
}

// ---------------------------------------------------------
// Module Registration
// ---------------------------------------------------------

JSValue VideoBridge::CreateClass(JQUTIL_NS::JQModuleEnv* env) {
    JQUTIL_NS::JQFunctionTemplateRef tpl =
        JQUTIL_NS::JQFunctionTemplate::New(env, "Video");

    tpl->InstanceTemplate()->setObjectCreator([]() {
        return new VideoBridge();
    });

    // 视频
    tpl->SetProtoMethod("play",     &VideoBridge::play);
    tpl->SetProtoMethod("pause",    &VideoBridge::pause);
    tpl->SetProtoMethod("resume",   &VideoBridge::resume);
    tpl->SetProtoMethod("stop",     &VideoBridge::stop);
    tpl->SetProtoMethod("seek",     &VideoBridge::seek);
    tpl->SetProtoMethod("setPlaybackRate", &VideoBridge::setPlaybackRate);
    tpl->SetProtoMethod("getInfo",  &VideoBridge::getInfo);
    tpl->SetProtoMethod("getState", &VideoBridge::getState);
    tpl->SetProtoMethod("getProxyUrl", &VideoBridge::getProxyUrl);
    tpl->SetProtoMethod("getAudioProxyUrl", &VideoBridge::getAudioProxyUrl);
    tpl->SetProtoMethod("pollMediaKeys", &VideoBridge::pollMediaKeys);

    // 运行时改视频窗口位置/大小 + 多点触控监听
    tpl->SetProtoMethod("setGeometry",        &VideoBridge::setGeometry);
    tpl->SetProtoMethod("startTouchMonitor",  &VideoBridge::startTouchMonitor);
    tpl->SetProtoMethod("stopTouchMonitor",   &VideoBridge::stopTouchMonitor);
    tpl->SetProtoMethod("pollTouch",          &VideoBridge::pollTouch);

    // 音频播放
    tpl->SetProtoMethod("playAudio",       &VideoBridge::playAudio);
    tpl->SetProtoMethod("pauseAudio",      &VideoBridge::pauseAudio);
    tpl->SetProtoMethod("resumeAudio",     &VideoBridge::resumeAudio);
    tpl->SetProtoMethod("stopAudio",       &VideoBridge::stopAudio);
    tpl->SetProtoMethod("seekAudio",       &VideoBridge::seekAudio);
    tpl->SetProtoMethod("getAudioInfo",    &VideoBridge::getAudioInfo);
    tpl->SetProtoMethod("isAudioPlaying",  &VideoBridge::isAudioPlaying);
    tpl->SetProtoMethod("setAudioVolume",  &VideoBridge::setAudioVolume);
    tpl->SetProtoMethod("release",         &VideoBridge::release);

    // 录音
    tpl->SetProtoMethod("startRecord",     &VideoBridge::startRecord);
    tpl->SetProtoMethod("stopRecord",      &VideoBridge::stopRecord);
    tpl->SetProtoMethod("getRecordInfo",   &VideoBridge::getRecordInfo);

    return tpl->CallConstructor();
}

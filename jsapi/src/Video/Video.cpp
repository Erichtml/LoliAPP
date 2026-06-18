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
#include <iostream>
#include <map>
#include <netinet/in.h>
#include <sys/stat.h>
#include <sys/types.h>
#include <sstream>
#include <sys/select.h>
#include <sys/socket.h>
#include <unistd.h>

// ---------------------------------------------------------
// Helper: GError structure to access message safely
// ---------------------------------------------------------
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

    CURL* curl = curl_easy_init();
    if (!curl) {
        sendAllToSocket(clientFd, buildSimpleHttpResponse("500 Internal Server Error", "text/plain; charset=utf-8", "curl init failed"));
        close(clientFd);
        return;
    }

    struct curl_slist* headerList = nullptr;
    for (size_t i = 0; i < target.headers.size(); i++) {
        headerList = curl_slist_append(headerList, target.headers[i].c_str());
    }
    std::map<std::string, std::string>::const_iterator rangeIter = headers.find("range");
    if (rangeIter != headers.end() && !rangeIter->second.empty()) {
        headerList = curl_slist_append(headerList, ("Range: " + rangeIter->second).c_str());
    }

    ProxyHeaderState state;
    state.clientFd = clientFd;
    state.headOnly = headOnly;

    curl_easy_setopt(curl, CURLOPT_URL, target.url.c_str());
    curl_easy_setopt(curl, CURLOPT_FOLLOWLOCATION, 1L);
    curl_easy_setopt(curl, CURLOPT_SSL_VERIFYPEER, 0L);
    curl_easy_setopt(curl, CURLOPT_SSL_VERIFYHOST, 0L);
    curl_easy_setopt(curl, CURLOPT_CONNECTTIMEOUT, 10L);
    curl_easy_setopt(curl, CURLOPT_TIMEOUT, 0L);
    curl_easy_setopt(curl, CURLOPT_NOSIGNAL, 1L);
    curl_easy_setopt(curl, CURLOPT_HEADERFUNCTION, proxyHeaderCallback);
    curl_easy_setopt(curl, CURLOPT_HEADERDATA, &state);
    curl_easy_setopt(curl, CURLOPT_WRITEFUNCTION, proxyWriteCallback);
    curl_easy_setopt(curl, CURLOPT_WRITEDATA, &state);
    if (headOnly) curl_easy_setopt(curl, CURLOPT_NOBODY, 1L);
    if (headerList) curl_easy_setopt(curl, CURLOPT_HTTPHEADER, headerList);

    CURLcode result = curl_easy_perform(curl);
    long statusCode = 0;
    curl_easy_getinfo(curl, CURLINFO_RESPONSE_CODE, &statusCode);

    if (result != CURLE_OK && !state.sentResponseHeaders) {
        std::string body = std::string("proxy error: ") + curl_easy_strerror(result);
        sendAllToSocket(clientFd, buildSimpleHttpResponse("502 Bad Gateway", "text/plain; charset=utf-8", body));
    } else if (!state.sentResponseHeaders) {
        sendProxyResponseHeaders(&state, statusCode);
    }

    if (headerList) curl_slist_free_all(headerList);
    curl_easy_cleanup(curl);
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

        std::thread([clientFd, bridge]() {
            handleProxyClient(clientFd, bridge);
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
    , audioPipeline(nullptr)
    , last_audio_duration_ms(0)
    , audioPaused(false)
    , proxyServerFd(-1)
    , proxyServerRunning(false)
    , proxyServerReady(false)
    , proxyServerHost("127.0.0.1")
    , proxyServerPort(18180)
    , proxyTokenSeed(0)
{
}

VideoBridge::~VideoBridge() {
    cleanupAudio();
    cleanup();
    stopProxyServer();
    // 停止录音线程
    if (recordState.load() == RecordState::Recording)
        recordState = RecordState::Stopping;
    if (recordThread.joinable())
        recordThread.join();
}

void VideoBridge::cleanup() {
    if (pipeline && GstLib::get().loaded) {
        GstLib::get().gst_element_set_state(pipeline, GST_STATE_NULL);
        GstLib::get().gst_object_unref(pipeline);
        pipeline = nullptr;
    }
    current_playback_rate = 1.0;
}

void VideoBridge::cleanupAudio() {
    if (audioPipeline && GstLib::get().loaded) {
        GstLib::get().gst_element_set_state(audioPipeline, GST_STATE_NULL);
        GstLib::get().gst_object_unref(audioPipeline);
        audioPipeline = nullptr;
    }
    audioPaused = false;
    last_audio_duration_ms = 0;
}

bool VideoBridge::ensureProxyServer(const std::string& host, int port, int waitMs) {
    std::lock_guard<std::mutex> lock(proxyMutex);

    if (proxyServerRunning.load() && proxyServerReady.load() &&
        proxyServerHost == host && proxyServerPort == port) {
        return true;
    }

    if (proxyServerRunning.load()) {
        proxyServerRunning = false;
        proxyServerReady = false;
        int fd = proxyServerFd.load();
        if (fd >= 0) shutdown(fd, SHUT_RDWR);
        proxyServerFd = -1;
    }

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

    proxyServerHost = host;
    proxyServerPort = port;
    proxyServerFd = serverFd;
    proxyServerRunning = true;
    proxyServerReady = true;

    std::thread([this, serverFd]() {
        runProxyServerLoop(serverFd, this, this->proxyServerRunning);
        close(serverFd);
    }).detach();

    if (waitMs > 0) std::this_thread::sleep_for(std::chrono::milliseconds(waitMs));
    return proxyServerReady.load();
}

void VideoBridge::stopProxyServer() {
    std::lock_guard<std::mutex> lock(proxyMutex);
    if (!proxyServerRunning.load()) return;
    proxyServerRunning = false;
    proxyServerReady = false;
    int fd = proxyServerFd.load();
    if (fd >= 0) shutdown(fd, SHUT_RDWR);
    proxyServerFd = -1;
    proxyTargets.clear();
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
        if (ensureProxyServer("127.0.0.1", port, 20)) { ready = true; break; }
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

    std::string video_sink = "kmssink plane-id=75 driver-name=rockchip "
                             "sync=true force-aspect-ratio=true "
                             "render-rectangle=\"" + render_rect + "\"";

    // 设备缺少 scaletempo 等保调插件，这里保持基础音频链路，优先保证可播放。
    std::string audio_tail = "queue max-size-buffers=0 max-size-time=1500000000 max-size-bytes=0 ! "
                             "decodebin ! audioconvert ! audioresample ! "
                             "alsasink device=" + audioDevice;

    std::string rotation_str = rotate ? "rotation=270 " : "";
    std::string generic_rotate_filter = rotate ? "! videoflip video-direction=90l qos=false " : "";
    bool localAvi = isLocalAviPath(path);
    const bool dashM4s = isLikelyDashM4sPath(path);

    auto buildPipeStr = [&](bool includeAudio, bool forceDecodebin) -> std::string {
        std::string pipeStr;
        if (localAvi || dashM4s) {
            if (isHttpUrl(path)) {
                pipeStr = "souphttpsrc location=\"" + path + "\" blocksize=65536 "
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
                pipeStr = "souphttpsrc location=\"" + path + "\" blocksize=65536 "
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
                      "blocksize=65536 "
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
        if (includeAudio) pipeStr += " d.audio_0 ! " + audio_tail;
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
    if (localAvi || dashM4s) {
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

void VideoBridge::setPlaybackRate(JQUTIL_NS::JQFunctionInfo &info) {
    JSContext* ctx = info.GetContext();
    if (!pipeline || !GstLib::get().loaded) return;
    if (info.Length() < 1) return;

    double rate = 1.0;
    JS_ToFloat64(ctx, &rate, info[0]);
    if (rate < 0.25) rate = 0.25;
    if (rate > 5.0) rate = 5.0;

    auto& gst = GstLib::get();
    if (!gst.gst_element_seek) {
        info.GetReturnValue().Set(JS_NewBool(ctx, false));
        return;
    }

    long long pos_ns = 0;
    if (gst.gst_element_query_position) {
        gst.gst_element_query_position(pipeline, GST_FORMAT_TIME, &pos_ns);
    }

    int ret = gst.gst_element_seek(
        pipeline,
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
            pipeline,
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
        current_playback_rate = rate;
        gst.gst_element_set_state(pipeline, GST_STATE_PLAYING);
    }

    info.GetReturnValue().Set(JS_NewBool(ctx, ret != 0));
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
//  音频播放接口 (纯 GStreamer)
// =========================================================

bool VideoBridge::checkAudioEOS() {
    if (!audioPipeline) return true;

    auto& gst = GstLib::get();
    if (!gst.gst_element_get_bus) return false;

    GstBus* bus = gst.gst_element_get_bus(audioPipeline);
    if (!bus) return false;

    bool finished = false;

    if (gst.gst_bus_timed_pop_filtered) {
        GstMessage* msg = gst.gst_bus_timed_pop_filtered(
            bus, 0,
            (GstMessageType)(GST_MESSAGE_EOS | GST_MESSAGE_ERROR));

        if (msg) {
            printf("[Audio] End of stream or error detected\n");
            if (gst.gst_message_unref)
                gst.gst_message_unref(msg);
            else if (gst.gst_mini_object_unref)
                gst.gst_mini_object_unref(msg);
            cleanupAudio();
            finished = true;
        }
    }

    gst.gst_object_unref(bus);
    return finished;
}

void VideoBridge::playAudio(JQUTIL_NS::JQFunctionInfo &info) {
    JSContext* ctx = info.GetContext();
    auto& gst = GstLib::get();

    if (!gst.loaded) {
        JS_ThrowInternalError(ctx, "GStreamer not loaded");
        return;
    }

    if (info.Length() < 1) {
        JS_ThrowTypeError(ctx, "Args: audioPath");
        return;
    }

    const char* path_cstr = JS_ToCString(ctx, info[0]);
    if (!path_cstr) return;
    currentAudioPath = path_cstr;
    JS_FreeCString(ctx, path_cstr);

    cleanupAudio();

    std::string audioDevice = getAudioSinkDevice();

    std::string source;
    if (isHttpUrl(currentAudioPath)) {
        source = "souphttpsrc location=\"" + currentAudioPath + "\"";
    } else {
        source = "filesrc location=\"" + currentAudioPath + "\"";
    }

    /*
     * 音频管线:
     *   source ! decodebin ! audioconvert ! audioresample
     *   ! volume name=vol ! alsasink
     *
     * volume 元素用于软件音量控制
     */
    std::string pipe_str = source + " ! decodebin ! "
                           "queue max-size-buffers=0 max-size-time=1500000000 max-size-bytes=0 ! "
                           "audioconvert ! audioresample ! volume name=vol ! "
                           "alsasink device=" + audioDevice;

    printf("[Audio] Launching: %s\n", pipe_str.c_str());

    GError* err = nullptr;
    audioPipeline = gst.gst_parse_launch(pipe_str.c_str(), &err);

    if (err || !audioPipeline) {
        fprintf(stderr, "[Audio] Pipeline error: %s\n",
            (err && ((RealGError*)err)->message) ? ((RealGError*)err)->message : "Unknown");
        if (err && gst.g_error_free)
            gst.g_error_free(err);
        audioPipeline = nullptr;
        info.GetReturnValue().Set(JS_NewBool(ctx, false));
        return;
    }

    int ret = gst.gst_element_set_state(audioPipeline, GST_STATE_PLAYING);
    if (ret == GST_STATE_CHANGE_FAILURE) {
        fprintf(stderr, "[Audio] Failed to start playback\n");
        cleanupAudio();
        info.GetReturnValue().Set(JS_NewBool(ctx, false));
    } else {
        audioPaused = false;
        printf("[Audio] Playing: %s\n", currentAudioPath.c_str());
        info.GetReturnValue().Set(JS_NewBool(ctx, true));
    }
}

void VideoBridge::pauseAudio(JQUTIL_NS::JQFunctionInfo &info) {
    if (audioPipeline && GstLib::get().loaded) {
        GstLib::get().gst_element_set_state(audioPipeline, GST_STATE_PAUSED);
        audioPaused = true;
        printf("[Audio] Paused\n");
    }
}

void VideoBridge::resumeAudio(JQUTIL_NS::JQFunctionInfo &info) {
    if (audioPipeline && GstLib::get().loaded) {
        GstLib::get().gst_element_set_state(audioPipeline, GST_STATE_PLAYING);
        audioPaused = false;
        printf("[Audio] Resumed\n");
    }
}

void VideoBridge::stopAudio(JQUTIL_NS::JQFunctionInfo &info) {
    printf("[Audio] Stopped\n");
    cleanupAudio();
}

void VideoBridge::seekAudio(JQUTIL_NS::JQFunctionInfo &info) {
    if (!audioPipeline || !GstLib::get().loaded) return;
    if (info.Length() < 1) return;

    int32_t pos_ms = 0;
    JS_ToInt32(info.GetContext(), &pos_ms, info[0]);
    if (pos_ms < 0) pos_ms = 0;

    long long pos_ns = (long long)pos_ms * GST_MSECOND;

    int ret = GstLib::get().gst_element_seek_simple(
        audioPipeline,
        GST_FORMAT_TIME,
        (GstSeekFlags)(GST_SEEK_FLAG_FLUSH | GST_SEEK_FLAG_ACCURATE),
        pos_ns
    );

    printf("[Audio] Seek to %d ms -> %s\n",
           pos_ms, ret ? "ok" : "failed");
}

void VideoBridge::getAudioInfo(JQUTIL_NS::JQFunctionInfo &info) {
    JSContext* ctx = info.GetContext();
    JSValue obj = JS_NewObject(ctx);

    long long pos = 0, dur = 0;
    bool playing = false;
    bool paused  = false;

    if (audioPipeline && GstLib::get().loaded) {
        if (!checkAudioEOS()) {
            auto& gst = GstLib::get();
            long long val_ns = 0;

            if (gst.gst_element_query_position(
                    audioPipeline, GST_FORMAT_TIME, &val_ns)) {
                pos = val_ns / GST_MSECOND;
            }

            if (gst.gst_element_query_duration(
                    audioPipeline, GST_FORMAT_TIME, &val_ns)) {
                dur = val_ns / GST_MSECOND;
                last_audio_duration_ms = dur;
            } else {
                dur = last_audio_duration_ms;
            }

            playing = !audioPaused;
            paused  = audioPaused;
        }
    }

    JS_SetPropertyStr(ctx, obj, "position", JS_NewInt64(ctx, pos));
    JS_SetPropertyStr(ctx, obj, "duration", JS_NewInt64(ctx, dur));
    JS_SetPropertyStr(ctx, obj, "playing",  JS_NewBool(ctx, playing));
    JS_SetPropertyStr(ctx, obj, "paused",   JS_NewBool(ctx, paused));

    info.GetReturnValue().Set(obj);
}

void VideoBridge::isAudioPlaying(JQUTIL_NS::JQFunctionInfo &info) {
    bool playing = false;

    if (audioPipeline && GstLib::get().loaded) {
        if (!checkAudioEOS()) {
            playing = !audioPaused;
        }
    }

    info.GetReturnValue().Set(JS_NewBool(info.GetContext(), playing));
}

void VideoBridge::setAudioVolume(JQUTIL_NS::JQFunctionInfo &info) {
    JSContext* ctx = info.GetContext();
    if (!audioPipeline || !GstLib::get().loaded) return;
    if (info.Length() < 1) return;

    double vol = 1.0;
    JS_ToFloat64(ctx, &vol, info[0]);

    if (vol < 0.0) vol = 0.0;
    if (vol > 2.0) vol = 2.0;

    auto& gst = GstLib::get();
    if (gst.gst_bin_get_by_name && gst.g_object_set) {
        void* vol_element = gst.gst_bin_get_by_name(audioPipeline, "vol");
        if (vol_element) {
            gst.g_object_set(vol_element, "volume", vol, NULL);
            gst.gst_object_unref(vol_element);
            printf("[Audio] Volume set to %.2f\n", vol);
        } else {
            fprintf(stderr, "[Audio] Volume element 'vol' not found\n");
        }
    } else {
        fprintf(stderr, "[Audio] Volume control not available\n");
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

    // 音频播放
    tpl->SetProtoMethod("playAudio",       &VideoBridge::playAudio);
    tpl->SetProtoMethod("pauseAudio",      &VideoBridge::pauseAudio);
    tpl->SetProtoMethod("resumeAudio",     &VideoBridge::resumeAudio);
    tpl->SetProtoMethod("stopAudio",       &VideoBridge::stopAudio);
    tpl->SetProtoMethod("seekAudio",       &VideoBridge::seekAudio);
    tpl->SetProtoMethod("getAudioInfo",    &VideoBridge::getAudioInfo);
    tpl->SetProtoMethod("isAudioPlaying",  &VideoBridge::isAudioPlaying);
    tpl->SetProtoMethod("setAudioVolume",  &VideoBridge::setAudioVolume);

    // 录音
    tpl->SetProtoMethod("startRecord",     &VideoBridge::startRecord);
    tpl->SetProtoMethod("stopRecord",      &VideoBridge::stopRecord);
    tpl->SetProtoMethod("getRecordInfo",   &VideoBridge::getRecordInfo);

    return tpl->CallConstructor();
}

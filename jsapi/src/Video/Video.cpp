#include "Video/Video.h"
#include "Video/DanmakuOverlay.h"
#include "Video/BluetoothAudioRoute.h"
#include "FalconVideoSurface/FalconVideoSurfaceHost.h"
#include <algorithm>
#include <arpa/inet.h>
#include <cctype>
#include <cerrno>
#include <chrono>
#include <cmath>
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
#include <limits.h>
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

struct GstSample;
struct GstBuffer;
struct GstMemory;
struct GstMapInfo {
    GstMemory* memory;
    int flags;
    unsigned char* data;
    size_t size;
    size_t maxsize;
    void* user_data[4];
    void* reserved[4];
};

struct GstAppRuntime {
    void* appHandle = nullptr;
    GstSample* (*tryPullSample)(void*, unsigned long long) = nullptr;
    GstBuffer* (*sampleGetBuffer)(GstSample*) = nullptr;
    GstCaps* (*sampleGetCaps)(GstSample*) = nullptr;
    void* (*capsGetStructure)(const GstCaps*, unsigned int) = nullptr;
    int (*structureGetInt)(const void*, const char*, int*) = nullptr;
    int (*bufferMap)(GstBuffer*, GstMapInfo*, int) = nullptr;
    void (*bufferUnmap)(GstBuffer*, GstMapInfo*) = nullptr;
    bool ready = false;

    static GstAppRuntime& get() {
        static GstAppRuntime runtime;
        static std::once_flag once;
        std::call_once(once, [&]() {
            const char* paths[] = { "libgstapp-1.0.so.0", "libgstapp-1.0.so", nullptr };
            for (int i = 0; paths[i] && !runtime.appHandle; ++i) runtime.appHandle = dlopen(paths[i], RTLD_LAZY | RTLD_LOCAL);
            if (runtime.appHandle) runtime.tryPullSample = reinterpret_cast<decltype(runtime.tryPullSample)>(dlsym(runtime.appHandle, "gst_app_sink_try_pull_sample"));
            runtime.sampleGetBuffer = reinterpret_cast<decltype(runtime.sampleGetBuffer)>(dlsym(RTLD_DEFAULT, "gst_sample_get_buffer"));
            runtime.sampleGetCaps = reinterpret_cast<decltype(runtime.sampleGetCaps)>(dlsym(RTLD_DEFAULT, "gst_sample_get_caps"));
            runtime.capsGetStructure = reinterpret_cast<decltype(runtime.capsGetStructure)>(dlsym(RTLD_DEFAULT, "gst_caps_get_structure"));
            runtime.structureGetInt = reinterpret_cast<decltype(runtime.structureGetInt)>(dlsym(RTLD_DEFAULT, "gst_structure_get_int"));
            runtime.bufferMap = reinterpret_cast<decltype(runtime.bufferMap)>(dlsym(RTLD_DEFAULT, "gst_buffer_map"));
            runtime.bufferUnmap = reinterpret_cast<decltype(runtime.bufferUnmap)>(dlsym(RTLD_DEFAULT, "gst_buffer_unmap"));
            runtime.ready = runtime.tryPullSample && runtime.sampleGetBuffer && runtime.sampleGetCaps &&
                runtime.capsGetStructure && runtime.structureGetInt && runtime.bufferMap && runtime.bufferUnmap;
        });
        return runtime;
    }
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
    LOAD_GST(gst_element_get_static_pad);
    LOAD_GST(gst_pad_get_current_caps);
    LOAD_GST(gst_caps_get_structure);
    LOAD_GST(gst_structure_get_int);
    LOAD_GST(gst_structure_get_fraction);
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

    const char* gstvideo_paths[] = {
        "libgstvideo-1.0.so.0", "libgstvideo-1.0.so", NULL
    };
    gst_video_overlay_set_render_rectangle =
        (decltype(gst_video_overlay_set_render_rectangle))dlsym(
            RTLD_DEFAULT, "gst_video_overlay_set_render_rectangle");
    if (!gst_video_overlay_set_render_rectangle) {
        for (int i = 0; gstvideo_paths[i]; i++) {
            gstvideo_handle = dlopen(gstvideo_paths[i], RTLD_LAZY);
            if (!gstvideo_handle) continue;
            gst_video_overlay_set_render_rectangle =
                (decltype(gst_video_overlay_set_render_rectangle))dlsym(
                    gstvideo_handle, "gst_video_overlay_set_render_rectangle");
            if (gst_video_overlay_set_render_rectangle) break;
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

static bool isTypecHeadphoneInserted() {
    for (int index = 0; index < 32; ++index) {
        char path[64] = {0};
        snprintf(path, sizeof(path), "/dev/input/event%d", index);
        int fd = open(path, O_RDONLY | O_NONBLOCK | O_CLOEXEC);
        if (fd < 0) continue;
        char name[128] = {0};
        const int nameResult = ioctl(fd, EVIOCGNAME(sizeof(name)), name);
        if (nameResult >= 0 && strstr(name, "Typec_Headphone") != nullptr) {
            constexpr size_t kBitsPerLong = sizeof(unsigned long) * 8;
            unsigned long switchBits[(SW_MAX / kBitsPerLong) + 1] = {0};
            const int stateResult = ioctl(fd, EVIOCGSW(sizeof(switchBits)), switchBits);
            close(fd);
            if (stateResult < 0) return false;
            return (switchBits[SW_HEADPHONE_INSERT / kBitsPerLong] &
                    (1UL << (SW_HEADPHONE_INSERT % kBitsPerLong))) != 0;
        }
        close(fd);
    }
    return false;
}

static std::string readPcmListing(const char* command) {
    FILE* fp = popen(command, "r");
    if (!fp) return std::string();
    std::string listing;
    char buf[256] = {0};
    while (fgets(buf, sizeof(buf), fp)) listing += buf;
    pclose(fp);
    return listing;
}

static bool pcmListingHasName(const std::string& listing, const std::string& name) {
    size_t cursor = 0;
    while (cursor < listing.size()) {
        const size_t end = listing.find('\n', cursor);
        const std::string line = listing.substr(cursor, end == std::string::npos ? std::string::npos : end - cursor);
        if (line == name || line.rfind(name + " ", 0) == 0) return true;
        if (end == std::string::npos) break;
        cursor = end + 1;
    }
    return false;
}

static std::string getAudioSinkDevice() {
    static std::string cachedDevice;
    static long long lastCheckMs = 0;
    const long long checkMs = nowMs();
    if (!cachedDevice.empty() && checkMs - lastCheckMs < 1000) return cachedDevice;
    lastCheckMs = checkMs;
    auto remember = [&](const std::string& device) -> std::string {
        cachedDevice = device;
        return cachedDevice;
    };

    const std::string bluetoothListing = readPcmListing("bluealsa-aplay -L 2>/dev/null");
    if (loli_audio::HasA2dpPlaybackPcm(bluetoothListing)) {
        printf("[Video] Using Bluetooth audio: bluetooth_a2dp\n");
        return remember(loli_audio::CanonicalA2dpPcm());
    }

    const std::string pcmListing = readPcmListing("aplay -L 2>/dev/null");
    const bool headsetInserted = isTypecHeadphoneInserted();
    if (headsetInserted && pcmListingHasName(pcmListing, "tc_digital")) {
        printf("[Video] Using Type-C digital audio: typec_digital\n");
        return remember("tc_digital");
    }
    if (headsetInserted && pcmListingHasName(pcmListing, "speaker")) {
        printf("[Video] Using local audio: typec_analog\n");
        return remember("speaker");
    }
    // Y07 exposes card1 as a capture-only PDM device.  Presence of card1 is
    // therefore not evidence of a Type-C playback route.  Prefer the actual
    // AW883xx playback PCM advertised by ALSA on this board.
    if (pcmListingHasName(pcmListing, "sysdefault:CARD=rockchipaw883xx")) {
        printf("[Video] Using local audio: rockchip_aw883xx\n");
        return remember("sysdefault:CARD=rockchipaw883xx");
    }
    printf("[Video] Using local audio: default (typec_headphone=%d)\n", headsetInserted ? 1 : 0);
    return remember("default");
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
    , danmakuOverlay_(new DanmakuOverlay())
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
    // 停止录音线程
    if (recordState.load() == RecordState::Recording)
        recordState = RecordState::Stopping;
    if (recordThread.joinable())
        recordThread.join();
    std::lock_guard<std::mutex> lock(g_videoBridgeRegistryMutex);
    g_videoBridgeRegistry.erase(this);
}

void VideoBridge::cleanup() {
    stopRgbPullThread();
    stopHoleTouchMonitor();
    if (danmakuOverlay_) danmakuOverlay_->release();
    if (pipeline && GstLib::get().loaded) {
        GstLib::get().gst_element_set_state(pipeline, GST_STATE_NULL);
        GstLib::get().gst_object_unref(pipeline);
        pipeline = nullptr;
    }
    videoAudioOutputDevice_.clear();
    current_playback_rate = 1.0;
    std::lock_guard<std::mutex> surfaceLock(surfaceMutex_);
    surfaceActive_ = false; surfaceSuspended_ = false; surfaceGeneration_ = 0; surfaceExcludedRects_.clear();
}

void VideoBridge::cleanupAudio() {
    stopAudioInternal();
}

bool VideoBridge::ensureProxyServer(const std::string& host, int port, int waitMs) {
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

    if (waitMs > 0) std::this_thread::sleep_for(std::chrono::milliseconds(waitMs));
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
    FalconVideoSurfaceHost::instance().releaseAll();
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
    if (x < -10000 || y < -10000 || w <= 0 || h <= 0 || w > 10000 || h > 10000) {
        info.GetReturnValue().Set(JS_NewBool(ctx, false));
        return;
    }

    bool rotate = true;
    if (info.Length() >= 6) {
        rotate = (JS_ToBool(ctx, info[5]) == 1);
    }

    cleanupAudio();
    cleanup();
    {
        std::lock_guard<std::mutex> lock(renderGeometryMutex_);
        renderRectX_ = x;
        renderRectY_ = y;
        renderRectW_ = w;
        renderRectH_ = h;
        ++renderGeometryRevision_;
    }

    std::string audioDevice = getAudioSinkDevice();

    std::string render_rect = "<" + std::to_string(x) + ","
                                  + std::to_string(y) + ","
                                  + std::to_string(w) + ","
                                  + std::to_string(h) + ">";

    bool rgbRequested = false;
    bool rgbNv12 = false;
    {
        std::lock_guard<std::mutex> lock(rgbMutex_);
        rgbRequested = rgbBound_ && rgbInlineMode_ && GstAppRuntime::get().ready && FalconVideoSurfaceHost::instance().accepts(rgbGeneration_);
        // Keep Rockchip MPP hardware decode, but let GStreamer normalize the
        // decoded frame into packed BGRA before Falcon submission. Several X7
        // firmware revisions expose MPP NV12 with a hidden plane offset or
        // vertical padding that is not represented by map.size; treating the
        // mapping as a tight single-plane buffer produces the coloured strip
        // seen at the top of the inline picture. The BGRA path preserves the
        // hardware decoder while making stride/plane interpretation GStreamer's
        // responsibility. RGA remains available for a future video-meta-aware
        // path instead of risking visible corruption today.
        rgbNv12 = false;
        rgbNv12_ = rgbNv12;
    }
    const std::string kmsSink = "kmssink name=loli_video_sink plane-id=75 driver-name=rockchip "
                                "sync=true force-aspect-ratio=true render-rectangle=\"" + render_rect + "\"";
    std::string video_sink = kmsSink;
    if (rgbRequested) {
        const std::string rgbOutput = rgbNv12
            ? "videoconvert ! video/x-raw,format=NV12 ! "
            : "videoconvert ! video/x-raw,format=BGRA ! ";
        // Falcon Canvas is the only normal video sink.  Keeping a closed KMS
        // branch behind a valve prevents the pipeline from completing preroll
        // on the shipping X7 firmware, so no appsink frame ever arrives.
        // Preserve the decoded frame size here; RGA/CPU contain-converts it to
        // whichever inline/fullscreen Canvas host is currently attached.
        // Keep the sink clock-synchronised to source timestamps. sync=true is
        // not a fixed FPS limit; it prevents a video-only DASH pipeline from
        // decoding and posting every frame as fast as MPP/RGA can run.
        video_sink = rgbOutput +
                     "appsink name=loli_rgb_sink max-buffers=1 drop=true sync=true emit-signals=false ";
    }

    // 设备缺少 scaletempo 等保调插件，这里保持基础音频链路，优先保证可播放。
    // BlueALSA A2DP 需要更大的缓冲防止分片切换时欠载卡顿
    std::string alsaSinkSuffix = (audioDevice.find("bluealsa") != std::string::npos)
        ? " buffer-time=500000 latency-time=50000"
        : "";
    char pipelineVolumeText[32] = {0};
    snprintf(pipelineVolumeText, sizeof(pipelineVolumeText), "%.4f",
             std::max(0.0, std::min(2.0, audioVolume_.load())));
    std::string alsa_sink_str = "volume name=loli_audio_volume volume=" +
                                std::string(pipelineVolumeText) +
                                " ! alsasink name=loli_audio_sink device=" +
                                audioDevice + alsaSinkSuffix;
    // 用于 outer decodebin 场景（d. 已是解码后 PCM，不需要再过 decodebin）
    std::string audio_tail = "queue max-size-buffers=0 max-size-time=1500000000 max-size-bytes=0 ! "
                             "audioconvert ! audioresample ! " + alsa_sink_str;
    // 用于 qtdemux 场景（d.audio_0 是编码音频，需要 decodebin 解码）
    std::string audio_tail_encoded = "queue max-size-buffers=0 max-size-time=1500000000 max-size-bytes=0 ! "
                                     "decodebin ! audioconvert ! audioresample ! " + alsa_sink_str;

    std::string rotation_str = (rotate && !rgbRequested) ? "rotation=270 " : "";
    std::string generic_rotate_filter = (rotate && !rgbRequested) ? "! videoflip video-direction=90l qos=false " : "";
    bool localAvi = isLocalAviPath(path);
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
        if (localAvi) {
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

        if ((!rotate && !rgbRequested && !isLikelyDashM4sPath(path)) || forceDecodebin) {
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
                      "! h264parse ! mppvideodec name=loli_video_decoder " + rotation_str +
                      "! " + video_sink;
        } else {
            pipeStr = "filesrc location=\"" + path + "\" ! qtdemux name=d "
                      "d.video_0 ! queue max-size-buffers=50 max-size-time=1500000000 max-size-bytes=0 ! h264parse ! mppvideodec name=loli_video_decoder " + rotation_str +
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
        std::string vs_bin = (rotate && !rgbRequested)
            ? "videoconvert ! videoflip video-direction=90l qos=false ! " + escaped_vs
            : escaped_vs;
        std::string as_bin = "audioconvert ! audioresample ! " + alsa_sink_str;
        std::string pipeStr = "playbin3 uri=\"" + path + "\" "
                              "video-sink=\"" + vs_bin + "\" "
                              "audio-sink=\"" + as_bin + "\" "
                              "flags=0x17";
        printf("[Video] HLS detected, using playbin3\n");
        ok = launchAndPlay(pipeStr);
    } else if (localAvi) {
        ok = launchAndPlay(buildPipeStr(false, true));
    } else {
        bool explicitMpp = false;
        if (rotate || rgbRequested || isLikelyDashM4sPath(path)) { ok = launchAndPlay(buildPipeStr(true, false)); explicitMpp = ok; }
        if (!ok) ok = launchAndPlay(buildPipeStr(true, true));
        if (!ok) ok = launchAndPlay(buildPipeStr(false, true));
        if (!ok && (rotate || rgbRequested || isLikelyDashM4sPath(path))) { ok = launchAndPlay(buildPipeStr(false, false)); explicitMpp = ok; }
        decoderBackend_ = explicitMpp ? "rockchip-mpp" : "software";
        decoderHardware_ = explicitMpp;
        decoderCodec_ = explicitMpp || isLikelyDashM4sPath(path) ? "h264" : "unknown";
        decoderFallbackReason_ = explicitMpp ? "" : "decodebin_selected";
    }
    videoAudioOutputDevice_ = ok ? audioDevice : "";
    if (ok && rgbRequested) startRgbPullThread();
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

void VideoBridge::setRenderRect(JQUTIL_NS::JQFunctionInfo &info) {
    JSContext* ctx = info.GetContext();
    if (!pipeline || !GstLib::get().loaded || info.Length() < 4) {
        info.GetReturnValue().Set(JS_NewBool(ctx, false));
        return;
    }
    int32_t x = 0, y = 0, w = 0, h = 0;
    JS_ToInt32(ctx, &x, info[0]);
    JS_ToInt32(ctx, &y, info[1]);
    JS_ToInt32(ctx, &w, info[2]);
    JS_ToInt32(ctx, &h, info[3]);
    // Paused inline playback follows the detail scroller.  A partially
    // off-screen video therefore has a bounded negative destination origin;
    // GstVideoOverlay/KMS clips that destination without stretching the
    // remaining pixels. Reject only unreasonable coordinates and dimensions.
    if (x < -10000 || y < -10000 || x > 10000 || y > 10000 || w <= 0 || h <= 0 || w > 10000 || h > 10000) {
        info.GetReturnValue().Set(JS_NewBool(ctx, false));
        return;
    }
    auto& gst = GstLib::get();
    if (!gst.gst_bin_get_by_name || !gst.gst_video_overlay_set_render_rectangle) {
        info.GetReturnValue().Set(JS_NewBool(ctx, false));
        return;
    }
    void* sink = gst.gst_bin_get_by_name(pipeline, "loli_video_sink");
    if (!sink) {
        info.GetReturnValue().Set(JS_NewBool(ctx, false));
        return;
    }
    gst.gst_video_overlay_set_render_rectangle(sink, x, y, w, h);
    gst.gst_object_unref(sink);
    {
        std::lock_guard<std::mutex> lock(renderGeometryMutex_);
        renderRectX_ = x;
        renderRectY_ = y;
        renderRectW_ = w;
        renderRectH_ = h;
        ++renderGeometryRevision_;
    }
    info.GetReturnValue().Set(JS_NewBool(ctx, true));
}

void VideoBridge::getRenderGeometry(JQUTIL_NS::JQFunctionInfo &info) {
    JSContext* ctx = info.GetContext();
    JSValue result = JS_NewObject(ctx);
    int rectX = 0, rectY = 0, rectW = 0, rectH = 0;
    uint32_t revision = 0;
    {
        std::lock_guard<std::mutex> lock(renderGeometryMutex_);
        rectX = renderRectX_;
        rectY = renderRectY_;
        rectW = renderRectW_;
        rectH = renderRectH_;
        revision = renderGeometryRevision_;
    }

    auto makeRect = [&](int x, int y, int width, int height) {
        JSValue rect = JS_NewObject(ctx);
        JS_SetPropertyStr(ctx, rect, "x", JS_NewInt32(ctx, x));
        JS_SetPropertyStr(ctx, rect, "y", JS_NewInt32(ctx, y));
        JS_SetPropertyStr(ctx, rect, "width", JS_NewInt32(ctx, width));
        JS_SetPropertyStr(ctx, rect, "height", JS_NewInt32(ctx, height));
        return rect;
    };

    int frameWidth = 0, frameHeight = 0, parN = 1, parD = 1;
    bool valid = false;
    auto& gst = GstLib::get();
    if (pipeline && rectW > 0 && rectH > 0 && gst.gst_bin_get_by_name
        && gst.gst_element_get_static_pad && gst.gst_pad_get_current_caps
        && gst.gst_caps_get_structure && gst.gst_structure_get_int) {
        void* sink = gst.gst_bin_get_by_name(pipeline, "loli_video_sink");
        if (sink) {
            GstPad* pad = gst.gst_element_get_static_pad(reinterpret_cast<GstElement*>(sink), "sink");
            if (pad) {
                GstCaps* caps = gst.gst_pad_get_current_caps(pad);
                if (caps) {
                    const GstStructure* structure = gst.gst_caps_get_structure(caps, 0);
                    if (structure
                        && gst.gst_structure_get_int(structure, "width", &frameWidth)
                        && gst.gst_structure_get_int(structure, "height", &frameHeight)
                        && frameWidth > 0 && frameHeight > 0) {
                        if (!gst.gst_structure_get_fraction
                            || !gst.gst_structure_get_fraction(structure, "pixel-aspect-ratio", &parN, &parD)
                            || parN <= 0 || parD <= 0) {
                            parN = 1;
                            parD = 1;
                        }
                        valid = true;
                    }
                    gst.gst_mini_object_unref(caps);
                }
                gst.gst_object_unref(pad);
            }
            gst.gst_object_unref(sink);
        }
    }

    int visibleX = rectX, visibleY = rectY, visibleW = rectW, visibleH = rectH;
    if (valid) {
        const long double displayWidth = static_cast<long double>(frameWidth) * parN / parD;
        if (displayWidth * rectH > static_cast<long double>(frameHeight) * rectW) {
            visibleH = std::max(1, static_cast<int>(static_cast<long double>(rectW) * frameHeight / displayWidth));
            visibleY += (rectH - visibleH) / 2;
        } else {
            visibleW = std::max(1, static_cast<int>(static_cast<long double>(rectH) * displayWidth / frameHeight));
            visibleX += (rectW - visibleW) / 2;
        }
    }

    JS_SetPropertyStr(ctx, result, "valid", JS_NewBool(ctx, valid));
    JS_SetPropertyStr(ctx, result, "revision", JS_NewInt32(ctx, static_cast<int32_t>(revision)));
    JS_SetPropertyStr(ctx, result, "fit", JS_NewString(ctx, "contain"));
    JS_SetPropertyStr(ctx, result, "frameWidth", JS_NewInt32(ctx, frameWidth));
    JS_SetPropertyStr(ctx, result, "frameHeight", JS_NewInt32(ctx, frameHeight));
    JS_SetPropertyStr(ctx, result, "pixelAspectNumerator", JS_NewInt32(ctx, parN));
    JS_SetPropertyStr(ctx, result, "pixelAspectDenominator", JS_NewInt32(ctx, parD));
    JS_SetPropertyStr(ctx, result, "nativeEnvelope", makeRect(rectX, rectY, rectW, rectH));
    JS_SetPropertyStr(ctx, result, "nativeVisible", makeRect(visibleX, visibleY, visibleW, visibleH));
    info.GetReturnValue().Set(result);
}

void VideoBridge::stop(JQUTIL_NS::JQFunctionInfo &info) {
    cleanup();
}

void VideoBridge::seek(JQUTIL_NS::JQFunctionInfo &info) {
    JSContext* ctx = info.GetContext();
    if (!pipeline || !GstLib::get().loaded || info.Length() < 1) {
        info.GetReturnValue().Set(JS_NewBool(ctx, false));
        return;
    }

    int32_t pos_ms = 0;
    JS_ToInt32(ctx, &pos_ms, info[0]);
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
    info.GetReturnValue().Set(JS_NewBool(ctx, ret != 0));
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

void VideoBridge::setSourceInfo(JQUTIL_NS::JQFunctionInfo &info) {
    // Source metadata is consumed by the S6 CV1826 backend.  Keep the same
    // public method on X7 so shared Vue code does not branch by architecture;
    // X7 continues to validate/select its decoder from negotiated GStreamer
    // caps and never probes or loads S6 resources.
    info.GetReturnValue().Set(JS_NewBool(info.GetContext(), true));
}

void VideoBridge::refreshVideoAudioOutput() {
    if (!pipeline || !GstLib::get().loaded) return;
    const std::string nextDevice = getAudioSinkDevice();
    if (videoAudioOutputDevice_.empty()) {
        videoAudioOutputDevice_ = nextDevice;
        return;
    }
    if (nextDevice == videoAudioOutputDevice_) return;

    auto& gst = GstLib::get();
    if (!gst.gst_bin_get_by_name || !gst.g_object_set) return;
    void* sink = gst.gst_bin_get_by_name(pipeline, "loli_audio_sink");
    if (!sink) {
        videoAudioOutputDevice_ = nextDevice;
        return;
    }
    GstState oldState = GST_STATE_PLAYING;
    GstState pendingState = GST_STATE_NULL;
    if (gst.gst_element_get_state) gst.gst_element_get_state(pipeline, &oldState, &pendingState, 0);
    long long positionNs = 0;
    if (gst.gst_element_query_position) gst.gst_element_query_position(pipeline, GST_FORMAT_TIME, &positionNs);
    gst.gst_element_set_state(pipeline, GST_STATE_READY);
    gst.g_object_set(sink, "device", nextDevice.c_str(), nullptr);
    gst.gst_object_unref(sink);
    gst.gst_element_set_state(pipeline, GST_STATE_PAUSED);
    if (gst.gst_element_get_state) {
        GstState currentState = GST_STATE_NULL;
        GstState currentPending = GST_STATE_NULL;
        gst.gst_element_get_state(pipeline, &currentState, &currentPending, 500LL * GST_MSECOND);
    }
    if (positionNs > 0 && gst.gst_element_seek_simple) {
        gst.gst_element_seek_simple(pipeline, GST_FORMAT_TIME,
            (GstSeekFlags)(GST_SEEK_FLAG_FLUSH | GST_SEEK_FLAG_KEY_UNIT), positionNs);
    }
    if (oldState == GST_STATE_PLAYING || pendingState == GST_STATE_PLAYING) {
        gst.gst_element_set_state(pipeline, GST_STATE_PLAYING);
    }
    printf("[Video] Audio output switched: %s -> %s\n",
           videoAudioOutputDevice_.c_str(), nextDevice.c_str());
    videoAudioOutputDevice_ = nextDevice;
}

void VideoBridge::getInfo(JQUTIL_NS::JQFunctionInfo &info) {
    refreshVideoAudioOutput();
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
    if (audioPid_ <= 0) return audioLastPositionMs_.load();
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

    while (audioMonRunning_.load()) {
        std::this_thread::sleep_for(std::chrono::milliseconds(300));
        if (audioPid_ <= 0) continue;

        // 方式1：进程退出检测
        int st;
        if (waitpid(audioPid_, &st, WNOHANG) > 0) {
            const int64_t lastPosition = currentStandaloneAudioPositionMs();
            const bool reachedEnd = audioDurationMs_ > 0 &&
                lastPosition >= std::max<int64_t>(0, audioDurationMs_ - 2000);
            printf("[Audio] process_exit route=%s result=%s\n",
                   loli_audio::RedactedRouteKind(audioOutputDevice_),
                   reachedEnd ? "ended" : "failed");
            audioPid_ = -1;
            audioPaused = false;
            audioLastPositionMs_.store(lastPosition);
            audioExitState_.store(reachedEnd ? 1 : 2);
            if (!reachedEnd && loli_audio::IsBluetoothPcm(audioOutputDevice_) &&
                audioRecoveryAttempts_ < 3) {
                audioRecoveryAttempts_++;
                audioNextRecoveryMs_ = nowMs() + 500LL * audioRecoveryAttempts_;
                audioRecoveryPending_.store(true);
            }
            audioMonRunning_.store(false);
            return;
        }

        // 方式2：基于时长的兜底检测（aplay 可能因 snd_pcm_drain 阻塞而不退出）
        if (audioDurationMs_ > 0 && !audioPaused) {
            int64_t elapsed = nowMs() - audioStartMs_ - audioPauseAcc_;
            if (audioPauseAt_ > 0) elapsed -= (nowMs() - audioPauseAt_);
            int64_t posMs = audioSeekMs_ + (int64_t)(elapsed * audioPlaybackRate_);
            if (posMs >= audioDurationMs_ + 1000) {
                printf("[Audio] 播放到达时长 %lldms >= %lldms，判定结束\n",
                       (long long)posMs, (long long)audioDurationMs_);
                kill(-audioPid_, SIGKILL);
                waitpid(audioPid_, nullptr, 0);
                audioPid_ = -1;
                audioPaused = false;
                audioLastPositionMs_.store(audioDurationMs_);
                audioExitState_.store(1);
                audioRecoveryPending_.store(false);
                audioMonRunning_.store(false);
                return;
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
    audioExitState_.store(0);
    audioRecoveryPending_.store(false);
    audioLastPositionMs_.store(0);
    audioRecoveryAttempts_ = 0;
    audioNextRecoveryMs_ = 0;
}

static std::string buildAudioAtempoFilter(double rate, double volume) {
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
    char volumeFilter[40] = {0};
    snprintf(volumeFilter, sizeof(volumeFilter), ",volume=%.4f",
             std::max(0.0, std::min(2.0, volume)));
    filter += volumeFilter;
    return filter;
}

bool VideoBridge::restartStandaloneAudio(bool preservePauseState, int64_t explicitSeekMs) {
    if (currentAudioPath.empty()) return false;

    const int64_t posMs = (explicitSeekMs >= 0) ? explicitSeekMs : currentStandaloneAudioPositionMs();
    const double sec = posMs / 1000.0;
    const std::string path = currentAudioPath;
    const std::string dev = getAudioSinkDevice();
    const int64_t durationMs = audioDurationMs_;
    const int recoveryAttempts = audioRecoveryAttempts_;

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

        std::string filter = buildAudioAtempoFilter(audioPlaybackRate_, audioVolume_.load());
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
    audioExitState_.store(0);
    audioRecoveryPending_.store(false);
    audioLastPositionMs_.store(posMs);
    audioRecoveryAttempts_ = recoveryAttempts;
    audioNextRecoveryMs_ = 0;
    audioMonRunning_.store(true);
    audioMonThread_ = std::thread(&VideoBridge::audioMonitorFn, this);

    if (preservePauseState) {
        kill(-audioPid_, SIGSTOP);
        audioPaused = true;
        audioPauseAt_ = nowMs();
    }

    printf("[Audio] restart pos=%lldms route=%s paused=%d attempt=%d\n",
           (long long)posMs, loli_audio::RedactedRouteKind(dev),
           preservePauseState ? 1 : 0, recoveryAttempts);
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
    if (durationMs <= 0) durationMs = probeAudioDurationMs(path);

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

        std::string filter = buildAudioAtempoFilter(audioPlaybackRate_, audioVolume_.load());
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
    audioExitState_.store(0);
    audioRecoveryPending_.store(false);
    audioLastPositionMs_.store(0);
    audioRecoveryAttempts_ = 0;
    audioNextRecoveryMs_ = 0;
    audioMonRunning_.store(true);
    audioMonThread_ = std::thread(&VideoBridge::audioMonitorFn, this);

    printf("[Audio] playAudio pid=%d durationMs=%lld route=%s\n",
           (int)pid, (long long)durationMs, loli_audio::RedactedRouteKind(dev));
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
            printf("[Audio] resumeAudio route_change %s -> %s\n",
                   loli_audio::RedactedRouteKind(audioOutputDevice_),
                   loli_audio::RedactedRouteKind(nextDev));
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
    if (audioPid_ > 0) {
        const std::string nextDevice = getAudioSinkDevice();
        if (!audioOutputDevice_.empty() && nextDevice != audioOutputDevice_) {
            const bool wasPaused = audioPaused;
            restartStandaloneAudio(wasPaused);
        }
    } else if (audioRecoveryPending_.load() && !currentAudioPath.empty() &&
               nowMs() >= audioNextRecoveryMs_) {
        // BlueALSA can briefly withdraw the PCM while an A2DP transport is
        // reconnecting. Retry from the last confirmed position with bounded
        // backoff instead of reporting a false end-of-track event.
        restartStandaloneAudio(false, audioLastPositionMs_.load());
    }
    JSContext* ctx = info.GetContext();
    JSValue obj = JS_NewObject(ctx);

    bool playing = (audioPid_ > 0 && !audioPaused);
    bool paused  = (audioPid_ > 0 && audioPaused);
    int64_t pos  = currentStandaloneAudioPositionMs();

    JS_SetPropertyStr(ctx, obj, "position", JS_NewInt64(ctx, pos));
    JS_SetPropertyStr(ctx, obj, "duration", JS_NewInt64(ctx, audioDurationMs_));
    JS_SetPropertyStr(ctx, obj, "playing",  JS_NewBool(ctx, playing));
    JS_SetPropertyStr(ctx, obj, "paused",   JS_NewBool(ctx, paused));
    const int exitState = audioExitState_.load();
    JS_SetPropertyStr(ctx, obj, "ended", JS_NewBool(ctx, exitState == 1));
    JS_SetPropertyStr(ctx, obj, "failed", JS_NewBool(ctx, exitState == 2));
    JS_SetPropertyStr(ctx, obj, "routeState", JS_NewString(ctx,
        audioRecoveryPending_.load() ? "recovering" :
        (exitState == 2 ? "error" : (playing || paused ? "ready" : "idle"))));
    JS_SetPropertyStr(ctx, obj, "outputType", JS_NewString(ctx,
        loli_audio::RedactedRouteKind(audioOutputDevice_)));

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
    audioVolume_.store(vol);

    // The Y07 AW883xx PCM is a direct route: changing Falcon's mixer does not
    // attenuate samples already flowing through alsasink.  Keep a named
    // software volume element in the GStreamer pipeline and update it live.
    // This also avoids guessing board-specific/inverted amplifier controls.
    if (pipeline && GstLib::get().loaded && GstLib::get().gst_bin_get_by_name &&
        GstLib::get().g_object_set) {
        void* volumeElement = GstLib::get().gst_bin_get_by_name(pipeline, "loli_audio_volume");
        if (volumeElement) {
            GstLib::get().g_object_set(volumeElement, "volume", vol, nullptr);
            GstLib::get().gst_object_unref(volumeElement);
        }
    }
    printf("[Audio] Pipeline volume synchronized: %d%%\n", (int)(vol * 100.0 + 0.5));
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
    const bool wasRunning = mediaKeyRunning_.exchange(false);
    
    if (wasRunning && mediaKeyWakeupFd_[1] >= 0) {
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

        if (pfd[0].revents & (POLLERR | POLLHUP | POLLNVAL)) {
            mediaKeyRunning_.store(false);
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
    const int64_t scanNow = nowMs();
    if (!mediaKeyRunning_.load() && scanNow >= mediaKeyNextScanMs_) {
        // AVRCP input devices are often created after the miniapp starts.
        // Reap a disconnected listener and rescan at a low frequency.
        stopMediaKeyMonitor();
        mediaKeyNextScanMs_ = scanNow + 3000;
        startMediaKeyMonitor();
    }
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

bool VideoBridge::openConfiguredTouchDevice(const std::string& path) {
    if (path.empty() || path.size() >= PATH_MAX || path.rfind("/dev/input/", 0) != 0) return false;
    char resolved[PATH_MAX] = {0};
    if (!realpath(path.c_str(), resolved) || strncmp(resolved, "/dev/input/", 11) != 0) return false;
    struct stat st;
    if (stat(resolved, &st) != 0 || !S_ISCHR(st.st_mode)) return false;
    int fd = open(resolved, O_RDONLY | O_NONBLOCK | O_CLOEXEC);
    if (fd < 0) return false;

    struct input_absinfo xInfo;
    struct input_absinfo yInfo;
    memset(&xInfo, 0, sizeof(xInfo));
    memset(&yInfo, 0, sizeof(yInfo));
    int xCode = ABS_MT_POSITION_X;
    int yCode = ABS_MT_POSITION_Y;
    bool valid = ioctl(fd, EVIOCGABS(xCode), &xInfo) == 0
        && ioctl(fd, EVIOCGABS(yCode), &yInfo) == 0;
    if (!valid) {
        xCode = ABS_X;
        yCode = ABS_Y;
        valid = ioctl(fd, EVIOCGABS(xCode), &xInfo) == 0
            && ioctl(fd, EVIOCGABS(yCode), &yInfo) == 0;
    }
    if (!valid || xInfo.maximum <= xInfo.minimum || yInfo.maximum <= yInfo.minimum) {
        close(fd);
        return false;
    }
    holeTouchFd_ = fd;
    holeTouchMinX_ = xInfo.minimum;
    holeTouchMaxX_ = xInfo.maximum;
    holeTouchMinY_ = yInfo.minimum;
    holeTouchMaxY_ = yInfo.maximum;
    holeTouchXCode_ = xCode;
    holeTouchYCode_ = yCode;
    return true;
}

void VideoBridge::enqueueHoleTouchEvent(const HoleTouchEvent& event) {
    std::lock_guard<std::mutex> lock(holeTouchMutex_);
    if (event.version == 2 && event.phase == "move" && !holeTouchQueue_.empty()) {
        HoleTouchEvent& last = holeTouchQueue_.back();
        if (last.version == 2 && last.phase == "move" && last.pointerId == event.pointerId) {
            last = event;
            return;
        }
    }
    if (holeTouchQueue_.size() >= 64) {
        auto move = std::find_if(holeTouchQueue_.begin(), holeTouchQueue_.end(), [](const HoleTouchEvent& queued) {
            return queued.version == 2 && queued.phase == "move";
        });
        if (move != holeTouchQueue_.end()) {
            holeTouchQueue_.erase(move);
        } else if (event.version == 2 && event.phase == "move") {
            return;
        } else if (!holeTouchQueue_.empty()) {
            // Drop an entire oldest completed gesture, never one structural
            // edge by itself; a consumer must not observe UP without DOWN.
            const int oldestPointer = holeTouchQueue_.front().pointerId;
            auto end = holeTouchQueue_.begin();
            while (end != holeTouchQueue_.end()) {
                const bool finishes = end->pointerId == oldestPointer
                    && (end->phase == "up" || end->phase == "cancel");
                ++end;
                if (finishes) break;
            }
            holeTouchQueue_.erase(holeTouchQueue_.begin(), end);
        }
    }
    holeTouchQueue_.push_back(event);
}

bool VideoBridge::startHoleTouchMonitor(const HoleTouchConfig& config) {
    if (config.logicalX < 0 || config.logicalY < 0 || config.logicalW <= 0 || config.logicalH <= 0
        || config.logicalW > 10000 || config.logicalH > 10000) return false;
    // A read/poll failure can end the worker before the JS side notices. Reap
    // that finished thread before attempting to create a replacement.
    if (!holeTouchRunning_.load() && holeTouchThread_.joinable()) {
        stopHoleTouchMonitor();
    }
    {
        std::lock_guard<std::mutex> lock(holeTouchMutex_);
        holeTouchConfig_ = config;
        holeTouchX_ = config.logicalX;
        holeTouchY_ = config.logicalY;
        holeTouchW_ = config.logicalW;
        holeTouchH_ = config.logicalH;
        if (!holeTouchRunning_.load()) holeTouchQueue_.clear();
    }
    if (holeTouchRunning_.load()) return true;

    bool configured = openConfiguredTouchDevice(config.touchDevice);
    if (!configured) {
        DIR* dir = opendir("/dev/input");
        if (!dir) return false;
        struct dirent* entry;
        while ((entry = readdir(dir)) != nullptr) {
            if (strncmp(entry->d_name, "event", 5) != 0) continue;
            if (openConfiguredTouchDevice(std::string("/dev/input/") + entry->d_name)) break;
        }
        closedir(dir);
    }

    if (holeTouchFd_ < 0) return false;
    if (pipe(holeTouchWakeupFd_) < 0) {
        close(holeTouchFd_);
        holeTouchFd_ = -1;
        return false;
    }
    holeTouchRunning_.store(true);
    holeTouchThread_ = std::thread(&VideoBridge::holeTouchMonitorFn, this);
    return true;
}

void VideoBridge::stopHoleTouchMonitor() {
    if (holeTouchRunning_.exchange(false) && holeTouchWakeupFd_[1] >= 0) {
        write(holeTouchWakeupFd_[1], "q", 1);
    }
    if (holeTouchThread_.joinable()) holeTouchThread_.join();
    if (holeTouchFd_ >= 0) { close(holeTouchFd_); holeTouchFd_ = -1; }
    if (holeTouchWakeupFd_[0] >= 0) { close(holeTouchWakeupFd_[0]); holeTouchWakeupFd_[0] = -1; }
    if (holeTouchWakeupFd_[1] >= 0) { close(holeTouchWakeupFd_[1]); holeTouchWakeupFd_[1] = -1; }
    holeTouchMaxX_ = 0;
    holeTouchMaxY_ = 0;
    holeTouchMinX_ = 0;
    holeTouchMinY_ = 0;
    holeTouchXCode_ = 0;
    holeTouchYCode_ = 0;
    std::lock_guard<std::mutex> lock(holeTouchMutex_);
    holeTouchQueue_.clear();
}

void VideoBridge::holeTouchMonitorFn() {
    int currentX = 0;
    int currentY = 0;
    int currentSlot = 0;
    int trackingId = 0;
    int pointerSequence = 0;
    bool contactActive = false;
    bool pendingDown = false;
    bool pendingUp = false;
    bool positionDirty = false;
    bool gestureEmitted = false;
    bool gestureInsideVisible = false;
    HoleTouchConfig gestureConfig;
    struct input_event events[16];

    auto pointForConfig = [&](const HoleTouchConfig& config, int rawX, int rawY, int& logicalX, int& logicalY) {
        int activeMinX = std::max(holeTouchMinX_, std::min(holeTouchMaxX_ - 1, holeTouchMinX_ + config.touchOffsetX));
        int activeMinY = std::max(holeTouchMinY_, std::min(holeTouchMaxY_ - 1, holeTouchMinY_ + config.touchOffsetY));
        double nx = static_cast<double>(rawX - activeMinX) / std::max(1, holeTouchMaxX_ - activeMinX);
        double ny = static_cast<double>(rawY - activeMinY) / std::max(1, holeTouchMaxY_ - activeMinY);
        nx = std::max(0.0, std::min(1.0, nx));
        ny = std::max(0.0, std::min(1.0, ny));
        double tx = nx, ty = ny;
        if (config.touchRotation == 90) { tx = ny; ty = 1.0 - nx; }
        else if (config.touchRotation == 180) { tx = 1.0 - nx; ty = 1.0 - ny; }
        else if (config.touchRotation == 270) { tx = 1.0 - ny; ty = nx; }
        logicalX = static_cast<int>(std::lround(tx * std::max(0, config.screenW - 1)));
        logicalY = static_cast<int>(std::lround(ty * std::max(0, config.screenH - 1)));
    };
    auto insideRect = [](int x, int y, int rx, int ry, int rw, int rh) {
        return rw > 0 && rh > 0 && x >= rx && y >= ry && x < rx + rw && y < ry + rh;
    };
    auto publishV2 = [&](const char* phase, int rawX, int rawY) {
        int logicalX = 0, logicalY = 0;
        pointForConfig(gestureConfig, rawX, rawY, logicalX, logicalY);
        HoleTouchEvent event;
        event.version = 2;
        event.phase = phase;
        event.pointerId = trackingId > 0 ? trackingId : pointerSequence;
        event.x = logicalX;
        event.y = logicalY;
        event.maxX = gestureConfig.screenW;
        event.maxY = gestureConfig.screenH;
        event.timestampMs = nowMs();
        event.generation = gestureConfig.generation;
        event.insideVisible = gestureInsideVisible;
        enqueueHoleTouchEvent(event);
    };

    while (holeTouchRunning_.load()) {
        struct pollfd fds[2];
        memset(fds, 0, sizeof(fds));
        fds[0].fd = holeTouchFd_;
        fds[0].events = POLLIN;
        fds[1].fd = holeTouchWakeupFd_[0];
        fds[1].events = POLLIN;
        const int result = poll(fds, 2, -1);
        if (result < 0) {
            if (errno == EINTR) continue;
            break;
        }
        if (fds[1].revents & POLLIN) break;
        if (!(fds[0].revents & POLLIN)) continue;

        const ssize_t bytes = read(holeTouchFd_, events, sizeof(events));
        if (bytes <= 0) {
            if (errno == EINTR || errno == EAGAIN || errno == EWOULDBLOCK) continue;
            break;
        }
        const size_t count = static_cast<size_t>(bytes) / sizeof(struct input_event);
        for (size_t index = 0; index < count; ++index) {
            const struct input_event& event = events[index];
            if (event.type == EV_ABS && event.code == ABS_MT_SLOT) {
                currentSlot = event.value;
            } else if (event.type == EV_ABS && currentSlot == 0 && event.code == holeTouchXCode_) {
                currentX = event.value;
                positionDirty = true;
            } else if (event.type == EV_ABS && currentSlot == 0 && event.code == holeTouchYCode_) {
                currentY = event.value;
                positionDirty = true;
            } else if (currentSlot == 0 && ((event.type == EV_KEY && event.code == BTN_TOUCH && event.value == 1)
                       || (event.type == EV_ABS && event.code == ABS_MT_TRACKING_ID && event.value >= 0))) {
                if (!contactActive) {
                    contactActive = true;
                    pendingDown = true;
                    pendingUp = false;
                    trackingId = event.type == EV_ABS ? event.value : ++pointerSequence;
                }
            } else if (currentSlot == 0 && ((event.type == EV_KEY && event.code == BTN_TOUCH && event.value == 0)
                       || (event.type == EV_ABS && event.code == ABS_MT_TRACKING_ID && event.value < 0))) {
                if (contactActive) pendingUp = true;
            } else if (event.type == EV_SYN && event.code == SYN_REPORT) {
                if (pendingDown) {
                    {
                        std::lock_guard<std::mutex> lock(holeTouchMutex_);
                        gestureConfig = holeTouchConfig_;
                    }
                    if (gestureConfig.streamV2) {
                        int logicalX = 0, logicalY = 0;
                        pointForConfig(gestureConfig, currentX, currentY, logicalX, logicalY);
                        gestureEmitted = insideRect(logicalX, logicalY, gestureConfig.logicalX, gestureConfig.logicalY,
                            gestureConfig.logicalW, gestureConfig.logicalH);
                        gestureInsideVisible = insideRect(logicalX, logicalY, gestureConfig.visibleX, gestureConfig.visibleY,
                            gestureConfig.visibleW, gestureConfig.visibleH);
                        if (gestureEmitted) publishV2("down", currentX, currentY);
                    }
                    pendingDown = false;
                    positionDirty = false;
                } else if (positionDirty && contactActive && gestureConfig.streamV2 && gestureEmitted && !pendingUp) {
                    publishV2("move", currentX, currentY);
                    positionDirty = false;
                }
                if (pendingUp) {
                    if (gestureConfig.streamV2) {
                        if (gestureEmitted) publishV2("up", currentX, currentY);
                    } else {
                        HoleTouchConfig latest;
                        {
                            std::lock_guard<std::mutex> lock(holeTouchMutex_);
                            latest = holeTouchConfig_;
                        }
                        if (insideRect(currentX, currentY, latest.logicalX, latest.logicalY, latest.logicalW, latest.logicalH)) {
                            HoleTouchEvent release;
                            release.x = currentX;
                            release.y = currentY;
                            release.maxX = holeTouchMaxX_;
                            release.maxY = holeTouchMaxY_;
                            release.timestampMs = nowMs();
                            enqueueHoleTouchEvent(release);
                        }
                    }
                    contactActive = false;
                    pendingUp = false;
                    positionDirty = false;
                    gestureEmitted = false;
                    gestureInsideVisible = false;
                    trackingId = 0;
                }
            }
        }
    }
    if (gestureConfig.streamV2 && gestureEmitted) publishV2("cancel", currentX, currentY);
    holeTouchRunning_.store(false);
}

void VideoBridge::startHoleTouch(JQUTIL_NS::JQFunctionInfo& info) {
    JSContext* ctx = info.GetContext();
    if (!pipeline || info.Length() < 1) {
        info.GetReturnValue().Set(JS_NewBool(ctx, false));
        return;
    }
    HoleTouchConfig config;
    if (JS_IsObject(info[0])) {
        config.streamV2 = true;
        auto intProperty = [&](JSValueConst object, const char* name, int fallback) {
            JSValue value = JS_GetPropertyStr(ctx, object, name);
            int32_t parsed = fallback;
            if (!JS_IsUndefined(value) && !JS_IsNull(value)) JS_ToInt32(ctx, &parsed, value);
            JS_FreeValue(ctx, value);
            return static_cast<int>(parsed);
        };
        auto stringProperty = [&](JSValueConst object, const char* name) {
            JSValue value = JS_GetPropertyStr(ctx, object, name);
            std::string parsed;
            if (JS_IsString(value)) {
                const char* raw = JS_ToCString(ctx, value);
                if (raw) { parsed = raw; JS_FreeCString(ctx, raw); }
            }
            JS_FreeValue(ctx, value);
            return parsed;
        };
        auto rectProperty = [&](const char* name, int& x, int& y, int& w, int& h) {
            JSValue rect = JS_GetPropertyStr(ctx, info[0], name);
            if (JS_IsObject(rect)) {
                x = intProperty(rect, "left", intProperty(rect, "x", 0));
                y = intProperty(rect, "top", intProperty(rect, "y", 0));
                w = intProperty(rect, "width", 0);
                h = intProperty(rect, "height", 0);
            }
            JS_FreeValue(ctx, rect);
        };
        config.generation = static_cast<uint32_t>(std::max(0, intProperty(info[0], "generation", 0)));
        rectProperty("logicalRect", config.logicalX, config.logicalY, config.logicalW, config.logicalH);
        rectProperty("visibleRect", config.visibleX, config.visibleY, config.visibleW, config.visibleH);
        if (config.visibleW <= 0 || config.visibleH <= 0) {
            config.visibleX = config.logicalX;
            config.visibleY = config.logicalY;
            config.visibleW = config.logicalW;
            config.visibleH = config.logicalH;
        }
        config.screenW = intProperty(info[0], "screenWidth", config.logicalX + config.logicalW);
        config.screenH = intProperty(info[0], "screenHeight", config.logicalY + config.logicalH);
        config.touchRotation = intProperty(info[0], "touchRotation", 0);
        if (config.touchRotation != 90 && config.touchRotation != 180 && config.touchRotation != 270) config.touchRotation = 0;
        config.touchOffsetX = std::max(0, intProperty(info[0], "touchOffsetX", 0));
        config.touchOffsetY = std::max(0, intProperty(info[0], "touchOffsetY", 0));
        config.touchDevice = stringProperty(info[0], "touchDevice");
    } else if (info.Length() >= 4) {
        JS_ToInt32(ctx, &config.logicalX, info[0]);
        JS_ToInt32(ctx, &config.logicalY, info[1]);
        JS_ToInt32(ctx, &config.logicalW, info[2]);
        JS_ToInt32(ctx, &config.logicalH, info[3]);
    } else {
        info.GetReturnValue().Set(JS_NewBool(ctx, false));
        return;
    }
    info.GetReturnValue().Set(JS_NewBool(ctx, startHoleTouchMonitor(config)));
}

void VideoBridge::stopHoleTouch(JQUTIL_NS::JQFunctionInfo& info) {
    stopHoleTouchMonitor();
    info.GetReturnValue().Set(JS_UNDEFINED);
}

void VideoBridge::pollHoleTouches(JQUTIL_NS::JQFunctionInfo& info) {
    JSContext* ctx = info.GetContext();
    JSValue array = JS_NewArray(ctx);
    uint32_t index = 0;
    std::lock_guard<std::mutex> lock(holeTouchMutex_);
    while (!holeTouchQueue_.empty()) {
        const HoleTouchEvent event = holeTouchQueue_.front();
        holeTouchQueue_.pop_front();
        JSValue value = JS_NewObject(ctx);
        JS_SetPropertyStr(ctx, value, "x", JS_NewInt32(ctx, event.x));
        JS_SetPropertyStr(ctx, value, "y", JS_NewInt32(ctx, event.y));
        JS_SetPropertyStr(ctx, value, "maxX", JS_NewInt32(ctx, event.maxX));
        JS_SetPropertyStr(ctx, value, "maxY", JS_NewInt32(ctx, event.maxY));
        JS_SetPropertyStr(ctx, value, "timestamp", JS_NewInt64(ctx, event.timestampMs));
        if (event.version == 2) {
            JS_SetPropertyStr(ctx, value, "version", JS_NewInt32(ctx, 2));
            JS_SetPropertyStr(ctx, value, "phase", JS_NewString(ctx, event.phase.c_str()));
            JS_SetPropertyStr(ctx, value, "pointerId", JS_NewInt32(ctx, event.pointerId));
            JS_SetPropertyStr(ctx, value, "generation", JS_NewInt32(ctx, static_cast<int32_t>(event.generation)));
            JS_SetPropertyStr(ctx, value, "insideVisible", JS_NewBool(ctx, event.insideVisible));
        }
        JS_DefinePropertyValueUint32(ctx, array, index++, value, JS_PROP_C_W_E);
    }
    info.GetReturnValue().Set(array);
}

static int jsObjectInt(JSContext* ctx, JSValueConst object, const char* name, int fallback = 0) {
    JSValue value = JS_GetPropertyStr(ctx, object, name);
    int32_t result = fallback;
    if (!JS_IsUndefined(value) && !JS_IsNull(value)) JS_ToInt32(ctx, &result, value);
    JS_FreeValue(ctx, value);
    return result;
}

static double jsObjectDouble(JSContext* ctx, JSValueConst object, const char* name, double fallback = 0.0) {
    JSValue value = JS_GetPropertyStr(ctx, object, name);
    double result = fallback;
    if (!JS_IsUndefined(value) && !JS_IsNull(value)) JS_ToFloat64(ctx, &result, value);
    JS_FreeValue(ctx, value);
    return result;
}

static std::string jsObjectString(JSContext* ctx, JSValueConst object, const char* name) {
    JSValue value = JS_GetPropertyStr(ctx, object, name);
    const char* raw = JS_ToCString(ctx, value);
    std::string result = raw ? raw : "";
    if (raw) JS_FreeCString(ctx, raw);
    JS_FreeValue(ctx, value);
    return result;
}

void VideoBridge::configureDanmakuOverlay(JQUTIL_NS::JQFunctionInfo& info) {
    JSContext* ctx = info.GetContext();
    JSValue result = JS_NewObject(ctx);
    bool ok = false; std::string error = "invalid_config";
    if (info.Length() >= 1 && JS_IsObject(info[0]) && danmakuOverlay_) {
        DanmakuOverlay::Config config;
        config.generation = static_cast<uint32_t>(std::max(0, jsObjectInt(ctx, info[0], "generation")));
        config.screenWidth = jsObjectInt(ctx, info[0], "screenWidth");
        config.screenHeight = jsObjectInt(ctx, info[0], "screenHeight");
        config.rotation = jsObjectInt(ctx, info[0], "rotation");
        JSValue rect = JS_GetPropertyStr(ctx, info[0], "logicalViewport");
        if (!JS_IsObject(rect)) {
            JS_FreeValue(ctx, rect);
            rect = JS_GetPropertyStr(ctx, info[0], "logicalVisible");
        }
        if (JS_IsObject(rect)) {
            config.visibleLeft = jsObjectInt(ctx, rect, "left"); config.visibleTop = jsObjectInt(ctx, rect, "top");
            config.visibleWidth = jsObjectInt(ctx, rect, "width"); config.visibleHeight = jsObjectInt(ctx, rect, "height");
        }
        JS_FreeValue(ctx, rect);
        void* sink = nullptr; int drmFd = -1;
        auto& gst = GstLib::get();
        if (pipeline && gst.gst_bin_get_by_name && gst.g_object_get) {
            sink = gst.gst_bin_get_by_name(pipeline, "loli_video_sink");
            if (sink) gst.g_object_get(sink, "fd", &drmFd, nullptr);
        }
        if (drmFd >= 0) ok = danmakuOverlay_->configure(drmFd, config, error); else error = "video_drm_fd";
        if (sink && gst.gst_object_unref) gst.gst_object_unref(sink);
    }
    JS_SetPropertyStr(ctx, result, "ok", JS_NewBool(ctx, ok));
    JS_SetPropertyStr(ctx, result, "backend", JS_NewString(ctx, ok ? "drm_overlay" : "unsupported"));
    JS_SetPropertyStr(ctx, result, "maxItems", JS_NewInt32(ctx, danmakuOverlay_ ? danmakuOverlay_->maxItems() : 0));
    JS_SetPropertyStr(ctx, result, "error", JS_NewString(ctx, ok ? "" : error.c_str()));
    info.GetReturnValue().Set(result);
}

void VideoBridge::renderDanmakuFrame(JQUTIL_NS::JQFunctionInfo& info) {
    JSContext* ctx = info.GetContext(); bool ok = false;
    if (info.Length() >= 1 && JS_IsObject(info[0]) && danmakuOverlay_ && danmakuOverlay_->ready()) {
        uint32_t generation = static_cast<uint32_t>(std::max(0, jsObjectInt(ctx, info[0], "generation")));
        JSValue itemsValue = JS_GetPropertyStr(ctx, info[0], "items");
        std::vector<DanmakuOverlay::Item> items;
        if (JS_IsArray(ctx, itemsValue)) {
            JSValue lengthValue = JS_GetPropertyStr(ctx, itemsValue, "length"); int32_t length = 0; JS_ToInt32(ctx, &length, lengthValue); JS_FreeValue(ctx, lengthValue);
            length = std::max(0, std::min(length, danmakuOverlay_->maxItems()));
            items.reserve(static_cast<size_t>(length));
            for (int32_t i = 0; i < length; ++i) {
                JSValue itemValue = JS_GetPropertyUint32(ctx, itemsValue, static_cast<uint32_t>(i));
                if (JS_IsObject(itemValue)) {
                    DanmakuOverlay::Item item;
                    item.id = static_cast<uint32_t>(std::max(0, jsObjectInt(ctx, itemValue, "id")));
                    item.text = jsObjectString(ctx, itemValue, "text");
                    item.color = static_cast<uint32_t>(jsObjectDouble(ctx, itemValue, "color", 4294967295.0));
                    item.fontSize = jsObjectInt(ctx, itemValue, "fontSize", 16);
                    item.opacity = static_cast<float>(jsObjectDouble(ctx, itemValue, "opacity", 1.0));
                    item.left = static_cast<float>(jsObjectDouble(ctx, itemValue, "left")); item.top = static_cast<float>(jsObjectDouble(ctx, itemValue, "top"));
                    if (!item.text.empty()) items.push_back(std::move(item));
                }
                JS_FreeValue(ctx, itemValue);
            }
        }
        JS_FreeValue(ctx, itemsValue);
        std::string error; ok = danmakuOverlay_->render(generation, items, error);
    }
    info.GetReturnValue().Set(JS_NewBool(ctx, ok));
}

void VideoBridge::clearDanmakuOverlay(JQUTIL_NS::JQFunctionInfo& info) {
    if (danmakuOverlay_) danmakuOverlay_->clear();
    info.GetReturnValue().Set(JS_NewBool(info.GetContext(), true));
}

void VideoBridge::setRenderViewport(JQUTIL_NS::JQFunctionInfo& info) {
    JSContext* ctx = info.GetContext(); bool ok = false;
    if (info.Length() >= 1 && JS_IsObject(info[0])) {
        JSValue visibleValue = JS_GetPropertyStr(ctx, info[0], "visible"); bool visible = JS_ToBool(ctx, visibleValue) == 1; JS_FreeValue(ctx, visibleValue);
        // targetRect is the complete destination and may have a bounded
        // negative origin while a paused inline player follows its scroller.
        // clipRect only describes visibility; applying it as the destination
        // would stretch the remaining picture and visibly jump during scroll.
        JSValue rect = JS_GetPropertyStr(ctx, info[0], "targetRect");
        if (JS_IsObject(rect)) {
            int x = jsObjectInt(ctx, rect, "x", jsObjectInt(ctx, rect, "left"));
            int y = jsObjectInt(ctx, rect, "y", jsObjectInt(ctx, rect, "top"));
            int w = jsObjectInt(ctx, rect, "width", 1); int h = jsObjectInt(ctx, rect, "height", 1);
            if (!visible) { x = -9999; y = -9999; w = 1; h = 1; }
            auto& gst = GstLib::get(); void* sink = pipeline && gst.gst_bin_get_by_name ? gst.gst_bin_get_by_name(pipeline, "loli_video_sink") : nullptr;
            if (sink && gst.gst_video_overlay_set_render_rectangle && x >= -10000 && y >= -10000 && x <= 10000 && y <= 10000 && w > 0 && h > 0 && w <= 10000 && h <= 10000) {
                gst.gst_video_overlay_set_render_rectangle(sink, x, y, w, h);
                {
                    std::lock_guard<std::mutex> lock(renderGeometryMutex_);
                    renderRectX_ = x; renderRectY_ = y; renderRectW_ = w; renderRectH_ = h; ++renderGeometryRevision_;
                }
                ok = true;
            }
            if (sink && gst.gst_object_unref) gst.gst_object_unref(sink);
        }
        JS_FreeValue(ctx, rect);
    }
    info.GetReturnValue().Set(JS_NewBool(ctx, ok));
}

static VideoBridge::SurfaceRect readSurfaceRect(JSContext* ctx, JSValueConst owner, const char* property) {
    VideoBridge::SurfaceRect result;
    JSValue rect = property ? JS_GetPropertyStr(ctx, owner, property) : JS_DupValue(ctx, owner);
    if (JS_IsObject(rect)) {
        result.x = jsObjectInt(ctx, rect, "x", jsObjectInt(ctx, rect, "left"));
        result.y = jsObjectInt(ctx, rect, "y", jsObjectInt(ctx, rect, "top"));
        result.width = jsObjectInt(ctx, rect, "width");
        result.height = jsObjectInt(ctx, rect, "height");
    }
    JS_FreeValue(ctx, rect);
    return result;
}

static bool validSurfaceRect(const VideoBridge::SurfaceRect& rect) {
    return rect.x >= -10000 && rect.y >= -10000 && rect.x <= 10000 && rect.y <= 10000 &&
           rect.width > 0 && rect.height > 0 && rect.width <= 10000 && rect.height <= 10000;
}

static JSValue surfaceSnapshotResult(JSContext* ctx, bool ok, long long position) {
    JSValue result = JS_NewObject(ctx);
    JS_SetPropertyStr(ctx, result, "ok", JS_NewBool(ctx, ok));
    JS_SetPropertyStr(ctx, result, "position", JS_NewInt64(ctx, position));
    JSValue snapshot = JS_NewObject(ctx);
    JS_SetPropertyStr(ctx, snapshot, "available", JS_NewBool(ctx, false));
    JS_SetPropertyStr(ctx, snapshot, "format", JS_NewString(ctx, "none"));
    JS_SetPropertyStr(ctx, result, "snapshot", snapshot);
    return result;
}

void VideoBridge::getSurfaceCapabilities(JQUTIL_NS::JQFunctionInfo& info) {
    JSContext* ctx = info.GetContext();
    JSValue result = JS_NewObject(ctx);
    JS_SetPropertyStr(ctx, result, "continuousTouch", JS_NewBool(ctx, true));
    JS_SetPropertyStr(ctx, result, "snapshot", JS_NewBool(ctx, false));
    JS_SetPropertyStr(ctx, result, "hotRect", JS_NewBool(ctx, true));
    JS_SetPropertyStr(ctx, result, "viewportCrop", JS_NewBool(ctx, true));
    JS_SetPropertyStr(ctx, result, "danmakuOverlay", JS_NewBool(ctx, true));
    info.GetReturnValue().Set(result);
}

void VideoBridge::openSurface(JQUTIL_NS::JQFunctionInfo& info) {
    JSContext* ctx = info.GetContext();
    JSValue result = JS_NewObject(ctx);
    bool ok = false;
    if (info.Length() >= 1 && JS_IsObject(info[0])) {
        const uint32_t generation = static_cast<uint32_t>(std::max(0, jsObjectInt(ctx, info[0], "generation")));
        const SurfaceRect target = readSurfaceRect(ctx, info[0], "targetRect");
        HoleTouchConfig touch;
        touch.streamV2 = true;
        touch.generation = generation;
        JSValue touchValue = JS_GetPropertyStr(ctx, info[0], "touch");
        JSValue logicalRect = JS_IsObject(touchValue) ? JS_GetPropertyStr(ctx, touchValue, "logicalRect") : JS_UNDEFINED;
        JSValue visibleRect = JS_IsObject(touchValue) ? JS_GetPropertyStr(ctx, touchValue, "visibleRect") : JS_UNDEFINED;
        JSValue screen = JS_GetPropertyStr(ctx, info[0], "screen");
        if (JS_IsObject(logicalRect)) {
            touch.logicalX = jsObjectInt(ctx, logicalRect, "x", jsObjectInt(ctx, logicalRect, "left"));
            touch.logicalY = jsObjectInt(ctx, logicalRect, "y", jsObjectInt(ctx, logicalRect, "top"));
            touch.logicalW = jsObjectInt(ctx, logicalRect, "width");
            touch.logicalH = jsObjectInt(ctx, logicalRect, "height");
        } else {
            touch.logicalX = target.x; touch.logicalY = target.y; touch.logicalW = target.width; touch.logicalH = target.height;
        }
        if (JS_IsObject(visibleRect)) {
            touch.visibleX = jsObjectInt(ctx, visibleRect, "x", jsObjectInt(ctx, visibleRect, "left"));
            touch.visibleY = jsObjectInt(ctx, visibleRect, "y", jsObjectInt(ctx, visibleRect, "top"));
            touch.visibleW = jsObjectInt(ctx, visibleRect, "width");
            touch.visibleH = jsObjectInt(ctx, visibleRect, "height");
        } else {
            touch.visibleX = touch.logicalX; touch.visibleY = touch.logicalY; touch.visibleW = touch.logicalW; touch.visibleH = touch.logicalH;
        }
        touch.screenW = JS_IsObject(screen) ? jsObjectInt(ctx, screen, "width") : touch.logicalW;
        touch.screenH = JS_IsObject(screen) ? jsObjectInt(ctx, screen, "height") : touch.logicalH;
        touch.touchRotation = JS_IsObject(touchValue) ? jsObjectInt(ctx, touchValue, "rotation") : 0;
        touch.touchOffsetX = JS_IsObject(touchValue) ? jsObjectInt(ctx, touchValue, "offsetX") : 0;
        touch.touchOffsetY = JS_IsObject(touchValue) ? jsObjectInt(ctx, touchValue, "offsetY") : 0;
        touch.touchDevice = JS_IsObject(touchValue) ? jsObjectString(ctx, touchValue, "device") : std::string();
        JS_FreeValue(ctx, logicalRect); JS_FreeValue(ctx, visibleRect); JS_FreeValue(ctx, touchValue); JS_FreeValue(ctx, screen);
        if (generation > 0 && validSurfaceRect(target) && pipeline) {
            std::lock_guard<std::mutex> lock(surfaceMutex_);
            surfaceGeneration_ = generation;
            surfaceTargetRect_ = target;
            surfaceTouchConfig_ = touch;
            surfaceActive_ = true;
            surfaceSuspended_ = false;
            surfaceExcludedRects_.clear();
            JSValue excluded = JS_GetPropertyStr(ctx, info[0], "excludedRects");
            if (JS_IsArray(ctx, excluded)) {
                JSValue lengthValue = JS_GetPropertyStr(ctx, excluded, "length"); int32_t length = 0; JS_ToInt32(ctx, &length, lengthValue); JS_FreeValue(ctx, lengthValue);
                for (int32_t i = 0; i < std::min(length, 32); ++i) {
                    JSValue item = JS_GetPropertyUint32(ctx, excluded, static_cast<uint32_t>(i));
                    SurfaceRect rect = readSurfaceRect(ctx, item, nullptr); JS_FreeValue(ctx, item);
                    if (validSurfaceRect(rect)) surfaceExcludedRects_.push_back(rect);
                }
            }
            JS_FreeValue(ctx, excluded);
            ok = startHoleTouchMonitor(surfaceTouchConfig_);
            // A missing touch device must not make video opening fail. The UI
            // can select its DOM fallback from inputBackend.
            if (!ok) ok = true;
        }
    }
    JS_SetPropertyStr(ctx, result, "ok", JS_NewBool(ctx, ok));
    JS_SetPropertyStr(ctx, result, "inputBackend", JS_NewString(ctx, holeTouchRunning_.load() ? "native" : "dom"));
    JS_SetPropertyStr(ctx, result, "snapshotBackend", JS_NewString(ctx, "none"));
    info.GetReturnValue().Set(result);
}

void VideoBridge::updateSurface(JQUTIL_NS::JQFunctionInfo& info) {
    JSContext* ctx = info.GetContext(); bool ok = false;
    if (info.Length() >= 1 && JS_IsObject(info[0])) {
        const uint32_t generation = static_cast<uint32_t>(std::max(0, jsObjectInt(ctx, info[0], "generation")));
        const SurfaceRect target = readSurfaceRect(ctx, info[0], "targetRect");
        JSValue visibleValue = JS_GetPropertyStr(ctx, info[0], "visible");
        const bool visible = JS_IsUndefined(visibleValue) || JS_ToBool(ctx, visibleValue) == 1;
        JS_FreeValue(ctx, visibleValue);
        HoleTouchConfig updatedTouch;
        bool hasTouch = false;
        std::vector<SurfaceRect> updatedExcluded;
        JSValue touchValue = JS_GetPropertyStr(ctx, info[0], "touch");
        if (JS_IsObject(touchValue)) {
            JSValue logicalRect = JS_GetPropertyStr(ctx, touchValue, "logicalRect");
            JSValue visibleRect = JS_GetPropertyStr(ctx, touchValue, "visibleRect");
            if (JS_IsObject(logicalRect)) {
                updatedTouch.streamV2 = true; updatedTouch.generation = generation;
                updatedTouch.logicalX = jsObjectInt(ctx, logicalRect, "x", jsObjectInt(ctx, logicalRect, "left"));
                updatedTouch.logicalY = jsObjectInt(ctx, logicalRect, "y", jsObjectInt(ctx, logicalRect, "top"));
                updatedTouch.logicalW = jsObjectInt(ctx, logicalRect, "width"); updatedTouch.logicalH = jsObjectInt(ctx, logicalRect, "height");
                if (JS_IsObject(visibleRect)) {
                    updatedTouch.visibleX = jsObjectInt(ctx, visibleRect, "x", jsObjectInt(ctx, visibleRect, "left"));
                    updatedTouch.visibleY = jsObjectInt(ctx, visibleRect, "y", jsObjectInt(ctx, visibleRect, "top"));
                    updatedTouch.visibleW = jsObjectInt(ctx, visibleRect, "width"); updatedTouch.visibleH = jsObjectInt(ctx, visibleRect, "height");
                } else {
                    updatedTouch.visibleX = updatedTouch.logicalX; updatedTouch.visibleY = updatedTouch.logicalY; updatedTouch.visibleW = updatedTouch.logicalW; updatedTouch.visibleH = updatedTouch.logicalH;
                }
                updatedTouch.touchRotation = jsObjectInt(ctx, touchValue, "rotation");
                updatedTouch.touchOffsetX = jsObjectInt(ctx, touchValue, "offsetX"); updatedTouch.touchOffsetY = jsObjectInt(ctx, touchValue, "offsetY");
                updatedTouch.touchDevice = jsObjectString(ctx, touchValue, "device"); hasTouch = updatedTouch.logicalW > 0 && updatedTouch.logicalH > 0;
                updatedTouch.screenW = jsObjectInt(ctx, touchValue, "screenWidth", updatedTouch.logicalW);
                updatedTouch.screenH = jsObjectInt(ctx, touchValue, "screenHeight", updatedTouch.logicalH);
            }
            JS_FreeValue(ctx, logicalRect); JS_FreeValue(ctx, visibleRect);
        }
        JS_FreeValue(ctx, touchValue);
        JSValue excluded = JS_GetPropertyStr(ctx, info[0], "excludedRects");
        if (JS_IsArray(ctx, excluded)) {
            JSValue lengthValue = JS_GetPropertyStr(ctx, excluded, "length"); int32_t length = 0; JS_ToInt32(ctx, &length, lengthValue); JS_FreeValue(ctx, lengthValue);
            for (int32_t i = 0; i < std::min(length, 32); ++i) {
                JSValue item = JS_GetPropertyUint32(ctx, excluded, static_cast<uint32_t>(i)); SurfaceRect rect = readSurfaceRect(ctx, item, nullptr); JS_FreeValue(ctx, item);
                if (validSurfaceRect(rect)) updatedExcluded.push_back(rect);
            }
        }
        JS_FreeValue(ctx, excluded);
        std::lock_guard<std::mutex> lock(surfaceMutex_);
        if (surfaceActive_ && generation == surfaceGeneration_ && validSurfaceRect(target)) {
            SurfaceRect applied = target;
            if (!visible) { applied.x = -9999; applied.y = -9999; applied.width = 1; applied.height = 1; }
            auto& gst = GstLib::get();
            void* sink = pipeline && gst.gst_bin_get_by_name ? gst.gst_bin_get_by_name(pipeline, "loli_video_sink") : nullptr;
            if (sink && gst.gst_video_overlay_set_render_rectangle) {
                gst.gst_video_overlay_set_render_rectangle(sink, applied.x, applied.y, applied.width, applied.height);
                surfaceTargetRect_ = target;
                surfaceExcludedRects_ = updatedExcluded;
                { std::lock_guard<std::mutex> geometryLock(renderGeometryMutex_); renderRectX_ = applied.x; renderRectY_ = applied.y; renderRectW_ = applied.width; renderRectH_ = applied.height; ++renderGeometryRevision_; }
                ok = true;
            }
            if (sink && gst.gst_object_unref) gst.gst_object_unref(sink);
            if (ok && visible && hasTouch) { surfaceTouchConfig_ = updatedTouch; startHoleTouchMonitor(surfaceTouchConfig_); }
            else if (ok && !visible) stopHoleTouchMonitor();
        }
    }
    info.GetReturnValue().Set(JS_NewBool(ctx, ok));
}

void VideoBridge::suspendSurface(JQUTIL_NS::JQFunctionInfo& info) {
    JSContext* ctx = info.GetContext(); bool ok = false; long long position = 0;
    if (info.Length() >= 1 && JS_IsObject(info[0])) {
        const uint32_t generation = static_cast<uint32_t>(std::max(0, jsObjectInt(ctx, info[0], "generation")));
        std::lock_guard<std::mutex> lock(surfaceMutex_);
        if (surfaceActive_ && generation == surfaceGeneration_ && pipeline) {
            auto& gst = GstLib::get(); GstState state = GST_STATE_NULL, pending = GST_STATE_NULL;
            if (gst.gst_element_get_state) gst.gst_element_get_state(pipeline, &state, &pending, 0);
            surfacePausedBeforeSuspend_ = state == GST_STATE_PAUSED;
            long long ns = 0; if (gst.gst_element_query_position && gst.gst_element_query_position(pipeline, GST_FORMAT_TIME, &ns)) position = ns / GST_MSECOND;
            gst.gst_element_set_state(pipeline, GST_STATE_PAUSED);
            stopHoleTouchMonitor();
            if (danmakuOverlay_) { danmakuOverlay_->clear(); danmakuOverlay_->release(); }
            void* sink = gst.gst_bin_get_by_name ? gst.gst_bin_get_by_name(pipeline, "loli_video_sink") : nullptr;
            if (sink && gst.gst_video_overlay_set_render_rectangle) gst.gst_video_overlay_set_render_rectangle(sink, -9999, -9999, 1, 1);
            if (sink && gst.gst_object_unref) gst.gst_object_unref(sink);
            surfaceSuspended_ = true; ok = true;
        }
    }
    info.GetReturnValue().Set(surfaceSnapshotResult(ctx, ok, position));
}

void VideoBridge::resumeSurface(JQUTIL_NS::JQFunctionInfo& info) {
    JSContext* ctx = info.GetContext(); bool ok = false;
    if (info.Length() >= 1 && JS_IsObject(info[0])) {
        const uint32_t generation = static_cast<uint32_t>(std::max(0, jsObjectInt(ctx, info[0], "generation")));
        const SurfaceRect target = readSurfaceRect(ctx, info[0], "targetRect");
        JSValue pausedValue = JS_GetPropertyStr(ctx, info[0], "paused"); const bool paused = JS_ToBool(ctx, pausedValue) == 1; JS_FreeValue(ctx, pausedValue);
        std::lock_guard<std::mutex> lock(surfaceMutex_);
        if (surfaceActive_ && generation == surfaceGeneration_ && pipeline && validSurfaceRect(target)) {
            auto& gst = GstLib::get(); void* sink = gst.gst_bin_get_by_name ? gst.gst_bin_get_by_name(pipeline, "loli_video_sink") : nullptr;
            if (sink && gst.gst_video_overlay_set_render_rectangle) {
                gst.gst_video_overlay_set_render_rectangle(sink, target.x, target.y, target.width, target.height);
                surfaceTargetRect_ = target; surfaceTouchConfig_.generation = generation;
                startHoleTouchMonitor(surfaceTouchConfig_);
                gst.gst_element_set_state(pipeline, paused ? GST_STATE_PAUSED : GST_STATE_PLAYING);
                surfaceSuspended_ = false; ok = true;
            }
            if (sink && gst.gst_object_unref) gst.gst_object_unref(sink);
        }
    }
    info.GetReturnValue().Set(JS_NewBool(ctx, ok));
}

void VideoBridge::pollSurfaceEvents(JQUTIL_NS::JQFunctionInfo& info) {
    JSContext* ctx = info.GetContext(); JSValue array = JS_NewArray(ctx); uint32_t index = 0;
    uint32_t generation = 0; bool active = false; std::vector<SurfaceRect> excludedRects;
    {
        std::lock_guard<std::mutex> surfaceLock(surfaceMutex_);
        generation = surfaceGeneration_; active = surfaceActive_ && !surfaceSuspended_; excludedRects = surfaceExcludedRects_;
    }
    std::lock_guard<std::mutex> touchLock(holeTouchMutex_);
    while (!holeTouchQueue_.empty()) {
        const HoleTouchEvent event = holeTouchQueue_.front(); holeTouchQueue_.pop_front();
        if (!active || event.generation != generation) continue;
        bool excluded = false;
        for (const SurfaceRect& rect : excludedRects) if (event.x >= rect.x && event.y >= rect.y && event.x < rect.x + rect.width && event.y < rect.y + rect.height) { excluded = true; break; }
        JSValue object = JS_NewObject(ctx);
        JS_SetPropertyStr(ctx, object, "version", JS_NewInt32(ctx, 2));
        JS_SetPropertyStr(ctx, object, "generation", JS_NewInt32(ctx, static_cast<int32_t>(event.generation)));
        JS_SetPropertyStr(ctx, object, "phase", JS_NewString(ctx, event.phase.c_str()));
        JS_SetPropertyStr(ctx, object, "pointerId", JS_NewInt32(ctx, event.pointerId));
        JS_SetPropertyStr(ctx, object, "x", JS_NewInt32(ctx, event.x)); JS_SetPropertyStr(ctx, object, "y", JS_NewInt32(ctx, event.y));
        JS_SetPropertyStr(ctx, object, "timestamp", JS_NewInt64(ctx, event.timestampMs));
        JS_SetPropertyStr(ctx, object, "insideVisible", JS_NewBool(ctx, event.insideVisible));
        // Falcon's page-root hole may consume the Vue button touch even when
        // the button is visually above it.  Preserve excluded touches and let
        // VideoSurface route them to the precise control hit boxes; they are
        // excluded from *video gestures*, not from the event stream itself.
        JS_SetPropertyStr(ctx, object, "excluded", JS_NewBool(ctx, excluded));
        JS_DefinePropertyValueUint32(ctx, array, index++, object, JS_PROP_C_W_E);
    }
    info.GetReturnValue().Set(array);
}

void VideoBridge::closeSurface(JQUTIL_NS::JQFunctionInfo& info) {
    JSContext* ctx = info.GetContext(); bool ok = false;
    if (info.Length() >= 1 && JS_IsObject(info[0])) {
        const uint32_t generation = static_cast<uint32_t>(std::max(0, jsObjectInt(ctx, info[0], "generation")));
        {
            std::lock_guard<std::mutex> lock(surfaceMutex_);
            if (surfaceActive_ && generation == surfaceGeneration_) {
                surfaceActive_ = false; surfaceSuspended_ = false; surfaceGeneration_ = 0; surfaceExcludedRects_.clear(); ok = true;
            }
        }
        if (ok) cleanup();
    }
    info.GetReturnValue().Set(JS_NewBool(ctx, ok));
}

void VideoBridge::resetRgbSlotsLocked() {
    for (auto& slot : rgbBuffers_) { slot.data = nullptr; slot.size = 0; slot.state = RgbBufferSlot::Free; slot.sequence = 0; }
    rgbSequence_ = rgbDelivered_ = rgbDropped_ = rgbPending_ = 0;
}

void VideoBridge::startRgbPullThread() {
    if (rgbPullRunning_.exchange(true)) return;
    rgbPullSinkFound_.store(false);
    rgbPulledSamples_.store(0);
    rgbMappedFrames_.store(0);
    rgbPullThread_ = std::thread(&VideoBridge::rgbPullLoop, this);
}

void VideoBridge::stopRgbPullThread() {
    if (!rgbPullRunning_.exchange(false)) return;
    if (rgbPullThread_.joinable()) rgbPullThread_.join();
}

void VideoBridge::rgbPullLoop() {
    auto& gst = GstLib::get(); auto& app = GstAppRuntime::get();
    void* sink = pipeline && gst.gst_bin_get_by_name ? gst.gst_bin_get_by_name(pipeline, "loli_rgb_sink") : nullptr;
    rgbPullSinkFound_.store(sink != nullptr);
    while (rgbPullRunning_.load() && sink && app.ready) {
        GstSample* sample = app.tryPullSample(sink, 100000000ULL);
        if (!sample) continue;
        rgbPulledSamples_.fetch_add(1);
        GstBuffer* buffer = app.sampleGetBuffer(sample); GstMapInfo map{};
        if (buffer && app.bufferMap(buffer, &map, 1)) {
            rgbMappedFrames_.fetch_add(1);
            bool submittedToFalcon = false;
            uint32_t generation = 0; int width = 0; int height = 0; int stride = 0; bool nv12 = false;
            {
                std::lock_guard<std::mutex> lock(rgbMutex_);
                if (rgbBound_ && rgbInlineMode_) { generation = rgbGeneration_; nv12 = rgbNv12_; }
            }
            GstCaps* caps = app.sampleGetCaps(sample);
            void* structure = caps ? app.capsGetStructure(caps, 0) : nullptr;
            if (structure) {
                app.structureGetInt(structure, "width", &width);
                app.structureGetInt(structure, "height", &height);
            }
            if (width > 0 && height > 0) {
                // Rockchip MPP pads the vertical allocation (for example a
                // 640x360 frame occupies 640x384 NV12 bytes). Deriving the
                // horizontal stride from the total mapped size therefore
                // produces a bogus value such as 682 and makes RGA reject
                // every real frame. MPP's 8-bit raster output uses a 16-pixel
                // horizontal stride; the map-size check below still rejects
                // truncated buffers before RGA sees them.
                stride = nv12 ? ((width + 15) & ~15)
                              : static_cast<int>(map.size / static_cast<size_t>(height));
            }
            const size_t required = width > 0 && height > 0
                ? (nv12 ? static_cast<size_t>(stride) * height * 3U / 2U : static_cast<size_t>(stride) * height)
                : 0;
            if (required && map.size >= required && FalconVideoSurfaceHost::instance().accepts(generation)) {
                submittedToFalcon = nv12
                    ? FalconVideoSurfaceHost::instance().submitNv12(map.data, width, height, stride)
                    : FalconVideoSurfaceHost::instance().submitBgra(map.data, width, height, stride);
            }
            app.bufferUnmap(buffer, &map);
            if (!submittedToFalcon && generation) { std::lock_guard<std::mutex> lock(rgbMutex_); ++rgbDropped_; }
        }
        if (gst.gst_mini_object_unref) gst.gst_mini_object_unref(sample);
    }
    if (sink && gst.gst_object_unref) gst.gst_object_unref(sink);
    rgbPullRunning_.store(false);
}

bool VideoBridge::setPipelineOutputMode(bool inlineRgb) {
    auto& gst = GstLib::get(); if (!pipeline || !gst.gst_bin_get_by_name || !gst.g_object_set) return false;
    void* rgbValve = gst.gst_bin_get_by_name(pipeline, "loli_rgb_valve"); void* kmsValve = gst.gst_bin_get_by_name(pipeline, "loli_kms_valve");
    if (!rgbValve || !kmsValve) { if (rgbValve) gst.gst_object_unref(rgbValve); if (kmsValve) gst.gst_object_unref(kmsValve); return false; }
    gst.g_object_set(rgbValve, "drop", inlineRgb ? 0 : 1, nullptr); gst.g_object_set(kmsValve, "drop", inlineRgb ? 1 : 0, nullptr);
    gst.gst_object_unref(rgbValve); gst.gst_object_unref(kmsValve);
    { std::lock_guard<std::mutex> lock(rgbMutex_); rgbInlineMode_ = inlineRgb; }
    if (inlineRgb) startRgbPullThread(); else stopRgbPullThread();
    return true;
}

void VideoBridge::bindRgbSurface(JQUTIL_NS::JQFunctionInfo& info) {
    JSContext* ctx = info.GetContext(); JSValue result = JS_NewObject(ctx); bool ok = false;
    if (info.Length() >= 3 && JS_IsObject(info[0])) {
        int width = jsObjectInt(ctx, info[0], "width"), height = jsObjectInt(ctx, info[0], "height"), stride = jsObjectInt(ctx, info[0], "stride", width * 4);
        int fps = std::max(1, std::min(20, jsObjectInt(ctx, info[0], "fps", 20))); uint32_t generation = static_cast<uint32_t>(std::max(0, jsObjectInt(ctx, info[0], "generation")));
        size_t sizes[2] = {0, 0}; uint8_t* buffers[2] = { JS_GetArrayBuffer(ctx, &sizes[0], info[1]), JS_GetArrayBuffer(ctx, &sizes[1], info[2]) };
        size_t required = width > 0 && height > 0 && stride >= width * 4 ? static_cast<size_t>(stride) * height : 0;
        if (generation && required && buffers[0] && buffers[1] && sizes[0] >= required && sizes[1] >= required && width <= 1920 && height <= 1080) {
            std::lock_guard<std::mutex> lock(rgbMutex_); resetRgbSlotsLocked(); rgbGeneration_ = generation; rgbWidth_ = width; rgbHeight_ = height; rgbStride_ = stride; rgbFps_ = fps; rgbBound_ = true; rgbInlineMode_ = true;
            for (int i = 0; i < 2; ++i) { rgbBuffers_[i].data = buffers[i]; rgbBuffers_[i].size = sizes[i]; } ok = true;
        }
    }
    JS_SetPropertyStr(ctx, result, "ok", JS_NewBool(ctx, ok)); JS_SetPropertyStr(ctx, result, "pixelFormat", JS_NewString(ctx, "BGRA8888")); JS_SetPropertyStr(ctx, result, "width", JS_NewInt32(ctx, rgbWidth_)); JS_SetPropertyStr(ctx, result, "height", JS_NewInt32(ctx, rgbHeight_)); JS_SetPropertyStr(ctx, result, "fps", JS_NewInt32(ctx, rgbFps_)); info.GetReturnValue().Set(result);
}

void VideoBridge::ackRgbFrame(JQUTIL_NS::JQFunctionInfo& info) {
    JSContext* ctx = info.GetContext(); bool ok = false;
    if (info.Length() >= 1 && JS_IsObject(info[0])) {
        uint32_t generation = static_cast<uint32_t>(std::max(0, jsObjectInt(ctx, info[0], "generation"))); int index = jsObjectInt(ctx, info[0], "bufferIndex", -1); int64_t sequence = 0; JSValue v = JS_GetPropertyStr(ctx, info[0], "sequence"); JS_ToInt64(ctx, &sequence, v); JS_FreeValue(ctx, v);
        std::lock_guard<std::mutex> lock(rgbMutex_); if (rgbBound_ && generation == rgbGeneration_ && index >= 0 && index < 2 && rgbBuffers_[index].sequence == sequence && rgbBuffers_[index].state == RgbBufferSlot::Ready) { rgbBuffers_[index].state = RgbBufferSlot::Free; rgbPending_ = std::max<int64_t>(0, rgbPending_ - 1); ok = true; }
    }
    info.GetReturnValue().Set(JS_NewBool(ctx, ok));
}

void VideoBridge::unbindRgbSurface(JQUTIL_NS::JQFunctionInfo& info) {
    JSContext* ctx = info.GetContext(); uint32_t generation = info.Length() && JS_IsObject(info[0]) ? static_cast<uint32_t>(std::max(0, jsObjectInt(ctx, info[0], "generation"))) : 0; bool ok = false;
    stopRgbPullThread(); { std::lock_guard<std::mutex> lock(rgbMutex_); if (rgbBound_ && (!generation || generation == rgbGeneration_)) { rgbBound_ = false; rgbInlineMode_ = false; rgbGeneration_ = 0; resetRgbSlotsLocked(); ok = true; } }
    info.GetReturnValue().Set(JS_NewBool(ctx, ok));
}

void VideoBridge::switchSurfaceMode(JQUTIL_NS::JQFunctionInfo& info) {
    JSContext* ctx = info.GetContext(); JSValue result = JS_NewObject(ctx); bool ok = false; bool restarted = false; long long position = 0;
    if (info.Length() && JS_IsObject(info[0])) {
        uint32_t generation = static_cast<uint32_t>(std::max(0, jsObjectInt(ctx, info[0], "generation"))); std::string mode = jsObjectString(ctx, info[0], "mode"); SurfaceRect target = readSurfaceRect(ctx, info[0], "targetRect");
        { std::lock_guard<std::mutex> lock(rgbMutex_); ok = rgbBound_ && generation == rgbGeneration_ && (mode == "inline-rgb" || mode == "fullscreen-native"); }
        if (ok && pipeline) { long long ns = 0; GstLib::get().gst_element_query_position(pipeline, GST_FORMAT_TIME, &ns); position = ns / GST_MSECOND; ok = setPipelineOutputMode(mode == "inline-rgb"); if (ok && mode == "fullscreen-native" && validSurfaceRect(target)) { void* sink = GstLib::get().gst_bin_get_by_name(pipeline, "loli_video_sink"); if (sink && GstLib::get().gst_video_overlay_set_render_rectangle) GstLib::get().gst_video_overlay_set_render_rectangle(sink, target.x, target.y, target.width, target.height); if (sink) GstLib::get().gst_object_unref(sink); } }
    }
    JS_SetPropertyStr(ctx, result, "ok", JS_NewBool(ctx, ok)); JS_SetPropertyStr(ctx, result, "restarted", JS_NewBool(ctx, restarted)); JS_SetPropertyStr(ctx, result, "position", JS_NewInt64(ctx, position)); info.GetReturnValue().Set(result);
}

void VideoBridge::getSurfaceStatus(JQUTIL_NS::JQFunctionInfo& info) {
    JSContext* ctx = info.GetContext(); JSValue result = JS_NewObject(ctx); std::lock_guard<std::mutex> lock(rgbMutex_);
    JS_SetPropertyStr(ctx, result, "mode", JS_NewString(ctx, rgbInlineMode_ ? "inline-rgb" : "fullscreen-native")); JS_SetPropertyStr(ctx, result, "decoderBackend", JS_NewString(ctx, decoderBackend_.c_str())); JS_SetPropertyStr(ctx, result, "decoderHardware", JS_NewBool(ctx, decoderHardware_)); JS_SetPropertyStr(ctx, result, "codec", JS_NewString(ctx, decoderCodec_.c_str())); if (!decoderFallbackReason_.empty()) JS_SetPropertyStr(ctx, result, "fallbackReason", JS_NewString(ctx, decoderFallbackReason_.c_str())); JS_SetPropertyStr(ctx, result, "deliveredFps", JS_NewInt32(ctx, rgbFps_)); JS_SetPropertyStr(ctx, result, "droppedFrames", JS_NewInt64(ctx, rgbDropped_)); JS_SetPropertyStr(ctx, result, "pendingFrames", JS_NewInt64(ctx, rgbPending_)); info.GetReturnValue().Set(result);
}

static std::string falconSurfaceStatusWire(const FalconVideoSurfaceHost::Status& status) {
    char wire[640] = {};
    std::snprintf(wire, sizeof(wire),
                  "v1|%u|%s|%s|%d|%d|%d|%d|%d|%d|%llu|%llu|%llu|%s",
                  status.generation, status.hostToken.c_str(), status.state.c_str(),
                  status.attached ? 1 : 0, status.firstFrame ? 1 : 0,
                  status.width, status.height, status.sourceWidth, status.sourceHeight,
                  static_cast<unsigned long long>(status.convertedFrames),
                  static_cast<unsigned long long>(status.presentedFrames),
                  static_cast<unsigned long long>(status.droppedFrames),
                  status.errorCategory.c_str());
    return wire;
}

static JSValue falconSurfaceStatusObject(JSContext* ctx, const FalconVideoSurfaceHost::Status& status) {
    JSValue result = JS_NewObject(ctx);
    // Falcon's native-module trampoline on the shipping X7/S6 firmware can
    // drop boolean/integer object properties while preserving strings.  Keep
    // the documented fields and add a bounded string transport so UI state
    // never gets stuck behind a cover after the first frame was presented.
    JS_SetPropertyStr(ctx, result, "wire", JS_NewString(ctx, falconSurfaceStatusWire(status).c_str()));
    JS_SetPropertyStr(ctx, result, "supported", JS_NewBool(ctx, status.supported));
    JS_SetPropertyStr(ctx, result, "attached", JS_NewBool(ctx, status.attached));
    JS_SetPropertyStr(ctx, result, "firstFrame", JS_NewBool(ctx, status.firstFrame));
    JS_SetPropertyStr(ctx, result, "state", JS_NewString(ctx, status.state.c_str()));
    JS_SetPropertyStr(ctx, result, "backend", JS_NewString(ctx, status.backend.c_str()));
    JS_SetPropertyStr(ctx, result, "generation", JS_NewInt32(ctx, static_cast<int32_t>(status.generation)));
    JS_SetPropertyStr(ctx, result, "hostToken", JS_NewString(ctx, status.hostToken.c_str()));
    JS_SetPropertyStr(ctx, result, "outputWidth", JS_NewInt32(ctx, status.width));
    JS_SetPropertyStr(ctx, result, "outputHeight", JS_NewInt32(ctx, status.height));
    JS_SetPropertyStr(ctx, result, "sourceWidth", JS_NewInt32(ctx, status.sourceWidth));
    JS_SetPropertyStr(ctx, result, "sourceHeight", JS_NewInt32(ctx, status.sourceHeight));
    JS_SetPropertyStr(ctx, result, "viewWidth", JS_NewInt32(ctx, status.viewWidth));
    JS_SetPropertyStr(ctx, result, "viewHeight", JS_NewInt32(ctx, status.viewHeight));
    JS_SetPropertyStr(ctx, result, "sampledNonBlack", JS_NewInt32(ctx, static_cast<int32_t>(status.sampledNonBlack)));
    JS_SetPropertyStr(ctx, result, "sampledOpaque", JS_NewInt32(ctx, static_cast<int32_t>(status.sampledOpaque)));
    JS_SetPropertyStr(ctx, result, "decoderBackend", JS_NewString(ctx, "rockchip-mpp"));
    JS_SetPropertyStr(ctx, result, "decoderHardware", JS_NewBool(ctx, true));
    JS_SetPropertyStr(ctx, result, "convertedFrames", JS_NewInt64(ctx, static_cast<int64_t>(status.convertedFrames)));
    JS_SetPropertyStr(ctx, result, "presentedFrames", JS_NewInt64(ctx, static_cast<int64_t>(status.presentedFrames)));
    JS_SetPropertyStr(ctx, result, "droppedFrames", JS_NewInt64(ctx, static_cast<int64_t>(status.droppedFrames)));
    if (!status.errorCategory.empty()) JS_SetPropertyStr(ctx, result, "errorCategory", JS_NewString(ctx, status.errorCategory.c_str()));
    return result;
}

void VideoBridge::getFalconSurfaceCapabilities(JQUTIL_NS::JQFunctionInfo& info) {
    auto status = FalconVideoSurfaceHost::instance().status();
    JSValue result = falconSurfaceStatusObject(info.GetContext(), status);
    JS_SetPropertyStr(info.GetContext(), result, "rga", JS_NewBool(info.GetContext(), status.rga));
    info.GetReturnValue().Set(result);
}

void VideoBridge::attachFalconSurface(JQUTIL_NS::JQFunctionInfo& info) {
    JSContext* ctx = info.GetContext(); bool ok = false;
    FalconVideoSurfaceHost::instance().ensureJsHandler(ctx);
    if (info.Length()) {
        const bool objectForm = JS_IsObject(info[0]);
        uint32_t generation = static_cast<uint32_t>(std::max(0, objectForm ? jsObjectInt(ctx, info[0], "generation") : 0));
        std::string token = objectForm ? jsObjectString(ctx, info[0], "hostToken") : std::string();
        int width = objectForm ? jsObjectInt(ctx, info[0], "width") : 0;
        int height = objectForm ? jsObjectInt(ctx, info[0], "height") : 0;
        if (JS_IsString(info[0])) { const char* raw = JS_ToCString(ctx, info[0]); char parsedToken[160] = {}; unsigned parsedGeneration = 0; if (raw && std::sscanf(raw, "v1:%u:%159[^:]:%d:%d", &parsedGeneration, parsedToken, &width, &height) == 4) { generation = parsedGeneration; token = parsedToken; } if (raw) JS_FreeCString(ctx, raw); }
        int32_t scalar = 0;
        const int base = objectForm ? 1 : 0;
        if (!generation && info.Length() > static_cast<size_t>(base) && JS_ToInt32(ctx, &scalar, info[base]) == 0) generation = static_cast<uint32_t>(std::max(0, scalar));
        if (token.empty() && info.Length() > static_cast<size_t>(base + 1)) { const char* raw = JS_ToCString(ctx, info[base + 1]); if (raw) { token = raw; JS_FreeCString(ctx, raw); } }
        if (width < 2 && info.Length() > static_cast<size_t>(base + 2) && JS_ToInt32(ctx, &scalar, info[base + 2]) == 0) width = scalar;
        if (height < 2 && info.Length() > static_cast<size_t>(base + 3) && JS_ToInt32(ctx, &scalar, info[base + 3]) == 0) height = scalar;
        ok = FalconVideoSurfaceHost::instance().attach(generation, token, width, height);
        if (ok) {
            std::lock_guard<std::mutex> lock(rgbMutex_);
            rgbGeneration_ = generation; rgbWidth_ = width; rgbHeight_ = height; rgbStride_ = width * 4;
            rgbBound_ = true; rgbInlineMode_ = true;
        }
    }
    JSValue result = falconSurfaceStatusObject(ctx, FalconVideoSurfaceHost::instance().status());
    JS_SetPropertyStr(ctx, result, "ok", JS_NewBool(ctx, ok));
    JS_SetPropertyStr(ctx, result, "attachOk", JS_NewString(ctx, ok ? "1" : "0"));
    info.GetReturnValue().Set(result);
}

void VideoBridge::getFalconSurfaceStatus(JQUTIL_NS::JQFunctionInfo& info) {
    const auto status = FalconVideoSurfaceHost::instance().status();
    if (info.Length() && JS_IsString(info[0])) {
        std::string wire = falconSurfaceStatusWire(status);
        wire += "|" + std::to_string(rgbPullRunning_.load() ? 1 : 0)
             + "|" + std::to_string(rgbPullSinkFound_.load() ? 1 : 0)
             + "|" + std::to_string(rgbPulledSamples_.load())
             + "|" + std::to_string(rgbMappedFrames_.load())
             + "|" + std::to_string(status.viewWidth)
             + "|" + std::to_string(status.viewHeight)
             + "|" + std::to_string(status.sampledNonBlack)
             + "|" + std::to_string(status.sampledOpaque)
             + "|" + status.candidateDimensions
             + "|" + std::to_string(status.viewHasBitmap ? 1 : 0)
             + "|" + std::to_string(status.viewDrawn ? 1 : 0);
        info.GetReturnValue().Set(JS_NewString(info.GetContext(), wire.c_str()));
        return;
    }
    JSValue result = falconSurfaceStatusObject(info.GetContext(), status);
    JS_SetPropertyStr(info.GetContext(), result, "pullRunning", JS_NewBool(info.GetContext(), rgbPullRunning_.load()));
    JS_SetPropertyStr(info.GetContext(), result, "sinkFound", JS_NewBool(info.GetContext(), rgbPullSinkFound_.load()));
    JS_SetPropertyStr(info.GetContext(), result, "pulledSamples", JS_NewInt64(info.GetContext(), static_cast<int64_t>(rgbPulledSamples_.load())));
    JS_SetPropertyStr(info.GetContext(), result, "mappedFrames", JS_NewInt64(info.GetContext(), static_cast<int64_t>(rgbMappedFrames_.load())));
    info.GetReturnValue().Set(result);
}

void VideoBridge::pumpFalconSurface(JQUTIL_NS::JQFunctionInfo& info) {
    JSContext* ctx = info.GetContext();
    uint32_t generation = 0;
    std::string token;
    if (info.Length()) {
        const bool objectForm = JS_IsObject(info[0]);
        generation = static_cast<uint32_t>(std::max(0, objectForm ? jsObjectInt(ctx, info[0], "generation") : 0));
        token = objectForm ? jsObjectString(ctx, info[0], "hostToken") : std::string();
        if (JS_IsString(info[0])) {
            const char* raw = JS_ToCString(ctx, info[0]);
            char parsedToken[160] = {};
            unsigned parsedGeneration = 0;
            if (raw && std::sscanf(raw, "v1:%u:%159[^:]", &parsedGeneration, parsedToken) == 2) {
                generation = parsedGeneration;
                token = parsedToken;
            }
            if (raw) JS_FreeCString(ctx, raw);
        }
    }
    info.GetReturnValue().Set(JS_NewBool(ctx, FalconVideoSurfaceHost::instance().pump(generation, token)));
}

void VideoBridge::updateFalconSurface(JQUTIL_NS::JQFunctionInfo& info) {
    JSContext* ctx = info.GetContext(); bool ok = false;
    if (info.Length()) {
        const bool objectForm = JS_IsObject(info[0]);
        uint32_t generation = static_cast<uint32_t>(std::max(0, objectForm ? jsObjectInt(ctx, info[0], "generation") : 0));
        std::string token = objectForm ? jsObjectString(ctx, info[0], "hostToken") : std::string();
        int width = objectForm ? jsObjectInt(ctx, info[0], "width") : 0; int height = objectForm ? jsObjectInt(ctx, info[0], "height") : 0; int32_t scalar = 0;
        int stringVisible = 1;
        if (JS_IsString(info[0])) { const char* raw = JS_ToCString(ctx, info[0]); char parsedToken[160] = {}; unsigned parsedGeneration = 0; if (raw && std::sscanf(raw, "v1:%u:%159[^:]:%d:%d:%d", &parsedGeneration, parsedToken, &width, &height, &stringVisible) == 5) { generation = parsedGeneration; token = parsedToken; } if (raw) JS_FreeCString(ctx, raw); }
        const int base = objectForm ? 1 : 0;
        if (!generation && info.Length() > static_cast<size_t>(base) && JS_ToInt32(ctx, &scalar, info[base]) == 0) generation = static_cast<uint32_t>(std::max(0, scalar));
        if (token.empty() && info.Length() > static_cast<size_t>(base + 1)) { const char* raw = JS_ToCString(ctx, info[base + 1]); if (raw) { token = raw; JS_FreeCString(ctx, raw); } }
        if (width < 2 && info.Length() > static_cast<size_t>(base + 2) && JS_ToInt32(ctx, &scalar, info[base + 2]) == 0) width = scalar;
        if (height < 2 && info.Length() > static_cast<size_t>(base + 3) && JS_ToInt32(ctx, &scalar, info[base + 3]) == 0) height = scalar;
        JSValue visibleValue = objectForm ? JS_GetPropertyStr(ctx, info[0], "visible") : JS_UNDEFINED;
        bool visible = JS_IsUndefined(visibleValue) || JS_ToBool(ctx, visibleValue) == 1;
        if (JS_IsString(info[0])) visible = stringVisible != 0;
        if (!objectForm && info.Length() > static_cast<size_t>(base + 4)) visible = JS_ToBool(ctx, info[base + 4]) == 1;
        if (objectForm) JS_FreeValue(ctx, visibleValue);
        ok = FalconVideoSurfaceHost::instance().update(generation, token, width, height, visible);
        if (ok) { std::lock_guard<std::mutex> lock(rgbMutex_); rgbWidth_ = width; rgbHeight_ = height; rgbStride_ = width * 4; }
    }
    info.GetReturnValue().Set(JS_NewBool(ctx, ok));
}

void VideoBridge::detachFalconSurface(JQUTIL_NS::JQFunctionInfo& info) {
    JSContext* ctx = info.GetContext(); bool ok = false;
    if (info.Length()) {
        const bool objectForm = JS_IsObject(info[0]);
        uint32_t generation = static_cast<uint32_t>(std::max(0, objectForm ? jsObjectInt(ctx, info[0], "generation") : 0));
        std::string token = objectForm ? jsObjectString(ctx, info[0], "hostToken") : std::string(); int32_t scalar = 0; const int base = objectForm ? 1 : 0;
        if (JS_IsString(info[0])) { const char* raw = JS_ToCString(ctx, info[0]); char parsedToken[160] = {}; unsigned parsedGeneration = 0; if (raw && std::sscanf(raw, "v1:%u:%159[^:]", &parsedGeneration, parsedToken) == 2) { generation = parsedGeneration; token = parsedToken; } if (raw) JS_FreeCString(ctx, raw); }
        if (!generation && info.Length() > static_cast<size_t>(base) && JS_ToInt32(ctx, &scalar, info[base]) == 0) generation = static_cast<uint32_t>(std::max(0, scalar));
        if (token.empty() && info.Length() > static_cast<size_t>(base + 1)) { const char* raw = JS_ToCString(ctx, info[base + 1]); if (raw) { token = raw; JS_FreeCString(ctx, raw); } }
        ok = FalconVideoSurfaceHost::instance().detach(generation, token);
        if (ok) { std::lock_guard<std::mutex> lock(rgbMutex_); rgbBound_ = false; rgbInlineMode_ = false; }
    }
    info.GetReturnValue().Set(JS_NewBool(ctx, ok));
}

// ---------------------------------------------------------
// Module Registration
// ---------------------------------------------------------

JSValue VideoBridge::CreateClass(JQUTIL_NS::JQModuleEnv* env) {
    FalconVideoSurfaceHost::instance().setJsHandler(env->jsHandler());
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
    tpl->SetProtoMethod("setRenderRect", &VideoBridge::setRenderRect);
    tpl->SetProtoMethod("getRenderGeometry", &VideoBridge::getRenderGeometry);
    tpl->SetProtoMethod("setPlaybackRate", &VideoBridge::setPlaybackRate);
    tpl->SetProtoMethod("setSourceInfo", &VideoBridge::setSourceInfo);
    tpl->SetProtoMethod("getInfo",  &VideoBridge::getInfo);
    tpl->SetProtoMethod("getState", &VideoBridge::getState);
    tpl->SetProtoMethod("getProxyUrl", &VideoBridge::getProxyUrl);
    tpl->SetProtoMethod("getAudioProxyUrl", &VideoBridge::getAudioProxyUrl);
    tpl->SetProtoMethod("pollMediaKeys", &VideoBridge::pollMediaKeys);
    tpl->SetProtoMethod("startHoleTouch", &VideoBridge::startHoleTouch);
    tpl->SetProtoMethod("stopHoleTouch", &VideoBridge::stopHoleTouch);
    tpl->SetProtoMethod("pollHoleTouches", &VideoBridge::pollHoleTouches);
    tpl->SetProtoMethod("configureDanmakuOverlay", &VideoBridge::configureDanmakuOverlay);
    tpl->SetProtoMethod("renderDanmakuFrame", &VideoBridge::renderDanmakuFrame);
    tpl->SetProtoMethod("clearDanmakuOverlay", &VideoBridge::clearDanmakuOverlay);
    tpl->SetProtoMethod("setRenderViewport", &VideoBridge::setRenderViewport);
    tpl->SetProtoMethod("getSurfaceCapabilities", &VideoBridge::getSurfaceCapabilities);
    tpl->SetProtoMethod("openSurface", &VideoBridge::openSurface);
    tpl->SetProtoMethod("updateSurface", &VideoBridge::updateSurface);
    tpl->SetProtoMethod("suspendSurface", &VideoBridge::suspendSurface);
    tpl->SetProtoMethod("resumeSurface", &VideoBridge::resumeSurface);
    tpl->SetProtoMethod("pollSurfaceEvents", &VideoBridge::pollSurfaceEvents);
    tpl->SetProtoMethod("closeSurface", &VideoBridge::closeSurface);
    tpl->SetProtoMethod("bindRgbSurface", &VideoBridge::bindRgbSurface);
    tpl->SetProtoMethod("ackRgbFrame", &VideoBridge::ackRgbFrame);
    tpl->SetProtoMethod("unbindRgbSurface", &VideoBridge::unbindRgbSurface);
    tpl->SetProtoMethod("switchSurfaceMode", &VideoBridge::switchSurfaceMode);
    tpl->SetProtoMethod("getSurfaceStatus", &VideoBridge::getSurfaceStatus);
    tpl->SetProtoMethod("getFalconSurfaceCapabilities", &VideoBridge::getFalconSurfaceCapabilities);
    tpl->SetProtoMethod("attachFalconSurface", &VideoBridge::attachFalconSurface);
    tpl->SetProtoMethod("getFalconSurfaceStatus", &VideoBridge::getFalconSurfaceStatus);
    tpl->SetProtoMethod("pumpFalconSurface", &VideoBridge::pumpFalconSurface);
    tpl->SetProtoMethod("updateFalconSurface", &VideoBridge::updateFalconSurface);
    tpl->SetProtoMethod("detachFalconSurface", &VideoBridge::detachFalconSurface);
    tpl->InstanceTemplate()->Set("onRgbFrame", &VideoBridge::onRgbFrame);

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

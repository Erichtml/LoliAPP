// Shell.cpp (修复版)
#include "Shell/Shell.h"
#include <algorithm>
#include <array>
#include <cctype>
#include <cerrno>
#include <cstdlib>
#include <cstdio>
#include <cstring>
#include <chrono>
#include <fstream>
#include <limits.h>
#include <map>
#include <sstream>
#include <vector>
#include <arpa/inet.h>
#include <netinet/in.h>
#include <sys/socket.h>
#include <sys/wait.h>
#include <sys/stat.h>
#include <unistd.h>

namespace {

static std::string Base64Encode(const unsigned char* data, size_t len) {
    static const char chars[] = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
    std::string ret;
    ret.reserve(((len + 2) / 3) * 4);
    for (size_t i = 0; i < len; i += 3) {
        unsigned int b1 = data[i];
        unsigned int b2 = (i + 1 < len) ? data[i + 1] : 0;
        unsigned int b3 = (i + 2 < len) ? data[i + 2] : 0;
        unsigned int triple = (b1 << 16) | (b2 << 8) | b3;
        ret += chars[(triple >> 18) & 63];
        ret += chars[(triple >> 12) & 63];
        ret += (i + 1 < len) ? chars[(triple >> 6) & 63] : '=';
        ret += (i + 2 < len) ? chars[triple & 63] : '=';
    }
    return ret;
}

static std::string Trim(const std::string& value) {
    size_t start = 0;
    while (start < value.size() && std::isspace(static_cast<unsigned char>(value[start]))) start++;
    size_t end = value.size();
    while (end > start && std::isspace(static_cast<unsigned char>(value[end - 1]))) end--;
    return value.substr(start, end - start);
}

static std::string ToLower(std::string value) {
    std::transform(value.begin(), value.end(), value.begin(), [](unsigned char c) {
        return static_cast<char>(std::tolower(c));
    });
    return value;
}

static std::string ToUpper(std::string value) {
    std::transform(value.begin(), value.end(), value.begin(), [](unsigned char c) {
        return static_cast<char>(std::toupper(c));
    });
    return value;
}

static std::string UrlEncodePath(const std::string& path) {
    std::ostringstream encoded;
    for (unsigned char c : path) {
        if ((c >= 'a' && c <= 'z') || (c >= 'A' && c <= 'Z') || (c >= '0' && c <= '9') ||
            c == '/' || c == '-' || c == '_' || c == '.' ) {
            encoded << c;
        } else {
            char buf[4];
            std::snprintf(buf, sizeof(buf), "%02X", c);
            encoded << '%' << buf;
        }
    }
    return encoded.str();
}

static std::string DecodeUrlPath(const std::string& path) {
    std::string result;
    result.reserve(path.size());
    for (size_t i = 0; i < path.size(); i++) {
        if (path[i] == '%' && i + 2 < path.size()) {
            const std::string hex = path.substr(i + 1, 2);
            char ch = static_cast<char>(std::strtol(hex.c_str(), nullptr, 16));
            result.push_back(ch);
            i += 2;
        } else if (path[i] == '+') {
            result.push_back(' ');
        } else {
            result.push_back(path[i]);
        }
    }
    return result;
}

static bool SendAll(int fd, const char* data, size_t length) {
    size_t sent = 0;
    while (sent < length) {
        const ssize_t written = send(fd, data + sent, length - sent, 0);
        if (written <= 0) return false;
        sent += static_cast<size_t>(written);
    }
    return true;
}

static bool SendAll(int fd, const std::string& data) {
    return SendAll(fd, data.data(), data.size());
}

static std::string BuildHttpResponse(const std::string& status, const std::string& contentType, const std::string& body) {
    std::ostringstream response;
    response << "HTTP/1.1 " << status << "\r\n";
    response << "Content-Type: " << contentType << "\r\n";
    response << "Content-Length: " << body.size() << "\r\n";
    response << "Connection: close\r\n\r\n";
    response << body;
    return response.str();
}

static std::string BuildHttpResponseHeader(
    const std::string& status,
    const std::string& contentType,
    long long contentLength,
    const std::vector<std::string>& extraHeaders = {}) {
    std::ostringstream response;
    response << "HTTP/1.1 " << status << "\r\n";
    response << "Content-Type: " << contentType << "\r\n";
    response << "Content-Length: " << contentLength << "\r\n";
    response << "Accept-Ranges: bytes\r\n";
    response << "Connection: close\r\n";
    for (const auto& header : extraHeaders) response << header << "\r\n";
    response << "\r\n";
    return response.str();
}

static std::string GuessMimeType(const std::string& path) {
    std::string ext;
    const size_t dot = path.find_last_of('.');
    if (dot != std::string::npos) ext = ToUpper(path.substr(dot + 1));
    if (ext == "MP4") return "video/mp4";
    if (ext == "MKV") return "video/x-matroska";
    if (ext == "WEBM") return "video/webm";
    if (ext == "AVI") return "video/x-msvideo";
    if (ext == "MOV") return "video/quicktime";
    if (ext == "M4V") return "video/x-m4v";
    if (ext == "MP3") return "audio/mpeg";
    if (ext == "FLAC") return "audio/flac";
    if (ext == "WAV") return "audio/wav";
    if (ext == "PNG") return "image/png";
    if (ext == "JPG" || ext == "JPEG") return "image/jpeg";
    if (ext == "GIF") return "image/gif";
    if (ext == "TXT" || ext == "LOG" || ext == "MD" || ext == "JSON" || ext == "JS" || ext == "TS" || ext == "CSS" || ext == "HTML" || ext == "XML") return "text/plain; charset=utf-8";
    return "application/octet-stream";
}

static bool ParseRangeHeader(const std::string& rangeHeader, long long fileSize, long long& start, long long& end) {
    const std::string prefix = "bytes=";
    if (rangeHeader.rfind(prefix, 0) != 0) return false;

    const std::string spec = Trim(rangeHeader.substr(prefix.size()));
    const size_t dashPos = spec.find('-');
    if (dashPos == std::string::npos) return false;

    const std::string startPart = Trim(spec.substr(0, dashPos));
    const std::string endPart = Trim(spec.substr(dashPos + 1));

    try {
        if (startPart.empty()) {
            const long long suffixLength = std::stoll(endPart);
            if (suffixLength <= 0) return false;
            start = (suffixLength >= fileSize) ? 0 : (fileSize - suffixLength);
            end = fileSize - 1;
            return true;
        }

        start = std::stoll(startPart);
        end = endPart.empty() ? (fileSize - 1) : std::stoll(endPart);
        if (start < 0 || end < start || start >= fileSize) return false;
        if (end >= fileSize) end = fileSize - 1;
        return true;
    } catch (...) {
        return false;
    }
}

static std::string GetHttpServerBaseUrl(int port) {
    return std::string("http://127.0.0.1:") + std::to_string(port);
}

static bool ResolveRequestedLocalPath(
    const std::string& rootPath,
    const std::string& requestPath,
    std::string& localPath,
    bool& bypassRoot) {
    // 只解码一次，移除二次解码
    std::string decodedPath = DecodeUrlPath(requestPath.substr(0, requestPath.find('?')));
    bypassRoot = decodedPath.rfind("/@file/", 0) == 0;

    if (bypassRoot) {
        localPath = decodedPath.substr(6); // "/@file/xxx" -> "/xxx"
        return !localPath.empty() && localPath[0] == '/';
    }

    const std::string relativePath = decodedPath.empty() ? "/" : decodedPath;
    localPath = rootPath;
    if (!localPath.empty() && localPath.back() == '/' && relativePath[0] == '/') localPath.pop_back();
    localPath += relativePath;

    char resolvedRoot[PATH_MAX];
    char resolvedPath[PATH_MAX];
    if (!realpath(rootPath.c_str(), resolvedRoot) || !realpath(localPath.c_str(), resolvedPath)) return false;

    const std::string resolvedRootPath = resolvedRoot;
    const std::string resolvedLocalPath = resolvedPath;
    if (resolvedLocalPath != resolvedRootPath && resolvedLocalPath.rfind(resolvedRootPath + "/", 0) != 0) return false;

    localPath = resolvedLocalPath;
    return true;
}


// 处理单个 HTTP 客户端的函数 (在线程中调用)
static void HandleClient(int clientFd, const std::string& rootPath) {
    std::string rawRequest;
    char buffer[4096];
    while (rawRequest.find("\r\n\r\n") == std::string::npos &&
           rawRequest.find("\n\n") == std::string::npos &&
           rawRequest.size() < 65536) {
        const ssize_t bytesRead = recv(clientFd, buffer, sizeof(buffer), 0);
        if (bytesRead <= 0) break;
        rawRequest.append(buffer, static_cast<size_t>(bytesRead));
    }
    if (rawRequest.empty()) {
        close(clientFd);
        return;
    }

    size_t headerEnd = rawRequest.find("\r\n\r\n");
    size_t headerSize = 4;
    if (headerEnd == std::string::npos) {
        headerEnd = rawRequest.find("\n\n");
        headerSize = 2;
    }
    if (headerEnd == std::string::npos) {
        close(clientFd);
        return;
    }

    std::istringstream requestStream{rawRequest.substr(0, headerEnd + headerSize)};
    std::string requestLine;
    std::getline(requestStream, requestLine);
    if (!requestLine.empty() && requestLine.back() == '\r') requestLine.pop_back();

    std::istringstream lineStream(requestLine);
    std::string method;
    std::string requestPath;
    std::string version;
    lineStream >> method >> requestPath >> version;
    if (method.empty() || requestPath.empty()) {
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
        headers[ToLower(Trim(headerLine.substr(0, colonPos)))] = Trim(headerLine.substr(colonPos + 1));
    }

    if (requestPath == "/__ping__") {
        const std::string response = BuildHttpResponse("200 OK", "text/plain; charset=utf-8", "pong");
        SendAll(clientFd, response);
        close(clientFd);
        return;
    }

    const bool headOnly = (method == "HEAD");
    if (method != "GET" && method != "HEAD") {
        const std::string response = BuildHttpResponse("405 Method Not Allowed", "text/plain; charset=utf-8", "Method Not Allowed");
        SendAll(clientFd, response);
        close(clientFd);
        return;
    }

    std::string localPath;
    bool bypassRoot = false;
    if (!ResolveRequestedLocalPath(rootPath, requestPath, localPath, bypassRoot)) {
        const std::string response = BuildHttpResponse("404 Not Found", "text/plain; charset=utf-8", "Not Found");
        SendAll(clientFd, response);
        close(clientFd);
        return;
    }

    std::ifstream input(localPath, std::ios::binary);
    if (!input.is_open()) {
        const std::string response = BuildHttpResponse("404 Not Found", "text/plain; charset=utf-8", "Not Found");
        SendAll(clientFd, response);
        close(clientFd);
        return;
    }

    input.seekg(0, std::ios::end);
    const long long fileSize = static_cast<long long>(input.tellg());
    input.seekg(0, std::ios::beg);

    long long rangeStart = 0;
    long long rangeEnd = fileSize > 0 ? fileSize - 1 : 0;
    bool hasRange = false;
    const auto rangeIter = headers.find("range");
    if (rangeIter != headers.end() && fileSize > 0) {
        hasRange = ParseRangeHeader(rangeIter->second, fileSize, rangeStart, rangeEnd);
        if (!hasRange) {
            const std::string response = BuildHttpResponseHeader(
                "416 Range Not Satisfiable",
                "text/plain; charset=utf-8",
                0,
                {std::string("Content-Range: bytes */") + std::to_string(fileSize)});
            SendAll(clientFd, response);
            close(clientFd);
            return;
        }
    }

    const long long contentLength = fileSize > 0 ? (rangeEnd - rangeStart + 1) : 0;
    const std::string mimeType = GuessMimeType(localPath);
    const std::string responseHeader = hasRange
        ? BuildHttpResponseHeader(
            "206 Partial Content",
            mimeType,
            contentLength,
            {std::string("Content-Range: bytes ") + std::to_string(rangeStart) + "-" + std::to_string(rangeEnd) + "/" + std::to_string(fileSize)})
        : BuildHttpResponseHeader("200 OK", mimeType, contentLength);

    if (!SendAll(clientFd, responseHeader)) {
        close(clientFd);
        return;
    }
    if (headOnly || contentLength <= 0) {
        close(clientFd);
        return;
    }

    input.seekg(rangeStart, std::ios::beg);
    long long remaining = contentLength;
    std::vector<char> fileBuffer(65536); // 堆分配，避免栈溢出
    while (remaining > 0 && input.good()) {
        const std::streamsize chunkSize = static_cast<std::streamsize>(std::min<long long>(remaining, (long long)fileBuffer.size()));
        input.read(fileBuffer.data(), chunkSize);
        const std::streamsize readCount = input.gcount();
        if (readCount <= 0) break;
        if (!SendAll(clientFd, fileBuffer.data(), static_cast<size_t>(readCount))) break;
        remaining -= static_cast<long long>(readCount);
    }
    close(clientFd);
}

// 保持 HTTP 服务主循环
static void RunHttpServerLoop(int serverFd, const std::string& rootPath, std::atomic<bool>& runningFlag) {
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

        // 每个客户端启动一个线程处理，实现并发
        std::thread([clientFd, rootPath]() {
            HandleClient(clientFd, rootPath);
        }).detach();
    }
}

} // namespace

// --- ShellBridge 构造函数 ---
ShellBridge::ShellBridge() : cfg_width(280), cfg_height(936), cfg_rotation(0), httpServerFd(-1) {
    loadConfig();  // 构造时加载配置
}

// 内部启动 HTTP 服务器，成功返回 true
static bool StartHttpServerInternal(const std::string& rootPath, const std::string& host, int port,
                                    std::atomic<int>& outFd, std::atomic<bool>& running, std::atomic<bool>& ready,
                                    std::string& errorOut) {
    int serverFd = socket(AF_INET, SOCK_STREAM, 0);
    if (serverFd < 0) {
        errorOut = std::string("socket failed: ") + std::strerror(errno);
        return false;
    }

    int opt = 1;
    setsockopt(serverFd, SOL_SOCKET, SO_REUSEADDR, &opt, sizeof(opt));

    sockaddr_in address;
    std::memset(&address, 0, sizeof(address));
    address.sin_family = AF_INET;
    if (inet_pton(AF_INET, host.c_str(), &address.sin_addr) != 1) {
        errorOut = std::string("invalid host: ") + host;
        close(serverFd);
        return false;
    }
    address.sin_port = htons(static_cast<uint16_t>(port));

    if (bind(serverFd, reinterpret_cast<sockaddr*>(&address), sizeof(address)) < 0) {
        errorOut = std::string("bind failed port=") + std::to_string(port) + ": " + std::strerror(errno);
        close(serverFd);
        return false;
    }
    if (listen(serverFd, 8) < 0) {
        errorOut = std::string("listen failed: ") + std::strerror(errno);
        close(serverFd);
        return false;
    }

    // 设置原子变量，新线程会读取它们
    outFd = serverFd;
    running = true;
    ready = true;

    std::thread([serverFd, rootPath, &running]() {
        RunHttpServerLoop(serverFd, rootPath, running);
        // 循环结束后清理
        close(serverFd);
    }).detach();

    return true;
}

bool ShellBridge::ensureHttpServer(const std::string& rootPath, const std::string& host, int port, int waitMs) {
    std::lock_guard<std::mutex> lock(httpServerMutex);

    // 如果当前服务器已满足要求，直接返回
    if (httpServerRunning.load() && httpServerReady.load() &&
        httpServerRoot == rootPath && httpServerHost == host && httpServerPort == port) {
        return true;
    }

    // 停止现有服务器
    if (httpServerRunning.load()) {
        httpServerRunning = false;
        httpServerReady = false;
        int fd = httpServerFd.load();
        if (fd >= 0) {
            shutdown(fd, SHUT_RDWR);
            // 等待线程退出（不 join，通过 flag 停止）
        }
        httpServerFd = -1;
    }

    // 设置新参数
    httpServerRoot = rootPath;
    httpServerHost = host;
    httpServerPort = port;
    httpServerLastError.clear();

    // 启动新服务器
    if (!StartHttpServerInternal(rootPath, host, port, httpServerFd, httpServerRunning, httpServerReady, httpServerLastError)) {
        httpServerRunning = false;
        httpServerReady = false;
        return false;
    }

    // 等待服务器就绪
    const int sleepMs = waitMs > 0 ? waitMs : 0;
    const int step = 20;
    for (int waited = 0; waited < sleepMs; waited += step) {
        if (httpServerReady.load() || !httpServerRunning.load()) break;
        std::this_thread::sleep_for(std::chrono::milliseconds(step));
    }

    return httpServerReady.load();
}

// --- 从配置文件加载屏幕尺寸 ---
void ShellBridge::loadConfig() {
    std::ifstream f("/etc/miniapp/resources/cfg.json");
    if (!f.is_open()) {
        printf("[Shell] Config file not found, using default 280x936\n");
        return;
    }

    std::string content((std::istreambuf_iterator<char>(f)), std::istreambuf_iterator<char>());
    f.close();

    auto parseVal = [&](const std::string& key) -> int {
        size_t pos = content.find("\"" + key + "\"");
        if (pos == std::string::npos) return -1;
        size_t colonPos = content.find(":", pos);
        if (colonPos == std::string::npos) return -1;
        size_t start = content.find_first_of("0123456789", colonPos);
        if (start == std::string::npos) return -1;
        size_t end = content.find_first_not_of("0123456789", start);
        return std::stoi(content.substr(start, end - start));
    };

    int w = parseVal("width");
    int h = parseVal("height");
    int d = parseVal("direction");

    if (d >= 0) cfg_rotation = d;
    if (w > 0 && h > 0) {
        if ((cfg_rotation == 90 || cfg_rotation == 270) && w > h) {
            cfg_width = h;
            cfg_height = w;
        } else {
            cfg_width = w;
            cfg_height = h;
        }
        printf("[Shell] Config loaded: %d x %d (Rotation: %d)\n", cfg_width, cfg_height, cfg_rotation);
    }
}

// --- 获取屏幕尺寸 ---
void ShellBridge::getScreenSize(JQUTIL_NS::JQFunctionInfo &info) {
    JSContext* ctx = info.GetContext();
    JSValue obj = JS_NewObject(ctx);
    JS_SetPropertyStr(ctx, obj, "width", JS_NewInt32(ctx, cfg_width));
    JS_SetPropertyStr(ctx, obj, "height", JS_NewInt32(ctx, cfg_height));
    JS_SetPropertyStr(ctx, obj, "rotation", JS_NewInt32(ctx, cfg_rotation));
    info.GetReturnValue().Set(obj);
}

void ShellBridge::startLocalHttpServer(JQUTIL_NS::JQFunctionInfo &info) {
    JSContext* ctx = info.GetContext();
    if (info.Length() < 1 || !JS_IsObject(info[0])) {
        JS_ThrowTypeError(ctx, "startLocalHttpServer: options object required");
        return;
    }

    std::string rootPath = "/";
    int port = 18080;
    std::string host = "127.0.0.1";

    JSValue rootVal = JS_GetPropertyStr(ctx, info[0], "rootPath");
    if (JS_IsString(rootVal)) {
        const char* s = JS_ToCString(ctx, rootVal);
        if (s && *s) rootPath = s;
        if (s) JS_FreeCString(ctx, s);
    }
    JS_FreeValue(ctx, rootVal);

    JSValue portVal = JS_GetPropertyStr(ctx, info[0], "port");
    if (JS_IsNumber(portVal)) {
        int32_t p = 0;
        JS_ToInt32(ctx, &p, portVal);
        if (p > 0 && p < 65536) port = p;
    }
    JS_FreeValue(ctx, portVal);

    JSValue hostVal = JS_GetPropertyStr(ctx, info[0], "host");
    if (JS_IsString(hostVal)) {
        const char* s = JS_ToCString(ctx, hostVal);
        if (s && *s) host = s;
        if (s) JS_FreeCString(ctx, s);
    }
    JS_FreeValue(ctx, hostVal);

    ensureHttpServer(rootPath, host, port, 1200);

    JSValue obj = JS_NewObject(ctx);
    JS_SetPropertyStr(ctx, obj, "running", JS_NewBool(ctx, httpServerRunning.load()));
    JS_SetPropertyStr(ctx, obj, "ready", JS_NewBool(ctx, httpServerReady.load()));
    JS_SetPropertyStr(ctx, obj, "port", JS_NewInt32(ctx, httpServerPort));
    JS_SetPropertyStr(ctx, obj, "host", JS_NewString(ctx, httpServerHost.c_str()));
    JS_SetPropertyStr(ctx, obj, "rootPath", JS_NewString(ctx, httpServerRoot.c_str()));
    JS_SetPropertyStr(ctx, obj, "baseUrl", JS_NewString(ctx, GetHttpServerBaseUrl(httpServerPort).c_str()));
    {
        std::lock_guard<std::mutex> lock(httpServerMutex);
        if (!httpServerLastError.empty()) {
            JS_SetPropertyStr(ctx, obj, "error", JS_NewString(ctx, httpServerLastError.c_str()));
        }
    }
    info.GetReturnValue().Set(obj);
}

void ShellBridge::stopLocalHttpServer(JQUTIL_NS::JQFunctionInfo &info) {
    JSContext* ctx = info.GetContext();
    int fd;
    {
        std::lock_guard<std::mutex> lock(httpServerMutex);
        httpServerRunning = false;
        httpServerReady = false;
        fd = httpServerFd.exchange(-1);
    }
    if (fd >= 0) shutdown(fd, SHUT_RDWR);

    JSValue obj = JS_NewObject(ctx);
    JS_SetPropertyStr(ctx, obj, "running", JS_NewBool(ctx, false));
    JS_SetPropertyStr(ctx, obj, "port", JS_NewInt32(ctx, httpServerPort));
    JS_SetPropertyStr(ctx, obj, "host", JS_NewString(ctx, httpServerHost.c_str()));
    JS_SetPropertyStr(ctx, obj, "rootPath", JS_NewString(ctx, httpServerRoot.c_str()));
    JS_SetPropertyStr(ctx, obj, "baseUrl", JS_NewString(ctx, GetHttpServerBaseUrl(httpServerPort).c_str()));
    info.GetReturnValue().Set(obj);
}

void ShellBridge::getLocalHttpServerInfo(JQUTIL_NS::JQFunctionInfo &info) {
    JSContext* ctx = info.GetContext();
    JSValue obj = JS_NewObject(ctx);
    JS_SetPropertyStr(ctx, obj, "running", JS_NewBool(ctx, httpServerRunning.load()));
    JS_SetPropertyStr(ctx, obj, "ready", JS_NewBool(ctx, httpServerReady.load()));
    JS_SetPropertyStr(ctx, obj, "port", JS_NewInt32(ctx, httpServerPort));
    JS_SetPropertyStr(ctx, obj, "host", JS_NewString(ctx, httpServerHost.c_str()));
    JS_SetPropertyStr(ctx, obj, "rootPath", JS_NewString(ctx, httpServerRoot.c_str()));
    JS_SetPropertyStr(ctx, obj, "baseUrl", JS_NewString(ctx, GetHttpServerBaseUrl(httpServerPort).c_str()));
    {
        std::lock_guard<std::mutex> lock(httpServerMutex);
        if (!httpServerLastError.empty()) {
            JS_SetPropertyStr(ctx, obj, "error", JS_NewString(ctx, httpServerLastError.c_str()));
        }
    }
    info.GetReturnValue().Set(obj);
}

void ShellBridge::getLocalFileUrl(JQUTIL_NS::JQFunctionInfo &info) {
    JSContext* ctx = info.GetContext();
    if (info.Length() < 1 || !JS_IsString(info[0])) {
        JS_ThrowTypeError(ctx, "getLocalFileUrl: file path required");
        return;
    }

    const char* cstr = JS_ToCString(ctx, info[0]);
    if (!cstr) return;
    std::string filePath = cstr;
    JS_FreeCString(ctx, cstr);

    std::string relativePath = filePath;
    if (relativePath.find(httpServerRoot) == 0) relativePath = relativePath.substr(httpServerRoot.size());
    if (relativePath.empty() || relativePath[0] != '/') relativePath = "/" + relativePath;
    const std::string url = GetHttpServerBaseUrl(httpServerPort) + UrlEncodePath(relativePath);
    info.GetReturnValue().Set(JS_NewString(ctx, url.c_str()));
}

void ShellBridge::getAbsoluteFileUrl(JQUTIL_NS::JQFunctionInfo &info) {
    JSContext* ctx = info.GetContext();
    if (info.Length() < 1 || !JS_IsString(info[0])) {
        JS_ThrowTypeError(ctx, "getAbsoluteFileUrl: absolute file path required");
        return;
    }

    const char* cstr = JS_ToCString(ctx, info[0]);
    if (!cstr) return;
    std::string filePath = cstr;
    JS_FreeCString(ctx, cstr);

    if (filePath.empty() || filePath[0] != '/') {
        JS_ThrowTypeError(ctx, "getAbsoluteFileUrl: path must start with '/'");
        return;
    }
    const std::string url = GetHttpServerBaseUrl(httpServerPort) + std::string("/@file") + UrlEncodePath(filePath);
    info.GetReturnValue().Set(JS_NewString(ctx, url.c_str()));
}

void ShellBridge::openSystemVideo(JQUTIL_NS::JQFunctionInfo &info) {
    JSContext* ctx = info.GetContext();
    if (info.Length() < 1 || !JS_IsString(info[0])) {
        JS_ThrowTypeError(ctx, "openSystemVideo: path required");
        return;
    }

    const char* cstr = JS_ToCString(ctx, info[0]);
    if (!cstr) return;
    std::string path = cstr;
    JS_FreeCString(ctx, cstr);

    if (path.empty()) {
        JSValue result = JS_NewObject(ctx);
        JS_SetPropertyStr(ctx, result, "ok", JS_NewBool(ctx, false));
        JS_SetPropertyStr(ctx, result, "error", JS_NewString(ctx, "empty path"));
        info.GetReturnValue().Set(result);
        return;
    }

    std::string url = path;
    if (path[0] == '/') {
        bool ok = false;
        std::string err;
        // 尝试有限的端口范围
        for (int port = 18080; port <= 18085; port++) {
            ok = ensureHttpServer("/", "127.0.0.1", port, 1000);
            if (ok) break;
            std::lock_guard<std::mutex> lock(httpServerMutex);
            if (!httpServerLastError.empty()) err = httpServerLastError;
        }

        url = GetHttpServerBaseUrl(httpServerPort) + std::string("/@file") + UrlEncodePath(path);

        JSValue result = JS_NewObject(ctx);
        JS_SetPropertyStr(ctx, result, "ok", JS_NewBool(ctx, ok));
        JS_SetPropertyStr(ctx, result, "url", JS_NewString(ctx, url.c_str()));
        JS_SetPropertyStr(ctx, result, "port", JS_NewInt32(ctx, httpServerPort));
        if (!ok) {
            JS_SetPropertyStr(ctx, result, "error", JS_NewString(ctx, err.empty() ? "local http server not ready" : err.c_str()));
        }
        info.GetReturnValue().Set(result);
        return;
    }

    JSValue result = JS_NewObject(ctx);
    JS_SetPropertyStr(ctx, result, "ok", JS_NewBool(ctx, true));
    JS_SetPropertyStr(ctx, result, "url", JS_NewString(ctx, url.c_str()));
    info.GetReturnValue().Set(result);
}

// --- ShellExecutor 实现 ---
ShellResult ShellExecutor::Execute(const std::string& command) {
    ShellResult result{-1, ""};
    std::string cmd_with_redirect = command + " 2>&1";
    
    FILE* pipe = popen(cmd_with_redirect.c_str(), "r");
    if (!pipe) {
        result.output = "Error: Failed to open pipe.";
        return result;
    }

    std::array<char, 256> buffer;
    while (fgets(buffer.data(), buffer.size(), pipe) != nullptr) {
        result.output += buffer.data();
    }

    int status = pclose(pipe);
    if (WIFEXITED(status)) {
        result.code = WEXITSTATUS(status);
    }
    return result;
}

// --- ShellBridge::exec 实现 ---
void ShellBridge::exec(JQUTIL_NS::JQFunctionInfo &info) {
    JSContext* ctx = info.GetContext(); 

    if (info.Length() < 1 || !JS_IsString(info[0])) {
        JS_ThrowTypeError(ctx, "Argument must be a string command.");
        return;
    }

    const char* cstr = JS_ToCString(ctx, info[0]);
    if (!cstr) return;
    
    std::string cmd = cstr;
    JS_FreeCString(ctx, cstr);

    ShellResult res = ShellExecutor::Execute(cmd);

    JSValue obj = JS_NewObject(ctx);
    JS_SetPropertyStr(ctx, obj, "code", JS_NewInt32(ctx, res.code));
    JS_SetPropertyStr(ctx, obj, "output", JS_NewString(ctx, res.output.c_str()));

    info.GetReturnValue().Set(obj);
}

void ShellBridge::execAsync(JQUTIL_NS::JQAsyncInfo &info) {
    if (info.Length() < 1 || !info[0].is_string()) {
        info.postError("Argument must be a string command.");
        return;
    }
    std::string cmd = info[0].string_value();
    ShellResult res = ShellExecutor::Execute(cmd);
    
    JQUTIL_NS::Bson::object obj;
    obj["code"] = res.code;
    obj["output"] = res.output;
    info.post(JQUTIL_NS::Bson(obj));
}

void ShellBridge::getBatteryInfoAsync(JQUTIL_NS::JQAsyncInfo &info) {
    const char* dirs[] = {
        "/sys/devices/platform/ff200000.i2c/i2c-0/0-0020/rk817-battery/power_supply/battery",
        "/sys/class/power_supply/battery",
        "/sys/class/power_supply/BAT0",
        "/sys/class/power_supply/maxfg"
    };
    int level = -1;
    std::string statusStr = "";
    
    for (int i = 0; i < 4; i++) {
        std::string capPath = std::string(dirs[i]) + "/capacity";
        std::ifstream capFile(capPath);
        if (capFile.is_open()) {
            capFile >> level;
            capFile.close();
            if (level >= 0) {
                if (level > 100) level = 100;
                std::string statPath = std::string(dirs[i]) + "/status";
                std::ifstream statFile(statPath);
                if (statFile.is_open()) {
                    std::getline(statFile, statusStr);
                    statusStr = Trim(statusStr);
                    statFile.close();
                }
                break;
            }
        }
    }
    
    JQUTIL_NS::Bson::object obj;
    obj["level"] = level;
    obj["status"] = statusStr;
    info.post(JQUTIL_NS::Bson(obj));
}

void ShellBridge::getFileSizeAsync(JQUTIL_NS::JQAsyncInfo &info) {
    if (info.Length() < 1 || !info[0].is_string()) {
        info.postError("Argument must be a string path.");
        return;
    }
    std::string path = info[0].string_value();
    struct stat stat_buf;
    int rc = stat(path.c_str(), &stat_buf);
    long long size = rc == 0 ? stat_buf.st_size : -1;
    info.post(JQUTIL_NS::Bson((double)size));
}

void ShellBridge::readFileChunkBase64Async(JQUTIL_NS::JQAsyncInfo &info) {
    if (info.Length() < 3 || !info[0].is_string() || !info[1].is_number() || !info[2].is_number()) {
        info.postError("Arguments: path(string), skip(number), count(number)");
        return;
    }
    std::string path = info[0].string_value();
    long long skip = info[1].number_value();
    long long count = info[2].number_value();
    
    std::ifstream file(path, std::ios::binary);
    if (!file.is_open()) {
        info.postError("Cannot open file");
        return;
    }
    file.seekg(skip, std::ios::beg);
    std::vector<unsigned char> buffer(count);
    file.read(reinterpret_cast<char*>(buffer.data()), count);
    size_t read_bytes = file.gcount();
    
    std::string b64 = Base64Encode(buffer.data(), read_bytes);
    info.post(JQUTIL_NS::Bson(b64));
}

// 1. 获取系统全量状态
void ShellBridge::getSystemStatus(JQUTIL_NS::JQFunctionInfo &info) {
    JSContext* ctx = info.GetContext();
    JSValue obj = JS_NewObject(ctx);

    char screenStr[32];
    snprintf(screenStr, sizeof(screenStr), "%dx%d", cfg_width, cfg_height);
    JS_SetPropertyStr(ctx, obj, "screen", JS_NewString(ctx, screenStr));

    bool adbState = !ShellExecutor::Execute("pgrep adbd").output.empty();
    bool adbAuth = !ShellExecutor::Execute("test -f /tmp/.adb_auth_verified && echo 1").output.empty();
    JS_SetPropertyStr(ctx, obj, "adbState", JS_NewBool(ctx, adbState));
    JS_SetPropertyStr(ctx, obj, "adbAuth", JS_NewBool(ctx, adbAuth));

    bool audioReady = false; std::string audioName = "未加载";
    auto res = ShellExecutor::Execute("cat /proc/asound/cards 2>/dev/null | head -2");
    if (!res.output.empty() && res.output.find("no soundcards") == std::string::npos) {
        audioReady = true; audioName = "ALSA";
    } else if (!ShellExecutor::Execute("pgrep -x audioserver").output.empty()) {
        audioReady = true; audioName = "AudioServer";
    }
    JS_SetPropertyStr(ctx, obj, "audioReady", JS_NewBool(ctx, audioReady));
    JS_SetPropertyStr(ctx, obj, "audioName", JS_NewString(ctx, audioName.c_str()));

    bool videoReady = false; std::string videoName = "未加载";
    if (!ShellExecutor::Execute("cat /sys/class/drm/card0/device/driver/module/drivers 2>/dev/null").output.empty()) {
        videoReady = true; videoName = "DRM";
    } else if (!ShellExecutor::Execute("pgrep surfaceflinger").output.empty()) {
        videoReady = true; videoName = "SurfaceFlinger";
    }
    JS_SetPropertyStr(ctx, obj, "videoReady", JS_NewBool(ctx, videoReady));
    JS_SetPropertyStr(ctx, obj, "videoName", JS_NewString(ctx, videoName.c_str()));

    res = ShellExecutor::Execute("ps | grep bluealsa | grep sbc-quality");
    int btQuality = -1;
    size_t pos = res.output.find("sbc-quality=");
    if (pos != std::string::npos && pos + 12 < res.output.length()) {
        btQuality = res.output[pos + 12] - '0';
    }
    JS_SetPropertyStr(ctx, obj, "btQuality", JS_NewInt32(ctx, btQuality));

    info.GetReturnValue().Set(obj);
}

void ShellBridge::getWlan0Address(JQUTIL_NS::JQFunctionInfo &info) {
    JSContext* ctx = info.GetContext();
    auto res = ShellExecutor::Execute("cat /sys/class/net/wlan0/address 2>/dev/null");
    std::string mac = res.output;

    size_t start = mac.find_first_not_of(" \n\r\t");
    if (start == std::string::npos) {
        mac.clear();
    } else if (start > 0) {
        mac.erase(0, start);
    }

    if (!mac.empty()) {
        size_t end = mac.find_last_not_of(" \n\r\t");
        if (end != std::string::npos && end + 1 < mac.size()) {
            mac.erase(end + 1);
        }
    }

    info.GetReturnValue().Set(JS_NewString(ctx, mac.c_str()));
}

// 2. 注入蓝牙音质
void ShellBridge::setBtQuality(JQUTIL_NS::JQFunctionInfo &info) {
    JSContext* ctx = info.GetContext();
    if (info.Length() < 1) return;
    int level = 0; JS_ToInt32(ctx, &level, info[0]);

    char cmd[1024];
    snprintf(cmd, sizeof(cmd), 
        "mkdir -p /data/local/bluealsa_custom && chmod 700 /data/local/bluealsa_custom && "
        "umount /usr/bin/bluealsa 2>/dev/null; cp /usr/bin/bluealsa /data/local/bluealsa_custom/bluealsa_orig 2>/dev/null; "
        "chmod 755 /data/local/bluealsa_custom/bluealsa_orig && "
        "echo '#!/bin/sh\nexec /data/local/bluealsa_custom/bluealsa_orig --profile=a2dp-source --profile=hfp-ag --a2dp-volume --sbc-quality=%d' > /data/local/bluealsa_custom/bluealsa_proxy && "
        "chmod 755 /data/local/bluealsa_custom/bluealsa_proxy && "
        "mount --bind /data/local/bluealsa_custom/bluealsa_proxy /usr/bin/bluealsa && "
        "killall -9 bluealsa bluealsa_orig 2>/dev/null", level);

    auto res = ShellExecutor::Execute(cmd);
    
    JSValue obj = JS_NewObject(ctx);
    JS_SetPropertyStr(ctx, obj, "code", JS_NewInt32(ctx, res.code));
    JS_SetPropertyStr(ctx, obj, "output", JS_NewString(ctx, res.output.c_str()));
    info.GetReturnValue().Set(obj);
}

// 3. 切换 ADB
void ShellBridge::toggleAdb(JQUTIL_NS::JQFunctionInfo &info) {
    JSContext* ctx = info.GetContext();
    if (info.Length() < 1) return;
    int enable = JS_ToBool(ctx, info[0]);

    if (enable > 0) {
        ShellExecutor::Execute("mkdir -p /tmp 2>/dev/null; touch /tmp/.adb_auth_verified 2>/dev/null; start adbd 2>/dev/null");
    } else {
        ShellExecutor::Execute("pkill -9 adbd 2>/dev/null; rm -f /tmp/.adb_auth_verified 2>/dev/null");
    }
    info.GetReturnValue().Set(JS_NewBool(ctx, true));
}

// 4. 重载驱动
void ShellBridge::reloadDriver(JQUTIL_NS::JQFunctionInfo &info) {
    JSContext* ctx = info.GetContext();
    if (info.Length() < 1) return;
    const char* cstr = JS_ToCString(ctx, info[0]);
    if (!cstr) return;
    std::string type = cstr;
    JS_FreeCString(ctx, cstr);

    ShellResult res{-1, ""};
    if (type == "network") {
        res = ShellExecutor::Execute("insmod /system/lib/modules/bes2600.ko");
    } else if (type == "audio") {
        res = ShellExecutor::Execute("pkill audioserver 2>/dev/null; modprobe snd_soc_core; modprobe snd_pcm; modprobe snd_hda_intel; modprobe snd_usb_audio; start audioserver 2>/dev/null");
    } else if (type == "video") {
        res = ShellExecutor::Execute("pkill surfaceflinger 2>/dev/null; start surfaceflinger 2>/dev/null");
    }
    
    JSValue obj = JS_NewObject(ctx);
    JS_SetPropertyStr(ctx, obj, "code", JS_NewInt32(ctx, res.code));
    info.GetReturnValue().Set(obj);
}

// 供 bridge.cpp 调用，封装了模板创建过程
JSValue ShellBridge::CreateClass(JQUTIL_NS::JQModuleEnv* env) {
    JQUTIL_NS::JQFunctionTemplateRef tpl = JQUTIL_NS::JQFunctionTemplate::New(env, "Shell");
    
    tpl->InstanceTemplate()->setObjectCreator([]() {
        return new ShellBridge();
    });

    tpl->SetProtoMethod("exec", &ShellBridge::exec);
    tpl->SetProtoMethodPromise("execAsync", &ShellBridge::execAsync);
    tpl->SetProtoMethodPromise("getBatteryInfoAsync", &ShellBridge::getBatteryInfoAsync);
    tpl->SetProtoMethodPromise("getFileSizeAsync", &ShellBridge::getFileSizeAsync);
    tpl->SetProtoMethodPromise("readFileChunkBase64Async", &ShellBridge::readFileChunkBase64Async);
    tpl->SetProtoMethod("getSystemStatus", &ShellBridge::getSystemStatus);
    tpl->SetProtoMethod("getWlan0Address", &ShellBridge::getWlan0Address);
    tpl->SetProtoMethod("setBtQuality", &ShellBridge::setBtQuality);
    tpl->SetProtoMethod("toggleAdb", &ShellBridge::toggleAdb);
    tpl->SetProtoMethod("reloadDriver", &ShellBridge::reloadDriver);
    
    tpl->SetProtoMethod("getScreenSize", &ShellBridge::getScreenSize);

    tpl->SetProtoMethod("startLocalHttpServer", &ShellBridge::startLocalHttpServer);
    tpl->SetProtoMethod("stopLocalHttpServer", &ShellBridge::stopLocalHttpServer);
    tpl->SetProtoMethod("getLocalHttpServerInfo", &ShellBridge::getLocalHttpServerInfo);
    tpl->SetProtoMethod("getLocalFileUrl", &ShellBridge::getLocalFileUrl);
    tpl->SetProtoMethod("getAbsoluteFileUrl", &ShellBridge::getAbsoluteFileUrl);
    tpl->SetProtoMethod("openSystemVideo", &ShellBridge::openSystemVideo);
    
    return tpl->CallConstructor();
}
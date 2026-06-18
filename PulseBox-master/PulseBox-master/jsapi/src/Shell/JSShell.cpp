#include "JSShell.hpp"
#include <Exceptions/AssertFailed.hpp>
#include <algorithm>
#include <cctype>
#include <cerrno>
#include <cstdio>
#include <cstdlib>
#include <cstring>
#include <fstream>
#include <limits.h>
#include <map>
#include <regex>
#include <sstream>
#include <stdexcept>
#include <string>
#include <sys/socket.h>
#include <sys/stat.h>
#include <sys/types.h>
#include <netinet/in.h>
#include <arpa/inet.h>
#include <unistd.h>
#include <thread>
#include <vector>

namespace {

static const std::string DIRECTORY_LOG_FILE = "/userdisk/Favorite/logs/directory-source.log";
static const std::string HTTP_SERVER_LOG_FILE = "/userdisk/Favorite/logs/http-server.log";

struct StreamCallbackContext {
    JSShell* shell = nullptr;
    std::string requestId;
    std::string buffer;
};

static std::string trim(const std::string& value)
{
    size_t start = 0;
    while (start < value.size() && std::isspace(static_cast<unsigned char>(value[start]))) {
        ++start;
    }
    size_t end = value.size();
    while (end > start && std::isspace(static_cast<unsigned char>(value[end - 1]))) {
        --end;
    }
    return value.substr(start, end - start);
}

static std::string toUpper(std::string value)
{
    std::transform(value.begin(), value.end(), value.begin(), [](unsigned char c) {
        return static_cast<char>(std::toupper(c));
    });
    return value;
}

static std::string toLower(std::string value)
{
    std::transform(value.begin(), value.end(), value.begin(), [](unsigned char c) {
        return static_cast<char>(std::tolower(c));
    });
    return value;
}

static size_t writeCallback(void* contents, size_t size, size_t nmemb, void* userp)
{
    ((std::string*)userp)->append((char*)contents, size * nmemb);
    return size * nmemb;
}

static HttpRequestOptions parseRequestOptions(const Bson& value)
{
    ASSERT(value.is_object());

    HttpRequestOptions options;
    const auto& obj = value.object_items();

    const auto methodIter = obj.find("method");
    if (methodIter != obj.end() && methodIter->second.is_string() && !methodIter->second.string_value().empty()) {
        options.method = toUpper(methodIter->second.string_value());
    }

    const auto urlIter = obj.find("url");
    ASSERT(urlIter != obj.end());
    ASSERT(urlIter->second.is_string());
    options.url = urlIter->second.string_value();

    const auto bodyIter = obj.find("body");
    if (bodyIter != obj.end() && bodyIter->second.is_string()) {
        options.body = bodyIter->second.string_value();
    }

    const auto headersIter = obj.find("headers");
    if (headersIter != obj.end()) {
        if (headersIter->second.is_array()) {
            for (const auto& item : headersIter->second.array_items()) {
                if (item.is_string()) {
                    options.headers.push_back(item.string_value());
                }
            }
        } else if (headersIter->second.is_object()) {
            for (const auto& item : headersIter->second.object_items()) {
                if (item.second.is_string()) {
                    options.headers.push_back(item.first + ": " + item.second.string_value());
                }
            }
        }
    }

    const auto timeoutIter = obj.find("timeout");
    if (timeoutIter != obj.end() && timeoutIter->second.is_number()) {
        options.timeout = timeoutIter->second.int_value();
    }

    const auto connectTimeoutIter = obj.find("connectTimeout");
    if (connectTimeoutIter != obj.end() && connectTimeoutIter->second.is_number()) {
        options.connectTimeout = connectTimeoutIter->second.int_value();
    }

    const auto followLocationIter = obj.find("followLocation");
    if (followLocationIter != obj.end() && followLocationIter->second.is_bool()) {
        options.followLocation = followLocationIter->second.bool_value();
    }

    const auto includeHeadersIter = obj.find("includeResponseHeaders");
    if (includeHeadersIter != obj.end() && includeHeadersIter->second.is_bool()) {
        options.includeResponseHeaders = includeHeadersIter->second.bool_value();
    }

    return options;
}

static void applyRequestOptions(CURL* curl, const HttpRequestOptions& options, std::string* responseData)
{
    curl_easy_setopt(curl, CURLOPT_URL, options.url.c_str());
    curl_easy_setopt(curl, CURLOPT_SSL_VERIFYPEER, 0L);
    curl_easy_setopt(curl, CURLOPT_SSL_VERIFYHOST, 0L);
    curl_easy_setopt(curl, CURLOPT_FOLLOWLOCATION, options.followLocation ? 1L : 0L);
    curl_easy_setopt(curl, CURLOPT_TIMEOUT, options.timeout > 0 ? options.timeout : 30L);
    curl_easy_setopt(curl, CURLOPT_CONNECTTIMEOUT, options.connectTimeout > 0 ? options.connectTimeout : 10L);
    curl_easy_setopt(curl, CURLOPT_WRITEFUNCTION, writeCallback);
    curl_easy_setopt(curl, CURLOPT_WRITEDATA, responseData);

    if (options.method == "POST") {
        curl_easy_setopt(curl, CURLOPT_POST, 1L);
    } else if (options.method != "GET") {
        curl_easy_setopt(curl, CURLOPT_CUSTOMREQUEST, options.method.c_str());
    }

    if (!options.body.empty()) {
        curl_easy_setopt(curl, CURLOPT_POSTFIELDS, options.body.c_str());
        curl_easy_setopt(curl, CURLOPT_POSTFIELDSIZE, options.body.size());
    }
}

static Bson performRequest(const HttpRequestOptions& options)
{
    CURL* curl = curl_easy_init();
    if (!curl) {
        throw std::runtime_error("curl init failed");
    }

    std::string responseData;
    struct curl_slist* headers = nullptr;
    for (const auto& header : options.headers) {
        headers = curl_slist_append(headers, header.c_str());
    }
    if (headers) {
        curl_easy_setopt(curl, CURLOPT_HTTPHEADER, headers);
    }

    applyRequestOptions(curl, options, &responseData);

    CURLcode res = curl_easy_perform(curl);
    long statusCode = 0;
    curl_easy_getinfo(curl, CURLINFO_RESPONSE_CODE, &statusCode);

    if (headers) {
        curl_slist_free_all(headers);
    }
    curl_easy_cleanup(curl);

    if (res != CURLE_OK) {
        throw std::runtime_error(curl_easy_strerror(res));
    }

    Bson::object result;
    result["status"] = static_cast<int>(statusCode);
    result["body"] = responseData;
    return result;
}

static FileWriteOptions parseWriteOptions(const Bson& value)
{
    ASSERT(value.is_object());
    const auto& obj = value.object_items();

    const auto pathIter = obj.find("path");
    ASSERT(pathIter != obj.end());
    ASSERT(pathIter->second.is_string());

    const auto contentIter = obj.find("content");
    ASSERT(contentIter != obj.end());
    ASSERT(contentIter->second.is_string());

    FileWriteOptions options;
    options.path = pathIter->second.string_value();
    options.content = contentIter->second.string_value();
    return options;
}

static std::string parentPathOf(const std::string& path)
{
    const size_t pos = path.find_last_of('/');
    if (pos == std::string::npos) {
        return "";
    }
    if (pos == 0) {
        return "/";
    }
    return path.substr(0, pos);
}

static bool ensureDirectoryExists(const std::string& path)
{
    if (path.empty()) {
        return true;
    }

    struct stat st;
    if (stat(path.c_str(), &st) == 0) {
        return S_ISDIR(st.st_mode);
    }

    const std::string parent = parentPathOf(path);
    if (!parent.empty() && parent != path) {
        if (!ensureDirectoryExists(parent)) {
            return false;
        }
    }

    return mkdir(path.c_str(), 0755) == 0 || errno == EEXIST;
}

static std::string readTextFile(const std::string& path)
{
    std::ifstream input(path, std::ios::binary);
    if (!input.is_open()) {
        throw std::runtime_error("failed to open file");
    }
    std::ostringstream buffer;
    buffer << input.rdbuf();
    return buffer.str();
}

static void writeTextFile(const std::string& path, const std::string& content)
{
    const std::string parent = parentPathOf(path);
    if (!parent.empty() && !ensureDirectoryExists(parent)) {
        throw std::runtime_error("failed to create parent directory");
    }

    std::ofstream output(path, std::ios::binary | std::ios::trunc);
    if (!output.is_open()) {
        throw std::runtime_error("failed to open file for writing");
    }
    output.write(content.data(), static_cast<std::streamsize>(content.size()));
    if (!output.good()) {
        throw std::runtime_error("failed to write file");
    }
}

static bool fileExistsAtPath(const std::string& path)
{
    struct stat st;
    return stat(path.c_str(), &st) == 0;
}

static void removeFileAtPath(const std::string& path)
{
    if (std::remove(path.c_str()) != 0 && errno != ENOENT) {
        throw std::runtime_error("failed to remove file");
    }
}

static size_t streamWriteCallback(void* contents, size_t size, size_t nmemb, void* userp)
{
    StreamCallbackContext* ctx = static_cast<StreamCallbackContext*>(userp);
    const size_t totalSize = size * nmemb;
    ctx->buffer.append(static_cast<const char*>(contents), totalSize);

    size_t pos = 0;
    while (true) {
        size_t newlinePos = ctx->buffer.find('\n', pos);
        if (newlinePos == std::string::npos) {
            break;
        }
        std::string line = ctx->buffer.substr(pos, newlinePos - pos);
        if (!line.empty() && line.back() == '\r') {
            line.pop_back();
        }
        Bson::object payload;
        payload["requestId"] = ctx->requestId;
        payload["line"] = line;
        ctx->shell->publish("httpStreamData", payload, JQ_PUBLISH_TYPE_ASYNC);
        pos = newlinePos + 1;
    }

    if (pos > 0) {
        ctx->buffer.erase(0, pos);
    }

    return totalSize;
}

static void appendDirectoryLog(const std::string& source, const std::string& dirPath, const std::string& output)
{
    const std::string parent = parentPathOf(DIRECTORY_LOG_FILE);
    if (!parent.empty()) {
        ensureDirectoryExists(parent);
    }

    std::ofstream logFile(DIRECTORY_LOG_FILE, std::ios::app);
    if (!logFile.is_open()) {
        return;
    }

    logFile << "[" << source << "] path=" << dirPath << "\n";
    logFile << output;
    if (output.empty() || output.back() != '\n') {
        logFile << "\n";
    }
    logFile << "----\n";
}

static void appendHttpServerLog(const std::string& message)
{
    const std::string parent = parentPathOf(HTTP_SERVER_LOG_FILE);
    if (!parent.empty()) {
        ensureDirectoryExists(parent);
    }

    std::ofstream logFile(HTTP_SERVER_LOG_FILE, std::ios::app);
    if (!logFile.is_open()) {
        return;
    }
    logFile << message << "\n";
}

static std::string urlEncodePath(const std::string& path)
{
    std::ostringstream encoded;
    for (unsigned char c : path) {
        if ((c >= 'a' && c <= 'z') || (c >= 'A' && c <= 'Z') || (c >= '0' && c <= '9') || c == '/' || c == '-' || c == '_' || c == '.' ) {
            encoded << c;
        } else {
            char buf[4];
            std::snprintf(buf, sizeof(buf), "%02X", c);
            encoded << '%' << buf;
        }
    }
    return encoded.str();
}

static std::string guessMimeType(const std::string& path)
{
    std::string ext;
    const size_t dot = path.find_last_of('.');
    if (dot != std::string::npos) {
        ext = toUpper(path.substr(dot + 1));
    }
    if (ext == "PNG") return "image/png";
    if (ext == "JPG" || ext == "JPEG") return "image/jpeg";
    if (ext == "GIF") return "image/gif";
    if (ext == "BMP") return "image/bmp";
    if (ext == "WEBP") return "image/webp";
    if (ext == "SVG") return "image/svg+xml";
    if (ext == "TXT" || ext == "LOG" || ext == "MD" || ext == "JSON" || ext == "JS" || ext == "TS" || ext == "CSS" || ext == "HTML" || ext == "XML") return "text/plain; charset=utf-8";
    return "application/octet-stream";
}

static std::string buildHttpResponse(const std::string& status, const std::string& contentType, const std::string& body)
{
    std::ostringstream response;
    response << "HTTP/1.1 " << status << "\r\n";
    response << "Content-Type: " << contentType << "\r\n";
    response << "Content-Length: " << body.size() << "\r\n";
    response << "Connection: close\r\n\r\n";
    response << body;
    return response.str();
}

static std::string buildHttpResponseHeader(
    const std::string& status,
    const std::string& contentType,
    long long contentLength,
    const std::vector<std::string>& extraHeaders = {})
{
    std::ostringstream response;
    response << "HTTP/1.1 " << status << "\r\n";
    response << "Content-Type: " << contentType << "\r\n";
    response << "Content-Length: " << contentLength << "\r\n";
    response << "Accept-Ranges: bytes\r\n";
    response << "Connection: close\r\n";
    for (const auto& header : extraHeaders) {
        response << header << "\r\n";
    }
    response << "\r\n";
    return response.str();
}

static std::string decodeUrlPath(const std::string& path)
{
    std::string result;
    for (size_t i = 0; i < path.size(); i += 1) {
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

static bool isDirectoryAtPath(const std::string& path)
{
    struct stat st;
    return stat(path.c_str(), &st) == 0 && S_ISDIR(st.st_mode);
}

static std::string escapeHtml(const std::string& value)
{
    std::string escaped;
    escaped.reserve(value.size());
    for (char ch : value) {
        switch (ch) {
            case '&': escaped += "&amp;"; break;
            case '<': escaped += "&lt;"; break;
            case '>': escaped += "&gt;"; break;
            case '"': escaped += "&quot;"; break;
            default: escaped.push_back(ch); break;
        }
    }
    return escaped;
}

static std::string buildDirectoryListingHtml(const std::string& requestPath, const Bson::array& entries)
{
    std::ostringstream html;
    html << "<!DOCTYPE html><html><head><meta charset=\"utf-8\"><title>Index of " << escapeHtml(requestPath) << "</title></head><body>";
    html << "<h1>Index of " << escapeHtml(requestPath) << "</h1><ul>";
    if (requestPath != "/") {
        std::string parent = requestPath;
        while (parent.size() > 1 && parent.back() == '/') {
            parent.pop_back();
        }
        const size_t slashPos = parent.find_last_of('/');
        parent = slashPos == std::string::npos || slashPos == 0 ? "/" : parent.substr(0, slashPos);
        html << "<li><a href=\"" << urlEncodePath(parent) << "\">..</a></li>";
    }
    for (const auto& entry : entries) {
        std::string childPath = requestPath;
        if (childPath.empty()) {
            childPath = "/";
        }
        if (childPath.back() != '/') {
            childPath += '/';
        }
        childPath += entry["name"].string_value();
        if (entry["type"].string_value() == "directory") {
            childPath += '/';
        }
        html << "<li><a href=\"" << urlEncodePath(childPath) << "\">" << escapeHtml(entry["name"].string_value());
        if (entry["type"].string_value() == "directory") {
            html << "/";
        }
        html << "</a></li>";
    }
    html << "</ul></body></html>";
    return html.str();
}

static bool sendAll(int fd, const char* data, size_t length)
{
    size_t sent = 0;
    while (sent < length) {
        const ssize_t written = send(fd, data + sent, length - sent, 0);
        if (written <= 0) {
            return false;
        }
        sent += static_cast<size_t>(written);
    }
    return true;
}

static bool sendAll(int fd, const std::string& data)
{
    return sendAll(fd, data.data(), data.size());
}

static bool parseRangeHeader(const std::string& rangeHeader, long long fileSize, long long& start, long long& end)
{
    const std::string prefix = "bytes=";
    if (rangeHeader.rfind(prefix, 0) != 0) {
        return false;
    }

    const std::string spec = trim(rangeHeader.substr(prefix.size()));
    const size_t dashPos = spec.find('-');
    if (dashPos == std::string::npos) {
        return false;
    }

    const std::string startPart = trim(spec.substr(0, dashPos));
    const std::string endPart = trim(spec.substr(dashPos + 1));

    try {
        if (startPart.empty()) {
            const long long suffixLength = std::stoll(endPart);
            if (suffixLength <= 0) {
                return false;
            }
            if (suffixLength >= fileSize) {
                start = 0;
            } else {
                start = fileSize - suffixLength;
            }
            end = fileSize - 1;
            return true;
        }

        start = std::stoll(startPart);
        end = endPart.empty() ? (fileSize - 1) : std::stoll(endPart);
        if (start < 0 || end < start || start >= fileSize) {
            return false;
        }
        if (end >= fileSize) {
            end = fileSize - 1;
        }
        return true;
    } catch (...) {
        return false;
    }
}

static std::string getHttpServerBaseUrl(int port)
{
    return std::string("http://127.0.0.1:") + std::to_string(port);
}

static bool resolveRequestedLocalPath(
    const std::string& rootPath,
    const std::string& requestPath,
    std::string& localPath,
    bool& bypassRoot)
{
    const std::string decodedPath = decodeUrlPath(requestPath.substr(0, requestPath.find('?')));
    bypassRoot = decodedPath.rfind("/@file/", 0) == 0;

    if (bypassRoot) {
        localPath = decodedPath.substr(6);
        return !localPath.empty() && localPath[0] == '/';
    }

    const std::string relativePath = decodedPath.empty() ? "/" : decodedPath;
    localPath = rootPath;
    if (!localPath.empty() && localPath.back() == '/' && relativePath[0] == '/') {
        localPath.pop_back();
    }
    localPath += relativePath;

    char resolvedRoot[PATH_MAX];
    char resolvedPath[PATH_MAX];
    if (!realpath(rootPath.c_str(), resolvedRoot) || !realpath(localPath.c_str(), resolvedPath)) {
        return false;
    }

    const std::string resolvedRootPath = resolvedRoot;
    const std::string resolvedLocalPath = resolvedPath;
    if (resolvedLocalPath != resolvedRootPath && resolvedLocalPath.rfind(resolvedRootPath + "/", 0) != 0) {
        return false;
    }

    localPath = resolvedLocalPath;
    return true;
}

static Bson::object buildMusicFileInfo(const std::string& path, long long size)
{
    const size_t slashPos = path.find_last_of('/');
    const std::string name = slashPos == std::string::npos ? path : path.substr(slashPos + 1);
    Bson::object item;
    item["name"] = name;
    item["path"] = path;
    item["size"] = static_cast<int>(size);
    return item;
}

static Bson::array listMusicFiles(const std::string& dirPath)
{
    Bson::array results;
    std::string escapedDirPath = dirPath;
    size_t quotePos = 0;
    while ((quotePos = escapedDirPath.find('\'', quotePos)) != std::string::npos) {
        escapedDirPath.replace(quotePos, 1, "'\\''");
        quotePos += 4;
    }
    std::string command = "find '" + escapedDirPath + "' -maxdepth 1 -type f -exec sh -c 'for p do case \"$p\" in *.mp3|*.flac|*.wav) size=$(wc -c < \"$p\" 2>/dev/null); printf \"%s\\t%s\\n\" \"${size:-0}\" \"$p\" ;; esac; done' sh {} + 2>/dev/null";
    std::string output = Shell::exec(command);
    appendDirectoryLog("music", dirPath, output);
    std::istringstream stream(output);
    std::string line;
    while (std::getline(stream, line)) {
        if (line.empty()) {
            continue;
        }
        const size_t sep = line.find('\t');
        if (sep == std::string::npos) {
            continue;
        }
        long long size = 0;
        try {
            size = std::stoll(line.substr(0, sep));
        } catch (...) {
            size = 0;
        }
        const std::string path = line.substr(sep + 1);
        results.push_back(buildMusicFileInfo(path, size));
    }

    std::sort(results.begin(), results.end(), [](const Bson& a, const Bson& b) {
        return a["name"].string_value() < b["name"].string_value();
    });
    return results;
}

static Bson::array listDirectoryEntries(const std::string& dirPath)
{
    Bson::array results;
    std::string escapedDirPath = dirPath;
    size_t quotePos = 0;
    while ((quotePos = escapedDirPath.find('\'', quotePos)) != std::string::npos) {
        escapedDirPath.replace(quotePos, 1, "'\\''");
        quotePos += 4;
    }
    std::string command = "find '" + escapedDirPath + "' -mindepth 1 -maxdepth 1 -exec sh -c 'for p do name=${p##*/}; if [ -d \"$p\" ]; then printf \"directory\\t0\\t%s\\t%s\\n\" \"$name\" \"$p\"; elif [ -f \"$p\" ]; then size=$(wc -c < \"$p\" 2>/dev/null); printf \"file\\t%s\\t%s\\t%s\\n\" \"${size:-0}\" \"$name\" \"$p\"; fi; done' sh {} + 2>/dev/null";
    std::string output = Shell::exec(command);
    appendDirectoryLog("general", dirPath, output);
    std::istringstream stream(output);
    std::string line;
    while (std::getline(stream, line)) {
        if (line.empty()) {
            continue;
        }
        std::vector<std::string> parts;
        size_t start = 0;
        for (int index = 0; index < 3; index += 1) {
            size_t sep = line.find('\t', start);
            if (sep == std::string::npos) {
                parts.clear();
                break;
            }
            parts.push_back(line.substr(start, sep - start));
            start = sep + 1;
        }
        if (parts.empty() || start >= line.size()) {
            continue;
        }
        parts.push_back(line.substr(start));
        if (parts.size() != 4) {
            continue;
        }
        Bson::object item;
        item["type"] = parts[0] == "d" ? std::string("directory") : std::string("file");
        long long size = 0;
        try {
            size = std::stoll(parts[1]);
        } catch (...) {
            size = 0;
        }
        item["size"] = static_cast<int>(size);
        item["name"] = parts[2];
        item["path"] = parts[3];
        results.push_back(item);
    }

    std::sort(results.begin(), results.end(), [](const Bson& a, const Bson& b) {
        const bool aDir = a["type"].string_value() == "directory";
        const bool bDir = b["type"].string_value() == "directory";
        if (aDir != bDir) {
            return aDir > bDir;
        }
        return a["name"].string_value() < b["name"].string_value();
    });
    return results;
}

static Bson parseLyricsContent(const std::string& content)
{
    Bson::array parsed;
    if (content.empty()) {
        return parsed;
    }

    std::istringstream stream(content);
    std::string line;
    std::regex timePattern("\\[(\\d{2}):(\\d{2})(?:\\.(\\d{1,3}))?\\]");
    std::regex karaokePattern("<[^>]+>");
    std::regex metadataPattern("^\\[(ti|ar|al|by|offset):", std::regex::icase);

    while (std::getline(stream, line)) {
        if (line.empty() || std::regex_search(line, metadataPattern)) {
            continue;
        }

        std::string text = std::regex_replace(line, timePattern, "");
        text = std::regex_replace(text, karaokePattern, "");
        text = trim(text);

        auto begin = std::sregex_iterator(line.begin(), line.end(), timePattern);
        auto end = std::sregex_iterator();
        for (auto it = begin; it != end; ++it) {
            const std::smatch match = *it;
            const int minutes = std::atoi(match[1].str().c_str());
            const int seconds = std::atoi(match[2].str().c_str());
            std::string msRaw = match[3].matched ? match[3].str() : "0";
            while (msRaw.size() < 3) {
                msRaw.push_back('0');
            }
            if (msRaw.size() > 3) {
                msRaw = msRaw.substr(0, 3);
            }
            const int milliseconds = std::atoi(msRaw.c_str());
            const double time = minutes * 60 + seconds + milliseconds / 1000.0;

            Bson::object item;
            item["time"] = time;
            item["text"] = text.empty() ? std::string("...") : text;
            parsed.push_back(item);
        }
    }

    if (parsed.empty() && !trim(content).empty()) {
        std::istringstream fallbackStream(content);
        std::string fallbackLine;
        int index = 0;
        while (std::getline(fallbackStream, fallbackLine)) {
            std::string text = trim(fallbackLine);
            if (text.empty()) {
                continue;
            }
            Bson::object item;
            item["time"] = index * 3;
            item["text"] = text;
            parsed.push_back(item);
            ++index;
        }
    }

    std::sort(parsed.begin(), parsed.end(), [](const Bson& a, const Bson& b) {
        return a["time"].double_value() < b["time"].double_value();
    });

    Bson::array merged;
    for (const auto& item : parsed) {
        if (!merged.empty()) {
            Bson& previous = merged.back();
            if (std::abs(previous["time"].double_value() - item["time"].double_value()) < 0.001) {
                const std::string prevTranslation = previous["translation"].string_value();
                const std::string currentText = item["text"].string_value();
                if ((prevTranslation.empty() || prevTranslation == "...") && currentText != previous["text"].string_value()) {
                    Bson::object updated = previous.object_items();
                    updated["translation"] = currentText;
                    previous = updated;
                }
                continue;
            }
        }
        merged.push_back(item);
    }

    return merged;
}

static Bson::object getDeviceInfoSnapshot()
{
    Bson::object result;

    auto execTrimmed = [](const std::string& command) {
        return trim(Shell::exec(command));
    };

    const std::string ip = execTrimmed("ip addr show wlan0 2>/dev/null | awk '/inet / {split($2,a,\"/\"); print a[1]; exit}'");
    const std::string deviceIdRaw = execTrimmed("cat /proc/sys/kernel/random/uuid 2>/dev/null || cat /etc/machine-id 2>/dev/null");
    const std::string model = execTrimmed("uname -m");
    const std::string version = execTrimmed("uname -r");
    const std::string kernel = execTrimmed("uname -s");
    const std::string storageOutput = Shell::exec("df -h /");
    const std::string batteryOutput = execTrimmed("hal-battery 2>/dev/null");
    const std::string networkOutput = execTrimmed("ip -4 addr show");
    const std::string mac = execTrimmed("cat /sys/class/net/wlan0/address 2>/dev/null || cat /sys/class/net/eth0/address 2>/dev/null");

    result["ip"] = ip.empty() ? std::string("未知") : ip;
    result["deviceId"] = deviceIdRaw.empty() ? std::string("未知") : deviceIdRaw.substr(0, std::min<size_t>(16, deviceIdRaw.size()));
    result["deviceName"] = model.empty() ? std::string("未知") : model;
    result["systemVersion"] = trim(kernel + " " + version).empty() ? std::string("未知") : trim(kernel + " " + version);
    result["networkType"] = networkOutput.find("wlan") != std::string::npos ? std::string("WiFi")
        : (networkOutput.find("eth") != std::string::npos ? std::string("Ethernet") : std::string("未知"));
    result["mac"] = mac.empty() ? std::string("未知") : toUpper(mac);

    Bson::object storage;
    storage["total"] = std::string("未知");
    storage["used"] = std::string("未知");
    storage["free"] = std::string("未知");
    std::istringstream storageStream(storageOutput);
    std::string headerLine;
    std::string dataLine;
    std::getline(storageStream, headerLine);
    std::getline(storageStream, dataLine);
    if (!dataLine.empty()) {
        std::istringstream lineStream(dataLine);
        std::vector<std::string> parts;
        std::string part;
        while (lineStream >> part) {
            parts.push_back(part);
        }
        if (parts.size() >= 4) {
            storage["total"] = parts[1];
            storage["used"] = parts[2];
            storage["free"] = parts[3];
        }
    }
    result["storage"] = storage;

    std::string batteryPercent = "不可用";
    std::smatch batteryMatch;
    std::regex batteryRegex("capacity:(\\d+)");
    if (std::regex_search(batteryOutput, batteryMatch, batteryRegex)) {
        batteryPercent = batteryMatch[1].str() + "%";
    }
    result["batteryPercent"] = batteryPercent;

    return result;
}

}  // namespace

JSShell::JSShell() {}
JSShell::~JSShell() {}

void JSShell::initialize(JQFunctionInfo& info)
{
    try {
        ASSERT(info.Length() == 0);
        std::lock_guard<std::mutex> lock(mutex);
        shell = std::make_unique<Shell>();
        info.GetReturnValue().Set(true);
    } catch (const std::exception& e) {
        info.GetReturnValue().ThrowInternalError(e.what());
    }
}

void JSShell::exec(JQAsyncInfo& info)
{
    try {
        ASSERT(shell != nullptr);
        ASSERT(info.Length() == 1);
        ASSERT(info[0].is_string());

        std::string cmd = info[0].string_value();
        std::thread([this, info, cmd]() mutable {
            try {
                std::string output;
                {
                    std::lock_guard<std::mutex> lock(mutex);
                    output = shell->exec(cmd);
                }
                info.post(output);
            } catch (const std::exception& e) {
                info.postError(e.what());
            }
        }).detach();
    } catch (const std::exception& e) {
        info.postError(e.what());
    }
}

void JSShell::httpGet(JQAsyncInfo& info)
{
    try {
        ASSERT(info.Length() == 1);
        ASSERT(info[0].is_string());

        HttpRequestOptions options;
        options.url = info[0].string_value();

        std::thread([info, options]() mutable {
            try {
                Bson response = performRequest(options);
                info.post(response["body"].string_value());
            } catch (const std::exception& e) {
                info.postError(e.what());
            }
        }).detach();
    } catch (const std::exception& e) {
        info.postError(e.what());
    }
}

void JSShell::httpRequest(JQAsyncInfo& info)
{
    try {
        ASSERT(info.Length() == 1);
        HttpRequestOptions options = parseRequestOptions(info[0]);

        std::thread([info, options]() mutable {
            try {
                info.post(performRequest(options));
            } catch (const std::exception& e) {
                info.postError(e.what());
            }
        }).detach();
    } catch (const std::exception& e) {
        info.postError(e.what());
    }
}

void JSShell::httpDownload(JQAsyncInfo& info)
{
    try {
        ASSERT(info.Length() == 1);
        HttpRequestOptions options = parseRequestOptions(info[0]);
        ASSERT(info[0].is_object());

        const auto& obj = info[0].object_items();
        const auto pathIter = obj.find("filePath");
        ASSERT(pathIter != obj.end());
        ASSERT(pathIter->second.is_string());
        std::string filePath = pathIter->second.string_value();

        std::thread([info, options, filePath]() mutable {
            try {
                const std::string parent = parentPathOf(filePath);
                if (!parent.empty() && !ensureDirectoryExists(parent)) {
                    throw std::runtime_error("failed to create parent directory");
                }

                CURL* curl = curl_easy_init();
                if (!curl) {
                    throw std::runtime_error("curl init failed");
                }

                FILE* file = fopen(filePath.c_str(), "wb");
                if (!file) {
                    curl_easy_cleanup(curl);
                    throw std::runtime_error("failed to open target file");
                }

                struct curl_slist* headers = nullptr;
                for (const auto& header : options.headers) {
                    headers = curl_slist_append(headers, header.c_str());
                }
                if (headers) {
                    curl_easy_setopt(curl, CURLOPT_HTTPHEADER, headers);
                }

                curl_easy_setopt(curl, CURLOPT_URL, options.url.c_str());
                curl_easy_setopt(curl, CURLOPT_FOLLOWLOCATION, options.followLocation ? 1L : 0L);
                curl_easy_setopt(curl, CURLOPT_TIMEOUT, options.timeout > 0 ? options.timeout : 30L);
                curl_easy_setopt(curl, CURLOPT_CONNECTTIMEOUT, options.connectTimeout > 0 ? options.connectTimeout : 10L);
                curl_easy_setopt(curl, CURLOPT_WRITEFUNCTION, nullptr);
                curl_easy_setopt(curl, CURLOPT_WRITEDATA, file);

                if (options.method == "POST") {
                    curl_easy_setopt(curl, CURLOPT_POST, 1L);
                } else if (options.method != "GET") {
                    curl_easy_setopt(curl, CURLOPT_CUSTOMREQUEST, options.method.c_str());
                }

                if (!options.body.empty()) {
                    curl_easy_setopt(curl, CURLOPT_POSTFIELDS, options.body.c_str());
                    curl_easy_setopt(curl, CURLOPT_POSTFIELDSIZE, options.body.size());
                }

                CURLcode res = curl_easy_perform(curl);
                long statusCode = 0;
                curl_easy_getinfo(curl, CURLINFO_RESPONSE_CODE, &statusCode);

                fclose(file);
                if (headers) {
                    curl_slist_free_all(headers);
                }
                curl_easy_cleanup(curl);

                if (res != CURLE_OK) {
                    throw std::runtime_error(curl_easy_strerror(res));
                }

                Bson::object result;
                result["status"] = static_cast<int>(statusCode);
                result["filePath"] = filePath;
                info.post(result);
            } catch (const std::exception& e) {
                info.postError(e.what());
            }
        }).detach();
    } catch (const std::exception& e) {
        info.postError(e.what());
    }
}

void JSShell::httpStream(JQAsyncInfo& info)
{
    try {
        ASSERT(info.Length() == 1);
        HttpRequestOptions options = parseRequestOptions(info[0]);
        ASSERT(info[0].is_object());

        const auto& obj = info[0].object_items();
        const auto requestIdIter = obj.find("requestId");
        ASSERT(requestIdIter != obj.end());
        ASSERT(requestIdIter->second.is_string());
        std::string requestId = requestIdIter->second.string_value();

        std::thread([this, info, options, requestId]() mutable {
            try {
                CURL* curl = curl_easy_init();
                if (!curl) {
                    throw std::runtime_error("curl init failed");
                }

                struct curl_slist* headers = nullptr;
                for (const auto& header : options.headers) {
                    headers = curl_slist_append(headers, header.c_str());
                }
                if (headers) {
                    curl_easy_setopt(curl, CURLOPT_HTTPHEADER, headers);
                }

                StreamCallbackContext callbackContext;
                callbackContext.shell = this;
                callbackContext.requestId = requestId;

                curl_easy_setopt(curl, CURLOPT_URL, options.url.c_str());
                curl_easy_setopt(curl, CURLOPT_FOLLOWLOCATION, options.followLocation ? 1L : 0L);
                curl_easy_setopt(curl, CURLOPT_TIMEOUT, options.timeout > 0 ? options.timeout : 60L);
                curl_easy_setopt(curl, CURLOPT_CONNECTTIMEOUT, options.connectTimeout > 0 ? options.connectTimeout : 10L);
                curl_easy_setopt(curl, CURLOPT_WRITEFUNCTION, streamWriteCallback);
                curl_easy_setopt(curl, CURLOPT_WRITEDATA, &callbackContext);
                curl_easy_setopt(curl, CURLOPT_NOPROGRESS, 1L);

                if (options.method == "POST") {
                    curl_easy_setopt(curl, CURLOPT_POST, 1L);
                } else if (options.method != "GET") {
                    curl_easy_setopt(curl, CURLOPT_CUSTOMREQUEST, options.method.c_str());
                }

                if (!options.body.empty()) {
                    curl_easy_setopt(curl, CURLOPT_POSTFIELDS, options.body.c_str());
                    curl_easy_setopt(curl, CURLOPT_POSTFIELDSIZE, options.body.size());
                }

                CURLcode res = curl_easy_perform(curl);
                long statusCode = 0;
                curl_easy_getinfo(curl, CURLINFO_RESPONSE_CODE, &statusCode);

                if (!callbackContext.buffer.empty()) {
                    std::string line = trim(callbackContext.buffer);
                    if (!line.empty()) {
                        Bson::object payload;
                        payload["requestId"] = requestId;
                        payload["line"] = line;
                        publish("httpStreamData", payload, JQ_PUBLISH_TYPE_ASYNC);
                    }
                }

                if (headers) {
                    curl_slist_free_all(headers);
                }
                curl_easy_cleanup(curl);

                if (res != CURLE_OK) {
                    Bson::object errorPayload;
                    errorPayload["requestId"] = requestId;
                    errorPayload["error"] = std::string(curl_easy_strerror(res));
                    publish("httpStreamError", errorPayload, JQ_PUBLISH_TYPE_ASYNC);
                    info.postError(curl_easy_strerror(res));
                    return;
                }

                Bson::object endPayload;
                endPayload["requestId"] = requestId;
                endPayload["status"] = static_cast<int>(statusCode);
                publish("httpStreamEnd", endPayload, JQ_PUBLISH_TYPE_ASYNC);
                info.post(endPayload);
            } catch (const std::exception& e) {
                Bson::object errorPayload;
                errorPayload["requestId"] = requestId;
                errorPayload["error"] = std::string(e.what());
                publish("httpStreamError", errorPayload, JQ_PUBLISH_TYPE_ASYNC);
                info.postError(e.what());
            }
        }).detach();
    } catch (const std::exception& e) {
        info.postError(e.what());
    }
}

void JSShell::readFile(JQAsyncInfo& info)
{
    try {
        ASSERT(info.Length() == 1);
        ASSERT(info[0].is_string());
        std::string path = info[0].string_value();

        std::thread([info, path]() mutable {
            try {
                info.post(readTextFile(path));
            } catch (const std::exception& e) {
                info.postError(e.what());
            }
        }).detach();
    } catch (const std::exception& e) {
        info.postError(e.what());
    }
}

void JSShell::writeFile(JQAsyncInfo& info)
{
    try {
        ASSERT(info.Length() == 1);
        FileWriteOptions options = parseWriteOptions(info[0]);

        std::thread([info, options]() mutable {
            try {
                writeTextFile(options.path, options.content);
                Bson::object result;
                result["path"] = options.path;
                result["bytes"] = static_cast<int>(options.content.size());
                info.post(result);
            } catch (const std::exception& e) {
                info.postError(e.what());
            }
        }).detach();
    } catch (const std::exception& e) {
        info.postError(e.what());
    }
}

void JSShell::fileExists(JQAsyncInfo& info)
{
    try {
        ASSERT(info.Length() == 1);
        ASSERT(info[0].is_string());
        std::string path = info[0].string_value();

        std::thread([info, path]() mutable {
            try {
                info.post(fileExistsAtPath(path));
            } catch (const std::exception& e) {
                info.postError(e.what());
            }
        }).detach();
    } catch (const std::exception& e) {
        info.postError(e.what());
    }
}

void JSShell::removeFile(JQAsyncInfo& info)
{
    try {
        ASSERT(info.Length() == 1);
        ASSERT(info[0].is_string());
        std::string path = info[0].string_value();

        std::thread([info, path]() mutable {
            try {
                removeFileAtPath(path);
                info.post(true);
            } catch (const std::exception& e) {
                info.postError(e.what());
            }
        }).detach();
    } catch (const std::exception& e) {
        info.postError(e.what());
    }
}

void JSShell::makeDirs(JQAsyncInfo& info)
{
    try {
        ASSERT(info.Length() == 1);
        ASSERT(info[0].is_string());
        std::string path = info[0].string_value();

        std::thread([info, path]() mutable {
            try {
                if (!ensureDirectoryExists(path)) {
                    throw std::runtime_error("failed to create directory");
                }
                info.post(true);
            } catch (const std::exception& e) {
                info.postError(e.what());
            }
        }).detach();
    } catch (const std::exception& e) {
        info.postError(e.what());
    }
}

void JSShell::getMusicLibrary(JQAsyncInfo& info)
{
    try {
        ASSERT(info.Length() == 1);
        ASSERT(info[0].is_string());
        std::string dirPath = info[0].string_value();

        std::thread([info, dirPath]() mutable {
            try {
                info.post(listMusicFiles(dirPath));
            } catch (const std::exception& e) {
                info.postError(e.what());
            }
        }).detach();
    } catch (const std::exception& e) {
        info.postError(e.what());
    }
}

void JSShell::parseLyrics(JQAsyncInfo& info)
{
    try {
        ASSERT(info.Length() == 1);
        ASSERT(info[0].is_string());
        std::string content = info[0].string_value();

        std::thread([info, content]() mutable {
            try {
                info.post(parseLyricsContent(content));
            } catch (const std::exception& e) {
                info.postError(e.what());
            }
        }).detach();
    } catch (const std::exception& e) {
        info.postError(e.what());
    }
}

void JSShell::getDeviceInfo(JQAsyncInfo& info)
{
    try {
        ASSERT(info.Length() == 0);
        std::thread([info]() mutable {
            try {
                info.post(getDeviceInfoSnapshot());
            } catch (const std::exception& e) {
                info.postError(e.what());
            }
        }).detach();
    } catch (const std::exception& e) {
        info.postError(e.what());
    }
}

void JSShell::readConversationIndex(JQAsyncInfo& info)
{
    try {
        ASSERT(info.Length() == 1);
        ASSERT(info[0].is_string());
        std::string path = info[0].string_value();

        std::thread([info, path]() mutable {
            try {
                if (!fileExistsAtPath(path)) {
                    info.post(Bson::array());
                    return;
                }
                std::string content = readTextFile(path);
                if (trim(content).empty()) {
                    info.post(Bson::array());
                    return;
                }
                std::string err;
                Bson parsed = Bson::parse(content, err);
                if (!err.empty() || !parsed.is_array()) {
                    throw std::runtime_error("invalid conversation index");
                }
                info.post(parsed);
            } catch (const std::exception& e) {
                info.postError(e.what());
            }
        }).detach();
    } catch (const std::exception& e) {
        info.postError(e.what());
    }
}

void JSShell::listDirectory(JQAsyncInfo& info)
{
    try {
        ASSERT(info.Length() == 1);
        ASSERT(info[0].is_string());
        std::string path = info[0].string_value();

        std::thread([info, path]() mutable {
            try {
                info.post(listDirectoryEntries(path));
            } catch (const std::exception& e) {
                info.postError(e.what());
            }
        }).detach();
    } catch (const std::exception& e) {
        info.postError(e.what());
    }
}

void JSShell::startLocalHttpServer(JQAsyncInfo& info)
{
    try {
        ASSERT(info.Length() == 1);
        ASSERT(info[0].is_object());
        const auto& obj = info[0].object_items();
        const auto rootIter = obj.find("rootPath");
        ASSERT(rootIter != obj.end());
        ASSERT(rootIter->second.is_string());
        const auto portIter = obj.find("port");
        const auto hostIter = obj.find("host");
        const std::string rootPath = rootIter->second.string_value();
        const int port = (portIter != obj.end() && portIter->second.is_number()) ? portIter->second.int_value() : 18080;
        const std::string host = (hostIter != obj.end() && hostIter->second.is_string() && !hostIter->second.string_value().empty()) ? hostIter->second.string_value() : this->httpServerHost;

        std::thread([this, info, rootPath, port, host]() mutable {
            try {
                std::lock_guard<std::mutex> lock(this->httpServerMutex);
                this->httpServerRoot = rootPath;
                this->httpServerPort = port;
                this->httpServerHost = host;
                if (this->httpServerRunning) {
                    Bson::object result;
                    result["running"] = true;
                    result["port"] = this->httpServerPort;
                    result["host"] = this->httpServerHost;
                    result["rootPath"] = this->httpServerRoot;
                    result["baseUrl"] = getHttpServerBaseUrl(this->httpServerPort);
                    info.post(result);
                    return;
                }

                this->httpServerRunning = true;
                this->httpServerThread.reset(new std::thread([this]() {
                    int serverFd = socket(AF_INET, SOCK_STREAM, 0);
                    if (serverFd < 0) {
                        appendHttpServerLog("socket create failed");
                        this->httpServerRunning = false;
                        return;
                    }
                    this->httpServerFd = serverFd;
                    int opt = 1;
                    setsockopt(serverFd, SOL_SOCKET, SO_REUSEADDR, &opt, sizeof(opt));

                    sockaddr_in address;
                    std::memset(&address, 0, sizeof(address));
                    address.sin_family = AF_INET;
                    if (inet_pton(AF_INET, this->httpServerHost.c_str(), &address.sin_addr) != 1) {
                        appendHttpServerLog("invalid host " + this->httpServerHost);
                        close(serverFd);
                        this->httpServerRunning = false;
                        return;
                    }
                    address.sin_port = htons(static_cast<uint16_t>(this->httpServerPort));

                    if (bind(serverFd, reinterpret_cast<sockaddr*>(&address), sizeof(address)) < 0) {
                        appendHttpServerLog("bind failed host=" + this->httpServerHost + " port=" + std::to_string(this->httpServerPort));
                        close(serverFd);
                        this->httpServerRunning = false;
                        return;
                    }
                    if (listen(serverFd, 8) < 0) {
                        appendHttpServerLog("listen failed");
                        close(serverFd);
                        this->httpServerRunning = false;
                        return;
                    }

                    appendHttpServerLog("server started root=" + this->httpServerRoot + " host=" + this->httpServerHost + " port=" + std::to_string(this->httpServerPort));
                    while (this->httpServerRunning) {
                        sockaddr_in clientAddr;
                        socklen_t clientLen = sizeof(clientAddr);
                        
                        fd_set readfds;
                        FD_ZERO(&readfds);
                        FD_SET(serverFd, &readfds);
                        struct timeval tv;
                        tv.tv_sec = 0;
                        tv.tv_usec = 500000;
                        int ret = select(serverFd + 1, &readfds, NULL, NULL, &tv);
                        if (ret <= 0) {
                            if (!this->httpServerRunning) break;
                            continue;
                        }

                        int clientFd = accept(serverFd, reinterpret_cast<sockaddr*>(&clientAddr), &clientLen);
                        if (clientFd < 0) {
                            if (this->httpServerRunning) {
                                appendHttpServerLog("accept failed");
                            }
                            continue;
                        }

                        std::string rawRequest;
                        char buffer[4096];
                        while (rawRequest.find("\r\n\r\n") == std::string::npos && rawRequest.find("\n\n") == std::string::npos && rawRequest.size() < 65536) {
                            const ssize_t bytesRead = recv(clientFd, buffer, sizeof(buffer), 0);
                            if (bytesRead <= 0) {
                                break;
                            }
                            rawRequest.append(buffer, static_cast<size_t>(bytesRead));
                        }
                        if (rawRequest.empty()) {
                            close(clientFd);
                            continue;
                        }

                        size_t headerEnd = rawRequest.find("\r\n\r\n");
                        size_t headerSize = 4;
                        if (headerEnd == std::string::npos) {
                            headerEnd = rawRequest.find("\n\n");
                            headerSize = 2;
                        }
                        if (headerEnd == std::string::npos) {
                            close(clientFd);
                            continue;
                        }
                        std::string bodyBuffer = rawRequest.substr(headerEnd + headerSize);
                        std::istringstream requestStream{rawRequest.substr(0, headerEnd + headerSize)};
                        std::string requestLine;
                        std::getline(requestStream, requestLine);
                        if (!requestLine.empty() && requestLine.back() == '\r') {
                            requestLine.pop_back();
                        }
                        std::istringstream lineStream(requestLine);
                        std::string method;
                        std::string requestPath;
                        std::string version;
                        lineStream >> method >> requestPath >> version;
                        appendHttpServerLog("request " + method + " " + requestPath);

                        std::map<std::string, std::string> headers;
                        std::string headerLine;
                        while (std::getline(requestStream, headerLine)) {
                            if (!headerLine.empty() && headerLine.back() == '\r') {
                                headerLine.pop_back();
                            }
                            if (headerLine.empty()) {
                                break;
                            }
                            const size_t colonPos = headerLine.find(':');
                            if (colonPos == std::string::npos) {
                                continue;
                            }
                            headers[toLower(trim(headerLine.substr(0, colonPos)))] = trim(headerLine.substr(colonPos + 1));
                        }

                        size_t contentLength = 0;
                        const auto contentLengthIter = headers.find("content-length");
                        if (contentLengthIter != headers.end()) {
                            try {
                                contentLength = static_cast<size_t>(std::stoll(contentLengthIter->second));
                            } catch (...) {
                                contentLength = 0;
                            }
                        }
                        while (bodyBuffer.size() < contentLength) {
                            const ssize_t bytesRead = recv(clientFd, buffer, sizeof(buffer), 0);
                            if (bytesRead <= 0) {
                                break;
                            }
                            bodyBuffer.append(buffer, static_cast<size_t>(bytesRead));
                        }

                        if (requestPath == "/__ping__") {
                            const std::string response = buildHttpResponse("200 OK", "text/plain; charset=utf-8", "pong");
                            sendAll(clientFd, response);
                            close(clientFd);
                            continue;
                        }

                        if (requestPath == "/__ping__") {
                            const std::string response = buildHttpResponse("200 OK", "text/plain; charset=utf-8", "ok");
                            sendAll(clientFd, response);
                            close(clientFd);
                            continue;
                        }

                        const bool headOnly = method == "HEAD";

                        if (method != "GET" && method != "HEAD") {
                            const std::string response = buildHttpResponse("405 Method Not Allowed", "text/plain; charset=utf-8", "Method Not Allowed");
                            sendAll(clientFd, response);
                            close(clientFd);
                            continue;
                        }

                        std::string localPath;
                        bool bypassRoot = false;
                        if (!resolveRequestedLocalPath(this->httpServerRoot, requestPath, localPath, bypassRoot) || !fileExistsAtPath(localPath)) {
                            const std::string response = buildHttpResponse("404 Not Found", "text/plain; charset=utf-8", "Not Found");
                            sendAll(clientFd, response);
                            close(clientFd);
                            continue;
                        }

                        if (isDirectoryAtPath(localPath)) {
                            const std::string decodedPath = decodeUrlPath(requestPath.substr(0, requestPath.find('?')));
                            const std::string listingPath = decodedPath.empty() ? "/" : decodedPath;
                            const std::string body = buildDirectoryListingHtml(listingPath, listDirectoryEntries(localPath));
                            const std::string response = headOnly
                                ? buildHttpResponseHeader("200 OK", "text/html; charset=utf-8", static_cast<long long>(body.size()))
                                : buildHttpResponse("200 OK", "text/html; charset=utf-8", body);
                            sendAll(clientFd, response);
                            close(clientFd);
                            continue;
                        }

                        std::ifstream input(localPath, std::ios::binary);
                        if (!input.is_open()) {
                            const std::string response = buildHttpResponse("500 Internal Server Error", "text/plain; charset=utf-8", "Read Failed");
                            sendAll(clientFd, response);
                            close(clientFd);
                            continue;
                        }

                        input.seekg(0, std::ios::end);
                        const long long fileSize = static_cast<long long>(input.tellg());
                        input.seekg(0, std::ios::beg);

                        long long rangeStart = 0;
                        long long rangeEnd = fileSize > 0 ? fileSize - 1 : 0;
                        bool hasRange = false;
                        const auto rangeIter = headers.find("range");
                        if (rangeIter != headers.end() && fileSize > 0) {
                            hasRange = parseRangeHeader(rangeIter->second, fileSize, rangeStart, rangeEnd);
                            if (!hasRange) {
                                const std::string response = buildHttpResponseHeader(
                                    "416 Range Not Satisfiable",
                                    "text/plain; charset=utf-8",
                                    0,
                                    {std::string("Content-Range: bytes */") + std::to_string(fileSize)});
                                sendAll(clientFd, response);
                                close(clientFd);
                                continue;
                            }
                        }

                        const long long fileContentLength = fileSize > 0 ? (rangeEnd - rangeStart + 1) : 0;
                        const std::string mimeType = guessMimeType(localPath);
                        const std::string responseHeader = hasRange
                            ? buildHttpResponseHeader(
                                "206 Partial Content",
                                mimeType,
                                fileContentLength,
                                {std::string("Content-Range: bytes ") + std::to_string(rangeStart) + "-" + std::to_string(rangeEnd) + "/" + std::to_string(fileSize)})
                            : buildHttpResponseHeader("200 OK", mimeType, fileContentLength);
                        if (!sendAll(clientFd, responseHeader)) {
                            close(clientFd);
                            continue;
                        }
                        if (headOnly || fileContentLength <= 0) {
                            close(clientFd);
                            continue;
                        }

                        input.seekg(rangeStart, std::ios::beg);
                        long long remaining = fileContentLength;
                        char fileBuffer[65536];
                        while (remaining > 0 && input.good()) {
                            const std::streamsize chunkSize = static_cast<std::streamsize>(std::min<long long>(remaining, sizeof(fileBuffer)));
                            input.read(fileBuffer, chunkSize);
                            const std::streamsize readCount = input.gcount();
                            if (readCount <= 0) {
                                break;
                            }
                            if (!sendAll(clientFd, fileBuffer, static_cast<size_t>(readCount))) {
                                break;
                            }
                            remaining -= static_cast<long long>(readCount);
                        }
                        close(clientFd);
                    }
                    close(serverFd);
                    this->httpServerFd = -1;
                    appendHttpServerLog("server stopped");
                }));
                this->httpServerThread->detach();

                Bson::object result;
                result["running"] = true;
                result["port"] = this->httpServerPort;
                result["host"] = this->httpServerHost;
                result["rootPath"] = this->httpServerRoot;
                result["baseUrl"] = getHttpServerBaseUrl(this->httpServerPort);
                info.post(result);
            } catch (const std::exception& e) {
                info.postError(e.what());
            }
        }).detach();
    } catch (const std::exception& e) {
        info.postError(e.what());
    }
}

void JSShell::stopLocalHttpServer(JQAsyncInfo& info)
{
    try {
        ASSERT(info.Length() == 0);
        std::thread([this, info]() mutable {
            try {
                this->httpServerRunning = false;
                if (this->httpServerFd >= 0) {
                    shutdown(this->httpServerFd, SHUT_RDWR);
                }
                Bson::object result;
                result["running"] = false;
                result["port"] = this->httpServerPort;
                result["host"] = this->httpServerHost;
                result["rootPath"] = this->httpServerRoot;
                result["baseUrl"] = getHttpServerBaseUrl(this->httpServerPort);
                info.post(result);
            } catch (const std::exception& e) {
                info.postError(e.what());
            }
        }).detach();
    } catch (const std::exception& e) {
        info.postError(e.what());
    }
}

void JSShell::getLocalHttpServerInfo(JQAsyncInfo& info)
{
    try {
        ASSERT(info.Length() == 0);
        Bson::object result;
        result["running"] = static_cast<bool>(this->httpServerRunning);
        result["port"] = this->httpServerPort;
        result["host"] = this->httpServerHost;
        result["rootPath"] = this->httpServerRoot;
        result["baseUrl"] = getHttpServerBaseUrl(this->httpServerPort);
        info.post(result);
    } catch (const std::exception& e) {
        info.postError(e.what());
    }
}

void JSShell::getLocalFileUrl(JQAsyncInfo& info)
{
    try {
        ASSERT(info.Length() == 1);
        ASSERT(info[0].is_string());
        const std::string filePath = info[0].string_value();
        std::string relativePath = filePath;
        if (relativePath.find(this->httpServerRoot) == 0) {
            relativePath = relativePath.substr(this->httpServerRoot.size());
        }
        if (relativePath.empty() || relativePath[0] != '/') {
            relativePath = "/" + relativePath;
        }
        info.post(getHttpServerBaseUrl(this->httpServerPort) + urlEncodePath(relativePath));
    } catch (const std::exception& e) {
        info.postError(e.what());
    }
}

void JSShell::getAbsoluteFileUrl(JQAsyncInfo& info)
{
    try {
        ASSERT(info.Length() == 1);
        ASSERT(info[0].is_string());
        const std::string filePath = info[0].string_value();
        ASSERT(!filePath.empty() && filePath[0] == '/');
        info.post(getHttpServerBaseUrl(this->httpServerPort) + std::string("/@file") + urlEncodePath(filePath));
    } catch (const std::exception& e) {
        info.postError(e.what());
    }
}

JSValue createShell(JQModuleEnv* env)
{
    JQFunctionTemplateRef tpl = JQFunctionTemplate::New(env, "Shell");
    tpl->InstanceTemplate()->setObjectCreator([]() {
        return new JSShell();
    });

    tpl->SetProtoMethod("initialize", &JSShell::initialize);
    tpl->SetProtoMethodPromise("exec", &JSShell::exec);
    tpl->SetProtoMethodPromise("httpGet", &JSShell::httpGet);
    tpl->SetProtoMethodPromise("httpRequest", &JSShell::httpRequest);
    tpl->SetProtoMethodPromise("httpDownload", &JSShell::httpDownload);
    tpl->SetProtoMethodPromise("httpStream", &JSShell::httpStream);
    tpl->SetProtoMethodPromise("readFile", &JSShell::readFile);
    tpl->SetProtoMethodPromise("writeFile", &JSShell::writeFile);
    tpl->SetProtoMethodPromise("fileExists", &JSShell::fileExists);
    tpl->SetProtoMethodPromise("removeFile", &JSShell::removeFile);
    tpl->SetProtoMethodPromise("makeDirs", &JSShell::makeDirs);
    tpl->SetProtoMethodPromise("getMusicLibrary", &JSShell::getMusicLibrary);
    tpl->SetProtoMethodPromise("parseLyrics", &JSShell::parseLyrics);
    tpl->SetProtoMethodPromise("getDeviceInfo", &JSShell::getDeviceInfo);
    tpl->SetProtoMethodPromise("readConversationIndex", &JSShell::readConversationIndex);
    tpl->SetProtoMethodPromise("listDirectory", &JSShell::listDirectory);
    tpl->SetProtoMethodPromise("startLocalHttpServer", &JSShell::startLocalHttpServer);
    tpl->SetProtoMethodPromise("stopLocalHttpServer", &JSShell::stopLocalHttpServer);
    tpl->SetProtoMethodPromise("getLocalHttpServerInfo", &JSShell::getLocalHttpServerInfo);
    tpl->SetProtoMethodPromise("getLocalFileUrl", &JSShell::getLocalFileUrl);
    tpl->SetProtoMethodPromise("getAbsoluteFileUrl", &JSShell::getAbsoluteFileUrl);

    JSShell::InitTpl(tpl);
    return tpl->CallConstructor();
}

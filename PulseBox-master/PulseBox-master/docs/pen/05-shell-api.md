# Shell 系统 API（C++ 源码提取）

原生模块 `sixi.Shell`，从 `jsapi/src/Shell/JSShell.cpp` 和 `JSShellHttp.cpp` 导出。

## 模块注册（JSAPI.cpp）

```cpp
#include <jsmodules/JSCModuleExtension.h>
#include <jquick_config.h>
#include "Audio/AudioBridge.hpp"
#include "Shell/JSShell.hpp"

using namespace JQUTIL_NS;

static std::vector<std::string> exportList = {
    "AudioBridge",
    "Shell"
};

static int module_init(JSContext *ctx, JSModuleDef *m)
{
    auto env = JQModuleEnv::CreateModule(ctx, m, "sixi");
    env->setModuleExport("AudioBridge", createAudioBridge(env.get()));
    env->setModuleExport("Shell", createShell(env.get()));
    env->setModuleExportDone(JS_UNDEFINED, exportList);
    return 0;
}

DEF_MODULE_LOAD_FUNC_EXPORT(sixi, module_init, exportList)

extern "C" JQUICK_EXPORT void custom_init_jsapis()
{
    registerCModuleLoader("sixi", &sixi_module_load);
}
```

## 方法注册（JSShell.cpp 末尾）

```cpp
JSValue createShell(JQModuleEnv* env)
{
    JQFunctionTemplateRef tpl = JQFunctionTemplate::New(env, "Shell");
    tpl->InstanceTemplate()->setObjectCreator([]() {
        return new JSShell();
    });

    tpl->SetProtoMethod("initialize", &JSShell::initialize);          // 同步
    tpl->SetProtoMethodPromise("exec", &JSShell::exec);               // 异步
    tpl->SetProtoMethodPromise("httpGet", &JSShell::httpGet);         // 异步
    tpl->SetProtoMethodPromise("httpRequest", &JSShell::httpRequest); // 异步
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
```

- `SetProtoMethod` = 同步（`JQFunctionInfo`）
- `SetProtoMethodPromise` = 异步 Promise（`JQAsyncInfo`，独立线程）

---

## initialize — 同步

```cpp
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
```

---

## exec — 异步

```cpp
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
```

底层 `Shell::exec` 实现（Shell.cpp）：

```cpp
std::string Shell::exec(const std::string& cmd)
{
    return executeInternal(cmd).output;
}

ShellResult Shell::executeInternal(const std::string& cmd)
{
    ShellResult result;
    std::array<char, 256> buffer;

    FILE* pipe = popen((cmd + " 2>&1").c_str(), "r");
    if (!pipe) {
        throw std::runtime_error("popen failed");
    }

    while (fgets(buffer.data(), buffer.size(), pipe) != nullptr) {
        result.output += buffer.data();
    }

    const int status = pclose(pipe);
    if (WIFEXITED(status)) {
        result.code = WEXITSTATUS(status);
    } else {
        result.code = status;
    }
    return result;
}
```

**JS 调用**：`await Shell.exec('ls -la')` → 返回 stdout+stderr 字符串

---

## httpRequest — 异步

参数解析（JSShellHttp.cpp `parseRequestOptions`）：

```cpp
HttpRequestOptions parseRequestOptions(const Bson& value)
{
    ASSERT(value.is_object());
    HttpRequestOptions options;
    const auto& obj = value.object_items();

    // method: 可选，默认 "GET"，自动大写
    const auto methodIter = obj.find("method");
    if (methodIter != obj.end() && methodIter->second.is_string()) {
        options.method = toUpper(methodIter->second.string_value());
    }

    // url: 必填
    const auto urlIter = obj.find("url");
    ASSERT(urlIter != obj.end());
    options.url = urlIter->second.string_value();

    // body: 可选
    const auto bodyIter = obj.find("body");
    if (bodyIter != obj.end() && bodyIter->second.is_string()) {
        options.body = bodyIter->second.string_value();
    }

    // headers: string[] 或 {key: value} 对象
    const auto headersIter = obj.find("headers");
    if (headersIter != obj.end()) {
        if (headersIter->second.is_array()) {
            for (const auto& item : headersIter->second.array_items()) {
                options.headers.push_back(item.string_value());
            }
        } else if (headersIter->second.is_object()) {
            for (const auto& item : headersIter->second.object_items()) {
                options.headers.push_back(item.first + ": " + item.second.string_value());
            }
        }
    }

    // bilibiliParams: 附加为 URL 查询参数
    const auto bpIter = obj.find("bilibiliParams");
    if (bpIter != obj.end() && bpIter->second.is_object()) {
        for (const auto& item : bpIter->second.object_items()) {
            options.bilibiliParams[item.first] = bsonToString(item.second);
        }
    }

    // timeout: 默认 30 秒
    // connectTimeout: 默认 10 秒
    // followLocation: 默认 true
    // includeResponseHeaders: 默认 false
    // ...
    return options;
}
```

请求执行（`performRequest`）：

```cpp
Bson performRequest(const HttpRequestOptions& options)
{
    CURL* curl = curl_easy_init();
    std::string responseData;
    struct curl_slist* headers = nullptr;
    for (const auto& header : options.headers) {
        headers = curl_slist_append(headers, header.c_str());
    }
    if (headers) curl_easy_setopt(curl, CURLOPT_HTTPHEADER, headers);

    // Set-Cookie 头自动编号
    if (options.includeResponseHeaders) {
        curl_easy_setopt(curl, CURLOPT_HEADERFUNCTION, headerCallback);
        curl_easy_setopt(curl, CURLOPT_HEADERDATA, &responseHeaders);
    }

    applyRequestOptions(curl, options, &responseData);
    CURLcode res = curl_easy_perform(curl);
    // ...
    // Set-Cookie → "Set-Cookie-0", "Set-Cookie-1", ...
    Bson::object result;
    result["status"] = static_cast<int>(statusCode);
    result["body"] = responseData;
    if (options.includeResponseHeaders) {
        Bson::object headerObject;
        int setCookieIndex = 0;
        for (const auto& line : responseHeaders) {
            const size_t colon = line.find(':');
            const std::string name = trim(line.substr(0, colon));
            const std::string value = trim(line.substr(colon + 1));
            if (name == "Set-Cookie") {
                headerObject["Set-Cookie-" + std::to_string(setCookieIndex++)] = value;
            } else {
                headerObject[name] = value;
            }
        }
        result["headers"] = headerObject;
    }
    return result;
}
```

---

## httpDownload — 异步

在 `httpRequest` 基础上加 `filePath` 参数，用 `CURLOPT_WRITEDATA` 直接写文件：

```cpp
void JSShell::httpDownload(JQAsyncInfo& info)
{
    // 解析 filePath
    const auto pathIter = obj.find("filePath");
    std::string filePath = pathIter->second.string_value();

    std::thread([info, options, filePath]() mutable {
        FILE* file = fopen(filePath.c_str(), "wb");
        curl_easy_setopt(curl, CURLOPT_WRITEFUNCTION, nullptr);  // 默认写函数
        curl_easy_setopt(curl, CURLOPT_WRITEDATA, file);         // 直接写文件
        // ... 执行请求 ...
        fclose(file);
        Bson::object result;
        result["status"] = static_cast<int>(statusCode);
        result["filePath"] = filePath;
        info.post(result);
    }).detach();
}
```

---

## httpStream — 异步

流式请求，按 `\n` 分割逐行发布事件：

```cpp
// 回调函数：缓冲数据，遇 \n 发布 httpStreamData 事件
static size_t streamWriteCallback(void* contents, size_t size, size_t nmemb, void* userp)
{
    StreamCallbackContext* ctx = static_cast<StreamCallbackContext*>(userp);
    ctx->buffer.append(static_cast<const char*>(contents), size * nmemb);

    size_t pos = 0;
    while (true) {
        size_t newlinePos = ctx->buffer.find('\n', pos);
        if (newlinePos == std::string::npos) break;
        std::string line = ctx->buffer.substr(pos, newlinePos - pos);
        if (!line.empty() && line.back() == '\r') line.pop_back();

        Bson::object payload;
        payload["requestId"] = ctx->requestId;
        payload["line"] = line;
        ctx->shell->publish("httpStreamData", payload, JQ_PUBLISH_TYPE_ASYNC);
        pos = newlinePos + 1;
    }
    if (pos > 0) ctx->buffer.erase(0, pos);
    return totalSize;
}
```

默认 timeout 60 秒（其他 API 默认 30 秒）。完成后发布 `httpStreamEnd`，错误发布 `httpStreamError`。

---

## readFile / writeFile — 异步

```cpp
static std::string readTextFile(const std::string& path)
{
    std::ifstream input(path, std::ios::binary);
    std::ostringstream buffer;
    buffer << input.rdbuf();
    return buffer.str();
}

static void writeTextFile(const std::string& path, const std::string& content)
{
    const std::string parent = parentPathOf(path);
    if (!parent.empty()) ensureDirectoryExists(parent);  // 自动创建父目录
    std::ofstream output(path, std::ios::binary | std::ios::trunc);
    output.write(content.data(), content.size());
}
```

---

## getDeviceInfo — 异步

通过 shell 命令采集设备信息：

```cpp
static Bson::object getDeviceInfoSnapshot()
{
    const std::string ip = execTrimmed("ip addr show wlan0 2>/dev/null | awk '/inet / {split($2,a,\"/\"); print a[1]; exit}'");
    const std::string deviceIdRaw = execTrimmed("cat /proc/sys/kernel/random/uuid 2>/dev/null");
    const std::string model = execTrimmed("uname -m");
    const std::string mac = execTrimmed("cat /sys/class/net/wlan0/address 2>/dev/null || cat /sys/class/net/eth0/address 2>/dev/null");
    const std::string batteryOutput = execTrimmed("hal-battery 2>/dev/null");
    // ... 存储通过 df -h / 获取 ...
}
```

---

## listDirectory — 异步

使用 `find` 命令，目录排在前面：

```cpp
static Bson::array listDirectoryEntries(const std::string& dirPath)
{
    std::string command = "find '" + escapedDirPath + "' -mindepth 1 -maxdepth 1 -exec sh -c "
        "'for p do name=${p##*/}; if [ -d \"$p\" ]; then "
        "printf \"directory\\t0\\t%s\\t%s\\n\" \"$name\" \"$p\"; "
        "elif [ -f \"$p\" ]; then size=$(wc -c < \"$p\" 2>/dev/null); "
        "printf \"file\\t%s\\t%s\\t%s\\n\" \"${size:-0}\" \"$name\" \"$p\"; fi; done' sh {} + 2>/dev/null";
    // ... 解析 tab 分隔输出，排序：目录在前，然后按名称 ...
}
```

---

## parseLyrics — 异步

解析 LRC 格式，合并相同时间戳为 text+translation：

```cpp
static Bson parseLyricsContent(const std::string& content)
{
    std::regex timePattern("\\[(\\d{2}):(\\d{2})(?:\\.(\\d{1,3}))?\\]");
    // ... 逐行解析时间戳和文本 ...
    // 相同时间戳（差 <0.001s）的行合并为 text + translation
    // 无时间戳时按 3 秒间隔分配
}
```

---

## startLocalHttpServer — 异步

原始 TCP socket HTTP 服务器，在独立线程中运行：

```cpp
void JSShell::startLocalHttpServer(JQAsyncInfo& info)
{
    // 参数：rootPath（必填）、port（默认 18080）、host（默认 "0.0.0.0"）
    // 启动 socket → bind → listen → accept 循环
    // 支持：GET/HEAD、Range 请求、/__ping__ 端点
    // /@file/ 前缀绕过 root 直接提供绝对路径文件
    // 目录列表以 HTML 形式返回
}
```

---

## getAbsoluteFileUrl — 异步

```cpp
void JSShell::getAbsoluteFileUrl(JQAsyncInfo& info)
{
    const std::string filePath = info[0].string_value();
    ASSERT(!filePath.empty() && filePath[0] == '/');
    info.post(getHttpServerBaseUrl(this->httpServerPort) + "/@file" + urlEncodePath(filePath));
}
```

返回 `http://127.0.0.1:<port>/@file/<encoded-path>`。

---

## JS 调用示例

```ts
import { Shell } from 'sixi';

await Shell.initialize();

// 文件操作
await Shell.writeFile({ path: '/userdisk/test.txt', content: 'hello' });
const text = await Shell.readFile('/userdisk/test.txt');
const exists = await Shell.fileExists('/userdisk/test.txt');
await Shell.removeFile('/userdisk/test.txt');
await Shell.makeDirs('/userdisk/data');
const entries = await Shell.listDirectory('/userdisk');

// HTTP 请求
const res = await Shell.httpRequest({
    method: 'GET',
    url: 'https://api.example.com/data',
    headers: { 'User-Agent': 'Mozilla/5.0' },
    timeout: 20,
    connectTimeout: 10
});

// 文件下载
await Shell.httpDownload({
    url: 'https://example.com/file.mp3',
    filePath: '/userdisk/Music/file.mp3',
    timeout: 300
});

// 流式请求
Shell.on('httpStreamData', (e) => console.log(e.line));
await Shell.httpStream({ requestId: 'r1', method: 'POST', url: '...', body: '...' });

// 设备信息
const info = await Shell.getDeviceInfo();

// 本地 HTTP 服务器
await Shell.startLocalHttpServer({ rootPath: '/root', port: 18080 });
const url = await Shell.getAbsoluteFileUrl('/userdisk/Video/movie.mp4');

// Shell 命令
await Shell.exec('reboot');
```

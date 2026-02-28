#pragma once

#include <string>
#include <unordered_map>
#include <memory>
#include <vector>
#include <functional>
#include <mutex>
#include <queue>
#include <thread>
#include <atomic>
#include <condition_variable>
#include <curl/curl.h>
#include "jqutil_v2/jqutil.h"

// ============================================================
// 数据结构
// ============================================================

struct FetchResponseData {
    bool success;
    long status;
    std::string body;
    std::string errorMsg;
    std::string url;
    std::unordered_map<std::string, std::string> headers;
};

struct FetchOptionsData {
    std::string method = "GET";
    std::unordered_map<std::string, std::string> headers;
    std::string body;
    long timeout = 30;
    bool followRedirects = true;
    bool verifySSL = true;
};

// ============================================================
// 流式传输相关
// ============================================================

enum class StreamEventType {
    DATA,
    HEADER,
    ERROR,
    DONE
};

struct StreamEvent {
    StreamEventType type;
    std::string data;
    long statusCode = 0;
    std::unordered_map<std::string, std::string> headers;
};

class StreamSession {
public:
    explicit StreamSession(uint32_t id);
    ~StreamSession();

    uint32_t getId() const { return sessionId; }
    void Start(const std::string& url, const FetchOptionsData& opts);
    void Abort();
    std::vector<StreamEvent> DrainEvents();
    bool IsFinished() const { return finished.load(); }

private:
    uint32_t sessionId;
    std::atomic<bool> aborted{false};
    std::atomic<bool> finished{false};

    std::mutex eventMutex;
    std::vector<StreamEvent> pendingEvents;

    void PushEvent(StreamEvent evt);

    static size_t StreamWriteCallback(void* contents, size_t size, size_t nmemb, void* userp);
    static size_t StreamHeaderCallback(char* buffer, size_t size, size_t nitems, void* userp);

    bool headerSent = false;
    long currentStatus = 0;
    std::unordered_map<std::string, std::string> currentHeaders;
    CURL* curlHandle = nullptr;
};

// ============================================================
// WebSocket 相关 (手动协议实现，兼容低版本 libcurl)
// ============================================================

enum class WSEventType {
    OPEN,
    MESSAGE,
    BINARY,
    CLOSE,
    ERROR,
    PONG
};

struct WSEvent {
    WSEventType type;
    std::string data;
    uint16_t closeCode = 0;
};

enum class WSReadyState {
    CONNECTING = 0,
    OPEN = 1,
    CLOSING = 2,
    CLOSED = 3
};

class WebSocketSession {
public:
    explicit WebSocketSession(uint32_t id);
    ~WebSocketSession();

    uint32_t getId() const { return sessionId; }

    void Connect(const std::string& url, const std::vector<std::string>& protocols,
                 const std::unordered_map<std::string, std::string>& headers,
                 bool verifySSL);

    void Send(const std::string& data, bool binary = false);
    void Close(uint16_t code = 1000, const std::string& reason = "");
    void Ping(const std::string& data = "");

    std::vector<WSEvent> DrainEvents();
    WSReadyState GetReadyState() const { return readyState.load(); }
    bool IsTerminated() const { return readyState.load() == WSReadyState::CLOSED; }

private:
    uint32_t sessionId;
    std::atomic<WSReadyState> readyState{WSReadyState::CONNECTING};

    CURL* curlHandle = nullptr;
    curl_socket_t sockfd = CURL_SOCKET_BAD;
    std::thread recvThread;

    std::mutex eventMutex;
    std::vector<WSEvent> pendingEvents;

    std::mutex sendMutex;
    std::atomic<bool> shouldClose{false};

    void PushEvent(WSEvent evt);
    void RecvLoop();

    // WebSocket 帧手动编解码
    bool DoHandshake(const std::string& host, const std::string& path, int port,
                     const std::vector<std::string>& protocols,
                     const std::unordered_map<std::string, std::string>& extraHeaders);
    bool SendFrame(uint8_t opcode, const void* data, size_t len);
    bool ReadFrame(uint8_t& opcode, std::string& payload);
    bool RawSend(const void* data, size_t len);
    bool RawRecv(void* buf, size_t len);
    bool WaitReadable(int timeoutMs);

    // 帧接收缓冲
    std::string recvBuffer;
};

// ============================================================
// 异步任务管理器
// ============================================================

class FetchAsyncManager {
public:
    using Callback = std::function<void()>;

    static void EnqueueRequest(const std::string& url, const FetchOptionsData& opts,
                               JSContext* ctx, JSValue resolveFunc, JSValue rejectFunc);

    static uint32_t CreateStream(const std::string& url, const FetchOptionsData& opts);
    static StreamSession* GetStream(uint32_t id);
    static void DestroyStream(uint32_t id);

    static uint32_t CreateWebSocket(const std::string& url,
                                     const std::vector<std::string>& protocols,
                                     const std::unordered_map<std::string, std::string>& headers,
                                     bool verifySSL);
    static WebSocketSession* GetWebSocket(uint32_t id);
    static void DestroyWebSocket(uint32_t id);

    static void Update();

private:
    struct TaskResult {
        JSContext* ctx;
        JSValue resolveFunc;
        JSValue rejectFunc;
        FetchResponseData data;
    };

    static std::mutex queueMutex;
    static std::queue<TaskResult> resultQueue;

    static std::mutex streamMutex;
    static std::unordered_map<uint32_t, std::unique_ptr<StreamSession>> streams;

    static std::mutex wsMutex;
    static std::unordered_map<uint32_t, std::unique_ptr<WebSocketSession>> webSockets;

    static std::atomic<uint32_t> nextId;
};

// ============================================================
// Bridge 类
// ============================================================

class FetchBridge {
public:
    static JSValue CreateClass(JQUTIL_NS::JQModuleEnv* env);

    static JSValue JsFetch(JSContext* ctx, JSValueConst this_val, int argc, JSValueConst* argv);
    static JSValue JsFetchStream(JSContext* ctx, JSValueConst this_val, int argc, JSValueConst* argv);
    static JSValue JsWebSocketConstructor(JSContext* ctx, JSValueConst new_target, int argc, JSValueConst* argv);

    static JSValue JsWsSend(JSContext* ctx, JSValueConst this_val, int argc, JSValueConst* argv);
    static JSValue JsWsClose(JSContext* ctx, JSValueConst this_val, int argc, JSValueConst* argv);
    static JSValue JsWsPing(JSContext* ctx, JSValueConst this_val, int argc, JSValueConst* argv);
    static JSValue JsWsPoll(JSContext* ctx, JSValueConst this_val, int argc, JSValueConst* argv);
    static JSValue JsWsGetReadyState(JSContext* ctx, JSValueConst this_val, int argc, JSValueConst* argv);
    static JSValue JsWsDestroy(JSContext* ctx, JSValueConst this_val, int argc, JSValueConst* argv);

    static JSValue JsStreamPoll(JSContext* ctx, JSValueConst this_val, int argc, JSValueConst* argv);
    static JSValue JsStreamAbort(JSContext* ctx, JSValueConst this_val, int argc, JSValueConst* argv);
    static JSValue JsStreamDestroy(JSContext* ctx, JSValueConst this_val, int argc, JSValueConst* argv);
    static JSValue JsStreamIsFinished(JSContext* ctx, JSValueConst this_val, int argc, JSValueConst* argv);
};
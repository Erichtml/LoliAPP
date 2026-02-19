#pragma once

#include <string>
#include <unordered_map>
#include <memory>
#include <vector>
#include <functional>
#include <mutex>
#include <queue>
#include <thread>
#include <curl/curl.h>
#include "jqutil_v2/jqutil.h"

// --- 数据结构 (纯 C++，不含 JSValue) ---

struct FetchResponseData {
    bool success;           // 请求是否成功 (网络层面)
    long status;            // HTTP 状态码
    std::string body;       // 响应体
    std::string errorMsg;   // 如果 success 为 false，这里存储错误信息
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

// --- 异步任务管理器 ---
// 负责跨线程通信，确保 JS 只在主线程执行
class FetchAsyncManager {
public:
    using Callback = std::function<void()>;

    // 将任务投递到后台线程
    static void EnqueueRequest(const std::string& url, const FetchOptionsData& opts, 
                               JSContext* ctx, JSValue resolveFunc, JSValue rejectFunc);

    // **重要**：必须在主线程的 Loop 中调用此函数 (例如每一帧或定时器)
    // 用于处理后台线程完成的任务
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
};

// --- Bridge 类 ---
class FetchBridge {
public:
    static JSValue CreateClass(JQUTIL_NS::JQModuleEnv* env);
    
    // JS: fetch(url, options) -> Promise
    static JSValue JsFetch(JSContext *ctx, JSValueConst this_val, int argc, JSValueConst *argv);
};
#include "Fetch.hpp"
#include <algorithm>
#include <iostream>

// ==========================================
// 1. LibCurl 核心执行逻辑 (静态、同步、无JS依赖)
// ==========================================

static size_t WriteCallback(void *contents, size_t size, size_t nmemb, void *userp) {
    ((std::string*)userp)->append((char*)contents, size * nmemb);
    return size * nmemb;
}

static size_t HeaderCallback(char *buffer, size_t size, size_t nitems, void *userp) {
    auto *headers = (std::unordered_map<std::string, std::string> *)userp;
    std::string line(buffer, size * nitems);
    // 简单的 Header 解析，容错处理
    size_t colon = line.find(':');
    if (colon != std::string::npos) {
        std::string key = line.substr(0, colon);
        std::string val = line.substr(colon + 1);
        // Trim
        key.erase(0, key.find_first_not_of(" \t\r\n")); key.erase(key.find_last_not_of(" \t\r\n") + 1);
        val.erase(0, val.find_first_not_of(" \t\r\n")); val.erase(val.find_last_not_of(" \t\r\n") + 1);
        (*headers)[key] = val;
    }
    return size * nitems;
}

// 执行具体的网络请求，绝不抛出异常，只返回结果结构体
static FetchResponseData ExecuteCurlInternal(const std::string& url, const FetchOptionsData& options) {
    FetchResponseData result;
    result.url = url;
    result.success = false;

    CURL *curl = curl_easy_init();
    if (!curl) {
        result.errorMsg = "Failed to initialize CURL";
        return result;
    }
    
    // 使用 shared_ptr 确保 curl 被清理，即使发生意外
    std::unique_ptr<CURL, decltype(&curl_easy_cleanup)> curlGuard(curl, curl_easy_cleanup);

    struct curl_slist *headerList = nullptr;

    // 设置基本参数
    curl_easy_setopt(curl, CURLOPT_URL, url.c_str());
    curl_easy_setopt(curl, CURLOPT_TIMEOUT, options.timeout);
    curl_easy_setopt(curl, CURLOPT_FOLLOWLOCATION, options.followRedirects ? 1L : 0L);
    curl_easy_setopt(curl, CURLOPT_SSL_VERIFYPEER, options.verifySSL ? 1L : 0L);
    curl_easy_setopt(curl, CURLOPT_SSL_VERIFYHOST, options.verifySSL ? 2L : 0L);
    
    // 屏蔽信号，防止多线程 Crash
    curl_easy_setopt(curl, CURLOPT_NOSIGNAL, 1L);

    // 绑定回调
    curl_easy_setopt(curl, CURLOPT_WRITEFUNCTION, WriteCallback);
    curl_easy_setopt(curl, CURLOPT_WRITEDATA, &result.body);
    curl_easy_setopt(curl, CURLOPT_HEADERFUNCTION, HeaderCallback);
    curl_easy_setopt(curl, CURLOPT_HEADERDATA, &result.headers);

    // 设置 Headers
    for (const auto& [k, v] : options.headers) {
        headerList = curl_slist_append(headerList, (k + ": " + v).c_str());
    }
    if (headerList) curl_easy_setopt(curl, CURLOPT_HTTPHEADER, headerList);
    std::unique_ptr<struct curl_slist, decltype(&curl_slist_free_all)> headerGuard(headerList, curl_slist_free_all);

    // 设置 Method 和 Body
    std::string method = options.method;
    std::transform(method.begin(), method.end(), method.begin(), ::toupper);
    
    if (method == "POST" || method == "PUT" || method == "PATCH") {
        if (method == "POST") curl_easy_setopt(curl, CURLOPT_POST, 1L);
        else curl_easy_setopt(curl, CURLOPT_CUSTOMREQUEST, method.c_str());
        
        if (!options.body.empty()) {
            curl_easy_setopt(curl, CURLOPT_POSTFIELDS, options.body.c_str());
            curl_easy_setopt(curl, CURLOPT_POSTFIELDSIZE, (long)options.body.length());
        }
    } else if (method != "GET") {
        curl_easy_setopt(curl, CURLOPT_CUSTOMREQUEST, method.c_str());
    }

    // 执行
    CURLcode res = curl_easy_perform(curl);
    
    if (res == CURLE_OK) {
        result.success = true;
        curl_easy_getinfo(curl, CURLINFO_RESPONSE_CODE, &result.status);
    } else {
        result.success = false;
        result.errorMsg = curl_easy_strerror(res);
    }

    return result;
}

// ==========================================
// 2. 异步管理器实现
// ==========================================

std::mutex FetchAsyncManager::queueMutex;
std::queue<FetchAsyncManager::TaskResult> FetchAsyncManager::resultQueue;

void FetchAsyncManager::EnqueueRequest(const std::string& url, const FetchOptionsData& opts, 
                                       JSContext* ctx, JSValue resolveFunc, JSValue rejectFunc) {
    // 启动一个 detach 的线程 (简单粗暴，生产环境建议用线程池)
    std::thread([=]() {
        // --- 此处在后台线程运行 ---
        FetchResponseData data = ExecuteCurlInternal(url, opts);

        // 加锁将结果放入队列
        std::lock_guard<std::mutex> lock(queueMutex);
        resultQueue.push({ctx, resolveFunc, rejectFunc, data});
    }).detach();
}

void FetchAsyncManager::Update() {
    // --- 此处在主线程运行 ---
    std::lock_guard<std::mutex> lock(queueMutex);
    
    while (!resultQueue.empty()) {
        TaskResult task = resultQueue.front();
        resultQueue.pop();

        JSContext* ctx = task.ctx;
        
        if (task.data.success) {
            // 构建 JS Response 对象
            JSValue resObj = JS_NewObject(ctx);
            JS_SetPropertyStr(ctx, resObj, "status", JS_NewInt32(ctx, task.data.status));
            JS_SetPropertyStr(ctx, resObj, "ok", JS_NewBool(ctx, (task.data.status >= 200 && task.data.status < 300)));
            JS_SetPropertyStr(ctx, resObj, "url", JS_NewString(ctx, task.data.url.c_str()));
            JS_SetPropertyStr(ctx, resObj, "_body", JS_NewString(ctx, task.data.body.c_str()));
            
            // 辅助方法: text()
            JS_SetPropertyStr(ctx, resObj, "text", JS_NewCFunction(ctx, [](JSContext *ctx, JSValueConst this_val, int argc, JSValueConst *argv) {
                // 返回 _body 字符串
                return JS_GetPropertyStr(ctx, this_val, "_body");
            }, "text", 0));

            // 辅助方法: json()
            JS_SetPropertyStr(ctx, resObj, "json", JS_NewCFunction(ctx, [](JSContext *ctx, JSValueConst this_val, int argc, JSValueConst *argv) {
                JSValue bodyVal = JS_GetPropertyStr(ctx, this_val, "_body");
                const char* cstr = JS_ToCString(ctx, bodyVal);
                JSValue jsonVal = JS_ParseJSON(ctx, cstr, strlen(cstr), "<fetch>");
                JS_FreeCString(ctx, cstr);
                JS_FreeValue(ctx, bodyVal);
                return jsonVal;
            }, "json", 0));

            // 调用 resolve(response)
            JSValue ret = JS_Call(ctx, task.resolveFunc, JS_UNDEFINED, 1, &resObj);
            JS_FreeValue(ctx, ret);
            JS_FreeValue(ctx, resObj);
        } else {
            // 调用 reject(errorMsg)
            JSValue errorMsg = JS_NewString(ctx, task.data.errorMsg.c_str());
            JSValue ret = JS_Call(ctx, task.rejectFunc, JS_UNDEFINED, 1, &errorMsg);
            JS_FreeValue(ctx, ret);
            JS_FreeValue(ctx, errorMsg);
        }

        // 释放 JS 函数引用 (因为我们在 JSFetch 中 Dup 了)
        JS_FreeValue(ctx, task.resolveFunc);
        JS_FreeValue(ctx, task.rejectFunc);
    }
}

// ==========================================
// 3. QuickJS 绑定层 (Bridge)
// ==========================================

JSValue FetchBridge::CreateClass(JQUTIL_NS::JQModuleEnv* env) {
    JSContext *ctx = env->getContext();
    JSValue obj = JS_NewObject(ctx);
    JS_SetPropertyStr(ctx, obj, "fetch", JS_NewCFunction(ctx, FetchBridge::JsFetch, "fetch", 2));
    
    // **重要**: 可以在这里暴露一个 tick 函数，或者由 C++ 全局定时器调用
    // 为了方便 JS 手动驱动 (如果需要)，暴露一个 update 方法
    JS_SetPropertyStr(ctx, obj, "__update", JS_NewCFunction(ctx, [](JSContext*, JSValueConst, int, JSValueConst*) {
        FetchAsyncManager::Update();
        return JS_UNDEFINED;
    }, "__update", 0));
    
    return obj;
}

// 辅助：安全解析 Options，不抛异常
static FetchOptionsData SafeParseOptions(JSContext *ctx, JSValueConst jsOpts) {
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
    
    // Headers 遍历解析
    JSValue h = JS_GetPropertyStr(ctx, jsOpts, "headers");
    if (JS_IsObject(h)) {
        JSPropertyEnum *tab;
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

JSValue FetchBridge::JsFetch(JSContext *ctx, JSValueConst this_val, int argc, JSValueConst *argv) {
    // 1. 创建 Promise
    JSValue resolving_funcs[2];
    JSValue promise = JS_NewPromiseCapability(ctx, resolving_funcs); // [0]=resolve, [1]=reject

    // 2. 防御性参数检查
    if (argc < 1) {
        JSValue err = JS_NewString(ctx, "fetch: URL is required");
        JS_Call(ctx, resolving_funcs[1], JS_UNDEFINED, 1, &err);
        JS_FreeValue(ctx, err);
        JS_FreeValue(ctx, resolving_funcs[0]);
        JS_FreeValue(ctx, resolving_funcs[1]);
        return promise;
    }

    std::string url;
    const char* urlCStr = JS_ToCString(ctx, argv[0]);
    if (!urlCStr) {
        JSValue err = JS_NewString(ctx, "fetch: Invalid URL format");
        JS_Call(ctx, resolving_funcs[1], JS_UNDEFINED, 1, &err);
        JS_FreeValue(ctx, err);
        JS_FreeValue(ctx, resolving_funcs[0]);
        JS_FreeValue(ctx, resolving_funcs[1]);
        return promise;
    }
    url = urlCStr;
    JS_FreeCString(ctx, urlCStr);

    // 3. 解析 Options (安全模式，不报错)
    FetchOptionsData opts;
    if (argc >= 2) {
        opts = SafeParseOptions(ctx, argv[1]);
    }

    // 4. 将任务移交给 AsyncManager
    // 注意：我们需要 Dup 函数指针，因为 JSFetch 返回后这两个值会被 GC，除非我们持有引用
    // Manager 在回调完成后会负责 Free 它们
    FetchAsyncManager::EnqueueRequest(
        url, 
        opts, 
        ctx, 
        JS_DupValue(ctx, resolving_funcs[0]), // 复制 resolve
        JS_DupValue(ctx, resolving_funcs[1])  // 复制 reject
    );

    // 释放本地的引用 (Manager 已经 Dup 了)
    JS_FreeValue(ctx, resolving_funcs[0]);
    JS_FreeValue(ctx, resolving_funcs[1]);

    return promise;
}
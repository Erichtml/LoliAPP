#pragma once
#include <string>
#include <cstring>
#include <map>
#include <mutex>
#include "jqutil_v2/jqutil.h"

// ── PageContext ────────────────────────────────────
// 在 C++ 侧追踪可信应用包内的当前页面，对误用桥接方法做路由约束
// 页面身份由 app.js 劫持 $falcon.navTo 注入 _pageKey,
// base-page.js 在 onLoad 时通过 bridge.__pageContext.setPageId() 设置
//
// setPageId 对应用 JS 可见，因此这不是针对恶意或被篡改 JS 的安全边界。
// 真正危险的 SystemManager 操作仍保留原项目自身的确认和进程策略。
// ───────────────────────────────────────────────────

class PageContext {
public:
    static PageContext& Instance();

    void SetCurrentPage(JSContext* ctx, const char* pageKey);
    std::string GetCurrentPage(JSContext* ctx) const;
    bool IsCurrentPage(JSContext* ctx, const char* pageKey) const;
    bool CheckMethodCall(JSContext* ctx, const char* module, const char* method) const;

    static JSValue CreateClass(JQUTIL_NS::JQModuleEnv* env);

private:
    PageContext() = default;
    mutable std::mutex mutex_;
    std::map<JSContext*, std::string> currentPages_;
};

// 桥接方法入口权限校验宏
#define CHECK_PERMISSION(mod, meth) \
    do { \
        if (!PageContext::Instance().CheckMethodCall(ctx, (mod), (meth))) { \
            JS_ThrowTypeError(ctx, "[权限拒绝] 未知页面禁止调用 " mod "." meth); \
            return; \
        } \
    } while(0)

#define CHECK_PERMISSION_R(mod, meth, retval) \
    do { \
        if (!PageContext::Instance().CheckMethodCall(ctx, (mod), (meth))) { \
            return JS_ThrowTypeError(ctx, "[权限拒绝] 未知页面禁止调用 " mod "." meth); \
        } \
    } while(0); (void)(retval)

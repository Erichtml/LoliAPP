#include "Shell/Shell.h"
#include "loli_log.h"
#include <array>
#include <cstdio>
#include <sys/wait.h>

// --- ShellExecutor 实现 ---
ShellResult ShellExecutor::Execute(const std::string& command) {
    ShellResult result{-1, ""};
    std::string cmd_with_redirect = command + " 2>&1";
    
    FILE* pipe = popen(cmd_with_redirect.c_str(), "r");
    if (!pipe) {
        result.output = "Error: Failed to open pipe.";
        loli_log("[Shell] popen 失败: cmd=%s", cmd_with_redirect.c_str());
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

// --- ShellBridge 实现 ---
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

// 供 bridge.cpp 调用，封装了模板创建过程
JSValue ShellBridge::CreateClass(JQUTIL_NS::JQModuleEnv* env) {
    JQUTIL_NS::JQFunctionTemplateRef tpl = JQUTIL_NS::JQFunctionTemplate::New(env, "Shell");
    
    tpl->InstanceTemplate()->setObjectCreator([]() {
        return new ShellBridge();
    });

    tpl->SetProtoMethod("exec", &ShellBridge::exec);
    return tpl->CallConstructor();
}
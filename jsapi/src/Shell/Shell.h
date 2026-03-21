#ifndef SHELL_H
#define SHELL_H

#include "jqutil_v2/jqutil.h"
#include <string>

// 结果结构体
struct ShellResult {
    int code;
    std::string output;
};

// 执行器类
class ShellExecutor {
public:
    static ShellResult Execute(const std::string& command);
};

// 桥接类
class ShellBridge : public JQUTIL_NS::JQBaseObject {
public:
    // JS 方法：exec
    void exec(JQUTIL_NS::JQFunctionInfo &info);

    // 辅助静态方法：用于在 bridge.cpp 中初始化 JS 类
    static JSValue CreateClass(JQUTIL_NS::JQModuleEnv* env);
};

#endif
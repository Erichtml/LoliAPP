#ifndef SHELL_H
#define SHELL_H

#include "jqutil_v2/jqutil.h"
#include "loli_log.h"
#include <string>
#include <mutex>
#include <atomic>

struct ShellResult { int code; std::string output; };

class ShellExecutor {
public:
    static ShellResult Execute(const std::string& command);
};

class ShellBridge : public JQUTIL_NS::JQBaseObject {
public:
    ShellBridge();
    ~ShellBridge() override;

    // 普通命令执行
    void exec(JQUTIL_NS::JQFunctionInfo& info);

    // PTY 终端接口（完整交互式终端，支持 vim 等）
    void openPty(JQUTIL_NS::JQFunctionInfo& info);   // openPty(cols=80, rows=20) → bool
    void writePty(JQUTIL_NS::JQFunctionInfo& info);  // writePty(str) → bool
    void readPty(JQUTIL_NS::JQFunctionInfo& info);   // readPty() → str (非阻塞)
    void closePty(JQUTIL_NS::JQFunctionInfo& info);  // closePty()
    void resizePty(JQUTIL_NS::JQFunctionInfo& info); // resizePty(cols, rows)
    void isPtyRunning(JQUTIL_NS::JQFunctionInfo& info); // isPtyRunning() → bool

    static JSValue CreateClass(JQUTIL_NS::JQModuleEnv* env);

private:
    int      ptyMaster_ = -1;
    pid_t    ptyPid_    = -1;
    int      ptyCols_   = 80;
    int      ptyRows_   = 20;
    std::mutex ptyMtx_;
    void closePtyInternal();
};

#endif

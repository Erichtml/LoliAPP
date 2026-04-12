#include "Shell/Shell.h"
#include <array>
#include <cstdio>
#include <cstring>
#include <cerrno>
#include <unistd.h>
#include <fcntl.h>
#include <signal.h>
#include <sys/wait.h>
#include <sys/ioctl.h>
#include <termios.h>
#include <stdlib.h>  // posix_openpt, grantpt, unlockpt, ptsname

// ── 普通命令执行 ─────────────────────────────────────────────
ShellResult ShellExecutor::Execute(const std::string& command) {
    ShellResult result{-1, ""};
    std::string cmd = command + " 2>&1";
    FILE* pipe = popen(cmd.c_str(), "r");
    if (!pipe) {
        LOG_E("[Shell] popen 失败: %s", strerror(errno));
        result.output = "Error: popen failed";
        return result;
    }
    std::array<char, 512> buf;
    while (fgets(buf.data(), buf.size(), pipe))
        result.output += buf.data();
    int st = pclose(pipe);
    if (WIFEXITED(st)) result.code = WEXITSTATUS(st);
    return result;
}

void ShellBridge::exec(JQUTIL_NS::JQFunctionInfo& info) {
    JSContext* ctx = info.GetContext();
    if (info.Length() < 1 || !JS_IsString(info[0])) {
        JS_ThrowTypeError(ctx, "exec: 需要字符串命令"); return;
    }
    const char* cstr = JS_ToCString(ctx, info[0]);
    if (!cstr) return;
    std::string cmd = cstr;
    JS_FreeCString(ctx, cstr);

    ShellResult res = ShellExecutor::Execute(cmd);
    JSValue obj = JS_NewObject(ctx);
    JS_SetPropertyStr(ctx, obj, "code",   JS_NewInt32(ctx,  res.code));
    JS_SetPropertyStr(ctx, obj, "output", JS_NewString(ctx, res.output.c_str()));
    info.GetReturnValue().Set(obj);
}

// ── PTY 实现 ─────────────────────────────────────────────────
ShellBridge::ShellBridge() {}

ShellBridge::~ShellBridge() { closePtyInternal(); }

void ShellBridge::closePtyInternal() {
    if (ptyPid_ > 0) {
        kill(ptyPid_, SIGHUP);
        kill(ptyPid_, SIGKILL);
        waitpid(ptyPid_, nullptr, 0);
        ptyPid_ = -1;
    }
    if (ptyMaster_ >= 0) {
        close(ptyMaster_);
        ptyMaster_ = -1;
    }
}

void ShellBridge::openPty(JQUTIL_NS::JQFunctionInfo& info) {
    JSContext* ctx = info.GetContext();
    std::lock_guard<std::mutex> lk(ptyMtx_);

    // 关闭旧的
    closePtyInternal();

    ptyCols_ = 80; ptyRows_ = 20;
    if (info.Length() >= 1) { int32_t v=80; JS_ToInt32(ctx,&v,info[0]); ptyCols_=v; }
    if (info.Length() >= 2) { int32_t v=20; JS_ToInt32(ctx,&v,info[1]); ptyRows_=v; }

    // 使用 POSIX PTY API
    int master = posix_openpt(O_RDWR | O_NOCTTY);
    if (master < 0) {
        LOG_E("[Shell] posix_openpt 失败: %s", strerror(errno));
        info.GetReturnValue().Set(JS_NewBool(ctx, false)); return;
    }
    if (grantpt(master) < 0 || unlockpt(master) < 0) {
        LOG_E("[Shell] grantpt/unlockpt 失败: %s", strerror(errno));
        close(master);
        info.GetReturnValue().Set(JS_NewBool(ctx, false)); return;
    }

    char slave_name[256];
    strncpy(slave_name, ptsname(master), sizeof(slave_name)-1);
    slave_name[sizeof(slave_name)-1] = '\0';

    // 设置终端大小
    struct winsize ws;
    ws.ws_col = (unsigned short)ptyCols_;
    ws.ws_row = (unsigned short)ptyRows_;
    ws.ws_xpixel = 0; ws.ws_ypixel = 0;
    ioctl(master, TIOCSWINSZ, &ws);

    // 设置 master 非阻塞（读时不阻塞）
    int flags = fcntl(master, F_GETFL, 0);
    fcntl(master, F_SETFL, flags | O_NONBLOCK);

    pid_t pid = fork();
    if (pid < 0) {
        LOG_E("[Shell] PTY fork 失败: %s", strerror(errno));
        close(master);
        info.GetReturnValue().Set(JS_NewBool(ctx, false)); return;
    }

    if (pid == 0) {
        // 子进程：成为会话领导，绑定到 slave
        setsid();
        int slave = open(slave_name, O_RDWR | O_NOCTTY);
        if (slave < 0) _exit(1);
        ioctl(slave, TIOCSCTTY, 0);
        ioctl(slave, TIOCSWINSZ, &ws);
        dup2(slave, STDIN_FILENO);
        dup2(slave, STDOUT_FILENO);
        dup2(slave, STDERR_FILENO);
        if (slave > STDERR_FILENO) close(slave);
        close(master);

        // 设置环境
        setenv("TERM",       "xterm-256color", 1);
        setenv("COLORTERM",  "truecolor",      1);
        setenv("HOME",       "/root",          1);
        setenv("PATH",       "/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin", 1);
        setenv("LANG",       "zh_CN.UTF-8",    1);

        // 启动 shell
        execlp("bash", "bash", "--login", (char*)nullptr);
        execlp("sh",   "sh",   "-l",      (char*)nullptr);
        _exit(1);
    }

    ptyMaster_ = master;
    ptyPid_    = pid;
    LOG_D("[Shell] PTY 已打开 pid=%d master=%d size=%dx%d", (int)pid, master, ptyCols_, ptyRows_);
    info.GetReturnValue().Set(JS_NewBool(ctx, true));
}

void ShellBridge::writePty(JQUTIL_NS::JQFunctionInfo& info) {
    JSContext* ctx = info.GetContext();
    if (info.Length() < 1 || ptyMaster_ < 0) {
        info.GetReturnValue().Set(JS_NewBool(ctx, false)); return;
    }
    const char* p = JS_ToCString(ctx, info[0]);
    if (!p) { info.GetReturnValue().Set(JS_NewBool(ctx, false)); return; }
    std::string s = p;
    JS_FreeCString(ctx, p);

    // 切换为阻塞写
    int fl = fcntl(ptyMaster_, F_GETFL, 0);
    fcntl(ptyMaster_, F_SETFL, fl & ~O_NONBLOCK);

    // 循环写入，防止 PTY 主端部分写入截断多字节字符串
    size_t total = 0;
    while (total < s.size()) {
        ssize_t n = write(ptyMaster_, s.data() + total, s.size() - total);
        if (n < 0) {
            if (errno == EINTR) continue;
            break;
        }
        total += (size_t)n;
    }
    fcntl(ptyMaster_, F_SETFL, fl);  // 恢复非阻塞
    info.GetReturnValue().Set(JS_NewBool(ctx, total == s.size()));
}

void ShellBridge::readPty(JQUTIL_NS::JQFunctionInfo& info) {
    JSContext* ctx = info.GetContext();
    if (ptyMaster_ < 0) {
        info.GetReturnValue().Set(JS_NewString(ctx, "")); return;
    }
    // 非阻塞读，最多 4096 字节
    char buf[4096];
    ssize_t n = read(ptyMaster_, buf, sizeof(buf)-1);
    if (n > 0) {
        buf[n] = '\0';
        info.GetReturnValue().Set(JS_NewStringLen(ctx, buf, (size_t)n));
    } else {
        info.GetReturnValue().Set(JS_NewString(ctx, ""));
    }
}

void ShellBridge::closePty(JQUTIL_NS::JQFunctionInfo& info) {
    std::lock_guard<std::mutex> lk(ptyMtx_);
    closePtyInternal();
    LOG_D("[Shell] PTY 已关闭");
}

void ShellBridge::resizePty(JQUTIL_NS::JQFunctionInfo& info) {
    JSContext* ctx = info.GetContext();
    if (info.Length() < 2 || ptyMaster_ < 0) return;
    int32_t cols=80, rows=20;
    JS_ToInt32(ctx, &cols, info[0]);
    JS_ToInt32(ctx, &rows, info[1]);
    ptyCols_ = cols; ptyRows_ = rows;
    struct winsize ws;
    ws.ws_col=(unsigned short)cols; ws.ws_row=(unsigned short)rows;
    ws.ws_xpixel=0; ws.ws_ypixel=0;
    ioctl(ptyMaster_, TIOCSWINSZ, &ws);
    // 通知子进程窗口大小改变
    if (ptyPid_ > 0) kill(ptyPid_, SIGWINCH);
    LOG_D("[Shell] PTY 大小调整: %dx%d", cols, rows);
}

void ShellBridge::isPtyRunning(JQUTIL_NS::JQFunctionInfo& info) {
    bool running = false;
    if (ptyPid_ > 0 && ptyMaster_ >= 0) {
        int st;
        pid_t r = waitpid(ptyPid_, &st, WNOHANG);
        if (r == 0) { running = true; }
        else if (r > 0) { ptyPid_ = -1; }
    }
    info.GetReturnValue().Set(JS_NewBool(info.GetContext(), running));
}

// ── 模块注册 ─────────────────────────────────────────────────
JSValue ShellBridge::CreateClass(JQUTIL_NS::JQModuleEnv* env) {
    auto tpl = JQUTIL_NS::JQFunctionTemplate::New(env, "Shell");
    tpl->InstanceTemplate()->setObjectCreator([]() { return new ShellBridge(); });
    tpl->SetProtoMethod("exec",        &ShellBridge::exec);
    tpl->SetProtoMethod("openPty",     &ShellBridge::openPty);
    tpl->SetProtoMethod("writePty",    &ShellBridge::writePty);
    tpl->SetProtoMethod("readPty",     &ShellBridge::readPty);
    tpl->SetProtoMethod("closePty",    &ShellBridge::closePty);
    tpl->SetProtoMethod("resizePty",   &ShellBridge::resizePty);
    tpl->SetProtoMethod("isPtyRunning",&ShellBridge::isPtyRunning);
    return tpl->CallConstructor();
}

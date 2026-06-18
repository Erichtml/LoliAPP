#ifndef SHELL_H
#define SHELL_H

#include "jqutil_v2/jqutil.h"
#include <string>
#include <atomic>
#include <memory>
#include <mutex>
#include <thread>

struct ShellResult {
    int code;
    std::string output;
};

class ShellExecutor {
public:
    static ShellResult Execute(const std::string& command);
};

class ShellBridge : public JQUTIL_NS::JQBaseObject {
public:
    ShellBridge();

    void exec(JQUTIL_NS::JQFunctionInfo &info);
    void getSystemStatus(JQUTIL_NS::JQFunctionInfo &info);
    void getWlan0Address(JQUTIL_NS::JQFunctionInfo &info);
    void setBtQuality(JQUTIL_NS::JQFunctionInfo &info);
    void toggleAdb(JQUTIL_NS::JQFunctionInfo &info);
    void reloadDriver(JQUTIL_NS::JQFunctionInfo &info);

    void getScreenSize(JQUTIL_NS::JQFunctionInfo &info);

    void execAsync(JQUTIL_NS::JQAsyncInfo &info);
    void getBatteryInfoAsync(JQUTIL_NS::JQAsyncInfo &info);
    void getFileSizeAsync(JQUTIL_NS::JQAsyncInfo &info);
    void readFileChunkBase64Async(JQUTIL_NS::JQAsyncInfo &info);

    void startLocalHttpServer(JQUTIL_NS::JQFunctionInfo &info);
    void stopLocalHttpServer(JQUTIL_NS::JQFunctionInfo &info);
    void getLocalHttpServerInfo(JQUTIL_NS::JQFunctionInfo &info);
    void getLocalFileUrl(JQUTIL_NS::JQFunctionInfo &info);
    void getAbsoluteFileUrl(JQUTIL_NS::JQFunctionInfo &info);
    void openSystemVideo(JQUTIL_NS::JQFunctionInfo &info);

    static JSValue CreateClass(JQUTIL_NS::JQModuleEnv* env);

private:
    int32_t cfg_width = 280;
    int32_t cfg_height = 936;
    int32_t cfg_rotation = 0;
    void loadConfig();

    std::mutex httpServerMutex;
    std::atomic<bool> httpServerRunning{false};
    std::atomic<bool> httpServerReady{false};
    std::atomic<int>  httpServerFd{-1};          // 改为 atomic<int>
    int httpServerPort = 18080;
    std::string httpServerHost = "127.0.0.1";
    std::string httpServerRoot = "/";
    std::string httpServerLastError;

    bool ensureHttpServer(const std::string& rootPath, const std::string& host, int port, int waitMs);
};

#endif
#pragma once

#include "Shell.hpp"
#include "JSShellHttp.hpp"
#include <jqutil_v2/jqutil.h>
#include <memory>
#include <mutex>
#include <string>
#include <atomic>
#include <thread>

using namespace JQUTIL_NS;

struct FileWriteOptions {
    std::string path;
    std::string content;
};

class JSShell : public JQPublishObject
{
private:
    std::unique_ptr<Shell> shell;
    std::mutex mutex;
    std::mutex httpServerMutex;
    std::unique_ptr<std::thread> httpServerThread;
    std::atomic<bool> httpServerRunning { false };
    int httpServerFd = -1;
    int httpServerPort = 18080;
    std::string httpServerHost = "0.0.0.0";
    std::string httpServerRoot = "/";

public:
    JSShell();
    ~JSShell();

    void initialize(JQFunctionInfo& info);
    void exec(JQAsyncInfo& info);
    void httpGet(JQAsyncInfo& info);
    void httpRequest(JQAsyncInfo& info);
    void httpDownload(JQAsyncInfo& info);
    void httpStream(JQAsyncInfo& info);
    void readFile(JQAsyncInfo& info);
    void writeFile(JQAsyncInfo& info);
    void fileExists(JQAsyncInfo& info);
    void removeFile(JQAsyncInfo& info);
    void makeDirs(JQAsyncInfo& info);
    void getMusicLibrary(JQAsyncInfo& info);
    void parseLyrics(JQAsyncInfo& info);
    void getDeviceInfo(JQAsyncInfo& info);
    void readConversationIndex(JQAsyncInfo& info);
    void listDirectory(JQAsyncInfo& info);
    void startLocalHttpServer(JQAsyncInfo& info);
    void stopLocalHttpServer(JQAsyncInfo& info);
    void getLocalHttpServerInfo(JQAsyncInfo& info);
    void getLocalFileUrl(JQAsyncInfo& info);
    void getAbsoluteFileUrl(JQAsyncInfo& info);

    static void registerHttpMethods(JQFunctionTemplateRef& tpl);
    static void registerFSMethods(JQFunctionTemplateRef& tpl);
    static void registerProcessMethods(JQFunctionTemplateRef& tpl);
    static void registerServerMethods(JQFunctionTemplateRef& tpl);
};

JSValue createShell(JQModuleEnv* env);

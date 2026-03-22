#include "jqutil_v2/jqutil.h" 
#include <jsmodules/JSCModuleExtension.h>
#include <jquick_config.h>

// 引入各模块头文件
#include "Shell/Shell.h"
#include "Video/Video.h"
#include "Files/Files.h"
#include "Fetch/Fetch.hpp"
#include "Spell/Spell.h"
#include "Datas/Datas.h"
#include "Photo/Photo.h"
#include "Fanqie/Fanqie.h"

static std::vector<std::string> exportList = { 
    "Shell", 
    "Video",
    "Files",
    "Fetch",
    "Spell",
    "Dbase",
    "Photo",
    "Fanqie"
};

static int module_init(JSContext *ctx, JSModuleDef *m) {
    // 日志系统：所有模块运行时错误写入 /userdata/applog/loli_s6_dev.txt
    loli_log_init();
    loli_log("[bridge] module_init 开始，S6 版本");

    auto env = JQUTIL_NS::JQModuleEnv::CreateModule(ctx, m, "bridge");
    
    env->setModuleExport("Shell", ShellBridge::CreateClass(env.get()));
    loli_log("[bridge] Shell 模块注册完成");
    env->setModuleExport("Video", VideoBridge::CreateClass(env.get()));
    loli_log("[bridge] Video 模块注册完成");
    env->setModuleExport("Files", FilesBridge::CreateClass(env.get()));
    loli_log("[bridge] Files 模块注册完成");
    env->setModuleExport("Fetch", FetchBridge::CreateClass(env.get()));
    loli_log("[bridge] Fetch 模块注册完成");
    env->setModuleExport("Spell", SpellBridge::CreateClass(env.get()));
    loli_log("[bridge] Spell 模块注册完成");
    env->setModuleExport("Dbase", DatasBridge::CreateClass(env.get()));
    loli_log("[bridge] Dbase 模块注册完成");
    env->setModuleExport("Photo", Photo::CreateClass(env.get()));
    loli_log("[bridge] Photo 模块注册完成（S6 占位实现）");
    env->setModuleExport("Fanqie", FanqieBridge::CreateClass(env.get()));
    loli_log("[bridge] Fanqie 模块注册完成");

    env->setModuleExportDone(JS_UNDEFINED, exportList);
    return 0;
}

DEF_MODULE_LOAD_FUNC_EXPORT(bridge, module_init, exportList);

extern "C" JQUICK_EXPORT void custom_init_jsapis() {
    loli_log("[bridge] custom_init_jsapis 注册 bridge 模块加载器");
    registerCModuleLoader("bridge", &bridge_module_load); 
}
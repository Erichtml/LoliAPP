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

static std::vector<std::string> exportList = { 
    "Shell", 
    "Video",
    "Files",
    "Fetch",
    "Spell",
    "Dbase",
    "Photo"
};

static int module_init(JSContext *ctx, JSModuleDef *m) {
    auto env = JQUTIL_NS::JQModuleEnv::CreateModule(ctx, m, "bridge");
    
    env->setModuleExport("Shell", ShellBridge::CreateClass(env.get()));
    env->setModuleExport("Video", VideoBridge::CreateClass(env.get()));
    env->setModuleExport("Files", FilesBridge::CreateClass(env.get()));
    env->setModuleExport("Fetch", FetchBridge::CreateClass(env.get()));
    env->setModuleExport("Spell", SpellBridge::CreateClass(env.get()));
    env->setModuleExport("Dbase", DatasBridge::CreateClass(env.get()));
    env->setModuleExport("Photo", Photo::CreateClass(env.get()));  // 这里改了

    env->setModuleExportDone(JS_UNDEFINED, exportList);
    return 0;
}

DEF_MODULE_LOAD_FUNC_EXPORT(bridge, module_init, exportList);

extern "C" JQUICK_EXPORT void custom_init_jsapis() {
    registerCModuleLoader("bridge", &bridge_module_load); 
}

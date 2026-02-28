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

// 1. 更新导出的 JS 变量名列表
static std::vector<std::string> exportList = { 
    "Shell", 
    "Video",
    "Files",
    "Fetch",
    "Spell",
    "Dbase"
};

// 模块初始化逻辑
static int module_init(JSContext *ctx, JSModuleDef *m) {
    // 创建模块环境，模块名为 "bridge"
    // 在 JS 中使用 const { Shell, Spell } = require('bridge'); 或 global.bridge.Spell
    auto env = JQUTIL_NS::JQModuleEnv::CreateModule(ctx, m, "bridge");
    
    // 导出类
    env->setModuleExport("Shell", ShellBridge::CreateClass(env.get()));
    env->setModuleExport("Video", VideoBridge::CreateClass(env.get()));
    env->setModuleExport("Files", FilesBridge::CreateClass(env.get()));

    // 导出异步 Fetch
    env->setModuleExport("Fetch", FetchBridge::CreateClass(env.get()));
    
    // 导出输入法引擎 Spell
    env->setModuleExport("Spell", SpellBridge::CreateClass(env.get()));

    // 导出数据存储 Dbase
    env->setModuleExport("Dbase", DatasBridge::CreateClass(env.get()));

    env->setModuleExportDone(JS_UNDEFINED, exportList);
    return 0;
}

// 定义模块加载函数
DEF_MODULE_LOAD_FUNC_EXPORT(bridge, module_init, exportList);

// 全局注册入口
extern "C" JQUICK_EXPORT void custom_init_jsapis() {
    registerCModuleLoader("bridge", &bridge_module_load); 
}
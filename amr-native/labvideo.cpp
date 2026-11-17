#include "Video/Video.h"
#include <jsmodules/JSCModuleExtension.h>
#include <jquick_config.h>
#include <JQuickContext.h>
#include <set>
static std::vector<std::string> exports={"Video"};
static bool registered=false;
static std::set<std::string> appids;
static void lifecycle(JQuick::LifecycleState state,const std::string& appid){if(state==JQuick::LC_STATE_DESTROYED&&appids.erase(appid))LabVideoBridge::ForceReleaseAll();}
static int init(JSContext*ctx,JSModuleDef*m){
 if(!registered){JQuick::registerAppLifecycle(&lifecycle);registered=true;}
 appids.insert(JQuick::getAppid(ctx));
 auto env=JQUTIL_NS::JQModuleEnv::CreateModule(ctx,m,"labvideo");
 env->setModuleExport("Video",LabVideoBridge::CreateClass(env.get()));env->setModuleExportDone(JS_UNDEFINED,exports);return 0;
}
DEF_MODULE_LOAD_FUNC_EXPORT(labvideo,init,exports);
extern "C" JQUICK_EXPORT void custom_init_jsapis(){registerCModuleLoader("labvideo",&labvideo_module_load);}

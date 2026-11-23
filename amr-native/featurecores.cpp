// Independent AI/CC parsers; transport stays in the single existing bridge.
#include <quickjs/quickjs.h>
#include <jsmodules/JSCModuleExtension.h>
#include <jquick_config.h>
#include "cores/ai/CoreLogic.h"
#include "cores/cc/CoreLogic.h"
#include <memory>
#include "private-store-js.hpp"
#include "camera-js.hpp"
#include "audio-js.hpp"
#include <JQuickContext.h>
#include <set>
static bool lifecycleRegistered=false;
static std::set<std::string> cameraApps;
static void coreLifecycle(JQuick::LifecycleState state,const std::string& appid){if(state==JQuick::LC_STATE_DESTROYED&&cameraApps.erase(appid)){localCamera().release();localAudio().command("stop");}}
static loliai_core::CoreLogic ai;
static lolicc_core::CoreLogic cc;
static JSValue invoke(JSContext*ctx,JSValueConst,int argc,JSValueConst*argv,int kind){
 if(argc<1)return JS_ThrowTypeError(ctx,"Core operation required");
 const char*raw=JS_ToCString(ctx,argv[0]);if(!raw)return JS_EXCEPTION;std::string op(raw);JS_FreeCString(ctx,raw);
 if(op=="version")return JS_NewInt32(ctx,1);
 JSValue encoded=argc>1?JS_JSONStringify(ctx,argv[1],JS_UNDEFINED,JS_UNDEFINED):JS_NewString(ctx,"{}");if(JS_IsException(encoded))return encoded;
 size_t len=0;const char*data=JS_ToCStringLen(ctx,&len,encoded);if(!data){JS_FreeValue(ctx,encoded);return JS_EXCEPTION;}
 std::string input(data,len);JS_FreeCString(ctx,data);JS_FreeValue(ctx,encoded);
 try{
  std::string out;
  if(kind==0){using namespace loliai_core;J in;if(!parse(input,in))throw std::runtime_error("Invalid or oversized AI input");
   if(op=="pollEvents"){
    J events=J::ofArr();for(const auto&e:get(in,"events").arr){auto type=str(get(e,"type"));
     if(type=="data"||type=="done"){auto packet=ai.feed(obj({{"id",get(in,"id")},{"chunk",type=="data"?get(e,"data"):S("")},{"final",B(type=="done")}}));events.push(obj({{"type",S(type=="data"?"parsed":"done")},{"parsed",packet}}));}
     else events.push(e);
    }out=obj({{"events",events},{"finished",get(in,"finished")}}).dump();
   }else out=ai.invoke(op,in).dump();
  }else{lolicc_core::J in;if(!lolicc_core::parse(input,in))throw std::runtime_error("Invalid or oversized CC input");out=cc.invoke(op,in).dump();}
  return JS_ParseJSON(ctx,out.data(),out.size(),"feature-core");
 }catch(const std::exception&e){return JS_ThrowInternalError(ctx,"%s",e.what());}
}
static int init(JSContext*ctx,JSModuleDef*m){if(!lifecycleRegistered){JQuick::registerAppLifecycle(&coreLifecycle);lifecycleRegistered=true;}cameraApps.insert(JQuick::getAppid(ctx));JS_SetModuleExport(ctx,m,"Storage",storageObject(ctx));JS_SetModuleExport(ctx,m,"Camera",cameraObject(ctx));JS_SetModuleExport(ctx,m,"Audio",audioObject(ctx));for(int k=0;k<2;k++){auto o=JS_NewObject(ctx);JS_SetPropertyStr(ctx,o,"invoke",JS_NewCFunctionMagic(ctx,invoke,"invoke",2,JS_CFUNC_generic_magic,k));JS_SetModuleExport(ctx,m,k?"CCCore":"AICore",o);}return 0;}
static JSModuleDef*load(JSContext*ctx,const char*name){if(strcmp(name,"labcores"))return nullptr;auto*m=JS_NewCModule(ctx,name,init);if(m){JS_AddModuleExport(ctx,m,"Storage");JS_AddModuleExport(ctx,m,"Camera");JS_AddModuleExport(ctx,m,"Audio");JS_AddModuleExport(ctx,m,"AICore");JS_AddModuleExport(ctx,m,"CCCore");}return m;}
extern "C" JQUICK_EXPORT void custom_init_jsapis(){registerCModuleLoader("labcores",load);}

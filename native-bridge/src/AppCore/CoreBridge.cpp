#include "CoreBridge.h"
JSValue QQCoreBridge::CreateClass(JQUTIL_NS::JQModuleEnv* env) {
 auto tpl=JQUTIL_NS::JQFunctionTemplate::New(env, "QQCore");
 tpl->InstanceTemplate()->setObjectCreator([](){return new QQCoreBridge();});
 tpl->SetProtoMethod("invoke", &QQCoreBridge::invoke);
 return tpl->CallConstructor();
}

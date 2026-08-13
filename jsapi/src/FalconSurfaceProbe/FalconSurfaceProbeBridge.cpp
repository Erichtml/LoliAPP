#include "FalconSurfaceProbeBridge.h"
#include "FalconSurfaceProbe.h"

#include <algorithm>

namespace {

int objectInt(JSContext* ctx, JSValueConst object, const char* key, int fallback) {
    if (!JS_IsObject(object)) return fallback;
    JSValue value = JS_GetPropertyStr(ctx, object, key);
    int32_t result = fallback;
    if (!JS_IsUndefined(value) && !JS_IsNull(value)) JS_ToInt32(ctx, &result, value);
    JS_FreeValue(ctx, value);
    return result;
}

JSValue statusObject(JSContext* ctx, const FalconSurfaceProbe::Status& status) {
    JSValue result = JS_NewObject(ctx);
    JS_SetPropertyStr(ctx, result, "supported", JS_NewBool(ctx, status.supported));
    JS_SetPropertyStr(ctx, result, "hookInstalled", JS_NewBool(ctx, status.hookInstalled));
    JS_SetPropertyStr(ctx, result, "armed", JS_NewBool(ctx, status.armed));
    JS_SetPropertyStr(ctx, result, "viewCaptured", JS_NewBool(ctx, status.viewCaptured));
    JS_SetPropertyStr(ctx, result, "framePosted", JS_NewBool(ctx, status.framePosted));
    JS_SetPropertyStr(ctx, result, "width", JS_NewInt32(ctx, status.width));
    JS_SetPropertyStr(ctx, result, "height", JS_NewInt32(ctx, status.height));
    JS_SetPropertyStr(ctx, result, "frameCount", JS_NewInt64(ctx, static_cast<int64_t>(status.frameCount)));
    JS_SetPropertyStr(ctx, result, "stage", JS_NewString(ctx, status.stage.c_str()));
    if (!status.errorCategory.empty()) {
        JS_SetPropertyStr(ctx, result, "errorCategory", JS_NewString(ctx, status.errorCategory.c_str()));
    }
    return result;
}

} // namespace

void FalconSurfaceProbeBridge::arm(JQUTIL_NS::JQFunctionInfo& info) {
    JSContext* ctx = info.GetContext();
    int width = 300;
    int height = 169;
    if (info.Length() >= 1 && JS_IsObject(info[0])) {
        width = objectInt(ctx, info[0], "width", width);
        height = objectInt(ctx, info[0], "height", height);
    }
    const bool ok = FalconSurfaceProbe::instance().arm(width, height);
    JSValue result = statusObject(ctx, FalconSurfaceProbe::instance().status());
    JS_SetPropertyStr(ctx, result, "ok", JS_NewBool(ctx, ok));
    info.GetReturnValue().Set(result);
}

void FalconSurfaceProbeBridge::postPatternFrame(JQUTIL_NS::JQFunctionInfo& info) {
    JSContext* ctx = info.GetContext();
    int64_t tick = 0;
    if (info.Length() >= 1) JS_ToInt64(ctx, &tick, info[0]);
    const bool ok = FalconSurfaceProbe::instance().postPatternFrame(static_cast<uint64_t>(std::max<int64_t>(0, tick)));
    info.GetReturnValue().Set(JS_NewBool(ctx, ok));
}

void FalconSurfaceProbeBridge::stop(JQUTIL_NS::JQFunctionInfo& info) {
    FalconSurfaceProbe::instance().stop();
    info.GetReturnValue().Set(JS_NewBool(info.GetContext(), true));
}

void FalconSurfaceProbeBridge::getStatus(JQUTIL_NS::JQFunctionInfo& info) {
    info.GetReturnValue().Set(statusObject(info.GetContext(), FalconSurfaceProbe::instance().status()));
}

JSValue FalconSurfaceProbeBridge::CreateClass(JQUTIL_NS::JQModuleEnv* env) {
    auto tpl = JQUTIL_NS::JQFunctionTemplate::New(env, "FalconSurfaceProbe");
    tpl->InstanceTemplate()->setObjectCreator([]() { return new FalconSurfaceProbeBridge(); });
    tpl->SetProtoMethod("arm", &FalconSurfaceProbeBridge::arm);
    tpl->SetProtoMethod("postPatternFrame", &FalconSurfaceProbeBridge::postPatternFrame);
    tpl->SetProtoMethod("stop", &FalconSurfaceProbeBridge::stop);
    tpl->SetProtoMethod("getStatus", &FalconSurfaceProbeBridge::getStatus);
    return tpl->GetFunction();
}

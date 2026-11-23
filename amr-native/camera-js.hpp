#pragma once
#include "camera-core.hpp"
#include <cmath>
#include <limits>
static lflcamera::Camera&localCamera(){static lflcamera::Camera camera;return camera;}
static JSValue cameraCall(JSContext*ctx,JSValueConst,int argc,JSValueConst*argv,int op){
 try{auto&camera=localCamera();if(op==0)return JS_NewBool(ctx,camera.available());if(op==4){camera.stopPreview();return JS_TRUE;}if(op==5){camera.release();return JS_TRUE;}
  if(op==3){auto state=camera.state();auto out=JS_NewObject(ctx);JS_SetPropertyStr(ctx,out,"preview",JS_NewBool(ctx,state.preview));JS_SetPropertyStr(ctx,out,"previewExited",JS_NewBool(ctx,state.previewExited));JS_SetPropertyStr(ctx,out,"capturing",JS_NewBool(ctx,state.capturing));JS_SetPropertyStr(ctx,out,"captureDone",JS_NewBool(ctx,state.captureDone));JS_SetPropertyStr(ctx,out,"captureOk",JS_NewBool(ctx,state.captureOk));JS_SetPropertyStr(ctx,out,"path",JS_NewString(ctx,state.path.c_str()));JS_SetPropertyStr(ctx,out,"error",JS_NewString(ctx,state.error.c_str()));return out;}
  if(argc<1||!JS_IsObject(argv[0]))return JS_ThrowTypeError(ctx,"Camera options required");
  auto number=[&](const char*name){auto value=JS_GetPropertyStr(ctx,argv[0],name);double n=0;bool ok=JS_IsNumber(value)&&JS_ToFloat64(ctx,&n,value)==0&&std::isfinite(n)&&std::floor(n)==n&&n>=0&&n<=4096;JS_FreeValue(ctx,value);if(!ok)throw std::runtime_error("Camera numeric option required");return static_cast<int32_t>(n);};
  int rotation=number("rotation");if(op==2)return JS_NewBool(ctx,camera.capture(rotation));lflcamera::Rect rect;rect.x=number("x");rect.y=number("y");rect.w=number("w");rect.h=number("h");return JS_NewBool(ctx,camera.start(rect,rotation));
 }catch(const std::exception&e){return JS_ThrowInternalError(ctx,"%s",e.what());}
}
static JSValue cameraObject(JSContext*ctx){auto object=JS_NewObject(ctx);const char*names[]={"available","startPreview","capture","state","stopPreview","release"};for(int i=0;i<6;i++)JS_SetPropertyStr(ctx,object,names[i],JS_NewCFunctionMagic(ctx,cameraCall,names[i],i==1||i==2?1:0,JS_CFUNC_generic_magic,i));return object;}

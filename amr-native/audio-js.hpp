#pragma once
#include "audio-core.hpp"
static lflaudio::Audio&localAudio(){static lflaudio::Audio audio;return audio;}
static JSValue audioCall(JSContext*ctx,JSValueConst,int argc,JSValueConst*argv,int op){try{auto&a=localAudio();if(op==0){if(argc<1||!JS_IsString(argv[0]))return JS_ThrowTypeError(ctx,"Audio path required");size_t length=0;const char*p=JS_ToCStringLen(ctx,&length,argv[0]);if(!p)return JS_EXCEPTION;const std::string path(p,length);JS_FreeCString(ctx,p);return JS_NewFloat64(ctx,a.play(path));}if(op==1){if(argc<1)return JS_ThrowTypeError(ctx,"Audio command required");const char*p=JS_ToCString(ctx,argv[0]);if(!p)return JS_EXCEPTION;const std::string command(p);JS_FreeCString(ctx,p);double n=0;if(argc>1&&JS_ToFloat64(ctx,&n,argv[1]))return JS_EXCEPTION;return JS_NewBool(ctx,a.command(command,n));}auto s=a.state();auto o=JS_NewObject(ctx);
#define A_BOOL(key,field) JS_SetPropertyStr(ctx,o,key,JS_NewBool(ctx,s.field))
#define A_NUM(key,field) JS_SetPropertyStr(ctx,o,key,JS_NewFloat64(ctx,s.field))
#define A_STR(key,field) JS_SetPropertyStr(ctx,o,key,JS_NewString(ctx,s.field.c_str()))
A_NUM("id",id);A_BOOL("playing",playing);A_BOOL("paused",paused);A_BOOL("loading",loading);A_NUM("position",position);A_NUM("duration",duration);A_NUM("volume",volume);A_NUM("speed",speed);A_STR("end_reason",reason);A_STR("error",error);A_STR("device",device);
#undef A_BOOL
#undef A_NUM
#undef A_STR
return o;}catch(const std::exception&e){return JS_ThrowInternalError(ctx,"%s",e.what());}}
static JSValue audioObject(JSContext*ctx){auto o=JS_NewObject(ctx);const char*n[]={"play","command","state"};for(int i=0;i<3;i++)JS_SetPropertyStr(ctx,o,n[i],JS_NewCFunctionMagic(ctx,audioCall,n[i],i==2?0:1,JS_CFUNC_generic_magic,i));return o;}

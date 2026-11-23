#pragma once
#include "jqutil_v2/jqutil.h"
#include "CoreLogic.h"
class QQCoreBridge: public JQUTIL_NS::JQBaseObject {
 loliqq_core::CoreLogic logic;
public:
 void invoke(JQUTIL_NS::JQFunctionInfo &info) {
  JSContext* ctx=info.GetContext();
  if(info.Length()<1){info.GetReturnValue().Set(JS_ThrowTypeError(ctx,"native core operation required"));return;}
  const char* p=JS_ToCString(ctx,info[0]);if(!p){info.GetReturnValue().Set(JS_EXCEPTION);return;}std::string op(p);JS_FreeCString(ctx,p);
  if(op=="version"){info.GetReturnValue().Set(JS_NewInt32(ctx,1));return;}
  loliqq_core::J input;
  if(info.Length()>1&&!JS_IsUndefined(info[1])){
   JSValue json=JS_JSONStringify(ctx,info[1],JS_UNDEFINED,JS_UNDEFINED);
   if(JS_IsException(json)){info.GetReturnValue().Set(json);return;}
   size_t n=0;const char* text=JS_ToCStringLen(ctx,&n,json);bool ok=text&&loliqq_core::parse(std::string(text,n),input);if(text)JS_FreeCString(ctx,text);JS_FreeValue(ctx,json);
   if(!ok){info.GetReturnValue().Set(JS_ThrowTypeError(ctx,"invalid or oversized native input"));return;}
  }
  try { auto out=logic.invoke(op,input).dump();info.GetReturnValue().Set(JS_ParseJSON(ctx,out.data(),out.size(),"native-core")); }
  catch(const std::exception&e){info.GetReturnValue().Set(JS_ThrowInternalError(ctx,"%s",e.what()));}
 }
 static JSValue CreateClass(JQUTIL_NS::JQModuleEnv* env);
};

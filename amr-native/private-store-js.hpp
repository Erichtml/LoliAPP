#pragma once
#include "private-store.hpp"
static PrivateStore& privateStore(){static PrivateStore store("/userdisk/loli-frame-lab/data");return store;}
static JSValue storageCall(JSContext*ctx,JSValueConst,int argc,JSValueConst*argv,int op){
 try{
  auto&store=privateStore();
  if(op==3){JSValue array=JS_NewArray(ctx);uint32_t i=0;for(auto&key:store.keys())JS_SetPropertyUint32(ctx,array,i++,JS_NewString(ctx,key.c_str()));return array;}
  if(op==4){store.flush();return JS_TRUE;}
  if(op==5)return JS_NewString(ctx,store.lastError().c_str());
  if(argc<1||!JS_IsString(argv[0]))return JS_ThrowTypeError(ctx,"Storage key required");
  size_t n=0;const char*raw=JS_ToCStringLen(ctx,&n,argv[0]);if(!raw)return JS_EXCEPTION;std::string key(raw,n);JS_FreeCString(ctx,raw);
  if(op==0){std::string data;if(!store.read(key,data))return JS_NULL;return JS_ParseJSON(ctx,data.data(),data.size(),"private-storage");}
  if(op==2){store.write(key,"",false);return JS_TRUE;}
  if(argc<2||JS_IsUndefined(argv[1]))return JS_ThrowTypeError(ctx,"Stored value must be JSON");
  JSValue value=JS_JSONStringify(ctx,argv[1],JS_UNDEFINED,JS_UNDEFINED);if(JS_IsException(value))return value;
  const char*data=JS_ToCStringLen(ctx,&n,value);if(!data){JS_FreeValue(ctx,value);return JS_EXCEPTION;}std::string encoded(data,n);JS_FreeCString(ctx,data);JS_FreeValue(ctx,value);store.write(key,encoded);return JS_TRUE;
 }catch(const std::exception&e){return JS_ThrowInternalError(ctx,"%s",e.what());}
}
static JSValue storageObject(JSContext*ctx){auto result=JS_NewObject(ctx);const char*names[]={"read","write","remove","keys","flush","lastError"};for(int i=0;i<6;i++)JS_SetPropertyStr(ctx,result,names[i],JS_NewCFunctionMagic(ctx,storageCall,names[i],i==1?2:1,JS_CFUNC_generic_magic,i));JS_SetPropertyStr(ctx,result,"list",JS_NewCFunctionMagic(ctx,storageCall,"list",0,JS_CFUNC_generic_magic,3));return result;}

#include <quickjs/quickjs.h>
#include <jsmodules/JSCModuleExtension.h>
#include <jquick_config.h>
#include <sys/stat.h>
#include <sys/wait.h>
#include <sys/socket.h>
#include <poll.h>
#include <spawn.h>
#include <unistd.h>
#include <fcntl.h>
#include <dlfcn.h>
#include <signal.h>
#include <limits.h>
#include <cerrno>
#include <cstring>
#include <string>
#include <cstdint>
#include <chrono>
#include <fstream>
#include <cmath>
extern char **environ;
static int cfgWidth=0,cfgHeight=0;
static pid_t child=0;static int channel=-1,lastStatus=0,width=0,height=0;
static void reap(){if(child>0){int s=0;pid_t r=waitpid(child,&s,WNOHANG);if(r==child){lastStatus=WIFEXITED(s)?WEXITSTATUS(s):128+WTERMSIG(s);child=0;}else if(r<0&&errno==ECHILD)child=0;}if(!child&&channel>=0){close(channel);channel=-1;}}
static void shutdownChild(){if(channel>=0){shutdown(channel,SHUT_RDWR);close(channel);channel=-1;}reap();if(child>0)kill(child,SIGTERM);}
static JSValue state(JSContext*ctx){reap();JSValue o=JS_NewObject(ctx);JS_SetPropertyStr(ctx,o,"running",JS_NewBool(ctx,child>0&&channel>=0));JS_SetPropertyStr(ctx,o,"exitCode",JS_NewInt32(ctx,lastStatus));return o;}
static JSValue status(JSContext*ctx,JSValueConst,int,JSValueConst*){return state(ctx);}
// cfg.json screen dimensions are already in the host's logical coordinates.
// Do not substitute Shell's cached values or infer size from rotation/DOM/fb.
static JSValue displayConfig(JSContext*ctx,JSValueConst,int,JSValueConst*){
 if(cfgWidth&&cfgHeight){JSValue r=JS_NewObject(ctx);JS_SetPropertyStr(ctx,r,"width",JS_NewInt32(ctx,cfgWidth));JS_SetPropertyStr(ctx,r,"height",JS_NewInt32(ctx,cfgHeight));return r;}
 const char*path="/etc/miniapp/resources/cfg.json";
 std::ifstream file(path,std::ios::binary);
 if(!file)return JS_ThrowInternalError(ctx,"Cannot read cfg.json");
 char data[65537];file.read(data,sizeof(data));const auto count=file.gcount();
 if(count<=0||count>65536)return JS_ThrowRangeError(ctx,"Invalid cfg.json size");
 JSValue doc=JS_ParseJSON(ctx,data,size_t(count),path);if(JS_IsException(doc))return doc;
 JSValue screen=JS_GetPropertyStr(ctx,doc,"screen");JS_FreeValue(ctx,doc);
 if(JS_IsException(screen))return screen;
 if(!JS_IsObject(screen)){JS_FreeValue(ctx,screen);return JS_ThrowTypeError(ctx,"cfg.json screen is missing");}
 auto dimension=[&](const char*key,int minimum,int maximum,int&out){
  JSValue value=JS_GetPropertyStr(ctx,screen,key);double number=0;
  const bool valid=JS_IsNumber(value)&&JS_ToFloat64(ctx,&number,value)==0&&std::isfinite(number)&&std::floor(number)==number&&number>=minimum&&number<=maximum;
  JS_FreeValue(ctx,value);if(valid)out=int(number);return valid;
 };
 int w=0,h=0;const bool valid=dimension("width",640,1600,w)&&dimension("height",240,640,h);JS_FreeValue(ctx,screen);
 if(!valid)return JS_ThrowRangeError(ctx,"Invalid cfg.json screen.width/height");
 cfgWidth=w;cfgHeight=h;
 JSValue result=JS_NewObject(ctx);JS_SetPropertyStr(ctx,result,"width",JS_NewInt32(ctx,w));JS_SetPropertyStr(ctx,result,"height",JS_NewInt32(ctx,h));return result;
}
static JSValue start(JSContext*ctx,JSValueConst,int argc,JSValueConst*argv){
 reap();
 JSValue config=displayConfig(ctx,JS_UNDEFINED,0,nullptr);if(JS_IsException(config))return config;JS_FreeValue(ctx,config);
 int32_t w=cfgWidth,h=cfgHeight;if(argc>0&&JS_ToInt32(ctx,&w,argv[0]))return JS_EXCEPTION;if(argc>1&&JS_ToInt32(ctx,&h,argv[1]))return JS_EXCEPTION;
 if(w!=cfgWidth||h!=cfgHeight)return JS_ThrowRangeError(ctx,"Display size must match cfg.json");
 if(child>0&&channel>=0){if(w==width&&h==height)return state(ctx);shutdownChild();reap();}
 if(child>0)return JS_ThrowInternalError(ctx,"Renderer is stopping; retry shortly");
 Dl_info info{};char resolved[PATH_MAX];if(!dladdr((void*)&start,&info)||!realpath(info.dli_fname,resolved))return JS_ThrowInternalError(ctx,"Cannot locate framework package");
 std::string root(resolved);root=root.substr(0,root.find_last_of('/'));root=root.substr(0,root.find_last_of('/'));
 std::string runtime=root+"/assets/runtime",exe=runtime+"/loli-frame-lab",assets=runtime+"/assets",ws=std::to_string(w),hs=std::to_string(h),owner=std::to_string(getpid());
 if(chmod(exe.c_str(),0755))return JS_ThrowInternalError(ctx,"Framework runtime is missing");
 mkdir("/userdisk/loli-frame-lab",0755);int log=open("/userdisk/loli-frame-lab/amr.log",O_WRONLY|O_CREAT|O_TRUNC|O_CLOEXEC,0644);if(log<0)return JS_ThrowInternalError(ctx,"Cannot open framework log");
 int pair[2];if(socketpair(AF_UNIX,SOCK_STREAM|SOCK_CLOEXEC,0,pair)){close(log);return JS_ThrowInternalError(ctx,"Cannot create canvas channel");}
 posix_spawn_file_actions_t fa;posix_spawn_file_actions_init(&fa);posix_spawn_file_actions_adddup2(&fa,pair[1],0);posix_spawn_file_actions_adddup2(&fa,pair[1],1);posix_spawn_file_actions_adddup2(&fa,log,2);posix_spawn_file_actions_addclose(&fa,pair[0]);posix_spawn_file_actions_addclose(&fa,pair[1]);posix_spawn_file_actions_addclose(&fa,log);
 char*args[]={const_cast<char*>(exe.c_str()),const_cast<char*>("--assets"),const_cast<char*>(assets.c_str()),const_cast<char*>("--direct"),const_cast<char*>("--pen-owner"),const_cast<char*>(owner.c_str()),const_cast<char*>("--width"),const_cast<char*>(ws.c_str()),const_cast<char*>("--height"),const_cast<char*>(hs.c_str()),nullptr};
 int r=posix_spawn(&child,exe.c_str(),&fa,nullptr,args,environ);posix_spawn_file_actions_destroy(&fa);close(log);close(pair[1]);if(r){close(pair[0]);child=0;return JS_ThrowInternalError(ctx,"Cannot start framework: %s",strerror(r));}channel=pair[0];width=w;height=h;lastStatus=0;return state(ctx);
}
static bool transfer(void*data,size_t size,bool output,std::chrono::steady_clock::time_point deadline){auto*p=static_cast<unsigned char*>(data);while(size){int ms=(int)std::chrono::duration_cast<std::chrono::milliseconds>(deadline-std::chrono::steady_clock::now()).count();if(ms<=0)return false;pollfd f{channel,short(output?POLLOUT:POLLIN),0};int r=poll(&f,1,ms);if(r<0&&errno==EINTR)continue;if(r<=0)return false;ssize_t n=output?send(channel,p,size,MSG_NOSIGNAL|MSG_DONTWAIT):recv(channel,p,size,MSG_DONTWAIT);if(n<0&&(errno==EINTR||errno==EAGAIN))continue;if(n<=0)return false;p+=n;size-=n;}return true;}
static JSValue render(JSContext*ctx,JSValueConst,int argc,JSValueConst*argv){
 reap();if(!child||channel<0)return JS_ThrowInternalError(ctx,"Renderer is not running");// No frame ArrayBuffer is accepted or copied on the direct display path.
 int32_t cmd[5]={-1,-1,33,0,0};for(int i=1;i<argc&&i<=4;i++)if(JS_ToInt32(ctx,&cmd[i-1],argv[i]))return JS_EXCEPTION;
 size_t sceneLen=0;const char*scene=nullptr;if(argc>5&&!JS_IsUndefined(argv[5])){scene=JS_ToCStringLen(ctx,&sceneLen,argv[5]);if(!scene)return JS_EXCEPTION;if(sceneLen>1048576){JS_FreeCString(ctx,scene);return JS_ThrowRangeError(ctx,"Display list too large");}cmd[4]=(int32_t)sceneLen;}
 const bool controlOnly=cmd[0]==-3||cmd[0]==-4;if(controlOnly)cmd[2]=-1;
 auto deadline=std::chrono::steady_clock::now()+std::chrono::seconds(2);uint32_t ended=0;
 bool ok=transfer(cmd,sizeof(cmd),true,deadline)&&(!sceneLen||transfer((void*)scene,sceneLen,true,deadline))&&transfer(&ended,sizeof(ended),false,deadline);if(scene)JS_FreeCString(ctx,scene);
 if(!ok){shutdownChild();return JS_ThrowInternalError(ctx,"Native display channel failed or timed out");}
 if(ended)shutdownChild();return JS_NewBool(ctx,!ended);
}
// A bounded request/reply without a framebuffer read or orientation change.
static JSValue measureText(JSContext*ctx,JSValueConst,int argc,JSValueConst*argv){
 reap();if(!child||channel<0)return JS_NULL;
 if(argc<1)return JS_ThrowTypeError(ctx,"Expected metrics request JSON");
 size_t length=0;const char*request=JS_ToCStringLen(ctx,&length,argv[0]);if(!request)return JS_EXCEPTION;
 if(length>65536){JS_FreeCString(ctx,request);return JS_ThrowRangeError(ctx,"Metrics request too large");}
 int32_t cmd[5]={-5,-1,-1,0,int32_t(length)};uint32_t bytes=0;
 auto deadline=std::chrono::steady_clock::now()+std::chrono::seconds(2);
 bool ok=transfer(cmd,sizeof(cmd),true,deadline)&&transfer((void*)request,length,true,deadline)&&transfer(&bytes,sizeof(bytes),false,deadline);
 JS_FreeCString(ctx,request);
 if(!ok||bytes>262144){shutdownChild();return JS_ThrowInternalError(ctx,"Font metrics channel failed");}
 std::string result(bytes,'\0');if(!transfer(result.data(),bytes,false,deadline)){shutdownChild();return JS_ThrowInternalError(ctx,"Font metrics reply timed out");}
 return JS_ParseJSON(ctx,result.data(),result.size(),"font-metrics");
}
static JSValue capture(JSContext*ctx,JSValueConst,int argc,JSValueConst*argv){
 reap();if(!child||channel<0)return JS_ThrowInternalError(ctx,"Renderer is not running");
 if(argc<1)return JS_ThrowTypeError(ctx,"Expected screenshot path");
 size_t len=0;const char*path=JS_ToCStringLen(ctx,&len,argv[0]);if(!path)return JS_EXCEPTION;
 std::string value(path,len);JS_FreeCString(ctx,path);
 if(value.rfind("/userdisk/Pictures/Screenshots/Loli-",0)!=0||value.find("..")!=std::string::npos||value.find('\0')!=std::string::npos||len>200||value.size()<4||value.substr(value.size()-4)!=".png")return JS_ThrowRangeError(ctx,"Invalid screenshot path");
 int32_t cmd[5]={-6,-1,-1,0,int32_t(len)};uint32_t result=0;auto deadline=std::chrono::steady_clock::now()+std::chrono::seconds(2);
 if(!transfer(cmd,sizeof(cmd),true,deadline)||!transfer(value.data(),len,true,deadline)||!transfer(&result,sizeof(result),false,deadline)){shutdownChild();return JS_ThrowInternalError(ctx,"Screenshot channel failed");}
 if(result)return JS_ThrowInternalError(ctx,"Cannot save screenshot");return JS_TRUE;
}
static JSValue stop(JSContext*ctx,JSValueConst,int,JSValueConst*){shutdownChild();return state(ctx);}
static int init(JSContext*ctx,JSModuleDef*m){JSValue o=JS_NewObject(ctx);JS_SetPropertyStr(ctx,o,"capture",JS_NewCFunction(ctx,capture,"capture",1));JS_SetPropertyStr(ctx,o,"measureText",JS_NewCFunction(ctx,measureText,"measureText",1));JS_SetPropertyStr(ctx,o,"displayConfig",JS_NewCFunction(ctx,displayConfig,"displayConfig",0));JS_SetPropertyStr(ctx,o,"start",JS_NewCFunction(ctx,start,"start",2));JS_SetPropertyStr(ctx,o,"render",JS_NewCFunction(ctx,render,"render",6));JS_SetPropertyStr(ctx,o,"stop",JS_NewCFunction(ctx,stop,"stop",0));JS_SetPropertyStr(ctx,o,"status",JS_NewCFunction(ctx,status,"status",0));JS_SetModuleExport(ctx,m,"Frame",JS_DupValue(ctx,o));JS_SetModuleExport(ctx,m,"default",o);return 0;}
static JSModuleDef*load(JSContext*ctx,const char*name){if(strcmp(name,"framelab"))return nullptr;auto*m=JS_NewCModule(ctx,name,init);if(m){JS_AddModuleExport(ctx,m,"Frame");JS_AddModuleExport(ctx,m,"default");}return m;}
extern "C" JQUICK_EXPORT void custom_init_jsapis(){registerCModuleLoader("framelab",load);}

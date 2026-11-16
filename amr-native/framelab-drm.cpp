#include <quickjs/quickjs.h>
#include <jsmodules/JSCModuleExtension.h>
#include <jquick_config.h>
#include <sys/stat.h>
#include <sys/wait.h>
#include <spawn.h>
#include <unistd.h>
#include <fcntl.h>
#include <dlfcn.h>
#include <signal.h>
#include <limits.h>
#include <cerrno>
#include <cstring>
#include <string>
extern char **environ;
static pid_t child=0;
static int lastStatus=0;
static void reap(){if(child>0){int s=0;pid_t r=waitpid(child,&s,WNOHANG);if(r==child){lastStatus=WIFEXITED(s)?WEXITSTATUS(s):128+WTERMSIG(s);child=0;}else if(r<0&&errno==ECHILD)child=0;}}
static JSValue state(JSContext*ctx){reap();JSValue o=JS_NewObject(ctx);JS_SetPropertyStr(ctx,o,"running",JS_NewBool(ctx,child>0));JS_SetPropertyStr(ctx,o,"exitCode",JS_NewInt32(ctx,lastStatus));return o;}
static JSValue status(JSContext*ctx,JSValueConst,int,JSValueConst*){return state(ctx);}
static JSValue start(JSContext*ctx,JSValueConst,int,JSValueConst*){
 reap();if(child>0)return state(ctx);
 Dl_info info{};char resolved[PATH_MAX];if(!dladdr((void*)&start,&info)||!realpath(info.dli_fname,resolved))return JS_ThrowInternalError(ctx,"Cannot locate framework package");
 std::string root(resolved);root=root.substr(0,root.find_last_of('/'));root=root.substr(0,root.find_last_of('/'));
 std::string runtime=root+"/assets/runtime",exe=runtime+"/loli-frame-lab",assets=runtime+"/assets",owner=std::to_string(getpid());
 if(access(exe.c_str(),R_OK)!=0||chmod(exe.c_str(),0755)!=0)return JS_ThrowInternalError(ctx,"Framework runtime is missing");
 mkdir("/userdisk/loli-frame-lab",0755);int log=open("/userdisk/loli-frame-lab/amr.log",O_WRONLY|O_CREAT|O_TRUNC,0644);if(log<0)return JS_ThrowInternalError(ctx,"Cannot open framework log");
 posix_spawn_file_actions_t fa;posix_spawn_file_actions_init(&fa);posix_spawn_file_actions_adddup2(&fa,log,1);posix_spawn_file_actions_adddup2(&fa,log,2);posix_spawn_file_actions_addclose(&fa,log);posix_spawn_file_actions_addopen(&fa,0,"/dev/null",O_RDONLY,0);
 char*args[]={const_cast<char*>(exe.c_str()),const_cast<char*>("--assets"),const_cast<char*>(assets.c_str()),const_cast<char*>("--pen-owner"),const_cast<char*>(owner.c_str()),const_cast<char*>("--seconds"),const_cast<char*>("120"),nullptr};
 int r=posix_spawn(&child,exe.c_str(),&fa,nullptr,args,environ);posix_spawn_file_actions_destroy(&fa);close(log);if(r){child=0;return JS_ThrowInternalError(ctx,"Cannot start framework: %s",strerror(r));}lastStatus=0;return state(ctx);
}
static JSValue stop(JSContext*ctx,JSValueConst,int,JSValueConst*){reap();if(child>0)kill(child,SIGTERM);return state(ctx);}
static int init(JSContext*ctx,JSModuleDef*m){JSValue o=JS_NewObject(ctx);JS_SetPropertyStr(ctx,o,"start",JS_NewCFunction(ctx,start,"start",0));JS_SetPropertyStr(ctx,o,"stop",JS_NewCFunction(ctx,stop,"stop",0));JS_SetPropertyStr(ctx,o,"status",JS_NewCFunction(ctx,status,"status",0));JS_SetModuleExport(ctx,m,"Frame",JS_DupValue(ctx,o));JS_SetModuleExport(ctx,m,"default",o);return 0;}
static JSModuleDef*load(JSContext*ctx,const char*name){if(strcmp(name,"framelab"))return nullptr;auto*m=JS_NewCModule(ctx,name,init);if(m){JS_AddModuleExport(ctx,m,"Frame");JS_AddModuleExport(ctx,m,"default");}return m;}
extern "C" JQUICK_EXPORT void custom_init_jsapis(){registerCModuleLoader("framelab",load);}

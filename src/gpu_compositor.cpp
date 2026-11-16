#include "gpu_compositor.hpp"
#include "gpu_protocol.hpp"
#include <sys/mman.h>
#include <sys/socket.h>
#include <sys/stat.h>
#include <sys/wait.h>
#include <sys/syscall.h>
#include <unistd.h>
#include <poll.h>
#include <spawn.h>
#include <fcntl.h>
#include <signal.h>
#include <limits.h>
#include <cerrno>
#include <cstdio>
#include <cstring>
#include <cstdlib>
#include <chrono>
#include <stdexcept>
#include <string>
#include <map>
#include <algorithm>
extern char**environ;
namespace {
bool io(int fd,void*data,size_t bytes,bool output,int timeout=500){auto end=std::chrono::steady_clock::now()+std::chrono::milliseconds(timeout);char*p=(char*)data;while(bytes){int ms=int(std::chrono::duration_cast<std::chrono::milliseconds>(end-std::chrono::steady_clock::now()).count());if(ms<=0)return false;pollfd item{fd,short(output?POLLOUT:POLLIN),0};int r=poll(&item,1,ms);if(r<0&&errno==EINTR)continue;if(r<=0)return false;ssize_t n=output?send(fd,p,bytes,MSG_NOSIGNAL|MSG_DONTWAIT):recv(fd,p,bytes,MSG_DONTWAIT);if(n<0&&(errno==EAGAIN||errno==EINTR))continue;if(n<=0)return false;bytes-=n;p+=n;}return true;}
}
struct GpuCompositor::State {

 struct Asset { uint32_t id=0; int w=0,h=0; bool sent=false; std::vector<uint8_t> pixels; };
 std::map<SDL_Texture*,Asset> assets; std::vector<lflgpu::Op> ops; std::vector<uint32_t> drops;
 size_t uploadBytes=0;uint32_t nextId=1;bool active=false,requested=false,failed=false;int fw=0,fh=0;SDL_Rect clip{};
 lflgpu::Op op(uint32_t kind,SDL_FRect box,float radius,float opacity){lflgpu::Op o;o.kind=kind;o.x=box.x;o.y=box.y;o.w=box.w;o.h=box.h;o.radius=radius;o.opacity=opacity;o.clipX=clip.x;o.clipY=clip.y;o.clipW=clip.w;o.clipH=clip.h;return o;}
 int memory=-1,channel=-1;pid_t child=0;uint8_t*map=nullptr;bool disabled=false,started=false;uint64_t revision=0,frames=0;SDL_Texture*output=nullptr;int ow=0,oh=0;
 void stop(){if(channel>=0){shutdown(channel,SHUT_RDWR);close(channel);channel=-1;}if(child>0){int status=0;bool exited=false;for(int i=0;i<20;i++){if(waitpid(child,&status,WNOHANG)!=0){exited=true;break;}usleep(1000);}if(!exited){kill(child,SIGTERM);waitpid(child,&status,WNOHANG);}child=0;}if(map){munmap(map,lflgpu::sharedBytes);map=nullptr;}if(memory>=0){close(memory);memory=-1;}}
 ~State(){stop();if(output)SDL_DestroyTexture(output);}
 void start(){
  started=true;const char*setting=getenv("LOLI_GPU");if(setting&&(!strcmp(setting,"off")||!strcmp(setting,"0")))throw std::runtime_error("disabled by LOLI_GPU");
  char exe[PATH_MAX];auto n=readlink("/proc/self/exe",exe,sizeof(exe)-1);if(n<=0)throw std::runtime_error("Cannot locate GPU helper");exe[n]=0;std::string path(exe);path=path.substr(0,path.find_last_of('/'))+"/loli-frame-gpu";
  if(chmod(path.c_str(),0755)||access(path.c_str(),X_OK))throw std::runtime_error("GPU helper not installed");
  memory=int(syscall(SYS_memfd_create,"lfl-gpu",MFD_CLOEXEC));if(memory<0||ftruncate(memory,lflgpu::sharedBytes))throw std::runtime_error("GPU shared buffer unavailable");
  auto*p=mmap(nullptr,lflgpu::sharedBytes,PROT_READ|PROT_WRITE,MAP_SHARED,memory,0);if(p==MAP_FAILED)throw std::runtime_error("GPU shared mapping unavailable");map=(uint8_t*)p;
  int pair[2];if(socketpair(AF_UNIX,SOCK_STREAM|SOCK_CLOEXEC,0,pair))throw std::runtime_error("GPU channel unavailable");channel=pair[0];
  int m=fcntl(memory,F_DUPFD_CLOEXEC,10),c=fcntl(pair[1],F_DUPFD_CLOEXEC,10);close(pair[1]);
  if(m<0||c<0){if(m>=0)close(m);if(c>=0)close(c);throw std::runtime_error("GPU descriptor duplication failed");}
  posix_spawn_file_actions_t fa;posix_spawn_file_actions_init(&fa);posix_spawn_file_actions_addopen(&fa,0,"/dev/null",O_RDONLY,0);posix_spawn_file_actions_adddup2(&fa,2,1);posix_spawn_file_actions_adddup2(&fa,m,3);posix_spawn_file_actions_adddup2(&fa,c,4);
  char*args[]={const_cast<char*>(path.c_str()),nullptr};int rc=posix_spawn(&child,path.c_str(),&fa,nullptr,args,environ);posix_spawn_file_actions_destroy(&fa);close(m);close(c);
  if(rc){child=0;throw std::runtime_error("GPU helper spawn failed");}
  uint32_t ready=0;if(!io(channel,&ready,4,false,1000)||ready!=lflgpu::magic)throw std::runtime_error("GPU helper initialization failed or timed out");
 }
};
GpuCompositor::GpuCompositor():state(new State){}
GpuCompositor::~GpuCompositor()=default;
void GpuCompositor::prepare(){auto&s=*state;s.requested=true;if(s.started||s.disabled)return;try{s.start();}catch(const std::exception&e){fprintf(stderr,"GPU fallback: %s\n",e.what());s.disabled=true;s.stop();}}
bool GpuCompositor::draw(SDL_Renderer*renderer,const std::vector<uint8_t>&shot,int sw,int sh,uint64_t revision,SDL_FRect box,float radius,float opacity){auto&s=*state;if(s.disabled)return false;try{
 if(!s.started)s.start();int w=0,h=0;if(SDL_GetRendererOutputSize(renderer,&w,&h)||w<1||h<1||size_t(w)*h*4>lflgpu::planeBytes||shot.size()!=size_t(sw)*sh*4||shot.size()>lflgpu::planeBytes)throw std::runtime_error("GPU dimensions invalid");
 // Flush the software background before handing it to the GLES compositor.
 if(SDL_RenderReadPixels(renderer,nullptr,SDL_PIXELFORMAT_RGBA32,s.map,w*4))throw std::runtime_error(SDL_GetError());
 lflgpu::Command cmd;cmd.width=w;cmd.height=h;cmd.shotWidth=sw;cmd.shotHeight=sh;cmd.uploadShot=s.revision!=revision;cmd.x=box.x;cmd.y=box.y;cmd.w=box.w;cmd.h=box.h;cmd.radius=radius;cmd.opacity=opacity;
 if(cmd.uploadShot)memcpy(s.map+lflgpu::planeBytes,shot.data(),shot.size());
 uint32_t ack=1;if(!io(s.channel,&cmd,sizeof(cmd),true)||!io(s.channel,&ack,4,false)||ack)throw std::runtime_error("GPU frame failed or timed out");s.revision=revision;
 if(!s.output||s.ow!=w||s.oh!=h){if(s.output)SDL_DestroyTexture(s.output);s.output=SDL_CreateTexture(renderer,SDL_PIXELFORMAT_RGBA32,SDL_TEXTUREACCESS_STREAMING,w,h);if(!s.output)throw std::runtime_error(SDL_GetError());SDL_SetTextureBlendMode(s.output,SDL_BLENDMODE_NONE);s.ow=w;s.oh=h;}
 void*pixels=nullptr;int pitch=0;if(SDL_LockTexture(s.output,nullptr,&pixels,&pitch))throw std::runtime_error(SDL_GetError());
 auto*readback=s.map+lflgpu::planeBytes*2;for(int y=0;y<h;y++)memcpy((uint8_t*)pixels+y*pitch,readback+size_t(h-1-y)*w*4,w*4);SDL_UnlockTexture(s.output);
 SDL_RenderSetClipRect(renderer,nullptr);if(SDL_RenderCopy(renderer,s.output,nullptr,nullptr))throw std::runtime_error(SDL_GetError());
 if(++s.frames==1)fprintf(stderr,"GPU navigation compositor active (software pages + GLES snapshot composition)\n");return true;
 }catch(const std::exception&e){fprintf(stderr,"GPU fallback: %s\n",e.what());s.disabled=true;s.stop();return false;}}

bool GpuCompositor::frameActive()const{return state->active;}
bool GpuCompositor::begin(SDL_Renderer*r){auto&s=*state;if(!s.requested||s.disabled)return false;prepare();if(s.disabled)return false;
 SDL_GetRendererOutputSize(r,&s.fw,&s.fh);if(s.fw<1||s.fh<1||size_t(s.fw)*s.fh*4>lflgpu::planeBytes)return false;
 s.active=true;s.failed=false;s.ops.clear();s.uploadBytes=0;s.clip={0,0,s.fw,s.fh};
 for(auto id:s.drops){lflgpu::Op o;o.kind=lflgpu::Drop;o.id=id;s.ops.push_back(o);}s.drops.clear();return true;
}
SDL_Texture*GpuCompositor::createTexture(SDL_Renderer*r,SDL_Surface*surface){auto*t=SDL_CreateTextureFromSurface(r,surface);if(!t)return nullptr;auto&s=*state;
 if(!s.requested||s.disabled)return t;
 auto*rgba=SDL_ConvertSurfaceFormat(surface,SDL_PIXELFORMAT_RGBA32,0);if(!rgba){SDL_DestroyTexture(t);return nullptr;}
 State::Asset a;a.id=s.nextId++;a.w=rgba->w;a.h=rgba->h;a.pixels.resize(size_t(a.w)*a.h*4);
 for(int y=0;y<a.h;y++)memcpy(a.pixels.data()+size_t(y)*a.w*4,(uint8_t*)rgba->pixels+y*rgba->pitch,a.w*4);
 SDL_FreeSurface(rgba);s.assets.emplace(t,std::move(a));return t;
}
void GpuCompositor::destroyTexture(SDL_Texture*t){auto&s=*state;auto it=s.assets.find(t);if(it!=s.assets.end()){if(it->second.sent&&!s.disabled)s.drops.push_back(it->second.id);s.assets.erase(it);}SDL_DestroyTexture(t);}
void GpuCompositor::clip(const SDL_Rect&r){state->clip=r;}
void GpuCompositor::shape(SDL_FRect box,float radius,float r,float g,float b,float a,uint32_t kind,float refraction,float opacity){auto&s=*state;auto o=s.op(kind,box,radius,opacity);o.r=r;o.g=g;o.b=b;o.a=a;o.refraction=refraction;s.ops.push_back(o);}
void GpuCompositor::texture(SDL_Texture*t,SDL_FRect box,float radius,float opacity){auto&s=*state;auto it=s.assets.find(t);if(it==s.assets.end()){s.failed=true;return;}auto&a=it->second;
 if(!a.sent){if(s.uploadBytes+a.pixels.size()>lflgpu::sceneOutput){s.failed=true;return;}lflgpu::Op up;up.kind=lflgpu::Upload;up.id=a.id;up.offset=s.uploadBytes;up.width=a.w;up.height=a.h;memcpy(s.map+s.uploadBytes,a.pixels.data(),a.pixels.size());s.uploadBytes+=a.pixels.size();s.ops.push_back(up);a.sent=true;}
 auto o=s.op(lflgpu::Texture,box,radius,opacity);o.id=a.id;s.ops.push_back(o);
}
bool GpuCompositor::finish(SDL_Renderer*r){auto&s=*state;s.active=false;
 try{if(s.failed||s.ops.size()>8192)throw std::runtime_error("GPU scene capacity exceeded");
 lflgpu::SceneHeader h;h.width=s.fw;h.height=s.fh;h.count=s.ops.size();h.bytes=s.uploadBytes;uint32_t ack=1;
 if(!io(s.channel,&h,sizeof(h),true)||!io(s.channel,s.ops.data(),s.ops.size()*sizeof(lflgpu::Op),true)||!io(s.channel,&ack,4,false,s.frames?500:1500)||ack)throw std::runtime_error("GPU scene failed or timed out");
 if(!s.output||s.ow!=s.fw||s.oh!=s.fh){if(s.output)SDL_DestroyTexture(s.output);s.output=SDL_CreateTexture(r,SDL_PIXELFORMAT_RGBA32,SDL_TEXTUREACCESS_STREAMING,s.fw,s.fh);if(!s.output)throw std::runtime_error(SDL_GetError());SDL_SetTextureBlendMode(s.output,SDL_BLENDMODE_NONE);s.ow=s.fw;s.oh=s.fh;}
 void*p=nullptr;int pitch=0;if(SDL_LockTexture(s.output,nullptr,&p,&pitch))throw std::runtime_error(SDL_GetError());for(int y=0;y<s.fh;y++)memcpy((uint8_t*)p+y*pitch,s.map+lflgpu::sceneOutput+size_t(s.fh-1-y)*s.fw*4,s.fw*4);SDL_UnlockTexture(s.output);
 SDL_RenderSetClipRect(r,nullptr);if(SDL_RenderCopy(r,s.output,nullptr,nullptr))throw std::runtime_error(SDL_GetError());
 if(++s.frames==1)fprintf(stderr,"GPU full scene active: GLES pages/textures/rounded rects/glass; CPU font/SVG cache, readback scanout\n");return true;
 }catch(const std::exception&e){fprintf(stderr,"GPU scene fallback: %s\n",e.what());s.disabled=true;s.stop();return false;}
}

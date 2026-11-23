#include <EGL/egl.h>
#include <EGL/eglext.h>
#include <GLES2/gl2.h>
#include <algorithm>
#include <vector>
#include <string>
#include <stdexcept>
#include <cstdio>
#include <cstdlib>
#include <cstring>
#include <dlfcn.h>
#include <fcntl.h>
#include <unistd.h>
#include <sys/mman.h>
#include <csignal>
#include <cerrno>
#include <chrono>
#include <map>
#include <cmath>
#include "gpu_protocol.hpp"
namespace {
bool io(int fd,void*data,size_t bytes,bool write){char*p=(char*)data;while(bytes){ssize_t n=write ? ::write(fd,p,bytes) : ::read(fd,p,bytes);if(n<0&&errno==EINTR)continue;if(n<=0)return false;p+=n;bytes-=n;}return true;}
#define EGL_FUNCTIONS(X) X(eglGetProcAddress) X(eglGetDisplay) X(eglInitialize) X(eglChooseConfig) X(eglBindAPI) X(eglCreateContext) X(eglCreatePbufferSurface) X(eglMakeCurrent) X(eglDestroySurface) X(eglDestroyContext) X(eglTerminate)
#define GL_FUNCTIONS(X) X(glGetString) X(glGetError) X(glCreateShader) X(glShaderSource) X(glCompileShader) X(glGetShaderiv) X(glGetShaderInfoLog) X(glDeleteShader) X(glCreateProgram) X(glAttachShader) X(glBindAttribLocation) X(glLinkProgram) X(glGetProgramiv) X(glGetProgramInfoLog) X(glDeleteProgram) X(glGetUniformLocation) X(glUseProgram) X(glUniform1i) X(glUniform1f) X(glUniform2f) X(glUniform4f) X(glGenTextures) X(glDeleteTextures) X(glBindTexture) X(glActiveTexture) X(glTexParameteri) X(glTexImage2D) X(glTexSubImage2D) X(glGenFramebuffers) X(glDeleteFramebuffers) X(glBindFramebuffer) X(glFramebufferTexture2D) X(glCheckFramebufferStatus) X(glViewport) X(glEnableVertexAttribArray) X(glVertexAttribPointer) X(glDrawArrays) X(glReadPixels) X(glDisable) X(glFinish) X(glEnable) X(glScissor) X(glBlendFuncSeparate) X(glClearColor) X(glClear) X(glCopyTexSubImage2D)
struct Renderer {
 void*drm=nullptr,*mali=nullptr,*egl=nullptr,*gles=nullptr,*gbmLib=nullptr,*gbm=nullptr;int device=-1;
 EGLDisplay display=EGL_NO_DISPLAY;EGLContext context=EGL_NO_CONTEXT;EGLSurface surface=EGL_NO_SURFACE;
 struct Asset{GLuint texture=0;uint32_t w=0,h=0;};std::map<uint32_t,Asset> assets;size_t assetBytes=0;GLuint sceneProgram=0,backdrop=0;
 GLuint program=0,textures[3]{},fbo=0;int width=0,height=0,sw=0,sh=0,bw=0,bh=0;std::string name;
 std::map<GLuint,std::map<std::string,GLint>> locations;
 GLint uniformLocation(GLuint p,const char*n){auto&table=locations[p];auto it=table.find(n);if(it!=table.end())return it->second;const GLint result=glGetUniformLocation(p,n);table.emplace(n,result);return result;}
 void*(*createGBM)(int)=nullptr;void(*destroyGBM)(void*)=nullptr;
 #define DECLARE(f) decltype(&::f) f=nullptr;
 EGL_FUNCTIONS(DECLARE) GL_FUNCTIONS(DECLARE)
 #undef DECLARE
 void*symbol(const char*name){void*p=nullptr;for(auto h:{mali,egl,gles,gbmLib})if(h&&(p=dlsym(h,name)))return p;return eglGetProcAddress?(void*)eglGetProcAddress(name):nullptr;}
 void init(){
  drm=dlopen("libdrm.so.2",RTLD_NOW|RTLD_GLOBAL);mali=dlopen("libmali.so.1",RTLD_NOW|RTLD_GLOBAL);
  if(!mali){egl=dlopen("libEGL.so.1",RTLD_NOW|RTLD_LOCAL);gles=dlopen("libGLESv2.so.2",RTLD_NOW|RTLD_LOCAL);gbmLib=dlopen("libgbm.so.1",RTLD_NOW|RTLD_LOCAL);}
  #define LOAD(f) f=reinterpret_cast<decltype(f)>(symbol(#f));if(!f)throw std::runtime_error("GPU symbol missing: " #f);
  EGL_FUNCTIONS(LOAD) GL_FUNCTIONS(LOAD)
  #undef LOAD
  auto platform=reinterpret_cast<PFNEGLGETPLATFORMDISPLAYEXTPROC>(symbol("eglGetPlatformDisplayEXT"));
  const bool testing=std::getenv("LOLI_GPU_TEST")&&std::string(std::getenv("LOLI_GPU_TEST"))=="1";
  if(testing){if(!platform)throw std::runtime_error("No surfaceless EGL");display=platform(0x31dd,nullptr,nullptr);}
  else{
   createGBM=reinterpret_cast<decltype(createGBM)>(symbol("gbm_create_device"));destroyGBM=reinterpret_cast<decltype(destroyGBM)>(symbol("gbm_device_destroy"));
   if(!createGBM||!destroyGBM)throw std::runtime_error("No GBM device API");
   for(auto path:{"/dev/dri/renderD129","/dev/dri/renderD128","/dev/dri/card1","/dev/dri/card0"}){
    device=open(path,O_RDWR|O_CLOEXEC);if(device<0)continue;gbm=createGBM(device);if(gbm){display=platform?platform(0x31d7,gbm,nullptr):eglGetDisplay(gbm);if(display&&eglInitialize(display,nullptr,nullptr))break;}
    if(gbm)destroyGBM(gbm);gbm=nullptr;close(device);device=-1;display=EGL_NO_DISPLAY;
   }
  }
  if(!display||!eglInitialize(display,nullptr,nullptr))throw std::runtime_error("GPU EGL initialization failed");
  EGLint attrs[]={EGL_SURFACE_TYPE,EGL_PBUFFER_BIT,EGL_RENDERABLE_TYPE,EGL_OPENGL_ES2_BIT,EGL_RED_SIZE,8,EGL_GREEN_SIZE,8,EGL_BLUE_SIZE,8,EGL_ALPHA_SIZE,8,EGL_NONE};EGLConfig config=nullptr;EGLint count=0;
  if(!eglChooseConfig(display,attrs,&config,1,&count)||count<1||!eglBindAPI(EGL_OPENGL_ES_API))throw std::runtime_error("GPU EGL config failed");
  EGLint ctx[]={EGL_CONTEXT_CLIENT_VERSION,2,EGL_NONE},pb[]={EGL_WIDTH,4,EGL_HEIGHT,4,EGL_NONE};context=eglCreateContext(display,config,EGL_NO_CONTEXT,ctx);surface=eglCreatePbufferSurface(display,config,pb);
  if(!context||!surface||!eglMakeCurrent(display,surface,surface,context))throw std::runtime_error("GPU EGL context failed");
  const char*renderer=(const char*)glGetString(GL_RENDERER);name=renderer?renderer:"unknown";
  if(!testing&&(name.find("llvmpipe")!=std::string::npos||name.find("softpipe")!=std::string::npos))throw std::runtime_error("Software GLES is not hardware acceleration");
  const char*vs="attribute vec2 position;void main(){gl_Position=vec4(position,0.0,1.0);}";
  const char*fs=R"GLSL(precision highp float;
   uniform sampler2D background;uniform sampler2D snapshot;uniform vec2 size;uniform vec4 box;uniform float radius;uniform float opacity;
   void main(){vec2 p=vec2(gl_FragCoord.x,size.y-gl_FragCoord.y);vec4 base=texture2D(background,p/size);
    vec2 q=abs(p-box.xy-box.zw*0.5)-box.zw*0.5+radius;
    float d=length(max(q,0.0))+min(max(q.x,q.y),0.0)-radius;
    float coverage=clamp(0.5-d,0.0,1.0)*opacity;
    vec4 shot=texture2D(snapshot,clamp((p-box.xy)/box.zw,0.0,1.0));
    gl_FragColor=vec4(mix(base.rgb,shot.rgb,coverage*shot.a),1.0);
   })GLSL";
  auto compile=[&](GLenum type,const char*source){GLuint id=glCreateShader(type);glShaderSource(id,1,&source,nullptr);glCompileShader(id);GLint ok=0;glGetShaderiv(id,GL_COMPILE_STATUS,&ok);if(!ok){char log[512]{};glGetShaderInfoLog(id,sizeof(log),nullptr,log);glDeleteShader(id);throw std::runtime_error(std::string("GPU shader: ")+log);}return id;};
  GLuint v=compile(GL_VERTEX_SHADER,vs),f=compile(GL_FRAGMENT_SHADER,fs);program=glCreateProgram();glAttachShader(program,v);glAttachShader(program,f);glBindAttribLocation(program,0,"position");glLinkProgram(program);glDeleteShader(v);glDeleteShader(f);GLint linked=0;glGetProgramiv(program,GL_LINK_STATUS,&linked);if(!linked)throw std::runtime_error("GPU program link failed");

  const char*sceneFs=R"GLSL(precision highp float;
   uniform sampler2D source;uniform vec2 size;uniform vec4 box;uniform vec4 tint;uniform float radius;uniform float opacity;uniform float mode;uniform float refraction;
   void main(){vec2 p=vec2(gl_FragCoord.x,size.y-gl_FragCoord.y);
    vec2 q=abs(p-box.xy-box.zw*.5)-box.zw*.5+radius;
    float d=length(max(q,0.0))+min(max(q.x,q.y),0.0)-radius;
    float coverage=clamp(.5-d,0.0,1.0);vec4 c=tint;
    if(mode>.5&&mode<1.5)c=texture2D(source,clamp((p-box.xy)/box.zw,0.0,1.0));
    if(mode>1.5){vec2 local=p-box.xy;float edge=min(min(local.x,local.y),min(box.z-local.x,box.w-local.y));float influence=max(0.0,1.0-edge/12.0);
     bool fullBlur=mode>2.5;
     vec2 pp=fullBlur?p:p+(local-box.zw*.5)/max(box.zw*.5,vec2(1.0))*refraction*influence*influence;
     float spacing=fullBlur?refraction*.5:1.5;
     vec3 blur=vec3(0.0);
     for(int y=-2;y<=2;y++)for(int x=-2;x<=2;x++){vec2 uv=clamp((pp+vec2(float(x),float(y))*spacing)/size,vec2(0.0),vec2(1.0));blur+=texture2D(source,vec2(uv.x,1.0-uv.y)).rgb;}
     c=vec4(mix(blur/25.0,tint.rgb,tint.a),1.0);if(!fullBlur&&d> -1.3)c.rgb=min(c.rgb+vec3(9.0/255.0),vec3(1.0));
    }
    gl_FragColor=vec4(c.rgb,c.a*coverage*opacity);
   })GLSL";
  v=compile(GL_VERTEX_SHADER,vs);f=compile(GL_FRAGMENT_SHADER,sceneFs);sceneProgram=glCreateProgram();glAttachShader(sceneProgram,v);glAttachShader(sceneProgram,f);glBindAttribLocation(sceneProgram,0,"position");glLinkProgram(sceneProgram);glDeleteShader(v);glDeleteShader(f);glGetProgramiv(sceneProgram,GL_LINK_STATUS,&linked);if(!linked)throw std::runtime_error("GPU scene program link failed");
  glGenTextures(1,&backdrop);glBindTexture(GL_TEXTURE_2D,backdrop);textureParameters();
  glGenTextures(3,textures);glGenFramebuffers(1,&fbo);for(auto tex:textures){glBindTexture(GL_TEXTURE_2D,tex);glTexParameteri(GL_TEXTURE_2D,GL_TEXTURE_MIN_FILTER,GL_LINEAR);glTexParameteri(GL_TEXTURE_2D,GL_TEXTURE_MAG_FILTER,GL_LINEAR);glTexParameteri(GL_TEXTURE_2D,GL_TEXTURE_WRAP_S,GL_CLAMP_TO_EDGE);glTexParameteri(GL_TEXTURE_2D,GL_TEXTURE_WRAP_T,GL_CLAMP_TO_EDGE);}
  fprintf(stderr,"GPU ready: %s; GLES2 full scene renderer + snapshot compositor\n",name.c_str());
 }
 void render(const lflgpu::Command&c,uint8_t*memory){
  if(c.magicValue!=lflgpu::magic||c.width<1||c.height<1||c.shotWidth<1||c.shotHeight<1||uint64_t(c.width)*c.height*4>lflgpu::planeBytes||uint64_t(c.shotWidth)*c.shotHeight*4>lflgpu::planeBytes||!(c.w>0&&c.h>0)||c.opacity<0||c.opacity>1)throw std::runtime_error("Invalid GPU frame");
  glActiveTexture(GL_TEXTURE0);glBindTexture(GL_TEXTURE_2D,textures[0]);
  if(width!=int(c.width)||height!=int(c.height)){glTexImage2D(GL_TEXTURE_2D,0,GL_RGBA,c.width,c.height,0,GL_RGBA,GL_UNSIGNED_BYTE,memory);glBindTexture(GL_TEXTURE_2D,textures[2]);glTexImage2D(GL_TEXTURE_2D,0,GL_RGBA,c.width,c.height,0,GL_RGBA,GL_UNSIGNED_BYTE,nullptr);width=c.width;height=c.height;}
  else glTexSubImage2D(GL_TEXTURE_2D,0,0,0,width,height,GL_RGBA,GL_UNSIGNED_BYTE,memory);
  glActiveTexture(GL_TEXTURE1);glBindTexture(GL_TEXTURE_2D,textures[1]);
  if(sw!=int(c.shotWidth)||sh!=int(c.shotHeight)){glTexImage2D(GL_TEXTURE_2D,0,GL_RGBA,c.shotWidth,c.shotHeight,0,GL_RGBA,GL_UNSIGNED_BYTE,memory+lflgpu::planeBytes);sw=c.shotWidth;sh=c.shotHeight;}
  else if(c.uploadShot)glTexSubImage2D(GL_TEXTURE_2D,0,0,0,sw,sh,GL_RGBA,GL_UNSIGNED_BYTE,memory+lflgpu::planeBytes);
  glBindFramebuffer(GL_FRAMEBUFFER,fbo);glFramebufferTexture2D(GL_FRAMEBUFFER,GL_COLOR_ATTACHMENT0,GL_TEXTURE_2D,textures[2],0);if(glCheckFramebufferStatus(GL_FRAMEBUFFER)!=GL_FRAMEBUFFER_COMPLETE)throw std::runtime_error("GPU framebuffer incomplete");
  glViewport(0,0,width,height);glDisable(GL_BLEND);glDisable(GL_SCISSOR_TEST);glDisable(GL_DEPTH_TEST);glUseProgram(program);
  glActiveTexture(GL_TEXTURE0);glBindTexture(GL_TEXTURE_2D,textures[0]);glUniform1i(uniformLocation(program,"background"),0);glUniform1i(uniformLocation(program,"snapshot"),1);glUniform2f(uniformLocation(program,"size"),width,height);glUniform4f(uniformLocation(program,"box"),c.x,c.y,c.w,c.h);glUniform1f(uniformLocation(program,"radius"),std::max(0.f,std::min(c.radius,std::min(c.w,c.h)*.5f)));glUniform1f(uniformLocation(program,"opacity"),c.opacity);
  const GLfloat vertices[]={-1,-1,3,-1,-1,3};glEnableVertexAttribArray(0);glVertexAttribPointer(0,2,GL_FLOAT,GL_FALSE,0,vertices);glDrawArrays(GL_TRIANGLES,0,3);
  glReadPixels(0,0,width,height,GL_RGBA,GL_UNSIGNED_BYTE,memory+lflgpu::planeBytes*2);if(glGetError()!=GL_NO_ERROR)throw std::runtime_error("GPU draw/readback error");
 }

 void textureParameters(){glTexParameteri(GL_TEXTURE_2D,GL_TEXTURE_MIN_FILTER,GL_LINEAR);glTexParameteri(GL_TEXTURE_2D,GL_TEXTURE_MAG_FILTER,GL_LINEAR);glTexParameteri(GL_TEXTURE_2D,GL_TEXTURE_WRAP_S,GL_CLAMP_TO_EDGE);glTexParameteri(GL_TEXTURE_2D,GL_TEXTURE_WRAP_T,GL_CLAMP_TO_EDGE);}
 void renderScene(const lflgpu::SceneHeader&h,const std::vector<lflgpu::Op>&ops,uint8_t*memory){
  if(h.magicValue!=lflgpu::sceneMagic||!h.width||!h.height||uint64_t(h.width)*h.height*4>lflgpu::planeBytes||h.count!=ops.size()||h.bytes>lflgpu::sceneOutput)throw std::runtime_error("Invalid scene header");
  glActiveTexture(GL_TEXTURE0);glBindTexture(GL_TEXTURE_2D,textures[2]);
  if(width!=int(h.width)||height!=int(h.height)){glTexImage2D(GL_TEXTURE_2D,0,GL_RGBA,h.width,h.height,0,GL_RGBA,GL_UNSIGNED_BYTE,nullptr);glBindTexture(GL_TEXTURE_2D,backdrop);glTexImage2D(GL_TEXTURE_2D,0,GL_RGBA,h.width,h.height,0,GL_RGBA,GL_UNSIGNED_BYTE,nullptr);width=h.width;height=h.height;}
  // Legacy snapshot draws can resize the output without allocating backdrop.
  if(bw!=width||bh!=height){glBindTexture(GL_TEXTURE_2D,backdrop);glTexImage2D(GL_TEXTURE_2D,0,GL_RGBA,width,height,0,GL_RGBA,GL_UNSIGNED_BYTE,nullptr);bw=width;bh=height;}
  glBindFramebuffer(GL_FRAMEBUFFER,fbo);glFramebufferTexture2D(GL_FRAMEBUFFER,GL_COLOR_ATTACHMENT0,GL_TEXTURE_2D,textures[2],0);if(glCheckFramebufferStatus(GL_FRAMEBUFFER)!=GL_FRAMEBUFFER_COMPLETE)throw std::runtime_error("GPU scene framebuffer incomplete");
  glViewport(0,0,width,height);glDisable(GL_SCISSOR_TEST);glDisable(GL_DEPTH_TEST);glClearColor(21.f/255,23.f/255,27.f/255,1);glClear(GL_COLOR_BUFFER_BIT);glUseProgram(sceneProgram);glEnable(GL_BLEND);glBlendFuncSeparate(GL_SRC_ALPHA,GL_ONE_MINUS_SRC_ALPHA,GL_ONE,GL_ONE_MINUS_SRC_ALPHA);
  GLuint boundTexture=0;bool blending=true;int lastX=-1,lastY=-1,lastW=-1,lastH=-1;
  auto uniform=[&](const char*n){return uniformLocation(sceneProgram,n);};
  glUniform1i(uniform("source"),0);glUniform2f(uniform("size"),width,height);glEnableVertexAttribArray(0);
  for(const auto&o:ops){
   if(o.kind==lflgpu::Drop){auto it=assets.find(o.id);if(it!=assets.end()){assetBytes-=size_t(it->second.w)*it->second.h*4;glDeleteTextures(1,&it->second.texture);assets.erase(it);boundTexture=0;}continue;}
   if(o.kind==lflgpu::Upload){const uint64_t bytes=uint64_t(o.width)*o.height*4;if(!o.id||!o.width||!o.height||o.width>4096||o.height>4096||uint64_t(o.offset)+bytes>h.bytes||assets.count(o.id)||assetBytes+bytes>48*1024*1024)throw std::runtime_error("Invalid GPU texture upload");Asset a;a.w=o.width;a.h=o.height;glGenTextures(1,&a.texture);glBindTexture(GL_TEXTURE_2D,a.texture);textureParameters();glTexImage2D(GL_TEXTURE_2D,0,GL_RGBA,a.w,a.h,0,GL_RGBA,GL_UNSIGNED_BYTE,memory+o.offset);assets[o.id]=a;assetBytes+=bytes;boundTexture=a.texture;continue;}
   if(!std::isfinite(o.x)||!std::isfinite(o.y)||!std::isfinite(o.w)||!std::isfinite(o.h)||!std::isfinite(o.radius)||!std::isfinite(o.opacity)||!(o.w>0&&o.h>0)||o.w>4096||o.h>4096)throw std::runtime_error("Invalid GPU shape");
   const int x=std::max({0,int(o.clipX),int(std::floor(o.x))}),y=std::max({0,int(o.clipY),int(std::floor(o.y))}),right=std::min({width,int(o.clipX)+std::max(0,int(o.clipW)),int(std::ceil(o.x+o.w))}),bottom=std::min({height,int(o.clipY)+std::max(0,int(o.clipH)),int(std::ceil(o.y+o.h))});if(right<=x||bottom<=y)continue;
   glEnable(GL_SCISSOR_TEST);if(x!=lastX||height-bottom!=lastY||right-x!=lastW||bottom-y!=lastH){lastX=x;lastY=height-bottom;lastW=right-x;lastH=bottom-y;glScissor(lastX,lastY,lastW,lastH);}float mode=0;
   if(o.kind==lflgpu::Texture){auto it=assets.find(o.id);if(it==assets.end())throw std::runtime_error("GPU texture missing");if(boundTexture!=it->second.texture){glBindTexture(GL_TEXTURE_2D,it->second.texture);boundTexture=it->second.texture;}mode=1;}
   else if(o.kind==lflgpu::Glass||o.kind==lflgpu::Blur){
    glBindTexture(GL_TEXTURE_2D,backdrop);boundTexture=backdrop;
    const bool fullBlur=o.kind==lflgpu::Blur;
    // Preserve framebuffer coordinates while copying only the visible sample region.
    const int halo=fullBlur?17:12,left=std::max(0,x-halo),top=std::max(0,y-halo),r=std::min(width,right+halo),b=std::min(height,bottom+halo);
    glCopyTexSubImage2D(GL_TEXTURE_2D,0,left,height-b,left,height-b,r-left,b-top);mode=fullBlur?3:2;}
   else if(o.kind!=lflgpu::Rect&&o.kind!=lflgpu::Hole)throw std::runtime_error("Unknown GPU operation");
   const bool blend=o.kind!=lflgpu::Hole;if(blending!=blend){blend?glEnable(GL_BLEND):glDisable(GL_BLEND);blending=blend;}
   glUniform4f(uniform("box"),o.x,o.y,o.w,o.h);glUniform4f(uniform("tint"),o.r,o.g,o.b,o.a);glUniform1f(uniform("radius"),std::max(0.f,std::min(o.radius,std::min(o.w,o.h)*.5f)));glUniform1f(uniform("opacity"),std::max(0.f,std::min(o.opacity,1.f)));glUniform1f(uniform("refraction"),std::max(0.f,std::min(o.refraction,o.kind==lflgpu::Blur?16.f:8.f)));glUniform1f(uniform("mode"),mode);
   const float l=o.x/width*2-1,r=(o.x+o.w)/width*2-1,t=1-o.y/height*2,b=1-(o.y+o.h)/height*2;const GLfloat vertices[]={l,t,l,b,r,t,r,b};glVertexAttribPointer(0,2,GL_FLOAT,GL_FALSE,0,vertices);glDrawArrays(GL_TRIANGLE_STRIP,0,4);
  }
  glDisable(GL_SCISSOR_TEST);glReadPixels(0,0,width,height,GL_RGBA,GL_UNSIGNED_BYTE,memory+lflgpu::sceneOutput);if(glGetError()!=GL_NO_ERROR)throw std::runtime_error("GPU scene draw/readback error");
 }
 ~Renderer(){if(display&&eglMakeCurrent){eglMakeCurrent(display,surface,surface,context);if(glDeleteFramebuffers&&fbo)glDeleteFramebuffers(1,&fbo);if(glDeleteTextures)glDeleteTextures(3,textures);if(glDeleteTextures){for(auto&a:assets)glDeleteTextures(1,&a.second.texture);if(backdrop)glDeleteTextures(1,&backdrop);}if(glDeleteProgram&&sceneProgram)glDeleteProgram(sceneProgram);if(glDeleteProgram&&program)glDeleteProgram(program);eglMakeCurrent(display,EGL_NO_SURFACE,EGL_NO_SURFACE,EGL_NO_CONTEXT);if(surface&&eglDestroySurface)eglDestroySurface(display,surface);if(context&&eglDestroyContext)eglDestroyContext(display,context);if(eglTerminate)eglTerminate(display);}if(gbm&&destroyGBM)destroyGBM(gbm);if(device>=0)close(device);for(auto h:{gbmLib,gles,egl,mali,drm})if(h)dlclose(h);}
};
}
int main(int argc,char**argv){std::signal(SIGPIPE,SIG_IGN);try{
 Renderer renderer;renderer.init();
 if(argc==2&&std::string(argv[1])=="--self-test"){
  std::vector<uint8_t> memory(lflgpu::sharedBytes,255);lflgpu::Command c;c.width=96;c.height=64;c.shotWidth=96;c.shotHeight=64;c.uploadShot=1;c.x=12;c.y=8;c.w=72;c.h=48;c.radius=12;
  for(size_t i=0;i<96*64;i++){memory[i*4]=memory[i*4+1]=memory[i*4+2]=0;memory[lflgpu::planeBytes+i*4+1]=0;memory[lflgpu::planeBytes+i*4+2]=0;}
  for(float a:{1.f,.5f,0.f}){c.opacity=a;renderer.render(c,memory.data());auto*out=memory.data()+lflgpu::planeBytes*2;if(std::abs(int(out[(32*96+48)*4])-int(255*a))>2||out[(55*96+12)*4]>3)throw std::runtime_error("GPU alpha/rounded-corner pixel self-test failed");}
  lflgpu::SceneHeader h;h.width=96;h.height=64;h.count=4;h.bytes=16;
  std::vector<lflgpu::Op> ops(4);ops[0].kind=lflgpu::Upload;ops[0].id=7;ops[0].width=2;ops[0].height=2;
  for(int i=0;i<4;i++){memory[i*4]=20;memory[i*4+1]=200;memory[i*4+2]=80;memory[i*4+3]=255;}
  ops[1].kind=lflgpu::Texture;ops[1].id=7;ops[1].x=10;ops[1].y=10;ops[1].w=60;ops[1].h=44;ops[1].radius=10;ops[1].clipW=96;ops[1].clipH=64;
  ops[2].kind=lflgpu::Hole;ops[2].x=30;ops[2].y=20;ops[2].w=20;ops[2].h=20;ops[2].r=ops[2].g=ops[2].b=ops[2].a=0;ops[2].clipW=96;ops[2].clipH=64;
  ops[3].kind=lflgpu::Glass;ops[3].x=74;ops[3].y=10;ops[3].w=18;ops[3].h=44;ops[3].radius=6;ops[3].clipW=96;ops[3].clipH=64;ops[3].a=.5;
  renderer.renderScene(h,ops,memory.data());auto*out=memory.data()+lflgpu::sceneOutput;
  auto pixel=[&](int x,int y){return out+((63-y)*96+x)*4;};
  if(pixel(40,30)[3]!=0||pixel(40,30)[0]!=0||pixel(20,30)[1]!=200||pixel(10,10)[1]==200)throw std::runtime_error("GPU scene texture/hole/rounded pixel self-test failed");
  ops.erase(ops.begin());h.count=ops.size();h.bytes=0;renderer.renderScene(h,ops,memory.data());
  lflgpu::Op drop;drop.kind=lflgpu::Drop;drop.id=7;ops={drop};h.count=1;renderer.renderScene(h,ops,memory.data());if(!renderer.assets.empty()||renderer.assetBytes)throw std::runtime_error("GPU texture release self-test failed");
  fprintf(stderr,"PASS GPU actual shader snapshot + full scene textures/cache/hole alpha/rounded/glass/release: %s\n",renderer.name.c_str());return 0;
 }
 if(argc!=1)throw std::runtime_error("Invalid helper arguments");
 void*m=mmap(nullptr,lflgpu::sharedBytes,PROT_READ|PROT_WRITE,MAP_SHARED,3,0);if(m==MAP_FAILED)throw std::runtime_error("GPU shared mmap failed");
 uint32_t ready=lflgpu::magic;if(!io(4,&ready,4,true)){munmap(m,lflgpu::sharedBytes);return 0;}
 lflgpu::Command c;uint64_t frames=0;double ms=0;
 while(io(4,&c.magicValue,4,false)){auto start=std::chrono::steady_clock::now();
 if(c.magicValue==lflgpu::sceneMagic){lflgpu::SceneHeader h;h.magicValue=c.magicValue;if(!io(4,(char*)&h+4,sizeof(h)-4,false))break;if(h.count>8192)throw std::runtime_error("Scene operation limit");std::vector<lflgpu::Op> ops(h.count);if(!io(4,ops.data(),ops.size()*sizeof(lflgpu::Op),false))break;renderer.renderScene(h,ops,(uint8_t*)m);}
 else{if(!io(4,(char*)&c+4,sizeof(c)-4,false))break;renderer.render(c,(uint8_t*)m);}ms+=std::chrono::duration<double,std::milli>(std::chrono::steady_clock::now()-start).count();frames++;uint32_t ack=0;if(!io(4,&ack,4,true))break;}
 fprintf(stderr,"GPU stopped: frames=%llu meanShaderReadbackMs=%.2f\n",(unsigned long long)frames,frames?ms/frames:0);munmap(m,lflgpu::sharedBytes);return 0;
 }catch(const std::exception&e){fprintf(stderr,"GPU unavailable: %s\n",e.what());return 1;}}

#include "pen_display.hpp"
#include "drm/drm.h"
#include "drm/drm_mode.h"
#include "drm/drm_fourcc.h"
#include <linux/input.h>
#include <sys/ioctl.h>
#include <sys/mman.h>
#include <sys/syscall.h>
#include <unistd.h>
#include <fcntl.h>
#include <dirent.h>
#include <cstdio>
#include <cstring>
#include <cerrno>
#include <stdexcept>
#include <string>
#include <vector>
#include <algorithm>
namespace {
void checked(int fd,unsigned long op,void*arg,const char*what){if(ioctl(fd,op,arg)<0)throw std::runtime_error(std::string(what)+": "+strerror(errno));}
drm_mode_get_plane plane(int fd,uint32_t id){drm_mode_get_plane p{};p.plane_id=id;checked(fd,DRM_IOCTL_MODE_GETPLANE,&p,"GETPLANE");return p;}
uint64_t property(int fd,uint32_t id,const char*name){drm_mode_obj_get_properties o{};o.obj_id=id;o.obj_type=DRM_MODE_OBJECT_PLANE;checked(fd,DRM_IOCTL_MODE_OBJ_GETPROPERTIES,&o,"properties");std::vector<uint32_t>ids(o.count_props);std::vector<uint64_t>values(o.count_props);o.props_ptr=(uintptr_t)ids.data();o.prop_values_ptr=(uintptr_t)values.data();checked(fd,DRM_IOCTL_MODE_OBJ_GETPROPERTIES,&o,"property values");for(size_t i=0;i<ids.size();i++){drm_mode_get_property p{};p.prop_id=ids[i];checked(fd,DRM_IOCTL_MODE_GETPROPERTY,&p,"property name");if(!strcmp(p.name,name))return values[i];}return 0;}
uint32_t propertyId(int fd,uint32_t id,const char*name){drm_mode_obj_get_properties o{};o.obj_id=id;o.obj_type=DRM_MODE_OBJECT_PLANE;checked(fd,DRM_IOCTL_MODE_OBJ_GETPROPERTIES,&o,"atomic properties");std::vector<uint32_t>ids(o.count_props);std::vector<uint64_t>values(o.count_props);o.props_ptr=(uintptr_t)ids.data();o.prop_values_ptr=(uintptr_t)values.data();checked(fd,DRM_IOCTL_MODE_OBJ_GETPROPERTIES,&o,"atomic property values");for(auto id:ids){drm_mode_get_property p{};p.prop_id=id;checked(fd,DRM_IOCTL_MODE_GETPROPERTY,&p,"atomic property name");if(!strcmp(p.name,name))return id;}throw std::runtime_error(std::string("Missing plane property: ")+name);}
int borrow(int pid){int pfd=syscall(434,pid,0);if(pfd<0)throw std::runtime_error("pidfd_open failed");std::string path="/proc/"+std::to_string(pid)+"/fd";DIR*d=opendir(path.c_str());int fd=-1;if(d){while(auto*e=readdir(d)){char buf[512];auto full=path+"/"+e->d_name;auto n=readlink(full.c_str(),buf,sizeof(buf)-1);if(n<0)continue;buf[n]=0;if(strcmp(buf,"/dev/dri/card0"))continue;fd=syscall(438,pfd,atoi(e->d_name),0);break;}closedir(d);}close(pfd);if(fd<0)throw std::runtime_error("Cannot borrow display-owner DRM descriptor; refusing takeover");return fd;}
}
struct PenDisplay::State {
 struct Buffer {uint32_t fb=0,handle=0,pitch=0;uint64_t size=0;void*map=MAP_FAILED;};
 int master=-1,buffer=-1,input=-1;uint32_t crtc=0,planeId=0;Buffer buffers[2];int front=-1,crtcIndex=0,lw=0,lh=0;bool atomic=false;uint32_t props[10]{};int pw=0,ph=0;input_absinfo ax{},ay{};int tx=0,ty=0,slot=0;bool down=false,pending=false;
 bool owns(uint32_t fb)const{return fb&&(fb==buffers[0].fb||fb==buffers[1].fb);}
 ~State(){if(master>=0&&planeId){try{if(owns(plane(master,planeId).fb_id)){drm_mode_set_plane p{};p.plane_id=planeId;ioctl(master,DRM_IOCTL_MODE_SETPLANE,&p);}}catch(...){}}
 if(input>=0){ioctl(input,EVIOCGRAB,0);close(input);}for(auto&b:buffers){if(b.map!=MAP_FAILED)munmap(b.map,b.size);if(buffer>=0){if(b.fb)ioctl(buffer,DRM_IOCTL_MODE_RMFB,&b.fb);if(b.handle){drm_mode_destroy_dumb d{};d.handle=b.handle;ioctl(buffer,DRM_IOCTL_MODE_DESTROY_DUMB,&d);}}}if(buffer>=0)close(buffer);if(master>=0)close(master);}

};
PenDisplay::PenDisplay(int pid,bool captureInput,int logicalWidth,int logicalHeight):state(new State){auto&s=*state;s.master=borrow(pid);s.buffer=open("/dev/dri/card0",O_RDWR|O_CLOEXEC);if(s.buffer<0)throw std::runtime_error("Cannot open allocation device");drm_set_client_cap cap{DRM_CLIENT_CAP_UNIVERSAL_PLANES,1};checked(s.master,DRM_IOCTL_SET_CLIENT_CAP,&cap,"universal planes");
 drm_mode_card_res res{};checked(s.master,DRM_IOCTL_MODE_GETRESOURCES,&res,"resources");std::vector<uint32_t>cs(res.count_crtcs);res.crtc_id_ptr=(uintptr_t)cs.data();res.count_fbs=0;res.count_connectors=0;res.count_encoders=0;checked(s.master,DRM_IOCTL_MODE_GETRESOURCES,&res,"crtcs");int ci=-1;for(size_t i=0;i<cs.size();i++){drm_mode_crtc c{};c.crtc_id=cs[i];checked(s.master,DRM_IOCTL_MODE_GETCRTC,&c,"crtc");if(c.mode_valid){s.crtc=c.crtc_id;s.pw=c.mode.hdisplay;s.ph=c.mode.vdisplay;ci=i;break;}}if(ci<0||s.pw<=0||s.ph<=0)throw std::runtime_error("No active display; refusing mode change");
 drm_mode_get_plane_res pr{};checked(s.master,DRM_IOCTL_MODE_GETPLANERESOURCES,&pr,"planes");std::vector<uint32_t>ps(pr.count_planes);pr.plane_id_ptr=(uintptr_t)ps.data();checked(s.master,DRM_IOCTL_MODE_GETPLANERESOURCES,&pr,"plane IDs");uint64_t best=0,activeZ=0;
 for(auto id:ps){auto p=plane(s.master,id);if(p.crtc_id==s.crtc)activeZ=std::max(activeZ,property(s.master,id,"zpos"));if(p.fb_id||p.crtc_id||!(p.possible_crtcs&(1u<<ci))||property(s.master,id,"type")!=0 /* DRM overlay type */)continue;std::vector<uint32_t>formats(p.count_format_types);p.format_type_ptr=(uintptr_t)formats.data();checked(s.master,DRM_IOCTL_MODE_GETPLANE,&p,"formats");if(std::find(formats.begin(),formats.end(),DRM_FORMAT_ARGB8888)==formats.end())continue;auto z=property(s.master,id,"zpos");if(!s.planeId||z>best){s.planeId=id;best=z;}}
 if(!s.planeId||best<=activeZ)throw std::runtime_error("No free overlay above current display; refusing takeover");
 drm_set_client_cap atomicCap{DRM_CLIENT_CAP_ATOMIC,1};
 if(ioctl(s.master,DRM_IOCTL_SET_CLIENT_CAP,&atomicCap)==0){const char*names[]={"FB_ID","CRTC_ID","CRTC_X","CRTC_Y","CRTC_W","CRTC_H","SRC_X","SRC_Y","SRC_W","SRC_H"};for(int i=0;i<10;i++)s.props[i]=propertyId(s.master,s.planeId,names[i]);s.atomic=true;}
 s.crtcIndex=ci;s.lw=logicalWidth?logicalWidth:s.ph;s.lh=logicalHeight?logicalHeight:s.pw;
 for(auto&b:s.buffers){drm_mode_create_dumb create{};create.width=s.pw;create.height=s.ph;create.bpp=32;checked(s.buffer,DRM_IOCTL_MODE_CREATE_DUMB,&create,"dumb buffer");b.handle=create.handle;b.pitch=create.pitch;b.size=create.size;
 drm_mode_fb_cmd2 fb{};fb.width=s.pw;fb.height=s.ph;fb.pixel_format=DRM_FORMAT_ARGB8888;fb.handles[0]=b.handle;fb.pitches[0]=b.pitch;checked(s.buffer,DRM_IOCTL_MODE_ADDFB2,&fb,"framebuffer");b.fb=fb.fb_id;
 drm_mode_map_dumb mm{};mm.handle=b.handle;checked(s.buffer,DRM_IOCTL_MODE_MAP_DUMB,&mm,"map buffer");b.map=mmap(nullptr,b.size,PROT_READ|PROT_WRITE,MAP_SHARED,s.buffer,mm.offset);if(b.map==MAP_FAILED)throw std::runtime_error("mmap failed");}
 if(captureInput){
 for(int i=0;i<32;i++){auto path="/dev/input/event"+std::to_string(i);int fd=open(path.c_str(),O_RDONLY|O_NONBLOCK|O_CLOEXEC);if(fd<0)continue;char name[128]{};ioctl(fd,EVIOCGNAME(sizeof(name)),name);if(strstr(name,"sitronix")&&ioctl(fd,EVIOCGABS(ABS_MT_POSITION_X),&s.ax)==0&&ioctl(fd,EVIOCGABS(ABS_MT_POSITION_Y),&s.ay)==0){if(ioctl(fd,EVIOCGRAB,1)==0){s.input=fd;break;}}close(fd);}
 if(s.input<0)throw std::runtime_error("Cannot exclusively read touch device; refusing overlay");}
 fprintf(stderr,"PEN ready: physical=%dx%d logical=%dx%d plane=%u buffers=%u,%u host-touch=%d atomic=%d\n",s.pw,s.ph,width(),height(),s.planeId,s.buffers[0].fb,s.buffers[1].fb,!captureInput,s.atomic);
}
PenDisplay::~PenDisplay()=default;
int PenDisplay::width()const{return state->lw;}
int PenDisplay::height()const{return state->lh;}
void PenDisplay::present(SDL_Surface*surface){auto&s=*state;
 const bool portrait=surface->w==s.lh&&surface->h==s.lw;
 if(!portrait&&(surface->w!=s.lw||surface->h!=s.lh))throw std::runtime_error("Wrong cfg render dimensions");
 auto p=plane(s.master,s.planeId);if((p.fb_id&&!s.owns(p.fb_id))||(p.crtc_id&&p.crtc_id!=s.crtc))throw std::runtime_error("Overlay claimed by another application; releasing experiment");
 // Only write the back buffer. Preserve logical pixels with one scale factor and
 // center the viewport when the panel aspect ratio differs from cfg.json.
 const int next=s.front==0?1:0;auto&b=s.buffers[next];
 // The scanout is mounted 90 degrees from the host's landscape coordinates.
 // Fit against the rotated panel dimensions before mapping back to the surface.
 const double scale=std::min(double(s.ph)/s.lw,double(s.pw)/s.lh);
 const double offsetX=(s.ph-s.lw*scale)/2,offsetY=(s.pw-s.lh*scale)/2;
 for(int py=0;py<s.ph;py++){
  auto*dst=(uint32_t*)((uint8_t*)b.map+py*b.pitch);
  for(int px=0;px<s.pw;px++){
   const double logicalX=(s.ph-py-.5-offsetX)/scale,logicalY=(px+.5-offsetY)/scale;
   uint32_t pixel=0xff000000u;
   if(logicalX>=0&&logicalY>=0&&logicalX<s.lw&&logicalY<s.lh){
    const int lx=std::clamp(int(logicalX),0,s.lw-1),ly=std::clamp(int(logicalY),0,s.lh-1);
    const int sx=portrait?s.lh-1-ly:lx,sy=portrait?lx:ly;
    pixel=*((uint32_t*)((uint8_t*)surface->pixels+sy*surface->pitch)+sx);
   }
   // Preserve coverage: partial-alpha UI must not seal the video plane below.
   dst[px]=pixel;
  }
 }
 if(s.atomic){
  // Blocking atomic plane commit completes the scanout handover before the old
  // front buffer is reused. No NONBLOCK, no ALLOW_MODESET, no primary changes.
  uint32_t object=s.planeId,count=10;uint64_t values[]={b.fb,s.crtc,0,0,uint64_t(s.pw),uint64_t(s.ph),0,0,uint64_t(s.pw)<<16,uint64_t(s.ph)<<16};
  drm_mode_atomic commit{};commit.count_objs=1;commit.objs_ptr=(uintptr_t)&object;commit.count_props_ptr=(uintptr_t)&count;commit.props_ptr=(uintptr_t)s.props;commit.prop_values_ptr=(uintptr_t)values;
  checked(s.master,DRM_IOCTL_MODE_ATOMIC,&commit,"atomic overlay present");
 }else{
  drm_mode_set_plane set{};set.plane_id=s.planeId;set.crtc_id=s.crtc;set.fb_id=b.fb;set.crtc_w=s.pw;set.crtc_h=s.ph;set.src_w=s.pw<<16;set.src_h=s.ph<<16;
  checked(s.master,DRM_IOCTL_MODE_SETPLANE,&set,"present overlay");
  drm_wait_vblank wait{};wait.request.type=static_cast<drm_vblank_seq_type>(_DRM_VBLANK_RELATIVE|(s.crtcIndex<<_DRM_VBLANK_HIGH_CRTC_SHIFT));wait.request.sequence=1;
  // Some panel/self-refresh drivers reject WAIT_VBLANK; SETPLANE already uses a
  // blocking legacy commit. Do not tear down a valid frame on that limitation.
  if(ioctl(s.master,DRM_IOCTL_WAIT_VBLANK,&wait)<0&&errno!=EINVAL&&errno!=ENOTSUP&&errno!=EINTR)throw std::runtime_error(std::string("overlay vblank: ")+strerror(errno));
 }
 s.front=next;
}

std::vector<std::pair<float,float>> PenDisplay::touches(){auto&s=*state;std::vector<std::pair<float,float>>result;input_event e{};while(read(s.input,&e,sizeof(e))==sizeof(e)){
 if(e.type==EV_ABS&&e.code==ABS_MT_SLOT)s.slot=e.value;
 if(e.type==EV_ABS&&s.slot==0){if(e.code==ABS_MT_POSITION_X)s.tx=e.value;if(e.code==ABS_MT_POSITION_Y)s.ty=e.value;if(e.code==ABS_MT_TRACKING_ID){if(e.value>=0){s.down=true;s.pending=true;}else s.down=false;}}
 if(e.type==EV_SYN&&e.code==SYN_REPORT&&s.pending&&s.down){s.pending=false;float x=float(s.tx-s.ax.minimum)/std::max(1,s.ax.maximum-s.ax.minimum),y=float(s.ty-s.ay.minimum)/std::max(1,s.ay.maximum-s.ay.minimum);if(s.ax.maximum-s.ax.minimum>s.ay.maximum-s.ay.minimum)result.push_back({x*width(),y*height()});else result.push_back({(1-y)*width(),x*height()});}}
 return result;}

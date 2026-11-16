#define _GNU_SOURCE
#include <stdio.h>
#include <stdlib.h>
#include <unistd.h>
#include <dirent.h>
#include <fcntl.h>
#include <sys/syscall.h>
#include <sys/ioctl.h>
#include <dlfcn.h>
#include <errno.h>
#include <string.h>
#include <xf86drm.h>
#include <xf86drmMode.h>
int main(int argc,char**argv){
 if(argc!=2){fprintf(stderr,"usage: drm-probe MINIAPP_PID\n");return 2;}
 void*lib=dlopen("libdrm.so.2",RTLD_NOW);if(!lib){fprintf(stderr,"%s\n",dlerror());return 1;}
 #define FN(name) __typeof__(&name) p##name=dlsym(lib,#name)
 FN(drmModeGetResources);FN(drmModeGetCrtc);FN(drmModeGetPlaneResources);FN(drmModeGetPlane);FN(drmSetClientCap);FN(drmModeObjectGetProperties);FN(drmModeGetProperty);
 char dir[128];snprintf(dir,sizeof(dir),"/proc/%d/fd",atoi(argv[1]));DIR*d=opendir(dir);if(!d){perror("opendir");return 1;}struct dirent*e;int fd=-1;int pidfd=syscall(434,atoi(argv[1]),0);
 while((e=readdir(d))){char path[256],target[256];snprintf(path,sizeof(path),"%s/%s",dir,e->d_name);ssize_t n=readlink(path,target,sizeof(target)-1);if(n<0)continue;target[n]=0;if(!strstr(target,"/dev/dri/card0"))continue;fd=syscall(438,pidfd,atoi(e->d_name),0);printf("DRM source=%s borrow=%d errno=%d\n",target,fd,errno);break;}
 closedir(d);if(pidfd>=0)close(pidfd);if(fd<0){fd=open("/dev/dri/card0",O_RDWR|O_CLOEXEC);printf("read-only inspection via separate fd=%d\n",fd);}if(fd<0)return 1;
 pdrmSetClientCap(fd,DRM_CLIENT_CAP_UNIVERSAL_PLANES,1);
 drmModeRes*r=pdrmModeGetResources(fd);if(!r){perror("resources");return 1;}
 for(int i=0;i<r->count_crtcs;i++){drmModeCrtc*c=pdrmModeGetCrtc(fd,r->crtcs[i]);if(c)printf("CRTC %u fb=%u size=%ux%u mode=%s\n",c->crtc_id,c->buffer_id,c->width,c->height,c->mode.name);}
 drmModePlaneRes*ps=pdrmModeGetPlaneResources(fd);if(ps)for(unsigned i=0;i<ps->count_planes;i++){drmModePlane*p=pdrmModeGetPlane(fd,ps->planes[i]);if(!p)continue;printf("PLANE %u crtc=%u fb=%u possible=%x\n",p->plane_id,p->crtc_id,p->fb_id,p->possible_crtcs);drmModeObjectProperties*o=pdrmModeObjectGetProperties(fd,p->plane_id,DRM_MODE_OBJECT_PLANE);if(o)for(unsigned j=0;j<o->count_props;j++){drmModePropertyRes*pr=pdrmModeGetProperty(fd,o->props[j]);if(pr)printf("  %s=%llu\n",pr->name,(unsigned long long)o->prop_values[j]);}}
 close(fd);return 0;
}

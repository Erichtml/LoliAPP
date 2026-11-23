#pragma once
#include <atomic>
#include <chrono>
#include <csignal>
#include <memory>
#include <mutex>
#include <string>
#include <thread>
#include <vector>
#include <fcntl.h>
#include <sys/prctl.h>
#include <sys/stat.h>
#include <sys/wait.h>
#include <unistd.h>
#include <cerrno>
#include <stdexcept>
#include "private-store.hpp"
namespace lflcamera {
inline long long milliseconds(){return std::chrono::duration_cast<std::chrono::milliseconds>(std::chrono::steady_clock::now().time_since_epoch()).count();}
// Each job owns exactly one process group and one waiter; no process-name sweep.
struct Job {
 std::atomic<bool>cancelled{false},done{false};std::atomic<int>code{-1};
 static std::shared_ptr<Job>start(const std::string&command,int timeoutMs){
  auto job=std::make_shared<Job>();const pid_t parent=getpid();pid_t pid=fork();
  if(pid<0)throw std::runtime_error("Cannot start camera process");
  if(pid==0){prctl(PR_SET_PDEATHSIG,SIGKILL);if(getppid()!=parent)_exit(125);if(setsid()<0)_exit(125);int fd=open("/dev/null",O_RDWR);if(fd>=0){dup2(fd,0);dup2(fd,1);dup2(fd,2);if(fd>2)close(fd);}execl("/bin/sh","sh","-c",command.c_str(),(char*)nullptr);_exit(127);}
  std::thread([job,pid,timeoutMs]{const auto start=milliseconds();long long stopped=0;int status=0;
   for(;;){siginfo_t info{};auto r=waitid(P_PID,pid,&info,WEXITED|WNOHANG|WNOWAIT);if(r==0&&info.si_pid==pid){kill(-pid,SIGKILL);while(waitpid(pid,&status,0)<0&&errno==EINTR){}job->code=WIFEXITED(status)?WEXITSTATUS(status):128+WTERMSIG(status);break;}if(r<0&&errno!=EINTR){job->code=126;break;}
    const auto now=milliseconds();if(job->cancelled||now-start>=timeoutMs){if(!stopped){job->cancelled=true;stopped=now;kill(-pid,SIGTERM);kill(pid,SIGTERM);}else if(now-stopped>=250){kill(-pid,SIGKILL);kill(pid,SIGKILL);}}
    std::this_thread::sleep_for(std::chrono::milliseconds(20));
   }
   // The shell may exit first: also terminate any surviving pipeline children.
   job->done=true;
  }).detach();return job;
 }
};
struct Rect {int x=0,y=0,w=0,h=0;};
inline std::string flip(int rotation){switch(rotation){case 0:return "none";case 90:return "90r";case 180:return "180";case 270:return "90l";default:throw std::runtime_error("Invalid camera rotation");}}
inline std::string filter(int rotation){switch(rotation){case 0:return "setsar=1";case 90:return "transpose=1,setsar=1";case 180:return "hflip,vflip,setsar=1";case 270:return "transpose=2,setsar=1";default:throw std::runtime_error("Invalid camera rotation");}}
inline std::string previewCommand(Rect r,int rotation){
 flip(rotation);if(r.x<0||r.y<0||r.w<1||r.h<1||r.w>4096||r.h>4096||r.x>4096-r.w||r.y>4096-r.h)throw std::runtime_error("Invalid camera viewport");
 return "exec gst-launch-1.0 -q v4l2src device=/dev/video30 ! video/x-raw,width=640,height=360,framerate=30/1,pixel-aspect-ratio=1/1 ! videoflip video-direction="+flip(rotation)+" qos=false ! kmssink plane-id=75 sync=false driver-name=rockchip force-aspect-ratio=true render-rectangle=\"<"+std::to_string(r.x)+","+std::to_string(r.y)+","+std::to_string(r.w)+","+std::to_string(r.h)+">\"";
}
inline bool device(const char*path){struct stat st{};return stat(path,&st)==0&&S_ISCHR(st.st_mode);}
struct State {bool preview=false,previewExited=false,capturing=false,captureDone=false,captureOk=false;std::string path,error;};
class Camera {
 std::shared_ptr<Job>preview,captureJob;std::string finalPath,tempPath,rawPath;bool hadPreview=false;std::string failure;
 static void directory(const std::string&path){if(mkdir(path.c_str(),0700)&&errno!=EEXIST)throw std::runtime_error("Cannot create camera directory");struct stat st{};if(lstat(path.c_str(),&st)||!S_ISDIR(st.st_mode))throw std::runtime_error("Unsafe camera directory");}
 bool stopping(const std::shared_ptr<Job>&j){return j&&!j->done;}
public:
 bool available(){return device("/dev/video29")&&device("/dev/video30");}
 bool start(Rect rect,int rotation){if(!available())throw std::runtime_error("设备未提供相机节点");if(stopping(captureJob))throw std::runtime_error("正在拍照，请稍候");if(stopping(preview))throw std::runtime_error("相机正在关闭，请稍候重试");failure.clear();preview=Job::start(previewCommand(rect,rotation),10*60*1000);hadPreview=true;return true;}
 bool capture(int rotation){filter(rotation);if(!available())throw std::runtime_error("设备未提供相机节点");if(stopping(captureJob))throw std::runtime_error("正在拍照，请稍候");if(preview&&!preview->done)throw std::runtime_error("相机预览尚未释放");
  directory("/userdisk/Pictures");directory("/userdisk/Pictures/LoliFrameLab");directory("/userdisk/loli-frame-lab");directory("/userdisk/loli-frame-lab/camera");
  static std::atomic<unsigned>sequence{0};auto id=std::to_string(getpid())+"_"+std::to_string(milliseconds())+"_"+std::to_string(++sequence);
  finalPath="/userdisk/Pictures/LoliFrameLab/IMG_"+id+".jpg";tempPath="/userdisk/loli-frame-lab/camera/"+id+".jpg";rawPath="/userdisk/loli-frame-lab/camera/"+id+".yuv";failure.clear();
  const auto raw=rawPath,temp=tempPath;
  const std::string command="v4l2-ctl -d /dev/video29 --silent --set-fmt-video=width=1920,height=1080,pixelformat=UYVY --stream-skip=1 --stream-mmap=1 --stream-poll --stream-count=1 --stream-to="+raw+" && ffmpeg -nostdin -v error -threads 1 -filter_threads 1 -y -f rawvideo -video_size 1920x1080 -pixel_format uyvy422 -i "+raw+" -vf "+filter(rotation)+" -frames:v 1 -q:v 2 "+temp;
  captureJob=Job::start(command,20000);return true;
 }
 void stopPreview(){if(preview)preview->cancelled=true;}
 State state(){State s;s.preview=preview&&!preview->done&&!preview->cancelled;s.previewExited=hadPreview&&preview&&preview->done&&!preview->cancelled;s.capturing=captureJob&&!captureJob->done;
  if(captureJob&&captureJob->done){s.captureDone=true;
   if(!tempPath.empty()){
    struct stat st{};bool ok=!captureJob->cancelled&&captureJob->code==0&&lstat(tempPath.c_str(),&st)==0&&S_ISREG(st.st_mode)&&st.st_size>0&&st.st_size<=16*1024*1024;
    if(ok){int fd=open(tempPath.c_str(),O_RDONLY|O_CLOEXEC|O_NOFOLLOW);if(fd>=0){ok=fsync(fd)==0;close(fd);}else ok=false;}
    if(ok)ok=rename(tempPath.c_str(),finalPath.c_str())==0;
    unlink(tempPath.c_str());unlink(rawPath.c_str());tempPath.clear();rawPath.clear();if(!ok){finalPath.clear();failure=captureJob->cancelled?"拍照已取消":"拍照失败，请检查相机、空间或解码工具";}
   }
   s.captureOk=!finalPath.empty();s.path=finalPath;
  }s.error=failure;return s;
 }
 void release(){if(preview)preview->cancelled=true;if(captureJob)captureJob->cancelled=true;hadPreview=false;
  // The waiter retains job ownership. Clean incomplete private files afterwards.
  auto job=captureJob;auto raw=rawPath,temp=tempPath;rawPath.clear();tempPath.clear();finalPath.clear();failure.clear();
  if(job&&!raw.empty())std::thread([job,raw,temp]{while(!job->done)std::this_thread::sleep_for(std::chrono::milliseconds(20));unlink(raw.c_str());unlink(temp.c_str());}).detach();
 }
 ~Camera(){release();}
};
}

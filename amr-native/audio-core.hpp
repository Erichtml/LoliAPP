#pragma once
#include <atomic>
#include <chrono>
#include <cmath>
#include <cctype>
#include <condition_variable>
#include <cstdint>
#include <cstdio>
#include <deque>
#include <dlfcn.h>
#include <mutex>
#include <stdexcept>
#include <string>
#include <thread>
#include <utility>
namespace lflaudio {
// Public GStreamer 1.x ABI; all pipeline operations stay on one owned worker.
struct Error {unsigned domain;int code;char* message;};
struct MiniObject {uintptr_t type;int refcount,lockstate;unsigned flags;void*copy;void*dispose;void*free;unsigned priv_uint;void*priv_pointer;};
struct Message {MiniObject mini;unsigned type;};
static_assert(sizeof(void*)!=8||sizeof(MiniObject)==64,"GStreamer miniobject ABI");
struct Gst {
 void *lib=nullptr,*obj=nullptr,*glib=nullptr;bool loaded=false;
 void (*init)(int*,char***)=nullptr;void*(*make)(const char*,const char*)=nullptr;
 void*(*refSink)(void*)=nullptr;void(*set)(void*,const char*,...)=nullptr;void(*unref)(void*)=nullptr;int(*state)(void*,int)=nullptr;
 void*(*bus)(void*)=nullptr;Message*(*pop)(void*,uint64_t,unsigned)=nullptr;void(*msgUnref)(void*)=nullptr;
 int(*position)(void*,int,int64_t*)=nullptr;int(*duration)(void*,int,int64_t*)=nullptr;
 int(*seek)(void*,double,int,int,int,int64_t,int,int64_t)=nullptr;
 void(*parseError)(void*,Error**,char**)=nullptr;void(*freeError)(Error*)=nullptr;void(*freeMem)(void*)=nullptr;
 int(*getState)(void*,int*,int*,uint64_t)=nullptr;
 Gst(){lib=dlopen("libgstreamer-1.0.so.0",RTLD_NOW|RTLD_LOCAL);obj=dlopen("libgobject-2.0.so.0",RTLD_NOW|RTLD_LOCAL);glib=dlopen("libglib-2.0.so.0",RTLD_NOW|RTLD_LOCAL);if(!lib||!obj||!glib)return;
 #define LFL_GST(member,name,handle) member=reinterpret_cast<decltype(member)>(dlsym(handle,name));if(!member)return
 LFL_GST(refSink,"gst_object_ref_sink",lib);LFL_GST(init,"gst_init",lib);LFL_GST(make,"gst_element_factory_make",lib);LFL_GST(set,"g_object_set",obj);LFL_GST(unref,"gst_object_unref",lib);LFL_GST(state,"gst_element_set_state",lib);LFL_GST(bus,"gst_element_get_bus",lib);LFL_GST(pop,"gst_bus_timed_pop_filtered",lib);LFL_GST(msgUnref,"gst_mini_object_unref",lib);LFL_GST(position,"gst_element_query_position",lib);LFL_GST(duration,"gst_element_query_duration",lib);LFL_GST(seek,"gst_element_seek",lib);LFL_GST(parseError,"gst_message_parse_error",lib);LFL_GST(freeError,"g_error_free",glib);LFL_GST(freeMem,"g_free",glib);LFL_GST(getState,"gst_element_get_state",lib);
 #undef LFL_GST
 init(nullptr,nullptr);loaded=true;}
};
inline bool validPath(const std::string&s){if(s.empty()||s.size()>8192||s.find_first_of("\r\n")!=std::string::npos||s.find('\0')!=std::string::npos)return false;return s.rfind("https://",0)==0||s.rfind("http://",0)==0||s.rfind("/userdisk/",0)==0;}
inline std::string uri(const std::string&s){if(s[0]!='/')return s;const char*hex="0123456789ABCDEF";std::string out="file://";for(unsigned char c:s){if((c>='a'&&c<='z')||(c>='A'&&c<='Z')||(c>='0'&&c<='9')||c=='/'||c=='-'||c=='_'||c=='.'||c=='~')out+=char(c);else{out+='%';out+=hex[c>>4];out+=hex[c&15];}}return out;}
struct State {uint64_t id=0;bool playing=false,paused=false,loading=false;int64_t position=0,duration=0;double volume=1,speed=1;std::string reason,error,device="default";};
class Audio {
 struct Command {std::string op,path;double value=0;uint64_t id=0;};
 std::mutex mutex;std::condition_variable wake;std::deque<Command>queue;State snapshot;std::thread worker;bool dead=false;uint64_t sequence=0;
 void publish(const State&s){std::lock_guard<std::mutex>lock(mutex);if(s.id==snapshot.id)snapshot=s;}
 static std::string output(){std::string out="default";FILE*f=popen("timeout 1 bluealsa-aplay -L 2>/dev/null","r");if(!f)return out;char b[1024];while(fgets(b,sizeof(b),f)){std::string s=b;auto start=s.find("DEV=");if(start==std::string::npos||s.find("PROFILE=a2dp")==std::string::npos)continue;auto mac=s.substr(start+4,17);bool valid=mac.size()==17;for(size_t i=0;i<mac.size();i++)if(i%3==2?mac[i]!=':':!std::isxdigit(static_cast<unsigned char>(mac[i])))valid=false;if(valid)out="bluealsa:DEV="+mac+",PROFILE=a2dp";}pclose(f);return out;}
 void run(){Gst gst;void*pipe=nullptr,*bus=nullptr;State s;std::string path;int64_t pendingSeek=-1;auto started=std::chrono::steady_clock::now(),checked=started;
  auto cleanup=[&]{if(pipe){gst.state(pipe,1);gst.unref(pipe);pipe=nullptr;}if(bus){gst.unref(bus);bus=nullptr;}};
  auto fail=[&](const std::string&error){cleanup();s.playing=false;s.paused=false;s.loading=false;s.reason="error";s.error=error;};
  auto start=[&]{cleanup();if(!gst.loaded){fail("系统缺少 GStreamer 音频组件");return;}pipe=gst.make("playbin",nullptr);auto sink=gst.make("alsasink",nullptr),video=gst.make("fakesink",nullptr);if(pipe)gst.refSink(pipe);if(!pipe||!sink||!video){if(sink)gst.unref(sink);if(video)gst.unref(video);fail("系统缺少 playbin/ALSA 解码组件");return;}gst.refSink(sink);gst.refSink(video);gst.set(sink,"device",s.device.c_str(),nullptr);gst.set(pipe,"uri",uri(path).c_str(),"audio-sink",sink,"video-sink",video,"volume",s.volume,nullptr);gst.unref(sink);gst.unref(video);bus=gst.bus(pipe);if(gst.state(pipe,s.paused?3:4)==0){fail("音频启动失败");return;}s.loading=true;s.playing=false;s.reason.clear();s.error.clear();started=std::chrono::steady_clock::now();};
  for(;;){Command c;bool has=false;{std::unique_lock<std::mutex>lock(mutex);if(!pipe&&queue.empty())wake.wait(lock,[&]{return dead||!queue.empty();});else wake.wait_for(lock,std::chrono::milliseconds(80),[&]{return dead||!queue.empty();});if(dead)break;if(!queue.empty()){c=queue.front();queue.pop_front();has=true;}}
   if(has){if(c.op=="play-stop"){cleanup();s=State{};s.id=c.id;s.reason="stopped";path.clear();}
    else if(c.op=="play"){s=State{};s.id=c.id;s.volume=c.value;s.device=output();path=c.path;pendingSeek=-1;start();checked=std::chrono::steady_clock::now();}
    else if(c.id==s.id){if(c.op=="stop"){cleanup();s.playing=s.paused=s.loading=false;s.reason="stopped";path.clear();}
     else if(c.op=="pause"){if(pipe)gst.state(pipe,3);s.paused=true;s.playing=false;}
     else if(c.op=="resume"){if(!path.empty()){s.paused=false;if(!pipe){pendingSeek=s.position;start();}else if(gst.state(pipe,4)==0)fail("音频恢复失败");}}
     else if(c.op=="volume"){s.volume=c.value;if(pipe)gst.set(pipe,"volume",s.volume,nullptr);}
     else if(c.op=="seek"||c.op=="speed"){if(c.op=="speed")s.speed=c.value;pendingSeek=c.op=="seek"?static_cast<int64_t>(c.value):s.position;}
    }
   }
   if(pipe){for(int i=0;i<8;i++){auto msg=gst.pop(bus,0,3);if(!msg)break;const auto type=msg->type;std::string error;if(type==2){Error*e=nullptr;char*debug=nullptr;gst.parseError(msg,&e,&debug);error=e&&e->message?e->message:"音频解码失败";if(e)gst.freeError(e);if(debug)gst.freeMem(debug);}gst.msgUnref(msg);if(type==2){fail(error);break;}if(type==1){cleanup();s.playing=s.paused=s.loading=false;s.reason="eos";break;}}
    if(pipe){int current=0,pending=0;gst.getState(pipe,&current,&pending,0);s.playing=current==4&&!s.paused;s.loading=!s.paused&&current!=4;
     int64_t pos=0,duration=0;if(gst.position(pipe,3,&pos))s.position=pos/1000000;if(gst.duration(pipe,3,&duration))s.duration=duration/1000000;
     if(pendingSeek>=0&&(current==3||current==4)){{if(!gst.seek(pipe,s.speed,3,3,1,pendingSeek*1000000,0,-1))s.error="当前音频不支持定位或倍速";}pendingSeek=-1;}
     const auto now=std::chrono::steady_clock::now();if(s.loading&&now-started>std::chrono::seconds(35))fail("音频加载超时");
     if(pipe&&now-checked>std::chrono::seconds(3)){checked=now;const auto next=output();if(next!=s.device){pendingSeek=s.position;const bool disconnected=s.device!="default"&&next=="default";s.device=next;if(disconnected){cleanup();s.paused=true;s.playing=s.loading=false;s.reason="bt_drop";}else start();}}
    }
   }publish(s);
  }cleanup();
 }
public:
 Audio():worker([this]{run();}){}
 uint64_t play(const std::string&path){if(!validPath(path))throw std::runtime_error("音频路径无效");std::lock_guard<std::mutex>lock(mutex);if(dead)throw std::runtime_error("音频服务已关闭");const auto id=++sequence;queue.clear();snapshot=State{};snapshot.id=id;snapshot.loading=true;queue.push_back({"play",path,1,id});wake.notify_one();return id;}
 bool command(const std::string&op,double value=0){if(op!="stop"&&op!="pause"&&op!="resume"&&op!="volume"&&op!="speed"&&op!="seek")throw std::runtime_error("无效的音频命令");if(!std::isfinite(value)||(op=="volume"&&(value<0||value>2))||(op=="speed"&&(value<.5||value>2))||(op=="seek"&&(value<0||value>86400000)))throw std::runtime_error("音频参数无效");std::lock_guard<std::mutex>lock(mutex);if(dead)return false;if(op!="stop"&&queue.size()>=64)throw std::runtime_error("音频操作过于频繁");if(op=="stop"){queue.clear();snapshot.id=++sequence;snapshot.playing=snapshot.paused=snapshot.loading=false;snapshot.reason="stopped";queue.push_back({"play-stop","",0,snapshot.id});}else queue.push_back({op,"",value,snapshot.id});wake.notify_one();return true;}
 State state(){std::lock_guard<std::mutex>lock(mutex);return snapshot;}
 ~Audio(){{std::lock_guard<std::mutex>lock(mutex);dead=true;wake.notify_one();}if(worker.joinable())worker.join();}
};
}

#include "../amr-native/audio-core.hpp"
#include <cassert>
#include <iostream>
int main(){using namespace lflaudio;assert(validPath("/userdisk/a'b.mp3"));assert(!validPath("/etc/passwd"));assert(uri("/userdisk/中 a.mp3").find("%20")!=std::string::npos);Gst g;if(g.loaded){auto parse=reinterpret_cast<void*(*)(const char*,Error**)>(dlsym(g.lib,"gst_parse_launch"));if(parse){Error*e=nullptr;auto p=parse("fakesrc num-buffers=1 ! fakesink",&e);if(p){auto b=g.bus(p);g.state(p,4);auto m=g.pop(b,3000000000ULL,3);assert(m);assert(m->type==1);g.msgUnref(m);g.state(p,1);g.unref(b);g.unref(p);}if(e)g.freeError(e);}}
 {Audio a;auto id=a.play("/userdisk/does-not-exist-test.wav");assert(id>0);bool failed=false;for(int i=0;i<80;i++){auto s=a.state();if(s.reason=="error"){failed=true;assert(!s.error.empty());break;}std::this_thread::sleep_for(std::chrono::milliseconds(50));}assert(failed);a.command("stop");assert(a.state().reason=="stopped");bool rejected=false;try{a.command("speed",0);}catch(...){rejected=true;}assert(rejected);}
 std::cout<<"PASS native audio EOS ABI, real unavailable-file/backend error, stop, URI encoding and validation\n";}

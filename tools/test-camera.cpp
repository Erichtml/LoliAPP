#include "../amr-native/camera-core.hpp"
#include <cassert>
#include <iostream>
static void wait(const std::shared_ptr<lflcamera::Job>& job){auto deadline=lflcamera::milliseconds()+4000;while(!job->done&&lflcamera::milliseconds()<deadline)std::this_thread::sleep_for(std::chrono::milliseconds(10));assert(job->done);}
int main(){using namespace lflcamera;auto ok=Job::start("exit 0",1000);wait(ok);assert(ok->code==0);auto bad=Job::start("exit 7",1000);wait(bad);assert(bad->code==7);auto timeout=Job::start("sleep 30",100);wait(timeout);assert(timeout->code!=0);auto cancel=Job::start("trap '' TERM; sleep 30",10000);cancel->cancelled=true;wait(cancel);assert(cancel->code!=0);assert(previewCommand({0,0,280,936},270).find("90l")!=std::string::npos);bool rejected=false;try{previewCommand({2147483647,0,2147483647,10},0);}catch(...){rejected=true;}assert(rejected);Camera c;c.release();c.release();std::cout<<"PASS camera jobs exit, timeout, cancellation and viewport bounds\n";}

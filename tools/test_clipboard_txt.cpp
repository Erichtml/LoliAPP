#include <sys/stat.h>
#include <unistd.h>
#include <cerrno>
static bool failDirectorySync=false;
static int checkedFsync(int fd) { struct stat st; if(failDirectorySync && ::fstat(fd,&st)==0 && S_ISDIR(st.st_mode)) {errno=EIO;return -1;}return ::fsync(fd); }
#define fsync checkedFsync
#include "../jsapi/src/Datas/SharedClipboardFile.h"
#undef fsync
#include <cassert>
#include <sys/wait.h>
#include <chrono>
#include <fstream>
#include <iostream>
int main(int argc,char** argv) {
 assert(argc==2);std::string pattern=std::string(argv[1])+"/clipboard-native-XXXXXX";std::vector<char> temporary(pattern.begin(),pattern.end());temporary.push_back('\0');char* tmp=temporary.data();assert(::mkdtemp(tmp));const std::string dir=std::string(tmp)+"/",path=dir+"tools_clipboard_history.txt";
 const std::string original="[\"中文\\n多行\"]";
 {std::ofstream f(dir+"tools_clipboard_history.db");f<<original;}
 {SharedClipboardFile file(dir);std::string value;assert(!file.read(value));assert(file.readLegacy(value) && value==original);file.backupLegacy(value);file.backupLegacy(value);file.write(value);}
 {SharedClipboardFile file(dir);std::string value;assert(file.read(value) && value==original);
  bool rejected=false;try{file.write(std::string(1024*1024+1,'x'));}catch(...){rejected=true;}assert(rejected && file.read(value) && value==original);
  rejected=false;auto start=std::chrono::steady_clock::now();try{SharedClipboardFile second(dir);}catch(const std::exception& e){rejected=std::string(e.what())=="CLIPBOARD_BUSY";}assert(rejected && std::chrono::steady_clock::now()-start<std::chrono::seconds(1));
  failDirectorySync=true;rejected=false;try{file.write("0");}catch(const std::exception& e){rejected=std::string(e.what())=="CLIPBOARD_COMMITTED_DURABILITY_UNKNOWN";}failDirectorySync=false;assert(rejected && file.read(value) && value=="0");
 }
 for(int w=0;w<4;++w){pid_t pid=::fork();assert(pid>=0);if(!pid){for(int n=0;n<50;++n){bool done=false;for(int attempt=0;attempt<10000 && !done;++attempt){try{SharedClipboardFile file(dir);std::string value;assert(file.read(value));file.write(std::to_string(std::stoi(value)+1));done=true;}catch(const std::exception& e){assert(std::string(e.what())=="CLIPBOARD_BUSY");::usleep(1000);}}assert(done);}::_exit(0);}}
 for(int w=0;w<4;++w){int status;assert(::wait(&status)>0 && WIFEXITED(status) && WEXITSTATUS(status)==0);}
 {SharedClipboardFile file(dir);std::string value;assert(file.read(value) && value=="200");}
 assert(::unlink(path.c_str())==0);assert(::symlink((dir+"tools_clipboard_history.db").c_str(),path.c_str())==0);
 {SharedClipboardFile file(dir);std::string value;bool rejected=false;try{file.read(value);}catch(...){rejected=true;}assert(rejected);}
 // Delete only files created under our mkdtemp directory.
 for(const char* name:{"tools_clipboard_history.txt","tools_clipboard_history.db","tools_clipboard_history.db.backup",".calculator-clipboard.lock"})assert(::unlink((dir+name).c_str())==0);
 assert(::rmdir(tmp)==0);std::cout<<"PASS: TXT, legacy backup, atomic writes, busy lock, directory fsync failure, 200 increments, symlink and limits\n";
}

#pragma once
#include <atomic>
#include <chrono>
#include <condition_variable>
#include <dirent.h>
#include <fcntl.h>
#include <fstream>
#include <map>
#include <mutex>
#include <set>
#include <stdexcept>
#include <string>
#include <sys/stat.h>
#include <thread>
#include <unistd.h>
#include <vector>
#include <cerrno>

// One private directory, bounded RAM cache and a single coalescing disk worker.
// No original-app paths, shell calls or JS callbacks on the worker thread.
class PrivateStore {
 struct Entry {std::string value;bool exists=false,dirty=false;unsigned long version=0;};
 std::string root;std::map<std::string,Entry> cache;std::mutex mutex,io;std::condition_variable cv;bool stopping=false;std::thread worker;size_t bytes=0;std::string error;
 static void keyCheck(const std::string&key){if(key.empty()||key.size()>180||key=="."||key=="..")throw std::runtime_error("Invalid storage key");for(unsigned char c:key)if(!(c>='a'&&c<='z')&&!(c>='A'&&c<='Z')&&!(c>='0'&&c<='9')&&c!='_'&&c!='-'&&c!='.')throw std::runtime_error("Invalid storage key");}
 static void directories(const std::string&path){for(size_t i=1;i<=path.size();i++)if(i==path.size()||path[i]=='/'){auto part=path.substr(0,i);if(part.empty())continue;if(mkdir(part.c_str(),0700)&&errno!=EEXIST)throw std::runtime_error("Cannot create private storage");struct stat st{};if(lstat(part.c_str(),&st)||!S_ISDIR(st.st_mode))throw std::runtime_error("Unsafe storage directory");}}
 bool dirty(){for(auto&item:cache)if(item.second.dirty)return true;return false;}
 void persist(const std::string&key,const Entry&e){
  auto path=root+"/"+key+".db";if(!e.exists){if(unlink(path.c_str())&&errno!=ENOENT)throw std::runtime_error("Cannot delete stored data");return;}
  std::string temp=path+".tmp-XXXXXX";std::vector<char>name(temp.begin(),temp.end());name.push_back(0);int fd=mkstemp(name.data());if(fd<0)throw std::runtime_error("Cannot write private storage");
  bool ok=fchmod(fd,0600)==0;size_t offset=0;while(ok&&offset<e.value.size()){auto n=::write(fd,e.value.data()+offset,e.value.size()-offset);if(n<0&&errno==EINTR)continue;if(n<=0){ok=false;break;}offset+=size_t(n);}if(ok)ok=fsync(fd)==0;if(close(fd))ok=false;
  if(ok)ok=rename(name.data(),path.c_str())==0;
  if(!ok){unlink(name.data());throw std::runtime_error("Private storage commit failed");}
 }
 void loop(){std::unique_lock<std::mutex>lock(mutex);for(;;){cv.wait(lock,[&]{return stopping||dirty();});if(stopping)break;cv.wait_for(lock,std::chrono::milliseconds(250),[&]{return stopping;});if(stopping)break;lock.unlock();try{flush();}catch(const std::exception&e){std::unique_lock<std::mutex>retry(mutex);error=e.what();cv.wait_for(retry,std::chrono::seconds(2),[&]{return stopping;});}lock.lock();}}
public:
 explicit PrivateStore(std::string directory):root(std::move(directory)){directories(root);worker=std::thread([this]{loop();});}
 ~PrivateStore(){{std::lock_guard<std::mutex>lock(mutex);stopping=true;}cv.notify_all();if(worker.joinable())worker.join();try{flush();}catch(...) {}}
 bool read(const std::string&key,std::string&out){keyCheck(key);std::lock_guard<std::mutex>lock(mutex);auto found=cache.find(key);if(found!=cache.end()){out=found->second.value;return found->second.exists;}
  auto path=root+"/"+key+".db";int fd=open(path.c_str(),O_RDONLY|O_NOFOLLOW|O_CLOEXEC);if(fd<0){if(errno==ENOENT)return false;throw std::runtime_error("Cannot read private storage");}
  struct stat st{};if(fstat(fd,&st)||!S_ISREG(st.st_mode)||st.st_size<0||st.st_size>8*1024*1024){close(fd);throw std::runtime_error("Invalid stored data size");}
  std::string value(size_t(st.st_size),'\0');size_t offset=0;while(offset<value.size()){auto n=::read(fd,&value[offset],value.size()-offset);if(n<0&&errno==EINTR)continue;if(n<=0){close(fd);throw std::runtime_error("Stored data read failed");}offset+=size_t(n);}close(fd);out=value;
  if(cache.size()<4096&&bytes+value.size()<=32*1024*1024){bytes+=value.size();cache.emplace(key,Entry{value,true,false,0});}return true;
 }
 void write(const std::string&key,const std::string&value,bool exists=true){keyCheck(key);if(value.size()>8*1024*1024)throw std::runtime_error("Stored value too large");std::lock_guard<std::mutex>lock(mutex);auto found=cache.find(key);size_t old=found==cache.end()?0:found->second.value.size();if((found==cache.end()&&cache.size()>=4096)||bytes-old+value.size()>32*1024*1024)throw std::runtime_error("Storage cache limit reached");auto&e=cache[key];bytes=bytes-old+value.size();e.value=value;e.exists=exists;e.dirty=true;e.version++;cv.notify_one();}
 void flush(){std::lock_guard<std::mutex>serial(io);std::map<std::string,Entry>pending;{std::lock_guard<std::mutex>lock(mutex);for(auto&item:cache)if(item.second.dirty)pending.insert(item);}
  for(auto&item:pending)persist(item.first,item.second);
  if(!pending.empty()){int fd=open(root.c_str(),O_RDONLY|O_DIRECTORY|O_CLOEXEC);if(fd<0)throw std::runtime_error("Cannot sync storage directory");bool ok=fsync(fd)==0;close(fd);if(!ok)throw std::runtime_error("Cannot sync storage directory");}
  std::lock_guard<std::mutex>lock(mutex);for(auto&item:pending){auto&e=cache[item.first];if(e.version==item.second.version)e.dirty=false;}error.clear();
 }
 std::vector<std::string>keys(){std::set<std::string>result;{std::lock_guard<std::mutex>serial(io);DIR*dir=opendir(root.c_str());if(!dir)throw std::runtime_error("Cannot list private storage");while(auto*entry=readdir(dir)){std::string name=entry->d_name;if(name.size()>3&&name.substr(name.size()-3)==".db")result.insert(name.substr(0,name.size()-3));}closedir(dir);}
  std::lock_guard<std::mutex>lock(mutex);for(auto&item:cache)if(item.second.exists)result.insert(item.first);else result.erase(item.first);return {result.begin(),result.end()};
 }
 std::string lastError(){std::lock_guard<std::mutex>lock(mutex);return error;}
};

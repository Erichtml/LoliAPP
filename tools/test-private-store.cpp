#include "../amr-native/private-store.hpp"
#include <cassert>
#include <iostream>
#include <cstdlib>
int main(){char path[]="/tmp/lfl-private-store-XXXXXX";assert(mkdtemp(path));std::string root(path),out;
 {PrivateStore store(root);assert(!store.read("missing",out));store.write("unicode","\"中文\"");assert(store.read("unicode",out)&&out=="\"中文\"");store.flush();struct stat st{};assert(!stat((root+"/unicode.db").c_str(),&st));assert((st.st_mode&0777)==0600);
  bool rejected=false;try{store.write("../escape","1");}catch(...){rejected=true;}assert(rejected);
  std::thread a([&]{for(int i=0;i<100;i++)store.write("counter",std::to_string(i));});std::thread b([&]{for(int i=0;i<20;i++)store.flush();});a.join();b.join();store.flush();assert(store.read("counter",out)&&out=="99");
  store.write("gone","1");store.write("gone","",false);store.flush();assert(!store.read("gone",out));assert(access((root+"/gone.db").c_str(),F_OK));
 }
 {PrivateStore store(root);assert(store.read("counter",out)&&out=="99");auto keys=store.keys();assert(keys.size()==2);store.write("counter","",false);store.write("unicode","",false);store.flush();assert(store.keys().empty());}
 assert(!rmdir(root.c_str()));std::cout<<"PASS private native persistence, atomic commits, permissions, concurrent flush/write, traversal rejection and restart recovery\n";
}

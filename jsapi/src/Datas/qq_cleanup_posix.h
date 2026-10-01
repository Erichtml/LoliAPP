#ifndef QQ_CLEANUP_POSIX_H
#define QQ_CLEANUP_POSIX_H
#include <cerrno>
#include <fcntl.h>
#include <sys/stat.h>
#include <unistd.h>
#include <dirent.h>
#include <string>
#include <vector>
#include <algorithm>
namespace qq_cleanup {
enum class ReadStatus { Found, Missing, Error };
enum class RootStatus { Open, Missing, Error };
struct Fd { int value; explicit Fd(int v):value(v){} ~Fd(){if(value>=0)close(value);} Fd(const Fd&)=delete; Fd& operator=(const Fd&)=delete; };
struct MediaEntry { std::string path; long long size=0,nlink=0; bool isFile=false,isSymbolicLink=false,exists=false; };
inline std::string sanitizeKey(const std::string& in){std::string out;for(unsigned char c:in)if((c>='a'&&c<='z')||(c>='A'&&c<='Z')||(c>='0'&&c<='9')||c=='_'||c=='-')out.push_back((char)c);return out;}
// Every component is opened relative to an already-open directory; no parent symlink traversal.
// QQ_NATIVE_CLEANUP_V2
inline RootStatus openRootChecked(const std::string& root,int& result){
 result=-1; if(root.empty()||root[0]!='/'||root.find('\0')!=std::string::npos)return RootStatus::Error;
 int fd=open("/",O_RDONLY|O_DIRECTORY|O_CLOEXEC);if(fd<0)return RootStatus::Error;
 bool missing=false;size_t i=1;
 while(i<root.size()){
  size_t j=root.find('/',i);if(j==std::string::npos)j=root.size();std::string n=root.substr(i,j-i);
  if(n.empty()||n=="."||n==".."){close(fd);return RootStatus::Error;}
  if(!missing){int next=openat(fd,n.c_str(),O_RDONLY|O_DIRECTORY|O_NOFOLLOW|O_CLOEXEC);int error=errno;
   if(next<0){if(error==ENOENT)missing=true;else{close(fd);return RootStatus::Error;}}
   else{close(fd);fd=next;}}
  i=j+1;
 }
 if(missing){close(fd);return RootStatus::Missing;}result=fd;return RootStatus::Open;
}
inline int openRoot(const std::string& root){int fd=-1;openRootChecked(root,fd);return fd;}
inline ReadStatus readDurableStatus(const std::string& path,std::string& out){
 out.clear();int raw=open(path.c_str(),O_RDONLY|O_NOFOLLOW|O_CLOEXEC|O_NONBLOCK);
 if(raw<0)return errno==ENOENT?ReadStatus::Missing:ReadStatus::Error;
 Fd fd(raw);struct stat st{};if(fstat(fd.value,&st)!=0||!S_ISREG(st.st_mode))return ReadStatus::Error;
 char b[4096];for(;;){ssize_t n=read(fd.value,b,sizeof b);if(n==0)return ReadStatus::Found;if(n<0){if(errno==EINTR)continue;out.clear();return ReadStatus::Error;}out.append(b,(size_t)n);}
}
inline bool readDurable(const std::string& path,std::string& out){return readDurableStatus(path,out)==ReadStatus::Found;}
inline bool syncParent(const std::string& path){Fd d(openRoot(path.substr(0,path.find_last_of('/'))));return d.value>=0&&fsync(d.value)==0;}
inline bool writeDurable(const std::string& path,const std::string& data){Fd fd(open(path.c_str(),O_WRONLY|O_CREAT|O_TRUNC|O_CLOEXEC|O_NOFOLLOW,0600));if(fd.value<0)return false;struct stat st{};if(fstat(fd.value,&st)!=0||!S_ISREG(st.st_mode)||st.st_nlink!=1)return false;size_t off=0;while(off<data.size()){ssize_t n=write(fd.value,data.data()+off,data.size()-off);if(n<0&&errno==EINTR)continue;if(n<=0)return false;off+=(size_t)n;}if(fsync(fd.value)!=0||!syncParent(path))return false;std::string check;return readDurable(path,check)&&check==data;}
inline bool removeDurableFile(const std::string& path){if(unlink(path.c_str())!=0&&errno!=ENOENT)return false;struct stat st{};if(lstat(path.c_str(),&st)==0||errno!=ENOENT)return false;return syncParent(path);}
inline bool listKeys(const std::string& base,std::vector<std::string>& out){std::string root=base;while(root.size()>1&&root.back()=='/')root.pop_back();Fd fd(openRoot(root));if(fd.value<0)return false;DIR*d=fdopendir(dup(fd.value));if(!d)return false;out.clear();bool ok=true;errno=0;while(dirent*e=readdir(d)){std::string n=e->d_name;if(n.size()<=3||n.substr(n.size()-3)!=".db")continue;struct stat st{};if(fstatat(fd.value,n.c_str(),&st,AT_SYMLINK_NOFOLLOW)!=0||!S_ISREG(st.st_mode)){ok=false;break;}out.push_back(n.substr(0,n.size()-3));errno=0;}if(errno)ok=false;closedir(d);std::sort(out.begin(),out.end());return ok;}
inline bool flatName(const std::string& root,const std::string& path,std::string& name){std::string prefix=root+"/";if(path.compare(0,prefix.size(),prefix)!=0)return false;name=path.substr(prefix.size());return !name.empty()&&name!="."&&name!=".."&&name.find('/')==std::string::npos&&name.find('\0')==std::string::npos;}
inline bool supportedMediaType(mode_t mode){return S_ISREG(mode)||S_ISLNK(mode);}
inline bool inspectAt(int fd,const std::string& name,MediaEntry& out){if(name.empty()||name=="."||name==".."||name.find('/')!=std::string::npos)return false;struct stat st{};out=MediaEntry{};out.path=name;if(fstatat(fd,name.c_str(),&st,AT_SYMLINK_NOFOLLOW)!=0)return errno==ENOENT;out.exists=true;out.size=st.st_size;out.nlink=st.st_nlink;out.isFile=S_ISREG(st.st_mode);out.isSymbolicLink=S_ISLNK(st.st_mode);return supportedMediaType(st.st_mode);}
inline bool removeAt(int fd,const std::string& name){MediaEntry e;if(!inspectAt(fd,name,e)||!e.exists||!e.isFile||e.isSymbolicLink||e.nlink!=1)return false;return unlinkat(fd,name.c_str(),0)==0&&fsync(fd)==0;}
// Independent open-file description: dup() shares directory offsets, even across enumerations.
inline DIR* openEnumeration(int fd){int scan=openat(fd,".",O_RDONLY|O_DIRECTORY|O_NOFOLLOW|O_CLOEXEC);if(scan<0)return nullptr;DIR*d=fdopendir(scan);if(!d){int error=errno;close(scan);errno=error;}return d;}
inline bool listAt(int fd,std::vector<MediaEntry>& out){DIR*d=openEnumeration(fd);if(!d)return false;out.clear();bool ok=true;errno=0;while(dirent*e=readdir(d)){std::string n=e->d_name;if(n=="."||n=="..")continue;MediaEntry m;if(!inspectAt(fd,n,m)||!m.exists){ok=false;break;}out.push_back(m);errno=0;}if(errno)ok=false;closedir(d);return ok;}
}
#endif


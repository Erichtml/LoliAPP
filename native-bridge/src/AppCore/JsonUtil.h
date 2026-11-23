#pragma once
#include "Json.h"
#include <algorithm>
#include <cmath>
#include <cctype>
#include <cstdint>
#include <stdexcept>
#include <unordered_map>
#include <unordered_set>
namespace loliqq_core {
using J = loliqq_core_json::Json;
inline const J& get(const J& j, const char* k) { static const J nil; auto p=j.get(k); return p?*p:nil; }
inline bool truth(const J& j) { return !j.isNull() && (!j.isBool()||j.boolVal) && (!j.isNum()||j.numVal!=0) && (!j.isStr()||!j.strVal.empty()); }
inline std::string str(const J& j) { if(j.isStr())return j.strVal; if(j.isNum()||j.isBool())return j.dump(); return ""; }
inline double num(const J& j) { if(j.isNum())return j.numVal; if(j.isBool())return j.boolVal?1:0; if(j.isStr()){ char* e=nullptr; double n=strtod(j.strVal.c_str(),&e); if(e && !*e && std::isfinite(n))return n; } return 0; }
inline J first(const J& j,std::initializer_list<const char*> keys) { for(auto k:keys){ const J& v=get(j,k); if(!v.isNull() && (!v.isStr()||!v.strVal.empty()))return v; }return J(); }
inline J fallback(const J& a,const J& b){return truth(a)?a:b;}
// ECMAScript whitespace, including Chinese full-width spaces and UTF-8 BOM.
inline size_t spaceAt(const std::string& s,size_t at) {
 if(at>=s.size())return 0;
 unsigned char c=s[at];
 if(c==' '||c=='\t'||c=='\r'||c=='\n'||c=='\v'||c=='\f')return 1;
 if(c==0xc2&&at+1<s.size()&&(unsigned char)s[at+1]==0xa0)return 2;
 if(at+2>=s.size())return 0;
 unsigned char b=s[at+1],d=s[at+2];
 if((c==0xe1&&b==0x9a&&d==0x80)||(c==0xe2&&b==0x80&&((d>=0x80&&d<=0x8a)||d==0xa8||d==0xa9||d==0xaf))||(c==0xe2&&b==0x81&&d==0x9f)||(c==0xe3&&b==0x80&&d==0x80)||(c==0xef&&b==0xbb&&d==0xbf))return 3;
 return 0;
}
inline std::string trim(const std::string& s) {
 size_t start=0,step=0;
 while((step=spaceAt(s,start)))start+=step;
 size_t end=start;
 for(size_t i=start;i<s.size();) { step=spaceAt(s,i);if(step)i+=step;else {++i;end=i;} }
 return s.substr(start,end-start);
}
inline void replaceAll(std::string& s,const std::string& from,const std::string& to){size_t p=0;while((p=s.find(from,p))!=std::string::npos){s.replace(p,from.size(),to);p+=to.size();}}
inline J obj(std::initializer_list<std::pair<std::string,J>> fields){J o=J::ofObj();for(auto& f:fields)o.set(f.first,f.second);return o;}
inline J S(const std::string& s){return J::ofStr(s);} inline J N(double n){return J::ofNum(n);} inline J B(bool b){return J::ofBool(b);}
inline void erase(J& j,const std::string& k){j.obj.erase(std::remove_if(j.obj.begin(),j.obj.end(),[&](const std::pair<std::string,J>&p){return p.first==k;}),j.obj.end());}
inline bool parse(const std::string&s,J&j){
 if(s.size()>16*1024*1024)return false;
 int depth=0;bool quoted=false,escape=false;
 for(char c:s){if(quoted){if(escape)escape=false;else if(c=='\\')escape=true;else if(c=='"')quoted=false;}else if(c=='"')quoted=true;else if(c=='{'||c=='['){if(++depth>96)return false;}else if(c=='}'||c==']'){if(--depth<0)return false;}}
 return !quoted && depth==0 && J::parse(s,j);
}
inline size_t utf16Length(const std::string&s){size_t count=0;for(size_t i=0;i<s.size();){unsigned char c=s[i];size_t n=c<128?1:(c<224?2:(c<240?3:4));count+=n==4?2:1;i+=std::min(n,s.size()-i);}return count;}
inline std::string hash16(const std::string&s){uint32_t h=2166136261u;for(size_t i=0;i<s.size();){uint32_t c=(unsigned char)s[i++];if(c>=192){int n=c<224?1:(c<240?2:3);c&=n==1?31:(n==2?15:7);while(n--&&i<s.size())c=(c<<6)|((unsigned char)s[i++]&63);}if(c>0xffff){c-=0x10000;h=(h^(0xd800+(c>>10)))*16777619u;c=0xdc00+(c&1023);}h=(h^c)*16777619u;}if(!h)return "0";std::string out;while(h){unsigned n=h%36;out.push_back(n<10?'0'+n:'a'+n-10);h/=36;}std::reverse(out.begin(),out.end());return out;}
}

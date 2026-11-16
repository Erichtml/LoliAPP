#pragma once
#include "JsonUtil.h"
namespace lolicc_core {
class CoreLogic {
 std::unordered_map<std::string,std::unordered_set<std::string>> seen;
 static std::string role(const J&m){auto r=str(get(m,"role"));return r=="tool"?"tool":r=="user"?"user":"cc";}
 static std::string key(const std::string&r,std::string s){if(r!="tool")return s;auto a=s.find(':');auto b=s.find("：");return trim(s.substr(0,std::min(a,b)));}
public:
 J normalize(const J&m,double now){auto text=str(get(m,"text")),state=str(get(m,"state"));if((state=="thinking"||state=="loading")&&text.empty())return J();
 J o=obj({{"id",fallback(get(m,"id"),S(""))},{"role",fallback(get(m,"role"),S("sys"))},{"text",S(text)},{"state",S(state=="done"||state=="error"?state:"done")},{"meta",fallback(get(m,"meta"),S(""))},{"time",fallback(get(m,"time"),N(now))},{"answered",m.isNull()?J():B(get(m,"answered").isBool()&&get(m,"answered").boolVal)},{"answeredLabel",fallback(get(m,"answeredLabel"),S(""))}});
 for(auto k:{"kind","toolName","inputSummary","askId"})if(truth(get(m,k)))o.set(k,get(m,k));
 if(get(m,"questions").isArr()&&!get(m,"questions").arr.empty())o.set("questions",get(m,"questions"));
 for(auto k:{"imgs","atts"}){const J&a=get(m,k);if(!a.isArr()||a.arr.empty())continue;J out=J::ofArr();for(size_t i=0;i<a.arr.size()&&i<3;i++){const J& v=a.arr[i];if(std::string(k)=="imgs"){if(v.isStr()&&v.strVal.find("file://")==0)out.push(v);}else if(truth(get(v,"name")))out.push(obj({{"name",S(str(get(v,"name")))}}));}o.set(k,out);}
 return o;}
 J merge(const J&in){const J& local=get(in,"local");const J& remote=get(in,"messages");size_t p=0;J out=J::ofArr();double now=num(get(in,"now"));const J&known=get(in,"seen");std::unordered_set<std::string> mids;if(in.has("session"))mids=seen[str(get(in,"session"))];if(known.isObj())for(auto&v:known.obj)if(num(v.second)==1)mids.insert(v.first);
 if(!remote.isArr())return out;
 for(size_t i=0;i<remote.arr.size();i++){auto& item=remote.arr[i];if(str(get(item,"role"))=="sys")continue;auto text=str(get(item,"text"));if(text.empty())continue;auto r=role(item),want=key(r,text);bool found=false;size_t length=local.isArr()?local.arr.size():0;
 for(size_t k=p;k<length&&k<p+200;k++){const J&m=local.arr[k];if(str(get(m,"role"))!=r)continue;auto lt=str(get(m,"text"));if(key(r,lt)==want||(r=="cc"&&utf16Length(want)>=8&&utf16Length(lt)>=8&&(lt.find(want)==0||want.find(lt)==0))){p=k+1;found=true;break;}}
 if(!found&&r=="cc"){std::string acc;int count=0;for(size_t k=p;k<length&&k<p+200&&count<6;k++){auto&m=local.arr[k];if(str(get(m,"role"))!="cc")continue;acc+=str(get(m,"text"));count++;if(acc==text){p=k+1;found=true;break;}if(acc.size()>=text.size())break;}}
 auto mid=str(get(item,"id"));if(found||(!mid.empty()&&mids.count(mid)))continue;
 J m=obj({{"id",S(mid.empty()?"hs"+str(N(now))+"_"+std::to_string(i):mid)},{"role",S(r)},{"text",S(text)},{"time",N(num(get(item,"ts"))?num(get(item,"ts"))*1000:now)}});if(r=="cc"){m.set("state",S("done"));m.set("meta",S(""));}out.push(m);
 }
 return out;}
 J invoke(const std::string&op,const J& in){
 if(op=="parseFrame"){J out;return get(in,"raw").isStr()&&parse(str(get(in,"raw")),out)&&(out.isObj()||out.isArr())?out:J();}
 if(op=="normalize")return normalize(get(in,"message"),num(get(in,"now")));
 if(op=="normalizeBatch"){J out=J::ofArr();for(auto&m:get(in,"messages").arr){auto v=normalize(m,num(get(in,"now")));out.push(v);}return out;}
 if(op=="mergeHistory")return merge(in);
 if(op=="noteMid"){auto& s=seen[str(get(in,"session"))];auto id=str(get(in,"id"));bool fresh=s.insert(id).second;return B(fresh);}
 if(op=="seenMid")return B(seen[str(get(in,"session"))].count(str(get(in,"id")))>0);
 if(op=="reset"){seen.erase(str(get(in,"session")));return B(true);}
 throw std::runtime_error("unknown CC operation");
 }
};
}

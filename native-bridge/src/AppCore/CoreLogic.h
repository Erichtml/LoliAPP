#pragma once
#include "JsonUtil.h"
#include <regex>
namespace loliqq_core {
class CoreLogic {
 std::unordered_map<int,std::string> faces = {
#include "Faces.inc"
 };
 static std::string decode(std::string s){replaceAll(s,"&#44;",",");replaceAll(s,"&#91;","[");replaceAll(s,"&#93;","]");replaceAll(s,"&amp;","&");return s;}
 static std::string safe(J value){if(value.isObj())value=fallback(fallback(fallback(get(value,"url"),get(value,"src")),get(value,"file")),get(value,"path"));auto s=str(value);std::replace(s.begin(),s.end(),'\r',' ');std::replace(s.begin(),s.end(),'\n',' ');s=trim(s);if(s.size()>2097152||(s.size()>8192&&s.find("data:")!=0&&s.find("base64://")!=0))return "";if(s.find("base64://")==0)return "data:image/jpeg;base64,"+s.substr(9);std::string low=s;std::transform(low.begin(),low.end(),low.begin(),[](unsigned char c){return (char)std::tolower(c);});for(auto p:{"http://","https://","file://","data:image/","/userdisk/"})if(low.find(p)==0)return s;return "";}
 static J text(const std::string&s){return obj({{"type",S("text")},{"text",S(s)}});}
 static std::string attr(const std::string&xml,const std::string&key){auto p=xml.find(key+"=\"");if(p==std::string::npos)return "";p+=key.size()+2;auto end=xml.find('"',p);return end==std::string::npos?"":xml.substr(p,end-p);}
 static J forwardMeta(const J&packet){J out=obj({{"title",S("")},{"previewText",S("")},{"sourceName",S("")},{"resId",S("")}});const J&raw=get(packet,"raw").isObj()?get(packet,"raw"):packet;for(auto&item:get(raw,"elements").arr){J f=fallback(fallback(get(item,"multiForwardMsgElement"),get(item,"forwardMsgElement")),get(item,"structLongMsgElement"));if(!truth(f))continue;auto xml=str(get(f,"xmlContent"));auto id=fallback(first(f,{"resId","resid"}),S(attr(xml,"resid")));out.set("resId",id);out.set("sourceName",S(decode(attr(xml,"name"))));static const std::regex titleRe("<title\\b[^>]*>([\\s\\S]*?)</title>");static const std::regex tags("<[^>]+>");std::vector<std::string> titles;for(std::sregex_iterator i(xml.begin(),xml.end(),titleRe),end;i!=end&&titles.size()<4;++i){auto line=decode(trim(std::regex_replace((*i)[1].str(),tags,"")));if(!line.empty())titles.push_back(line);}if(!titles.empty())out.set("title",S(titles[0]));std::string preview;for(size_t i=1;i<titles.size();i++){if(!preview.empty())preview+=' ';preview+=titles[i];}if(preview.empty()){static const std::regex summary("<summary\\b[^>]*>([\\s\\S]*?)</summary>");std::smatch match;if(std::regex_search(xml,match,summary))preview=decode(trim(std::regex_replace(match[1].str(),tags,"")));}out.set("previewText",S(preview));break;}return out;}
 J part(const J&seg,const J&packet){if(!seg.isObj())return J();auto type=str(get(seg,"type"));const J& d=get(seg,"data").isObj()?get(seg,"data"):seg;
 if(type=="text"){auto v=get(d,"text");auto s=str(v.isNull()?get(seg,"text"):v);return s.empty()?J():text(s);}
 if(type=="image"||type=="video"||type=="record"){
  J source=type=="video"?first(d,{"url","file","path","video","src"}):type=="record"?first(d,{"url","file","path","record","src"}):first(d,{"url","file","path","image","src"});auto raw=str(source);std::string container;if(raw.find("/app/")==0){container=raw;raw=str(first(d,{"file","path","video","src"}));}auto src=safe(S(raw));if(src.empty()&&container.empty())return text(type=="video"?"[视频]":type=="record"?"[语音]":"[图片]");J r=obj({{"type",S(type)},{"src",S(src)}});auto file=str(get(d,"file"));if(!file.empty())r.set("file",S(file));if(!container.empty())r.set("containerPath",S(container));
  if(type=="record"){r.set("name",fallback(first(d,{"name","file_name","filename"}),S("语音消息")));double dur=num(first(d,{"duration_ms","durationMs","duration","time"}));if(dur>0&&dur<1000)dur*=1000;r.set("durationMs",N(dur));}
  if(type=="video"){auto thumb=safe(first(d,{"thumbnail","thumb","thumbnailUrl","thumbUrl","cover","coverUrl","pic"}));if(!thumb.empty())r.set("thumb",S(thumb));r.set("durationMs",N(num(first(d,{"duration_ms","durationMs","duration"}))));}return r;
 }
 if(type=="at")return obj({{"type",S(type)},{"qq",S(str(get(d,"qq")))},{"name",S(str(fallback(get(d,"name"),get(d,"text"))))}});
 if(type=="reply")return obj({{"type",S(type)},{"id",S(str(fallback(get(d,"id"),get(d,"message_id"))))},{"text",S(str(get(d,"text")))}});
 if(type=="face"){char*end=nullptr;auto id=str(first(d,{"id","faceId","face_id"}));long n=strtol(id.c_str(),&end,10);auto f=faces.find(n);return text(end!=id.c_str()&&f!=faces.end()?f->second:"[表情]");}
 if(type=="file")return obj({{"type",S(type)},{"name",S(str(fallback(first(d,{"name","file_name","filename"}),S("文件"))))},{"size",N(num(first(d,{"size","file_size","filesize"})))},{"fileId",S(str(first(d,{"file_id","fileId","id"})))},{"src",S(safe(first(d,{"url","download_url","downloadUrl","file_url","fileUrl","file","path"})))},{"busid",S(str(get(d,"busid")))},{"groupId",S(str(fallback(get(packet,"group_id"),fallback(get(d,"groupId"),get(d,"group_id")))))},{"userId",S(str(fallback(get(packet,"user_id"),fallback(get(d,"userId"),get(d,"user_id")))))}});
 if(type=="forward"){auto meta=forwardMeta(packet);auto id=fallback(first(d,{"forwardId","id","message_id","forward_id","resid","res_id","file"}),get(meta,"resId"));if(!truth(id))return text("[转发记录解析失败]");auto alt=first(d,{"altForwardId","alt_forward_id"});if(!truth(alt)&&str(get(meta,"resId"))!=str(id))alt=get(meta,"resId");return obj({{"type",S(type)},{"forwardId",S(str(id))},{"altForwardId",S(str(alt))},{"title",S(str(fallback(first(d,{"title","name","summary"}),fallback(get(meta,"title"),fallback(get(meta,"sourceName"),S("转发聊天记录"))))))},{"previewText",S(str(fallback(first(d,{"content","desc","preview","text"}),get(meta,"previewText"))))}});}
 if(type=="mface"){J source=first(d,{"src","url","image","imageUrl","thumb","thumbUrl","thumbnail","thumbnailUrl","preview","previewUrl","download_url","downloadUrl","path","file","pic"});if(!truth(source))source=fallback(first(get(d,"file_info"),{"url","thumb","preview"}),first(get(d,"img"),{"url","src"}));auto src=safe(source),summary=str(fallback(first(d,{"summary","name","label","title","face_name","faceName","emoji_name","emojiName","brief","text"}),S("表情包")));if(src.empty())return text("["+summary+"]");return obj({{"type",S(type)},{"src",S(src)},{"summary",S(summary)},{"emojiPackageId",S(str(first(d,{"emoji_package_id","emojiPackageId","package_id","packageId","packId","tab_id","tabId"})))},{"emojiId",S(str(first(d,{"emoji_id","emojiId","id","face_id","faceId","emoticon_id","emoticonId"})))},{"key",S(str(first(d,{"key","download_key","file_id","fileId","file_key","fileKey","md5"})))}});}
 return text(type.empty()?"[消息解析失败]":"["+type+"]");
 }
 void plain(J&out,const std::string&value) {
  const std::string s=decode(value);
  static const std::regex img("\\.(png|jpe?g|gif|webp|bmp)(?:[?#].*)?$",std::regex::icase);
  size_t last=0,search=0;
  while(out.arr.size()<200) {
   const size_t pos=std::min(s.find("http://",search),s.find("https://",search));
   if(pos==std::string::npos)break;
   size_t end=pos;while(end<s.size()&&!spaceAt(s,end))++end;
   // The old regex requires at least one character after the scheme.
   const size_t scheme=s.compare(pos,8,"https://")==0?8:7;
   if(end==pos+scheme){search=end;continue;}
   if(pos>last)out.push(text(s.substr(last,pos-last)));
   const std::string url=s.substr(pos,end-pos);
   out.push(std::regex_search(url,img)?obj({{"type",S("image")},{"src",S(url)}}):text(url));
   last=search=end;
  }
  if(last<s.size()&&out.arr.size()<200)out.push(text(s.substr(last)));
 }
 void textParts(J&out,const std::string&s,const J&packet){size_t initial=out.arr.size();static const std::regex cq("\\[CQ:([a-zA-Z0-9_.-]+)(?:,([^\\]]*))?\\]");size_t last=0;for(std::sregex_iterator i(s.begin(),s.end(),cq),e;i!=e&&out.arr.size()<200;++i){size_t pos=(*i).position();if(pos>last)plain(out,s.substr(last,pos-last));J data=J::ofObj();auto params=(*i)[2].str();size_t a=0;while(a<params.size()){auto z=params.find(',',a);auto p=params.substr(a,z==std::string::npos?std::string::npos:z-a);auto eq=p.find('=');if(eq!=std::string::npos&&eq>0)data.set(p.substr(0,eq),S(decode(p.substr(eq+1))));if(z==std::string::npos)break;a=z+1;}auto v=part(obj({{"type",S((*i)[1].str())},{"data",data}}),packet);if(!v.isNull())out.push(v);last=pos+i->length();}if(last<s.size()&&out.arr.size()<200)plain(out,s.substr(last));if(out.arr.size()==initial&&!s.empty())plain(out,s);}
public:
 J parts(const J&message,const J&packet){J out=J::ofArr();if(message.isArr()){for(auto&seg:message.arr){if(out.arr.size()>=200)break;if(str(get(seg,"type"))=="text"){textParts(out,str(get(get(seg,"data"),"text")),packet);if(out.arr.size()>200)out.arr.resize(200);}else{auto v=part(seg,packet);if(!v.isNull())out.push(v);}}}else textParts(out,str(message),packet);return out;}
 std::string preview(const J&p){std::string s;for(auto&v:p.arr){auto t=str(get(v,"type"));if(t=="text")s+=str(get(v,"text"));else if(t=="at")s+="@"+str(fallback(get(v,"name"),get(v,"qq")));else if(t=="reply")s+="[回复]";else if(t=="image")s+="[图片]";else if(t=="mface")s+="[表情包]";else if(t=="record")s+="[语音]";else if(t=="video")s+="[视频]";else if(t=="file")s+="[文件]";else if(t=="forward")s+="[转发聊天记录]";}return s.empty()?"[消息]":s;}
 J message(J raw,const J& context){if(!raw.isObj())raw=J::ofObj();if(str(get(raw,"type"))=="node"&&get(raw,"data").isObj())raw=get(raw,"data");if(get(raw,"node").isObj()){auto node=get(raw,"node");raw=get(node,"data").isObj()?get(node,"data"):node;}const J&sender=get(raw,"sender");J content=first(raw,{"content","message","raw_message","rawMessage","msg"});if(content.isNull())content=S("");if(str(content).empty()&&!content.isArr()&&(get(raw,"data").isArr()||get(raw,"data").isStr()))content=get(raw,"data");auto p=parts(content,raw);auto id=first(raw,{"message_id","messageId","id","msg_id"});auto senderId=fallback(first(raw,{"sender_id","user_id","uin"}),first(sender,{"user_id","uin"}));auto name=fallback(first(raw,{"sender_name","nickname","name"}),fallback(first(sender,{"card","nickname","name"}),senderId));double time=num(first(raw,{"time","message_time","messageTime"}));if(time>9999999999.)time=floor(time/1000);return obj({{"schemaVersion",N(2)},{"msgId",id.isNull()||str(id).empty()?J():S(str(id))},{"senderName",S(str(name))},{"senderId",S(str(senderId))},{"text",S(preview(p))},{"parts",p},{"time",N(time)},{"isSelf",B(context.has("selfId")?str(senderId)==str(get(context,"selfId")):(get(raw,"isSelf").isBool()&&get(raw,"isSelf").boolVal)||(get(raw,"is_self").isBool()&&get(raw,"is_self").boolVal))},{"rawMessage",content},{"rawPacket",raw}});}
 J invoke(const std::string&op,const J&in){
 if(op=="preview")return S(preview(parts(get(in,"message"),get(in,"packet"))));
 if(op=="parts")return parts(get(in,"message"),get(in,"packet"));
 if(op=="message")return message(get(in,"message"),get(in,"context"));
 if(op=="messageBatch"){J out=J::ofArr();for(auto&m:get(in,"messages").arr)out.push(message(m,get(in,"context")));return out;}
 if(op=="fingerprint"){auto p=parts(get(in,"message"),J());std::string all;for(auto&v:p.arr){if(!all.empty())all+='\2';bool first=true;for(auto k:{"type","text","src","forwardId","emojiId","key"}){if(!first)all+='\1';first=false;all+=str(get(v,k));}}return S(hash16(all));}
 if(op=="storeMessages"){J out=J::ofArr();for(auto&m:get(in,"messages").arr){if(!truth(m)){out.push(m);continue;}J v=J::ofObj();for(auto&kv:m.obj)if(kv.first!="rawPacket"&&!kv.first.empty()&&kv.first[0]!='_')v.set(kv.first,kv.second);v.set("seq",N(num(fallback(get(get(m,"rawPacket"),"bixia_instance_seq"),fallback(get(m,"seq"),N(0))))));out.push(v);}return out;}
 if(op=="unread"){const J&a=get(in,"messages");auto cursor=trim(str(get(in,"cursor")));size_t start=0;bool known=false;if(!cursor.empty())for(size_t i=0;i<a.arr.size();i++)if(str(get(a.arr[i],"msgId"))==cursor){start=i+1;known=true;break;}size_t total=0;for(size_t i=start;i<a.arr.size();i++)if(!(get(a.arr[i],"isSelf").isBool()&&get(a.arr[i],"isSelf").boolVal))total++;return obj({{"index",N(start)},{"total",N(total)},{"known",B(known)}});}
 if(op=="latestId"){const J&a=get(in,"messages");for(auto i=a.arr.rbegin();i!=a.arr.rend();++i){auto id=trim(str(get(*i,"msgId")));if(!id.empty())return S(id);}return S("");}
 throw std::runtime_error("unknown QQ operation");
 }
};
}

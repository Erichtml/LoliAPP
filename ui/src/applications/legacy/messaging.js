import {inputBottom,inputField} from '../../components/input-field';
import {setupChatTheme} from '../../components/chat-theme';
import {wideChat} from '../../components/wide-chat';
import {toast as drawToast} from '../../components/feedback';
import {cwsScene} from '../cc/cws-scene';
import {Scene} from '../../components/scene';
import {MessageLayout} from '../qq/message-layout';
import {layoutText,primeTextMetrics,textMetricsRevision} from '../../components/text-layout';
import {themeColor} from '../../components/theme';

const assistantInk = themeColor('#e8e8ef', '#252936');
const assistantHint = themeColor('#92929f', '#5f6573');
const assistantAccent = themeColor('#bfb5df', '#5d4c91');
const assistantBackground = themeColor('#15151a', '#f4f5f8');
const assistantCard = themeColor('#222229', '#ffffff');
const assistantError = themeColor('#e69eaa', '#a03043');

const fg=assistantInk,dim=assistantHint,accent=assistantAccent,bg=assistantBackground,card=assistantCard;
const payload=(method,...args)=>({method,args});
const text=(s,t,x,y,w,h=24,size=14,color=(s.chatTheme?.ink||fg),extra={})=>s.text(String(t==null?'':t),x,y,w,h,size,color,{valign:'center',...extra});
const hit=(s,x,y,w,h,method,...args)=>s.hit(x,y,w,h,'portAction',payload(method,...args));
function icon(s,g,x,y,method,...args){s.icon(g,x+11,y+11,18,s.chatTheme?.ink||fg);hit(s,x,y,40,40,method,...args);}
function pill(s,x,y,w,h,label,fill,color){s.rect(x,y,w,h,fill,h/2);text(s,label,x+4,y,w-8,h,12,color,{align:'center'});}
function button(s,label,x,y,w,method,args=[],on=false){s.rect(x,y,w,40,on?(s.chatTheme?.primary||accent):(s.chatTheme?.card||card),12);text(s,label,x+8,y,w-16,40,14,on?(s.chatTheme?.onPrimary||'#202027'):(s.chatTheme?.ink||fg),{align:'center'});hit(s,x,y,w,40,method,...args);}
function base(v,p){const portrait=v._loli.orientation==='portrait',s=new Scene(portrait?280:936,portrait?936:280);s.portrait=portrait;if(p)setupChatTheme(s);s.rect(0,0,s.w,s.h,s.chatTheme?.bg||bg);return s;}
function avatar(s,v,p,id,name,x,y,size=38,type='private'){
 s.rect(x,y,size,size,s.chatTheme?.avatar||'#36333f',size/2);text(s,Array.from(String(name||'?'))[0],x,y,size,size,16,s.chatTheme?.accent||accent,{align:'center'});
 const url=p.avatarUrl&&p.avatarUrl(id,type),path=url&&v.canvasImage(url);if(path)s.image(path,x,y,size,size,size/2);
}
function clamp(p,total,body){p._labMax=Math.max(0,total-body);p._labOffset=Math.max(0,Math.min(p._labMax,p._labOffset||0));return p._labOffset;}
function panelHeader(s,title){s.rect(0,0,s.w,s.h,s.chatTheme?.bg||bg);s.hit(0,0,s.w,s.h,'noop');icon(s,'chevron',0,4,'panel','');text(s,title,46,6,s.w-100,36,18);}
function toast(s,v){drawToast(s,v._toast);}
export function chatyScene(v,p){
 p._wideChat=false;if(v._loli.orientation!=='portrait'&&!p._labPanel)return wideChat(v,p,false);
 const s=base(v,p),W=s.w,H=inputBottom(v,s,'chaty-message'),chat=!!p._mobileChatOpen&&!!p.currentChat;
 p._labReverse=chat&&!p._labPanel;
 icon(s,'chevron',0,4,chat?'chatBack':'mobileHome');text(s,chat?p.currentChat.name||'聊天':'Chaty',46,5,W-138,28,18);
 text(s,p.wsConnected?'已连接':p.wsStatusMessage||'尚未连接',46,32,W-138,18,11,s.chatTheme.muted);if(s.portrait&&v._appPages?.keyboard?.field==='port-search'){s.rect(12,8,W-62,39,s.chatTheme.input,12);inputField(s,'port-search',p.searchText,'搜索会话',22,8,W-82,39,14,s.chatTheme.ink,s.chatTheme.muted);}else icon(s,'search',W-82,6,'search');icon(s,'more',W-42,6,'chatSettings');
 if(!chat){
  const tab=p.activeTab||'chats',rows=(tab==='groups'?p.filteredGroupList:tab==='contacts'?p.filteredFriendList:p.filteredChatList)||[],top=64,body=H-top-62,step=76,off=clamp(p,rows.length*step,body),first=Math.floor(off/step);
  s.withClip([0,top,W,body],()=>rows.slice(first,first+Math.ceil(body/step)+1).forEach((c,j)=>{const id=c.id||c.group_id||c.user_id,name=c.name||c.nickname||c.remark||id,type=c.type||(tab==='groups'?'group':'private'),y=top+(first+j)*step-off;avatar(s,v,p,id,name,14,y+14,42,type);text(s,name,70,y+8,W-116,28,16);text(s,c.lastMsg||(type==='group'?'群聊':String(id||'')),70,y+37,W-90,24,12,s.chatTheme.muted);if(c.unread>0){s.rect(W-34,y+14,22,18,s.chatTheme.badge,9);text(s,c.unread>99?'99+':c.unread,W-34,y+12,22,22,11,s.chatTheme.ink,{align:'center'});}s.rect(70,y+75,W-84,1,s.chatTheme.line);hit(s,0,y,W,76,'chatSelect',{id,name,type});}));
  if(!rows.length)text(s,p.searchText?'没有匹配结果':p._labError||'连接后同步会话',20,100,W-40,70,15,s.chatTheme.muted,{align:'center',wrap:true});
  s.rect(0,H-60,W,60,s.chatTheme.rail);[['chats','消息','chat'],['groups','群聊','group'],['contacts','联系人','user']].forEach(([key,label,g],i)=>{const x=i*W/3;s.icon(g,x+W/6-10,H-51,20,key===tab?s.chatTheme.accent:s.chatTheme.muted);text(s,label,x,H-28,W/3,22,12,key===tab?s.chatTheme.accent:s.chatTheme.muted,{align:'center'});hit(s,x,H-60,W/3,56,'chatTab',key);});
 }else{
  const rows=p.displayedMessages||p.messages||[],top=60,body=H-top-96;
  if(!p._chatyLayout)p._chatyLayout=new MessageLayout();const layout=p._chatyLayout;layout.update(rows,p._msgRevision||0,W,null,m=>{try{return p.getBodyParts(m);}catch(e){return [{type:'text',text:m.text||''}];}});
  const off=clamp(p,layout.total,body),scroll=Math.max(0,layout.total-body-off);
  s.withClip([0,top,W,body],()=>{for(const row of layout.visible(scroll,body)){const m=row.m,y=top+row.y-scroll,x=m.isSelf?W-row.w-14:50,by=y+row.header;if(m.isTip){text(s,m.text,16,y,W-32,28,12,s.chatTheme.muted,{align:'center'});continue;}
   if(!m.isSelf&&row.showAvatar)avatar(s,v,p,m.senderId,m.senderName,8,y+4,32);
   if(row.showSender)text(s,m.senderName||m.senderId,x,y,row.w,20,12,s.chatTheme.muted);
   s.rect(x,by,row.w,row.bubbleH,m.isSelf?s.chatTheme.self:s.chatTheme.card,12);hit(s,x,by,row.w,row.bubbleH,'chatMessage',m);
   for(const b of row.blocks){const yy=by+9+b.y;if(b.image){const url=b.p.url||b.p.src,path=url&&v.canvasImage(url);if(path)s.image(path,x+12,yy,140,96,8);else text(s,'图片加载中',x+12,yy,row.w-24,96,14,s.chatTheme.muted);hit(s,x+12,yy,Math.min(140,row.w-24),96,'chatImage',{p:b.p,m,pi:b.pi});}else{text(s,b.text,x+12,yy,row.w-24,b.h,16,s.chatTheme.ink,{wrap:true,lineHeight:24,minSize:14});hit(s,x+8,yy,row.w-16,b.h,'chatPart',{p:b.p,m,pi:b.pi});}}
   if(m.sendStatus==='failed'){text(s,'发送失败 · 重试',x+8,y+row.h-24,row.w-16,24,12,assistantError);hit(s,x,y+row.h-24,row.w,24,'retrySendMessage',m);}
  }});
  s.rect(0,H-94,W,94,s.chatTheme.rail);icon(s,'image',4,H-88,'chatGallery');icon(s,'history',48,H-88,'loadMoreMessages');text(s,(p.pendingImages||[]).length?'已选 '+p.pendingImages.length+' 张图片':'',94,H-86,W-110,34,12,s.chatTheme.accent);
  s.rect(12,H-46,W-88,36,s.chatTheme.input,11);inputField(s,'chaty-message',p._labDraft,'发消息…',22,H-46,W-110,36,14,s.chatTheme.ink,s.chatTheme.muted);hit(s,12,H-50,W-88,44,'compose');button(s,'发送',W-68,H-48,60,'send',[],true);
 }
 if(p._labPanel==='settings'){
  panelHeader(s,'Chaty · 账户与连接');text(s,p.selfNick||p.selfId||'尚未连接',18,64,W-36,34,20);text(s,p._labError||p.wsStatusMessage||(p.wsConnected?'已连接':'尚未连接'),18,106,W-36,64,14,s.chatTheme.muted,{wrap:true});
  const columns=s.portrait?1:3,cw=(W-36-(columns-1)*10)/columns;
  [['重新连接','refreshData'],['修改昵称','editNickname'],['添加好友 / 群','chatAdd']].forEach(([label,method],i)=>button(s,label,18+(i%columns)*(cw+10),180+Math.floor(i/columns)*52,cw,method));
 }else if(p._labPanel==='add'){
  panelHeader(s,'添加聊天');button(s,'创建群聊',18,76,W-36,'openCreateGroup');button(s,'加入群聊',18,130,W-36,'openJoinGroup');
 }else if(p._labPanel==='message'){
  s.hit(0,0,W,H,'portAction',payload('panel',''));const x=Math.max(10,W/2-130),y=Math.max(60,H-180);s.glass(x,y,260,58,20,s.chatTheme.island);[['复制','copy'],['回复','replyMessage'],['撤回','recallMessage']].forEach(([label,method],i)=>{text(s,label,x+i*86,y,86,58,14,s.chatTheme.ink,{align:'center'});hit(s,x+i*86,y,86,58,method);});
 }else if(p._labPanel==='image'){panelHeader(s,'图片');const path=p._labImage&&v.canvasImage(p._labImage);if(path)s.image(path,12,62,W-24,H-82);}
 toast(s,v);return s;
}
function messageText(m){const content=m.content;if(typeof content==='string')return content;if(Array.isArray(content))return content.map(c=>c.text||c.type==='image_url'&&'[图片]'||'').join('\n');return String(m.text||m.message||m.inputSummary||m.meta||m.state==='thinking'&&'正在思考…'||'');}
// Layout is cached by message object/content and actual font metric revision.
// Only visible lines become draw commands, including very long streamed replies.
function timeline(p,messages,width,body){
  if(!p._featureLayout)p._featureLayout=new WeakMap();
 const revision=textMetricsRevision(),dataRevision=String(p.aiAssisRev||0)+':'+String(p._featureRevision||0),last=messages[messages.length-1],tail=last?messageText(last):'';
 const old=p._featureIndex;
 const visible=index=>{const off=clamp(p,index.total,body),scroll=Math.max(0,index.total-body-off);let lo=0,hi=index.rows.length;while(lo<hi){const mid=(lo+hi)>>1;if(index.rows[mid].y+index.rows[mid].h<scroll)lo=mid+1;else hi=mid;}const rows=[];for(let i=lo;i<index.rows.length&&index.rows[i].y<scroll+body;i++)rows.push(index.rows[i]);return {rows,total:index.total,scroll};};
 if(old&&old.messages===messages&&old.length===messages.length&&old.width===width&&old.revision===revision&&old.dataRevision===dataRevision&&old.tail===tail)return visible(old);
 p._featureLayoutBuilds=(p._featureLayoutBuilds||0)+1;const rows=[];let total=0;
 for(const m of messages){if(!m||typeof m!=='object')continue;const source=messageText(m),reason=String(m.reasoning||''),key=width+':'+revision;let c=p._featureLayout.get(m);
  if(!c||c.key!==key||c.source!==source||c.reason!==reason){const lines=[];for(let at=0;at<Math.max(1,source.length);at+=4000){const chunk=source.slice(at,at+4000);primeTextMetrics([chunk],15);lines.push(...layoutText(chunk,width-24,{size:15,lineHeight:23,maxLines:1000}).text.split('\n'));}c={key,source,reason,lines,h:30+Math.max(1,lines.length)*23+(reason?30:0)+16};p._featureLayout.set(m,c);}
  const ask=m.role==='ask'&&!m.answered,questions=ask&&m.kind==='question'?m.questions||[]:[];let controls=ask?52:0;
  if(questions.length)controls=questions.reduce((n,q)=>n+38+(q.options||[]).length*44,44);
  rows.push({m,c,y:total,h:c.h+controls,controls});total+=c.h+controls+12;
 }
 const index={messages,length:messages.length,width,revision,dataRevision,tail,rows,total};p._featureIndex=index;return visible(index);
}
export function assistantScene(v,id,p){
 if(id==='rccws')return cwsScene(v,p);
 const s=base(v),W=s.w,H=inputBottom(v,s,'assistant-message'),ai=id==='assis',title=ai?'笔上 AI':'CC 远程',running=ai?p.isLoading:p.turnRunning;
 if(ai){
  const top=52,composerH=92,composerY=H-composerH-8,messages=p.visibleMessages||p.messages||[];
  s.rect(0,0,W,H,s.light?'#ffffff':assistantBackground);
  s.icon('menu',12,8,22,(s.light?'#222329':assistantInk));hit(s,0,0,48,42,'panel','history');
  text(s,title,56,7,W-152,30,16,(s.light?'#24252a':assistantInk));s.icon('volume',W-80,10,20,(s.light?'#202127':assistantInk));hit(s,W-88,0,40,44,'toggleMute');
  s.icon('add',W-40,10,20,(s.light?'#202127':assistantInk));hit(s,W-48,0,48,44,'featureNew');
  if(!messages.length){
   text(s,'✦',W/2-18,H/2-47,36,34,28,'#5278f4',{align:'center'});
   text(s,'早上好，今天想做点什么？',24,H/2-12,W-48,40,20,(s.light?'#202126':assistantInk),{align:'center'});
  }else{
   const layout=timeline(p,messages,W-44,composerY-top-8);
   s.withClip([16,top,W-32,composerY-top-8],()=>{for(const row of layout.rows){if(row.y+row.h<layout.scroll||row.y>layout.scroll+composerY-top)continue;const {m,c}=row,self=m.role==='user',x=self?W-250:24,y=top+row.y-layout.scroll,w=self?226:W-48;
    if(self)s.glass(x,y,w,Math.min(row.h,90),18,(s.light?'#edf1fa':'#28354d'));
    else text(s,'已思考 · 用时 '+(m._thinkingDurationText||'5 秒'),x,y,w,26,13,(s.light?'#626672':'#a6adba'));
    const start=y+(self?5:28)+(c.reason?26:0);if(c.reason)text(s,'思考过程',x,start,w,24,13,(s.light?'#656975':'#a6adba'));
    const lines=c.lines||[];text(s,lines.join('\n'),x,start+(c.reason?24:0),w,Math.max(32,Math.min(row.h,composerY-start-12)),15,(s.light?'#303137':'#e6e9f1'),{valign:'top',wrap:true,lineHeight:24});
    hit(s,x,y,w,row.h,'featureMessage',m);
   }});
   if(p._labOffset>30){s.glass(W/2-18,composerY-52,36,36,18,(s.light?'#ffffffee':'#20232bef'));s.icon('chevron',W/2-10,composerY-44,20,(s.light?'#313238':'#e6e9f1'));hit(s,W/2-24,composerY-56,48,44,'bottom');}
  }
  s.glass(12,composerY,W-24,composerH,23,(s.light?'#fffffffa':'#20232bfa'));
  inputField(s,'assistant-message',p.inputText,'发消息或按住说话',28,composerY+6,W-56,26,15,fg,dim);hit(s,24,composerY+3,W-48,34,'featureCompose');
  const think=p.thinkingLevel&&p.thinkingLevel!=='off';pill(s,24,composerY+52,108,30,'深度思考',think?(s.light?'#edf2ff':'#252f42'):(s.light?'#f3f5fa':'#222630'),think?'#5278ed':(s.light?'#5e6778':'#a6adba'));hit(s,24,composerY+48,108,36,'toggleThinking');
  pill(s,140,composerY+52,108,30,'智能搜索',p.webSearchEnabled?(s.light?'#e9f4ff':'#24364a'):(s.light?'#f3f5fa':'#222630'),p.webSearchEnabled?'#3483c6':(s.light?'#5e6778':'#a6adba'));hit(s,140,composerY+48,108,36,'toggleWebSearch');
  s.icon('add',W-108,composerY+56,22,(s.light?'#222329':assistantInk));hit(s,W-114,composerY+48,38,38,'featureImage');s.icon('sound',W-58,composerY+56,22,(s.light?'#222329':assistantInk));hit(s,W-66,composerY+48,42,38,'featureVoice');
  if(p.isLoading)button(s,'停止',W-112,composerY-44,88,'featureStop');else if(p.inputText)button(s,'发送',W-112,composerY-44,88,'featureSend',[],true);
  if(p._labPanel==='history'){
   s.blockInput();s.rect(0,0,W,H,'#00000044');s.glass(10,8,W-20,H-16,18,(s.light?'#f7f7f9':'#20232b'));
   text(s,'历史对话',24,14,W-70,34,18,(s.light?'#24252a':assistantInk));s.icon('close',W-46,18,18,(s.light?'#33343a':'#e6e9f1'));hit(s,W-54,8,50,44,'panel','');
   const rows=p.chatList||[],step=48,off=clamp(p,rows.length*step,H-70);
   s.withClip([14,58,W-28,H-72],()=>rows.slice(0,Math.ceil((H-72)/step)+1).forEach((row,i)=>{const y=62+i*step-off;text(s,row.name||row.title||'对话',24,y,W-58,36,14,(s.light?'#34353b':'#e6e9f1'));hit(s,14,y,W-28,44,'featureSession',row);}));
  }else if(p._labPanel==='settings'){
   s.blockInput();s.rect(0,0,W,H,'#00000044');s.glass(12,12,W-24,H-24,18,(s.light?'#f7f7f9':'#20232b'));text(s,'笔上 AI 设置',28,18,W-70,32,18,(s.light?'#24252a':assistantInk));s.icon('close',W-48,20,18,(s.light?'#33343a':'#e6e9f1'));hit(s,W-56,12,52,44,'panel','');
   button(s,'账户与登录',24,62,W-48,'featureAccount');button(s,'切换思考强度',24,110,W-48,'toggleThinking');button(s,'显示思考过程',24,158,W-48,'toggleReasoningDisplay');button(s,'拍照提问',24,206,W-48,'featureCamera');
  }
  toast(s,v);return s;
 }
 return s;
}

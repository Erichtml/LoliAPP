import {wideChat} from '../framework/wide-chat';
import {sortedChats,chatPreferences,chatKey} from './mobile-state';
import {qqExtraPanel} from './mobile-panels';
import {chatTypography as type} from '../framework/text-layout';
import {Scene} from '../framework/scene';
import {MessageLayout} from './message-layout';
const ink='#202124',muted='#9299a3',blue='#0099ff';
const t=(s,text,x,y,w,h=24,size=14,color=ink,extra={})=>s.text(String(text||''),x,y,w,h,size,color,{valign:'center',...extra});
function icon(s,glyph,x,y,action,payload){s.icon(glyph,x+10,y+10,20,'#4a515b');s.hit(x,y,40,40,action,payload);}
function button(s,label,x,y,w,action,payload){s.rect(x,y,w,40,blue,8);t(s,label,x,y,w,40,14,'#ffffff',{align:'center'});s.hit(x,y,w,40,action,payload);}
function avatar(s,v,id,name,x,y,size=40,type='private') {s.rect(x,y,size,size,'#dceeff',size/2);t(s,Array.from(String(name||id||'Q'))[0],x,y,size,size,18,blue,{align:'center'});if(!id)return;const url=v.avatarUrl?v.avatarUrl(id,type):type==='group'?'https://p.qlogo.cn/gh/'+id+'/'+id+'/140/':'https://q1.qlogo.cn/g?b=qq&nk='+id+'&s=100';const path=v.canvasImage(url);if(path)s.image(path,x,y,size,size,size/2);}
function parts(v,m){try{const result=[...(v.getReplyParts?.(m)||[]),...(v.getBodyParts(m)||[])];if(result.length)return result;}catch(e){}return [{type:'text',text:m.text||''}];}
function overlay(s,v,title){s.rect(0,0,s.w,s.h,'#f5f6f8');s.hit(0,0,s.w,s.h,'noop');icon(s,'chevron',4,4,'closeModal');t(s,title,50,8,s.w-100,32,18);s.rect(0,49,s.w,1,'#e8ebef');}
export function mobileQQScene(v,portrait=true){
 if(!portrait&&!v._panel&&!v.showSettings&&!v.showChatSettings&&!v.viewerVisible&&!v.forwardPreviewVisible&&!v._qqSelecting)return wideChat(v,v,true);
 const s=new Scene(portrait?280:936,portrait?936:280),W=s.w,H=s.h,chat=!!v._qqMobileChat&&!!v.currentChat;s.portrait=portrait;s.light=true;v._chatListWidth=chat?0:W;
 s.rect(0,0,W,H,chat?'#f2f2f4':'#ffffff');
 if(!chat){
  avatar(s,v,v.selfId,v.selfNick,14,12,36);s.hit(8,6,46,46,'profile');t(s,v.selfNick||'QQ',60,9,W-154,27,18,ink,{weight:600});s.rect(61,40,6,6,v.qqConnectionReady?'#29c487':'#afb5bc',3);t(s,v.qqConnectionReady?'在线':v.connectionLabel||'尚未连接',73,34,W-167,18,10,muted);icon(s,'search',W-88,10,'search');icon(s,'add',W-44,10,'qqMobileAdd');
  s.rect(12,66,W-24,34,'#f4f5f7',9);s.icon('search',W/2-34,76,14,'#a3aab4');t(s,v.searchText||'搜索',W/2-12,69,92,28,12,'#a3aab4');s.hit(12,66,W-24,34,'search');
  const tabs=[['chats','消息','chat'],['groups','群聊','group'],['contacts','联系人','user'],['activity','动态','spark']],selected=v.activeTab||'chats',tab=tabs.find(x=>x[0]===selected),rows=selected==='chats'?sortedChats(v,v.filteredChatList||[]):(selected==='groups'?v.filteredGroupList:v.filteredFriendList)||[],top=142,body=H-top-56,step=70;
  s.rect(0,108,W,27,'#f7f8fa');s.icon('monitor',14,114,14,'#8e97a2');t(s,v.qqConnectionReady?'已连接 QQ 服务':'QQ 服务未连接',36,108,W-70,27,11,'#7d8792');s.hit(0,108,W,27,'settings');
  v._listMax=Math.max(0,rows.length*step-body);v._listOffset=Math.min(v._listOffset||0,v._listMax);const first=Math.floor(v._listOffset/step);
  if(selected!=='activity')s.group('list','mobile:'+selected,()=>{s.withClip([0,top,W,body],()=>{rows.slice(first,first+Math.ceil(body/step)+1).forEach((c,j)=>{const id=c.id||c.group_id||c.user_id,name=c.name||c.group_name||c.remark||c.nickname||id,type=c.type||(selected==='groups'?'group':'private'),y=top+(first+j)*step-v._listOffset;avatar(s,v,id,name,14,y+10,44,type);t(s,name,72,y+8,W-132,28,16);t(s,c.lastMsg||(type==='group'?'群聊':String(id||'')),72,y+37,W-92,22,12,muted);const stamp=c.time||c.lastTime;if(stamp){const d=new Date(Number(stamp)*(Number(stamp)<1e12?1000:1));t(s,String(d.getHours()).padStart(2,'0')+':'+String(d.getMinutes()).padStart(2,'0'),W-54,y+9,40,20,10,'#b1b6bf',{align:'right'});}if(c.unread>0){s.rect(W-34,y+40,20,16,'#ff5964',8);t(s,c.unread>99?'99+':c.unread,W-34,y+40,20,16,9,'#ffffff',{align:'center'});}if(chatPreferences(v)[chatKey({type,id})]?.pinned)s.icon('cws-pin',W-18,y+40,10,muted);s.rect(72,y+69,W-86,1,'#f1f2f4');s.hit(0,y,W,70,'chat',{type,id,name});});});});
  if(selected==='activity'){t(s,'QQ 空间',18,154,W-36,32,20);t(s,'写下此刻想分享的事',18,192,W-36,26,12,muted);button(s,'发表说说',portrait?18:W-180,portrait?230:160,portrait?W-36:162,'qqActivity');}
  if(selected!=='activity'&&!rows.length){t(s,v.searchText?'没有匹配结果':v.qqConnectionReady?'暂无'+tab[1]:'连接后同步消息',24,top+40,W-48,38,16,muted,{align:'center'});button(s,v.qqConnectionReady?'刷新':'连接 QQ',W/2-64,top+(portrait?88:0),128,v.qqConnectionReady?'refreshLists':'settings');}
  s.rect(0,H-54,W,54,'#fafbfc');tabs.forEach(([id,name,glyph],i)=>{const x=i*W/4,on=id===selected;s.icon(glyph,x+W/8-10,H-47,20,on?blue:'#9098a3');t(s,name,x,H-24,W/4,18,10,on?blue:muted,{align:'center'});s.hit(x,H-54,W/4,50,'tab',id);});
 }else{
  icon(s,'chevron',2,5,'qqMobileBack');t(s,v.currentChat.name||'聊天',46,5,W-138,28,17);t(s,v.connectionLabel||'',46,32,W-138,17,10,muted);if(!portrait)icon(s,'spark',W-130,6,'qqEssence');icon(s,'history',W-86,6,'history');icon(s,'more',W-44,6,'chatInfo');
  const footer=portrait?100:64,top=portrait?58:46,bottom=H-footer-2,body=bottom-top,rows=v.messages||[];if(!v._mobileMessageLayout)v._mobileMessageLayout=new MessageLayout();const layout=v._mobileMessageLayout;layout.update(rows,v._msgRevision||0,W,v._expanded,m=>parts(v,m));v._messageMax=Math.max(0,layout.total-body);v._messageOffset=Math.min(v._messageOffset||0,v._messageMax);const scroll=Math.max(0,layout.total-body-v._messageOffset);v._messageRects=new Map();
  s.group('conversation','mobile:'+v.currentChat.id,()=>s.withClip([0,top,W,body],()=>{
   for(const row of layout.visible(scroll,body)){const m=row.m,y=top+row.y-scroll;if(m.isTip){t(s,m.text,20,y,W-40,28,11,muted,{align:'center'});continue;}const self=!!m.isSelf,x=self?W-row.w-52:52,bubbleY=y+row.header,bubbleH=row.bubbleH;if(row.showAvatar||self)avatar(s,v,m.senderId,m.senderName,self?W-42:8,y+2,34);if(row.showSender)t(s,m.senderName||m.senderId,x,y,row.w,20,11,muted);s.rect(x,bubbleY,row.w,bubbleH,self?'#cceaff':'#ffffff',10);v._messageRects.set(m,{x,y:bubbleY,w:row.w,h:bubbleH});s.hit(x,bubbleY,row.w,bubbleH,'message',m);if(v._qqSelecting){const selected=(v._qqSelected||[]).includes(m);s.rect(self?4:W-26,y+6,20,20,selected?blue:'#d6dbe1',10);if(selected)t(s,'✓',self?4:W-26,y+5,20,22,12,'#ffffff',{align:'center'});}let py=bubbleY+type.paddingY;
    for(const block of row.blocks){py=bubbleY+type.paddingY+block.y;const part=block.p,pi=block.pi;if(block.image){let path='';try{path=v.imageThumbSrc(part,m,pi);}catch(e){}if(path&&!path.startsWith('file://'))path=v.canvasImage(path);if(path)s.image(path.replace(/^file:\/\//,''),x+12,py,140,96,6);else t(s,'图片加载中',x+12,py,140,96,12,muted,{align:'center'});s.hit(x+12,py,140,96,'image',{p:part,m,pi});}else{t(s,block.text,x+12,py,row.w-24,block.h,16,ink,{wrap:true,minSize:14,lineHeight:type.lineHeight});s.hit(x+8,py,row.w-16,block.h,'part',{p:part,m,pi});}py+=block.h;}
    if(m.sendStatus==='failed'){t(s,'发送失败 · 重试',x+8,y+row.h-24,row.w-16,22,11,'#e65757');s.hit(x,y+row.h-24,row.w,24,'retry',m);}
   }
   if(!rows.length)t(s,v.currentHistoryLoading?'正在加载聊天记录…':'发条消息吧',30,top+40,W-60,40,14,muted,{align:'center'});
  }));
  s.rect(0,H-footer,W,footer,'#f8f8fa');s.rect(0,H-footer,W,1,'#e8e9ed');
  const shortcuts=[[(v.pendingImages||[]).length?'图片 '+v.pendingImages.length:'附件','folder','qqMobileAttachments'],['相册','image','gallery'],['精华消息','spark','qqEssence'],['表情','smile','qqMobileFaces'],['更多','more','chatInfo']];
  const widths=portrait?[42,42,68,60,36]:[80,80,110,100,60],gap=4,total=widths.reduce((a,b)=>a+b,0)+gap*4,scale=Math.min(1,(W-16)/total);let sx=8;
  (portrait?shortcuts:[]).forEach(([label,glyph,action,payload],i)=>{const w=widths[i]*scale;s.rect(sx,H-footer+11,w,26,'#ffffff',8);if(w>40){if(!portrait)s.icon(glyph,sx+5,H-footer+18,12,i===2?'#19be7b':i===1?'#079cf4':'#9298a1');t(s,label,sx+(portrait?3:20),H-footer+11,w-(portrait?6:22),26,14,ink,{align:'center'});}else s.icon(glyph,sx+(w-14)/2,H-footer+17,14,'#747b85');s.hit(sx,H-footer+7,w,34,action,payload);sx+=w+gap;});
  icon(s,'mic',0,H-53,'qqMobileVoice');s.rect(40,H-52,W-122,40,'#ffffff',10);t(s,v._draft||'发消息…',49,H-52,W-140,40,13,v._draft?ink:'#afb4bc');s.hit(40,H-56,W-122,48,'compose');
  if(!portrait&&(v.pendingImages||[]).length){t(s,'待发图片 '+v.pendingImages.length,360,H-footer+8,130,24,11,blue);s.hit(360,H-footer+6,130,28,'qqMobileAttachments');}
  if(v._draft||(v.pendingImages||[]).length)button(s,'发送',W-76,H-51,70,'send');else{icon(s,'smile',W-80,H-51,'qqMobileFaces');icon(s,'add',W-40,H-51,'chatInfo');}
  if(v._messageOffset>10)icon(s,'down',W-44,H-145,'bottom');
 }
 if(qqExtraPanel(s,v)){}
 else if(v._panel==='qqActivity'){overlay(s,v,'发表说说');button(s,v.qzoneContent||'输入内容',18,72,W-36,'qqQzoneEdit');button(s,'发表到 QQ 空间',18,130,W-36,'qqQzonePublish');t(s,v.qzoneResultText||'点击发表后才会发送',18,190,W-36,60,12,muted,{wrap:true});}
 else if(v.showSettings){overlay(s,v,'连接设置');t(s,'服务器地址',18,72,W-36,26,13,muted);button(s,String(v.directEndpoint||'点击输入地址').split('?')[0],18,108,W-36,'editEndpoint');button(s,v.directToken?'修改访问令牌':'设置访问令牌',18,164,W-36,'editToken');button(s,'保存并连接',18,220,W-36,'saveConfig');if(H>400){button(s,'重新连接',18,276,W-36,'reconnect');t(s,v.directSaveText||v.wsStatusMessage||v.connectionLabel,18,338,W-36,74,13,muted,{wrap:true});}}
 else if(v._panel==='profile'){overlay(s,v,'我的 QQ');avatar(s,v,v.selfId,v.selfNick,W/2-32,82,64);t(s,v.selfNick||'尚未登录',18,158,W-36,34,20,ink,{align:'center'});t(s,v.selfId||'',18,198,W-36,26,14,muted,{align:'center'});button(s,'好友 / 入群申请',18,portrait?300:174,portrait?W-36:210,'qqMobileRequests');button(s,'连接设置',portrait?18:W-230,portrait?244:100,portrait?W-36:210,'settings');}
 else if(v.showChatSettings){overlay(s,v,v.currentChat&&v.currentChat.name||'聊天设置');[['聊天记录','history'],['搜索聊天记录','searchMessages'],['复制会话编号','copyChat'],...(v.currentChat?.type==='group'?[['群成员','qqMobileMembers'],['群公告','qqMobileNotice'],['群相册','qqMobileAlbums']]:[]),['待发图片','qqMobileAttachments'],['发送文件','qqMobilePickFile'],['好友与群申请','qqMobileRequests'],['会话管理','qqMobileChatMenu']].forEach(([name,action],i)=>{const y=62+i*48-(v._panelOffset||0);s.withClip([12,56,W-24,H-64],()=>button(s,name,18,y,W-36,action));});}
 else if(v.viewerVisible){overlay(s,v,'图片');button(s,'保存',W-76,6,62,'qqMobileSaveImage');const src=v.viewerImageUrl||'',path=src.startsWith('file://')?src.slice(7):v.canvasImage(src);if(path)s.image(path,12,66,W-24,H-90);}
 else if(v.forwardPreviewVisible){overlay(s,v,v.forwardPreviewTitle||'聊天记录');const items=v.forwardPreviewItems||[],off=v._panelOffset||0,first=Math.floor(off/80);s.withClip([14,62,W-28,H-76],()=>items.slice(first,first+Math.ceil(H/80)).forEach((m,i)=>{const y=62+(first+i)*80-off;t(s,m.senderName||'用户',14,y,W-28,22,12,muted);t(s,m.text,14,y+24,W-28,52,14,ink,{wrap:true});}));}
 else if(v._panel==='searchMessages'){
  overlay(s,v,'搜索聊天记录');button(s,v._messageQuery||'输入关键词',14,56,W-28,'editMessageQuery');
  const filters=[['all','全部'],['image','图片'],['file','文件'],['video','视频'],['record','语音']];filters.forEach(([kind,label],i)=>{const cw=(W-28)/5,x=14+i*cw;t(s,label,x,102,cw,30,12,(v._qqSearchKind||'all')===kind?blue:muted,{align:'center'});s.hit(x,100,cw,34,'qqMobileSearchKind',kind);});
  t(s,(v._qqSearchDate||'选择日期')+' · '+(v._qqSearchBusy?'搜索归档中…':(v._qqSearchTotal||0)+' 条'),16,136,W-32,26,11,muted);s.hit(14,132,W-28,32,'qqMobileSearchDate');
  const matches=v._qqSearchResults||[],top=170,body=H-top-8,total=matches.length*66,off=Math.max(0,Math.min(v._panelOffset||0,Math.max(0,total-body))),first=Math.floor(off/66);v._panelOffset=off;
  s.withClip([14,top,W-28,body],()=>matches.slice(first,first+Math.ceil(body/66)+1).forEach((m,i)=>{const y=top+(first+i)*66-off;t(s,(m.senderName||'我')+'：'+m.text,14,y,W-28,62,14,ink,{wrap:true});s.hit(14,y,W-28,62,'qqMobileSearchResult',m);}));
 }

 else if(v._panel==='message'&&v.selectedMsg){const r=v._messageRects&&v._messageRects.get(v.selectedMsg)||{y:140,h:40};s.hit(0,0,W,H,'closeIsland');const y=Math.max(60,Math.min(H-132,r.y<124?r.y+r.h+8:r.y-64)),x=Math.max(10,W/2-126);const actions=[['复制','copyMessage'],['回复','reply'],['全文','expand'],['多选','qqMobileSelect'],['转发','qqMobileForward'],...(v.currentChat?.type==='group'&&!v.selectedMsg.isSelf?[['@','qqMobileAt']]:[]),...(v.canRecallMessage?.(v.selectedMsg)?[['撤回','qqMobileRecall']]:[])];const cols=Math.min(4,actions.length),mw=Math.min(W-20,cols*70),mh=Math.ceil(actions.length/cols)*46,mx=(W-mw)/2,my=Math.max(54,Math.min(H-112-mh,y));s.rect(mx,my,mw,mh,'#ffffff',14);actions.forEach(([name,a],i)=>{const cw=mw/cols,bx=mx+i%cols*cw,by=my+Math.floor(i/cols)*46;t(s,name,bx,by,cw,46,13,ink,{align:'center'});s.hit(bx,by,cw,46,a);});}

 if(v._qqSelecting&&!v._panel){s.rect(0,H-60,W,60,'#f8f8fa');button(s,'取消',12,H-50,70,'qqMobileCancelSelection');t(s,'已选 '+(v._qqSelected||[]).length,88,H-50,W-176,40,13,muted,{align:'center'});button(s,'转发',W-82,H-50,70,'qqMobileForward');}
 if(v._toast){s.rect(12,H-144,W-24,58,'#303238ed',12);t(s,v._toast,24,H-140,W-48,50,13,'#ffffff',{align:'center',wrap:true});}
 return s;
}

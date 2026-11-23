import {chatPreferences,chatKey} from './mobile-state';
import {layoutText} from '../../components/text-layout';
export function qqExtraPanel(s,v){
 const key=v._panel,W=s.w,H=s.h,blue=s.chatTheme.primary,ink=s.chatTheme.ink,dim=s.chatTheme.muted;
 if(!['qqAttachments','qqFaces','qqFullText','qqFile','qqRequests','qqMembers','qqMember','qqAlbums','qqAlbumMedia','qqNotice','qqEssence','qqSendFile','qqVoice','qqForward','qqChatMenu','qqAdd'].includes(key))return false;
 const titles={qqAttachments:'待发送图片',qqFaces:'表情',qqFullText:'消息全文',qqFile:'文件',qqRequests:'好友与入群申请',qqMembers:'群成员',qqMember:'成员资料',qqAlbums:'群相册',qqAlbumMedia:'相册内容',qqNotice:'群公告',qqEssence:'群精华消息',qqSendFile:'发送文件',qqVoice:'语音消息',qqForward:'转发消息',qqChatMenu:'会话管理',qqAdd:'添加'};
 const text=(value,x,y,w,h=28,size=14,color=ink,extra={})=>s.text(value||'',x,y,w,h,size,color,{valign:'center',...extra});
 const hit=(x,y,w,h,a,p)=>s.hit(x,y,w,h,a,p);
 const btn=(label,y,a,p)=>{s.rect(14,y,W-28,40,s.chatTheme.card,10);text(label,24,y,W-48,40,14);hit(14,y,W-28,40,a,p);};
 s.blockInput();s.rect(0,0,W,H,s.chatTheme.bg);s.icon('chevron',16,16,18,s.chatTheme.ink);hit(0,0,46,48,'closeModal');text(titles[key],48,6,W-96,36,17,ink,{align:'center'});
 let off=Math.max(0,v._panelOffset||0);const top=56,body=H-top-8;
 if(key==='qqFullText'||key==='qqNotice'||key==='qqEssence'){
  const raw=key==='qqEssence'?v.groupEssenceText||'正在加载…':key==='qqNotice'?v.groupNoticeText||'正在加载…':v._qqFullMessage?.text||'';
  // Full text is laid out once per source/width, then only visible lines paint.
  if(v._qqReadCache?.raw!==raw||v._qqReadCache?.width!==W)v._qqReadCache={raw,width:W,lines:layoutText(raw,W-32,{size:16,lineHeight:25,maxLines:100000}).text.split('\n')};
  const lines=v._qqReadCache.lines;off=Math.min(off,Math.max(0,lines.length*25-body));v._panelOffset=off;
  s.withClip([16,top,W-32,body],()=>{const first=Math.floor(off/25);text(lines.slice(first,first+Math.ceil(body/25)+1).join('\n'),16,top+first*25-off,W-32,body+25,16,ink,{valign:'top',lineHeight:25});});return true;
 }
 if(key==='qqChatMenu'){
  const c=v._qqMenuChat||v.currentChat,prefs=chatPreferences(v)[chatKey(c)]||{};text(c?.name||c?.id||'',18,58,W-36,36,16);btn(prefs.pinned?'取消置顶':'置顶会话',102,'qqMobileChatPreference','pinned');btn('标记未读',150,'qqMobileMarkUnread');btn('关闭会话（保留记录）',198,'qqMobileHideChat');return true;
 }
 if(key==='qqAdd'){btn('添加好友',66,'qqMobileAddFriend');btn('申请加入群聊',116,'qqMobileAddGroup');btn('好友与入群申请',166,'qqMobileRequests');btn('连接设置',216,'qqMobileConnection');return true;}
 if(key==='qqForward'){
  const target=v._qqForwardTarget;const modes=[['merged','合并转发'],['separate','逐条转发']];modes.forEach(([mode,label],i)=>{const x=14+i*(W-28)/2;s.rect(x,56,(W-36)/2,36,(v._qqForwardMode||'merged')===mode?blue:s.chatTheme.card,9);text(label,x,56,(W-36)/2,36,13,(v._qqForwardMode||'merged')===mode?'#ffffff':ink,{align:'center'});hit(x,56,(W-36)/2,36,'qqMobileForwardMode',mode);});
  text('共 '+(v._qqForwardMessages||[]).length+' 条 · '+(target?'发给 '+(target.name||target.id):'请选择接收会话'),16,96,W-32,30,12,dim);
  const rows=v.chatList||v.filteredChatList||[],by=134,bh=H-by-60;off=Math.min(off,Math.max(0,rows.length*54-bh));v._panelOffset=off;
  s.withClip([12,by,W-24,bh],()=>{const first=Math.floor(off/54);rows.slice(first,first+Math.ceil(bh/54)+1).forEach((c,j)=>{const y=by+(first+j)*54-off,on=target&&String(target.id)===String(c.id)&&target.type===c.type;s.rect(12,y,W-24,48,on?s.chatTheme.avatar:s.chatTheme.card,10);text(c.name||c.id,24,y,W-48,48,14);hit(12,y,W-24,48,'qqMobileForwardTarget',c);});});btn(v._qqForwardBusy?'正在转发…':'确认转发',H-52,'qqMobileForwardSend');return true;
 }
 if(key==='qqSendFile'){
  const f=v._qqPendingFile;text(f?.name||'文件',18,62,W-36,42,16);text('发送给 '+(f?.owner?.name||f?.owner?.id||''),18,108,W-36,28,13,dim);text(f?Math.ceil(f.size/1024)+' KB':'',18,142,W-36,24,12,dim);btn(v._qqTransferBusy?'正在发送…':'确认发送',178,'qqMobileSendFile');if(H>400)btn('取消',232,'qqMobileDiscardFile');return true;
 }
 if(key==='qqVoice'){
  const recording=v._qqRecording;text(recording?'正在录音（最长 60 秒）':v._qqVoice?'录音已就绪 · '+Math.ceil(v._qqVoice.duration/1000)+' 秒':'没有录音',18,64,W-36,44,16);
  if(recording){btn('停止录音',120,'qqMobileStopVoice');btn('取消录音',170,'qqMobileCancelVoice');}
  else{btn('试听',118,'qqMobilePreviewVoice');btn(v._qqTransferBusy?'正在发送…':'发送语音',166,'qqMobileSendVoice');if(H>400)btn('取消',218,'qqMobileCancelVoice');}return true;
 }
 if(key==='qqFile'){
  const p=v._qqFilePart||{};text(p.name||'文件',18,64,W-36,50,17,ink,{wrap:true});text(v.formatFileMeta?.(p)||'',18,120,W-36,28,12,dim);btn(v.getFileActionText?.(p)||'下载文件',156,'qqMobileFile');text(v.fileDownloadStatus||'',18,206,W-36,50,13,dim,{wrap:true});return true;
 }
 if(key==='qqFaces'){
  btn('刷新收藏表情',56,'qqMobileRefreshFaces');
  const classic=[0,1,2,3,4,5,6,7,8,9,10,11,12,13,14,21,24,27,28,29,30,32,42,43,49,53,54,55,56,63,74,76,78,79,85,89,96,97,98,99,100,101,102,103,104,105,106,107];
  const cols=Math.max(4,Math.floor((W-24)/48)),cw=(W-24)/cols,classicH=Math.ceil(classic.length/cols)*48,items=v.memeList||[],total=classicH+40+Math.ceil(items.length/cols)*64,by=104,bh=H-by-8;off=Math.min(off,Math.max(0,total-bh));v._panelOffset=off;
  s.withClip([12,by,W-24,bh],()=>{
   classic.forEach((id,i)=>{const y=by+Math.floor(i/cols)*48-off;if(y+48<by||y>H)return;const x=12+i%cols*cw;text(v.classicFaceEmoji?.(id)||String(id),x,y,cw,48,23,ink,{align:'center'});hit(x,y,cw,48,'qqMobileFace',id);});
   const labelY=by+classicH-off;text(v.memePickerError||(v.memePickerLoading?'收藏表情 · 加载中…':'收藏表情'),16,labelY,W-32,36,12,dim);
   const first=Math.max(0,Math.floor((off-classicH-40)/64))*cols;items.slice(first,first+(Math.ceil(bh/64)+1)*cols).forEach((m,j)=>{const i=first+j,x=12+i%cols*cw,y=by+classicH+40+Math.floor(i/cols)*64-off;const url=m.previewSrc||m.preview||m.url||m.src||m.summary||'',path=/^(https?:|file:)/.test(url)?v.canvasImage(url):'';if(path)s.image(path,x+4,y+4,cw-8,48,5);else text(m.summary||'收藏 '+(i+1),x+4,y,cw-8,52,11,dim,{align:'center',wrap:true});hit(x,y,cw,60,'qqMobileMeme',m);});
  });return true;
 }
 let rows=[];
 if(key==='qqAlbums')rows=[{label:v.groupAlbumText||'正在读取…'},...(v.groupAlbums||[]).map(a=>({label:a.name,value:a.albumId,a:'qqMobileAlbum',p:a,src:a.coverUrl}))];
 if(key==='qqAlbumMedia')rows=[{label:v.groupAlbumText||'正在读取…'},...(v.groupAlbumMedia||[]).map((m,i)=>({label:'媒体 '+(i+1),value:m.mediaId,a:'qqMobileAlbumImage',p:m,src:m.url}))];
 if(key==='qqAttachments')rows=(v.pendingImages||[]).map((src,i)=>({label:'图片 '+(i+1),value:'点按移除',a:'qqMobileRemoveImage',p:i,src}));
 if(key==='qqRequests')rows=(v.addRequests||[]).map(r=>({label:(r.userName||r.userId)+' · '+(v.requestKindText?.(r)||'申请'),value:r.comment||v.requestTargetText?.(r)||'',request:r}));
 if(key==='qqMembers'){
  rows=[{label:v.groupMembersLoading?'正在加载…':'刷新成员列表',a:'qqMobileRefreshMembers'},...(v.memberRows||[]).map(m=>({label:m.card||m.nickname||m.user_id,value:m.role==='owner'?'群主':m.role==='admin'?'管理员':m.title||String(m.user_id),a:'qqMobileMember',p:m}))];
 }
 if(key==='qqMember'){
  const m=v.selectedMember||{};rows=[{label:m.name||m.userId,value:m.role},...(!m.isSelf?[{label:'@ 此成员',a:'qqMobileMemberAction',p:'at'},{label:'发送私聊',a:'qqMobileMemberAction',p:'private'},{label:'拍一拍',a:'qqMobileMemberAction',p:'poke'}]:[]),...(m.canSetCard?[{label:'修改群名片',a:'qqMobileMemberAction',p:'card'}]:[]),...(m.canSetTitle?[{label:'修改专属头衔',a:'qqMobileMemberAction',p:'title'}]:[]),...(m.canOperate?[{label:'禁言 10 分钟',a:'qqMobileMemberAction',p:'mute'},{label:'解除禁言',a:'qqMobileMemberAction',p:'unmute'},{label:'移出群聊（需二次确认）',a:'qqMobileMemberAction',p:'kick'}]:[])];
 }
 const step=key==='qqRequests'?112:key==='qqAttachments'?86:62;off=Math.min(off,Math.max(0,rows.length*step-body));v._panelOffset=off;const first=Math.floor(off/step);
 s.withClip([12,top,W-24,body],()=>rows.slice(first,first+Math.ceil(body/step)+1).forEach((r,j)=>{const y=top+(first+j)*step-off;s.rect(12,y+2,W-24,step-6,s.chatTheme.card,12);let x=24;if(r.src){const path=r.src.startsWith('file://')?r.src.slice(7):v.canvasImage(r.src);if(path)s.image(path,20,y+10,56,56,7);x=86;}text(r.label,x,y+6,W-x-18,28,14);text(r.value||'',x,y+33,W-x-18,24,11,dim);if(r.a)hit(12,y,W-24,step-6,r.a,r.p);
  if(r.request){const pending=r.request.status==='pending';if(pending){[['拒绝',false],['同意',true]].forEach(([label,approve],i)=>{const bx=16+i*(W-32)/2;s.rect(bx,y+66,(W-40)/2,34,approve?blue:s.chatTheme.input,8);text(v.addReqOpBusy?'处理中…':label,bx,y+66,(W-40)/2,34,13,approve?'#ffffff':ink,{align:'center'});hit(bx,y+64,(W-40)/2,38,'qqMobileRequest',{id:r.request.id,approve});});}else text(v.requestStatusText?.(r.request)||'已处理',24,y+68,W-48,30,12,dim);}
 }));if(!rows.length)text(key==='qqAttachments'?'暂无待发图片':'暂无记录',20,100,W-40,40,15,dim,{align:'center'});return true;
}

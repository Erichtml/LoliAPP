import {chatTypography as type} from '../../components/text-layout';
import { Scene } from '../../components/scene';
import { MessageLayout } from './message-layout';
import { palette } from '../../components/theme';
const ink='#eeeeee',muted='#aaaaaa';
function str(v){return String(v==null?'':v);}
function limit(s,n=80){s=str(s).replace(/\s+/g,' ');return s.length>n?s.slice(0,n)+'…':s;}
function avatar(s,v,id,name,x,y,size=32,type='private'){
  s.rect(x,y,size,size,'#303030',Math.min(12,size/3));s.text(Array.from(str(name||id||'Q'))[0],x,y,size,size,17,palette.accent,{align:'center',valign:'center'});
  if(!id)return;
  const src=v.avatarUrl?v.avatarUrl(id,type):type==='group'?'https://p.qlogo.cn/gh/'+id+'/'+id+'/140/':'https://q1.qlogo.cn/g?b=qq&nk='+id+'&s=100';
  const path=v.canvasImage(src);if(path)s.image(path,x,y,size,size,Math.min(10,size/3));
}
function modal(s,title){
  s.hit(0,0,s.w,s.h,'noop');s.rect(0,0,s.w,s.h,'#00000080');
  s.glass(108,16,720,248,16,'#242424f0');
  s.text(title,132,28,616,32,20,ink,{valign:'center'});
  s.iconButton('close',772,28,'closeModal');s.rect(132,72,672,1,'#ffffff12');
}
function messageParts(v,m){let parts=[];try{parts=v.getBodyParts(m);}catch(e){}return parts.length?parts:[{type:'text',text:m.text||''}];}
export function qqScene(v){
  const accent=palette.accent;
  const W=936,H=280,s=new Scene(W,H),rail=0,left=v.sideCollapsed?0:244,chatX=left;
  v._chatListWidth=left;
  s.rect(0,0,W,H,'#111215');
  const tabs=[['chats','chat'],['contacts','user'],['groups','group']];
  const tabIndex=Math.max(0,tabs.findIndex(a=>v.activeTab===a[0]));
  const list=v.activeTab==='groups'?v.filteredGroupList:v.activeTab==='contacts'?v.filteredFriendList:v.filteredChatList;
  const rows=list||[];
  s.group('list',v.activeTab+':'+!!left,()=>{
  if(left){
    s.rect(rail,0,left,H,'#17181c');
    s.iconButton('chevron',8,8,'home');
    tabs.forEach((tab,i)=>s.iconButton(tab[1],56+i*44,8,'tab',tab[0],tabIndex===i));
    s.iconButton('search',196,8,'search',null,!!v.searchText);
    s.rect(rail+16,55,left-32,1,'#2b2b2b');
    v._listMax=Math.max(0,rows.length*56-(H-64));v._listOffset=Math.min(v._listOffset||0,v._listMax);
    s.withClip([rail,62,left,H-62],()=>{
      const first=Math.floor(v._listOffset/56);
      for(let i=first;i<Math.min(rows.length,first+5);i++){
        const c=rows[i],id=c.id||c.group_id||c.user_id,name=c.name||c.group_name||c.remark||c.nickname||id,type=c.type||(v.activeTab==='groups'?'group':'private'),y=62+i*56-v._listOffset;
        const active=v.currentChat&&str(v.currentChat.id)===str(id)&&v.currentChat.type===type;
        if(active)s.rect(rail+8,y+2,left-16,52,'#303030',11);
        avatar(s,v,id,name,rail+16,y+11,32,type);
        s.text(name,rail+60,y+6,left-(c.unread>0?100:76),22,15,ink,{valign:'center'});
        s.text(limit(c.lastMsg||(type==='group'?(c.member_count?c.member_count+' 位成员':id):id),25),rail+60,y+29,left-77,19,12,muted);
        if(c.unread>0){s.rect(rail+left-36,y+10,20,18,'#555555',9);s.text(Math.min(99,c.unread),rail+left-36,y+10,20,18,11,'#ffffff',{align:'center',valign:'center',lineHeight:16});}
        s.hit(rail+8,y+2,left-16,52,'chat',{type,id,name});
      }
      if(!rows.length){
        s.rect(rail+(left-48)/2,108,48,48,'#252525',15);s.icon(v.searchText?'search':'chat',rail+(left-24)/2,120,24,'#737373');
        s.text(v.loadingHistory?'正在加载…':v.searchText?'没有匹配结果':'还没有'+(v.activeTab==='groups'?'群聊':v.activeTab==='contacts'?'好友':'会话'),rail+20,171,left-40,26,16,'#bdbdbd',{align:'center'});
        s.text(v.searchText?'换个关键词试试':v.qqConnectionReady?'新的消息会出现在这里':'连接后会自动同步',rail+20,200,left-40,22,12,muted,{align:'center'});
      }
    });
  }
  });
  const cw=W-chatX;
  s.group('conversation',(v.currentChat?str(v.currentChat.id)+v.currentChat.type:'empty')+':'+chatX,()=>{
  const top=46,bottom=228,viewH=bottom-top;
  const messages=v.messages||[];
  if(!v._messageLayout)v._messageLayout=new MessageLayout();
  const layout=v._messageLayout;
  layout.update(messages,v._msgRevision||0,cw,v._expanded,m=>messageParts(v,m));
  v._messageMax=Math.max(0,layout.total-viewH);v._messageOffset=Math.min(v._messageOffset||0,v._messageMax);
  const scrollTop=Math.max(0,layout.total-viewH-v._messageOffset),startY=top-scrollTop;
  v._messageRects=new Map();
  s.withClip([chatX,top,cw,viewH],()=>{
    for(const row of layout.visible(scrollTop,viewH)){
      const m=row.m,y=startY+row.y;
      if(m.isTip){s.text(m.text,chatX+16,y,cw-32,28,12,muted,{align:'center',wrap:true});continue;}
      const self=!!m.isSelf,bw=row.w,x=self?W-bw-16:chatX+60;
      if(row.showAvatar)avatar(s,v,m.senderId,m.senderName,chatX+16,y+2,32);
      if(row.showSender)s.text(m.senderName||m.senderId,x,y,bw,20,14,muted);
      const bubbleY=y+row.header,bubbleH=row.bubbleH;
      v._messageRects.set(m,{x,y:bubbleY,w:bw,h:bubbleH});
      s.hit(x,bubbleY,bw,bubbleH,'message',m);
      s.rect(x,bubbleY,bw,bubbleH,self?'#e2e2e2':'#28292f',12);
      const textColor=self?'#181818':ink;let py=bubbleY+type.paddingY;
      for(const block of row.blocks){py=bubbleY+type.paddingY+block.y;
        const p=block.p,pi=block.pi;
        if(block.image){
          let path='';try{path=v.imageThumbSrc(p,m,pi);}catch(e){}if(path&&path.indexOf('file://')!==0)path=v.canvasImage(path);
          s.rect(x+12,py,140,96,'#222222',8);if(path)s.image(path,x+12,py,140,96,8);else s.text('图片加载中',x+12,py+35,140,26,14,muted,{align:'center'});
          s.hit(x+12,py,140,96,'image',{p,m,pi});
        }else{
          s.text(block.text,x+12,py,bw-24,block.h,16,textColor,{wrap:true,minSize:14,lineHeight:type.lineHeight,valign:'center'});s.hit(x+8,py,bw-16,block.h,'part',{p,m,pi});
        }
        py+=block.h;
      }
      if(row.header)s.hit(x,y,bw,row.header,'message',m);
      if(m.sendStatus==='failed'){s.text('发送失败 · 点击重试',x+12,y+row.h-23,bw-24,22,13,'#aa5555');s.hit(x,y+row.h-24,bw,24,'retry',m);}
    }
    if(!messages.length){
      if(v.currentChat){s.icon('chat',chatX+cw/2-15,105,30,'#737373');s.text(v.currentHistoryLoading?'正在获取消息…':'这里还没有消息',chatX+22,151,cw-44,30,19,'#bdbdbd',{align:'center'});s.text('点击右上角时钟，获取聊天记录',chatX+22,185,cw-44,22,13,muted,{align:'center'});}
      else{s.rect(chatX+cw/2-30,91,60,60,'#292929',20);s.icon('chat',chatX+cw/2-15,107,30,accent);s.text(v.qqConnectionReady?'从一段对话开始':'让消息，在这里相遇',chatX+20,165,cw-40,32,22,ink,{align:'center'});s.text(v.qqConnectionReady?'选择左侧好友或群聊，继续你的聊天':'连接后，会话与联系人将自动同步',chatX+20,205,cw-40,24,14,muted,{align:'center'});}
    }
  });
  // Floating header and composer: blurred backdrop, thin highlights, fixed baselines.
  s.glass(chatX,0,cw,43,0,'#17181ce8');
  if(!left)s.iconButton('chevron',8,5,'home');
  const lead=left?16:56,titleX=chatX+lead+44;
  s.iconButton(v.sideCollapsed?'panelOpen':'panelClose',chatX+lead,5,'collapse');
  s.text(v.currentChat?v.currentChat.name:(v.appTitle||'笔上 QQ'),titleX,3,W-titleX-156,23,18);
  s.rect(titleX,32,4,4,v.qqConnectionReady?'#97bfa0':'#b7a58f',2);
  s.text(v._bootError||v.connectionLabel||'正在准备',titleX+12,23,W-titleX-164,18,11,muted);
  s.iconButton('settings',W-144,5,'settings');s.iconButton('history',W-96,5,'history');s.iconButton('more',W-48,5,'chatInfo');
  if(v.currentChat){
    s.glass(chatX,232,cw,36,0,'#202126ee');
    s.text(v._draft?limit(v._draft,28):'发送消息',chatX+16,234,cw-136,32,15,v._draft?ink:'#aaaaaa',{valign:'center'});s.hit(chatX,232,cw-108,36,'compose');
    s.icon('image',W-90,243,18,'#c2c2c2');s.hit(W-103,230,44,44,'gallery');
    s.iconButton('send',W-48,236,'send',null,true);
  }else s.button(v.qqConnectionReady?'刷新会话':v.wsUrl?'重新连接':'连接 QQ',chatX+cw/2-61,234,122,32,v.qqConnectionReady?'refreshLists':v.wsUrl?'reconnect':'settings',null,true);
  if(v._messageOffset>10)s.iconButton('down',W-48,196,'bottom');
  });
  s.group('toast',v._toast||'',()=>{
  if(v._toast){s.glass(chatX+Math.max(16,(cw-360)/2),196,Math.min(cw-32,360),32,10,'#333333ee');s.text(v._toast,chatX+Math.max(24,(cw-344)/2),196,Math.min(cw-48,344),32,14,ink,{align:'center',valign:'center'});}
  });
  const overlay=v.showSettings?'settings':v._panel==='profile'?'profile':v.showChatSettings?'chatSettings':v._panel==='message'&&v.selectedMsg?'message':v.viewerVisible?'image':v.forwardPreviewVisible?'forward':v._panel==='searchMessages'?'search':'';
  s.group('overlay',overlay,()=>{
  if(v.showSettings){
    modal(s,'连接设置');s.text('NapCat WebSocket 地址',132,84,672,24,14,muted);
    s.button(limit(str(v.directEndpoint).split('?')[0]||'点击输入 ws:// 或 wss:// 地址',65),132,112,672,36,'editEndpoint');
    s.button(v.directToken?'令牌已设置 · 点击修改':'设置访问令牌',132,160,328,36,'editToken');
    s.button('保存并连接',472,160,160,36,'saveConfig',null,true);s.button('重新连接',644,160,160,36,'reconnect');
    s.button('我的账号',132,208,152,32,'profile');s.text(v.directSaveText||v.wsStatusMessage||v.connectionLabel,300,208,504,32,14,muted,{wrap:true});
  }
  else if(v._panel==='profile'){
    modal(s,'我的账号');avatar(s,v,v.selfId,v.selfNick,132,96,64);
    s.text(v.selfNick||'尚未登录 QQ',216,96,588,32,23,ink,{valign:'center'});
    s.text(v.selfId||'请先配置 NapCat 连接',216,136,588,24,16,muted);
    s.text('实验框架 · 独立数据副本',132,212,672,24,14,muted);
  }
  else if(v.showChatSettings){
    modal(s,v.currentChat?v.currentChat.name:'会话详情');
    s.button('拉取聊天记录',132,92,216,40,'history');s.button('搜索聊天记录',360,92,216,40,'searchMessages');s.button('复制会话编号',588,92,216,40,'copyChat');
    s.text(v.histPullStatus||v.histPullNote||'记录与设置保存在实验应用的数据副本中',132,152,672,80,15,muted,{wrap:true});
  }
  else if(v._panel==='message'&&v.selectedMsg){
    const r=v._messageRects.get(v.selectedMsg)||v._messageAnchor||{x:chatX+24,y:100,w:120,h:40};
    const iw=252,ih=58,gap=8,minY=48,maxY=234;
    const ix=Math.max(chatX+8,Math.min(W-iw-8,r.x+(r.w-iw)/2));
    let iy=r.y-ih-gap;
    if(iy<minY)iy=r.y+r.h+gap;
    iy=Math.max(minY,Math.min(maxY-ih,iy));
    const dy=0;
    // Dismissal consumes the tap so it never reaches the conversation beneath.
    s.hit(0,0,W,H,'closeIsland');
    s.rect(ix-2,iy+dy-2,iw+4,ih+4,'#09090966',17);
    s.glass(ix,iy+dy,iw,ih,15,'#343434f2');
    s.hit(ix,iy+dy,iw,ih,'noop');
    [['copy','复制','copyMessage'],['reply','回复','reply'],['expand','展开','expand']].forEach((a,i)=>{
      const bx=ix+6+i*80;
      if(i)s.rect(bx-3,iy+dy+14,1,30,'#ffffff18');
      s.icon(a[0],bx+28,iy+dy+8,18,'#f4f4f4');
      s.text(a[1],bx,iy+dy+29,74,23,13,'#f4f4f4',{align:'center',valign:'center'});
      s.hit(bx,iy+dy+4,74,50,a[2]);
    });
    s.hit(ix,iy+dy,iw,4,'noop');
  }
  else if(v.viewerVisible){modal(s,'图片');const path=v.viewerImageUrl.indexOf('file://')===0?v.viewerImageUrl:v.canvasImage(v.viewerImageUrl);if(path)s.image(path,132,84,672,164);else s.text('正在加载图片…',132,148,672,32,16,muted,{align:'center'});}
  else if(v.forwardPreviewVisible){modal(s,v.forwardPreviewTitle||'转发记录');const items=v.forwardPreviewItems||[];s.withClip([132,84,672,164],()=>{for(let i=0;i<Math.min(items.length,8);i++){const m=items[i];s.text((m.senderName||'用户')+'：'+(m.text||''),132,84+i*44-(v._panelOffset||0),672,40,15,ink,{wrap:true});}});if(v.forwardPreviewLoading)s.text('正在加载…',132,84,672,28,15,muted);if(v.forwardPreviewError)s.text(v.forwardPreviewError,132,124,672,60,16,muted,{wrap:true});}
  else if(v._panel==='searchMessages'){modal(s,'聊天记录搜索');s.button(v._messageQuery||'点击输入关键词',132,84,672,36,'editMessageQuery');const found=(v.messages||[]).filter(m=>!v._messageQuery||str(m.text).indexOf(v._messageQuery)>=0);s.withClip([132,132,672,116],()=>found.slice(0,50).forEach((m,i)=>s.text((m.senderName||'我')+'：'+m.text,132,132+i*44-(v._panelOffset||0),672,40,15,ink,{wrap:true})));}
  });
  return s;
}

import {setupChatTheme} from './chat-theme';
import {Scene} from './scene';
import {MessageLayout} from '../qq/message-layout';
export function wideChat(v,p,qq){
 const s=new Scene(936,280);setupChatTheme(s,p,qq?'qq':'chaty');const C=s.chatTheme;const left=348,bodyW=588,top=42,bottom=232;
 const hit=(x,y,w,h,name,...args)=>s.hit(x,y,w,h,qq?name:'portAction',qq?args[0]:{method:name,args});
 const text=(t,x,y,w,h=24,size=14,color=C.ink)=>s.text(String(t||''),x,y,w,h,size,color,{valign:'center'});
 const icon=(g,x,y,a,...args)=>{s.icon(g,x+10,y+10,20,C.accent);hit(x,y,40,40,a,...args);};
 const avatar=(id,name,x,y,size=36,type='private')=>{s.rect(x,y,size,size,C.avatar,size/2);text(Array.from(String(name||'?'))[0],x+size*.25,y,size*.75,size,16);let path='';try{const url=qq?v.avatarUrl?.(id,type):p.avatarUrl?.(id,type);path=url&&v.canvasImage(url);}catch(_){}if(path)s.image(path,x,y,size,size,size/2);};
 s.rect(0,0,936,280,C.bg);s.rect(0,0,60,280,C.rail);s.rect(60,0,288,280,C.list);s.rect(347,0,1,280,C.line);
 avatar(p.selfId,p.selfNick,12,6);hit(8,2,44,44,qq?'profile':'chatSettings');
 const tab=p.activeTab||'chats';[['chats','chat'],['contacts','user'],['groups','group'],['activity','spark']].filter(([id])=>qq||id!=='activity').forEach(([id,g],i)=>{const y=50+i*40;if(tab===id)s.rect(8,y+2,44,36,C.selected,12);icon(g,10,y,qq?'tab':'chatTab',id);});
 icon('settings',10,236,qq?'settings':'chatSettings');if(!qq)icon('home',10,174,'mobileHome');
 icon(s.light?'moon':'sun',258,2,qq?'qqMobileTheme':'chatTheme');s.rect(72,8,180,30,C.input,15);s.icon('search',84,15,16,C.muted);text(p.searchText||'搜索',108,9,138,28,12,C.muted);hit(72,4,180,38,'search');icon('add',300,2,qq?'qqMobileAdd':'chatAdd');
 const rows=(tab==='groups'?p.filteredGroupList:tab==='contacts'?p.filteredFriendList:p.filteredChatList)||p.chatList||[],step=56,body=232;
 const field=qq?'_listOffset':'_wideListOffset',max=Math.max(0,rows.length*step-body);p[field]=Math.max(0,Math.min(max,p[field]||0));if(qq){v._listMax=max;v._chatListWidth=left;}else{p._wideListMax=max;p._wideChat=true;}
 const first=Math.floor(p[field]/step);
 s.withClip([60,48,288,232],()=>{for(let i=first;i<Math.min(rows.length,first+6);i++){const c=rows[i],id=c.id||c.group_id||c.user_id,name=c.name||c.group_name||c.remark||c.nickname||id,type=c.type||(tab==='groups'?'group':'private'),y=48+i*step-p[field];if(String(p.currentChat?.id)===String(id)&&p.currentChat?.type===type)s.rect(66,y+2,276,52,C.selected,10);avatar(id,name,74,y+8,38,type);text(name,122,y+3,172,27,15);text(c.lastMsg||(type==='group'?'群聊':id),122,y+28,180,22,12,C.muted);if(c.unread>0){s.rect(312,y+30,24,16,C.badge,8);text(c.unread>99?'99+':c.unread,315,y+29,21,18,10);}hit(64,y,280,56,qq?'chat':'chatSelect',{id,name,type});}});
 if(!rows.length)text(tab==='activity'?'QQ 空间':'暂无会话',90,104,220,36,14,C.muted);
 if(tab==='activity'&&qq)icon('edit',190,146,'qqActivity');
 const current=p.currentChat,chat=!!current&&(qq?v._qqMobileChat:p._mobileChatOpen);
 if(!chat){s.icon('chat',626,90,36,C.muted);text('选择一个会话，开始聊天',550,138,300,36,16,C.muted);return s;}
 s.rect(left,0,bodyW,40,C.rail);text(current.name||'聊天',left+14,1,bodyW-156,24,17);text(qq?(v.connectionLabel||'QQ'):p.wsConnected?'已连接':'尚未连接',left+14,23,bodyW-156,16,10,C.muted);
 if(qq)icon('spark',764,0,'qqEssence');icon('user',806,0,qq?'chatInfo':'chatSettings');icon('history',848,0,qq?'searchMessages':'loadMoreMessages');icon(qq?'check':'more',890,0,qq?'qqMobileSelect':'chatSettings');
 const messages=(qq?v.messages:p.displayedMessages||p.messages)||[];const layoutKey=qq?'_mobileMessageLayout':'_chatyLayout';if(!p[layoutKey])p[layoutKey]=new MessageLayout();const layout=p[layoutKey];
 layout.update(messages,p._msgRevision||0,bodyW,null,m=>{try{return qq?[...(v.getReplyParts?.(m)||[]),...(v.getBodyParts(m)||[])]:p.getBodyParts(m);}catch(_){return [{type:'text',text:m.text||''}];}});
 const offset=qq?'_messageOffset':'_labOffset',limit=Math.max(0,layout.total-(bottom-top));p[offset]=Math.max(0,Math.min(limit,p[offset]||0));if(qq){v._messageMax=limit;v._messageRects=new Map();}else{p._labMax=limit;p._labReverse=true;}
 const scroll=Math.max(0,layout.total-(bottom-top)-p[offset]);
 s.withClip([left,top,bodyW,bottom-top],()=>{for(const row of layout.visible(scroll,bottom-top)){const m=row.m,y=top+row.y-scroll,self=!!m.isSelf,x=self?936-row.w-50:left+50,by=y+row.header;
 if(m.isTip){text(m.text,left+32,y,bodyW-64,28,12,C.muted);continue;}
 avatar(m.senderId,m.senderName,self?898:left+10,y+3,28);if(row.showSender)text(m.senderName||m.senderId,x,y,row.w,20,11,C.muted);
 s.rect(x,by,row.w,row.bubbleH,self?C.self:C.card,12);hit(x,by,row.w,row.bubbleH,qq?'message':'chatMessage',m);if(qq)v._messageRects.set(m,{x,y:by,w:row.w,h:row.bubbleH});
 for(const b of row.blocks){const yy=by+9+b.y;if(b.image){let path='';try{path=qq?v.imageThumbSrc(b.p,m,b.pi):b.p.url||b.p.src;if(path&&!path.startsWith('file://'))path=v.canvasImage(path);}catch(_){}if(path)s.image(path.replace(/^file:\/\//,''),x+12,yy,140,96,8);else text('图片加载中',x+12,yy,140,32,12,C.muted);hit(x+12,yy,140,96,qq?'image':'chatImage',{p:b.p,m,pi:b.pi});}else{s.text(b.text,x+12,yy,row.w-24,b.h,16,C.ink,{wrap:true,lineHeight:24});hit(x+8,yy,row.w-16,b.h,qq?'part':'chatPart',{p:b.p,m,pi:b.pi});}}
 if(m.sendStatus==='failed'){s.icon('refresh',x,y+row.h-22,18,'#e4a4ab');hit(x,y+row.h-24,row.w,24,qq?'retry':'retrySendMessage',m);}
 }});
 s.rect(left,bottom,bodyW,48,C.rail);icon('image',left+4,236,qq?'gallery':'chatGallery');s.rect(left+50,240,bodyW-146,32,C.card,10);text((qq?v._draft:p._labDraft)||'发消息…',left+62,241,bodyW-170,30,13,C.muted);hit(left+50,236,bodyW-146,44,'compose');icon('smile',848,236,qq?'qqMobileFaces':'chatAdd');icon('send',890,236,'send');
 if(p[offset]>16){s.rect(880,192,40,32,C.card,16);icon('chevron',880,188,qq?'bottom':'chatBottom');}
 return s;
}

import {themeColor,uiColors} from '../theme';
import {Scene} from '../scene';
import {appIcon,wallpaper} from './home';

const ink=uiColors.ink,muted=uiColors.muted;
const shadeBase=themeColor('#222630','#e1e6ef');
const shadeOverlay=themeColor('#171b25eb','#f4f6faee');
const unreadCard=themeColor('#2d3441','#ffffff');
const readCard=themeColor('#252a34','#f5f6fa');
const unreadAccent=themeColor('#b6c8fb','#40599c');
const statusBadge=themeColor('#3a4763','#e5ebfc');
const text=(s,value,x,y,w,h,size,color=ink,extra={})=>s.text(value,x,y,w,h,size,color,{valign:'center',...extra});
const sourceName={qq:'QQ',chaty:'Chaty'};
const sourceIcon=entry=>entry.route==='update'?'refresh':entry.route==='qq'||entry.route==='chaty'?'chat':'spark';

function notificationTime(timestamp){
 const date=new Date(timestamp);
 if(!Number.isFinite(timestamp)||!Number.isFinite(date.getTime()))return '';
 return [date.getHours(),date.getMinutes()].map(n=>String(n).padStart(2,'0')).join(':');
}

function drawNotificationCard(s,entry,center,x,y,w,h){
 const portrait=s.portrait,hasPreview=!!entry.desc;
 const canDismiss=!entry.chat,canMute=canDismiss&&entry.route!=='update';
 const actionsWidth=(Number(canDismiss)+Number(canMute))*40;
 const textX=x+54,textWidth=w-62;
 const timestamp=notificationTime(entry.ts);
 const source=sourceName[entry.route]||(entry.route==='update'?'软件更新':'系统');
 const icon=appIcon(entry.route);
 const countLabel=!entry.read&&entry.count>1?(entry.count>99?'99+':String(entry.count)):'';
 const statusWidth=countLabel?32:entry.read?0:13;

 s.rect(x,y,w,h,entry.read?readCard:unreadCard,15);
 if(icon)s.image(icon,x+12,y+12,32,32,8);
 else{
  s.rect(x+12,y+12,32,32,statusBadge,8);
  s.icon(sourceIcon(entry),x+19,y+19,18,unreadAccent);
 }
 text(s,source,textX,y+6,textWidth-actionsWidth-statusWidth-(timestamp?38:0),19,13,muted);
 if(timestamp)text(s,timestamp,x+w-actionsWidth-statusWidth-46,y+6,36,19,13,muted,{align:'right'});
 if(countLabel){
  const badgeX=x+w-actionsWidth-36;
  s.rect(badgeX,y+7,30,17,statusBadge,8);
  text(s,countLabel,badgeX,y+7,30,17,12,unreadAccent,{align:'center'});
 }else if(!entry.read)s.rect(x+w-actionsWidth-14,y+13,6,6,unreadAccent,3);

 // Portrait actions sit above the preview, so it can use the full text column.
 const bodyWidth=textWidth-(portrait?0:actionsWidth);
 const titleY=portrait?40:hasPreview?26:32;
 text(s,entry.title,textX,y+titleY,bodyWidth,23,16,ink,{weight:600});
 if(hasPreview){
  text(s,entry.desc,textX,y+titleY+23,bodyWidth,portrait?38:20,14,muted,
   {wrap:portrait,lineHeight:18,valign:portrait?'top':'center'});
 }
 s.hit(x,y,w,h,'loliNotificationOpen',entry);
 if(canDismiss){
  const actionY=y+(portrait?0:Math.floor((h-40)/2));
  const dismissX=x+w-40;
  s.icon('close',dismissX+12,actionY+12,16,muted);
  s.hit(dismissX,actionY,40,40,'loliNotificationDismiss',entry.id);
  if(canMute){
   const mutedApp=center.muted.includes(entry.route);
   const muteX=dismissX-40;
   s.icon(mutedApp?'bell-off':'bell',muteX+11,actionY+11,18,mutedApp?unreadAccent:muted);
   s.hit(muteX,actionY,40,40,'loliNotificationMute',entry.route);
  }
 }
}

export function notificationScene(v,shade=false){
 const m=v._loli,center=v._services.notifications;
 const portrait=shade?!!v._controlPortrait:m.orientation==='portrait';
 const w=portrait?280:936,h=portrait?936:280,s=new Scene(w,h);
 s.portrait=portrait;
 if(shade){
  s.rect(0,0,w,h,shadeBase);
  if(v._controlSnapshot)s.image(v._controlSnapshot,0,0,w,h);
  s.rect(0,0,w,h,shadeOverlay);
  s.blockInput();
 }else wallpaper(s,true);
 const left=portrait?12:24,top=portrait?(shade?150:108):72;
 text(s,'通知中心',shade?left:56,12,185,42,portrait?24:26);
 s.iconButton(shade?'close':'chevron',shade?w-left-32:12,18,shade?'controlClose':'loliPage',shade?null:'desktop');
 if(shade){
  s.button('快捷设置',portrait?left:w-232,portrait?68:16,portrait?112:140,36,'controlTab','controls');
  s.rect(w/2-30,h-9,60,3,muted,2);
 }
 s.button('通知管理',shade?(portrait?w-124:w-358):(portrait?w-92:w-158),shade&&portrait?68:16,portrait?(shade?112:80):118,36,'loliNotificationSettings');
 const toolbarY=portrait?(shade?108:63):18,toolbarX=portrait?left:240;
 s.button(center.silent?'静音中':'静音',toolbarX,toolbarY,98,32,'loliNotificationMute',undefined,center.silent);
 if(center.entries.length)s.button('清除通知',toolbarX+106,toolbarY,112,32,'loliNotificationsClear');
 const items=center.entries;
 const owner=shade?v:m,offsetKey=shade?'_notificationOffset':'offset',maxKey=shade?'_notificationMax':'scrollMax';
 const cardHeight=portrait?108:72,gap=8,stride=cardHeight+gap,viewHeight=h-top-17;
 const listBounds=[left,top,w-2*left,viewHeight];
 s.notificationListBounds=listBounds;
 const max=Math.max(0,items.length*stride-gap-viewHeight);
 const offset=Math.max(0,Math.min(owner[offsetKey]||0,max));
 owner[offsetKey]=offset;owner[maxKey]=max;
 if(!items.length){
  const centerY=top+viewHeight/2;
  s.rect(w/2-21,centerY-45,42,42,statusBadge,13);
  s.icon('bell',w/2-11,centerY-35,22,unreadAccent);
  text(s,'暂无通知',left,centerY,w-2*left,32,16,muted,{align:'center'});
  return s;
 }
 const first=Math.floor(offset/stride);
 s.withClip(listBounds,()=>{
  for(let i=first;i<items.length;i++){
   const y=top+i*stride-offset;
   if(y>=top+viewHeight)break;
   if(y+cardHeight>top)drawNotificationCard(s,items[i],center,left,y,listBounds[2],cardHeight);
  }
 });
 return s;
}

export function drawNotificationBanner(s,entry){
 if(!entry)return;
 const w=Math.min(s.w-20,s.portrait?260:424),x=(s.w-w)/2,y=25,h=62;
 s.rect(x,y+3,w,h,'#00000048',15);
 s.rect(x,y,w,h,'#f2f4fa',15);
 s.rect(x+10,y+13,34,34,entry.route==='update'?'#c4e6d2':'#dce2f2',10);
 s.icon(sourceIcon(entry),x+17,y+20,20,'#283546');
 text(s,(sourceName[entry.route]?sourceName[entry.route]+' · ':'')+entry.title,x+52,y+5,w-92,26,15,'#171d29',{ellipsis:true});
 text(s,entry.desc,x+52,y+31,w-92,24,12,'#495568',{ellipsis:true});
 s.hit(x,y,w,h,'loliNotificationOpen',entry);
 s.icon('close',x+w-26,y+17,15,'#475260');
 s.hit(x+w-36,y,36,h,'notificationBannerHide',entry.id);
}

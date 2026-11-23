import {themeColor,uiColors} from '../theme';
import {Scene} from '../scene';
import {wallpaper} from './home';

const ink=uiColors.ink,muted=uiColors.muted;
const shadeBase=themeColor('#222630','#e1e6ef');
const shadeOverlay=themeColor('#171b25eb','#f4f6faee');
const unreadCard=themeColor('#303746','#e7edf8');
const text=(s,value,x,y,w,h,size,color=ink,extra={})=>s.text(value,x,y,w,h,size,color,{valign:'center',...extra});
const sourceName={qq:'QQ',chaty:'Chaty'};
const sourceIcon=entry=>entry.route==='update'?'refresh':entry.route==='qq'||entry.route==='chaty'?'chat':'spark';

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
 const left=portrait?12:24,top=portrait?150:102;
 text(s,'通知中心',shade?left:56,12,185,42,portrait?24:26);
 s.iconButton(shade?'close':'chevron',shade?w-left-32:12,18,shade?'controlClose':'loliPage',shade?null:'desktop');
 if(shade){
  s.button('快捷设置',portrait?left:w-232,portrait?68:16,portrait?112:140,36,'controlTab','controls');
  s.rect(w/2-30,h-9,60,3,muted,2);
 }
 s.button('通知管理',shade?(portrait?w-124:w-358):(portrait?w-92:w-158),shade&&portrait?68:16,portrait?(shade?112:80):118,36,'loliNotificationSettings');
 const toolbarY=portrait?(shade?108:63):59;
 s.button(center.silent?'静音中':'静音',left,toolbarY,portrait?98:112,32,'loliNotificationMute');
 s.button('清除通知',left+(portrait?106:120),toolbarY,112,32,'loliNotificationsClear');
 const entries=center.entries;
 const items=entries;
 const owner=shade?v:m,offsetKey=shade?'_notificationOffset':'offset',maxKey=shade?'_notificationMax':'scrollMax';
 const stride=portrait?90:66,viewHeight=h-top-17;
 const max=Math.max(0,items.length*stride-viewHeight);
 const offset=Math.max(0,Math.min(owner[offsetKey]||0,max));
 owner[offsetKey]=offset;owner[maxKey]=max;
 if(!items.length){
  const centerY=top+viewHeight/2;
  s.icon('chat',w/2-12,centerY-33,24,muted);
  text(s,'暂无通知',left,centerY,w-2*left,32,16,muted,{align:'center'});
  return s;
 }
 const first=Math.floor(offset/stride);
 s.withClip([left,top,w-2*left,viewHeight],()=>{
  for(let i=first;i<Math.min(items.length,first+Math.ceil(viewHeight/stride)+1);i++){
   const entry=items[i],y=top+i*stride-offset,cardWidth=w-2*left;
   s.rect(left,y,cardWidth,stride-7,entry.read?uiColors.surface:unreadCard,14);
   s.rect(left+10,y+11,30,30,entry.route==='update'?'#bce4cf':'#d8dfee',9);
   s.icon(sourceIcon(entry),left+17,y+18,16,'#222c39');
   const title=(sourceName[entry.route]?sourceName[entry.route]+' · ':'')+entry.title+(entry.count>1?' · '+entry.count:'');
   text(s,title,left+48,y+6,cardWidth-(portrait?93:232),27,15);
   text(s,entry.desc,left+48,y+32,cardWidth-(portrait?94:232),portrait?42:23,13,muted,{wrap:portrait,lineHeight:17});
   s.hit(left,y,cardWidth,stride-7,'loliNotificationOpen',entry);
   if(!entry.chat){
    s.iconButton('close',w-left-36,y+4,'loliNotificationDismiss',entry.id);
    if(entry.route!=='update'){
     const appMuted=center.muted.includes(entry.route);
     if(portrait)s.button(appMuted?'响铃':'静音',w-left-52,y+48,44,27,'loliNotificationMute',entry.route);
     else s.button(appMuted?'取消静音':'静音此应用',w-left-151,y+10,105,32,'loliNotificationMute',entry.route);
    }
   }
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

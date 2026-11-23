import {drawNotificationSettings} from '../../applications/settings/notification-settings';
import {membershipScene} from './membership-view';
import {notificationScene} from './notifications-view';
import {toast as sharedToast} from '../feedback';
import {storageScene} from './storage-view';
import {systemSettingsScene} from '../../applications/settings/system-settings-view';
import {portraitSettings} from '../../applications/settings/settings-portrait';
import {Scene} from '../scene';
import {phoneHome,homeLayout,wallpaper} from './home';
import {header,tab,surface} from '../chrome';
import {palette,ACCENTS,APPEARANCES,themeColor} from '../theme';

const shellInk = themeColor('#eeeeee', '#262a34');
const shellMute = themeColor('#a7a7a7', '#626978');
const shellLabel = themeColor('#bdbdbd', '#535a68');
const shellError = themeColor('#e9aaa3', '#993a36');
const controlKey = themeColor('#46312e', '#f6e3e0');
const numberKey = themeColor('#303030', '#ffffff');
const functionKey = themeColor('#23242a', '#e8ecf3');
const controlKeyText = themeColor('#efbeb4', '#923a36');
const shellThumb = themeColor('#333333', '#dadee7');
const shellSolid = themeColor('#242424', '#e5e9f0');
const shellDark = themeColor('#151515', '#f4f5f8');
const shellModal = themeColor('#252525ee', '#f7f8fcf5');
const shellLine = themeColor('#ffffff12', '#252c401a');

const INK=shellInk,MUTED=shellMute;
function label(s,text,x,y,w,h=24,size=15,color=INK,align,weight=400){s.text(text,x,y,w,h,size,color,{valign:'center',align:align||'left',weight});}
function card(s,x,y,w,h){surface(s,x,y,w,h);}
function empty(s,title,detail,x=304,w=592){s.icon('spark',x+w/2-16,92,32,shellLabel);label(s,title,x,138,w,32,21,INK,'center');label(s,detail,x,179,w,24,14,MUTED,'center');}
function calculator(s,m,standalone=false){
 const x=s.portrait?12:standalone?16:24,width=s.w-2*x,top=standalone?16:60,bottom=s.h-16;
 card(s,x,top,width,standalone?76:52);
 if(standalone)label(s,'计算器',x+16,top+6,160,20,12,MUTED);
 label(s,m.calculateError?'计算错误':m.core.getDisplay()||'0',x+16,top+(standalone?28:6),width-32,40,30,m.calculateError?shellError:INK,'right');
 const gap=8,keysY=standalone?104:124,kh=s.portrait?70:(bottom-keysY-16)/3,step=kh+gap;
 const keyButton=(text,bx,by,bw,payload)=>{
  const number=/^[0-9.]$/.test(text),control=/^(AC|Del)$/.test(text),selected=text==='='||(text==='inv'&&m.core.isInv);
  const bg=selected?palette.accent:control?controlKey:number?numberKey:functionKey;
  const fg=selected?'#19191d':control?controlKeyText:number||s.light?INK:palette.accent;
  s.rect(bx,by,bw,kh,bg,10);
  const symbols={'(':'left',')':'right','+':'add','-':'minus','×':'times','÷':'divide','=':'equal','√':'root','!':'factorial','π':'pi'};
  if(symbols[text]&&m.font==='classic')s.icon('math-'+symbols[text],bx+(bw-20)/2,by+(kh-20)/2,20,fg);
  else label(s,text,bx,by,bw,kh,m.font==='modern'?18:16,fg,'center',500);
  s.hit(bx,by,bw,kh,'loliCalc',payload);
 };
 if(s.portrait){
  const cols=5,w=(width-gap*(cols-1))/cols,keys=m.keyRows().flat();
  keys.forEach((key,i)=>keyButton(key.text,x+(i%cols)*(w+gap),keysY+Math.floor(i/cols)*step,w,key));
  keyButton('=',x,keysY+Math.ceil(keys.length/cols)*step,width,'equals');
  return;
 }
 const w=(width-80)/11;
 m.keyRows().forEach((row,r)=>row.forEach((key,c)=>keyButton(key.text,x+c*(w+gap),keysY+r*step,w,key)));
 keyButton('=',x+9*(w+gap),keysY+2*step,2*w+gap,'equals');
}
function settings(s,m,center){
 const sections=[['general','通用','settings'],['appearance','外观','spark'],['account','账户与会员','user'],['device','设备信息','monitor'],['notifications','通知管理','chat']];
 sections.forEach(([id,title],i)=>tab(s,title,24+i*178,56,168,'loliSettingsTab',id,m.settingsTab===id));
 const x=24,w=888;
 const row=(title,detail,y,action,value,payload)=>{card(s,x,y,w,50);label(s,title,x+18,y+3,470,24,16);label(s,detail,x+18,y+27,600,18,12,MUTED);label(s,value||'',x+w-190,y+8,170,34,15,s.light?INK:palette.accent,'right');if(action!=='noop')s.hit(x,y,w,50,action,payload);};
 if(m.settingsTab==='notifications'&&center){drawNotificationSettings(s,center,false);
 }else if(m.settingsTab==='general'){
  row('系统设置','网络、蓝牙、声音与显示',106,'loliSystemOpen','打开','wifi');
  row('动画效果','页面过渡与按钮反馈',160,'loliMotion',m.motion?'已开启':'已关闭');
  row('桌面方向','竖屏桌面、哔哩与小说',214,'loliOrientation',m.orientation==='portrait'?'竖屏':'横屏');
  s.button('修改入口口令',574,164,156,42,'loliSecret');s.button('回到计算器',738,164,166,42,'loliLock');
 }else if(m.settingsTab==='appearance'){
  label(s,'明暗主题',x+4,100,100,40,15,MUTED);
  Object.entries(APPEARANCES).forEach(([id,title],i)=>s.button(title,x+112+i*212,100,200,40,'loliAppearance',id,m.appearance===id));
  label(s,'字体',x+4,150,100,40,15,MUTED);
  s.button('Noto Sans',x+112,150,200,40,'loliFont','modern',m.font==='modern');s.button('经典字体',x+324,150,200,40,'loliFont','classic',m.font==='classic');
  label(s,'强调色',x+4,204,100,48,15,MUTED);
  Object.entries(ACCENTS).forEach(([id,color],i)=>{const sw=(w-136)/3,bx=x+112+i*(sw+12);card(s,bx,204,sw,48);s.rect(bx+18,216,24,24,color,8);label(s,['月光灰','暖砂','淡紫'][i],bx+58,207,140,42,15);if(id===m.accent)s.icon('check',bx+sw-36,220,16,INK);s.hit(bx,204,sw,48,'loliAccent',id);});
 }else if(m.settingsTab==='account'){
  const state=m.member&&m.member.snapshot(),valid=!!m.session&&state&&state.status==='ready'&&Date.now()<state.validUntil;
  card(s,x,106,w,158);label(s,m.session?(m.session.nick||'账户已连接'):'尚未连接账户',x+20,118,w-40,34,22);
  label(s,!m.session?'连接账户后查看会员权益':valid?(state.tier>0?'当前权益：'+String(state.plan||'会员').toUpperCase():'当前为普通账户'):'会员状态尚未确认',x+20,159,380,28,15,MUTED);
  label(s,m.account&&m.account.error||'砂糖云账户 · 当前应用独立保存登录态',x+20,191,w-40,24,13,MUTED);
  s.button(m.account&&m.account.busy?'处理中…':m.session?'刷新账户':'登录账户',x+20,220,160,36,'loliAccount',null,true);if(m.session){s.button('修改昵称',x+194,220,140,36,'loliAccountRename');s.button('退出登录',x+348,220,140,36,'loliAccountLogout');}s.button('会员兑换',x+w-320,220,148,36,'loliPage','membership');s.button('刷新权益',x+w-160,220,140,36,'loliRefresh');
 }else{
  const sys=m.system||{},storage=sys.storage||{},ram=sys.ram||{};
  row('设备存储',storage.total?'已使用 '+(storage.used||'—')+' / '+storage.total:'暂未获取设备信息',106,'noop','');
  card(s,x,160,438,50);label(s,'运行内存',x+18,163,180,24,16);label(s,ram.total?(ram.used||'—')+' / '+ram.total:'暂未获取设备信息',x+18,187,400,18,12,MUTED);s.button('导入旧预览版数据',x+450,160,438,50,'loliImportPreview');
  card(s,x,214,624,50);label(s,'软件更新 · '+(m.updater?m.updater.current:''),x+18,217,360,24,16);label(s,m.updater?m.updater.message:'检查更新',x+18,241,584,18,12,MUTED);s.hit(x,214,624,50,'loliUpdate');
  s.button(m.updater&&m.updater.enabled?'自动下载：开':'自动下载：关',x+636,214,252,50,'loliAutoUpdate');
 }
}
function drawToast(s,v){sharedToast(s,v._toast);}
function drawMedia(s,m,x,y,w){
 const music=m.available().find(a=>a.id==='music'),state=music&&m.media&&m.media.state,track=state&&state.nowPlaying,ready=!!(track&&track.song_mid);
 label(s,!music?'音乐会员未开通':ready?track.title||'正在播放的音乐':m.media.error||(m.media.busy?'正在读取播放状态…':'暂无音乐播放'),x,y,w,40,21);
 if(ready){label(s,track.singer_text||'',x,y+42,w,26,14,MUTED);const ratio=Math.max(0,Math.min(1,Number(state.position)/Number(state.duration)||0));s.rect(x,y+80,w,3,shellThumb,1);s.rect(x,y+80,w*ratio,3,palette.accent,1);}
 if(music){if(ready&&!m.media.busy)s.button(state.playing&&!state.paused?'暂停':'继续',x,y+102,110,42,'loliMediaToggle',null,true);s.button('打开音乐',x+(ready?122:0),y+102,110,42,'loliApp',music);}
 else s.button('账户与会员',x,y+102,140,42,'loliAccount');
}
function drawUnread(s,v,x,y,w,h){
 const m=v._loli,entries=(v.chatList||[]).filter(c=>c.unread>0),step=56;
 m.scrollMax=Math.max(0,entries.length*step-h);m.offset=Math.max(0,Math.min(m.offset||0,m.scrollMax));
 s.withClip([x,y,w,h],()=>{for(let i=Math.floor(m.offset/step);i<Math.min(entries.length,Math.ceil((m.offset+h)/step));i++){const c=entries[i],top=y+i*step-m.offset;s.rect(x,top,w,50,shellSolid,12);s.icon('chat',x+12,top+15,20,MUTED);label(s,c.name||c.id,x+40,top+2,w-92,22,15);label(s,c.lastMsg||'打开查看消息',x+40,top+24,w-92,20,12,MUTED);label(s,String(Math.min(c.unread,99)),x+w-44,top+12,34,24,13,INK,'right');s.hit(x,top,w,50,'loliChat',c);}});
 if(!entries.length)empty(s,'暂无未读 QQ 消息','',x,w);
}
function portraitUtility(v){
 const m=v._loli,s=new Scene(280,936);s.portrait=true;wallpaper(s,true);
 const p=m.page;s.iconButton('chevron',12,12,'loliPage','desktop');label(s,{notifications:'消息中心',media:'播控中心'}[p],62,12,168,40,20);
 if(p==='notifications'){s.iconButton('refresh',232,12,'loliNotificationsReload');drawUnread(s,v,12,76,256,820);}
 else if(p==='media'){s.iconButton('refresh',232,12,'loliMediaRefresh');drawMedia(s,m,18,86,244);}
 drawToast(s,v);return s;
}
export function loliScene(v){
 if(v._loli.unlocked&&v._loli.page==='membership')return membershipScene(v);
 if(v._loli.unlocked&&v._loli.page==='notifications'&&v._services)return notificationScene(v);
 if(v._loli.unlocked&&['files','gallery'].includes(v._loli.page))return storageScene(v);
 if(v._loli.unlocked&&v._loli.page==='system')return systemSettingsScene(v);
 if(v._loli.unlocked&&v._loli.orientation==='portrait'&&v._loli.page==='calculator'){
  const s=new Scene(280,936);s.portrait=true;wallpaper(s,true);
  s.iconButton('chevron',12,10,'loliPage','desktop');label(s,'计算器',60,10,160,36,20);
  calculator(s,v._loli);drawToast(s,v);return s;
 }
 if(v._loli.unlocked&&v._loli.orientation==='portrait'&&v._loli.page==='settings')return portraitSettings(v);
 if(v._loli.unlocked&&v._loli.orientation==='portrait'&&['notifications','media'].includes(v._loli.page))return portraitUtility(v);
 const m=v._loli,page=m.page,isHome=m.unlocked&&(page==='desktop'||page==='apps'),g=homeLayout(m),s=new Scene(isHome?g.w:936,isHome?g.h:280);s.portrait=isHome&&g.portrait;
 s.rect(0,0,s.w,s.h,shellDark);
 if(!m.unlocked){s.group('loli-page','locked-calculator',()=>calculator(s,m,true));drawToast(s,v);return s;}
 if(page==='desktop'||page==='apps'){s.group('loli-page',page+':'+m.orientation,()=>phoneHome(s,v,page==='apps'));}else{
 wallpaper(s,true);
 const titles={desktop:'LoliAPP',apps:'全部应用',notifications:'消息中心',media:'播控中心',calculator:'计算器',settings:'设置',files:'文件管理'};
 header(s);s.iconButton('chevron',24,8,'loliPage','desktop');
 label(s,titles[page]||'LoliAPP',72,10,220,28,20);
 if(page==='files'){
  label(s,m.fileQuery?m.path+' · '+m.fileQuery:m.path,208,10,564,28,14,MUTED);
  s.iconButton('chevron',792,8,'loliParent');s.iconButton('search',836,8,'loliFileSearch',null,!!m.fileQuery);s.iconButton('refresh',880,8,'loliFilesRefresh');
 }else{
  label(s,m.clock,784,10,80,28,15,MUTED,'right');
  if(page==='notifications'||page==='media')s.iconButton('refresh',880,8,page==='media'?'loliMediaRefresh':'loliNotificationsReload');
 }
 s.group('loli-page',page+(page==='settings'?':'+m.settingsTab:''),()=>{
  if(page==='notifications'){
   card(s,24,64,240,200);label(s,m.clock,44,88,200,52,46);label(s,m.date,44,144,200,28,16,MUTED);label(s,'消息来自当前 QQ 会话缓存',44,216,200,24,13,MUTED);
   drawUnread(s,v,280,64,632,200);
  }else if(page==='media'){
   card(s,24,64,240,200);s.rect(76,96,136,136,numberKey,18);s.icon('music',116,136,56,INK);
   drawMedia(s,m,288,84,600);
  }else if(page==='calculator'){
   calculator(s,m);
  }else if(page==='files'){
   const files=m.visibleFiles();m.scrollMax=Math.max(0,files.length*50-200);m.fileOffset=Math.min(m.fileOffset,m.scrollMax);
   s.withClip([24,64,888,200],()=>{for(let i=Math.floor(m.fileOffset/50);i<Math.min(files.length,Math.floor(m.fileOffset/50)+6);i++){const f=files[i],y=64+i*50-m.fileOffset;card(s,24,y,888,46);s.icon(f.isDir||f.is_dir?'folder':'file',38,y+14,18,MUTED);label(s,f.name,72,y,684,46,16);label(s,f.size||'',772,y,128,46,14,MUTED,'right');s.hit(24,y,888,46,'loliFile',f);}});
   if(!files.length)empty(s,m.fileQuery?'没有匹配的文件':m.fileError||'这个文件夹是空的',m.fileQuery?'换个名称搜索':'点击右上角刷新',24,888);
  }else if(page==='settings'){
   settings(s,m,v._services?.notifications);
  }
 });
 }
 s.group('overlay',m.dialog,()=>{if(!m.dialog)return;
  s.hit(0,0,s.w,s.h,'loliClose');s.rect(0,0,s.w,s.h,'#00000080');const dialogW=Math.min(720,s.w-32),dialogH=Math.min(248,s.h-32),dialogX=(s.w-dialogW)/2,dialogY=(s.h-dialogH)/2;s.glass(dialogX,dialogY,dialogW,dialogH,16,shellModal);s.hit(dialogX,dialogY,dialogW,dialogH,'noop');label(s,m.previewTitle||m.selection&&m.selection.name||'文件',dialogX+24,dialogY+12,dialogW-96,32,18);s.iconButton('close',dialogX+dialogW-56,dialogY+12,'loliClose');s.rect(dialogX+24,dialogY+56,dialogW-48,1,shellLine);
  if(m.dialog==='file'){label(s,m.selection.size||'',132,88,672,28,14,MUTED);s.button('预览',132,140,216,40,'loliPreview',null,true);s.button('打开文件',360,140,216,40,'loliOpenFile');s.button('取消',588,140,216,40,'loliClose');}
  if(m.dialog==='image')s.image(m.preview,132,84,672,164);
  if(m.dialog==='text')s.text(m.preview,132,84,672,164,16,INK,{wrap:true,lineHeight:23});
 });
 drawToast(s,v);
 return s;
}

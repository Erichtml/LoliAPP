import {storageScene} from './storage-view';
import {systemSettingsScene} from './system-settings-view';
import {portraitSettings} from './settings-portrait';
import {Scene} from '../framework/scene';
import {phoneHome,homeLayout,wallpaper,liquid} from './home';
import {header,tab,surface} from '../framework/chrome';
import {palette,ACCENTS} from '../framework/theme';
const INK='#eeeeee',MUTED='#a7a7a7';
function label(s,text,x,y,w,h=24,size=15,color=INK,align,weight=400){s.text(text,x,y,w,h,size,color,{valign:'center',align:align||'left',weight});}
function card(s,x,y,w,h){surface(s,x,y,w,h);}
function empty(s,title,detail,x=304,w=592){s.icon('spark',x+w/2-16,92,32,'#bdbdbd');label(s,title,x,138,w,32,21,INK,'center');label(s,detail,x,179,w,24,14,MUTED,'center');}
function calculator(s,m,standalone=false){
 const x=standalone?16:24,width=standalone?904:888,top=standalone?16:60,bottom=s.h-16;
 card(s,x,top,width,standalone?76:52);
 if(standalone)label(s,'计算器',x+16,top+6,160,20,12,MUTED);
 label(s,m.calculateError?'计算错误':m.core.getDisplay()||'0',x+16,top+(standalone?28:6),width-32,40,30,m.calculateError?'#e9aaa3':INK,'right');
 const w=(width-80)/11,gap=8,keysY=standalone?104:124,kh=(bottom-keysY-16)/3,step=kh+8;
 const keyButton=(text,bx,by,bw,payload)=>{
  const number=/^[0-9.]$/.test(text),control=/^(AC|Del)$/.test(text),selected=text==='='||(text==='inv'&&m.core.isInv);
  const bg=selected?palette.accent:control?'#46312e':number?'#303030':'#23242a';
  const fg=selected?'#19191d':control?'#efbeb4':number?INK:palette.accent;
  s.rect(bx,by,bw,kh,bg,10);
  const symbols={'(':'left',')':'right','+':'add','-':'minus','×':'times','÷':'divide','=':'equal','√':'root','!':'factorial','π':'pi'};
  if(symbols[text]&&m.font==='classic')s.icon('math-'+symbols[text],bx+(bw-20)/2,by+(kh-20)/2,20,fg);
  else label(s,text,bx,by,bw,kh,m.font==='modern'?18:16,fg,'center',500);
  s.hit(bx,by,bw,kh,'loliCalc',payload);
 };
 m.keyRows().forEach((row,r)=>row.forEach((key,c)=>keyButton(key.text,x+c*(w+gap),keysY+r*step,w,key)));
 keyButton('=',x+9*(w+gap),keysY+2*step,2*w+gap,'equals');
}
function settings(s,m){
 const sections=[['general','通用','settings'],['appearance','外观','spark'],['account','账户与会员','user'],['device','设备信息','monitor']];
 sections.forEach(([id,title],i)=>tab(s,title,24+i*222,56,210,'loliSettingsTab',id,m.settingsTab===id));
 const x=24,w=888;
 const row=(title,detail,y,action,value,payload)=>{card(s,x,y,w,50);label(s,title,x+18,y+3,470,24,16);label(s,detail,x+18,y+27,600,18,12,MUTED);label(s,value||'',x+w-190,y+8,170,34,15,palette.accent,'right');if(action!=='noop')s.hit(x,y,w,50,action,payload);};
 if(m.settingsTab==='general'){
  row('系统设置','网络、蓝牙、声音与显示',106,'loliSystemOpen','打开','wifi');
  row('动画效果','页面过渡与按钮反馈',160,'loliMotion',m.motion?'已开启':'已关闭');
  row('桌面方向','竖屏桌面、哔哩与小说',214,'loliOrientation',m.orientation==='portrait'?'竖屏':'横屏');
 }else if(m.settingsTab==='appearance'){
  label(s,'字体',x+4,104,100,28,15,MUTED);
  s.button('Noto Sans',x+112,104,200,40,'loliFont','modern',m.font==='modern');s.button('经典字体',x+324,104,200,40,'loliFont','classic',m.font==='classic');
  label(s,'强调色',x+4,160,100,28,15,MUTED);
  [['sage','月光灰'],['sand','暖砂'],['lilac','淡紫']].forEach(([id,title],i)=>{const sw=(w-136)/3,bx=x+112+i*(sw+12);card(s,bx,158,sw,58);s.rect(bx+18,175,24,24,ACCENTS[id],8);label(s,title,bx+58,166,140,42,15);if(id===m.accent)s.icon('check',bx+sw-36,179,16,ACCENTS[id]);s.hit(bx,158,sw,58,'loliAccent',id);});
  label(s,'中文清晰度优化适用于两套字体',x+112,230,720,26,14,MUTED);
 }else if(m.settingsTab==='account'){
  const state=m.member&&m.member.snapshot(),valid=!!m.session&&state&&state.status==='ready'&&Date.now()<state.validUntil;
  card(s,x,106,w,158);label(s,m.session?'账户已连接':'尚未连接账户',x+20,118,w-40,34,22);
  label(s,!m.session?'连接账户后查看会员权益':valid?(state.tier>0?'当前权益：'+String(state.plan||'会员').toUpperCase():'当前为普通账户'):'会员状态尚未确认',x+20,159,380,28,15,MUTED);
  label(s,'登录、充值和账户修改在原 LoliAPP 中完成',x+20,205,w-358,34,14,MUTED);
  s.button('管理账户',x+w-322,202,148,44,'loliAccount',null,true);s.button('刷新状态',x+w-160,202,140,44,'loliRefresh');
 }else{
  const sys=m.system||{},storage=sys.storage||{},ram=sys.ram||{};
  row('设备存储',storage.total?'已使用 '+(storage.used||'—')+' / '+storage.total:'暂未获取设备信息',106,'noop','');
  row('运行内存',ram.total?'已使用 '+(ram.used||'—')+' / '+ram.total:'暂未获取设备信息',160,'noop','');
  card(s,x,214,624,50);label(s,'软件更新 · '+(m.updater?m.updater.current:''),x+18,217,360,24,16);label(s,m.updater?m.updater.message:'检查更新',x+18,241,584,18,12,MUTED);s.hit(x,214,624,50,'loliUpdate');
  s.button(m.updater&&m.updater.enabled?'自动下载：开':'自动下载：关',x+636,214,252,50,'loliAutoUpdate');
 }
}
function drawToast(s,v){s.group('loli-toast',v._toast||'',()=>{if(v._toast){const w=Math.min(416,s.w-32),x=(s.w-w)/2,y=s.h-76;card(s,x,y,w,44);label(s,v._toast,x+12,y+6,w-24,32,14,INK,'center');}});}
export function loliScene(v){
 if(v._loli.unlocked&&['files','gallery'].includes(v._loli.page))return storageScene(v);
 if(v._loli.unlocked&&v._loli.page==='system')return systemSettingsScene(v);
 if(v._loli.unlocked&&v._loli.orientation==='portrait'&&v._loli.page==='settings')return portraitSettings(v);
 const m=v._loli,page=m.page,isHome=m.unlocked&&(page==='desktop'||page==='apps'),g=homeLayout(m),s=new Scene(isHome?g.w:936,isHome?g.h:280);s.portrait=isHome&&g.portrait;
 s.rect(0,0,s.w,s.h,'#151515');
 if(!m.unlocked){s.group('loli-page','locked-calculator',()=>calculator(s,m,true));drawToast(s,v);return s;}
 if(page==='desktop'||page==='apps'){s.group('loli-page',page+':'+m.orientation,()=>phoneHome(s,v,page==='apps'));}else{
 wallpaper(s,true);
 const titles={desktop:'LoliAPP',apps:'全部应用',notifications:'消息中心',media:'播控中心',calculator:'计算器',settings:'设置',files:'文件管理',notes:'备忘录'};
 header(s);s.iconButton('chevron',24,8,'loliPage','desktop');
 label(s,titles[page]||'LoliAPP',72,10,220,28,20);
 if(page==='files'){
  label(s,m.fileQuery?m.path+' · '+m.fileQuery:m.path,208,10,564,28,14,MUTED);
  s.iconButton('chevron',792,8,'loliParent');s.iconButton('search',836,8,'loliFileSearch',null,!!m.fileQuery);s.iconButton('refresh',880,8,'loliFilesRefresh');
 }else{
  label(s,m.clock,784,10,80,28,15,MUTED,'right');
  if(page==='notes')s.iconButton('edit',880,8,'loliNote');
  else if(page==='notifications'||page==='media')s.iconButton('refresh',880,8,'loliRefresh');
 }
 s.group('loli-page',page+(page==='settings'?':'+m.settingsTab:''),()=>{
  if(page==='notifications'){
   card(s,24,64,240,200);label(s,m.clock,44,88,200,52,46);label(s,m.date,44,144,200,28,16,MUTED);label(s,'消息来自当前 QQ 会话缓存',44,216,200,24,13,MUTED);
   const entries=(v.chatList||[]).filter(c=>c.unread>0);m.scrollMax=Math.max(0,entries.length*54-200);m.offset=Math.min(m.offset,m.scrollMax);
   s.withClip([280,64,632,200],()=>{for(let i=Math.floor(m.offset/54);i<Math.min(entries.length,Math.floor(m.offset/54)+5);i++){const c=entries[i],y=64+i*54-m.offset;s.rect(280,y,632,48,'#242424',12);s.icon('chat',296,y+14,20,MUTED);label(s,c.name||c.id,328,y+2,504,22,15);label(s,c.lastMsg||'打开查看消息',328,y+24,504,20,12,MUTED);label(s,String(Math.min(c.unread,99)),864,y+12,40,24,13,INK,'right');s.hit(280,y,632,48,'loliChat',c);}});
   if(!entries.length)empty(s,'暂时没有未读消息','新消息会显示在这里',280,632);
  }else if(page==='media'){
   card(s,24,64,240,200);s.rect(76,96,136,136,'#303030',18);s.icon('music',116,136,56,INK);
   label(s,'播控中心',288,74,600,36,27);label(s,'媒体播放由原 LoliAPP 提供',288,122,600,28,16,MUTED);label(s,'打开音乐后，可在原版使用连续播放、歌词和歌单。',288,158,600,28,14,MUTED);
   const music=m.available().find(a=>a.id==='music');if(music)s.button('打开音乐',288,204,160,36,'loliApp',music,true);else s.button('账户与会员',288,204,160,36,'loliHost','tools_settings',true);
  }else if(page==='calculator'){
   calculator(s,m);
  }else if(page==='files'){
   const files=m.visibleFiles();m.scrollMax=Math.max(0,files.length*50-200);m.fileOffset=Math.min(m.fileOffset,m.scrollMax);
   s.withClip([24,64,888,200],()=>{for(let i=Math.floor(m.fileOffset/50);i<Math.min(files.length,Math.floor(m.fileOffset/50)+6);i++){const f=files[i],y=64+i*50-m.fileOffset;card(s,24,y,888,46);s.icon(f.isDir||f.is_dir?'folder':'file',38,y+14,18,MUTED);label(s,f.name,72,y,684,46,16);label(s,f.size||'',772,y,128,46,14,MUTED,'right');s.hit(24,y,888,46,'loliFile',f);}});
   if(!files.length)empty(s,m.fileQuery?'没有匹配的文件':m.fileError||'这个文件夹是空的',m.fileQuery?'换个名称搜索':'点击右上角刷新',24,888);
  }else if(page==='notes'){
   card(s,24,64,888,200);s.text(m.note||'轻触这里，写下想记住的事情…',44,80,848,168,18,m.note?INK:MUTED,{wrap:true,lineHeight:26});s.hit(24,64,888,200,'loliNote');
  }else if(page==='settings'){
   settings(s,m);
  }
 });
 }
 s.group('overlay',m.dialog,()=>{if(!m.dialog)return;
  s.hit(0,0,s.w,s.h,'loliClose');s.rect(0,0,s.w,s.h,'#00000080');const dialogW=Math.min(720,s.w-32),dialogH=Math.min(248,s.h-32),dialogX=(s.w-dialogW)/2,dialogY=(s.h-dialogH)/2;s.glass(dialogX,dialogY,dialogW,dialogH,16,'#252525ee');s.hit(dialogX,dialogY,dialogW,dialogH,'noop');label(s,m.previewTitle||m.selection&&m.selection.name||'文件',dialogX+24,dialogY+12,dialogW-96,32,18);s.iconButton('close',dialogX+dialogW-56,dialogY+12,'loliClose');s.rect(dialogX+24,dialogY+56,dialogW-48,1,'#ffffff12');
  if(m.dialog==='file'){label(s,m.selection.size||'',132,88,672,28,14,MUTED);s.button('预览',132,140,216,40,'loliPreview',null,true);s.button('在原版中处理',360,140,216,40,'loliOpenFile');s.button('取消',588,140,216,40,'loliClose');}
  if(m.dialog==='image')s.image(m.preview,132,84,672,164);
  if(m.dialog==='text')s.text(m.preview,132,84,672,164,16,INK,{wrap:true,lineHeight:23});
 });
 drawToast(s,v);
 return s;
}

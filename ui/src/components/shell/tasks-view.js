import {themeColor,uiColors} from '../theme';
import {Scene} from '../scene';
import {appIcon,phoneHome} from './home';
const taskCard = themeColor('#09090b','#ffffff');
const titles={assis:'笔上 AI',rccws:'CC 远程',gallery:'图库',system:'系统设置',bilibili:'哔哩',chaty:'Chaty',music:'音乐',novel:'小说',shop:'应用商店',timetable:'课程表',tools:'工具箱',camera:'相机',gallery:'相册',settings:'设置',files:'文件管理',notes:'备忘录',calculator:'计算器',notifications:'消息中心',media:'播控中心',qq:'笔上 QQ'};
const icons={assis:'spark',rccws:'monitor',gallery:'image',system:'settings',bilibili:'video',chaty:'chat',music:'music',novel:'book',shop:'shop',timetable:'calendar',tools:'grid',camera:'camera',gallery:'image',settings:'settings',files:'folder',notes:'note',calculator:'calculator',notifications:'chat',media:'music',qq:'chat'};
export function taskMeta(page){return {title:titles[page]||page,icon:icons[page]||'grid'};}
function thumbnail(s,task,x,y,w,h){
 s.rect(x,y,w,h,uiColors.background,10);
 if(task.snapshot){s.image(task.snapshot,x,y,w,h);}
 else{
  const path=appIcon(task.app&&task.app.id||task.id);
  if(path)s.image(path,x+w/2-22,y+h/2-22,44,44,12);else s.icon(task.icon||'grid',x+w/2-18,y+h/2-18,36,'#b7c9bc');
 }
}
export function gestureBar(s,overview=false){
 s.rect(s.w/2-40,s.h-6,80,3,s.light?'#00000066':'#ffffff88',2);
 s.hit(s.w/2-62,s.h-12,124,12,overview?'tasksClose':'tasksOpen');
}
function desktopBlurProgress(glass,now){
 if(!glass)return 0;
 if(glass.settleAt==null)return glass.progress;
 const elapsed=Math.min(1,Math.max(0,(now-glass.settleAt)/180));
 const remaining=(1-elapsed)**2;
 return glass.commit?1-(1-glass.progress)*remaining:glass.progress*remaining;
}
function drawDesktopBlur(scene,progress){
 if(progress<=0)return;
 scene.add('blur',0,0,scene.w,scene.h,{strength:16*progress,opacity:Math.min(1,progress*3)});
}
export function drawDesktopGlass(scene,glass,now){
 if(!glass.commit)drawDesktopBlur(scene,desktopBlurProgress(glass,now));
 return glass.settleAt!=null&&now-glass.settleAt>=180;
}
function tasksBackdrop(scene,v){
 if(v._workspace==='loli'&&['desktop','apps'].includes(v._loli?.page)){
  const desktop=new Scene(scene.w,scene.h);
  phoneHome(desktop,v);
  scene.commands.push(...desktop.commands);
  const glass=v._desktopGlass,now=Date.now();
  drawDesktopBlur(scene,glass?desktopBlurProgress(glass,now):1);
  const fade=glass?.settleAt!=null?Math.min(1,Math.max(0,(now-glass.settleAt)/180)):1;
  if(fade>0)scene.rect(0,0,scene.w,scene.h,'#080a10'+Math.round(64*fade).toString(16).padStart(2,'0'));
 }else{
  scene.rect(0,0,scene.w,scene.h,scene.light?'#e0e4ed':scene.portrait?'#24262e':'#555557');
  if(!scene.portrait)scene.rect(0,216,936,64,scene.light?'#d1d7e3':'#454547');
 }
}
// The foreground retains the screen aspect ratio; neighbours recede behind it.
// Paint back to front so the hit order matches the visible card order.
export function tasksScene(v){
 if(v._loli&&v._loli.orientation==='portrait')return portraitTasks(v);
 const s=new Scene(936,280),tasks=v._tasks;
 tasksBackdrop(s,v);
 s.group('loli-page','tasks',()=>{
  s.iconButton('chevron',16,12,'tasksClose');
  s.iconButton('grid',888,12,'tasksHome');
  const position=tasks.offset/180;
  const cards=tasks.items.map((task,i)=>({task,i,d:i-position})).filter(c=>Math.abs(c.d)<2.2)
   .sort((a,b)=>Math.abs(b.d)-Math.abs(a.d)||b.i-a.i);
  s.withClip([64,8,808,220],()=>{
   for(const {task,i,d} of cards){
    const distance=Math.abs(d),scale=1-Math.min(distance,2)*0.13;
    const w=600*scale,h=212*scale;
    const x=468-w/2+d*146,y=14+Math.min(distance,2)*5;
    s.rect(x-3,y-3,w+6,h+6,uiColors.raised,23);
    s.rect(x-1,y+4,w+2,h+2,uiColors.raised,22);
    s.rect(x,y,w,h,taskCard,21);
    const path=appIcon(task.app&&task.app.id||task.id);
    if(path)s.image(path,x+15*scale,y+5*scale,22*scale,22*scale,6);
    else s.icon(task.icon||'grid',x+16*scale,y+6*scale,20*scale,uiColors.ink);
    s.text(task.title,x+46*scale,y+4*scale,w-100*scale,24*scale,15*scale,uiColors.ink,{valign:'center'});
    // The full 936 x 280 preview fits, without cropping or stretching.
    const pw=w-24*scale,ph=pw*280/936;
    thumbnail(s,task,x+12*scale,y+32*scale,pw,ph);
    if(distance>0.05)s.rect(x,y,w,h,'#000000'+Math.round(Math.min(distance,2)*38).toString(16).padStart(2,'0'),21);
    s.hit(x,y,w,h,'taskSelect',task.id);
    if(distance<0.55){
     s.icon('close',x+w-33,y+8,16,uiColors.muted);
     s.hit(x+w-44,y+1,40,34,'taskRemove',task.id);
    }
   }
  });
  if(tasks.items.length){
   s.rect(384,234,168,32,uiColors.surface,16);
   s.icon('close',403,242,16,uiColors.ink);
   s.text('全部清除',429,234,104,32,17,uiColors.ink,{valign:'center'});
   s.hit(384,232,168,36,'tasksClear');
   s.text((Math.min(tasks.items.length,Math.round(position)+1))+' / '+tasks.items.length,786,239,70,22,12,uiColors.muted,{align:'right',valign:'center'});
  }else{
   s.icon('grid',448,92,40,uiColors.muted);
   s.text('暂无最近任务',240,146,456,32,18,uiColors.ink,{align:'center',valign:'center'});
  }
 });
 gestureBar(s,true);return s;
}

function portraitTasks(v){
 const s=new Scene(280,936),tasks=v._tasks;s.portrait=true;tasksBackdrop(s,v);
 s.iconButton('chevron',12,14,'tasksClose');s.text('最近任务',62,14,148,34,20,uiColors.ink,{valign:'center'});s.iconButton('home',236,14,'tasksHome');
 s.group('loli-page','portrait-tasks',()=>{
 s.withClip([12,82,256,786],()=>{
 const offset=tasks.portraitOffset||0;
 for(let i=0;i<tasks.items.length;i++){
  const task=tasks.items[i],x=12+(i%2)*132,y=82+Math.floor(i/2)*404-offset;if(y+380<82||y>868)continue;
  s.rect(x,y,124,380,taskCard,18);const icon=appIcon(task.app&&task.app.id||task.id);if(icon)s.image(icon,x+9,y+10,20,20,6);else s.icon(task.icon||'grid',x+10,y+11,18,uiColors.ink);
  s.text(task.title,x+35,y+7,64,27,12,uiColors.ink,{valign:'center'});
  thumbnail(s,task,x+7,y+42,110,328);s.hit(x,y,124,380,'taskSelect',task.id);
  s.icon('close',x+104,y+16,12,uiColors.muted);s.hit(x+94,y+3,30,34,'taskRemove',task.id);
 }
 });
 if(!tasks.items.length){s.icon('grid',120,350,40,uiColors.muted);s.text('暂无最近任务',20,412,240,40,18,uiColors.muted,{align:'center',valign:'center'});}
 else{s.rect(58,880,164,36,uiColors.surface,18);s.icon('close',78,890,16,uiColors.ink);s.text('全部清除',105,882,108,32,16,uiColors.ink,{valign:'center'});s.hit(58,874,164,44,'tasksClear');}
 });gestureBar(s,true);return s;
}

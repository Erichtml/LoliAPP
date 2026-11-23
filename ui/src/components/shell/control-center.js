import {themeColor,uiColors} from '../theme';
import {toast as sharedToast} from '../feedback';
import {Scene} from '../scene';
const ink=uiColors.ink,muted=uiColors.muted;
const shadeBase=themeColor('#222630','#e1e6ef');
const shadeOverlay=themeColor('#161923cd','#f5f7fbdc');
const tileBackground=themeColor('#ffffff14','#323f5514');
const text=(s,t,x,y,w,h=28,size=16,color=ink)=>s.text(t||'',x,y,w,h,size,color,{valign:'center'});
function tile(s,icon,title,detail,x,y,w,h,color,action,payload){s.rect(x,y,w,h,color||tileBackground,22);s.icon(icon,x+16,y+16,24,color?'#19232a':ink);text(s,title,x+16,y+52,w-26,28,16,color?'#19232a':ink);if(detail)text(s,detail,x+16,y+80,w-26,24,11,color?'#34434b':muted);s.hit(x,y,w,h,action,payload);}
function slider(s,key,value,x,y,w,h,vertical,icon,label){
 s.rect(x,y,w,h,tileBackground,24);const fill=vertical?h*value:w*value;s.rect(x,vertical?y+h-fill:y,vertical?w:fill,vertical?fill:h,key==='brightness'?'#f1ede6':'#c1b8e7',24);s.icon(icon,x+16,vertical?y+h-44:y+(h-24)/2,24,'#34323e');
 s.text(Math.round(value*100)+'%',vertical?x+16:x+w-72,vertical?y+14:y+(h-26)/2,vertical?w-24:60,26,14,vertical&&value<.84?muted:'#292933',{valign:'center',align:vertical?'left':'right'});
 s.hit(x,y,w,h,'controlSlider',{key,x,y,w,h,vertical});text(s,label,x,y+h+8,w,22,12,muted);
}
export function controlScene(v){
 const m=v._loli,portrait=!!v._controlPortrait,s=new Scene(portrait?280:936,portrait?936:280);s.portrait=portrait;
 s.rect(0,0,s.w,s.h,shadeBase);if(v._controlSnapshot)s.image(v._controlSnapshot,0,0,s.w,s.h);s.rect(0,0,s.w,s.h,shadeOverlay);s.hit(0,0,s.w,s.h,'noop');
 const c=v._controls||{brightness:m.brightness||1,volume:.5};
 s.group('loli-page',v._controlOpen?'open':'closed',()=>{
 if(portrait){
  text(s,m.clock,20,48,228,66,52);text(s,m.date,23,118,224,24,13);s.iconButton('close',234,22,'controlClose');s.button('通知',18,18,64,30,'controlTab','notifications');
  tile(s,'wifi','无线网络','查看与连接网络',12,174,124,118,'#9cdbd1','controlHost');tile(s,'bluetooth','蓝牙','设备与连接',144,174,124,118,'#c4b2ef','controlBluetooth');
  const short=[['rotate',m.orientation==='portrait'?'横屏':'竖屏',m.orientation==='portrait','controlOrientation'],['settings','设置',false,'controlSettings'],['camera','截屏',false,'controlCapture'],['grid','桌面',false,'controlHome']];
  short.forEach(([i,t,on,a],n)=>{const x=14+n*66;s.rect(x,314,54,54,on?'#e9e8ed':tileBackground,18);s.icon(i,x+15,329,24,on?'#303039':ink);text(s,t,x-2,374,60,24,12,muted);s.hit(x-2,308,60,90,a);});
  slider(s,'brightness',c.brightness,12,418,124,168,true,'sun','应用亮度');slider(s,'volume',c.volume,144,418,124,168,true,'volume',c.volumeLoading?'读取音量…':c.volumeAvailable===false?'音量不可用':'系统音量');
  s.rect(12,648,256,120,tileBackground,22);s.icon('music',30,670,28,ink);text(s,'音乐',74,665,164,30,19);text(s,'打开音乐与播放队列',74,701,164,26,12,muted);s.hit(12,648,256,120,'controlMusic');s.icon('play',220,686,22,ink);
  text(s,'控制中心',22,822,236,32,14,muted);text(s,'向上轻扫收起',22,855,236,24,12,muted);
 }else{
  text(s,m.clock,24,12,136,46,34);text(s,'控制中心',168,22,260,28,16,muted);s.iconButton('close',882,14,'controlClose');s.button('通知',752,17,106,32,'controlTab','notifications');
  tile(s,'wifi','无线网络','查看与连接网络',24,76,184,118,'#9cdbd1','controlHost');tile(s,'bluetooth','蓝牙','设备与连接',220,76,184,118,'#c4b2ef','controlBluetooth');
  slider(s,'brightness',c.brightness,422,76,218,52,false,'sun','应用亮度');slider(s,'volume',c.volume,422,164,218,52,false,'volume',c.volumeLoading?'读取音量…':c.volumeAvailable===false?'音量不可用':'系统音量');
  [['rotate',m.orientation==='portrait'?'横屏':'竖屏','controlOrientation'],['settings','设置','controlSettings'],['camera','截屏','controlCapture'],['grid','桌面','controlHome']].forEach(([i,t,a],n)=>{const x=666+(n%2)*124,y=76+Math.floor(n/2)*80;s.rect(x,y,112,66,tileBackground,20);s.icon(i,x+16,y+21,22,ink);text(s,t,x+46,y+17,62,32,14);s.hit(x,y,112,66,a);});
  text(s,'向上轻扫收起',24,224,340,26,12,muted);
 }
 });
 sharedToast(s,v._toast);
 s.rect(s.w/2-36,s.h-10,72,3,muted,2);return s;
}
export function sliderValue(hit,point){const r=hit.payload;return Math.max(r.key==='brightness'?.25:0,Math.min(1,r.vertical?1-(point.y-r.y)/r.h:(point.x-r.x)/r.w));}

import {Scene} from './scene';
import {themeColor} from './theme';

const optionsBg = themeColor('#15171c', '#f4f5f8');
const optionsInk = themeColor('#eeeeee', '#242832');
const optionsHint = themeColor('#c5cad4', '#5d6573');
const optionsError = themeColor('#e7aaa3', '#993a36');
const optionsCard = themeColor('#292d36', '#ffffff');

export function optionsScene(v,p,id){const portrait=v._loli.orientation==='portrait',s=new Scene(portrait?280:936,portrait?936:280),w=s.w,h=s.h;s.portrait=portrait;s.rect(0,0,w,h,optionsBg);s.blockInput();const action=(method,...args)=>({method,args});s.iconButton('chevron',12,10,'portAction',action('localOptionsClose'));s.text('应用选项',58,8,w-120,36,20,optionsInk,{valign:'center'});
 if(p.showLoginModal){const size=portrait?224:180,x=portrait?(w-size)/2:26,y=portrait?110:60;let qr=String(p.qrcodeBase64||'');if(qr&&!qr.startsWith('data:'))qr='data:image/png;base64,'+qr;const path=qr&&v.canvasImage(qr);s.rect(x-6,y-6,size+12,size+12,'#ffffff',6);if(path)s.image(path,x,y,size,size);s.text(p.loginStatusText||'正在获取二维码…',portrait?16:240,portrait?360:72,portrait?w-32:w-264,68,16,optionsHint,{wrap:true,lineHeight:24});s.button('刷新二维码',portrait?16:240,portrait?450:162,portrait?w-32:210,38,'portAction',action('initLogin'));return s;}
 const entries=[['账户与会员','localAccount'],['刷新本页','localOptionsRefresh']];
 if(id==='music')entries.push([p.isLoggedIn?'QQ 音乐：退出登录':'QQ 音乐：扫码登录','localMusicLogin'],['本地音乐','localMusicLocal'],['下载当前歌曲','downloadCurrentSong'],['循环播放模式','mediaCommand',{action:'toggle_mode'}],['播放倍速','mediaCommand',{action:'cycle_speed'}]);
 if(id==='novel')entries.push(['书架','localNovelShelf'],['听书倍速','mediaCommand',{action:'cycle_speed'}]);
 const cols=portrait?1:3,cw=(w-32-(cols-1)*10)/cols,step=portrait?62:62,top=64;entries.forEach(([title,method,payload],i)=>s.button(title,16+(i%cols)*(cw+10),top+Math.floor(i/cols)*step,cw,48,'portAction',action(method,...(payload?[payload]:[]))));
 if(p._labError)s.text(p._labError,16,h-80,w-32,64,14,optionsError,{wrap:true,lineHeight:22});
 if(p.showLogoutModal){s.rect(0,0,w,h,'#000000aa');s.blockInput();const bw=Math.min(w-24,520),x=(w-bw)/2,y=(h-180)/2;s.rect(x,y,bw,180,optionsCard,16);s.text('确认退出 QQ 音乐登录？',x+16,y+16,bw-32,50,18,optionsInk,{wrap:true});s.button('取消',x+16,y+112,(bw-40)/2,40,'portAction',action('localMusicLogoutCancel'));s.button('确认退出',x+24+(bw-40)/2,y+112,(bw-40)/2,40,'portAction',action('logout'));}return s;}

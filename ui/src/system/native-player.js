import {uiColors,themeColor} from '../components/theme';
import {Scene,sceneViewport,projectBounds} from '../components/scene';
const valid=url=>/^(https?:\/\/|file:\/\/|\/userdisk\/|\/storage\/|\/sdcard\/)/i.test(url);
const playerFrame=portrait=>portrait?[0,64,280,680]:[0,44,936,168];
export function videoViewport(width,height,portrait=false,frame=playerFrame(portrait)){
 const viewport=portrait?sceneViewport(280,936,height,width,true):sceneViewport(936,280,width,height);
 const [x,y,w,h]=projectBounds(viewport,...frame);
 return portrait?{x:height-x-w,y:width-y-h,w,h}:{x:y,y:width-x-w,w:h,h:w};
}
const time=ms=>{const s=Math.floor(Math.max(0,ms)/1000);return Math.floor(s/60)+':'+String(s%60).padStart(2,'0');};
// Video owns decoding and the hardware surface; this module owns all UI and lifecycle.
export class NativePlayer {
 constructor(video,changed){this.video=video;this.changed=changed;this.active=false;this.covered=false;}
 open(url,title,width,height,portrait=false,frame=null){
  if(!valid(url))throw new Error('视频地址无效');
  this.close();this.restorePlayback=null;this.portrait=portrait;this.frame=frame;this.rate=1;this.active=true;this.url=url;this.title=title||'视频';this.position=0;this.duration=0;this.paused=false;this.error='';this.loading=true;this.started=Date.now();this.pollAt=0;
  try{if(!this.video||typeof this.video.play!=='function')throw new Error('设备未提供原生视频接口');
   // Host cfg dimensions only. Reserve header and transport areas in landscape coordinates.
   this.width=width;this.height=height;
   const rect=videoViewport(width,height,portrait,frame||playerFrame(portrait));
   let path=url;if(/^https?:\/\//i.test(url)&&!/^https?:\/\/(127\.0\.0\.1|localhost)(:|\/)/i.test(url)&&typeof this.video.getProxyUrl==='function'){const bili=/\.(bilivideo\.com|bilivideo\.cn|bilibili\.com)([:/])/i.test(url);path=bili?this.video.getProxyUrl(url,'https://www.bilibili.com','Mozilla/5.0','https://www.bilibili.com'):this.video.getProxyUrl(url);if(!path)throw new Error('视频代理初始化失败');}
   const ok=this.video.play(path,rect.x,rect.y,rect.w,rect.h,true,portrait?180:270);
   if(ok===false)throw new Error('视频启动失败');
   if(this.covered)this.video.pause();
  }catch(e){this.fail(e.message||String(e));}this.changed();
 }
 rotate(portrait,frame=null){
  if(!this.active||this.portrait===portrait)return;
  const previous=this.restorePlayback||{position:this.position,paused:this.paused,rate:this.rate};
  this.open(this.url,this.title,this.width,this.height,portrait,frame);
  if(!this.error)this.restorePlayback=previous;
 }
 fail(message){this.error=message;this.loading=false;this.release();}
 release(){if(!this.video)return;try{this.video.stop();}catch(e){}try{this.video.release();}catch(e){}}
 close(){if(!this.active)return;this.active=false;this.release();this.changed();}
 setCovered(covered){if(this.covered===covered)return;this.covered=covered;if(!this.active||this.error||this.paused)return;
  try{if(covered)this.video.pause();else{this.video.resume();this.started=Date.now();this.pollAt=0;}}catch(e){this.fail(e.message||String(e));}this.changed();
 }
 tick(now){if(!this.active||this.error||this.covered||now<this.pollAt)return;this.pollAt=now+500;
  try{const info=this.video.getInfo()||{};this.position=Math.max(0,Number(info.position)||0);this.duration=Math.max(0,Number(info.duration)||0);
   if(this.position>0||this.duration>0)this.loading=false;
   if(!this.loading&&this.restorePlayback){
    const {position,rate,paused}=this.restorePlayback;
    this.restorePlayback=null;
    if(position>0&&this.duration>0)this.video.seek(Math.min(position,this.duration));
    if(rate!==1)this.action('rate',rate);
    if(paused)this.action('toggle');
   }
   const state=this.video.getState();if(state&&state.hasError)throw new Error(state.error||'视频解码或网络异常');
   if(this.loading&&now-this.started>20000)throw new Error('视频加载超时，请检查网络后重试');
  }catch(e){this.fail(e.message||String(e));}this.changed();
 }
 action(method,value){if(!this.active)return;
  try{if(method==='close')this.close();else if(method==='retry')this.open(this.url,this.title,this.width,this.height,this.portrait,this.frame);
   else if(!this.error&&!this.covered&&!this.loading&&method==='rate'&&[1,1.25,1.5,2].includes(value)&&this.video.setPlaybackRate?.(value)===true)this.rate=value;
   else if(!this.error&&!this.covered&&method==='toggle'){if(this.paused){this.video.resume();this.started=Date.now();}else this.video.pause();this.paused=!this.paused;}
   else if(!this.error&&method==='seek'&&this.duration>0){this.video.seek(Math.round(this.duration*Math.max(0,Math.min(1,value))));}
  }catch(e){this.fail(e.message||String(e));}this.changed();
 }
}
const playerBackground = themeColor('#09090b','#f4f5f8');
const playerTrack = themeColor('#333339','#d4d8e1');
export function nativePlayerScene(player){
 if(player.portrait){
  const s=new Scene(280,936);s.portrait=true;s.rect(0,0,s.w,s.h,playerBackground);
  if(!player.error)s.add('videoHole',...playerFrame(true),{});
  const action=(method,value)=>({method:'nativeVideo',args:[method,value]});
  s.iconButton('chevron',12,12,'portAction',action('close'));
  s.text(player.title,58,10,208,42,16,uiColors.ink,{valign:'center'});
  if(player.error){s.text(player.error,12,310,256,88,16,uiColors.danger,{wrap:true,align:'center'});s.button('重试',72,418,136,40,'portAction',action('retry'));}
  else if(player.loading)s.text('正在加载视频…',12,344,256,44,16,uiColors.muted,{align:'center'});
  s.rect(16,778,248,4,playerTrack,2);
  s.rect(16,778,248*(player.duration?Math.min(1,player.position/player.duration):0),4,uiColors.ink,2);
  for(let i=0;i<31;i++)s.hit(16+i*8,762,8,36,'portAction',action('seek',(i+.5)/31));
  s.iconButton(player.paused?'play':'pause',14,800,'portAction',action('toggle'));
  s.text(time(player.position)+' / '+time(player.duration),64,806,200,32,14,uiColors.muted,{valign:'center'});
  return s;
 }
 const s=new Scene(936,280);s.rect(0,0,936,280,playerBackground);
 if(!player.error)s.add('videoHole',0,44,936,168,{});
 const hit=(x,y,w,h,method,value)=>s.hit(x,y,w,h,'portAction',{method:'nativeVideo',args:[method,value]});
 s.icon('chevron',14,12,22,uiColors.ink);hit(0,0,48,42,'close');
 s.text(player.title,52,6,864,32,17,uiColors.ink,{valign:'center'});
 if(player.error){s.text(player.error,100,86,736,48,17,uiColors.danger,{align:'center',valign:'center'});s.button('重试',398,148,140,40,'portAction',{method:'nativeVideo',args:['retry']});}
 else if(player.loading)s.text('正在加载视频…',100,104,736,40,16,uiColors.muted,{align:'center',valign:'center'});
 s.rect(18,218,900,3,playerTrack,1);s.rect(18,218,900*(player.duration?Math.min(1,player.position/player.duration):0),3,uiColors.ink,1);
 // Generous discrete seek targets keep interaction independent of the host touch implementation.
 for(let i=0;i<60;i++)hit(18+i*15,208,15,24,'seek',(i+.5)/60);
 s.icon(player.paused?'play':'pause',24,239,22,uiColors.ink);hit(8,232,58,38,'toggle');
 s.text(time(player.position)+' / '+time(player.duration),78,234,740,30,14,uiColors.muted,{valign:'center'});
 return s;
}

import {Scene} from '../framework/scene';
const valid=url=>/^(https?:\/\/|file:\/\/|\/userdisk\/|\/storage\/|\/sdcard\/)/i.test(url);
export function videoViewport(width,height){const scale=Math.min(width/936,height/280),ox=(width-936*scale)/2,oy=(height-280*scale)/2;const left=Math.round(ox),right=Math.round(ox+936*scale),top=Math.round(oy+44*scale),bottom=Math.round(oy+212*scale);return {x:top,y:width-right,w:bottom-top,h:right-left};}
const time=ms=>{const s=Math.floor(Math.max(0,ms)/1000);return Math.floor(s/60)+':'+String(s%60).padStart(2,'0');};
// Video owns decoding and the hardware surface; this module owns all UI and lifecycle.
export class NativePlayer {
 constructor(video,changed){this.video=video;this.changed=changed;this.active=false;}
 open(url,title,width,height,portrait=false){
  if(!valid(url))throw new Error('视频地址无效');
  this.close();this.portrait=portrait;this.active=true;this.url=url;this.title=title||'视频';this.position=0;this.duration=0;this.paused=false;this.error='';this.loading=true;this.started=Date.now();this.pollAt=0;
  try{if(!this.video||typeof this.video.play!=='function')throw new Error('设备未提供原生视频接口');
   // Host cfg dimensions only. Reserve header and transport areas in landscape coordinates.
   this.width=width;this.height=height;
   const scale=Math.min(height/280,width/936),left=Math.round((height-280*scale)/2),top=Math.round((width-936*scale)/2+64*scale),right=Math.round((height-280*scale)/2+280*scale),bottom=Math.round((width-936*scale)/2+744*scale);
   const rect=portrait?{x:height-right,y:width-bottom,w:right-left,h:bottom-top}:videoViewport(width,height);
   let path=url;if(/^https?:\/\//i.test(url)&&!/^https?:\/\/(127\.0\.0\.1|localhost)(:|\/)/i.test(url)&&typeof this.video.getProxyUrl==='function'){const bili=/\.(bilivideo\.com|bilivideo\.cn|bilibili\.com)([:/])/i.test(url);path=bili?this.video.getProxyUrl(url,'https://www.bilibili.com','Mozilla/5.0','https://www.bilibili.com'):this.video.getProxyUrl(url);if(!path)throw new Error('视频代理初始化失败');}
   const ok=this.video.play(path,rect.x,rect.y,rect.w,rect.h,true,portrait?180:270);
   if(ok===false)throw new Error('视频启动失败');
  }catch(e){this.fail(e.message||String(e));}this.changed();
 }
 fail(message){this.error=message;this.loading=false;this.release();}
 release(){if(!this.video)return;try{this.video.stop();}catch(e){}try{this.video.release();}catch(e){}}
 close(){if(!this.active)return;this.active=false;this.release();this.changed();}
 tick(now){if(!this.active||this.error||now<this.pollAt)return;this.pollAt=now+500;
  try{const info=this.video.getInfo()||{};this.position=Math.max(0,Number(info.position)||0);this.duration=Math.max(0,Number(info.duration)||0);
   if(this.position>0)this.loading=false;
   const state=this.video.getState();if(state&&state.hasError)throw new Error(state.error||'视频解码或网络异常');
   if(this.loading&&now-this.started>20000)throw new Error('视频加载超时，请检查网络后重试');
  }catch(e){this.fail(e.message||String(e));}this.changed();
 }
 action(method,value){if(!this.active)return;
  try{if(method==='close')this.close();else if(method==='retry')this.open(this.url,this.title,this.width,this.height,this.portrait);
   else if(!this.error&&method==='toggle'){if(this.paused){this.video.resume();this.started=Date.now();}else this.video.pause();this.paused=!this.paused;}
   else if(!this.error&&method==='seek'&&this.duration>0){this.video.seek(Math.round(this.duration*Math.max(0,Math.min(1,value))));}
  }catch(e){this.fail(e.message||String(e));}this.changed();
 }
}
export function nativePlayerScene(player){
 const s=new Scene(936,280);s.rect(0,0,936,280,'#09090b');
 if(!player.error)s.add('videoHole',0,44,936,168,{});
 const hit=(x,y,w,h,method,value)=>s.hit(x,y,w,h,'portAction',{method:'nativeVideo',args:[method,value]});
 s.icon('chevron',14,12,22,'#eeeeef');hit(0,0,48,42,'close');
 s.text(player.title,52,6,864,32,17,'#eeeeef',{valign:'center'});
 if(player.error){s.text(player.error,100,86,736,48,17,'#e9b5ae',{align:'center',valign:'center'});s.button('重试',398,148,140,40,'portAction',{method:'nativeVideo',args:['retry']});}
 else if(player.loading)s.text('正在加载视频…',100,104,736,40,16,'#a6a6af',{align:'center',valign:'center'});
 s.rect(18,218,900,3,'#333339',1);s.rect(18,218,900*(player.duration?Math.min(1,player.position/player.duration):0),3,'#eeeeef',1);
 // Generous discrete seek targets keep interaction independent of the host touch implementation.
 for(let i=0;i<60;i++)hit(18+i*15,208,15,24,'seek',(i+.5)/60);
 s.icon(player.paused?'play':'pause',24,239,22,'#eeeeef');hit(8,232,58,38,'toggle');
 s.text(time(player.position)+' / '+time(player.duration),78,234,740,30,14,'#a6a6af',{valign:'center'});
 return s;
}

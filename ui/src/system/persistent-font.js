import {createFontIO} from '../compat/device';
import {setInterval,clearInterval} from '../compat/falcon/runtime-timers';

export const FONT_SHA256='a3041811a78c361b1de50f953c805e0244951c21c5bd412f7232ef0d899af0da';
export const FONT_PATH='/userdisk/loli-frame-lab/fonts/NotoSansSC-UI-'+FONT_SHA256.slice(0,8)+'.ttf';
export const FONT_SIZE=17772300;
let sequence=0;
const FONT_URL='https://sq.loliyc.com/a/posc/frame-assets/noto-sans-sc-a3041811a78c361b.ttf';

export class PersistentFont {
 constructor(fetch,shell,onReady,io=createFontIO(shell,FONT_PATH,FONT_SIZE,FONT_SHA256)){this.fetch=fetch;this.io=io;this.onReady=onReady;this.handle=null;this.timer=null;this.closed=false;this.finished=false;this.verifying=false;this.ready=false;this.tempPath=FONT_PATH+'.tmp-'+Date.now()+'-'+(++sequence);}
 start(){
  if(this.closed||this.ready||this.handle||this.verifying||!this.fetch||!this.fetch.downloadFile||!this.io)return false;
  try{if(this.io.cached()){this.ready=true;return false;}}catch(e){}
  this.finished=false;this.startedAt=Date.now();
  try{this.io.prepare(this.tempPath);this.handle=this.fetch.downloadFile(FONT_URL,this.tempPath,{timeout:300});if(!this.handle||typeof this.handle.poll!=='function'){this.finish(false);return false;}this.timer=setInterval(()=>this.poll(),500);return true;}catch(e){this.finish(false);return false;}
 }
 poll(now=Date.now()){
  if(this.closed||this.finished||!this.handle)return;
  if(now-this.startedAt>310000){this.finish(false);return;}
  let events;try{events=this.handle.poll()||[];}catch(e){events=[{type:'error'}];}
  for(const event of events){if(event.type==='error'){this.finish(false);return;}if(event.type==='done'){this.finish(true);return;}}
 }
 finish(downloaded){
  if(this.finished)return;this.finished=true;if(this.timer){clearInterval(this.timer);this.timer=null;}
  const handle=this.handle;this.handle=null;
  if(!downloaded){try{handle?.abort?.();}catch(e){}try{this.io.remove(this.tempPath);}catch(e){}return;}
  this.verifying=true;
  const complete=ready=>{this.verifying=false;this.ready=ready;if(!this.closed&&this.ready&&this.onReady)this.onReady();};
  const failed=()=>{this.verifying=false;try{this.io.remove(this.tempPath);}catch(e){}};
  try{this.io.install(this.tempPath,complete,failed);}catch(e){failed();}
 }
 close(){this.closed=true;if(this.timer){clearInterval(this.timer);this.timer=null;}const handle=this.handle;this.handle=null;try{handle?.abort?.();}catch(e){}try{if(handle||this.verifying)this.io.remove(this.tempPath);}catch(e){}}
}

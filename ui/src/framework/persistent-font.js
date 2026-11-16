import {setInterval,clearInterval} from '../qq/res/runtime-timers';

export const FONT_SHA256='a3041811a78c361b1de50f953c805e0244951c21c5bd412f7232ef0d899af0da';
export const FONT_PATH='/userdisk/loli-frame-lab/fonts/NotoSansSC-UI-'+FONT_SHA256.slice(0,8)+'.ttf';
const TEMP_PATH=FONT_PATH+'.tmp';
const MARKER_PATH=FONT_PATH+'.sha256';
const FONT_URL='https://sq.loliyc.com/a/posc/frame-assets/noto-sans-sc-a3041811a78c361b.ttf';
const output=r=>String(r&&r.output||r||'');

export class PersistentFont {
 constructor(fetch,shell,onReady){this.fetch=fetch;this.shell=shell;this.onReady=onReady;this.handle=null;this.timer=null;this.closed=false;this.finished=false;}
 start(){
  if(this.closed||!this.fetch||!this.fetch.downloadFile||!this.shell||!this.shell.exec)return false;
  try{if(output(this.shell.exec('test -s '+FONT_PATH+' && grep -q '+FONT_SHA256+' '+MARKER_PATH+' && echo READY')).includes('READY'))return false;}catch(e){}
  try{this.shell.exec('mkdir -p /userdisk/loli-frame-lab/fonts; rm -f '+TEMP_PATH);this.handle=this.fetch.downloadFile(FONT_URL,TEMP_PATH,{timeout:300});if(!this.handle||typeof this.handle.poll!=='function')return false;this.timer=setInterval(()=>this.poll(),500);return true;}catch(e){return false;}
 }
 poll(){
  if(this.closed||this.finished||!this.handle)return;
  let events;try{events=this.handle.poll()||[];}catch(e){events=[{type:'error'}];}
  for(const event of events){if(event.type==='error'){this.finish(false);return;}if(event.type==='done'){this.finish(true);return;}}
 }
 finish(downloaded){
  if(this.finished)return;this.finished=true;if(this.timer){clearInterval(this.timer);this.timer=null;}
  if(!downloaded){try{this.shell.exec('rm -f '+TEMP_PATH);}catch(e){}return;}
  const command='actual=$(sha256sum '+TEMP_PATH+' 2>/dev/null | cut -d " " -f 1); if [ "$actual" = "'+FONT_SHA256+'" ]; then mv -f '+TEMP_PATH+' '+FONT_PATH+' && printf "%s\\n" "'+FONT_SHA256+'" > '+MARKER_PATH+' && echo READY; else rm -f '+TEMP_PATH+'; echo INVALID; fi';
  const complete=result=>{if(!this.closed&&output(result).includes('READY')&&this.onReady)this.onReady();};
  try{if(this.shell.execAsync)Promise.resolve(this.shell.execAsync(command)).then(complete,()=>{});else complete(this.shell.exec(command));}catch(e){}
 }
 close(){this.closed=true;if(this.timer){clearInterval(this.timer);this.timer=null;}}
}

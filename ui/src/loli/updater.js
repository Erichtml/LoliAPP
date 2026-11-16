import {SystemSettings,shellQuote as q} from '../framework/system-settings';
import {setTimeout,clearTimeout} from '../qq/res/runtime-timers';
export const APP_ID='8001687764241362';
export const UPDATE_URL='https://sq.loliyc.com/a/posc/apps/framelab-update.json';
const ROOT='/userdisk/loli-frame-lab/updates';
const CHECK_INTERVAL=6*60*60*1000;
export function compareVersions(a,b){
 const parse=s=>/^\d+\.\d+\.\d+$/.test(String(s))?String(s).split('.').map(Number):null;
 const x=parse(a),y=parse(b);if(!x||!y)throw Error('版本号无效');
 for(let i=0;i<3;i++)if(x[i]!==y[i])return x[i]>y[i]?1:-1;return 0;
}
export function validateUpdate(m,current){
 if(!m||m.appid!==APP_ID||compareVersions(m.version,current)<=0)return null;
 const expected='https://sq.loliyc.com/a/posc/apps/'+APP_ID+'.'+m.version.replace(/\./g,'_')+'.amr';
 if(m.url!==expected||!/^[a-f0-9]{64}$/.test(m.sha256)||!Number.isInteger(m.size)||m.size<1024||m.size>64*1024*1024)throw Error('更新清单校验失败');
 return {appid:APP_ID,version:m.version,url:m.url,sha256:m.sha256,size:m.size};
}
export function downloadScript(m){
 const file=ROOT+'/'+m.version+'.amr',part=file+'.part';
 // HTTPS must validate certificates. A corrupt/interrupted download never replaces
 // a verified package; state advances only after hash and size checks.
 const verify=p=>'test "$(wc -c < '+q(p)+')" -eq '+m.size+' && printf "%s  %s\\n" '+q(m.sha256)+' '+q(p)+' | sha256sum -c - >/dev/null';
 return 'set -e; mkdir -p '+q(ROOT)+'; if ! ( '+verify(file)+' ) 2>/dev/null; then '+
 'curl --fail --location --proto "=https" --proto-redir "=https" --connect-timeout 12 --max-time 150 --max-filesize '+m.size+' --output '+q(part)+' '+q(m.url)+'; '+verify(part)+'; mv -f '+q(part)+' '+q(file)+'; fi; printf VERIFIED';
}
export class AppUpdater {
 constructor(bridge,current,changed){this.current=current;this.bridge=bridge||{};this.changed=changed;this.io=new SystemSettings(this.bridge.Shell,()=>{});this.enabled=true;this.status='idle';this.message='检查更新';this.release=null;this.busy=false;this.disposed=false;this.hidden=false;this.timer=null;this.lastCheck=0;this.epoch=0;this.cancelFetch=null;
  try{const p=this.bridge.Dbase.read('lab_updater');this.enabled=!(p&&p.enabled===false);this.lastCheck=p&&Number(p.lastCheck)||0;if(!Number.isFinite(this.lastCheck)||this.lastCheck>Date.now())this.lastCheck=0;}catch(e){}
 }
 emit(status,message){if(this.disposed)return;this.status=status;this.message=message;this.changed();}
 save(){try{this.bridge.Dbase.write('lab_updater',{enabled:this.enabled,lastCheck:this.lastCheck});}catch(e){}}
 toggle(){this.enabled=!this.enabled;this.save();if(this.enabled)this.resume();else this.pause();this.changed();}
 resume(){this.hidden=false;if(this.disposed||!this.enabled||this.busy||this.timer||Date.now()-this.lastCheck<CHECK_INTERVAL)return;this.timer=setTimeout(()=>{this.timer=null;this.check();},5000);}
 pause(){this.hidden=true;if(this.timer)clearTimeout(this.timer);this.timer=null;
  // Download runs outside the render thread and may finish while hidden. No
  // recurring timer, polling or installation is scheduled in the background.
 }
 async fetchManifest(){
  const fetch=this.bridge.Fetch&&this.bridge.Fetch.fetch;
  if(typeof fetch!=='function')throw Error('网络模块尚未就绪');
  let timer;try{return await new Promise((resolve,reject)=>{
   let done=false;const finish=(error,value)=>{if(done)return;done=true;this.cancelFetch=null;clearTimeout(timer);error?reject(error):resolve(value);};
   this.cancelFetch=()=>finish(Error('更新检查已取消'));timer=setTimeout(()=>finish(Error('检查更新超时')),12000);
   Promise.resolve().then(()=>fetch.call(this.bridge.Fetch,UPDATE_URL+'?t='+Date.now(),{method:'GET',timeout:10})).then(async r=>{if(!r||!r.ok)throw Error('更新服务暂不可用');const raw=await r.text();if(String(raw).length>16384)throw Error('更新清单过大');return JSON.parse(raw);}).then(v=>finish(null,v),e=>finish(e));
  });}finally{clearTimeout(timer);}
 }
 async check(force=false){
  if(this.disposed||this.busy)return;if(!force&&(!this.enabled||Date.now()-this.lastCheck<CHECK_INTERVAL))return;
  this.busy=true;const epoch=this.epoch;this.emit('checking','正在检查更新…');
  try{const m=validateUpdate(await this.fetchManifest(),this.current);if(this.disposed||epoch!==this.epoch)return;this.lastCheck=Date.now();this.save();this.release=m;
   if(!m){this.emit('latest','已是最新版本 '+this.current);return;}
   this.emit('downloading','正在下载 '+m.version+'…');await this.io.run(downloadScript(m),165);
   if(!this.disposed&&epoch===this.epoch)this.emit('ready',m.version+' 已就绪，点击安装');
  }catch(e){if(!this.disposed&&epoch===this.epoch){this.lastCheck=Date.now()-CHECK_INTERVAL+15*60*1000;this.save();this.emit('error','更新失败，点击重试');}}
  finally{this.busy=false;if(!this.disposed)this.changed();}
 }
 async install(){
  if(this.disposed||this.busy||this.status!=='ready'||!this.release)return;
  this.busy=true;this.emit('installing','正在安装，完成后请重新打开');
  const m=this.release,file=ROOT+'/'+m.version+'.amr';
  try{const command='set -e; printf "%s  %s\\n" '+q(m.sha256)+' '+q(file)+' | sha256sum -c - >/dev/null; miniapp_cli install '+q(file);
   const log=ROOT+'/install.log';
   const out=await this.io.run('nohup sh -c '+q(command)+' > '+q(log)+' 2>&1 < /dev/null & pid=$!; wait "$pid"; code=$?; cat '+q(log)+'; exit "$code"',60);
   const ret=String(out).match(/\{[^\n]*"ret"\s*:\s*(-?\d+)[^\n]*\}/);if(!ret||Number(ret[1])!==0)throw Error('安装未成功');this.emit('installed','更新完成，请重新打开计算器');
  }catch(e){if(!this.disposed)this.emit('ready','安装失败，点击重试');}finally{this.busy=false;if(!this.disposed)this.changed();}
 }
 destroy(){this.disposed=true;this.epoch++;this.pause();if(this.cancelFetch)this.cancelFetch();this.io.pause();}
}

import {setTimeout,clearTimeout} from '../../compat/falcon/runtime-timers';
import {createPackageInstaller} from '../../compat/device';
export function installResult(output){let result=null;for(const line of String(output).split('\n')){const start=line.indexOf('{');if(start<0)continue;try{const value=JSON.parse(line.slice(start));if(value&&Object.prototype.hasOwnProperty.call(value,'ret'))result=value;}catch(e){}}if(!result||Number(result.ret)!==0)throw Error('安装器未确认成功：'+String(output).slice(-180));return result;}
export class LocalInstaller {
 constructor(model,shell,device=createPackageInstaller(shell)){this.model=model;this.io=device;this.busy=false;this.dead=false;this.waiters=new Set();}
 wait(ms){return new Promise((resolve,reject)=>{const job={timer:null,reject};job.timer=setTimeout(()=>{this.waiters.delete(job);resolve();},ms);this.waiters.add(job);});}
 async install(path,expected={}){if(this.dead)throw Error('安装服务已关闭');if(this.busy)throw Error('正在安装其他应用');if(typeof path!=='string'||!path.startsWith('/userdisk/')||!path.toLowerCase().endsWith('.amr')||/[\0\r\n]/.test(path))throw Error('安装包路径无效');this.busy=true;try{
  const raw=await this.io.readManifest(path);if(raw.length>1048576)throw Error('安装包清单过大');let manifest;try{manifest=JSON.parse(raw);}catch(e){throw Error('无法解析 AMR 安装包清单');}
  const id=String(manifest.appid||manifest.appId||'');if(!/^\d{6,20}$/.test(id)||typeof manifest.version!=='string'||!manifest.version.trim())throw Error('安装包缺少有效 AppID 或版本');if((expected.fromStore||expected.appid)&&String(expected.appid)!==id)throw Error('安装包 AppID 与商店条目不一致');
  const output=await this.io.install(path);installResult(output);if(this.dead)return {appid:id,version:manifest.version,confirmed:false};
  for(let attempt=0;attempt<6;attempt++){if(this.dead)throw Error('安装服务已关闭');const refreshed=this.model.refreshRegistry();const entry=refreshed&&(this.model.apps||[]).find(x=>String(x.appid||x.appId||x.id||'')===id);if(entry&&(!entry.version||String(entry.version)===manifest.version)){
   if(expected.fromStore===true)this.model.setStoreInstalled(id,true);
   return {appid:id,version:manifest.version,confirmed:true};
  }if(attempt<5)await this.wait(250*Math.pow(2,attempt));}throw Error('安装器已返回成功，但注册表尚未确认目标版本，请刷新应用列表核对');
 }finally{this.busy=false;}}
 async operate(operation,id){
  if(this.dead)throw Error('安装服务已关闭');if(this.busy)throw Error('正在处理其他应用');if(!['start','uninstall'].includes(operation)||!/^\d{6,20}$/.test(String(id)))throw Error('应用操作无效');
  if(!this.model.refreshRegistry())throw Error('无法核对已安装应用');const entry=(this.model.apps||[]).find(x=>String(x.appid||x.appId||x.id||'')===String(id));if(!entry)throw Error('此应用尚未安装');
  if(operation==='uninstall'&&!(entry.supportUnInstall===true||entry.props&&entry.props.supportUnInstall===true))throw Error('此应用不允许卸载');
  this.busy=true;try{installResult(await this.io.operate(operation,id));if(operation==='uninstall'){for(let n=0;n<6;n++){if(this.dead)throw Error('安装服务已关闭');if(this.model.refreshRegistry()&&!(this.model.apps||[]).some(x=>String(x.appid||x.appId||x.id||'')===String(id))){
   this.model.setStoreInstalled?.(String(id),false);
   return true;
  }if(n<5)await this.wait(250*Math.pow(2,n));}throw Error('卸载器已响应，但注册表尚未确认，请刷新核对');}return true;}finally{this.busy=false;}
 }
 async download(url,path){
  if(this.dead)throw Error('安装服务已关闭');if(!/^https?:\/\//.test(String(url))||String(url).length>8192||/[\0\r\n]/.test(url))throw Error('下载地址无效');if(!/^\/userdisk\/Favorite\/[^/\0\r\n]+\.amr$/i.test(path))throw Error('下载路径无效');
  await this.io.download(url,path);
  if(this.dead)throw Error('安装服务已关闭');return path;
 }
 destroy(){this.dead=true;this.io.pause();for(const job of this.waiters){clearTimeout(job.timer);job.reject(Error('安装服务已关闭'));}this.waiters.clear();}
}

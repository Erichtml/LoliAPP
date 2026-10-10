// <!-- GENERATED FILE: DO NOT EDIT MANUALLY -->
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import {defaultProviders} from './providers.mjs';
import {validateUpstreamUrl,resolveDestination} from './targets.mjs';
import {fail} from './error.mjs';
const clone = value => JSON.parse(JSON.stringify(value));
function cleanProviders(source) {
  const defaults=defaultProviders(),result={};
  if (!source || typeof source!=='object' || Object.keys(source).length!==Object.keys(defaults).length)fail('CONFIG_INVALID','服务配置不完整');
  for(const [name,initial] of Object.entries(defaults)) {
    const input=source[name];
    if(!input || typeof input.enabled!=='boolean' || Object.keys(input).some(k=>!['enabled','upstreams'].includes(k)) || !input.upstreams || Object.keys(input.upstreams).length!==Object.keys(initial.upstreams).length)fail('CONFIG_INVALID','服务配置格式无效');
    const upstreams={};
    for(const channel of Object.keys(initial.upstreams)) {
      const value=input.upstreams[channel];
      if(value==='' && !input.enabled)upstreams[channel]='';
      else upstreams[channel]=validateUpstreamUrl(value,{websocket:channel==='ws'}).href;
    }
    result[name]={enabled:input.enabled,upstreams};
  }
  return result;
}
export class GatewayRegistry {
  constructor({file,validate=resolveDestination}={}) {
    this.file=file;this.validate=validate;this.queue=Promise.resolve();
    this.state={schemaVersion:1,revision:0,providers:defaultProviders(),history:[]};
    if(file && fs.existsSync(file)) {
      const parsed=JSON.parse(fs.readFileSync(file,'utf8'));
      if(parsed.schemaVersion!==1 || !Number.isInteger(parsed.revision) || parsed.revision<0 || !Array.isArray(parsed.history))fail('CONFIG_CORRUPT','网关配置文件无效',500);
      this.state={schemaVersion:1,revision:parsed.revision,providers:cleanProviders(parsed.providers),history:parsed.history.slice(-5).map(p=>cleanProviders(p))};
    }
  }
  snapshot() {return clone({revision:this.state.revision,providers:this.state.providers});}
  async save(input,expectedRevision) {
    const run=async()=>{
      if(!Number.isInteger(expectedRevision) || expectedRevision!==this.state.revision)fail('CONFIG_CONFLICT','配置已被其他页面修改，请刷新后重试',409);
      const providers=cleanProviders(input.providers);
      for(const config of Object.values(providers))for(const [channel,url] of Object.entries(config.upstreams))if(url)await this.validate(url,{websocket:channel==='ws'});
      const next={schemaVersion:1,revision:this.state.revision+1,providers,history:[...this.state.history,clone(this.state.providers)].slice(-5)};
      if(!this.file)fail('CONFIG_STORAGE_UNAVAILABLE','配置存储未配置',503);
      fs.mkdirSync(path.dirname(this.file),{recursive:true,mode:0o700});
      const temp=this.file+'.'+crypto.randomBytes(8).toString('hex')+'.tmp';let fd;
      try {fd=fs.openSync(temp,'wx',0o600);fs.writeFileSync(fd,JSON.stringify(next,null,2)+'\n');fs.fsyncSync(fd);fs.closeSync(fd);fd=undefined;fs.renameSync(temp,this.file);}
      finally {if(fd!==undefined)fs.closeSync(fd);if(fs.existsSync(temp))fs.unlinkSync(temp);}
      this.state=next;return this.snapshot();
    };
    const promise=this.queue.then(run);this.queue=promise.catch(()=>{});return promise;
  }
  rollback(expectedRevision) {
    if(!this.state.history.length)fail('CONFIG_NO_HISTORY','没有可回滚的配置',409);
    return this.save({providers:clone(this.state.history.at(-1))},expectedRevision);
  }
}

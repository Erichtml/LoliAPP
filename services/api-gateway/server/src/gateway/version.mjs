// <!-- GENERATED FILE: DO NOT EDIT MANUALLY -->
import {fail,GatewayError} from './error.mjs';
function parts(value) {
  if(typeof value!=='string' || !/^\d+\.\d+\.\d+(?:\.\d+)?$/.test(value))fail('CLIENT_VERSION_INVALID','客户端版本无效');
  const values=value.split('.').map(Number);
  if(values.some(v=>!Number.isSafeInteger(v)||v>999999999))fail('CLIENT_VERSION_INVALID','客户端版本无效');
  return [...values,...Array(4-values.length).fill(0)];
}
export function compareVersions(left,right) {const a=parts(left),b=parts(right);for(let i=0;i<4;i++)if(a[i]!==b[i])return a[i]>b[i]?1:-1;return 0;}
async function fetchStable() {
  const response=await fetch('https://sq.kashic.cn/loliapp/latest.json',{redirect:'error',signal:AbortSignal.timeout(8000)});
  if(!response.ok)throw new Error('latest unavailable');return response.json();
}
export class LatestVersionPolicy {
  constructor({fetchLatest=fetchStable,clock=Date.now,cacheMs=60000,maxAgeMs=300000}={}) {
    this.fetchLatest=fetchLatest;this.clock=clock;this.cacheMs=cacheMs;this.maxAgeMs=maxAgeMs;this.cached=null;this.pending=null;
  }
  async latest() {
    if(this.cached && this.clock()-this.cached.at<this.cacheMs)return this.cached.version;
    if(!this.pending)this.pending=(async()=>{
      try {
        const contract=await this.fetchLatest();
        if(contract?.draft!==false || contract.prerelease!==false || typeof contract.tag_name!=='string')throw new Error('invalid stable release');
        const version=contract.tag_name.replace(/^v/i,'');parts(version);this.cached={version,at:this.clock()};return version;
      }catch {
        if(this.cached && this.clock()-this.cached.at<=this.maxAgeMs)return this.cached.version;
        fail('VERSION_SOURCE_UNAVAILABLE','无法确认最新版本，请稍后重试',503);
      }
    })().finally(()=>{this.pending=null;});
    return this.pending;
  }
  async require(value) {
    const latestVersion=await this.latest();
    if(!value || compareVersions(String(value),latestVersion)<0)fail('CLIENT_VERSION_TOO_LOW','版本过低',426,{latestVersion});
    return latestVersion;
  }
}

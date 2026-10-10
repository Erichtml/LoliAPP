import { nowVersion } from './version.js';
export const API_GATEWAY_ORIGIN = 'https://luoli.tesbin.top:10003';
const providers = ['netease','qqmusic','novel','bilibili','chaty','account-auth'];
const owners = [];
export function gatewayBase(provider,channel) {
  if(providers.indexOf(provider)<0)throw new Error('该服务不在转发范围');
  channel=channel||'http';
  if(!/^(http|api|passport|comments|ws)$/.test(channel))throw new Error('网关通道无效');
  return API_GATEWAY_ORIGIN+'/api/gateway/'+provider+'/'+channel;
}
function addVersion(url) {
  var clean=String(url).split('#')[0],at=clean.indexOf('?'),base=at<0?clean:clean.slice(0,at),query=at<0?'':clean.slice(at+1);
  var parts=query.split('&').filter(function(part){if(!part)return false;var key=part.split('=')[0];try{key=decodeURIComponent(key);}catch(e){}return key!=='_loli_version';});
  parts.push('_loli_version='+encodeURIComponent(nowVersion));return base+'?'+parts.join('&');
}
export function gatewayRequestUrl(provider,channel,path) {
  var value=String(path||'/');if(value.charAt(0)!=='/'||value.slice(0,2)==='//'||/[\\\0]/.test(value))throw new Error('网关业务路径无效');
  return addVersion(gatewayBase(provider,channel)+value);
}
export function gatewayWsUrl() {return gatewayRequestUrl('chaty','ws','/').replace(/^https:/,'wss:');}
function isGateway(url) {return String(url).indexOf(API_GATEWAY_ORIGIN+'/api/gateway/')===0;}
export function rewriteGatewayUrl(value) {
  var url=String(value||'');if(isGateway(url))return addVersion(url);
  var match=/^https?:\/\/([^/?#]+)(\/[^#]*)?$/i.exec(url);if(!match)return url;
  var host=match[1].toLowerCase(),path=match[2]||'/',provider='',channel='http';
  if(host==='api.bilibili.com'){provider='bilibili';channel='api';}
  else if(host==='passport.bilibili.com'){provider='bilibili';channel='passport';}
  else if(host==='comment.bilibili.com'&&/^\/[0-9]+\.(xml|so)(?:\?|$)/.test(path)){provider='bilibili';channel='comments';}
  else if((host==='api.loliyc.com'||host==='183.66.27.21:10024')&&path.indexOf('/music/')===0)provider='qqmusic';
  else if((host==='api.loliyc.com'||host==='183.66.27.21:10024')&&path.indexOf('/novel/')===0)provider='novel';
  else if((host==='auth.loliyo.cc'||host==='auth.loliyc.com')&&/^\/api\/(login|get)(?:\?|$)/.test(path))provider='account-auth';
  return provider?gatewayRequestUrl(provider,channel,path):url;
}
function warning(data) {
  for(var i=owners.length-1;i>=0;i--)if(!owners[i]._gatewayPageDead){owners[i].openGatewayWarning(data);break;}
}
export async function inspectGatewayResponse(response,notify) {
  var status=Number(response&&(response.status||response.statusCode));if(status!==426)return response;
  var payload=response.body||response.data;
  if(!payload&&typeof response.json==='function'){try{payload=await response.json();}catch(e){}}
  if(!payload&&typeof response.text==='function'){try{payload=await response.text();}catch(e){}}
  if(typeof payload==='string'){try{payload=JSON.parse(payload);}catch(e){payload=null;}}
  if(payload&&payload.error&&payload.error.code==='CLIENT_VERSION_TOO_LOW') {
    var latest=String(payload.error.latestVersion||'');
    if(!/^\d+\.\d+\.\d+(?:\.\d+)?$/.test(latest))latest='';
    (notify||warning)({latestVersion:latest});
    var error=new Error('版本过低');error.code='CLIENT_VERSION_TOO_LOW';error.latestVersion=latest;error.status=426;throw error;
  }
  return response;
}
function prepared(url,options) {
  var rewritten=rewriteGatewayUrl(url);if(!isGateway(rewritten))return {url:rewritten,options:options};
  var opts=Object.assign({},options||{}),headers=Object.assign({},opts.headers||{});
  Object.keys(headers).forEach(function(key){if(key.toLowerCase()==='x-loli-version')delete headers[key];});
  headers['x-loli-version']=nowVersion;opts.headers=headers;opts.verifySSL=true;
  return {url:rewritten,options:opts};
}
export function wrapGatewayFetch(original,notify) {
  if(!original||typeof original.fetch!=='function')return original;
  if(original._loliGatewayWrapped)return original;
  var wrapped=Object.create(original);
  wrapped._loliGatewayWrapped=true;
  wrapped.fetch=async function(url,options){var next=prepared(url,options);var response=await original.fetch.call(original,next.url,next.options);return isGateway(next.url)?inspectGatewayResponse(response,notify):response;};
  if(typeof original.fetchStream==='function')wrapped.fetchStream=function(url,options){var args=Array.prototype.slice.call(arguments),next=prepared(url,options);args[0]=next.url;args[1]=next.options;return original.fetchStream.apply(original,args);};
  if(typeof original.downloadFile==='function')wrapped.downloadFile=function(url,destination,options){var args=Array.prototype.slice.call(arguments),next=prepared(url,options);args[0]=next.url;if(isGateway(next.url))args[2]=next.options;return original.downloadFile.apply(original,args);};
  if(original.WebSocket)wrapped.WebSocket=original.WebSocket;
  if(original.connectWebSocket)wrapped.connectWebSocket=original.connectWebSocket.bind(original);
  return wrapped;
}
export async function ensureGatewayVersion(fetchModule,provider) {
  var fetcher=wrapGatewayFetch(fetchModule);
  if(!fetcher||typeof fetcher.fetch!=='function')throw new Error('网关网络模块不可用');
  if(providers.indexOf(provider)<0)throw new Error('该服务不在转发范围');
  var url=API_GATEWAY_ORIGIN+'/api/gateway/'+provider+'/version-check';
  var response=await fetcher.fetch(url,{method:'GET',timeout:10,connectTimeout:5});
  if(!response||response.ok!==true||Number(response.status||200)>=400)throw new Error('无法确认网关版本，暂不连接');
  var payload=response.body||response.data;
  if(!payload&&typeof response.json==='function'){try{payload=await response.json();}catch(e){}}
  if(!payload&&typeof response.text==='function'){try{payload=await response.text();}catch(e){}}
  if(typeof payload==='string'){try{payload=JSON.parse(payload);}catch(e){payload=null;}}
  if(!payload||payload.ok!==true||!/^\d+\.\d+\.\d+(?:\.\d+)?$/.test(String(payload.latestVersion||'')))throw new Error('网关版本响应无效，暂不连接');
  return true;
}
export const gatewayWarningMixin = {
  data:function(){return {gatewayWarningVisible:false,gatewayLatestVersion:'',gatewayWarningAt:0};},
  mounted:function(){this._gatewayPageDead=false;if(owners.indexOf(this)<0)owners.push(this);},
  beforeDestroy:function(){this._gatewayPageDead=true;this.gatewayWarningVisible=false;var i=owners.indexOf(this);if(i>=0)owners.splice(i,1);},
  methods:{
    bindGatewayFetch:function(fetchModule){var self=this;return wrapGatewayFetch(fetchModule,function(data){self.openGatewayWarning(data);});},
    openGatewayWarning:function(data){if(this._gatewayPageDead)return;var now=Date.now();if(!this.gatewayWarningVisible&&this.gatewayWarningAt&&now-this.gatewayWarningAt<20000)return;this.gatewayLatestVersion=String(data&&data.latestVersion||'');this.gatewayWarningVisible=true;this.gatewayWarningAt=now;},
    closeGatewayWarning:function(){this.gatewayWarningVisible=false;},
    checkGatewayUpdate:function(){this.closeGatewayWarning();if(typeof $falcon!=='undefined'&&$falcon&&typeof $falcon.navTo==='function')$falcon.navTo('tools_settings',{activeNav:3,from:'gateway_warning'});}
  }
};

// Native WS reconnects independently of JS; state events still need to surface 426 warnings.
export async function checkChatyReconnectVersion(owner) {
  if (!owner || owner._gatewayPageDead || owner._chatyBgManualStop || owner._gatewayChatyChecking) return;
  var now = Date.now();
  if (now < (owner._gatewayChatyReconnectCheckAt || 0) + 10000) return;
  owner._gatewayChatyReconnectCheckAt = now;
  owner._gatewayChatyChecking = true;
  try { await ensureGatewayVersion(owner.$chatyBgFetch, 'chaty'); }
  catch (error) {
    if (error && error.code === 'CLIENT_VERSION_TOO_LOW' && typeof owner.stopChatyBackground === 'function') owner.stopChatyBackground();
  } finally { owner._gatewayChatyChecking = false; }
}
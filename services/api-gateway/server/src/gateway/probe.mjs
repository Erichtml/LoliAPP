// <!-- GENERATED FILE: DO NOT EDIT MANUALLY -->
import http from 'node:http';
import https from 'node:https';
import WebSocket from 'ws';
import {resolveDestination} from './targets.mjs';
import {resolveProviderRoute,defaultProviders} from './providers.mjs';
import {fail} from './error.mjs';
const samples={netease:{http:['GET','/search','keywords=test&limit=1']},qqmusic:{http:['GET','/music/hot','limit=1']},novel:{http:['GET','/novel/search','key=test']},bilibili:{http:['GET','/bili/hot','limit=1'],api:['GET','/x/web-interface/nav',''],passport:['GET','/x/passport-login/web/qrcode/generate',''],comments:null},chaty:{http:['GET','/avatar','cache=0'],ws:['GET','/','']},'account-auth':{http:['POST','/api/get','']},comic:null};
export async function probeUpstream({provider,channel,baseUrl},{resolve=resolveDestination}={}) {
  if(!Object.hasOwn(defaultProviders(),provider)||!Object.hasOwn(defaultProviders()[provider].upstreams,channel))fail('PROBE_INVALID','未知的服务或通道');
  const sample=samples[provider]?.[channel];if(!sample)fail('PROBE_UNSUPPORTED','该通道没有不依赖账号或资源编号的只读探测',409);
  const [method,path,query]=sample,route=resolveProviderRoute(provider,channel,method,path,new URLSearchParams(query));
  let url;try{url=new URL(baseUrl);}catch{fail('UPSTREAM_INVALID','上游地址无效');}
  // Validate the administrator's base separately; only the known sample can add a query.
  await resolve(baseUrl,{websocket:channel==='ws'});
  url.pathname=url.pathname.replace(/\/$/,'')+route.path;url.search=route.search;
  const target=await resolve(url.href,{websocket:channel==='ws',request:true});
  if(channel==='ws')return new Promise(resolveProbe=>{
    const socket=new WebSocket(target.url,{lookup:target.lookup,handshakeTimeout:8000,maxPayload:65536});let done=false;
    const finish=result=>{if(done)return;done=true;resolveProbe({transportOk:result.connected===true,businessOk:null,kind:'websocket',...result});socket.terminate();};
    socket.once('open',()=>finish({connected:true,note:'仅握手通过；未发送登录或消息'}));socket.once('error',()=>finish({connected:false,note:'上游握手失败'}));socket.once('unexpected-response',(_,res)=>{res.destroy();finish({connected:false,httpStatus:res.statusCode});});
  });
  return new Promise((resolveProbe,reject)=>{
    const client=target.url.protocol==='https:'?https:http;
    const request=client.request(target.url,{method,lookup:target.lookup,timeout:10000,headers:{'accept-encoding':'identity','content-type':'application/json'}},response=>{
      let size=0;const chunks=[];
      response.on('data',b=>{size+=b.length;if(size>2*1024*1024){response.destroy();reject(new Error('probe response too large'));}else chunks.push(b);});
      response.once('error',()=>reject(new Error('probe response interrupted')));
      response.once('end',()=>{
        let payload;try{payload=JSON.parse(Buffer.concat(chunks).toString('utf8'));}catch{}
        const status=response.statusCode||0;
        const redirects=[301,302,303,307,308].includes(status);
        const code=payload?.code;
        const successCode=provider==='netease'?200:provider==='bilibili'&&channel!=='http'?0:1;
        const businessOk=status>=200&&status<300&&!redirects&&(typeof code==='number'?code===successCode:null);
        resolveProbe({transportOk:!redirects&&status>0,httpStatus:status,businessOk,kind:'http',businessCode:typeof code==='number'?code:null,note:'仅固定只读探测；不代表登录、播放或完整业务验收'});
      });
    });
    request.once('error',()=>reject(new Error('probe connection failed')));request.once('timeout',()=>{request.destroy();reject(new Error('probe timeout'));});request.end(method==='POST'?'{}':undefined);
  });
}

// <!-- GENERATED FILE: DO NOT EDIT MANUALLY -->
import http from 'node:http';
import https from 'node:https';
import WebSocket,{WebSocketServer} from 'ws';
import {GatewayError,fail} from './error.mjs';
import {resolveDestination} from './targets.mjs';
import {resolveProviderRoute} from './providers.mjs';
export function json(res,status,data,headers={}) {
  const body=JSON.stringify(data);res.writeHead(status,{'content-type':'application/json; charset=utf-8','cache-control':'no-store','x-content-type-options':'nosniff',...headers});res.end(body);
}
export function publicError(error) {
  return error instanceof GatewayError ? {status:error.status,body:{ok:false,error:{code:error.code,message:error.message,...error.details}}} : {status:502,body:{ok:false,error:{code:'UPSTREAM_UNAVAILABLE',message:'上游服务暂不可用'}}};
}
export function readBody(req,max=2*1024*1024) {
  return new Promise((resolve,reject)=>{
    let size=0,done=false;const chunks=[];
    const cleanup=()=>{req.off('data',onData);req.off('end',onEnd);req.off('error',onError);req.off('aborted',onAbort);req.setTimeout(0);};
    const finish=(error)=>{if(done)return;done=true;cleanup();if(error){req.pause();reject(error);}else resolve(Buffer.concat(chunks));};
    const onData=b=>{size+=b.length;if(size>max)finish(new GatewayError('REQUEST_TOO_LARGE','请求内容过大',413));else chunks.push(b);};
    const onEnd=()=>finish(),onError=()=>finish(new GatewayError('REQUEST_ABORTED','请求已断开',400)),onAbort=()=>onError();
    req.on('data',onData);req.once('end',onEnd);req.once('error',onError);req.once('aborted',onAbort);req.setTimeout(15000,()=>finish(new GatewayError('REQUEST_TIMEOUT','请求超时',408)));
  });
}
function outgoingHeaders(req) {
  const headers={'accept-encoding':'identity'};
  for(const key of ['content-type','cookie','authorization','user-agent','referer','origin','range'])if(typeof req.headers[key]==='string')headers[key]=req.headers[key];
  if(headers.cookie) {
    headers.cookie=headers.cookie.split(';').map(s=>s.trim()).filter(s=>!/^(__Host-api_gateway|__Host-calculator_support|api_gateway_dev|calculator_support_dev)=/.test(s)).join('; ');
    if(!headers.cookie)delete headers.cookie;
  }
  return headers;
}
function parseRoute(req) {
  if(typeof req.url!=='string' || req.url.length>32768)fail('GATEWAY_PATH_INVALID','请求路径无效');
  const raw=req.url.split('?')[0],match=/^\/api\/gateway\/([a-z][a-z0-9-]{0,40})\/([a-z][a-z0-9-]{0,20})(\/.*)?$/.exec(raw);
  if(!match)fail('GATEWAY_ROUTE_NOT_FOUND','接口不存在',404);
  const search=new URL(req.url,'http://gateway.invalid').searchParams;
  const header=req.headers['x-loli-version'],query=search.get('_loli_version');
  if(header && query && header!==query)fail('CLIENT_VERSION_INVALID','客户端版本不一致');
  return {provider:match[1],channel:match[2],path:match[3]||'/',search,version:header||query||''};
}
function buildTarget(base,route) {const url=new URL(base);url.pathname=url.pathname.replace(/\/$/,'')+route.path;url.search=route.search;return url.href;}
function upstreamResponse(target,{method,headers,body,timeoutMs}) {
  return new Promise((resolve,reject)=>{
    const client=target.url.protocol==='https:'?https:http;
    const request=client.request(target.url,{method,headers,lookup:target.lookup,timeout:timeoutMs},resolve);
    request.once('error',()=>reject(new GatewayError('UPSTREAM_UNAVAILABLE','上游连接失败',502)));
    request.once('timeout',()=>{request.destroy();reject(new GatewayError('UPSTREAM_TIMEOUT','上游响应超时',504));});
    request.end(body);
  });
}
export function createGatewayProxy({registry,versions,resolve=resolveDestination,maxBodyBytes=2*1024*1024,maxResponseBytes=16*1024*1024,timeoutMs=20000,maxConcurrent=64}={}) {
  let active=0;const wsServer=new WebSocketServer({noServer:true,maxPayload:1024*1024,handleProtocols:(_,req)=>req.gatewayProtocol||false}),upstreams=new Set();
  const prepare=async req=>{
    const input=parseRoute(req);
    const latestVersion=await versions.require(input.version);
    const config=registry.snapshot().providers[input.provider];
    if(!config)fail('GATEWAY_ROUTE_NOT_FOUND','服务不存在',404);
    if(!config.enabled)fail('PROVIDER_DISABLED','该服务尚未接入或已停用',503);
    if(input.channel==='version-check' && req.method==='GET')return {check:true,latestVersion};
    const route=resolveProviderRoute(input.provider,input.channel,req.method,input.path,input.search);
    const base=config.upstreams[input.channel];if(!base)fail('GATEWAY_ROUTE_NOT_FOUND','上游通道不存在',404);
    return {input,target:await resolve(buildTarget(base,route),{websocket:input.channel==='ws',request:true})};
  };
  const handle=async(req,res)=>{
    let acquired=false,upstream;
    try {
      if(active>=maxConcurrent)fail('GATEWAY_BUSY','服务繁忙，请稍后重试',503);
      active++;acquired=true;
      const prepared=await prepare(req);
      if(prepared.check){json(res,200,{ok:true,latestVersion:prepared.latestVersion});return;}
      if(prepared.input.channel==='ws')fail('WEBSOCKET_UPGRADE_REQUIRED','请使用 WebSocket 连接',426);
      const body=await readBody(req,maxBodyBytes);
      upstream=await upstreamResponse(prepared.target,{method:req.method,headers:outgoingHeaders(req),body,timeoutMs});
      if([301,302,303,307,308].includes(upstream.statusCode)) {upstream.destroy();fail('UPSTREAM_REDIRECT_BLOCKED','上游返回了不允许的重定向',502);}
      const advertised=Number(upstream.headers['content-length']);
      if(advertised>maxResponseBytes){upstream.destroy();fail('UPSTREAM_RESPONSE_TOO_LARGE','上游响应过大',502);}
      const headers={'cache-control':'no-store','x-content-type-options':'nosniff'};
      for(const name of ['content-type','content-encoding','content-range','accept-ranges'])if(upstream.headers[name])headers[name]=upstream.headers[name];
      const cookies=(upstream.headers['set-cookie']||[]).filter(value=>!/^\s*(?:__Host-api_gateway|__Host-calculator_support|api_gateway_dev|calculator_support_dev)=/.test(value));
      if(cookies.length)headers['set-cookie']=cookies;
      res.writeHead(upstream.statusCode||502,headers);
      await new Promise((resolveStream,rejectStream)=>{
        let count=0,done=false;
        const finish=error=>{if(done)return;done=true;res.off('close',onClose);if(error)rejectStream(error);else resolveStream();};
        const onClose=()=>{upstream.destroy();finish();};
        res.once('close',onClose);
        upstream.on('data',b=>{count+=b.length;if(count>maxResponseBytes){upstream.destroy();res.destroy();finish(new GatewayError('UPSTREAM_RESPONSE_TOO_LARGE','上游响应过大',502));}});
        upstream.once('error',()=>{res.destroy();finish(new GatewayError('UPSTREAM_STREAM_FAILED','上游传输中断',502));});
        upstream.once('aborted',()=>{res.destroy();finish(new GatewayError('UPSTREAM_STREAM_FAILED','上游传输中断',502));});
        upstream.once('end',()=>finish());upstream.pipe(res);
      });
    }catch(error){upstream?.destroy();if(!res.headersSent && !res.destroyed){const e=publicError(error);json(res,e.status,e.body,{'connection':'close'});}else if(!res.destroyed)res.destroy();}
    finally {if(acquired)active--;}
  };
  const rejectUpgrade=(socket,error)=>{if(socket.destroyed)return;const e=publicError(error),body=JSON.stringify(e.body);socket.end('HTTP/1.1 '+e.status+' Error\r\nContent-Type: application/json\r\nConnection: close\r\nContent-Length: '+Buffer.byteLength(body)+'\r\n\r\n'+body);};
  const upgrade=async(req,socket,head)=>{
    let acquired=false,upstream,released=false;
    const release=()=>{if(released)return;released=true;if(acquired)active--;if(upstream)upstreams.delete(upstream);};
    try {
      if(active>=maxConcurrent)fail('GATEWAY_BUSY','服务繁忙，请稍后重试',503);active++;acquired=true;
      const prepared=await prepare(req);if(prepared.check||prepared.input.channel!=='ws')fail('GATEWAY_ROUTE_NOT_ALLOWED','该接口不支持WebSocket',404);
      if(socket.destroyed){release();return;}
      const protocols=String(req.headers['sec-websocket-protocol']||'').split(',').map(s=>s.trim()).filter(Boolean);
      upstream=new WebSocket(prepared.target.url,protocols,{lookup:prepared.target.lookup,headers:outgoingHeaders(req),handshakeTimeout:8000,maxPayload:1024*1024});upstreams.add(upstream);
      const abort=()=>{upstream.terminate();release();};socket.once('close',abort);socket.once('error',abort);
      upstream.once('error',()=>{rejectUpgrade(socket,new GatewayError('UPSTREAM_WEBSOCKET_FAILED','上游长连接失败',502));release();});
      upstream.once('unexpected-response',(_,response)=>{response.destroy();upstream.terminate();rejectUpgrade(socket,new GatewayError('UPSTREAM_WEBSOCKET_FAILED','上游拒绝长连接',502));release();});
      upstream.once('open',()=>{
        if(socket.destroyed){abort();return;}
        req.gatewayProtocol=upstream.protocol;
        wsServer.handleUpgrade(req,socket,head,client=>{
          socket.off('close',abort);socket.off('error',abort);
          client.on('message',(data,binary)=>{if(upstream.readyState===WebSocket.OPEN)upstream.send(data,{binary});});
          upstream.on('message',(data,binary)=>{if(client.readyState===WebSocket.OPEN)client.send(data,{binary});});
          client.on('error',()=>upstream.terminate());upstream.on('error',()=>client.terminate());
          client.once('close',()=>{upstream.close();release();});
          upstream.once('close',(code,reason)=>{if(client.readyState===WebSocket.OPEN)client.close([1005,1006,1015].includes(code)?1011:code,reason);release();});
        });
      });
      upstream.once('close',()=>{if(upstream.readyState!==WebSocket.OPEN && !socket.destroyed && !wsServer.clients.size)socket.end();release();});
    }catch(error){upstream?.terminate();rejectUpgrade(socket,error);release();}
  };
  return {handle,upgrade,close:()=>{for(const client of wsServer.clients)client.terminate();for(const upstream of upstreams)upstream.terminate();wsServer.close();},get active(){return active;}};
}

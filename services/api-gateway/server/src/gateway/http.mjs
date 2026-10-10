// <!-- GENERATED FILE: DO NOT EDIT MANUALLY -->
import http from 'node:http';
import fs from 'node:fs';
import net from 'node:net';
import {fileURLToPath} from 'node:url';
import {DeviceServiceError} from '../device-service.mjs';
import {GatewayError,fail} from './error.mjs';
import {PROVIDER_NAMES} from './providers.mjs';
import {createGatewayProxy,json,readBody,publicError} from './proxy.mjs';
import {probeUpstream} from './probe.mjs';
const staticFiles={
  '/admin/':['index.html','text/html; charset=utf-8'],
  '/gateway-assets/app.js':['app.js','application/javascript; charset=utf-8'],
  '/gateway-assets/style.css':['style.css','text/css; charset=utf-8']
};
export function createGatewayHttpServer({registry,versions,auth,origin,secureCookies=true,trustProxy=false,resolve}={}) {
  const expected=new URL(origin);if(expected.protocol!=='https:'||expected.pathname!=='/'||expected.search||expected.hash||expected.username||expected.password)throw new Error('Gateway public origin must be HTTPS');
  const proxy=createGatewayProxy({registry,versions,resolve}),rates=new Map();
  const cookieName=secureCookies?'__Host-api_gateway':'api_gateway_dev';
  const cookie=req=>String(req.headers.cookie||'').split(';').map(s=>s.trim()).find(s=>s.startsWith(cookieName+'='))?.slice(cookieName.length+1)||'';
  const writeOrigin=req=>{if(req.headers.origin!==expected.origin)fail('ADMIN_ORIGIN_INVALID','请求来源不允许',403);};
  const actor=req=>auth.authenticate({sessionToken:cookie(req),csrfToken:req.headers['x-csrf-token']||'',method:req.method});
  const body=async req=>{let parsed;try{parsed=JSON.parse((await readBody(req,65536)).toString('utf8')||'{}');}catch(error){if(error instanceof GatewayError)throw error;fail('INVALID_JSON','请求内容不是有效JSON');}if(!parsed||typeof parsed!=='object'||Array.isArray(parsed))fail('INVALID_JSON','请求内容必须是对象');return parsed;};
  const limited=req=>{
    const supplied=String(req.headers['x-real-ip']||''),peer=String(req.socket.remoteAddress||'');
    const ip=trustProxy&&['127.0.0.1','::1','::ffff:127.0.0.1'].includes(peer)&&net.isIP(supplied)?supplied:peer;
    const now=Date.now();for(const [key,value]of rates)if(value.until<=now)rates.delete(key);
    const value=rates.get(ip)||{count:0,until:now+60000};if(rates.size>=20000||value.count>=5)fail('RATE_LIMITED','登录尝试过于频繁，请稍后重试',429);value.count++;rates.set(ip,value);
  };
  const server=http.createServer(async(req,res)=>{
    if(String(req.url||'').startsWith('/api/gateway/')){await proxy.handle(req,res);return;}
    try {
      const route=new URL(req.url,'http://gateway.invalid').pathname;
      if(req.method==='GET'&&(route==='/health'||route==='/api/gateway-admin/health')){json(res,200,{ok:true,service:'calculator-api-gateway'});return;}
      if(req.method==='GET'&&(route==='/'||route==='/admin')){res.writeHead(302,{location:'/admin/'});res.end();return;}
      if(req.method==='GET'&&Object.hasOwn(staticFiles,route)) {
        const [name,type]=staticFiles[route];const source=fs.readFileSync(fileURLToPath(new URL('../../public/gateway/'+name,import.meta.url)));
        res.writeHead(200,{'content-type':type,'cache-control':'no-store','x-content-type-options':'nosniff','content-security-policy':"default-src 'self'; script-src 'self'; style-src 'self'; connect-src 'self'; img-src 'self'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'",'referrer-policy':'no-referrer'});res.end(source);return;
      }
      if(!route.startsWith('/api/gateway-admin/'))fail('NOT_FOUND','接口不存在',404);
      if(!['GET','HEAD','OPTIONS'].includes(req.method))writeOrigin(req);
      if(route==='/api/gateway-admin/login'&&req.method==='POST') {
        limited(req);const input=await body(req);
        if(typeof input.username==='string'&&input.username.length>128||typeof input.password==='string'&&input.password.length>256)fail('ADMIN_LOGIN_FAILED','用户名或密码错误',401);
        const result=auth.login(input);const flags='; Path=/; HttpOnly; SameSite=Strict; Max-Age=28800'+(secureCookies?'; Secure':'');
        json(res,200,{ok:true,username:result.username,csrfToken:result.csrfToken},{'set-cookie':cookieName+'='+result.sessionToken+flags});return;
      }
      const user=actor(req);
      if(route==='/api/gateway-admin/me'&&req.method==='GET'){json(res,200,{ok:true,username:user.username});return;}
      if(route==='/api/gateway-admin/logout'&&req.method==='POST'){auth.logout(cookie(req));json(res,200,{ok:true},{'set-cookie':cookieName+'=; Path=/; HttpOnly; SameSite=Strict; Max-Age=0'+(secureCookies?'; Secure':'')});return;}
      if(route==='/api/gateway-admin/config'&&req.method==='GET') {
        let latestVersion=null;try{latestVersion=await versions.latest();}catch{}
        json(res,200,{ok:true,...registry.snapshot(),names:PROVIDER_NAMES,latestVersion,versionSourceAvailable:!!latestVersion});return;
      }
      if(route==='/api/gateway-admin/config'&&req.method==='PUT'){const input=await body(req);const result=await registry.save(input,input.revision);json(res,200,{ok:true,...result});return;}
      if(route==='/api/gateway-admin/rollback'&&req.method==='POST'){const input=await body(req);const result=await registry.rollback(input.revision);json(res,200,{ok:true,...result});return;}
      if(route==='/api/gateway-admin/probe'&&req.method==='POST'){const input=await body(req);const result=await probeUpstream(input,{resolve});json(res,200,{ok:true,probe:result});return;}
      fail('NOT_FOUND','接口不存在',404);
    }catch(error){if(res.headersSent||res.destroyed)return;const e=error instanceof DeviceServiceError?{status:error.status,body:{ok:false,error:{code:error.code,message:error.message}}}:error instanceof GatewayError?publicError(error):{status:500,body:{ok:false,error:{code:'GATEWAY_ADMIN_UNAVAILABLE',message:'操作失败，配置未确认保存，请稍后重试'}}};if(e.status===429)res.setHeader('retry-after','60');json(res,e.status,e.body,{'connection':'close'});}
  });
  server.on('upgrade',proxy.upgrade);server.gatewayProxy=proxy;server.requestTimeout=30000;server.headersTimeout=15000;server.keepAliveTimeout=5000;
  return server;
}

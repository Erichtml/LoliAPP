// <!-- GENERATED FILE: DO NOT EDIT MANUALLY -->
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {AuthService} from '../auth-service.mjs';
import {StateStore} from '../state-store.mjs';
import {GatewayRegistry} from './registry.mjs';
import {LatestVersionPolicy} from './version.mjs';
import {createGatewayHttpServer} from './http.mjs';
export function gatewayConfig(env=process.env) {
  const username=String(env.API_GATEWAY_ADMIN_USER||''),password=String(env.API_GATEWAY_ADMIN_PASSWORD||''),secret=String(env.API_GATEWAY_SESSION_SECRET||'');
  if(!username||password.length<12||secret.length<32)throw new Error('Configure gateway administrator credentials and independent session secret');
  const host=String(env.API_GATEWAY_HOST||'127.0.0.1'),port=Number(env.API_GATEWAY_PORT||10005);
  if(!['127.0.0.1','::1'].includes(host)||!Number.isInteger(port)||port<1024||port>65535)throw new Error('Gateway must use a valid localhost listener');
  const origin=String(env.API_GATEWAY_PUBLIC_ORIGIN||'https://luoli.tesbin.top:10003');
  const dataDir=path.resolve(env.API_GATEWAY_DATA_DIR||fileURLToPath(new URL('../../data/api-gateway',import.meta.url)));
  return {username,password,secret,host,port,origin,dataDir};
}
export function startGatewayServer(env=process.env) {
  const config=gatewayConfig(env);process.umask(0o077);fs.mkdirSync(config.dataDir,{recursive:true,mode:0o700});
  const registry=new GatewayRegistry({file:path.join(config.dataDir,'upstreams.json')});
  const store=new StateStore(path.join(config.dataDir,'admin-sessions.json'),undefined,{persistDelayMs:0});
  const auth=new AuthService({store,username:config.username,password:config.password,secret:config.secret});
  const versions=new LatestVersionPolicy();const server=createGatewayHttpServer({registry,versions,auth,origin:config.origin,trustProxy:true});
  const cleanup=setInterval(()=>store.transact(state=>{for(const [id,row]of Object.entries(state.authSessions||{}))if(row.expiresAt<=Date.now())delete state.authSessions[id];}),3600000);cleanup.unref();
  server.once('close',()=>{clearInterval(cleanup);store.persist();});
  server.listen(config.port,config.host,()=>console.log('calculator-api-gateway listening on localhost port '+config.port));
  return {server,registry,versions,store};
}
if(process.argv[1]&&fs.existsSync(process.argv[1])&&fs.realpathSync(process.argv[1])===fs.realpathSync(fileURLToPath(import.meta.url))) {
  const runtime=startGatewayServer();const stop=()=>{runtime.server.gatewayProxy.close();runtime.server.close();runtime.server.closeIdleConnections();runtime.store.persist();setTimeout(()=>{runtime.server.closeAllConnections();},5000).unref();};process.once('SIGTERM',stop);process.once('SIGINT',stop);
}

import assert from 'node:assert/strict';
import {featureBridge} from '../ui/src/compat/x7/feature-bridge.js';
import {AppPages} from '../ui/src/applications/legacy/manager.js';
const db=new Map(),store={read:k=>db.get(k),write:(k,v)=>db.set(k,v)};
let connections=0;
function Socket(url){connections++;this.url=url;this.setEventCallback=()=>{};this.poll=()=>[];this.close=()=>{};this.destroy=()=>{};}
class Fetch {fetch(){return Promise.resolve({});}}
Fetch.WebSocket=Socket;
for(const transport of [Fetch,{WebSocket:Socket,fetch:()=>Promise.resolve({})},{WebSocket:Socket}]){
 db.clear();
 const original={Fetch:transport,Dbase:store};
 const raw={...original,default:original};
 const bridge=featureBridge(raw,'rccws',{},()=>null,{importLegacy:false});
 assert.equal(bridge.default,undefined);
 assert.equal(bridge.Fetch.WebSocket,Socket);
 bridge.Dbase.write('test','private');assert.equal(db.get('feature_rccws_test'),'private');assert.equal(db.get('test'),undefined);
 const host={_loli:{session:null},_featureCores:{CCCore:{invoke:op=>op==='version'?1:[]}},canvasWidth:936,canvasHeight:280,canvasImage:()=>'',invalidateCanvas(){},toast(){}};
 const manager=new AppPages(host,bridge);await manager.open('rccws');const p=manager.get();
 p.rcWsUrl='wss://example.invalid/ws';p.rcToken='test';p.rcConnect();
 assert.equal(p.rcStatusMessage,'');assert.ok(p.rcWs instanceof Socket,'CWS must construct the available native WebSocket');
 manager.destroy();
}
assert.equal(connections,3);
console.log('PASS CWS native transport constructors, static WebSocket, default exports, websocket-only and private storage');

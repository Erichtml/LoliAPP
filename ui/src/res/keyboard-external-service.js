import {createKeyboardSessions,validateKeyboardRequest} from './keyboard-external-session.js';
import {appid} from './version.js';
export function keyboardResultKey(id) {
  if (typeof id !== 'string' || !/^[A-Za-z0-9_-]{1,64}$/.test(id)) throw new Error('invalid_request');
  // Datas sanitizes names to alnum. Hex encoding avoids '-'/'_' collision.
  return 'kbexternal' + Array.from(id).map(c=>c.charCodeAt(0).toString(16).padStart(2,'0')).join('');
}
export function createExternalKeyboardService({server,Dbase,now=()=>Date.now(),onOpen,onClose=()=>{}}={}) {
  const transports=new Map(), persisted=new Map();
  let pageOpening=false, disposed=false, nativeAvailable=false, activePage=null, activeMode=null, activeParams=null, scannedStore=null, pageClosed=null;
  function drop(key) {
    try {if(Dbase && Dbase.removeDurable)Dbase.removeDurable(key);else if(Dbase && Dbase.remove)Dbase.remove(key);}catch(_){}
    persisted.delete(key);
  }
  function publish(params,payload) {
    if(params.inputMode==='password')return nativeAvailable;
    if(!Dbase || !Dbase.write)return false;
    const key=keyboardResultKey(params.id);
    try {if(Dbase.write(key,{...payload,expires:now()+60000})===false)return false; if(Dbase.flush && Dbase.flush()===false)return false;persisted.set(key,now()+60000);}catch(_){return false;}
    while(persisted.size>32)drop(persisted.keys().next().value);
    return true;
  }
  const sessions=createKeyboardSessions({now,
    onOpen:p=>{activeParams=p;activeMode=pageOpening?'page':'floating';if(!pageOpening){if(typeof onOpen!=='function')throw new Error('keyboard_unavailable');onOpen(p);}},
    onClose:(id,details)=>{const notify=pageClosed;pageClosed=null;activePage=null;activeMode=null;activeParams=null;onClose(id);if(notify && details.status!==200)notify(details);}});
  function result(id) {
    const validation=validateKeyboardRequest({id});if(validation.error)return null;
    const memory=sessions.result(id);if(memory)return memory;
    if(!Dbase)return null;
    try {
      const key=keyboardResultKey(id), raw=(Dbase.readFresh || Dbase.read).call(Dbase,key);
      if(!raw || typeof raw.expires!=='number' || raw.expires<=now()){if(raw)drop(key);return null;}
      if(typeof raw.value!=='string' || raw.value.length>4096 || typeof raw.cancelled!=='boolean')return null;
      return {value:raw.cancelled?'':raw.value,cancelled:raw.cancelled,ts:raw.ts};
    } catch(_){return null;}
  }
  function respond(id,status,payload) {
    transports.delete(id);
    try {return server.respond(id,status,JSON.stringify(payload),'application/json');}catch(_){return false;}
  }
  function handleEvent(event) {
    if(disposed || !event)return;
    if(event.type==='abort'){const detach=transports.get(event.id);transports.delete(event.id);if(detach)detach();return;}
    if(event.type!=='request')return;
    const headers=event.headers || {};
    if(Object.keys(headers).some(k=>k.toLowerCase()==='origin' || k.toLowerCase().startsWith('sec-fetch-'))){respond(event.id,403,{error:'browser_origin_denied'});return;}
    const hostKey=Object.keys(headers).find(k=>k.toLowerCase()==='host');
    if(hostKey && !/^(localhost|127\.0\.0\.1)(:[0-9]{1,5})?$/i.test(String(headers[hostKey]))){respond(event.id,403,{error:'invalid_host'});return;}
    if(event.method!=='GET'){respond(event.id,405,{error:'method_not_allowed'});return;}
    if(event.path==='/ping'){respond(event.id,200,{ok:1,api:'loli-keyboard',version:1,appid,page:'tools_keyboard',port:18090,requestIdEndpoint:'/request-id',resultPrefix:'kbexternal',resultEncoding:'ascii-hex',resultTtlMs:60000});return;}
    if(event.path==='/request-id') {
      let id=null;try{if(server && typeof server.createRequestId==='function')id=server.createRequestId();}catch(_){}
      if(typeof id!=='string' || !/^kb_[0-9a-f]{32}$/.test(id)){respond(event.id,503,{error:'secure_random_unavailable'});return;}
      respond(event.id,200,{requestId:id,appid});return;
    }
    const q=event.query || {};
    if(event.path==='/result'){
      if(validateKeyboardRequest({id:q.kbReq}).error){respond(event.id,400,{error:'invalid_request'});return;}
      const value=result(q.kbReq);respond(event.id,value?200:404,value || {error:'not_ready'});return;
    }
    if(event.path!=='/kb'){respond(event.id,404,{error:'not_found'});return;}
    let responded=false;
    const detach=sessions.request({id:q.kbReq,text:q.data,placeholder:q.placeholder,inputMode:q.inputMode,caller:q.caller},(status,payload)=>{
      responded=true;respond(event.id,status,payload);
    });
    if(!responded)transports.set(event.id,detach);
  }
  function openPage(options={},onEnded) {
    const raw={id:options.kbReq,text:typeof options.data==='object' && options.data ? options.data.text : options.data,
      placeholder:options.placeholder,inputMode:options.inputMode,caller:options.kbCaller};
    const checked=validateKeyboardRequest(raw);
    if(checked.error)return {ok:false,error:checked.error};
    const normalizedOptions={...options,kbReq:checked.params.id,data:{text:checked.params.text},placeholder:checked.params.placeholder,inputMode:checked.params.inputMode,kbCaller:checked.params.caller};
    if(options.externalHttp===true) {
      const same=activeParams && ['id','text','placeholder','inputMode','caller'].every(k=>activeParams[k]===checked.params[k]);
      if(!nativeAvailable || !same || (activeMode!=='floating' && !(activePage && activePage.http)))return {ok:false,error:'busy'};
      activeMode='page';activePage={...checked.params,http:true};pageClosed=onEnded;return {ok:true,options:normalizedOptions};
    }
    if(checked.params.inputMode==='password' && !nativeAvailable)return {ok:false,error:'password_requires_native_http'};
    if(activeMode==='floating')return {ok:false,error:'busy'};
    if(sessions.result(checked.params.id))return {ok:false,error:'already_completed'};
    let error='';pageOpening=true;
    try {sessions.request(raw,(status,payload)=>{if(status!==200)error=payload.error;});}
    finally {pageOpening=false;}
    if(error)return {ok:false,error};
    activePage=checked.params;pageClosed=onEnded;
    return {ok:true,options:normalizedOptions};
  }
  function complete(id,value) {
    if(activePage && activePage.id===id && !activePage.http) {
      if(!value || typeof value.value!=='string' || value.value.length>4096)return false;
      const payload={value:value.cancelled===true?'':value.value,cancelled:value.cancelled===true,ts:now()};
      if(!publish(activePage,payload) && !nativeAvailable)return false;
    }
    return sessions.complete(id,value);
  }
  function expire() {
    sessions.expire();for(const [key,until] of persisted)if(until<=now())drop(key);
  }
  function dispose(){if(disposed)return;disposed=true;sessions.dispose();transports.clear();for(const key of persisted.keys())drop(key);try{if(server)server.stop();}catch(_){} }
  function cleanPreviousResults() {
    if(!Dbase || Dbase===scannedStore || typeof Dbase.listFresh!=='function' || typeof Dbase.readFresh!=='function')return;
    scannedStore=Dbase;
    try {
      const keys=Dbase.listFresh();if(!Array.isArray(keys))return;
      for(const key of keys) {
        if(typeof key!=='string' || !/^kbexternal(?:[0-9a-f]{2}){1,64}$/.test(key))continue;
        const raw=Dbase.readFresh(key);
        if(!raw || typeof raw.expires!=='number' || raw.expires<=now())drop(key);
        else persisted.set(key,raw.expires);
      }
      while(persisted.size>32)drop(persisted.keys().next().value);
    }catch(_){}
  }
  function retryNative(nextServer,nextDbase) {
    if (disposed) return false;
    if (nextDbase) Dbase = nextDbase;
    cleanPreviousResults();
    if (nativeAvailable) return true;
    if (nextServer) server = nextServer;
    if(server && typeof server.start==='function' && typeof server.setEventCallback==='function') {
      try {server.setEventCallback(events=>{for(const e of events || [])handleEvent(e);});nativeAvailable=server.start({port:18090,bind:'127.0.0.1',holdTimeoutSec:60})===true;}catch(_){}
    }
    return nativeAvailable;
  }
  retryNative();
  return {get nativeAvailable(){return nativeAvailable;},handleEvent,openPage,complete,cancel:id=>sessions.complete(id,{value:'',cancelled:true}),result,expire,dispose,retryNative};
}
let singleton=null,host=null,pendingOpen=null,expiryTimer=null;
export function ensureExternalKeyboardService(bridgeModule) {
  const m=bridgeModule && (bridgeModule.default || bridgeModule) || {};
  const server=m.HttpServer;
  if(singleton){singleton.retryNative(server,m.Dbase || m.Datas);return singleton;}
  singleton=createExternalKeyboardService({server,Dbase:m.Dbase || m.Datas,
    onOpen:p=>{
      pendingOpen=p;
      if(host)host.open(p);
      else if(typeof $falcon!=='undefined' && $falcon.navTo)$falcon.navTo('tools_keyboard',{externalHttp:true,kbReq:p.id,data:p.text,placeholder:p.placeholder,inputMode:p.inputMode,kbCaller:p.caller});
      else throw new Error('keyboard_unavailable');
    },
    onClose:id=>{if(pendingOpen && pendingOpen.id===id){pendingOpen=null;if(host)host.close(id);}}});
  if(!expiryTimer && typeof setInterval==='function')expiryTimer=setInterval(()=>{if(singleton)singleton.expire();},1000);
  return singleton;
}
export function attachExternalKeyboardHost(bridgeModule,handlers) {
  const service=ensureExternalKeyboardService(bridgeModule);host=handlers;
  if(pendingOpen)host.open(pendingOpen);
  return ()=>{if(host===handlers){host=null;if(pendingOpen)service.complete(pendingOpen.id,{value:'',cancelled:true});}};
}
export function beginExternalKeyboardPage(options,bridgeModule,onEnded) {const result=ensureExternalKeyboardService(bridgeModule).openPage(options,onEnded);if(result.ok && options.externalHttp===true)pendingOpen=null;return result;}
export function finishExternalKeyboardPage(id,result) {return singleton ? singleton.complete(id,result) : false;}
export function completeExternalKeyboard(id,result) {return finishExternalKeyboardPage(id,result);}

export function disposeExternalKeyboardService() {
  if(expiryTimer){clearInterval(expiryTimer);expiryTimer=null;}
  if(singleton)singleton.dispose();
  singleton=null;host=null;pendingOpen=null;
}

export function cancelExternalKeyboardPage(id) {return singleton ? singleton.cancel(id) : false;}

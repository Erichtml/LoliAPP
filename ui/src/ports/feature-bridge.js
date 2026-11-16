// Private feature storage with read-once import; source apps are never written.
export function featureBridge(raw,kind,cores,session,options={}){
 raw=raw&&raw.Fetch?raw:raw&&raw.default||raw;
 const db=raw.Datas||raw.Dbase,prefix='feature_'+kind+'_',store={
  read(key){if(key==='sys_login_session')return session();const value=db.read(prefix+key);if(value!==null&&value!==undefined&&value!=='')return value&&value.__deleted?null:value;if(options.importLegacy===false)return null;const original=db.read(key);if(original!==null&&original!==undefined&&original!==''){const copy=JSON.parse(JSON.stringify(original));db.write(prefix+key,copy);return copy;}return null;},
  write(key,value){if(key==='sys_login_session')return;return db.write(prefix+key,value);},
  remove(key){return db.write(prefix+key,{__deleted:true});}
 };
 const exported=raw.Fetch;
 const fetch=typeof exported==='function'&&typeof exported.fetch!=='function'?new exported():exported;
 // Native modules may expose WebSocket on the class rather than its instance.
 if(fetch&&!fetch.WebSocket&&exported&&exported.WebSocket)fetch.WebSocket=exported.WebSocket;
 const result=Object.assign({},raw,cores,{Fetch:fetch,Datas:store,Dbase:store});
 // Do not leak the original default export: consumers unwrap it and would lose
 // both normalized transport and the feature's private storage namespace.
 delete result.default;
 return result;
}

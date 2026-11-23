// Return a private module facade. Never mutate the original exported classes.
export function isolateQQBridge(input,options={}) {
  const raw=input&&input.default?input.default:input;
  function instance(value,method){if(typeof value==='function'&&typeof value[method]!=='function')return new value();return value;}
  if(options.requirePrivate&&!options.store)throw new Error('独立存储模块缺失，请安装完整新版本');
  const db=instance(options.store||raw.Datas||raw.Dbase,'read');
  if(!db||typeof db.read!=='function'||typeof db.write!=='function')throw new Error('QQ storage unavailable');
  const read=db.read.bind(db),write=db.write.bind(db),PREFIX='framelab_qq_';
  const keys=typeof db.keys==='function'?db.keys.bind(db):()=>[];
  function parsed(v){if(typeof v==='string'){try{return JSON.parse(v);}catch(e){}}return v;}
  function valid(v){v=parsed(v);return v!==null&&v!==undefined&&v!==''&&!(v&&typeof v==='object'&&(v.error||v.errorMessage));}
  function clone(v){v=parsed(v);try{return JSON.parse(JSON.stringify(v));}catch(e){return v;}}
  const store={
    read(key){const k=String(key),own=read(PREFIX+k);if(valid(own)){const v=parsed(own);return v&&v.__labDeleted?null:clone(v);}if(options.importLegacy!==true||k==='sys_login_session')return null;const original=read(k);if(valid(original)){write(PREFIX+k,clone(original));return clone(original);}return null;},
    write(key,value){return write(PREFIX+String(key),value);},
    remove(key){return write(PREFIX+String(key),{__labDeleted:true});},
    keys(){const list=parsed(keys());return Array.isArray(list)?Array.from(new Set(list.map(String).filter(k=>k.indexOf(PREFIX)===0).map(k=>k.slice(PREFIX.length)))):[];},
    flush(){return typeof db.flush==='function'?db.flush():true;}
  };
  const result=Object.assign({},raw,{Datas:store,Dbase:store});
  const F=raw.Fetch;result.Fetch=instance(F,'fetch');
  if(result.Fetch&&F&&F.WebSocket&&!result.Fetch.WebSocket)result.Fetch.WebSocket=F.WebSocket;
  result.Shell=instance(raw.Shell,'exec');
  result.Video=instance(raw.Video,'play');
  return result;
}

import { makeQqScopeId, encodeQqPhysicalId, isQqChatStorageKey, scopeStorageKey, createScopedQqStore, purgeQqScope } from './qq-storage-scope.js';

// Device metadata, never scoped and never contains messages, credentials or file contents.
export const QQ_SCOPE_MANIFEST_PREFIX = 'qq_scope_manifest_';
const registries = new WeakMap();
function error(code, unsupported = false) { const e = new Error(code); e.code = code; if (unsupported) e.unsupported = true; return e; }
function requireValue(condition, code) { if (!condition) throw error(code); }
function parse(value) { if (typeof value !== 'string') return value; try { return JSON.parse(value); } catch (_) { throw error('QQ_MANIFEST_INVALID'); } }
function present(v) { return v !== null && v !== undefined && v !== ''; }
function registry(dbase) { let r = registries.get(dbase); if (!r) { r = new Map(); registries.set(dbase,r); } return r; }
function manifestKey(scopeId) { return QQ_SCOPE_MANIFEST_PREFIX + encodeQqPhysicalId(scopeId); }
// Bridge convention: synchronous return, Promise, or success/failure callbacks; callback APIs
// must declare callback parameters. Async no-return APIs need an explicit Promise adapter.
function call(target, name, args = []) {
  if (!target || typeof target[name] !== 'function') return Promise.reject(error('QQ_CLEANUP_UNSUPPORTED',true));
  return new Promise((resolve,reject) => {
    let done = false;
    const timer = setTimeout(() => finish(error('QQ_STORAGE_IO_TIMEOUT')),10000);
    function finish(e,v) { if(done)return;done=true;clearTimeout(timer);e?reject(e):resolve(v); }
    try {
      const v=target[name].call(target,...args,v=>finish(null,v),()=>finish(error('QQ_STORAGE_IO_FAILED')));
      if(v && typeof v.then==='function')v.then(v=>finish(null,v),()=>finish(error('QQ_STORAGE_IO_FAILED')));
      else if(v!==undefined || target[name].length<=args.length)finish(null,v);
    } catch (_) { finish(error('QQ_STORAGE_IO_FAILED')); }
  });
}
function validateRecord(value,scopeId) {
  const record=parse(value);
  requireValue(record && record.scopeId===scopeId && Array.isArray(record.keys)
    && record.keys.every(isQqChatStorageKey), 'QQ_MANIFEST_INVALID');
  return [...new Set(record.keys)];
}
function validateInventory(value,scopeId) {
  requireValue(value && value.scopeId===scopeId && value.confirmed===true && value.complete===true
    && value.mediaComplete===true && Array.isArray(value.keys) && value.keys.every(isQqChatStorageKey)
    && Array.isArray(value.files),'QQ_CLEANUP_INVENTORY_INCOMPLETE');
  return {scopeId,keys:[...new Set(value.keys)],files:value.files.map(f=>({...f,owners:f.owners && [...f.owners]}))};
}
/** Synchronous handle, asynchronous initialization: ALWAYS await store.ready before use.
 * Optional trusted dbase.collectLegacyManifest({dbase,scopeId}) grants old-owner fallback;
 * no hook => no legacy reads. It must return confirmed complete keys AND media evidence.
 * A hook for another scope grants nothing. Actual registered keys survive restart without
 * enumeration. Native bridge wrappers must be shared across foreground/background callers.
 */
export function attachQqScopedStore(dbase,{accountId,qqUin,instanceId}={}) {
  const scopeId=makeQqScopeId({accountId,qqUin,instanceId});
  requireValue(dbase && typeof dbase.read==='function' && typeof dbase.write==='function','QQ_STORE_INVALID');
  const r=registry(dbase);let state=r.get(scopeId);
  if(state && state.locked)throw error('SCOPE_CLEANUP_LOCKED');
  if(!state) {
    state={scopeId,keys:new Set(),stores:new Set(),pending:new Set(),failure:null,locked:false,initialized:false,legacy:null};r.set(scopeId,state);
    state.ready=(async()=>{
      const key=manifestKey(scopeId);
      if(typeof dbase.hydrate==='function')await call(dbase,'hydrate',[[key]]);
      const saved=await call(dbase,'read',[key]);
      if(present(saved))validateRecord(saved,scopeId).forEach(k=>state.keys.add(k));
      if(typeof dbase.collectLegacyManifest==='function') {
        const legacy=await dbase.collectLegacyManifest({dbase,scopeId});
        if(legacy && legacy.scopeId===scopeId)state.legacy=validateInventory(legacy,scopeId);
      }
      state.initialized=true;
    })();
  }
  let inner=createScopedQqStore(dbase,{scopeId});
  function track(p) {
    const tracked=Promise.resolve(p).then(v=>{if(v===false)throw error('QQ_MANIFEST_WRITE_FAILED');},e=>{throw e;})
      .catch(e=>{state.failure=e;}).finally(()=>state.pending.delete(tracked));
    state.pending.add(tracked);return tracked;
  }
  function register(key) {
    if(state.keys.has(key))return true;
    state.keys.add(key);
    // Register before emitting chat IO. Over-inventory after a failed write is safe;
    // missing inventory after a successful write is not. Sticky errors block cleanup.
    const record={scopeId,keys:[...state.keys]};
    let result;
    try {
      if(dbase.write.length>2) { track(call(dbase,'write',[manifestKey(scopeId),record]));return true; }
      result=dbase.write.call(dbase,manifestKey(scopeId),record);
      if(result===false)throw error('QQ_MANIFEST_WRITE_FAILED');
      if(result && typeof result.then==='function')track(result);
    } catch (_) { state.failure=error('QQ_MANIFEST_WRITE_FAILED');return false; }
    return true;
  }
  const store={
    scopeId,
    isActive:()=>inner.isActive() && !state.locked,
    invalidate:()=>inner.invalidate(),
    read:(...args)=>state.initialized && !state.locked ? inner.read(...args) : undefined,
    write(key,value,...args) {
      if(!state.initialized || state.locked || !inner.isActive() || state.failure)return false;
      if(isQqChatStorageKey(key) && !register(key))return false;
      // Track callback-based writes too, even when invalidation suppresses the user's callback.
      if(dbase.write.length>2) {
        // 与 createScopedQqStore 用同一个映射：之前这里另造了「qq_scope_ + encodeURIComponent(scopeId) + :key」，
        // 既和读路径对不上，也会随 scope 元组变长撞上文件系统 255 字节上限。
        const p=call(dbase,'write',[scopeStorageKey(scopeId,key),value]);
        track(p);p.then(v=>{if(store.isActive() && typeof args[0]==='function')args[0](v);},()=>{if(store.isActive() && typeof args[1]==='function')args[1](error('QQ_STORAGE_IO_FAILED'));});return true;
      }
      const result=inner.write(key,value,...args);
      if(result && typeof result.then==='function')track(result);
      if(result===false)state.failure=error('QQ_STORAGE_WRITE_FAILED');
      return result;
    },
    async hydrate(keys) { await store.ready;return inner.hydrate(keys).then(()=>store); },
    async flush() {
      await state.ready;
      while(state.pending.size)await Promise.all([...state.pending]);
      if(state.failure)throw state.failure;
      requireValue(typeof dbase.flush==='function','QQ_CLEANUP_UNSUPPORTED');
      if(await call(dbase,'flush')===false)throw error('QQ_FLUSH_FAILED');
      return store;
    },
  };
  state.stores.add(store);
  store.ready=state.ready.then(()=>{
    const wasActive=inner.isActive();
    inner=createScopedQqStore(dbase,{scopeId,legacyOwner:state.legacy && {scopeId,confirmed:true,keys:state.legacy.keys}});
    if(state.locked || !wasActive)inner.invalidate();
    return store;
  });
  return store;
}
/** Read only an explicitly confirmed owner's actual key allowlist. No enumeration, no
 * blind prefix sweep. Returns complete:false: graph traversal cannot prove orphan keys or
 * unindexed historical media absent; collectLegacyManifest must provide that evidence.
 * Archive meta uses existing zero-based `sealed` + `openCount` layout.
 */
export async function scanConfirmedQqLegacyKeys(dbase,owner,{maxKeys=4096,maxPages=256}={}) {
  requireValue(owner && owner.confirmed===true && typeof owner.scopeId==='string' && Array.isArray(owner.keys)
    && owner.keys.every(isQqChatStorageKey),'QQ_LEGACY_OWNER_UNCONFIRMED');
  requireValue(Number.isSafeInteger(maxKeys)&&maxKeys>0&&maxKeys<=4096&&Number.isSafeInteger(maxPages)&&maxPages>0&&maxPages<=256,'QQ_LEGACY_SCAN_LIMIT');
  requireValue(owner.keys.length<=maxKeys,'QQ_LEGACY_SCAN_LIMIT');
  const allowed=new Set(owner.keys), found=new Set(), cache=new Map();
  async function read(key) {
    if(!allowed.has(key))return undefined;
    if(cache.has(key))return cache.get(key);
    if(typeof dbase.hydrate==='function')await call(dbase,'hydrate',[[key]]);
    const value=parse(await call(dbase,'read',[key]));cache.set(key,value);
    if(present(value))found.add(key);return value;
  }
  // Read actual keys only; the allowlist itself already bounds the entire scan.
  for(const key of allowed)await read(key);
  const chats=await read('ob_chat_list'),friends=await read('ob_bg_friends'),groups=await read('ob_bg_groups');
  const candidates=[];
  if(Array.isArray(chats))for(const c of chats)if(c && ['private','group'].includes(c.type))candidates.push({type:c.type,id:c.id});
  if(Array.isArray(friends))for(const f of friends)if(f)candidates.push({type:'private',id:f.user_id || f.id});
  if(Array.isArray(groups))for(const g of groups)if(g)candidates.push({type:'group',id:g.group_id || g.id});
  requireValue(candidates.length<=maxKeys,'QQ_LEGACY_SCAN_LIMIT');
  for(const c of candidates) {
    if(c.id===undefined || c.id===null)continue;
    const suffix=c.type+'_'+String(c.id);
    await read('ob_msg_'+suffix);await read('ob_read_'+suffix);
    if(c.type==='group')await read('ob_group_members_'+c.id);
    const meta=await read('ob_msgarc_meta_'+suffix);
    if(meta) {
      const sealed=Number(meta.sealed || 0),openCount=Number(meta.openCount || 0);
      requireValue(Number.isSafeInteger(sealed)&&sealed>=0&&Number.isSafeInteger(openCount)&&openCount>=0&&sealed+(openCount>0?1:0)<=maxPages,'QQ_LEGACY_SCAN_LIMIT');
      for(let page=0;page<sealed+(openCount>0?1:0);page++)await read('ob_msgarc_'+suffix+'_'+page);
    }
  }
  return {scopeId:owner.scopeId,confirmed:true,complete:false,keys:[...found],files:[],mediaComplete:false};
}
/** PREPARE ONLY, no deletion. operation={oldScopeId,confirmed:true,producersStopped:true,
 * collectLegacyManifest,collectScopeManifest}; both hooks are trusted local collectors.
 * Legacy collector returns {scopeId,confirmed:true,complete:true,mediaComplete:true,keys:[],files:[]}.
 * Scope collector returns the same shape except keys are taken from registered metadata.
 * mediaComplete must prove no unindexed historical cache (even if files=[]).
 * fileOps keeps exists/remove/realpath/lstat/trustedRoot and adds capabilities:
 * {noFollow:true,stat:true,delete:true}; the native remove enforces no-follow atomically.
 * Main thread must verify these against actual host APIs, not set flags optimistically.
 * Return {scopeId,manifest,purge}; only awaited purge() success permits cleanup-ack.
 */
export async function prepareQqLocalCleanup(dbase,{operation,fileOps}={}) {
  requireValue(operation && operation.confirmed===true && operation.producersStopped===true
    && typeof operation.oldScopeId==='string','QQ_CLEANUP_OPERATION_UNCONFIRMED');
  requireValue(typeof operation.collectLegacyManifest==='function' && typeof operation.collectScopeManifest==='function','QQ_CLEANUP_COLLECTOR_MISSING');
  {
    const caps=fileOps && fileOps.capabilities;
    if(!caps || caps.noFollow!==true || caps.stat!==true || caps.delete!==true
      || !['exists','remove','realpath','lstat'].every(k=>typeof fileOps[k]==='function'))throw error('QQ_CLEANUP_UNSUPPORTED',true);
  }
  const scopeId=operation.oldScopeId,r=registry(dbase);let state=r.get(scopeId);
  if(state) {
    state.locked=true;for(const store of state.stores)store.invalidate();
    await state.ready;
    // One shared flush drains all tracked writes across foreground/background wrappers.
    const first=state.stores.values().next().value;if(first)await first.flush();
  } else {
    const key=manifestKey(scopeId);
    if(typeof dbase.hydrate==='function')await call(dbase,'hydrate',[[key]]);
    const value=await call(dbase,'read',[key]);requireValue(present(value),'QQ_MANIFEST_MISSING');
    state={scopeId,keys:new Set(validateRecord(value,scopeId)),stores:new Set(),locked:true};r.set(scopeId,state);
    requireValue(typeof dbase.flush==='function','QQ_CLEANUP_UNSUPPORTED');if(await call(dbase,'flush')===false)throw error('QQ_FLUSH_FAILED');
  }
  const legacy=validateInventory(await operation.collectLegacyManifest({dbase,scopeId}),scopeId);
  const collected=await operation.collectScopeManifest({dbase,scopeId,keys:[...state.keys]});
  const scoped=validateInventory({...collected,keys:[...state.keys]},scopeId);
  const files=[...scoped.files,...legacy.files];
  if(files.length && !fileOps)throw error('QQ_CLEANUP_UNSUPPORTED',true);
  requireValue(typeof dbase.remove==='function' && typeof dbase.readFresh==='function','QQ_CLEANUP_UNSUPPORTED');
  const manifest={scopeId,confirmed:true,complete:true,keys:[...[...state.keys].map(key=>({key,scopeId})),...legacy.keys.map(key=>({key,scopeId,legacy:true}))],
    legacyOwner:{scopeId,confirmed:true,keys:legacy.keys},files};
  // Freeze the inventory: async collectors/callers cannot replace a vetted old file with a new file.
  for(const f of files) { requireValue(f.scopeId===scopeId && f.exclusive===true,'QQ_CLEANUP_FILE_UNOWNED');if(f.owners)Object.freeze(f.owners);Object.freeze(f); }
  manifest.keys.forEach(Object.freeze);Object.freeze(manifest.keys);Object.freeze(files);Object.freeze(manifest.legacyOwner.keys);Object.freeze(manifest.legacyOwner);Object.freeze(manifest);
  return {scopeId,manifest,purge:()=>purgeQqScope({dbase,scopeId,manifest,fileOps})};
}




import { attachQqScopedStore, prepareQqLocalCleanup, QQ_SCOPE_MANIFEST_PREFIX } from './qq-switch-storage.js';
import { makeQqScopeId, encodeQqPhysicalId, isQqChatStorageKey } from './qq-storage-scope.js';
const runtimes = new Map();
const OWNER_KEY='qq_legacy_owner_v2';
const adapters=new WeakMap();
const LOCAL_CLEANUP_PREPARED='qq_switch_cleanup_prepared';
const LOCAL_CLEANUP_DONE='qq_switch_cleanup_done_';
function error(code){const e=new Error(code);e.code=code;return e;}
function parsed(value){if(typeof value!=='string')return value;try{return JSON.parse(value);}catch(_){return null;}}
export function registerQqRuntime({scopeId,stop}={}){if(!scopeId||typeof stop!=='function')throw error('QQ_RUNTIME_INVALID');const set=runtimes.get(scopeId)||new Set();set.add(stop);runtimes.set(scopeId,set);return()=>{set.delete(stop);if(!set.size)runtimes.delete(scopeId);};}
export async function stopQqRuntime(scopeId){await Promise.all([...(runtimes.get(String(scopeId))||[])].map(stop=>Promise.resolve().then(stop)));}
function nativeReady(native){return native&&['qqCleanupCapabilities','removeDurable','readFresh','listFresh','flush','mediaList','mediaInspect','mediaRemove'].every(k=>typeof native[k]==='function');}
function nativeAdapter(dbase,native){
 if(adapters.has(dbase))return adapters.get(dbase);
 const adapter={read:key=>{const value=native.read(key);return value===null||value===undefined||value===''?dbase.read(key):value;},write:(key,value)=>{if(dbase.write(key,value)===false)return false;return dbase===native?true:native.write(key,value)!==false;},hydrate:typeof dbase.hydrate==='function'?keys=>dbase.hydrate(keys):undefined,
  async flush(){if(typeof dbase.flush==='function'&&await dbase.flush()===false)throw error('QQ_CLEANUP_FLUSH_FAILED');if(await native.flush()!==true)throw error('QQ_CLEANUP_FLUSH_FAILED');return true;},
  async readFresh(key){const value=await native.readFresh(key);if(dbase!==native){if(typeof dbase.readFresh!=='function')throw error('QQ_REPLICA_CLEANUP_UNSUPPORTED');const replica=await dbase.readFresh(key);if(value==null&&replica!=null)return replica;}return value;},
  async remove(key){if(dbase!==native){if(typeof dbase.remove!=='function')throw error('QQ_REPLICA_CLEANUP_UNSUPPORTED');if(await dbase.remove(key)===false)throw error('QQ_CLEANUP_DELETE_FAILED');}if(await native.removeDurable(key)!==true)throw error('QQ_CLEANUP_DELETE_FAILED');return true;},
 };
 adapters.set(dbase,adapter);return adapter;
}
async function legacyInventory(native,scopeId,replica=null){const owner=parsed(await native.readFresh(OWNER_KEY));const nativeKeys=owner?.scopeId===scopeId?((await native.listFresh())||[]).filter(isQqChatStorageKey):[];const replicaKeys=owner?.scopeId===scopeId&&replica&&typeof replica.listFresh==='function'?(await replica.listFresh()).filter(isQqChatStorageKey):[];return {scopeId,confirmed:true,complete:true,mediaComplete:true,keys:[...new Set([...nativeKeys,...replicaKeys])],files:[]};}
function nativeFileOps(native){return {trustedRoot:'/userdisk/loli/qqbot-media',capabilities:{noFollow:true,stat:true,delete:true},
 exists:async path=>(await native.mediaInspect(path))?.exists===true,
 realpath:async path=>{if(path==='/userdisk/loli/qqbot-media')return path;const info=await native.mediaInspect(path);if(info?.isSymbolicLink)throw error('QQ_CLEANUP_LINK_PATH');return info?.realpath||path;},
 lstat:async path=>{const info=await native.mediaInspect(path);return {nlink:info?.nlink,isFile:()=>info?.isFile===true,isSymbolicLink:()=>info?.isSymbolicLink===true};},
 remove:async path=>{if(await native.mediaRemove(path)!==true)throw error('QQ_CLEANUP_DELETE_FAILED');return true;},
 };}
export async function configureQqChatStore({dbase,nativeStore,binding}={}){
 const scopeId=makeQqScopeId(binding);if(!dbase||!nativeStore)throw error('QQ_NATIVE_STORE_MISSING');
 let owner=parsed(nativeStore.read(OWNER_KEY));
 if(!owner){owner={scopeId};if(nativeStore.write(OWNER_KEY,owner)===false)throw error('QQ_SCOPE_OWNER_WRITE_FAILED');if(typeof nativeStore.flush==='function'&&await nativeStore.flush()===false)throw error('QQ_SCOPE_OWNER_WRITE_FAILED');}
 const adapter=nativeReady(nativeStore)?nativeAdapter(dbase,nativeStore):dbase;
 if(nativeReady(nativeStore))adapter.collectLegacyManifest=async()=>legacyInventory(nativeStore,scopeId,dbase);
 const store=attachQqScopedStore(adapter,binding);await store.ready;return store;
}
export function createQqNativeCleanupProvider({dbase,nativeStore}={}){
 const native=nativeStore;
 return {async verify(binding){const scopeId=makeQqScopeId(binding);if(!nativeReady(native))throw error('QQ_CLEANUP_UNSUPPORTED');const caps=await native.qqCleanupCapabilities();if(!caps||caps.version!==1||caps.durableStore!==true||caps.enumerate!==true||caps.noFollow!==true||caps.mediaRoot!=='/userdisk/loli/qqbot-media')throw error('QQ_CLEANUP_UNSUPPORTED');if(dbase!==native&&(!dbase?.remove||!dbase?.readFresh))throw error('QQ_REPLICA_CLEANUP_UNSUPPORTED');if(await native.flush()!==true)throw error('QQ_CLEANUP_FLUSH_FAILED');
 const checkpoint=parsed(await native.readFresh(LOCAL_CLEANUP_PREPARED));
 if(checkpoint?.scopeId===scopeId&&checkpoint.purged===true)return true;
 const files=await native.mediaList();if(!Array.isArray(files)||files.some(f=>!f?.isFile||f.isSymbolicLink||f.nlink!==1))throw error('QQ_MEDIA_INVENTORY_UNSAFE');
 const keys=await native.listFresh();if(!Array.isArray(keys))throw error('QQ_CLEANUP_INVENTORY_FAILED');
 if(dbase!==native){if(typeof dbase.listFresh!=='function')throw error('QQ_REPLICA_CLEANUP_UNSUPPORTED');const replica=await dbase.listFresh();if(!Array.isArray(replica))throw error('QQ_CLEANUP_INVENTORY_FAILED');}
 native.write(LOCAL_CLEANUP_PREPARED,{scopeId,files:files.map(f=>f.path)});if(await native.flush()!==true)throw error('QQ_CLEANUP_FLUSH_FAILED');return true;},
 async cleanup(operation){const scopeId=String(operation?.oldScopeId||'');if(operation?.status!=='cleaning_old_data'||!scopeId)throw error('QQ_CLEANUP_OPERATION_INVALID');const doneKey=LOCAL_CLEANUP_DONE+encodeQqPhysicalId(scopeId);if((await native.readFresh(doneKey))!=null)return {ok:true,retried:true};await stopQqRuntime(scopeId);
  const checkpoint=parsed(await native.readFresh(LOCAL_CLEANUP_PREPARED));
  if(checkpoint?.scopeId===scopeId&&checkpoint.purged===true){
   const recordKey=QQ_SCOPE_MANIFEST_PREFIX+encodeQqPhysicalId(scopeId);
   if(await native.removeDurable(recordKey)!==true)throw error('QQ_MANIFEST_CLEANUP_FAILED');
   const owner=parsed(await native.readFresh(OWNER_KEY));if(owner?.scopeId===scopeId&&await native.removeDurable(OWNER_KEY)!==true)throw error('QQ_SCOPE_OWNER_CLEANUP_FAILED');
   if(native.write(doneKey,{scopeId,done:true})===false||await native.flush()!==true)throw error('QQ_CLEANUP_DONE_MARKER_FAILED');
   if(await native.removeDurable(LOCAL_CLEANUP_PREPARED)!==true)throw error('QQ_MANIFEST_CLEANUP_FAILED');return {ok:true,retried:true};
  }
  const adapter=nativeAdapter(dbase,native);const legacy=await legacyInventory(native,scopeId,dbase);const recordKey=QQ_SCOPE_MANIFEST_PREFIX+encodeQqPhysicalId(scopeId);let record=parsed(await native.readFresh(recordKey));
  // Legacy-only installations have a confirmed current owner but no scoped manifest yet.
  const owner=parsed(await native.readFresh(OWNER_KEY));if(!record&&owner?.scopeId===scopeId){record={scopeId,keys:[]};native.write(recordKey,record);await native.flush();}if(!record)throw error('QQ_MANIFEST_MISSING');
  const media=await native.mediaList();if(!Array.isArray(media))throw error('QQ_MEDIA_INVENTORY_FAILED');
  const preparedRecord=parsed(await native.readFresh(LOCAL_CLEANUP_PREPARED));if(preparedRecord?.scopeId!==scopeId||!Array.isArray(preparedRecord.files))throw error('QQ_CLEANUP_PREFLIGHT_MISSING');
  if(media.some(f=>!preparedRecord.files.includes(f.path)))throw error('QQ_MEDIA_INVENTORY_CHANGED');
  const files=media.map(info=>{if(!info?.isFile||info.isSymbolicLink||info.nlink!==1)throw error('QQ_MEDIA_INVENTORY_UNSAFE');return {path:info.path,scopeId,exclusive:true,owners:[scopeId]};});
  const inventory={scopeId,confirmed:true,complete:true,mediaComplete:true,keys:[],files};
  const prepared=await prepareQqLocalCleanup(adapter,{operation:{oldScopeId:scopeId,confirmed:true,producersStopped:true,collectLegacyManifest:async()=>legacy,collectScopeManifest:async()=>inventory},fileOps:nativeFileOps(native)});
  await prepared.purge();
  // Persist a content-free checkpoint before removing inventories, so finalization can resume.
  if(native.write(LOCAL_CLEANUP_PREPARED,{scopeId,files:[],purged:true})===false||await native.flush()!==true)throw error('QQ_CLEANUP_CHECKPOINT_FAILED');
  if(await native.removeDurable(recordKey)!==true)throw error('QQ_MANIFEST_CLEANUP_FAILED');if(owner?.scopeId===scopeId&&await native.removeDurable(OWNER_KEY)!==true)throw error('QQ_SCOPE_OWNER_CLEANUP_FAILED');
  if(native.write(doneKey,{scopeId,done:true})===false||await native.flush()!==true)throw error('QQ_CLEANUP_DONE_MARKER_FAILED');if(await native.removeDurable(LOCAL_CLEANUP_PREPARED)!==true)throw error('QQ_MANIFEST_CLEANUP_FAILED');return {ok:true};
 }};
}


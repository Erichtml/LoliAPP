import {rcNormalizeWsUrl} from './cc/rccws';
const KEY='framelab_cws_servers_v1';
export function readCwsProfiles(raw){
 const db=raw.Datas||raw.Dbase;let saved;try{saved=db?.read(KEY);}catch(e){}
 const profiles=Array.isArray(saved?.profiles)?saved.profiles.filter(p=>p&&/^[a-z0-9_-]{1,48}$/.test(p.id)&&typeof p.name==='string').slice(0,16):[];
 if(!profiles.some(p=>p.id==='default'))profiles.unshift({id:'default',name:'默认服务器'});
 return {profiles,current:profiles.some(p=>p.id===saved?.current)?saved.current:'default'};
}
export function saveCwsProfiles(manager){const db=manager.bridge.Datas||manager.bridge.Dbase;db.write(KEY,manager.cwsProfiles);}
export async function selectCwsProfile(manager,id){
 if(!manager.cwsProfiles.profiles.some(p=>p.id===id)||id===manager.cwsProfiles.current)return;
 // Tear down old socket, echo waiters, streaming buffers and lifecycle hooks
 // before constructing a controller in a different storage namespace.
 const old=manager.get('rccws');if(old){old.saveRccwsSettings();old.rcDisconnect();manager.close('rccws');}
 manager.cwsProfiles.current=id;saveCwsProfiles(manager);await manager.open('rccws');
}
export async function addCwsProfile(manager){
 if(manager.cwsProfiles.profiles.length>=16){manager.host.toast('最多保存 16 台服务器');return;}
 const name=await manager.openKeyboard('');if(name===null)return;
 const input=await manager.openKeyboard('wss://');if(input===null)return;
 const wsUrl=rcNormalizeWsUrl(input);if(!wsUrl){manager.host.toast('服务器地址无效');return;}
 const token=await manager.openKeyboard('');if(token===null)return;
 const id='s'+Date.now().toString(36)+Math.random().toString(36).slice(2,6),db=manager.bridge.Datas||manager.bridge.Dbase;
 db.write('feature_rccws_'+id+'_rccws_config',{wsUrl,token:token.trim(),history:[]});
 manager.cwsProfiles.profiles.push({id,name:name.trim().slice(0,60)||wsUrl.replace(/^wss?:\/\//,'').split('/')[0]});saveCwsProfiles(manager);await selectCwsProfile(manager,id);
}

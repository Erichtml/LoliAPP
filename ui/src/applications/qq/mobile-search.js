import {qqMsgArchiveMetaKey,qqMsgArchivePageKey} from './res/qq-message-archive';
import {setTimeout} from '../../compat/falcon/runtime-timers';
import {chatKey} from './mobile-state';
function read(db,key){try{const v=db?.read(key);return typeof v==='string'?JSON.parse(v):v;}catch(e){return null;}}
export function searchMatch(v,m){const query=String(v._messageQuery||'').trim().toLowerCase();if(query&&!String((m.senderName||'')+' '+(m.text||'')).toLowerCase().includes(query))return false;const kind=v._qqSearchKind||'all';if(kind!=='all'){let parts=m.parts||[];try{parts=v.getMsgParts?.(m)||parts;}catch(e){}if(!parts.some(p=>kind==='image'?['image','mface'].includes(p.type):p.type===kind))return false;}const date=v._qqSearchDate;if(date){const time=Number(m.time)||0,d=new Date(time<1e12?time*1000:time);const key=d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0');if(date!==key)return false;}return true;}
// Read one archive page per scheduler turn; stale searches cannot update a new
// conversation. Store only a bounded result window and an exact total count.
export async function searchHistory(v){
 const owner=v.currentChat&&{...v.currentChat};if(!owner)return;const generation=(v._qqSearchGeneration||0)+1;v._qqSearchGeneration=generation;v._qqSearchResults=[];v._qqSearchTotal=0;v._qqSearchBusy=true;v._panelOffset=0;const results=[],seen=new Set();
 const active=()=>v._qqSearchGeneration===generation&&chatKey(v.currentChat)===chatKey(owner)&&v._panel==='searchMessages'&&!v._hidden;
 function ingest(rows){for(const m of rows||[]){if(!m)continue;const k=String(m.msgId||m.localId||[m.time,m.senderId,m.text].join('|'));if(seen.has(k))continue;seen.add(k);if(searchMatch(v,m)){v._qqSearchTotal++;if(results.length<300)results.push(m);}}}
 ingest((v.messages||[]).slice().reverse());
 const meta=read(v.$qqDbase,qqMsgArchiveMetaKey(owner.type,owner.id)),last=Math.max(-1,Number(meta?.sealed??-1));
 for(let page=last;page>=0;page--){if(!active())return;const rows=read(v.$qqDbase,qqMsgArchivePageKey(owner.type,owner.id,page));if(Array.isArray(rows))ingest(rows.slice().reverse());v._qqSearchResults=results.slice();v.invalidateCanvas();await new Promise(resolve=>setTimeout(resolve,0));}
 if(active()){v._qqSearchResults=results;v._qqSearchBusy=false;v.invalidateCanvas();}
}

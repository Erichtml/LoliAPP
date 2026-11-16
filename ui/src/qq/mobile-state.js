// Drafts are private QQ state, keyed by chat type AND ID. No native timers.
export const chatKey=c=>c&&c.id!=null?String(c.type||'private')+':'+String(c.id):'';
const KEY='qq_mobile_drafts_v1';
export function loadDrafts(v){if(v._qqDrafts)return;let stored;try{stored=v.$qqDbase?.read(KEY);}catch(e){}v._qqDrafts=stored&&typeof stored==='object'&&!Array.isArray(stored)?stored:{};}
export function saveDraft(v){loadDrafts(v);const key=chatKey(v.currentChat);if(!key)return;const images=(v.pendingImages||[]).filter(x=>typeof x==='string');v._qqDrafts={...v._qqDrafts,[key]:{text:String(v._draft||''),images,at:Date.now()}};try{v.$qqDbase?.write(KEY,v._qqDrafts);}catch(e){}}
export function restoreDraft(v){loadDrafts(v);const d=v._qqDrafts[chatKey(v.currentChat)];v._draft=String(d?.text||'');v.pendingImages=Array.isArray(d?.images)?d.images.slice():[];}
export function selectDraftChat(v,chat,select){saveDraft(v);select.call(v,chat);restoreDraft(v);}
export function insertDraft(v,value){v._draft=String(v._draft||'')+String(value||'');saveDraft(v);}
export function chatPreferences(v){if(!v._qqChatPrefs){try{v._qqChatPrefs=v.$qqDbase?.read('qq_mobile_chat_prefs')||{};}catch(e){v._qqChatPrefs={};}}return v._qqChatPrefs;}
export function changeChatPreference(v,chat,key,value){const prefs=chatPreferences(v),id=chatKey(chat);v._qqChatPrefs={...prefs,[id]:{...prefs[id],[key]:value}};v.$qqDbase?.write('qq_mobile_chat_prefs',v._qqChatPrefs);}
export function sortedChats(v,rows){const prefs=chatPreferences(v);return rows.map((c,i)=>({c,i})).sort((a,b)=>Number(!!prefs[chatKey(b.c)]?.pinned)-Number(!!prefs[chatKey(a.c)]?.pinned)||a.i-b.i).map(x=>x.c);}

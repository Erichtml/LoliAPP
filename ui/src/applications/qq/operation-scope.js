import {chatKey} from './mobile-state';

// A request belongs to one visible chat, QQ identity and local account epoch.
// Checking only chat IDs misses private/group collisions and leave/return races.
const identity=v=>String(v._loli?.session?.cookie||'');
export function captureScope(v){
 return {generation:v._qqTransferGeneration||0,chat:chatKey(v.currentChat),self:String(v.selfId||''),identity:identity(v)};
}
export function scopeCurrent(v,scope){
 return !!scope&&!v._hidden&&v._alive!==false&&(v._qqTransferGeneration||0)===scope.generation&&chatKey(v.currentChat)===scope.chat&&String(v.selfId||'')===scope.self&&identity(v)===scope.identity;
}

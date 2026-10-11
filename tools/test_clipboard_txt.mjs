import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
const base='';
function page(name){
 const file=base+'ui/src/pages/tools/'+name+'.vue'; const source=fs.readFileSync(fs.existsSync(file)?file:'ui/src/pages/tools/'+name+'.vue','utf8');
 let script=source.match(/<script>([\s\S]*?)<\/script>/)[1].replace(/^import[\s\S]*?from\s+['"][^'"]+['"];?\s*$/gm,'').replace('export default','const page =');
 let next=0; const timers=new Map();
 const p=vm.runInNewContext(script+'\npage',{require(){return {};},setInterval(fn){timers.set(next,fn);return next++;},clearInterval(id){timers.delete(id);},console,setTimeout(){return 99;},clearTimeout(){}});
 const notices=[];let entries=[];const db={clipboard(op,text){if(op==='clear')entries=[];if(op==='add'||op==='remove')entries=entries.filter(v=>v!==text);if(op==='add'&&text)entries.unshift(text);return entries.slice(0,50);}};
 const ctx={...p.methods,Dbase:db,clipboard:'',clipboardHistory:[],clipMaxHistory:50,clipboardRefreshTimer:null,notices,notifyClipboardError(){notices.push('failed');}};
 return {ctx,p,db,timers,notices};
}
for(const name of ['keyboard','shell']){
 test(name+': atomic operations preserve other writers',()=>{const {ctx,db}=page(name);ctx.addToClipboardHistory('old');db.clipboard('add','external');ctx.removeClipItem(0);assert.deepEqual(db.clipboard('read'),['external']);ctx.clearClipboardHistory();db.clipboard('add','new');ctx.loadClipboardHistory();assert.deepEqual(Array.from(ctx.clipboardHistory),['new']);});
 test(name+': failed copy keeps confirmed state and reports error',()=>{const {ctx,notices}=page(name);ctx.clipboard='confirmed';ctx.clipboardHistory=['confirmed'];ctx.Dbase.clipboard=()=>{throw Error('disk');};assert.equal(ctx.addToClipboardHistory('uncommitted'),false);assert.equal(ctx.clipboard,'confirmed');assert.deepEqual(ctx.clipboardHistory,['confirmed']);assert.equal(notices.length,1);});
 test(name+': actual copy button does not change state before commit',()=>{const {ctx}=page(name);ctx.clipboard='confirmed';ctx.clipboardHistory=['confirmed'];ctx.Dbase.clipboard=()=>{throw Error('disk');};Object.assign(ctx,{content:'new',inputBuf:'new',selectionActive:false,clearConfirmTimer:null});ctx.handleEditAction({action:'copy'});assert.equal(ctx.clipboard,'confirmed');assert.deepEqual(ctx.clipboardHistory,['confirmed']);});
 test(name+': read failure refuses stale paste',()=>{const {ctx}=page(name);ctx.clipboardHistory=['stale'];ctx.Dbase.clipboard=()=>{throw Error('disk');};let inserted;ctx.insertLogic=t=>{inserted=t;};assert.equal(ctx.pasteLatestClipboard(),false);assert.equal(inserted,undefined);});
 test(name+': an externally removed history item cannot be pasted from a stale row',()=>{const {ctx,db}=page(name);ctx.addToClipboardHistory('deleted');db.clipboard('clear');let inserted;ctx.insertLogic=t=>{inserted=t;};assert.equal(ctx.pasteFromHistory(0),false);assert.equal(inserted,undefined);assert.equal(ctx.clipboard,'');});
 test(name+': show refreshes and hide/destroy stop a single timer',()=>{const {ctx,p,db,timers}=page(name);ctx.startClipboardRefresh();ctx.startClipboardRefresh();assert.equal(timers.size,1);db.clipboard('add','external');[...timers.values()][0]();assert.deepEqual(Array.from(ctx.clipboardHistory),['external']);p.onHide.call({...ctx,stopReadLoop(){},stopBlink(){}});assert.equal(timers.size,0);ctx.startClipboardRefresh();ctx.stopClipboardRefresh();assert.equal(timers.size,0);});
}
test('native TXT contract bypasses cached table writes and exposes atomic API',()=>{
 const c=fs.readFileSync('jsapi/src/Datas/Datas.cpp','utf8');assert.match(c,/SetProtoMethod\("clipboard"/);assert.match(c,/Use Datas\.clipboard/);
 const h=fs.readFileSync(base+'jsapi/src/Datas/SharedClipboardFile.h','utf8');assert.match(h,/tools_clipboard_history\.txt/);assert.match(h,/LOCK_NB/);assert.match(h,/tools_clipboard_history\.db\.backup/);
});

test('all calculator text copy entries use native operations, never legacy whole-table writes',()=>{for(const name of ['pages/apps/assis.vue','pages/apps/chats.vue','pages/apps/qqbot_new.vue','pages/apps/rccws.vue','pages/apps/qqbot.vue','pages/tools/settings.vue','pages/tools/video.vue','res/chaty.js','res/qqbot.js']){const s=fs.readFileSync('ui/src/'+name,'utf8');assert.match(s,/clipboard\('add'/,name);assert.doesNotMatch(s,/\.(?:write|read)\('tools_clipboard_history'/,name);}});

for(const name of ['qqbot','chaty']) {
 test(name+': actual message copy commits atomically and preserves selection on failure',()=>{
  const source=fs.readFileSync('ui/src/res/'+name+'.js','utf8');
  const method=source.match(/    copyMessage: function \(\) \{[\s\S]*?\n    \},/)[0];
  const copy=vm.runInNewContext('({' + method + '})').copyMessage;
  const calls=[];const ctx={$qqDbase:{clipboard(op,text){calls.push([op,text]);}},selectedMsg:{text:'multi\nline'}};
  copy.call(ctx);assert.deepEqual(calls,[['add','multi\nline']]);assert.equal(ctx.selectedMsg,null);
  const selected={text:'uncommitted'};ctx.selectedMsg=selected;ctx.$qqDbase.clipboard=()=>{throw Error('disk');};copy.call(ctx);assert.equal(ctx.selectedMsg,selected);
 });
}

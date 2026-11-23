import assert from 'node:assert/strict';
import {filePayload,sendFile,sendVoice,startVoice,pauseTransfer} from '../ui/src/applications/qq/mobile-transfer.js';
import {beginForward,sendForward} from '../ui/src/applications/qq/mobile-forward.js';
const a={type:'private',id:'1'},b={type:'group',id:'1'};
const turn=()=>new Promise(resolve=>setImmediate(resolve));
function view(){return {currentChat:a,selfId:'11',_alive:true,qqConnectionReady:true,_loli:{session:{cookie:'one'}},
 notices:[],invalidateCanvas(){},toast(message){this.notices.push(message);},describeOneBotFailure:(_p,f)=>f,
 _qqTransferIO:{run:async cmd=>cmd.startsWith('wc')?'3':'YWJj',pause(){}}};}
function pending(owner=a){return {owner,name:'test.txt',file:'base64://YWJj'};}

// No command may run for traversal paths; cancellation after stat avoids a big read.
let v=view(),reads=0,release;
v._qqTransferIO.run=()=>{reads++;return new Promise(resolve=>release=resolve);};
await assert.rejects(filePayload(v,'/userdisk/../etc/passwd'),/设备文件/);assert.equal(reads,0);
let active=true;const read=filePayload(v,'/userdisk/a.txt',1024,()=>active);active=false;release('3');
await assert.rejects(read,/取消/);assert.equal(reads,1);

// An old chat's pending attachment cannot be sent from the current chat.
v=view();v._qqPendingFile=pending(b);v.requestNapCatAction=()=>assert.fail('wrong chat request');sendFile(v);assert.match(v.notices.at(-1),/会话已切换/);
v._qqPendingFile=pending();v.requestNapCatAction=()=>{throw Error('socket closed');};sendFile(v);assert.equal(v._qqTransferBusy,false);assert.ok(v._qqPendingFile);

// Leaving and returning cancels the operation, not merely its rendering.
v=view();const callbacks=[];v.requestNapCatAction=(_a,_p,cb)=>callbacks.push(cb);const first=v._qqPendingFile=pending();sendFile(v);
pauseTransfer(v);assert.equal(first.uncertain,true);sendFile(v);assert.equal(callbacks.length,1,'uncertain request must not be silently retried');
const second=v._qqPendingFile=pending();sendFile(v);assert.equal(v._qqTransferBusy,true);
callbacks[0]({status:'ok'});assert.equal(v._qqPendingFile,second);assert.equal(v._qqTransferBusy,true,'stale ack must not unlock the new operation');
callbacks[1]({status:'ok'});assert.equal(v._qqPendingFile,null);assert.equal(v._qqTransferBusy,false);

// Hiding or changing account while base64 is pending cannot send the voice.
for(const change of [x=>{x._hidden=true;pauseTransfer(x);},x=>{x._loli.session={cookie:'two'};}]){
 v=view();let complete,dataCalls=0,requests=0;v._qqVoice={owner:a,path:'/userdisk/voice.wav'};
 v._qqTransferIO.run=async cmd=>{if(cmd.startsWith('wc'))return '3';dataCalls++;return new Promise(resolve=>complete=resolve);};
 v.requestNapCatAction=()=>requests++;
 const send=sendVoice(v);await turn();assert.equal(dataCalls,1);change(v);complete('YWJj');await send;
 assert.equal(requests,0);assert.equal(v._qqTransferBusy,false);assert.equal(v.notices.length,0,'obsolete read errors must not toast in a different context');
}

// An obsolete recorder setup cannot clear the next recorder's busy flag.
v=view();const setups=[];let starts=0;v._qqTransferIO.run=()=>new Promise(resolve=>setups.push(resolve));
v.getVideoModule=()=>({startRecord(){starts++;return true;},stopRecord(){}});
const old=startVoice(v);pauseTransfer(v);const fresh=startVoice(v);setups[0]('');await old;
assert.equal(v._qqRecordStarting,true);setups[1]('');await fresh;assert.equal(starts,1);assert.equal(v._qqRecordStarting,false);pauseTransfer(v);

// Sequential forwarding stops after its in-flight message when hidden.
v=view();const replies=[];v.requestNapCatAction=(_a,_p,cb)=>replies.push(cb);
v._qqSelected=[{text:'one'},{text:'two'}];beginForward(v);v._qqForwardTarget=b;v._qqForwardMode='separate';
const forwarding=sendForward(v);assert.equal(replies.length,1);pauseTransfer(v);replies[0]({status:'ok'});await forwarding;
assert.equal(replies.length,1);assert.equal(v._qqForwardUncertain,true);await sendForward(v);assert.equal(replies.length,1);
beginForward(v,{text:'new explicitly selected message'});v._qqForwardTarget=b;const retry=sendForward(v);replies[1]({status:'ok'});await retry;assert.equal(v._qqForwardMessages.length,0);

// A hidden controller must not initiate uploads or forward sends.
v=view();v._hidden=true;v._qqPendingFile=pending();v.requestNapCatAction=()=>assert.fail('hidden send');sendFile(v);
v._qqForwardTarget=b;v._qqForwardOwner='private:1';v._qqForwardMessages=[{text:'hidden'}];await sendForward(v);
console.log('PASS QQ attachment cancellation, chat/account ownership, stale acknowledgements, recorder races, interrupted-result protection and stopped forwarding');

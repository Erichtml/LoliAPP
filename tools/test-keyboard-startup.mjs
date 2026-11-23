import assert from 'node:assert/strict';
import {CanvasKeyboard,keyboardScene} from '../ui/src/system/keyboard.js';
let status={state:'starting',resourceProgress:20},creates=0,reloads=0;
const spell={setStateCallback(cb){this.cb=cb;},start(){return status;},getStatus(){return status;},createSession(){creates++;return {ok:true,sessionId:'test'};},destroySession(){},reload(){reloads++;status={state:'ready'};}};
let k=new CanvasKeyboard({Spell:spell},'',()=>{});assert.match(k.error,/20%/);k.key('n');assert.equal(k.text,'','Pending Chinese engine must not silently insert Latin');status={state:'ready'};k.tick(k.nextPoll);assert.equal(k.session,'test');assert.equal(k.error,'');assert.equal(creates,1);k.tick();assert.equal(creates,1);k.finish(null);spell.cb?.({state:'ready'});assert.equal(k.session,'');
status={state:'error',errorCategory:'package_manifest'};k=new CanvasKeyboard({Spell:spell},'',()=>{});assert.equal(k.failed,true);assert.match(k.error,/package_manifest/);assert.ok(keyboardScene(k).hits.some(h=>h.payload?.args?.[0]==='retry'));k.key('retry');assert.equal(reloads,1);assert.equal(k.error,'');assert.equal(k.session,'test');k.finish(null);
status={state:'starting'};k=new CanvasKeyboard({Spell:spell},'',()=>{});k.tick(k.startedAt+61000);assert.equal(k.failed,true);assert.match(k.error,/超时/);k.key('mode');k.key('a');assert.equal(k.text,'a','English remains usable when Chinese failed');k.finish(null);
const failing={...spell,createSession(){return {ok:false,errorCategory:'schema_unavailable'};}};status={state:'ready'};k=new CanvasKeyboard({Spell:failing},'',()=>{});assert.match(k.error,/schema_unavailable/);assert.equal(k.failed,true);k.finish(null);
console.log('Keyboard startup/error/retry/timeout regressions passed');
// Spell::DispatchStates sends an array and uses `sid`, including partial commits.
status={state:'ready'};let doneValue,changes=0;
k=new CanvasKeyboard({Spell:{...spell,processKey(sid,key){this.cb([{sid,composition:String.fromCharCode(key),candidates:[{text:'你',index:3}]}]);return {async:true};},selectCandidate(sid,index){assert.equal(index,3);this.cb([{sid,partial:1,commit:'你'},{sid,composition:'',candidates:[]}]);return {async:true};}}},'',v=>{doneValue=v;},()=>changes++);
k.key('n');assert.equal(k.composition,'n');assert.equal(k.candidates[0].word,'你');
k.applyState([{sid:'old-session',commit:'错误'}]);assert.equal(k.text,'');
k.applyState([{sid:'test',partial:1,commit:'好'}]);assert.equal(k.composition,'n');assert.equal(k.candidates[0].word,'你','partial commits preserve candidates');
k.select(k.candidates[0]);assert.equal(k.text,'好你');assert.equal(k.composition,'');k.key('done');assert.equal(doneValue,'好你');assert.ok(changes>0);
console.log('PASS native batched async composition/candidate/commit/session isolation and completion');
// Reference keyboard separates language and symbol toggles without losing text.
status={state:'ready'};k=new CanvasKeyboard({Spell:spell},'draft',()=>{});
k.key('language');assert.equal(k.layout,'en');k.key('shift');k.key('A');assert.equal(k.text,'draftA');
k.key('symbols');assert.equal(k.layout,'sym');k.key('1');k.key('symbols');assert.equal(k.layout,'en');assert.equal(k.text,'draftA1');
k.key('language');assert.equal(k.layout,'cn');assert.equal(k.session,'test');k.finish(null);
console.log('PASS independent language/symbol switching preserves input and restarts Chinese session');

import assert from 'node:assert/strict';
import {CanvasKeyboard,keyboardScene} from '../ui/src/system/keyboard.js';
import {clusters,textRows} from '../ui/src/components/keyboard-text.js';
import {localCandidates} from '../ui/src/system/keyboard-fallback.js';
const make=(text='',options={},spell)=>new CanvasKeyboard(spell?{Spell:spell}:{},text,()=>{},()=>{},options);
for(const value of ['😀','e\u0301','👩🏽‍💻','🇨🇳','👨‍👩‍👧‍👦']){const k=make('前'+value+'后');k.key('left');k.key('backspace');assert.equal(k.text,'前后');assert.equal(k.cursor,1);k.key('left');k.key('right');assert.equal(k.cursor,1);}
let k=make('第一行\n第二行');k.key('start');k.key('select');k.key('right');k.key('copy');assert.equal(k.history[0],'第');k.key('paste','换');assert.equal(k.text,'换一行\n第二行');k.key('selectAll');k.key('cut');assert.equal(k.text,'');k.key('paste');assert.equal(k.text,'换一行\n第二行');k.key('clearText');assert.ok(k.text);k.key('clearText');assert.equal(k.text,'');
k=make('内容');k.key('n');k.key('i');k.key('language');assert.equal(k.text,'内容ni');assert.equal(k.layout,'en');k.key('symbols');assert.equal(k.layout,'sym');k.key('symbols');assert.equal(k.layout,'en');k.key('layout','9');k.key('6');k.key('4');assert.ok(k.candidates.some(c=>c.word==='你'));assert.equal(k.layout,'9');
assert.ok(localCandidates('nihao','cn').some(c=>c.word==='你好'));
k=make('中文\n'.repeat(300));let scene=keyboardScene(k);assert.ok(k.textOffset>0);assert.ok(k.editorRows.length>300);assert.ok(scene.commands.length<600);k.key('start');keyboardScene(k);assert.equal(k.textOffset,0);k.key('down');assert.ok(k.cursor>0);
k=make();k.candidates=Array.from({length:20},(_,i)=>({word:'候选'+i,rimeIndex:i}));k.portrait=true;
k.candidatePage(1);assert.equal(k.candidateOffset,5);
assert.equal(keyboardScene(k).hits.find(h=>h.payload?.args[0]==='candidate').payload.args[1].word,'候选5');
k.candidatePage(-1);assert.equal(k.candidateOffset,0);
const data=new Map(),db={read:key=>data.get(key),write:(key,value)=>data.set(key,JSON.parse(JSON.stringify(value)))};k=new CanvasKeyboard({Dbase:db},'历史',()=>{},()=>{});k.key('copy');k.key('theme');k.finish(null);let restored=new CanvasKeyboard({Dbase:db},'',()=>{},()=>{});assert.equal(restored.history[0],'历史');assert.equal(restored.dark,false);
k=new CanvasKeyboard({Dbase:db},'secret😀',()=>{},()=>{},{inputMode:'password'});assert.equal(k.history.length,0);k.key('copy');assert.equal(data.get('native_keyboard_clipboard')[0],'历史');scene=keyboardScene(k);assert.ok(!scene.commands.some(c=>String(c.text||'').includes('secret')));k.finish(null);
// Asynchronous input must settle before mode changes or completion; stale sids ignored.
let callback,finished,schemas=[],requests=[];const spell={setStateCallback(cb){callback=cb;},start:()=>({state:'ready'}),getStatus:()=>({state:'ready'}),createSession({schema}){schemas.push(schema);return {ok:true,sessionId:'session'+schemas.length};},destroySession(){},processKey(sid,key){requests.push([sid,key]);return {async:true};},selectCandidate(){return {async:true};},changePage(){return {async:true};}};
k=new CanvasKeyboard({Spell:spell},'',value=>finished=value,()=>{});k.key('n');k.key('i');assert.equal(requests.length,1);callback({sid:'session1',composition:'n',candidates:[]});assert.equal(requests.length,2);callback({sid:'session1',composition:'ni',candidates:[{text:'你',index:0}],isLastPage:false});k.select(k.candidates[0]);k.key('done');assert.equal(finished,undefined);callback([{sid:'session1',partial:1,commit:'你'},{sid:'session1',composition:'',candidates:[]}]);assert.equal(finished,'你');
k=new CanvasKeyboard({Spell:spell},'',()=>{},()=>{});k.key('layout','9');assert.equal(schemas.at(-1),'t9');callback({sid:'session2',commit:'旧'});assert.equal(k.text,'');k.key('6');k.tick(Date.now()+3000);assert.equal(k.pending,0);assert.equal(k.failed,true);callback({sid:'session3',commit:'迟到'});assert.equal(k.text,'');
// Scan lifecycle and system keyboard event cleanup.
let released=0,handlers={},scanMethod,sysHandler,off=0,close=0;const scan={available:()=>true,on:(name,cb)=>handlers[name]=cb,start(method){scanMethod=method;return true;},release(){released++;}};const global={startTextEdit:()=> 'edit1',closeTextEdit(){close++;},textEditFinished:{on(cb){sysHandler=cb;},off(){off++;}}};
k=new CanvasKeyboard({KeyboardServices:{createScans:()=>scan,global}},'原文',()=>{},()=>{});k.key('panel','scan');k.key('scanMulti');assert.equal(scanMethod,1);handlers.ocrResult('扫描文本');k.key('scanInsert');assert.equal(k.text,'原文扫描文本');k.key('panel','edit');assert.equal(released,1);k.key('system');sysHandler('other','{}');assert.equal(close,0);sysHandler('edit1',JSON.stringify({editConfirmed:true,text:'系统文字'}));assert.equal(k.text,'系统文字');assert.equal(off,1);assert.equal(close,1);k.key('scanWord');k.finish(null);assert.equal(released,2);handlers.ocrResult('迟到');assert.equal(k.text,'系统文字');
// Actual scene hit areas, multi-touch overlap, drag cancellation and delete repeat.
k=make();k.key('layout','en');scene=keyboardScene(k);const host={_scene:scene,point:e=>({x:e.changedTouches[0].pageX,y:e.changedTouches[0].pageY}),invalidateCanvas(){}};const hitFor=char=>scene.hits.find(h=>h.payload?.args[0]==='insert'&&h.payload.args[1]===char);const event=(hit,id,dx=0)=>({changedTouches:[{identifier:id,pageX:hit.x+hit.w/2+dx,pageY:hit.y+hit.h/2}]});const a=hitFor('a'),b=hitFor('b');k.handleTouch(host,'start',event(a,1));k.handleTouch(host,'start',event(b,2));k.handleTouch(host,'end',event(a,1));k.handleTouch(host,'end',event(b,2));assert.equal(k.text,'ab');k.handleTouch(host,'start',event(a,1));k.handleTouch(host,'move',event(a,1,40));k.handleTouch(host,'end',event(a,1));assert.equal(k.text,'ab');const del=scene.hits.find(h=>h.payload?.args[0]==='backspace');k.handleTouch(host,'start',event(del,3));k.tick(Date.now()+600);assert.equal(k.text,'a');k.handleTouch(host,'end',event(del,3));assert.equal(k.text,'a');
for(const portrait of [true,false])for(const layout of ['en','cn','9','num','sym'])for(const panel of ['','edit','clip','scan']){k=make('编辑内容');Object.assign(k,{portrait,layout,panel,history:['一','二']});scene=keyboardScene(k);for(const h of scene.hits)assert.ok(h.x>=0&&h.y>=0&&h.x+h.w<=scene.w+.01&&h.y+h.h<=scene.h+.01,[portrait,layout,panel,JSON.stringify(h)].join(' '));}
console.log('PASS keyboard Unicode/selection/clipboard/privacy/long text/T9/fallback/async ordering/candidate paging/scanner/system cleanup/multitouch and geometry');
// Selection of a prefix must learn only consumed syllables, not the whole composition.
k=new CanvasKeyboard({Spell:spell},'',()=>{},()=>{});const sid=k.session;k.raw='nihao';k.composition='ni hao';k.candidates=[{word:'你',rimeIndex:0}];k.select(k.candidates[0]);callback([{sid,partial:1,commit:'你'},{sid,composition:'hao',candidates:[{text:'好',index:0}]}]);assert.equal(k.raw,'hao');assert.ok(k.learned.some(x=>x.word==='你'&&x.pinyin==='ni'));
k=make();k.learn('你好','nihao');assert.ok(localCandidates('nh','cn',k.learned).some(c=>c.word==='你好'));k.key('layout','sym');k.key('symNext');let sym=keyboardScene(k);assert.ok(sym.hits.some(h=>h.payload?.args[1]==='~'));assert.ok(sym.hits.some(h=>h.payload?.args[1]==='\\'));
// Control-center/system modal activation clears outstanding press repeat.
k=make('abc');k.key('layout','en');scene=keyboardScene(k);const dh=scene.hits.find(h=>h.payload?.args[0]==='backspace');const ctrlHost={...host,_scene:scene};k.handleTouch(ctrlHost,'start',event(dh,1));ctrlHost._controlOpen=true;k.handleTouch(ctrlHost,'end',event(dh,1));k.tick(Date.now()+1000);assert.equal(k.text,'abc');assert.equal(k.touches.size,0);
console.log('PASS consumed-code learning, learned abbreviation, extra symbol page and overlay touch cleanup');
k=new CanvasKeyboard({Spell:spell},'',()=>{},()=>{});k.raw='ni';k.composition='ni';k.applyState({sid:k.session,errorCategory:'invalid_session',composition:''});assert.equal(k.raw,'ni');assert.ok(k.candidates.some(c=>c.word==='你'));assert.equal(k.failed,true);
k=make();k.key('layout','en');scene=keyboardScene(k);const wrappedHost={...host,_scene:scene},qh=scene.hits.find(h=>h.payload?.args[1]==='q');let wrapped=event(qh,20);k.handleTouch(wrappedHost,'start',{detail:{data:wrapped}});k.handleTouch(wrappedHost,'end',{data:wrapped});assert.equal(k.text,'q');
k=new CanvasKeyboard({Spell:spell},'',()=>{},()=>{});k.key('n');k.key('i');k.key('h');k.key('a');k.key('o');k.tick(Date.now()+3000);assert.equal(k.raw,'nihao','timeout preserves queued keystrokes as well as sent keys');assert.ok(k.candidates.some(c=>c.word==='你好'));
k=new CanvasKeyboard({Dbase:db},'',()=>{},()=>{});k.key('layout','9');k.key('language');assert.equal(k.layout,'en');let resumed=new CanvasKeyboard({Dbase:db},'',()=>{},()=>{});assert.equal(resumed.layout,'en');resumed.key('language');assert.equal(resumed.layout,'9','language toggle restores last Chinese layout');
k=new CanvasKeyboard({Spell:{...spell,clearLearning:()=>({ok:true})}},'',()=>{},()=>{});const oldSid=k.session;k.key('clearLearning');k.key('clearLearning');assert.ok(k.session&&k.session!==oldSid,'clearing Rime learning invalidates native sessions; recreate before next input');

let live='', closed;
k=new CanvasKeyboard({},'',value=>{closed=value;},()=>{},{field:'chat',onInput:value=>{live=value;}});
k.portrait=true;
k.key('n');k.key('i');
assert.equal(live,'','Unselected pinyin is visible in the field without overwriting committed text');
k.select(k.candidates.find(c=>c.word==='你'));
assert.equal(live,'你','Candidate is committed to the field before dismissal');
k.key('dismiss');
assert.equal(closed,'你');

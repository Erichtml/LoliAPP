import assert from 'node:assert/strict';
import {mkdirSync,writeFileSync} from 'node:fs';
import {chatyScene,assistantScene} from '../ui/src/applications/legacy/messaging.js';
import {CanvasKeyboard,keyboardScene} from '../ui/src/system/keyboard.js';
import {AppRegistry} from '../ui/src/system/app-registry.js';
import {builtinApps} from '../ui/src/applications/catalog.js';
import {AppPages} from '../ui/src/applications/legacy/manager.js';
import {featureBridge} from '../ui/src/compat/x7/feature-bridge.js';
import {registerNativeCore,nativeCore} from '../ui/src/applications/ai/res/native-core.js';
const dir='out/messaging';mkdirSync(dir,{recursive:true});
const v={_loli:{orientation:'portrait'},canvasImage:()=>''};
const chats=Array.from({length:10000},(_,i)=>({id:String(i),name:'学习小组 '+i,lastMsg:'刚刚收到的新消息',unread:i%8,type:'group'}));
const messages=Array.from({length:10000},(_,i)=>({id:'m'+i,senderId:i%2?'other':'me',senderName:i%2?'小林':'我',isSelf:!(i%2),text:i%2?'今天整理的笔记可以发给我吗？':'已经整理好了，等一下发给你。'}));
const chat={selfNick:'洛洛',wsConnected:true,activeTab:'chats',filteredChatList:chats,filteredGroupList:chats,filteredFriendList:chats,messages,currentChat:{id:'123',name:'学习小组'},_labDraft:'好的，马上发给你',getBodyParts:m=>[{type:'text',text:m.text}],pendingImages:[]};
const ai={inputText:'帮我整理一下今天的学习计划',messages:[{role:'user',content:'怎样安排复习更有效？'},{role:'assistant',content:'先回顾今天学过的内容，再挑选需要巩固的知识点。\n\n1. 用十分钟整理笔记。\n2. 针对薄弱环节练习。\n3. 睡前做一次简短回顾。',reasoning:'根据学习目标组织复习顺序。'}],chatList:[{id:'1',name:'今天的学习计划'}],thinkingLevelText:'中',pendingImages:[]};
const keyboard=new CanvasKeyboard({Spell:class{setStateCallback(cb){this.cb=cb;}start(){return {state:'ready'};}createSession(){return {ok:true,sessionId:'s1'};}processKey(_id,key){if(key===97)return {composition:'a',candidates:[{text:'啊',index:0}]};return {};}selectCandidate(){return {composition:'',commit:'啊'};}destroySession(){}}},'hi',()=>{});
keyboard.key('left');keyboard.key('!');assert.equal(keyboard.text,'h!i');keyboard.layout='cn';keyboard.key('a');assert.equal(keyboard.composition,'a');keyboard.select(keyboard.candidates[0]);assert.equal(keyboard.text,'h!啊i');check('canvas-keyboard-landscape',keyboardScene(keyboard));keyboard.portrait=true;check('canvas-keyboard-portrait',keyboardScene(keyboard));
const cc={rcWsConnected:true,rcSessionId:'session1',_labDraft:'检查一下这次修改',msgs:[{role:'user',text:'检查退出动画的圆角比例。'},{role:'cc',text:'已检查圆角计算。\n缩放时，半径应与画面尺寸同步变化。',state:'done'},{role:'ask',askId:'a1',kind:'permission',toolName:'shell',inputSummary:'运行构建与回归测试',answered:false}],rcSessionHistory:['session1'],pendingRcImgs:[],pendingRcFiles:[],rcChannels:[{name:'primary',label:'主渠道'}]};
function check(name,s){assert.ok(s.commands.length<300,name+': bounded draw list');for(const h of s.hits)assert.ok(h.x>=0&&h.y>=0&&h.x+h.w<=s.w+.01&&h.y+h.h<=s.h+.01,name+JSON.stringify(h));writeFileSync(dir+'/'+name+'.json',s.serialize());return s;}
for(const orientation of ['portrait','landscape']){
 v._loli.orientation=orientation;chat._mobileChatOpen=false;chat._labOffset=0;check('chaty-list-'+orientation,chatyScene(v,chat));assert.equal(chat._labReverse,false);
 chat._mobileChatOpen=true;chat._labOffset=0;check('chaty-chat-'+orientation,chatyScene(v,chat));assert.equal(chat._labReverse,true);
 for(const panel of ['settings','add','message','image']){chat._labPanel=panel;check('chaty-'+panel+'-'+orientation,chatyScene(v,chat));}chat._labPanel='';
 for(const [id,p] of [['assis',ai],['rccws',cc]]){p._labPanel='';p._labOffset=0;const scene=check(id+'-'+orientation,assistantScene(v,id,p));if(id==='rccws')assert.ok(scene.hits.some(h=>h.payload?.method==='onAskReply'));
 for(const panel of ['history','settings','channels','attachments']){p._labPanel=panel;check(id+'-'+panel+'-'+orientation,assistantScene(v,id,p));}p._labPanel='';
 }
}
// A large reply must be scrollable in full, but paint and repeated scroll stay bounded.
v._loli.orientation='portrait';const heavy={messages:Array.from({length:1000},(_,i)=>({role:'assistant',content:'第 '+i+' 条回复\n'+('中文与 English 混合内容。'.repeat(30))})),pendingImages:[]};
check('ai-large-list',assistantScene(v,'assis',heavy));const builds=heavy._featureLayoutBuilds;for(let i=0;i<30;i++){heavy._labOffset=i*100;assert.ok(assistantScene(v,'assis',heavy).commands.length<150);}assert.equal(heavy._featureLayoutBuilds,builds,'Scrolling must reuse prefix layout');
heavy.messages.at(-1).content+='新的流式正文';assistantScene(v,'assis',heavy);assert.equal(heavy._featureLayoutBuilds,builds+1);
// Native wrapper must drain the same transport handle, exactly once.
let calls=0;registerNativeCore({AICore:{invoke(op,data){if(op==='version')return 1;assert.equal(op,'pollEvents');assert.equal(data.id,'stream1');assert.equal(data.events[0].data,'chunk');return {events:[],finished:false};}}});nativeCore('pollStream',{id:'stream1',handle:{poll(){calls++;return [{type:'data',data:'chunk'}];},isFinished(){return false;}}});assert.equal(calls,1);
// Feature stores cannot overwrite standalone settings or retain stale login cookies.
const db=new Map([['rccws_config',{wsUrl:'wss://example.invalid/ws'}]]);const raw={Dbase:{read:k=>db.get(k),write:(k,val)=>db.set(k,val)},Fetch:{},Shell:{}};let session={cookie:'test-cookie'};const isolated=featureBridge(raw,'rccws',{},()=>session,{importLegacy:true});
isolated.Dbase.read('rccws_config').wsUrl='changed';assert.equal(db.get('rccws_config').wsUrl,'wss://example.invalid/ws');isolated.Dbase.write('rccws_config',{x:1});assert.equal(db.get('rccws_config').x,undefined);session=null;assert.equal(isolated.Dbase.read('sys_login_session'),null);
const catalog=new AppRegistry(builtinApps);
assert.ok(catalog.opensInPort('assis')&&catalog.opensInPort('rccws'));assert.ok(!catalog.opensInPort('not-installed'));

// Real controller boot, no network messages or generation are sent by this test.
let renders=0;const host={_loli:{session:null},_featureCores:{AICore:{invoke:op=>op==='version'?1:[]},CCCore:{invoke:(op,p)=>op==='version'?1:op==='normalize'?p.message:[]}},canvasWidth:936,canvasHeight:280,canvasImage:()=>'',invalidateCanvas(){renders++;},animateCanvas(){},toast(t){this.error=t;},rememberCurrentTask(){}};
const bridge={Dbase:{read:()=>null,write(){}},Datas:{read:()=>null,write(){}},Fetch:{fetch:async()=>({json:async()=>({})})},Shell:{exec:()=>({output:''})}};
const manager=new AppPages(host,bridge);await manager.open('assis');assert.equal(manager.get()._labError,'');assert.ok(manager.get().bridge);const composePending=manager.action({method:'featureCompose'});assert.equal(host._workspace,'keyboard');await manager.action({method:'canvasKeyboard',args:['mode']});await manager.action({method:'canvasKeyboard',args:['x']});assert.ok(manager.keyboard.text.endsWith('x'));await manager.action({method:'canvasKeyboard',args:['done']});await composePending;assert.equal(host._workspace,undefined);assert.ok(manager.get().inputText.endsWith('x'));await manager.open('rccws');const cp=manager.get();assert.equal(cp._labError,'');assert.equal(cp.backgroundMode,false);assert.ok(cp.$rccwsBridge);
cp.streamingMsg={role:'cc',state:'streaming',text:''};cp.msgs=[cp.streamingMsg];cp._deltaBuf='流式增量';const before=renders;cp._flushDelta();assert.equal(cp.streamingMsg.text,'流式增量');assert.ok(renders>before,'Nested stream edits must invalidate the framework');
manager.pause();const hidden=renders;cp._deltaBuf='后台增量';cp._flushDelta();assert.equal(renders,hidden,'Background stream must not redraw');manager.resume();manager.destroy();
console.log('PASS Chaty portrait/landscape, assistant rendering/cache, real controllers, native transport ownership, storage isolation and hidden stream lifecycle');

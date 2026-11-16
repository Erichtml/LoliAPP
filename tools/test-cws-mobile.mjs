import assert from 'node:assert/strict';
import {mkdirSync,writeFileSync} from 'node:fs';
import {cwsScene,cwsGroups,CWS_THEMES} from '../ui/src/ports/cws-scene.js';
import {cwsTimeline} from '../ui/src/ports/cws-layout.js';
import {cwsAction} from '../ui/src/ports/cws-actions.js';
import {AppPages} from '../ui/src/ports/manager.js';
import {featureBridge} from '../ui/src/ports/feature-bridge.js';
import {readCwsProfiles,selectCwsProfile} from '../ui/src/ports/cws-profiles.js';
const out='out/cws-mobile';mkdirSync(out,{recursive:true});
const db=new Map();const raw={Dbase:{read:k=>db.get(k),write:(k,v)=>db.set(k,JSON.parse(JSON.stringify(v)))},Fetch:{fetch:async()=>({json:async()=>({})})},Shell:{exec:()=>({output:''})}};
let invalidations=0;const host={_loli:{session:null,orientation:'portrait'},_featureCores:{CCCore:{invoke:(op,p)=>op==='version'?1:op==='normalize'?p.message:[]}},canvasWidth:936,canvasHeight:280,canvasImage:()=>'',invalidateCanvas(){invalidations++;},animateCanvas(){},toast(t){this.lastToast=t;},async dispatchLoli(){},rememberCurrentTask(){}};
const manager=new AppPages(host,raw);await manager.open('rccws');const p=manager.get();assert.equal(p._cwsView,'home');const sent=[];p.rcWsConnected=true;p.rcSend=(action,params)=>{sent.push({action,params});return 'mock-echo';};
const now=Date.now(),mid=new Date(now);mid.setHours(0,0,0,0);
p.rcWsUrl='wss://bridge.example/ws';p.rcToken='test';p.rcSessionHistory=['today','yesterday','pinned','codex'];p.rcSessionId='today';p.rcSessTopList=['pinned'];p.rcSessState={today:{title:'检查键盘手势和触控隔离',lastTime:now,backend:'claude'},yesterday:{title:'安装与调试',lastTime:mid.getTime()-3600000},pinned:{title:'CWS 桥手机版还原',lastTime:now-20*86400000},codex:{title:'桌面渲染优化',backend:'codex',running:true,lastTime:now-10000}};
assert.deepEqual(cwsGroups(p,now).map(g=>g.label),['置顶','今天','昨天']);
p._cwsQuery='手势';assert.equal(cwsGroups(p,now)[0].ids[0],'today');p._cwsQuery='';
p.msgs=[{role:'user',text:'对照手机版优化 CWS，保留连接与原生键盘。'},{role:'cc',text:'## 已完成\n\n会话列表支持按日期分组。\n\n```js\nconst theme = "dark";\n```\n\n- 保留原生 GPU 绘制\n- 修复草稿切换与权限确认',state:'done'}];
p.rcChannels=[{name:'main',label:'主渠道',models:['claude-sonnet','gpt-5']}];
function check(name){const s=cwsScene(host,p);assert.ok(s.commands.length<300,name+' bounded');for(const h of s.hits)assert.ok(h.x>=0&&h.y>=0&&h.x+h.w<=s.w+.01&&h.y+h.h<=s.h+.01,name+JSON.stringify(h));writeFileSync(out+'/'+name+'.json',s.serialize());return s;}
for(const orientation of ['portrait','landscape'])for(const light of [false,true]){
 host._loli.orientation=orientation;p._cwsLight=light;const suffix=orientation+(light?'-light':'');
 for(const view of ['home','chat','kaxi']){p._cwsView=view;p._labPanel='';p._labOffset=0;const s=check(view+'-'+suffix);assert.equal(s.commands[0].color,CWS_THEMES[light?'light':'dark'].bg);}
 for(const panel of ['settings','servers','new','info','channels','models','attachments','session','permissions','permissions-new','gateways','kaxi-tools','attach-menu']){p._labPanel=panel;p._labOffset=0;p._cwsMenuSid='today';const s=check(panel+'-'+suffix);if(panel==='attach-menu')assert.equal(s.at(8,80)?.payload?.method,'cwsBack');else assert.equal(s.at(8,80)?.action,'noop','panel blocks background');}
}
p._labPanel='';p._cwsView='chat';p._cwsLight=false;host._loli.orientation='portrait';
// Per-session drafts AND pending attachments must survive an A -> B -> A switch.
p._labDraft='会话 A 的草稿';const attachment={name:'notes.txt',data:'ZmlsZQ=='};p.pendingRcFiles=[attachment];p.pendingRcImgs=[];
await manager.action({method:'cwsSession',args:['codex']});assert.equal(p._labDraft,'');assert.equal(p.pendingRcFiles.length,0);p._labDraft='会话 B 的草稿';
await manager.action({method:'cwsSession',args:['today']});assert.equal(p._labDraft,'会话 A 的草稿');assert.equal(p.pendingRcFiles[0],attachment);
// New-session choices are staged; choosing a channel/model must not touch A.
await manager.action({method:'cwsPanel',args:['new']});await manager.action({method:'cwsBackend',args:['codex']});assert.equal(p._cwsPermission,'read-only');
const before=sent.length;await manager.action({method:'cwsPanel',args:['channels']});await manager.action({method:'cwsChannel',args:['main']});await manager.action({method:'cwsModel',args:['gpt-5']});assert.ok(!sent.slice(before).some(f=>f.action==='set_model'));assert.equal(p._labPanel,'new');
await manager.action({method:'cwsNew'});const create=sent.findLast(f=>f.action==='new_session'&&f.params.backend==='codex');assert.equal(create.params.permission_mode,'read-only');assert.equal(create.params.channel,'main');assert.equal(create.params.model,'gpt-5');assert.equal(p.permModeParam(),'read-only');
// Backend/gateway metadata and permissions survive normal protocol dispatch.
p.handleRccwsFrame({post_type:'backends',gateways:[{name:'office'}]});assert.deepEqual(p._cwsGateways,['office']);
p.syncSessionModel({post_type:'session_ready',session_id:p.rcSessionId,backend:'codex',permission_mode:'workspace-write'});assert.equal(p.permModeParam(),'workspace-write');
// Failed transport preserves the draft and files, and leaves the ask actionable.
p._labDraft='不要丢失';p.pendingRcFiles=[attachment];p.rcSend=()=>'';await manager.action({method:'cwsSend'});assert.equal(p._labDraft,'不要丢失');assert.equal(p.pendingRcFiles[0],attachment);
const ask={role:'ask',askId:'q1',sid:p.rcSessionId,kind:'question',questions:[{question:'选择平台',multiSelect:true,options:[{label:'词典笔'},{label:'手机'}]},{question:'主题',options:[{label:'深色'},{label:'浅色'}]}]};p.msgs=[ask];p._cwsAnswers={};
for(const args of [[ask,0,'词典笔'],[ask,0,'手机'],[ask,1,'深色']])await manager.action({method:'cwsOption',args});assert.equal(ask.answered,undefined);await manager.action({method:'cwsAnswer',args:[ask]});assert.equal(ask.answered,undefined);
p.rcSend=(action,params)=>{sent.push({action,params});return 'ok';};await manager.action({method:'cwsAnswer',args:[ask]});assert.equal(ask.answered,true);const answer=sent.at(-1).params;assert.deepEqual(answer.updatedInput.answers,{'选择平台':'词典笔, 手机','主题':'深色'});
const stale={...ask,askId:'stale',sid:'another-session',answered:false};p.msgs.push(stale);const count=sent.length;await manager.action({method:'onAskReply',args:[stale,'allow']});assert.equal(sent.length,count);assert.equal(stale.answered,false);
// Permission transport refusal must leave permission card unanswered.
const permission={role:'ask',kind:'permission',askId:'permission',sid:p.rcSessionId,inputSummary:'运行构建',answered:false};p.msgs=[permission];p.rcSend=()=>'';await manager.action({method:'onAskReply',args:[permission,'allow']});assert.equal(permission.answered,false);
// A refused new_session must leave the old live turn intact.
const oldSid=p.rcSessionId,stream={role:'cc',text:'仍在生成',state:'streaming'};p.streamingMsg=stream;p.msgs=[stream];p.turnRunning=true;p._cwsBackend='claude';p._labPanel='new';
await manager.action({method:'cwsNew'});assert.equal(p.rcSessionId,oldSid);assert.equal(p.streamingMsg,stream);assert.equal(p.turnRunning,true);p.turnRunning=false;p.streamingMsg=null;
// A late file read targets its captured draft list, never another session.
const shell=p.rcShellRawAsync;let reads=0,finishRead;p.rcShellRawAsync=()=>++reads===1?Promise.resolve('4'):new Promise(resolve=>{finishRead=resolve;});p.pendingRcFiles=[];const oldFiles=p.pendingRcFiles;
p.rcAddPickedFile('/userdisk/notes.txt');await Promise.resolve();assert.equal(typeof finishRead,'function');p.pendingRcFiles=[];finishRead('ZmlsZQ==');await Promise.resolve();assert.equal(oldFiles.length,1);assert.equal(p.pendingRcFiles.length,0);p.rcShellRawAsync=shell;
// Regeneration resends the last prompt without consuming the current draft/files.
p.msgs=[{role:'user',text:'重新回答这个问题'},{role:'cc',text:'旧回答'}];p._labDraft='尚未发送的草稿';p.pendingRcFiles=[attachment];p.rcSend=(action,params)=>{sent.push({action,params});return 'ok';};await manager.action({method:'cwsRegenerate'});assert.equal(sent.at(-1).action,'send');assert.equal(sent.at(-1).params.text,'重新回答这个问题');assert.equal(sent.at(-1).params.files,undefined);assert.equal(p.pendingRcFiles[0],attachment);assert.equal(p._labDraft,'尚未发送的草稿');p.turnRunning=false;
// Scroll reuses prefix geometry; markdown is native text/code, paint stays bounded.
p.msgs=Array.from({length:1000},(_,i)=>({role:'cc',text:'## 第 '+i+' 条回复\n'+('中文与 English 混合。'.repeat(60)),state:'done'}));p._labPanel='';p._labOffset=0;p._featureRevision++;check('large-chat-portrait');const builds=p._cwsLayoutBuilds;for(let i=0;i<20;i++){p._labOffset=i*150;assert.ok(cwsScene(host,p).commands.length<200);}assert.equal(p._cwsLayoutBuilds,builds);
const cached=p._cwsLayouts.get(p.msgs[0]);p.msgs.at(-1).text+='流式增量';p._featureRevision++;check('streaming-chat-portrait');assert.equal(p._cwsLayouts.get(p.msgs[0]),cached);
// Explicit profile storage never imports another server's session IDs/tokens.
db.set('rccws_config',{token:'legacy-secret',history:['legacy-session']});const isolated=featureBridge(raw,'rccws_other',{},()=>null,{importLegacy:false});assert.equal(isolated.Dbase.read('rccws_config'),null);isolated.Dbase.write('rccws_config',{token:'other',history:['other-session']});assert.equal(db.get('rccws_config').token,'legacy-secret');
manager.cwsProfiles.profiles.push({id:'other',name:'另一台服务器'});await selectCwsProfile(manager,'other');const other=manager.get();assert.notEqual(other,p);assert.deepEqual(other.rcSessionHistory,['other-session']);assert.equal(other.rcToken,'other');assert.equal(other._labDraft,'');assert.equal(other._cwsView,'home');
manager.destroy();console.log('PASS CWS mobile reference scenes, modal isolation, drafts/attachments, staged backend/model, permissions, ask multi-select, cache and server namespaces');

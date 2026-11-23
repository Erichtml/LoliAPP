import assert from 'node:assert/strict';
import { writeFileSync } from 'node:fs';
import { qqScene } from '../ui/src/applications/qq/view.js';
import { isolateQQBridge } from '../ui/src/applications/qq/isolation.js';
const data={ob_ws_config:{wsUrl:'ws://example.invalid',wsToken:'do-not-disclose'},ob_chat_list:[{id:'1'}]};
const writes=[];const db={read:k=>data[k],write:(k,v)=>{writes.push(k);data[k]=v;},remove:k=>delete data[k]};
const facade=isolateQQBridge({Datas:db},{importLegacy:true});const isolated=facade.Datas;assert.notEqual(isolated,db);assert.equal(db.read('ob_ws_config').wsToken,'do-not-disclose');
assert.equal(isolated.read('ob_ws_config').wsToken,'do-not-disclose');isolated.write('ob_chat_list',[]);
assert.deepEqual(data.ob_chat_list,[{id:'1'}]);
const sourceCopy=isolated.read('another');
assert.equal(sourceCopy,null);isolated.remove('ob_ws_config');assert.equal(isolated.read('ob_ws_config'),null);
assert.ok(writes.every(k=>k.startsWith('framelab_qq_')));assert.equal(data.ob_ws_config.wsToken,'do-not-disclose');
class Store {read(k){return data[k];}write(k,v){writes.push(k);data[k]=v;}}
const classFacade=isolateQQBridge({Dbase:Store});classFacade.Dbase.write('constructor_test',1);assert.equal(data.framelab_qq_constructor_test,1);assert.equal(data.constructor_test,undefined);
const v={selfId:'',selfNick:'测试账号',sideCollapsed:false,activeTab:'chats',filteredChatList:[],filteredFriendList:[],filteredGroupList:[],messages:[],pendingImages:[],canvasImage:()=>'',getBodyParts:m=>m.parts||[],connectionLabel:'离线演示 · 非真实消息',currentChat:{id:'demo',type:'group',name:'框架测试群'},_listOffset:0,_messageOffset:0};
v.filteredChatList=Array.from({length:1000},(_,i)=>({id:String(i),type:'group',name:'测试群 '+i,lastMsg:'中文与 English 消息预览',unread:i===0?8:0}));
v.messages=[{senderId:'1',senderName:'开发测试',text:'这是自研框架渲染的中文消息。支持换行、滚动和图片。',parts:[{type:'text',text:'这是自研框架渲染的中文消息。支持换行、滚动和图片。'}]},{senderId:'2',senderName:'我',isSelf:true,text:'收到，正在验证 Canvas 适配。'}];
let s=qqScene(v);assert.ok(s.commands.length<130,'Virtual list must stay bounded');assert.ok(s.commands.some(c=>c.text&&c.text.includes('自研框架')));
assert.equal(s.at(904,258).action,'send');assert.equal(s.at(100,80).action,'chat');
v.showSettings=true;v.directEndpoint='ws://example.invalid?access_token=must-not-leak';v.directToken='secret';
s=qqScene(v);assert.ok(!s.serialize().includes('must-not-leak'));assert.ok(!s.serialize().includes('secret'));assert.equal(s.at(100,55).action,'noop','Modal must block underlying rows');
v.showSettings=false;s=qqScene(v);if(process.argv[2])writeFileSync(process.argv[2],s.serialize());
// The compact menu must stay inside the chat viewport and consume outside taps.
v._panel='message';v.selectedMsg=v.messages[1];
let island=qqScene(v),copy=island.hits.find(h=>h.action==='copyMessage');
if(process.argv[3])writeFileSync(process.argv[3],island.serialize());
assert.ok(copy&&copy.x>=308&&copy.x+copy.w<=928);
assert.ok(copy.y>=48&&copy.y+copy.h<=234);
assert.equal(island.at(copy.x+10,copy.y+10).action,'copyMessage');
assert.equal(island.at(100,80).action,'closeIsland');
assert.ok(!island.commands.some(c=>c.text==='消息操作'));
// Offscreen/removed selections still have a bounded fallback anchor.
v.selectedMsg={};v._messageAnchor={x:920,y:270,w:100,h:200};
island=qqScene(v);copy=island.hits.find(h=>h.action==='copyMessage');
assert.ok(copy.x+copy.w<=928&&copy.y+copy.h<=234);
v._panel='';v.selectedMsg=null;
console.log('PASS isolated storage, virtual rows, hit testing, modal blocking, secret masking');
// A long conversation must not repeatedly parse or lay out its history while scrolling.
let reads=0;
v.messages=Array.from({length:10000},(_,i)=>({senderId:'1',text:'第 '+i+' 条测试消息',parts:[{type:'text',text:'第 '+i+' 条测试消息'}]}));
v.getBodyParts=m=>{reads++;return m.parts;};v._msgRevision=1;v._messageOffset=0;
qqScene(v);const layoutBuilds=v._messageLayout.builds;reads=0;
for(let i=0;i<60;i++){v._messageOffset=i*25;const page=qqScene(v);assert.ok(page.commands.length<150);}
assert.equal(reads,0);assert.equal(v._messageLayout.builds,layoutBuilds);
const last=v.messages[v.messages.length-1],oldHeight=v._messageLayout.rows.at(-1).h;
last.parts[0].text='这是一条需要正确重排的长消息。'.repeat(20);v._msgRevision++;
qqScene(v);assert.ok(v._messageLayout.rows.at(-1).h>oldHeight);
const hues=qqScene(v).commands.map(c=>c.color).filter(Boolean);
assert.ok(hues.every(c=>{if(!/^#[0-9a-f]{6,8}$/i.test(c))return true;const r=parseInt(c.slice(1,3),16),g=parseInt(c.slice(3,5),16),b=parseInt(c.slice(5,7),16);return !(b>r+10&&b>g+10);}), 'Theme must not return to blue');
console.log('PASS 10k-message scroll reuses layout, message edits invalidate, neutral dark palette');

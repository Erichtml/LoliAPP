import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {AppPages} from '../ui/src/applications/legacy/manager.js';
import {registerNativeCore} from '../ui/src/applications/qq/res/native-core.js';
import {qqbotMixin} from '../ui/src/applications/qq/res/qqbot.js';
import {loliScene} from '../ui/src/components/shell/view.js';
import {BackgroundApps} from '../ui/src/system/background-apps.js';
import {NotificationCenter} from '../ui/src/system/services/notifications.js';
import {LoliModel} from '../ui/src/system/model.js';

const clock = new Map();
const db = {read: key => clock.get(key), write: (key, value) => clock.set(key, value)};
const handlers = new Map();
globalThis.$falcon = {
  on(name, handler) { if (!handlers.has(name)) handlers.set(name, new Set()); handlers.get(name).add(handler); },
  off(name, handler) { handlers.get(name)?.delete(handler); },
  trigger(name, data) { for (const handler of handlers.get(name) || []) handler({data}); }
};
let callback, starts = 0, stops = 0;
const bridge = {Dbase:db, Shell:{getWlan0Address:()=>'00:11:22:33:44:55',exec:()=>({output:''})}, Chaty:{
  start(){starts++;return true;}, stop(){stops++;}, setEventCallback(fn){callback=fn;},
  updateConfig(){}, send(){return true;}
}};
const center = new NotificationCenter(db);
const model = new LoliModel(bridge,null,()=>{});
model.unlocked = true;
model.page = 'desktop';
const source = readFileSync(new URL('../ui/src/pages/index.vue',import.meta.url),'utf8').split('<script>')[1].split('</script>')[0]
  .replace(/^import .*;$/gm,'').replace('export default','return');
const page = new Function('OriginalQQ',source)({});
const host = {...page.methods,_loli:model,_workspace:'loli',canvasWidth:936,canvasHeight:280,_services:{notifications:center},
  canvasImage(){return '';},invalidateCanvas(){},animateCanvas(){},leaveTemporaryPage(){},toast(){}};
const pages = host._appPages = new AppPages(host,bridge);
const runtime = new BackgroundApps(event=>center.push(event),(_id,error)=>{throw error;});
runtime.register('chaty',{version:1,start:context=>pages.startChatyService(context)});
let qqRun;
runtime.register('qq',{version:1,start:context=>{qqRun=context;}});
runtime.resume();
runtime.resume();
assert.equal(starts,1);
assert.equal(pages.active,'','Chaty receives before its page is opened');
const live = (id,user='visitor') => ({type:'message',data:{message_id:id,user_id:user,message_type:'private',message:'消息 '+id,sender:{nickname:'访客'}}});
callback([live(40),live(40),live(41,'00:11:22:33:44:55_rk')]);
assert.equal(center.entries.length,1);
assert.equal(center.entries[0].chatId,'visitor');
assert.equal(center.entries[0].count,1);
assert.equal(center.visibleBanner(true,1000).route,'chaty');
await host.dispatchLoli('loliNotificationOpen',center.entries[0]);
assert.equal(pages.active,'chaty');
assert.equal(pages.get().currentChat.id,'visitor');
assert.equal(center.entries[0].read,true);
callback([live(42)]);
assert.equal(center.entries[0].event,'40','An open conversation does not generate another notification');
pages.close('chaty');
host._workspace='loli';
callback([live(43)]);
assert.equal(stops,0);
assert.equal(center.entries[0].event,'43');

registerNativeCore({QQCore:{invoke: (op, data) => op==='version' ? 1 : JSON.stringify(data)}});
const qqMessages=[];
const qq={_seenKeysFor:()=>({}), resolveRealtimeMessageContext:p=>({chatType:'group',chatId:'visitor',senderName:'群友',isSelf:p.self}),
  extractText:()=> '新消息',parseMessageParts:()=>[],getMessagesArray:()=>qqMessages,
  findRecentDuplicateMessage:(list,msg)=>list.some(item=>item.msgId===msg.msgId),findGroupName:()=> '测试群',
  saveChatMessagesToDB(){},touchChat(){},notifyQQMessage:event=>qqRun.notify(event)};
for(const data of [{message_id:1},{message_id:1},{message_id:2,self:true}])qqbotMixin.methods.handleIncomingMsg.call(qq,data);
assert.equal(center.entries.find(x=>x.route==='qq').count,1);
assert.equal(center.entries.find(x=>x.route==='qq').chatType,'group');
const originalBanner=center.visibleBanner(true,1050);
qqbotMixin.methods.handleIncomingMsg.call(qq,{message_id:3},true);
assert.equal(center.entries.find(x=>x.route==='qq').count,2);
assert.equal(center.visibleBanner(true,5500),null,'A catch-up message does not restart the live banner');
assert.equal(originalBanner.event,'1');

await host.dispatchLoli('loliNotificationSettings');
for(const orientation of ['landscape','portrait']){
  model.orientation=orientation;
  const scene=loliScene(host);
  const actions=scene.hits.filter(h=>h.action==='loliNotificationMode');
  assert.equal(actions.length,9);
  assert.ok(actions.every(h=>h.x>=0&&h.y>=0&&h.x+h.w<=scene.w&&h.y+h.h<=scene.h));
}
await host.dispatchLoli('loliNotificationMode',{id:'chaty',mode:'off'});
assert.equal(new NotificationCenter(db).mode('chaty'),'off');
assert.ok(center.entries.every(x=>x.route!=='chaty'));
callback([live(44)]);
assert.ok(center.entries.every(x=>x.route!=='chaty'));
await host.dispatchLoli('loliNotificationMode',{id:'chaty',mode:'history'});
center.hideBanner();
callback([live(45)]);
assert.equal(center.entries[0].event,'45');
assert.equal(center.visibleBanner(true,1200),null);

const staleCallback=callback,staleQQ=qqRun;
runtime.suspend();
runtime.suspend();
assert.equal(stops,1);
assert.equal(handlers.get('chaty_bg_command').size,0);
runtime.resume();
assert.equal(starts,2);
staleCallback([live(46)]);
assert.equal(center.entries[0].event,'45');
assert.equal(staleQQ.notify({title:'旧会话'}),false);
runtime.destroy();
pages.destroy();
model.destroy();
console.log('PASS Chaty background delivery, QQ realtime notifications, conversation routing, notification preferences and stale callbacks');

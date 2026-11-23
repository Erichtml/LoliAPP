import assert from 'node:assert/strict';
import {chatPalettes} from '../ui/src/components/chat-theme.js';
import {mobileQQScene} from '../ui/src/applications/qq/mobile.js';
import {chatyScene} from '../ui/src/applications/legacy/messaging.js';
import {loliScene} from '../ui/src/components/shell/view.js';
import {CanvasKeyboard,keyboardScene} from '../ui/src/system/keyboard.js';
import {LoliModel} from '../ui/src/system/model.js';
const data=new Map(),db={read:key=>data.get(key),write:(key,value)=>data.set(key,value)};
const host={canvasImage:()=>''};
let invalidations=0;
const model=host._loli=new LoliModel({Dbase:db},host,()=>{invalidations++;});
data.set('native_chat_theme_qq','light');
data.set('native_chat_theme_chaty','light');
const make=()=>({$qqDbase:db,canvasImage:()=>'',avatarUrl:()=>'',selfNick:'洛洛',activeTab:'chats',currentChat:{id:'1',name:'学习小组'},_qqMobileChat:true,_mobileChatOpen:true,_draft:'草稿',_labDraft:'草稿',messages:[{text:'你好 Hello',senderId:'2'},{text:'收到，谢谢',isSelf:true}],getBodyParts:m=>[{type:'text',text:m.text}],filteredChatList:[{id:'1',name:'学习小组'}]});
for(const app of ['qq','chaty']){
 const p=make();
 for(const mode of ['dark','light']){
  model.setAppearance(mode);
  for(const portrait of [false,true])for(const panel of ['',...(app==='qq'?['qqAdd','qqFullText','message','settings']:['settings','add','message'])]){
   p._panel=app==='qq'&&panel!=='settings'?panel:'';p.showSettings=app==='qq'&&panel==='settings';p._labPanel=panel;p.selectedMsg=p.messages[0];
   model.orientation=portrait?'portrait':'landscape';
   const s=app==='qq'?mobileQQScene(p,portrait):chatyScene(host,p);
   assert.equal(s.light,mode==='light');assert.ok(s.commands.some(c=>c.color===chatPalettes[mode].bg||c.color===chatPalettes[mode].card));
   assert.ok(s.commands.some(c=>c.kind==='text'&&c.color===chatPalettes[mode].ink));
   assert.ok(!s.commands.some(c=>c.color===undefined&&c.kind==='rect'));
   assert.ok(!s.hits.some(h=>h.action==='qqMobileTheme'||h.payload?.method==='chatTheme'));
  }
 }
 assert.equal(p._draft,'草稿');assert.equal(p.currentChat.id,'1');
}
model.unlocked=true;model.page='settings';model.settingsTab='appearance';
const keyboard=new CanvasKeyboard({Dbase:db},'中文测试',()=>{},()=>{},{systemAppearance:true});
for(const [orientation,width,height] of [['landscape',936,280],['landscape',966,260],['portrait',280,936],['portrait',260,966]]){
 model.orientation=orientation;keyboard.portrait=orientation==='portrait';
 const current=loliScene(host);
 const target=current.hits.find(h=>h.action==='loliAppearance'&&h.payload!==model.appearance);
 assert.ok(target);
 assert.equal(current.at(target.x+target.w/2,target.y+target.h/2),target);
 assert.ok(model.setAppearance(target.payload));
 const changed=loliScene(host),shownKeyboard=keyboardScene(keyboard);
 assert.equal(changed.appearance,target.payload);
 assert.equal(shownKeyboard.appearance,target.payload);
 for(const scene of [changed,shownKeyboard]){
  const commands=JSON.parse(scene.serialize(width,height));
  assert.ok(commands.every(c=>c.color==null||typeof c.color==='string'));
 }
}
keyboard.finish(null);
assert.ok(invalidations>=3);
assert.equal(model.setAppearance('unknown'),false);
assert.equal(model.appearance,'light');
assert.equal(new LoliModel({Dbase:db},host,()=>{}).appearance,'light');
console.log('PASS shared chat appearance, persistence, live switching, and portrait/landscape overlays');

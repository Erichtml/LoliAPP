import assert from 'node:assert/strict';
import {chatThemeMode,toggleChatTheme,chatPalettes} from '../ui/src/framework/chat-theme.js';
import {mobileQQScene} from '../ui/src/qq/mobile.js';
import {chatyScene} from '../ui/src/ports/messaging.js';
const data={},db={read:k=>data[k],write:(k,v)=>{data[k]=v;}};
const make=()=>({$qqDbase:db,canvasImage:()=>'',avatarUrl:()=>'',selfNick:'洛洛',activeTab:'chats',currentChat:{id:'1',name:'学习小组'},_qqMobileChat:true,_mobileChatOpen:true,_draft:'草稿',_labDraft:'草稿',messages:[{text:'你好 Hello',senderId:'2'},{text:'收到，谢谢',isSelf:true}],getBodyParts:m=>[{type:'text',text:m.text}],filteredChatList:[{id:'1',name:'学习小组'}]});
for(const app of ['qq','chaty']){
 const p=make();assert.equal(chatThemeMode(p,app),'dark');
 for(const mode of ['dark','light']){
  assert.equal(chatThemeMode(p,app),mode);
  for(const portrait of [false,true])for(const panel of ['',...(app==='qq'?['qqAdd','qqFullText','message','settings']:['settings','add','message'])]){
   p._panel=app==='qq'&&panel!=='settings'?panel:'';p.showSettings=app==='qq'&&panel==='settings';p._labPanel=panel;p.selectedMsg=p.messages[0];
   const s=app==='qq'?mobileQQScene(p,portrait):chatyScene({_loli:{orientation:portrait?'portrait':'landscape'},canvasImage:()=>''},p);
   assert.equal(s.light,mode==='light');assert.ok(s.commands.some(c=>c.color===chatPalettes[mode].bg||c.color===chatPalettes[mode].card));
   assert.ok(s.commands.some(c=>c.kind==='text'&&c.color===chatPalettes[mode].ink));
   assert.ok(!s.commands.some(c=>c.color===undefined&&c.kind==='rect'));
   if(panel==='settings'){
    const h=s.hits.find(h=>app==='qq'?h.action==='qqMobileTheme':h.payload?.method==='chatTheme');assert.ok(h);assert.equal(s.at(h.x+h.w/2,h.y+h.h/2),h);
   }
  }
  if(mode==='dark')toggleChatTheme(p,app);
 }
 assert.equal(chatThemeMode(make(),app),'light');assert.equal(p._draft,'草稿');assert.equal(p.currentChat.id,'1');
}
const p=make();toggleChatTheme(p,'qq');assert.equal(chatThemeMode(make(),'qq'),'dark');assert.equal(chatThemeMode(make(),'chaty'),'light');
assert.equal(chatThemeMode({$qqDbase:{read:()=>({bad:true})}},'qq'),'dark');
const late={};assert.equal(chatThemeMode(late,'chaty'),'dark');late.$qqDbase=db;assert.equal(chatThemeMode(late,'chaty'),'light');
console.log('PASS theme persistence, isolation, late bridge, portrait/landscape, overlays and hit routing');

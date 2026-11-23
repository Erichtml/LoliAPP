import assert from 'node:assert/strict';
import {mkdirSync,writeFileSync} from 'node:fs';
import {wideChat} from '../ui/src/components/wide-chat.js';
mkdirSync('out/wide-chat',{recursive:true});
for(const qq of [true,false]){
 const p={selfNick:'洛洛',activeTab:'chats',currentChat:{id:'1',name:'学习小组',type:'group'},_qqMobileChat:true,_mobileChatOpen:true,_draft:'晚上一起复习',_labDraft:'晚上一起复习',messages:[{text:'今天的课程已经整理好了',senderId:'2',senderName:'小林'},{text:'好，晚上一起复习吧',isSelf:true,senderId:'1'}],filteredChatList:Array.from({length:100},(_,i)=>({id:String(i),name:'学习小组 '+i,type:'group',lastMsg:'发来了一条消息',unread:i%3})),getBodyParts:m=>[{type:'text',text:m.text}],canvasImage:()=>'',avatarUrl:()=>''};
 const s=wideChat(p,p,qq);assert.ok(s.commands.length<250);for(const h of s.hits)assert.ok(h.x>=0&&h.y>=0&&h.x+h.w<=936&&h.y+h.h<=280,JSON.stringify(h));
 assert.ok(s.hits.some(h=>qq?h.action==='chat':h.payload?.method==='chatSelect'));assert.ok(s.hits.some(h=>qq?h.action==='send':h.payload?.method==='send'));assert.ok(s.hits.some(h=>qq?h.action==='compose':h.payload?.method==='compose'));
 writeFileSync('out/wide-chat/'+(qq?'qq':'chaty')+'.json',s.serialize());
}
console.log('PASS wide QQ/Chaty message/list/input actions and bounded layout');

import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {saveDraft,restoreDraft,selectDraftChat,chatKey} from '../ui/src/applications/qq/mobile-state.js';
import {qqMobileAction} from '../ui/src/applications/qq/mobile-actions.js';
import {mobileQQScene} from '../ui/src/applications/qq/mobile.js';
import QQ from '../ui/src/applications/qq/original-page.js';
const data=new Map(),db={read:k=>data.get(k),write:(k,v)=>data.set(k,JSON.parse(JSON.stringify(v)))};
const a={id:'123',type:'private',name:'小林'},b={id:'123',type:'group',name:'学习群'};
const v={$qqDbase:db,currentChat:a,_draft:'A 草稿',pendingImages:['file:///userdisk/a.png'],toast(t){this.lastToast=t;},invalidateCanvas(){},canRecallMessage:QQ.methods.canRecallMessage,qqConnectionReady:true};
const select=function(chat){this.currentChat=chat;this.pendingImages=[];};
selectDraftChat(v,b,select);assert.equal(v._draft,'');v._draft='B 草稿';v.pendingImages=['file:///userdisk/b.png'];selectDraftChat(v,a,select);assert.equal(v._draft,'A 草稿');assert.deepEqual(v.pendingImages,['file:///userdisk/a.png']);assert.notEqual(chatKey(a),chatKey(b));
const restarted={$qqDbase:db,currentChat:b};restoreDraft(restarted);assert.equal(restarted._draft,'B 草稿');
// Gallery result finishing for A after opening B must only touch A's draft.
v.shell=null;v.currentChat=b;v.pendingImages=['file:///userdisk/b.png'];QQ.methods.uploadImageToPending.call(v,'/userdisk/late.png',a);assert.deepEqual(v.pendingImages,['file:///userdisk/b.png']);assert.ok(v._qqDrafts[chatKey(a)].images.includes('file:///userdisk/late.png'));
// Send result propagates; rejected creation must retain pending images.
v.pendingImages=['file:///userdisk/a.png'];v.doSend=()=>null;assert.equal(QQ.methods.sendWithImages.call(v,'hi'),null);assert.equal(v.pendingImages.length,1);v.doSend=()=> 'echo';assert.equal(QQ.methods.sendWithImages.call(v,'hi'),'echo');assert.equal(v.pendingImages.length,0);
// Recall changes local content only after a success response, never optimistically.
const message={isSelf:true,msgId:'m1',senderId:'456',text:'待撤回'};v.selectedMsg=message;let callback,marked=0;v.memberOp=(action,params,_text,cb)=>{assert.equal(action,'delete_msg');assert.equal(params.message_id,'m1');callback=cb;};v.markMessageRecalled=()=>marked++;v.describeOneBotFailure=(_p,f)=>f;
await qqMobileAction(v,'qqMobileRecall');assert.equal(marked,0);callback({status:'failed',retcode:1});assert.equal(marked,0);await qqMobileAction(v,'qqMobileRecall');callback({status:'ok',retcode:0});assert.equal(marked,1);
// Non-admin cannot invoke moderation even by submitting an action directly.
v.currentChat=b;v.selectedMember={userId:'456',canOperate:false,canSetCard:false};let moderation=0;v.memberOp=()=>moderation++;await qqMobileAction(v,'qqMobileMemberAction','kick');await qqMobileAction(v,'qqMobileMemberAction','mute');assert.equal(moderation,0);
v._draft='已有内容 ';await qqMobileAction(v,'qqMobileMemberAction','at');assert.ok(v._draft.startsWith('已有内容 '));assert.ok(v._draft.includes('[CQ:at,qq=456]'));
const sceneVM={...v,canvasImage:()=>'',_qqMobileChat:true,currentChat:b,activeTab:'chats',messages:[message],_msgRevision:1,getBodyParts:m=>[{type:'text',text:m.text}],pendingImages:['file:///userdisk/a.png'],memeList:[],addRequests:[{id:'r',userId:'789',kind:'friend',status:'pending'}],memberRows:[{user_id:'456',nickname:'小林',role:'member'}],classicFaceEmoji:()=>':)',formatFileMeta:()=>'',selectedMember:{userId:'456',name:'小林',canOperate:true,canSetCard:true},_qqFullMessage:{text:'中文全文\n'.repeat(10000)}};
for(const portrait of [true,false])for(const panel of ['qqAttachments','qqFaces','qqFullText','qqFile','qqRequests','qqMembers','qqMember','qqNotice','message']){
 sceneVM._panel=panel;sceneVM._panelOffset=0;sceneVM.selectedMsg=message;const s=mobileQQScene(sceneVM,portrait);assert.ok(s.commands.length<330,panel);for(const h of s.hits)assert.ok(h.x>=0&&h.y>=0&&h.x+h.w<=s.w+.01&&h.y+h.h<=s.h+.01,panel+' '+JSON.stringify(h));if(panel!=='message')assert.equal(s.at(5,80)?.action,'noop',panel+' must block lower page');
}
const source=readFileSync(new URL('../ui/src/pages/index.vue',import.meta.url),'utf8');assert.ok(source.includes('if(this.sendWithImages(text))'));assert.ok(source.includes('selectDraftChat(this,chat'));assert.ok(source.includes("p.p.type==='video')this.openVideoPart"));
console.log('PASS QQ per-chat draft persistence, late gallery isolation, send rejection, acknowledged recall, permission guard, full text virtualization and panel hit barriers');
// Notice and essence preserve all returned text, and late group responses are ignored.
const business=QQ.mixins[0].methods;
const group={currentChat:b,groupToolText:business.groupToolText,toolDeadline:()=>()=>{},describeOneBotFailure:(_p,f)=>f,memberOp(_a,_p,_t,cb){this.reply=cb;}};
business.loadGroupNotice.call(group);group.reply({status:'ok',data:[{message:{text:'完整公告'.repeat(150)}},{message:{text:'第二条'}}]});assert.ok(group.groupNoticeText.includes('完整公告'.repeat(150)));assert.ok(group.groupNoticeText.includes('第二条'));
business.loadGroupEssence.call(group);group.reply({status:'ok',data:[{content:[{type:'text',data:{text:'精华一'}}]},{content:'精华二'}]});assert.ok(group.groupEssenceText.includes('精华一'));assert.ok(group.groupEssenceText.includes('精华二'));
business.loadGroupNotice.call(group);const pendingNotice=group.reply;group.currentChat={type:'group',id:'another'};group.groupNoticeText='新群';pendingNotice({status:'ok',data:[{message:{text:'旧群'}}]});assert.equal(group.groupNoticeText,'新群');

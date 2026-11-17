import {toggleChatTheme} from '../framework/chat-theme';
import {beginSelection,toggleSelection,beginForward,sendForward} from './mobile-forward';
import {searchHistory} from './mobile-search';
import {chooseFile,sendFile,startVoice,stopVoice,sendVoice} from './mobile-transfer';
import {openHostKeyboard,copyHostText} from './res/loli-host';
import {saveDraft,insertDraft,chatKey,chatPreferences,changeChatPreference} from './mobile-state';
export async function qqMobileAction(v,a,p){
 const panel=key=>{v._panel=key;v._panelOffset=0;v.showChatSettings=false;};
 const requireChat=()=>!!v.currentChat;
 const ask=async(initial,done)=>{const owner=chatKey(v.currentChat),q=await openHostKeyboard(initial||'');if(q!==null&&owner===chatKey(v.currentChat))done(q);};
 if(a==='qqMobileTheme'){toggleChatTheme(v,'qq');}
 else if(a==='qqMobileBack'){saveDraft(v);v._qqSelecting=false;v._qqSelected=[];v._qqMobileChat=false;}
 else if(a==='qqMobileChatMenu'){v._qqMenuChat=p||v.currentChat;panel('qqChatMenu');}
 else if(a==='qqMobileChatPreference'){const c=v._qqMenuChat;if(c){const prefs=chatPreferences(v)[chatKey(c)]||{};changeChatPreference(v,c,p,!prefs[p]);}}
 else if(a==='qqMobileMarkUnread'){const c=v._qqMenuChat,entry=(v.chatList||[]).find(x=>chatKey(x)===chatKey(c));if(entry){entry.unread=Math.max(1,entry.unread||0);v.saveChatListToDB();}v._panel='';}
 else if(a==='qqMobileHideChat'){const c=v._qqMenuChat,key=String(c.type)+'_'+String(c.id);if(!(v.hiddenChats||[]).includes(key))v.hiddenChats=[...(v.hiddenChats||[]),key];v.persistHiddenChats();v._panel='';v.toast('已关闭会话，新消息到达后恢复');}
 else if(a==='qqMobileAdd'){panel('qqAdd');}
 else if(a==='qqMobileAddFriend')v.promptAddFriend();
 else if(a==='qqMobileAddGroup')v.promptAddGroup();
 else if(a==='qqMobileSelect')beginSelection(v,v.selectedMsg);
 else if(a==='qqMobileToggleSelected')toggleSelection(v,p);
 else if(a==='qqMobileCancelSelection'){v._qqSelecting=false;v._qqSelected=[];}
 else if(a==='qqMobileForward')beginForward(v,p||null);
 else if(a==='qqMobileForwardTarget')v._qqForwardTarget=p;
 else if(a==='qqMobileForwardMode')v._qqForwardMode=p;
 else if(a==='qqMobileForwardSend')await sendForward(v);
 else if(a==='qqMobileSearch')await searchHistory(v);
 else if(a==='qqMobileSearchKind'){v._qqSearchKind=p;await searchHistory(v);}
 else if(a==='qqMobileSearchDate'){await ask(v._qqSearchDate||'',q=>{if(q&&!/^\d{4}-\d{2}-\d{2}$/.test(q)){v.toast('日期格式：YYYY-MM-DD，留空清除');return;}v._qqSearchDate=q;});await searchHistory(v);}
 else if(a==='qqMobileSearchResult'){v._qqFullMessage=p;panel('qqFullText');}
 else if(a==='qqMobilePickFile')await chooseFile(v);
 else if(a==='qqMobileSendFile')sendFile(v);
 else if(a==='qqMobileDiscardFile'){v._qqPendingFile=null;v._panel='';}
 else if(a==='qqMobileVoice'){if(v._qqVoice||v._qqRecording)panel('qqVoice');else await startVoice(v);}
 else if(a==='qqMobileStopVoice')stopVoice(v);
 else if(a==='qqMobileSendVoice')await sendVoice(v);
 else if(a==='qqMobileCancelVoice'){stopVoice(v,true);v._qqVoice=null;v._panel='';}
 else if(a==='qqMobilePreviewVoice'){if(v._qqVoice)v.playAudioPath(v._qqVoice.path,'qq-voice-preview');}
 else if(a==='qqMobileAttachments')panel('qqAttachments');
 else if(a==='qqMobileRemoveImage'){v.removePendingImage(p);saveDraft(v);}
 else if(a==='qqMobileAt'){const m=v.selectedMsg;if(m&&v.currentChat?.type==='group'&&/^\d+$/.test(String(m.senderId))){insertDraft(v,'[CQ:at,qq='+m.senderId+'] ');v._panel='';}}
 else if(a==='qqMobileRecall'){const m=v.selectedMsg;if(!m||!v.canRecallMessage(m)||!v.qqConnectionReady){v.toast('消息无法撤回或 QQ 尚未就绪');return;}const owner={...v.currentChat};v.memberOp('delete_msg',{message_id:String(m.msgId)},'',packet=>{if(packet?.status==='ok'||packet?.retcode===0){v.markMessageRecalled(owner.type,owner.id,m.msgId);v.toast('已撤回');}else v.toast(v.describeOneBotFailure(packet,'撤回失败'));});v._panel='';}
 else if(a==='qqMobileFaces'){panel('qqFaces');v.openMemePicker();}
 else if(a==='qqMobileRefreshFaces')v.refreshMemePicker();
 else if(a==='qqMobileFace'){if(!v.qqConnectionReady){v.toast('QQ 尚未就绪');return;}v.sendFace({id:p});v._panel='';}
 else if(a==='qqMobileMeme'){if(!v.qqConnectionReady){v.toast('QQ 尚未就绪');return;}v.sendMeme(p);v._panel='';}
 else if(a==='qqMobileFile'){if(v._qqFilePart)v.downloadFilePart(v._qqFilePart);}
 else if(a==='qqMobileSaveImage')v.saveViewerImage();
 else if(a==='qqMobileRequests'){v.loadAddRequestsFromDB();panel('qqRequests');}
 else if(a==='qqMobileRequest'){const rec=(v.addRequests||[]).find(r=>r.id===p.id);if(rec)v.respondAddRequest(rec,p.approve);}
 else if(a==='qqMobileMembers'){if(v.currentChat?.type!=='group')return;v.ensureGroupMembers(v.currentChat.id,false);panel('qqMembers');}
 else if(a==='qqMobileRefreshMembers')v.refreshGroupMembers();
 else if(a==='qqMobileMember'){if(v.currentChat?.type!=='group')return;v.openMemberCardByUser(p);panel('qqMember');}
 else if(a==='qqMobileMemberAction'){
  const m=v.selectedMember;if(!m||!v.currentChat)return;
  if(p==='at'){insertDraft(v,'[CQ:at,qq='+m.userId+'] ');v._panel='';}
  else if(p==='private'){v.memberCardPrivate();v._qqMobileChat=true;v._panel='';}
  else if(p==='poke')v.memberCardPoke();
  else if(p==='mute'&&m.canOperate)v.memberCardMute(600);
  else if(p==='unmute'&&m.canOperate){v.memberOp('set_group_ban',{group_id:String(v.currentChat.id),user_id:m.userId,duration:0},'已解除禁言');}
  else if(p==='kick'&&m.canOperate){if(v._qqKickConfirm!==m.userId||Date.now()>(v._qqKickUntil||0)){v._qqKickConfirm=m.userId;v._qqKickUntil=Date.now()+5000;v.toast('5 秒内再次点击确认移出');}else{v._qqKickConfirm='';v.memberOp('set_group_kick',{group_id:String(v.currentChat.id),user_id:m.userId,reject_add_request:false},'已移出成员');}}
  else if(p==='card'&&m.canSetCard)await ask(m.card,q=>v.memberOp('set_group_card',{group_id:String(v.currentChat.id),user_id:m.userId,card:q.trim()},'群名片已更新'));
  else if(p==='title'&&m.canSetTitle)await ask(m.title,q=>v.memberOp('set_group_special_title',{group_id:String(v.currentChat.id),user_id:m.userId,special_title:q.trim()},'头衔已更新'));
 }
 else if(a==='qqMobileAlbums'){if(v.currentChat?.type!=='group')return;v.groupAlbumMedia=[];panel('qqAlbums');v.loadGroupAlbumList();}
 else if(a==='qqMobileAlbum'){v.groupAlbumMedia=[];panel('qqAlbumMedia');v.loadGroupAlbumMedia(p);}
 else if(a==='qqMobileAlbumImage'){if(p?.url){v.viewerImageUrl=p.url;v.viewerVisible=true;v._panel='';}}
 else if(a==='qqMobileNotice'){panel('qqNotice');v.loadGroupNotice();}
 else if(a==='qqMobileFullCopy'){await copyHostText(v._qqFullMessage?.text||'');v.toast('已复制');}
 else if(a==='qqMobileReplySource'){const text=v.resolveReplyFullText(p);v._qqFullMessage={text};panel('qqFullText');}
 else if(a==='qqMobileReadOlder'){v.loadMoreMessages();}
 else if(a==='qqMobileConnection'){v.openSettings();}
 v.invalidateCanvas();
}

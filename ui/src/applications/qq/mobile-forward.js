import {chatKey} from './mobile-state';
import {captureScope,scopeCurrent} from './operation-scope';
export function beginSelection(v,m){v._qqSelectionOwner=chatKey(v.currentChat);v._qqSelected=m?[m]:[];v._qqSelecting=true;v._panel='';}
export function toggleSelection(v,m){if(chatKey(v.currentChat)!==v._qqSelectionOwner){v._qqSelecting=false;return;}const old=v._qqSelected||[];if(old.includes(m))v._qqSelected=old.filter(x=>x!==m);else if(old.length<30)v._qqSelected=old.concat(m);else v.toast('一次最多选择 30 条');}
export function beginForward(v,m){if(v._qqForwardBusy){v.toast('请等待当前转发完成');return;}v._qqForwardMessages=m?[m]:(v._qqSelected||[]).slice();if(!v._qqForwardMessages.length){v.toast('请先选择消息');return;}v._qqForwardUncertain=false;v._qqForwardOwner=chatKey(v.currentChat);v._qqForwardTarget=null;v._qqForwardMode='merged';v._panel='qqForward';v._panelOffset=0;}
function content(m){return m.rawMessage??m.raw??m.parts??m.text??'';}
export async function sendForward(v){
 const target=v._qqForwardTarget,messages=v._qqForwardMessages||[];if(!target||!messages.length||v._qqForwardBusy)return;
 if(v._qqForwardUncertain){v.toast('上次转发已中断，部分消息可能已送达，请核对后重新选择消息');return;}
 if(!v.qqConnectionReady){v.toast('QQ 尚未就绪');return;}
 const scope=captureScope(v);if(!scopeCurrent(v,scope))return;if(scope.chat!==v._qqForwardOwner){v.toast('会话已切换，请重新选择转发消息');return;}
 const operation={scope};v._qqForwardOperation=operation;v._qqForwardBusy=true;const mode=v._qqForwardMode||'merged',owner=v._qqForwardOwner;const params={[target.type==='group'?'group_id':'user_id']:String(target.id)};
 const current=()=>v._qqForwardOperation===operation&&scopeCurrent(v,scope);
 const invoke=(action,p)=>new Promise(resolve=>v.requestNapCatAction(action,p,resolve,45000));
 try{
  if(mode==='merged'){
   params.messages=messages.map(m=>({type:'node',data:{user_id:String(m.senderId||v.selfId),nickname:String(m.senderName||'QQ 用户'),content:content(m)}}));
   const result=await invoke(target.type==='group'?'send_group_forward_msg':'send_private_forward_msg',params);if(!current())return;if(!(result?.status==='ok'||result?.retcode===0))throw Error(v.describeOneBotFailure(result,'合并转发失败'));
  }else{
   for(let i=0;i<messages.length;i++){
    if(!current())return;const result=await invoke(target.type==='group'?'send_group_msg':'send_private_msg',{...params,message:content(messages[i])});if(!current())return;if(!(result?.status==='ok'||result?.retcode===0)){v._qqForwardMessages=messages.slice(i);throw Error('已发送 '+i+' 条；其余保留待重试');}
   }
  }
  if(v._qqForwardOwner===owner){v._qqForwardMessages=[];v._qqSelected=[];v._qqSelecting=false;if(v._panel==='qqForward')v._panel='';}v.toast('已转发给 '+(target.name||target.id));
 }catch(e){if(current())v.toast(e.message||String(e));}finally{if(v._qqForwardOperation===operation){v._qqForwardOperation=null;v._qqForwardBusy=false;if(!v._hidden&&v._alive!==false)v.invalidateCanvas();}}
}

import {SystemSettings,shellQuote as q} from '../../compat/x7/system-settings';
import {openHostTool} from '../../system/services/loli-host';
import {chatKey} from './mobile-state';
import {captureScope,scopeCurrent} from './operation-scope';
const ROOT='/userdisk/loli-frame-lab/qq/recordings';
const success=p=>!!p&&(p.status==='ok'||p.retcode===0);
function io(v){return v._qqTransferIO||(v._qqTransferIO=new SystemSettings(v.shell,()=>v.invalidateCanvas()));}
export async function filePayload(v,path,max=5*1024*1024,current=()=>true){
 path=String(path||'').replace(/^file:\/\//,'');if(!path.startsWith('/userdisk/')||/[\0\r\n]/.test(path)||path.split('/').some(part=>part==='.'||part==='..'))throw Error('请选择设备文件');
 if(!current())throw Error('附件读取已取消');
 const size=Number((await io(v).run('wc -c < '+q(path))).trim());if(!Number.isFinite(size)||size<=0||size>max)throw Error('文件为空或超过 '+Math.round(max/1024/1024)+' MB');
 if(!current())throw Error('附件读取已取消');
 const data=(await io(v).run('base64 -w 0 '+q(path),20)).trim();if(!/^[A-Za-z0-9+/]+={0,2}$/.test(data)||data.length!==4*Math.ceil(size/3))throw Error('文件读取不完整');
 if(!current())throw Error('附件读取已取消');
 return {name:path.split('/').pop(),file:'base64://'+data,size};
}
export async function chooseFile(v){
 const owner=v.currentChat&&{...v.currentChat},scope=captureScope(v);if(!owner||v._qqTransferBusy||!scopeCurrent(v,scope))return;const path=await openHostTool('files');if(!path||!scopeCurrent(v,scope))return;
 if(chatKey(owner)!==chatKey(v.currentChat)){v.toast('会话已切换，请重新选择文件');return;}
 const operation={scope};v._qqTransferOperation=operation;v._qqTransferBusy=true;v.invalidateCanvas();try{const file=await filePayload(v,path,5*1024*1024,()=>scopeCurrent(v,scope)&&v._qqTransferOperation===operation);v._qqPendingFile={...file,owner};v._panel='qqSendFile';v._panelOffset=0;}catch(e){if(scopeCurrent(v,scope))v.toast(e.message||String(e));}finally{finishTransfer(v,operation);}
}
function finishTransfer(v,operation){if(v._qqTransferOperation!==operation)return;v._qqTransferOperation=null;v._qqTransferBusy=false;if(!v._hidden&&v._alive!==false)v.invalidateCanvas();}
export function sendFile(v){
 const pending=v._qqPendingFile;if(!pending||v._qqTransferBusy)return;
 if(pending.uncertain){v.toast('上次文件发送已中断，结果未知，请核对聊天后重新选择文件');return;}
 if(!v.qqConnectionReady){v.toast('QQ 尚未就绪，文件保留待发');return;}
 const owner=pending.owner,scope=captureScope(v);if(!scopeCurrent(v,scope))return;if(chatKey(owner)!==scope.chat){v.toast('会话已切换，请返回选择文件时的聊天再发送');return;}
 const operation={scope,pending};v._qqTransferOperation=operation;v._qqTransferBusy=true;
 try{v.requestNapCatAction(owner.type==='group'?'upload_group_file':'upload_private_file',{[owner.type==='group'?'group_id':'user_id']:String(owner.id),name:pending.name,file:pending.file},packet=>{
  if(v._qqTransferOperation!==operation)return;if(!scopeCurrent(v,scope)){finishTransfer(v,operation);return;}
  if(success(packet)){if(v._qqPendingFile===pending)v._qqPendingFile=null;v.toast('文件已发送');if(v._panel==='qqSendFile')v._panel='';}else v.toast(v.describeOneBotFailure(packet,'文件发送失败，点击重试'));finishTransfer(v,operation);
 },60000);}catch(e){if(scopeCurrent(v,scope))v.toast(e.message||'文件发送失败，点击重试');finishTransfer(v,operation);}
}
export async function startVoice(v){
 if(!v.currentChat||v._qqRecording||v._qqRecordStarting)return;const owner={...v.currentChat},scope=captureScope(v),operation={scope};const video=v.getVideoModule();if(!video||typeof video.startRecord!=='function'){v.toast('设备没有录音接口');return;}
 if(!scopeCurrent(v,scope))return;v._qqRecordOperation=operation;v._qqRecordStarting=true;try{await io(v).run('mkdir -p '+q(ROOT));if(!scopeCurrent(v,scope)||v._qqRecordOperation!==operation)return;const path=ROOT+'/voice-'+Date.now()+'.wav';
 if(v._media)v._media.interrupt();if(v.stopRecordPlayback)v.stopRecordPlayback();
 const ok=video.startRecord({file:path,rate:16000,channels:1,format:'s16',maxSeconds:60});if(!ok){v.toast('录音启动失败');return;}
 v._qqRecording={path,owner,started:Date.now()};v._qqVoice=null;v._panel='qqVoice';v.invalidateCanvas();}catch(e){if(scopeCurrent(v,scope))v.toast(e.message||'录音启动失败');}finally{if(v._qqRecordOperation===operation){v._qqRecordOperation=null;v._qqRecordStarting=false;}}
}
export function stopVoice(v,cancel=false){
 const recording=v._qqRecording;if(!recording)return;
 try{v.getVideoModule()?.stopRecord();}catch(e){v.toast('停止录音失败');if(!cancel)return;}
 v._qqRecording=null;const duration=Math.min(60000,Date.now()-recording.started);
 if(cancel){v._qqVoice=null;return;}if(duration<700){v.toast('录音太短，请重新录制');return;}
 v._qqVoice={...recording,duration};v._panel='qqVoice';v.invalidateCanvas();
}
export async function sendVoice(v){
 const voice=v._qqVoice;if(!voice||v._qqTransferBusy)return;if(!v.qqConnectionReady){v.toast('QQ 尚未就绪');return;}
 if(voice.uncertain){v.toast('上次语音发送已中断，结果未知，请核对聊天后重新录制');return;}
 if(chatKey(voice.owner)!==chatKey(v.currentChat)){v.toast('会话已切换，请返回录音时的聊天再发送');return;}
 const scope=captureScope(v),operation={scope};if(!scopeCurrent(v,scope))return;v._qqTransferOperation=operation;v._qqTransferBusy=true;v.invalidateCanvas();try{
  const file=await filePayload(v,voice.path,3*1024*1024,()=>scopeCurrent(v,scope)&&v._qqTransferOperation===operation);
  operation.pending=voice;v.requestNapCatAction(voice.owner.type==='group'?'send_group_msg':'send_private_msg',{[voice.owner.type==='group'?'group_id':'user_id']:String(voice.owner.id),message:[{type:'record',data:{file:file.file}}]},packet=>{if(v._qqTransferOperation!==operation)return;if(!scopeCurrent(v,scope)){finishTransfer(v,operation);return;}if(success(packet)){if(v._qqVoice===voice)v._qqVoice=null;if(v._panel==='qqVoice')v._panel='';v.toast('语音已发送');}else v.toast(v.describeOneBotFailure(packet,'语音发送失败，可重试'));finishTransfer(v,operation);},45000);
 }catch(e){if(scopeCurrent(v,scope))v.toast(e.message||String(e));finishTransfer(v,operation);}
}
export function pauseTransfer(v){v._qqTransferGeneration=(v._qqTransferGeneration||0)+1;if(v._qqTransferOperation?.pending)v._qqTransferOperation.pending.uncertain=true;if(v._qqForwardOperation)v._qqForwardUncertain=true;v._qqTransferOperation=null;v._qqTransferBusy=false;v._qqForwardOperation=null;v._qqForwardBusy=false;v._qqRecordOperation=null;v._qqRecordStarting=false;stopVoice(v,true);v._qqTransferIO?.pause();}

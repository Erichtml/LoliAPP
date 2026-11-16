import {SystemSettings,shellQuote as q} from '../framework/system-settings';
import {openHostTool} from './res/loli-host';
import {chatKey} from './mobile-state';
const ROOT='/userdisk/loli-frame-lab/qq/recordings';
const success=p=>!!p&&(p.status==='ok'||p.retcode===0);
function io(v){return v._qqTransferIO||(v._qqTransferIO=new SystemSettings(v.shell,()=>v.invalidateCanvas()));}
export async function filePayload(v,path,max=5*1024*1024){
 path=String(path||'').replace(/^file:\/\//,'');if(!path.startsWith('/userdisk/')||path.includes('\0'))throw Error('请选择设备文件');
 const size=Number((await io(v).run('wc -c < '+q(path))).trim());if(!Number.isFinite(size)||size<=0||size>max)throw Error('文件为空或超过 '+Math.round(max/1024/1024)+' MB');
 const data=(await io(v).run('base64 -w 0 '+q(path),20)).trim();if(!/^[A-Za-z0-9+/]+={0,2}$/.test(data)||data.length!==4*Math.ceil(size/3))throw Error('文件读取不完整');
 return {name:path.split('/').pop(),file:'base64://'+data,size};
}
export async function chooseFile(v){
 const owner=v.currentChat&&{...v.currentChat},generation=v._qqTransferGeneration||0;if(!owner||v._qqTransferBusy)return;const path=await openHostTool('files');if(!path||v._hidden||(v._qqTransferGeneration||0)!==generation)return;
 if(chatKey(owner)!==chatKey(v.currentChat)){v.toast('会话已切换，请重新选择文件');return;}
 v._qqTransferBusy=true;v.invalidateCanvas();try{const file=await filePayload(v,path);if(v._hidden||(v._qqTransferGeneration||0)!==generation||chatKey(owner)!==chatKey(v.currentChat))throw Error('会话已切换，请重新选择文件');v._qqPendingFile={...file,owner};v._panel='qqSendFile';v._panelOffset=0;}catch(e){v.toast(e.message||String(e));}finally{v._qqTransferBusy=false;v.invalidateCanvas();}
}
export function sendFile(v){
 const pending=v._qqPendingFile;if(!pending||v._qqTransferBusy)return;
 if(!v.qqConnectionReady){v.toast('QQ 尚未就绪，文件保留待发');return;}
 const owner=pending.owner;v._qqTransferBusy=true;
 v.requestNapCatAction(owner.type==='group'?'upload_group_file':'upload_private_file',{[owner.type==='group'?'group_id':'user_id']:String(owner.id),name:pending.name,file:pending.file},packet=>{
  v._qqTransferBusy=false;if(success(packet)){if(v._qqPendingFile===pending)v._qqPendingFile=null;v.toast('文件已发送');if(v._panel==='qqSendFile')v._panel='';}else v.toast(v.describeOneBotFailure(packet,'文件发送失败，点击重试'));v.invalidateCanvas();
 },60000);
}
export async function startVoice(v){
 if(!v.currentChat||v._qqRecording||v._qqRecordStarting)return;const owner={...v.currentChat},generation=v._qqTransferGeneration||0;const video=v.getVideoModule();if(!video||typeof video.startRecord!=='function'){v.toast('设备没有录音接口');return;}
 v._qqRecordStarting=true;try{await io(v).run('mkdir -p '+q(ROOT));if(v._hidden||(v._qqTransferGeneration||0)!==generation||chatKey(owner)!==chatKey(v.currentChat))return;const path=ROOT+'/voice-'+Date.now()+'.wav';
 const ok=video.startRecord({file:path,rate:16000,channels:1,format:'s16',maxSeconds:60});if(!ok){v.toast('录音启动失败');return;}
 v._qqRecording={path,owner,started:Date.now()};v._qqVoice=null;v._panel='qqVoice';v.invalidateCanvas();}catch(e){v.toast(e.message||'录音启动失败');}finally{v._qqRecordStarting=false;}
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
 if(chatKey(voice.owner)!==chatKey(v.currentChat)){v.toast('会话已切换，请返回录音时的聊天再发送');return;}
 v._qqTransferBusy=true;v.invalidateCanvas();try{
  const file=await filePayload(v,voice.path,3*1024*1024);if(chatKey(voice.owner)!==chatKey(v.currentChat))throw Error('会话已切换，语音尚未发送');
  v.requestNapCatAction(voice.owner.type==='group'?'send_group_msg':'send_private_msg',{[voice.owner.type==='group'?'group_id':'user_id']:String(voice.owner.id),message:[{type:'record',data:{file:file.file}}]},packet=>{v._qqTransferBusy=false;if(success(packet)){v._qqVoice=null;v._panel='';v.toast('语音已发送');}else v.toast(v.describeOneBotFailure(packet,'语音发送失败，可重试'));v.invalidateCanvas();},45000);
 }catch(e){v._qqTransferBusy=false;v.toast(e.message||String(e));v.invalidateCanvas();}
}
export function pauseTransfer(v){v._qqTransferGeneration=(v._qqTransferGeneration||0)+1;stopVoice(v,true);v._qqTransferIO?.pause();}

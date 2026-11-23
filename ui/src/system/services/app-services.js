import {LocalClipboard} from './clipboard';
import {LocalPicker} from './picker';
import {LocalCamera} from './camera';
import {NotificationCenter} from './notifications';
import {setTimeout,clearTimeout} from '../../compat/falcon/runtime-timers';
export class AppServices {
 constructor(host,bridge,camera){this.notifications=new NotificationCenter(bridge.Datas||bridge.Dbase,()=>host.invalidateCanvas());this.nativeCamera=camera;this.host=host;this.bridge=bridge;this.clipboard=new LocalClipboard(bridge.Datas||bridge.Dbase);this.pending=null;this.sequence=0;this.dead=false;}
 capabilities(){return {keyboard:true,clipboard:!!(this.bridge.Datas||this.bridge.Dbase),pickImage:!!this.bridge.Files,pickFile:!!this.bridge.Files,camera:!!this.nativeCamera,notification:true};}
 copy(text){return Promise.resolve(this.clipboard.write(text));}
 capture(){return this.pick('camera');}
 pick(kind){
  if(this.dead)return Promise.resolve({status:'error',error:'服务已关闭'});
  if(this.host._appPages&&this.host._appPages.keyboard)return Promise.resolve({status:'error',error:'请先关闭键盘'});
  if(this.pending)return Promise.resolve({status:'error',error:'请先完成当前选择'});
  if(kind==='camera'&&(this.host._qqRecording||this.host._qqRecordStarting))return Promise.resolve({status:'error',error:'请先完成当前录音'});
  // The camera and video decoder use the same hardware plane. Pausing retains
  // ownership, so release the video before taking the camera's return route.
  try{if(kind==='camera'&&this.host._appPages?.nativePlayer?.active)this.host._appPages.closeVideo();}
  catch(e){return Promise.resolve({status:'error',error:String(e.message||e)});}
  const host=this.host,workspace=host._workspace,identity=host._loli.session&&host._loli.session.cookie,request=++this.sequence;
  return new Promise(resolve=>{
   const pending={request,resolve,workspace,identity};this.pending=pending;
   const done=result=>{if(this.pending!==pending)return;this.pending=null;clearTimeout(pending.timer);this.picker=null;this.camera=null;
    const changed=identity!==(host._loli.session&&host._loli.session.cookie);
    if(['picker','camera'].includes(host._workspace))host._workspace=workspace;
    if(host._appPages)host._appPages.syncVideoCover();host.invalidateCanvas();resolve(changed?{status:'cancelled'}:result);
   };
   try{host.rememberCurrentTask();host._workspace=kind==='camera'?'camera':'picker';if(host._appPages)host._appPages.syncVideoCover();if(kind==='camera')this.camera=new LocalCamera(this.nativeCamera,done,()=>host.invalidateCanvas(),host._loli.orientation==='portrait',host.canvasWidth,host.canvasHeight);else this.picker=new LocalPicker(this.bridge,kind,done,()=>host.invalidateCanvas(),host._loli.orientation==='portrait');pending.timer=setTimeout(()=>this.cancel(),10*60*1000);host._workspace=kind==='camera'?'camera':'picker';if(host._appPages)host._appPages.syncVideoCover();host.invalidateCanvas();}
   catch(e){done({status:'error',error:String(e.message||e)});}
  });
 }
 cancel(){if(this.camera)this.camera.finish({status:'cancelled'});if(this.picker)this.picker.finish({status:'cancelled'});}
 destroy(){this.notifications.destroy();this.dead=true;this.cancel();}
}

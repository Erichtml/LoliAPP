import {Scene} from '../../components/scene';
import {videoHoleStyle} from '../../components/video-hole';
import {setTimeout,clearTimeout} from '../../compat/falcon/runtime-timers';
import {themeColor} from '../../components/theme';

const cameraBg = themeColor('#111318', '#f4f5f8');
const cameraInk = themeColor('#eceef3', '#242832');
const cameraError = themeColor('#efa9a9', '#a33138');
const cameraHint = themeColor('#aeb7c5', '#5d6573');

export class LocalCamera {
 constructor(native,done,changed,portrait,width,height){
  this.native=native;this.done=done;this.changed=changed;this.portrait=portrait;this.width=width;this.height=height;this.rotation=portrait?180:270;this.phase='opening';this.closed=false;this.error='';this.path='';this.start();
 }
 layout(){const w=this.portrait?280:936,h=this.portrait?936:280;return {w,h,x:12,y:56,pw:this.portrait?w-24:w-176,ph:h-120};}
 viewport(){const s=this.scene(true),style=videoHoleStyle(s,this.width,this.height),x=parseInt(style.left),y=parseInt(style.top),w=parseInt(style.width),h=parseInt(style.height);return {x:y,y:this.width-x-w,w:h,h:w,rotation:this.rotation};}
 setPortrait(portrait){
  if(this.closed||this.portrait===portrait)return;
  this.portrait=portrait;
  this.rotation=portrait?180:270;
  if(this.phase==='preview'){
   try{this.native.stopPreview();this.phase='rotating';this.stoppingAt=Date.now();}
   catch(e){this.fail(e);}
  }
  this.changed();
 }
 start(){if(this.closed)return;try{if(!this.native||!this.native.available())throw Error('设备相机不可用');if(!(this.width>0&&this.height>0))throw Error('屏幕配置尚未就绪');this.native.startPreview(this.viewport());this.phase='preview';this.error='';this.poll();}catch(e){this.fail(e);}this.changed();}
 poll(){clearTimeout(this.timer);if(this.closed||this.phase==='error'||this.phase==='result')return;this.timer=setTimeout(()=>{if(this.closed)return;try{const previous=this.phase,state=this.native.state();if(this.phase==='rotating'&&!state.preview){
    try{this.native.startPreview(this.viewport());this.phase='preview';}
    catch(e){if(Date.now()-this.stoppingAt>2500)throw e;}
   }else if(this.phase==='stopping'&&!state.preview){
    // The native core still rejects capture until the preview process is reaped.
    try{this.captureRotation=this.rotation;this.native.capture({rotation:this.captureRotation});this.phase='capturing';}catch(e){if(Date.now()-this.stoppingAt>2500)throw e;}
   }else if(this.phase==='capturing'&&state.captureDone){if(!state.captureOk)throw Error(state.error||'拍照失败');this.path=state.path;this.phase='result';}
   else if(this.phase==='preview'&&state.previewExited)throw Error('相机预览已停止，请重试');
   if(previous!==this.phase)this.changed();this.poll();}catch(e){this.fail(e);}},120);}
 fail(e){clearTimeout(this.timer);try{if(this.native)this.native.release();}catch(ignore){}this.phase='error';this.error=String(e.message||e);this.changed();}
 action(action){if(this.closed)return;if(action==='cancel')return this.finish({status:'cancelled'});if(action==='use'&&this.phase==='result')return this.finish({status:'selected',path:this.path,mime:'image/jpeg',name:this.path.split('/').pop()});if(action==='retry'&&(this.phase==='result'||this.phase==='error'))return this.start();if(action==='capture'&&this.phase==='preview'){try{this.native.stopPreview();this.phase='stopping';this.stoppingAt=Date.now();this.changed();}catch(e){this.fail(e);}}}
 back(){this.finish({status:'cancelled'});}
 scene(forceHole=false){const {w,h,x,y,pw,ph}=this.layout(),s=new Scene(w,h);s.portrait=this.portrait;s.rect(0,0,w,h,cameraBg);s.blockInput();s.iconButton('chevron',12,10,'serviceCamera','cancel');s.text('相机',58,8,w-140,38,20,cameraInk,{valign:'center'});
  if(forceHole||this.phase==='preview')s.add('videoHole',x,y,pw,ph,{});else if(this.phase==='result'){const rotated=(this.captureRotation??this.rotation)%180!==0,iw=rotated?1080:1920,ih=rotated?1920:1080,scale=Math.min(pw/iw,ph/ih);s.image(this.path,x+(pw-iw*scale)/2,y+(ph-ih*scale)/2,iw*scale,ih*scale);}else s.text(this.error||(this.phase==='capturing'?'正在保存照片…':this.phase==='stopping'?'准备拍照…':'正在打开相机…'),x+10,y,pw-20,ph,16,this.error?cameraError:cameraHint,{align:'center',valign:'center'});
  const bx=this.portrait?16:w-148,by=this.portrait?h-52:90,bw=this.portrait?(w-40)/2:132;
  if(this.phase==='preview')s.button('拍照',bx,by,bw,40,'serviceCamera','capture',true);
  if(this.phase==='result'){s.button('使用照片',bx,by,bw,40,'serviceCamera','use',true);s.button('重拍',this.portrait?bx+bw+8:bx,this.portrait?by:by+52,bw,40,'serviceCamera','retry');}
  if(this.phase==='error')s.button('重试',bx,by,bw,40,'serviceCamera','retry');s.button('取消',w-80,10,68,32,'serviceCamera','cancel');return s;
 }
 finish(result){if(this.closed)return;this.closed=true;clearTimeout(this.timer);try{if(this.native)this.native.release();}catch(ignore){}this.done(result);}
}

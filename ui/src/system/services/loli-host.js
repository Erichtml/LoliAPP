import {hostRuntime} from '../../compat/falcon/host';
import { registerNativeCore } from '../../applications/qq/res/native-core.js';
let bridgeModule=null;
let localVideo=null;
export function registerLocalVideo(handler){localVideo=handler;}
export function openLocalVideo(path,title){if(!localVideo)throw Error('本地视频模块尚未就绪');return localVideo(path,title);}
let localKeyboard=null;
let localServices=null;
export function registerLocalServices(services){localServices=services;}
export function registerLocalKeyboard(handler){localKeyboard=handler;}
export function registerHostBridge(M) {
  bridgeModule = M && M.default ? M.default : M;
  registerNativeCore(bridgeModule);
}
function toast(message) {
  try { hostRuntime()?.toast(message); } catch (e) {}
}
export function openHostKeyboard(text, options) { if(localKeyboard)return localKeyboard(text,options);toast('本地键盘尚未就绪');return Promise.resolve(null); }
async function pickLocal(kind){if(!localServices){toast('本地选择器尚未就绪');return null;}const result=await localServices.pick(kind);if(result.status==='error')toast(result.error);return result.status==='selected'?result.path:null;}
export function openHostGallery() { return pickLocal('image'); }
export async function openHostTool(kind) {
  if(kind==='files')return pickLocal('file');
  if(kind==='camera'){if(!localServices){toast('本地相机尚未就绪');return null;}const result=await localServices.capture();if(result.status==='error')toast(result.error);return result.status==='selected'?result.path:null;}
  toast('此工具尚不支持本地调用');return null;
}
export function hostNotify(msg,clear){if(!localServices)return false;const n=localServices.notifications;if(!n)return false;if(clear){n.clear(clear);return true;}return n.push(msg);}
// Kept as a compatibility hook; account state belongs to this app.
let localSession=()=>null,sessionRejected=()=>false;
export function registerLocalSession(provider,reject){
 localSession=provider;if(reject)sessionRejected=reject;
 const D=bridgeModule&&(bridgeModule.Datas||bridgeModule.Dbase);if(!D||!D.read)return;
 if(!D.__accountRead){D.__accountRead=D.read.bind(D);D.read=key=>key==='sys_login_session'?localSession():D.__accountRead(key);}
 if(!D.__accountWrite&&D.write){D.__accountWrite=D.write.bind(D);D.write=(key,value)=>key==='sys_login_session'?false:D.__accountWrite(key,value);}
 D.rejectSession=cookie=>sessionRejected(cookie);
}

export async function refreshHostSession(){return localSession();}

export async function copyHostText(text) {
  const ok=!!localServices&&await localServices.copy(text);
  if(!ok)toast('复制失败：本地剪贴板不可用');return ok;
}

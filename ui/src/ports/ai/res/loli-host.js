export {openHostKeyboard,openHostGallery,openHostTool,copyHostText,hostNotify,hostRequest,refreshHostSession} from '../../../qq/res/loli-host.js';
import {registerNativeCore} from './native-core.js';
export function registerHostBridge(M){registerNativeCore(M);}

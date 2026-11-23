export {openHostKeyboard,openHostGallery,openHostTool,copyHostText,hostNotify,refreshHostSession} from '../../../system/services/loli-host.js';
import {registerNativeCore} from './native-core.js';
export function registerHostBridge(M){registerNativeCore(M);}

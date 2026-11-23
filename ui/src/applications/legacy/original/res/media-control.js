import {mediaService} from '../../../../system/services/media';
// All consumers share the app-owned engine; never fall back to another app.
export function createMediaControl(){
 const request=payload=>{const service=mediaService();return service?Promise.resolve().then(()=>service.command(payload)):Promise.reject(Error('本地媒体服务尚未就绪'));};
 return {command:request,state:()=>request({action:'state'})};
}

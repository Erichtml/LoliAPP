import {createRimeIO} from '../../compat/device';
export const RIME_RESOURCE={name:'wanxiang-pure-17.2.5+loli.1.zip',size:33916796,sha256:'a7c5a9ec7cb95afbf72800b31c79874022542cb8b5cb578272e8ebba0cfb3d35'};
export const RIME_ROOT='/userdisk/loli-frame-lab/rime';
export class RimeResources {
 constructor(shell,io=createRimeIO(shell,RIME_ROOT,RIME_RESOURCE,'https://sq.loliyc.com/a/posc/'+RIME_RESOURCE.name)){this.io=io;this.pending=null;this.ready=false;this.dead=false;}
 ensure({verify=false}={}){
  if(this.dead)return Promise.reject(Error('词库服务已关闭'));
  if(this.pending)return this.pending;if(this.ready&&!verify)return Promise.resolve();if(verify)this.ready=false;
  const work=this.io.ensure(verify).then(()=>{if(this.dead)throw Error('词库服务已关闭');this.ready=true;});
  this.pending=work.then(value=>{this.pending=null;return value;},error=>{this.pending=null;throw Error('词库检查或下载失败，可重试或使用本地基础词库：'+error.message);});return this.pending;
 }
 destroy(){this.dead=true;this.io.pause();}
}

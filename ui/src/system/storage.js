import {createFileOperations} from '../compat/device';
import {setTimeout,clearTimeout} from '../compat/falcon/runtime-timers';
export const isImage=f=>/\.(png|jpe?g)$/i.test(f.name||'');
export const isDir=f=>!!(f.isDir||f.is_dir||f.type==='folder');
export function validName(name){return typeof name==='string'&&!!name.trim()&&!/[\/\\\0\r\n]/.test(name)&&name!=='.'&&name!=='..'&&name.length<=180;}
export function fileKind(f){return isDir(f)?'folder':isImage(f)?'image':/\.amr$/i.test(f.name)?'package':/\.(mp3|flac|wav|ogg|m4a)$/i.test(f.name)?'music':/\.(txt|md|json|log|ini|csv)$/i.test(f.name)?'text':'file';}
const TRASH='/userdisk/.loli-frame-trash',trashId=/^\d+-[a-z0-9]{5,12}$/;
const originalPath=p=>typeof p==='string'&&p.startsWith('/userdisk/')&&!p.startsWith(TRASH+'/')&&p!==TRASH&&p.slice(10).split('/').every(validName);
export class StorageBrowser {
 constructor(model,device=createFileOperations(model.bridge?.Shell)){this.m=model;this.io=device;this.busy=false;this.error='';this.filter='all';this.sort='name';this.hidden=false;this.clipboard=null;this.photos=[];this.album='';this.galleryOffset=0;this.photo=null;this.zoom=1;this.scanning=false;this.scanLimit=false;this.scanEpoch=0;this.timer=null;this.panX=0;this.panY=0;this.thumbs=new Map();this.thumbQueue=[];this.thumbActive=0;this.panel='';this.textOffset=0;this.trash=[];
  try{const saved=model.bridge.Dbase.read('lab_storage_trash');if(Array.isArray(saved))this.trash=saved.filter(x=>x&&typeof x.path==='string'&&x.path.startsWith(TRASH+'/')&&trashId.test(x.path.slice(TRASH.length+1))&&originalPath(x.original));}catch(e){}
 }
 thumbnail(f,large=false){
  const src=this.path(f),key=src+'|'+(f.mtime||0)+'|'+(f.sizeBytes||0)+'|'+large;
  const old=this.thumbs.get(key);if(old)return old.ready?old.path:'';
  if(this.thumbQueue.length>=24)return '';
  let hash=2166136261;for(let i=0;i<key.length;i++)hash=Math.imul(hash^key.charCodeAt(i),16777619);
  const path='/userdisk/loli-frame-lab/gallery-cache/'+(hash>>>0)+'.jpg',job={key,src,path,large,ready:false};
  if(this.thumbs.size>=512){const entry=[...this.thumbs.entries()].find(([,x])=>x.ready||x.failed);if(entry)this.thumbs.delete(entry[0]);}
  this.thumbs.set(key,job);if(large)this.thumbQueue.unshift(job);else this.thumbQueue.push(job);this.pumpThumbs();return '';
 }
 pumpThumbs(){
  if(this.m.destroyed)return;
  while(this.thumbActive<1&&this.thumbQueue.length){const job=this.thumbQueue.shift();this.thumbActive++;
   this.io.thumbnail(job).then(()=>{job.ready=true;},()=>{job.failed=true;this.error='图片预览失败，请检查图片格式';}).then(()=>{this.thumbActive--;this.changed();this.pumpThumbs();});
  }
 }
 stopThumbs(){for(const job of this.thumbQueue)this.thumbs.delete(job.key);this.thumbQueue=[];}
 changed(){if(!this.m.destroyed)this.m.changed();}
 list(){let rows=this.m.visibleFiles().filter(f=>(this.hidden||!f.name.startsWith('.'))&&(this.filter==='all'||fileKind(f)===this.filter));return rows.slice().sort((a,b)=>Number(isDir(b))-Number(isDir(a))||(this.sort==='date'?(Number(b.mtime)||0)-(Number(a.mtime)||0):this.sort==='size'?(Number(b.sizeBytes)||0)-(Number(a.sizeBytes)||0):a.name.localeCompare(b.name)));}
 path(f=this.m.selection){return f&&(f.path||this.m.filePath(f));}
 albums(){const map=new Map();for(const p of this.photos){const path=p.path.slice(0,p.path.lastIndexOf('/'));const a=map.get(path)||{path,name:path.split('/').pop()||'图片',photos:[]};a.photos.push(p);map.set(path,a);}return [...map.values()];}
 photoList(){return this.photos.filter(p=>!this.album||p.path.slice(0,p.path.lastIndexOf('/'))===this.album);}
 scan(){if(this.scanning)return;this.scanning=true;this.error='';this.scanLimit=false;for(const [key,job] of this.thumbs)if(job.failed)this.thumbs.delete(key);const epoch=++this.scanEpoch,queue=['/userdisk'],seen=new Set(),found=[];let count=0;
  const step=()=>{this.timer=null;if(epoch!==this.scanEpoch||this.m.destroyed)return;
   try{for(let n=0;n<2&&queue.length;n++){const path=queue.shift();if(seen.has(path))continue;seen.add(path);if(++count>400||found.length>=5000){this.scanLimit=true;queue.length=0;break;}
    const rows=this.m.nativeFiles.listFiles(path)||[];for(const f of rows){if(!f||!f.name||f.name.startsWith('.'))continue;const full=path+'/'+f.name;if(full==='/userdisk/loli-frame-lab')continue;if(isDir(f)){if(!['miniapp','node_modules'].includes(f.name))queue.push(full);}else if(isImage(f))found.push({...f,path:full});}}
    this.photos=found.slice().sort((a,b)=>(Number(b.mtime)||0)-(Number(a.mtime)||0));this.changed();
    if(queue.length)this.timer=setTimeout(step,16);else{this.scanning=false;this.changed();}
   }catch(e){this.scanning=false;this.error='图片扫描失败：'+String(e.message||e);this.changed();}
  };step();
 }
 stopScan(){this.scanEpoch++;if(this.timer)clearTimeout(this.timer);this.timer=null;this.scanning=false;}
 async run(operation){if(this.busy)throw Error('正在处理文件，请稍候');this.busy=true;this.error='';this.panel='';this.changed();try{return await operation();}catch(e){this.error=String(e.message||e);throw e;}finally{this.busy=false;this.changed();}}
 async mkdir(name){if(!validName(name))throw Error('文件夹名称无效');const path=this.m.path.replace(/\/$/,'')+'/'+name;await this.run(()=>this.io.mkdir(path));this.m.loadFiles();}
 async rename(name){if(!validName(name))throw Error('名称无效');const src=this.path(),dst=src.slice(0,src.lastIndexOf('/')+1)+name;if(src===dst)return;await this.run(()=>this.io.rename(src,dst));this.photo=null;this.m.dialog='';this.m.loadFiles();this.scanRefresh();}
 copy(cut){const f=this.m.selection;if(!f)return;this.clipboard={path:this.path(f),name:f.name,cut};this.m.dialog='';this.changed();}
 async paste(){const c=this.clipboard;if(!c)return;const dst=this.m.path.replace(/\/$/,'')+'/'+c.name;if(dst===c.path||dst.startsWith(c.path+'/'))throw Error('不能粘贴到原位置或自身目录');await this.run(()=>this.io.paste(c.path,dst,c.cut));if(c.cut)this.clipboard=null;this.m.loadFiles();this.scanRefresh();}
 saveTrash(){try{this.m.bridge.Dbase.write('lab_storage_trash',this.trash);}catch(e){this.error='回收记录保存失败';}}
 async refreshTrash(){
  // Only show entries for which a payload still exists. A journal left before
  // the move or after restoration does not become a phantom item.
  try{const output=await this.run(()=>this.io.listTrash(TRASH));
   const legacy=new Set(),found=new Map();for(const line of String(output).split('\n')){if(line.startsWith('legacy:')){legacy.add(line.slice(7));continue;}try{const x=JSON.parse(line);const dir=typeof x.path==='string'&&x.path.slice(0,-5);if(dir&&dir.startsWith(TRASH+'/')&&trashId.test(dir.slice(TRASH.length+1))&&x.path===dir+'/item'&&originalPath(x.original)&&validName(x.name))found.set(x.path,x);}catch(e){}}
   this.trash=[...this.trash.filter(x=>legacy.has(x.path)),...found.values()].sort((a,b)=>b.time-a.time);this.changed();
  }catch(e){}
 }
 async recycle(){const f=this.m.selection;if(!f)return;const src=this.path(f);if(!originalPath(src))throw Error('不能删除回收站中的文件');const time=Date.now(),dir=TRASH+'/'+time+'-'+Math.random().toString(36).slice(2,10).padEnd(8,'0'),item={name:f.name,path:dir+'/item',original:src,time};await this.run(()=>this.io.recycle(src,dir,item,TRASH));this.trash.unshift(item);this.photo=null;this.m.dialog='';this.m.loadFiles();this.scanRefresh();}
 async restore(item){if(!this.trash.includes(item)||!originalPath(item.original))throw Error('无效的回收记录');const journal=item.path.endsWith('/item'),dir=item.path.slice(0,-5);await this.run(()=>this.io.restore(item,dir,journal));this.trash=this.trash.filter(x=>x!==item);if(!journal)this.saveTrash();this.m.loadFiles();this.scanRefresh();}
 async install(){const f=this.m.selection;if(!f||fileKind(f)!=='package')return;if(!this.m.installer)throw Error('安装服务尚未就绪');this.busy=true;this.error='';this.changed();try{const result=await this.m.installer.install(this.path(f));this.panel='安装已确认 · '+result.version;this.m.dialog='';}catch(e){this.error=e.message;throw e;}finally{this.busy=false;this.changed();}}
 openPhoto(f){this.photo=f;this.zoom=1;this.panX=0;this.panY=0;this.m.dialog='';this.changed();}
 nextPhoto(delta){const rows=this.photoList(),i=rows.findIndex(x=>x.path===this.photo.path);if(i<0)return;this.photo=rows[Math.max(0,Math.min(rows.length-1,i+delta))];this.zoom=1;this.panX=0;this.panY=0;this.changed();}
 scanRefresh(){if(this.photos.length){this.stopScan();this.scan();}}
 destroy(){this.stopScan();this.stopThumbs();this.io.pause();}
}

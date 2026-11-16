import {SystemSettings,shellQuote as q} from '../framework/system-settings';
import {setTimeout,clearTimeout} from '../qq/res/runtime-timers';
export const isImage=f=>/\.(png|jpe?g)$/i.test(f.name||'');
export const isDir=f=>!!(f.isDir||f.is_dir||f.type==='folder');
export function validName(name){return typeof name==='string'&&!!name.trim()&&!/[\/\\\0\r\n]/.test(name)&&name!=='.'&&name!=='..'&&name.length<=180;}
export function fileKind(f){return isDir(f)?'folder':isImage(f)?'image':/\.amr$/i.test(f.name)?'package':/\.(mp3|flac|wav|ogg|m4a)$/i.test(f.name)?'music':/\.(txt|md|json|log|ini|csv)$/i.test(f.name)?'text':'file';}
const inside=p=>p==='/userdisk'||p.startsWith('/userdisk/');
export class StorageBrowser {
 constructor(model){this.m=model;this.io=new SystemSettings(model.bridge&&model.bridge.Shell,()=>{});this.busy=false;this.error='';this.filter='all';this.sort='name';this.hidden=false;this.clipboard=null;this.photos=[];this.album='';this.galleryOffset=0;this.photo=null;this.zoom=1;this.scanning=false;this.scanLimit=false;this.scanEpoch=0;this.timer=null;this.panX=0;this.panY=0;this.thumbs=new Map();this.thumbQueue=[];this.thumbActive=0;this.thumbIO=new SystemSettings(model.bridge&&model.bridge.Shell,()=>{});this.panel='';this.textOffset=0;this.trash=[];
  try{const saved=model.bridge.Dbase.read('lab_storage_trash');if(Array.isArray(saved))this.trash=saved.filter(x=>x&&inside(x.path)&&inside(x.original));}catch(e){}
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
  while(this.thumbActive<1&&this.thumbQueue.length){const job=this.thumbQueue.shift();this.thumbActive++;const bound=job.large?1024:240;
   const filter='scale='+bound+':'+bound+':force_original_aspect_ratio=decrease';
   this.thumbIO.run('mkdir -p /userdisk/loli-frame-lab/gallery-cache && (test -s '+q(job.path)+' || (nice -n 10 ffmpeg -nostdin -v error -threads 1 -filter_threads 1 -i '+q(job.src)+' -frames:v 1 -vf '+q(filter)+' -q:v 3 -y '+q(job.path+'.tmp.jpg')+' && mv -- '+q(job.path+'.tmp.jpg')+' '+q(job.path)+'))',15).then(()=>{job.ready=true;},()=>{job.failed=true;this.error='图片预览失败，请检查图片格式';}).then(()=>{this.thumbActive--;this.changed();this.pumpThumbs();});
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
 async run(command){if(this.busy)throw Error('正在处理文件，请稍候');this.busy=true;this.error='';this.panel='';this.changed();try{return await this.io.run(command,30);}catch(e){this.error=String(e.message||e);throw e;}finally{this.busy=false;this.changed();}}
 check(path){if(!inside(path)||path==='/userdisk'||path.includes('/../')||path.includes('/./'))throw Error('只能修改用户文件');return 'resolved=$(realpath '+q(path)+'); case "$resolved" in /userdisk/*) ;; *) exit 1;; esac; ';}
 destination(path){const parent=path.slice(0,path.lastIndexOf('/'));if(!inside(parent))throw Error('请选择用户目录');return 'parent=$(realpath '+q(parent)+'); case "$parent" in /userdisk|/userdisk/*) ;; *) exit 1;; esac; test ! -e '+q(path)+' && test ! -L '+q(path)+' && ';}
 async mkdir(name){if(!validName(name))throw Error('文件夹名称无效');const path=this.m.path.replace(/\/$/,'')+'/'+name;await this.run(this.destination(path)+'mkdir -- '+q(path));this.m.loadFiles();}
 async rename(name){if(!validName(name))throw Error('名称无效');const src=this.path(),dst=src.slice(0,src.lastIndexOf('/')+1)+name;if(src===dst)return;await this.run(this.check(src)+this.destination(dst)+'mv -- '+q(src)+' '+q(dst));this.photo=null;this.m.dialog='';this.m.loadFiles();this.scanRefresh();}
 copy(cut){const f=this.m.selection;if(!f)return;this.clipboard={path:this.path(f),name:f.name,cut};this.m.dialog='';this.changed();}
 async paste(){const c=this.clipboard;if(!c)return;const dst=this.m.path.replace(/\/$/,'')+'/'+c.name;if(dst===c.path||dst.startsWith(c.path+'/'))throw Error('不能粘贴到原位置或自身目录');await this.run(this.check(c.path)+this.destination(dst)+(c.cut?'mv -- ':'cp -R -- ')+q(c.path)+' '+q(dst));if(c.cut)this.clipboard=null;this.m.loadFiles();this.scanRefresh();}
 saveTrash(){try{this.m.bridge.Dbase.write('lab_storage_trash',this.trash);}catch(e){this.error='回收记录保存失败';}}
 async recycle(){const f=this.m.selection,src=this.path(f);if(!f)return;const path='/userdisk/.loli-frame-trash/'+Date.now()+'-'+Math.random().toString(36).slice(2,7);await this.run(this.check(src)+'mkdir -p /userdisk/.loli-frame-trash && '+this.destination(path)+'mv -- '+q(src)+' '+q(path));this.trash.unshift({name:f.name,path,original:src,time:Date.now()});this.saveTrash();this.photo=null;this.m.dialog='';this.m.loadFiles();this.scanRefresh();}
 async restore(item){await this.run(this.check(item.path)+this.destination(item.original)+'mv -- '+q(item.path)+' '+q(item.original));this.trash=this.trash.filter(x=>x!==item);this.saveTrash();this.m.loadFiles();this.scanRefresh();}
 async install(){const f=this.m.selection;if(!f||fileKind(f)!=='package')return;const out=await this.run(this.check(this.path(f))+'miniapp_cli install '+q(this.path(f)));const result=String(out).match(/\{[^\n]*"ret"\s*:\s*(-?\d+)[^\n]*\}/);if(!result||Number(result[1])!==0)throw Error('安装失败：'+String(out).slice(-140));this.panel='安装完成';this.m.dialog='';this.changed();}
 openPhoto(f){this.photo=f;this.zoom=1;this.panX=0;this.panY=0;this.m.dialog='';this.changed();}
 nextPhoto(delta){const rows=this.photoList(),i=rows.findIndex(x=>x.path===this.photo.path);if(i<0)return;this.photo=rows[Math.max(0,Math.min(rows.length-1,i+delta))];this.zoom=1;this.panX=0;this.panY=0;this.changed();}
 scanRefresh(){if(this.photos.length){this.stopScan();this.scan();}}
 destroy(){this.stopScan();this.stopThumbs();this.thumbIO.pause();this.io.pause();}
}

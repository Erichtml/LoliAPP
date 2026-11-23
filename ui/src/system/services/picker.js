import {Scene} from '../../components/scene';
import {StorageBrowser,isDir,validName} from '../storage';
import {themeColor} from '../../components/theme';

const pickerBg = themeColor('#111318', '#f4f5f8');
const pickerInk = themeColor('#eceef3', '#242832');
const pickerHint = themeColor('#9ca5b4', '#5d6573');
const pickerCard = themeColor('#1c2028', '#ffffff');
const folderIcon = themeColor('#ddc69a', '#885e20');
const fileIcon = themeColor('#b7c5dc', '#4e6080');
const pickerMeta = themeColor('#969eac', '#5d6573');
const pickerDescription = themeColor('#aab2c0', '#596475');
const pickerError = themeColor('#efa9a9', '#a33138');

const ROOT='/userdisk';
const image=f=>/\.(png|jpe?g|webp)$/i.test(f.name||'');
const mime=name=>({png:'image/png',jpg:'image/jpeg',jpeg:'image/jpeg',webp:'image/webp',txt:'text/plain',pdf:'application/pdf',mp4:'video/mp4',mp3:'audio/mpeg'}[String(name).split('.').pop().toLowerCase()]||'application/octet-stream');
export class LocalPicker {
 constructor(bridge,kind,done,changed,portrait=false){
  this.files=typeof bridge.Files==='function'&&!bridge.Files.listFiles?new bridge.Files():bridge.Files;this.kind=kind;this.done=done;this.changed=changed;this.portrait=portrait;this.path=ROOT;this.rows=[];this.offset=0;this.error='';this.closed=false;
  const model={bridge,nativeFiles:this.files,destroyed:false,changed:()=>{if(!this.closed)this.changed();},filePath:f=>this.path+'/'+f.name};this.model=model;this.storage=new StorageBrowser(model);this.load(ROOT);
 }
 load(path){
  if(this.closed||typeof path!=='string'||!(path===ROOT||path.startsWith(ROOT+'/'))||path.split('/').some(p=>p==='..'||p==='.')||/[\0-\x1f]/.test(path))return;
  this.error='';this.offset=0;this.rows=[];
  try{if(!this.files||!this.files.listFiles)throw Error('文件模块尚未就绪');const rows=this.files.listFiles(path);if(!Array.isArray(rows))throw Error('目录响应异常');
   this.path=path;this.rows=rows.filter(f=>f&&validName(f.name)&&!f.name.startsWith('.')&&(isDir(f)||this.kind==='file'||image(f))).sort((a,b)=>Number(isDir(b))-Number(isDir(a))||a.name.localeCompare(b.name));
  }catch(e){this.error=String(e.message||'目录读取失败');}this.changed();
 }
 back(){if(this.path===ROOT)this.finish({status:'cancelled'});else this.load(this.path.slice(0,this.path.lastIndexOf('/'))||ROOT);}
 async choose(row){
  if(this.closed||!this.rows.includes(row))return;const path=this.path+'/'+row.name;
  if(isDir(row)){this.load(path);return;}
  try{
   // Re-read before returning: a removed or replaced item must not be attached.
   const rows=this.files.listFiles(this.path),current=Array.isArray(rows)&&rows.find(f=>f.name===row.name&&!isDir(f));
   if(!current||this.kind==='image'&&!image(current)||['sizeBytes','mtime'].some(key=>row[key]!=null&&current[key]!=null&&String(row[key])!==String(current[key])))throw Error('文件已变化，请刷新后重试');
   this.finish({status:'selected',path,mime:mime(row.name),size:Number.isFinite(Number(current.sizeBytes))?Number(current.sizeBytes):null,name:row.name});
  }catch(e){this.error=String(e.message||'无法选择该文件');this.changed();}
 }
 action(payload){if(this.closed)return;const {type,row,path}=payload||{};if(type==='cancel')this.finish({status:'cancelled'});else if(type==='back')this.back();else if(type==='root')this.load(path);else if(type==='refresh')this.load(this.path);else if(type==='choose')return this.choose(row);}
 scroll(dy){this.offset=Math.max(0,Math.min(this.maxOffset||0,this.offset-dy));this.changed();}
 scene(){
  const W=this.portrait?280:936,H=this.portrait?936:280,s=new Scene(W,H);s.portrait=this.portrait;s.rect(0,0,W,H,pickerBg);s.blockInput();
  const act=(type,extra={})=>({type,...extra});
  s.iconButton('chevron',12,10,'servicePicker',act('back'));s.text(this.kind==='image'?'选择图片':'选择文件',58,8,W-158,38,20,pickerInk,{valign:'center'});s.button('取消',W-82,10,70,34,'servicePicker',act('cancel'));
  s.text(this.path,16,52,this.portrait?W-68:W-490,26,12,pickerHint,{valign:'center'});s.iconButton('refresh',W-46,48,'servicePicker',act('refresh'));
  const shortcuts=[['存储',ROOT],['下载',ROOT+'/Download'],['图片',ROOT+'/Pictures']];const gap=8,sw=this.portrait?(W-48)/3:112;
  shortcuts.forEach(([name,path],i)=>s.button(name,(this.portrait?16:W-438)+i*(sw+gap),this.portrait?86:48,sw,34,'servicePicker',act('root',{path})));
  const top=this.portrait?132:92,bottom=H-38,height=bottom-top,step=this.portrait?66:48,first=Math.floor(this.offset/step);this.maxOffset=Math.max(0,this.rows.length*step-height);this.offset=Math.min(this.offset,this.maxOffset);
  s.withClip([12,top,W-24,height],()=>this.rows.slice(first,first+Math.ceil(height/step)+1).forEach((f,i)=>{const y=top+(first+i)*step-this.offset;s.rect(12,y,W-24,step-6,pickerCard,12);
   const thumb=this.kind==='image'&&!isDir(f)&&/\.(png|jpe?g)$/i.test(f.name)?this.storage.thumbnail({...f,path:this.path+'/'+f.name}):'';
   if(thumb)s.image(thumb,22,y+7,step-20,step-20,7);else s.icon(isDir(f)?'folder':image(f)?'image':'file',26,y+12,24,isDir(f)?folderIcon:fileIcon);
   const left=step+12;s.text(f.name,left,y+3,W-left-28,28,14,pickerInk,{valign:'center'});s.text(isDir(f)?'文件夹':f.size||'点击选择',left,y+(this.portrait?29:25),W-left-28,this.portrait?18:14,this.portrait?11:10,pickerMeta);s.hit(12,y,W-24,step-6,'servicePicker',act('choose',{row:f}));}));
  if(!this.rows.length)s.text(this.error||'此目录没有可选择的'+(this.kind==='image'?'图片':'文件'),20,top+20,W-40,56,14,pickerDescription,{align:'center',valign:'center'});
  s.text(this.error||'选择后返回原页面 · '+this.rows.length+' 项',16,H-30,W-32,24,12,this.error?pickerError:pickerMeta,{valign:'center'});return s;
 }
 finish(result){if(this.closed)return;this.closed=true;this.model.destroyed=true;this.storage.destroy();this.done(result);}
}

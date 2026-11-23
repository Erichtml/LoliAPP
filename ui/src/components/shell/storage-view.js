import {inputField} from '../input-field';
import {layoutText} from '../text-layout';
import {Scene} from '../scene';
import {isDir,fileKind} from '../../system/storage';
import {themeColor} from '../theme';

const storageInk = themeColor('#eceef3', '#242832');
const storageHint = themeColor('#969eac', '#5d6573');
const storageBg = themeColor('#111318', '#f4f5f8');
const storageCard = themeColor('#1c2028', '#ffffff');
const folderIcon = themeColor('#ddc69a', '#885e20');
const fileIcon = themeColor('#b7c5dc', '#4e6080');
const storageError = themeColor('#efa9a9', '#a33138');
const storageRaised = themeColor('#20242d', '#e9ecf2');

const ink=storageInk,muted=storageHint,bg=storageBg,card=storageCard;
const text=(s,t,x,y,w,h=28,size=14,color=ink)=>s.text(String(t||''),x,y,w,h,size,color,{valign:'center'});
function action(s,title,x,y,w,a,p){s.rect(x,y,w,34,card,10);text(s,title,x+6,y,w-12,34,14);s.hit(x,y,w,34,a,p);}
function ico(s,i,x,y,a,p){s.icon(i,x+10,y+10,20,ink);s.hit(x,y,40,40,a,p);}
export function storageScene(v){
 const m=v._loli,b=m.storage,portrait=m.orientation==='portrait',s=new Scene(portrait?280:936,portrait?936:280),W=s.w,H=s.h,gallery=m.page==='gallery';s.portrait=portrait;s.rect(0,0,W,H,bg);
 ico(s,'chevron',4,6,'storageBack');if(portrait&&v._appPages?.keyboard?.field==='files-search'){s.rect(46,8,W-138,36,storageRaised,10);inputField(s,'files-search',m.fileQuery,'搜索文件',52,8,W-150,36,14,ink,muted);}else text(s,gallery?'图库':({all:'文件管理',image:'图片',music:'音乐',text:'文本',package:'安装包',folder:'文件夹'}[b.filter]||'文件管理'),52,8,W-148,36,20);ico(s,'search',W-88,6,'loliFileSearch');ico(s,'refresh',W-44,6,gallery?'storageScan':'loliFilesRefresh');
 if(!gallery)s.hit(52,8,W-150,36,'storageFilter');
 let top;
 if(gallery){
  if(portrait)text(s,b.scanning?'正在查找图片…':b.photos.length+' 张图片',16,52,W-32,30,14,muted);
  const albums=[{path:'',name:'全部'},...b.albums()];const selected=albums.findIndex(x=>x.path===b.album),start=Math.max(0,selected-1),shown=albums.slice(start,start+(portrait?3:8));shown.forEach((a,i)=>action(s,a.name,12+i*(portrait?88:108),portrait?90:52,portrait?82:102,'storageAlbum',a.path));
  const rows=b.photoList().filter(f=>!m.fileQuery||f.name.toLowerCase().includes(m.fileQuery.toLowerCase())),cols=portrait?3:8,gap=6,cw=(W-24-gap*(cols-1))/cols,step=cw+gap;top=portrait?138:96;const body=H-top-40;b.maxOffset=Math.max(0,Math.ceil(rows.length/cols)*step-body);b.galleryOffset=Math.min(b.galleryOffset,b.maxOffset);const first=Math.floor(b.galleryOffset/step)*cols;
  s.withClip([12,top,W-24,body],()=>rows.slice(first,first+(Math.ceil(body/step)+1)*cols).forEach((f,n)=>{const i=first+n,x=12+i%cols*(cw+gap),y=top+Math.floor(i/cols)*step-b.galleryOffset;s.rect(x,y,cw,cw,card,8);const thumb=b.thumbnail(f);if(thumb)s.image(thumb,x,y,cw,cw,8);else s.icon('image',x+cw/2-10,y+cw/2-10,20,muted);s.hit(x,y,cw,cw,'storagePhoto',f);}));
  if(!rows.length)text(s,b.scanning?'正在扫描…':'暂无图片，点击右上角刷新',20,top+40,W-40,60,15,muted);
 }else{
  text(s,m.path,portrait?14:206,portrait?52:10,portrait?W-28:W-320,28,13,muted);s.icon('down',portrait?142:166,19,12,muted);
  const shortcuts=[['内部存储','/userdisk'],['下载','/userdisk/Download'],['图片','/userdisk/Pictures']];shortcuts.forEach(([n,p],i)=>action(s,n,12+i*(portrait?88:120),portrait?88:54,portrait?82:112,'storagePath',p));
  const tools=[['新建','storageMkdir'],[b.sort==='name'?'名称':b.sort==='date'?'时间':'大小','storageSort'],[b.hidden?'隐藏开':'隐藏关','storageHidden'],['回收站','storageTrash']];tools.forEach(([n,a],i)=>action(s,n,(portrait?12:392)+i*(portrait?66:100),portrait?132:54,portrait?60:92,a));
  if(b.clipboard)action(s,'粘贴 '+b.clipboard.name,portrait?12:800,portrait?174:54,portrait?W-24:124,'storagePaste');
  top=portrait?(b.clipboard?220:180):98;const body=H-top-32,rows=b.list(),step=portrait?58:50,rowH=portrait?52:44;m.scrollMax=Math.max(0,rows.length*step-body);m.fileOffset=Math.min(m.fileOffset,m.scrollMax);
  s.withClip([12,top,W-24,body],()=>{const first=Math.floor(m.fileOffset/step);rows.slice(first,first+Math.ceil(body/step)+1).forEach((f,n)=>{const y=top+(first+n)*step-m.fileOffset,kind=fileKind(f);s.rect(12,y,W-24,rowH,card,12);s.icon(kind==='package'?'shop':kind==='text'?'file':kind==='image'?'image':kind==='music'?'music':kind==='folder'?'folder':'file',24,y+(rowH-22)/2,22,kind==='folder'?folderIcon:fileIcon);text(s,f.name,60,y+(portrait?3:0),W-112,26,15);text(s,isDir(f)?'文件夹':f.size||'',60,y+(portrait?28:23),W-112,20,12,muted);ico(s,'more',W-56,y+(rowH-40)/2,'storageMenu',f);s.hit(12,y,W-74,rowH,'storageOpen',f);});});
  if(!rows.length)text(s,m.fileError||'这个位置没有匹配的文件',20,top+20,W-40,60,15,muted);
 }
 text(s,b.busy?'正在处理…':b.error||b.panel||(b.scanLimit?'已显示扫描范围内的图片':gallery?b.photos.length+' 张图片':m.files.length+' 项'),12,H-30,W-24,24,12,b.error?storageError:muted);
 if(b.photo){const f=b.photo;s.rect(0,0,W,H,'#08090c');s.hit(0,0,W,H,'noop');const size=b.zoom; const photo=b.thumbnail(f,true);if(photo)s.withClip([0,58,W,H-122],()=>s.image(photo,-W*(size-1)/2+b.panX,58-(H-122)*(size-1)/2+b.panY,W*size,(H-122)*size));else text(s,b.error||'正在生成预览…',20,H/2,W-40);ico(s,'chevron',4,6,'storagePhotoClose');text(s,f.name,52,8,W-108,36,14);ico(s,'more',W-44,6,'storageMenu',f);[['上一张','storagePrevious'],[size===1?'放大':'适应','storageZoom'],['下一张','storageNext']].forEach(([n,a],i)=>action(s,n,12+i*(W-24)/3,H-54,(W-36)/3,a));}
 const overlay=m.dialog;
 if(overlay){s.rect(0,0,W,H,'#00000099');s.hit(0,0,W,H,'loliClose');const width=Math.min(W-24,560),x=(W-width)/2,y=portrait?190:14,h=portrait?470:H-28;s.rect(x,y,width,h,storageRaised,20);s.hit(x,y,width,h,'noop');text(s,m.previewTitle||m.selection&&m.selection.name||(overlay==='trash'?'回收站':'文件'),x+16,y+10,width-64,38,18);ico(s,'close',x+width-44,y+8,'loliClose');
  if(overlay==='image'){s.image(m.preview,x+12,y+58,width-24,h-70);}
  else if(overlay==='text'){if(b.textSource!==m.preview||b.textWidth!==width){b.textSource=m.preview;b.textWidth=width;b.textLines=layoutText(m.preview,width-32,{size:16,lineHeight:24,maxLines:300}).text.split('\n');}const first=Math.floor(b.textOffset/24);s.withClip([x+16,y+60,width-32,h-78],()=>b.textLines.slice(first,first+Math.ceil((h-78)/24)+1).forEach((line,i)=>text(s,line,x+16,y+60+(first+i)*24-b.textOffset,width-32,24,16)));}
  else if(overlay==='trash'){const items=b.trash,first=Math.floor(b.textOffset/56);s.withClip([x+12,y+60,width-24,h-72],()=>items.slice(first,first+Math.ceil(h/56)).forEach((f,i)=>action(s,'恢复 '+f.name,x+12,y+60+(first+i)*56-b.textOffset,width-24,'storageRestore',f)));if(!items.length)text(s,'回收站为空',x+16,y+70,width-32);}
  else{const f=m.selection;const entries=[...(!f||!isDir(f)?[['打开','storagePlay'],['预览','loliPreview']]:[]),...(f&&fileKind(f)==='package'?[['安装 AMR','storageInstall']]:[]),['重命名','storageRename'],['复制','storageCopy'],['移动','storageCut'],['移到回收站','storageRecycle']];const cols=portrait?1:3,cw=(width-32-(cols-1)*8)/cols;entries.forEach(([n,a],i)=>action(s,n,x+16+(i%cols)*(cw+8),y+64+Math.floor(i/cols)*48,cw,a));if(f)text(s,(f.size||'')+'  '+b.path(f),x+16,y+h-48,width-32,32,12,muted);}
 }
 return s;
}

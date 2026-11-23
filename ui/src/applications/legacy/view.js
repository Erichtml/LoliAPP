import {legacyApps} from './definitions';
import {optionsScene} from '../../components/options-view';
import {biliFeedScene} from '../bilibili/bili-feed';
import {toast} from '../../components/feedback';
import {nativePlayerScene} from '../../system/native-player';
import {keyboardScene} from '../../system/keyboard';
import {header,tab,surface,UI} from '../../components/chrome';
import {appFailure,pluginScene} from '../../components/app-page';
import {Scene} from '../../components/scene';
import {wallpaper,appIcon} from '../../components/shell/home';
import {palette,themeColor} from '../../components/theme';
import {qqScene} from '../qq/view';

const legacyCard = themeColor('#26272d', '#ffffff');
const legacyTrack = themeColor('#696b77', '#c9d0dd');
const legacyHint = themeColor('#a3a2b0', '#5d6573');
const legacyAction = themeColor('#3d4a41', '#d9eee1');
const legacyActionBorder = themeColor('#303d34', '#c9e4d3');
const legacyModal = themeColor('#25262bf5', '#f7f8fcf7');

const titles={bilibili:'哔哩',chaty:'Chaty',music:'音乐',novel:'小说',shop:'应用商店',timetable:'课程表',tools:'工具箱',camera:'相机',gallery:'相册'};
const ink=UI.ink,muted=UI.muted;
const text=(s,t,x,y,w,h=26,size=16,color=ink)=>s.text(String(t||''),x,y,w,h,size,color,{valign:'center'});
const action=(method,...args)=>({method,args});
function button(s,t,x,y,w,method,args=[],on=false){s.button(t,x,y,w,36,'portAction',action(method,...args),on);}
function panel(s,x,y,w,h){surface(s,x,y,w,h);}
function tabs(s,p,rows){rows.forEach(([title,key,method,...args],i)=>tab(s,title,24+i*100,56,88,'portAction',action('tab',key,method,...args),(p._labTab||rows[0][1])===key));}
function picture(s,v,url,x,y,w,h){const src=url&&v.canvasImage(String(url).replace(/^\/\//,'https://'));s.rect(x,y,w,h,legacyCard,10);if(src)s.image(src,x,y,w,h,10);else s.icon('image',x+(w-20)/2,y+(h-20)/2,20,legacyTrack);}
function empty(s,p){s.icon('spark',451,140,32,legacyHint);text(s,p._labError||p.tipText||p.shopsError||(p.isLoading||p.isLoadingShops?'正在加载…':'这里暂时没有内容'),240,185,456,28,16,muted);}
function grid(s,v,p,items,kind){
 const top=104,step=164,cols=4,cw=210,gap=16,offset=p._labOffset||0;
 p._labMax=Math.max(0,Math.ceil(items.length/cols)*step-158);p._labOffset=Math.min(offset,p._labMax);
 s.withClip([24,top,888,158],()=>{const first=Math.floor(p._labOffset/step)*cols;for(let i=first;i<Math.min(items.length,first+cols*2);i++){
  const item=items[i],x=24+(i%cols)*(cw+gap),y=top+Math.floor(i/cols)*step-p._labOffset;
  picture(s,v,item.cover||item.pic||item.img,x,y,cw,90);
  text(s,item.title||item.name,x+2,y+98,cw-4,26,15);text(s,item.author||item.singer||item.version||item.desc,x+2,y+126,cw-4,22,13,muted);
  const method=kind==='bilibili'?'biliOpen':kind==='novel'?'openBookChapters':kind==='shop'?'shopDetail':'onPlaylistClick';
  s.hit(x,y,cw,152,'portAction',action(method,item));
 }});if(!items.length){if(p.isLoading||p.isLoadingShops){for(let i=0;i<4;i++){const x=24+i*226;panel(s,x,104,210,152);s.rect(x+8,112,194,80,legacyCard,10);s.rect(x+12,206,146,9,legacyAction,4);s.rect(x+12,231,84,7,legacyActionBorder,3);}}else empty(s,p);}
}
function list(s,p,items,make,top=104,height=158){
 const rowH=52,offset=p._labOffset||0;p._labMax=Math.max(0,items.length*rowH-height);p._labOffset=Math.min(offset,p._labMax);
 s.withClip([24,top,888,height],()=>{const start=Math.floor(p._labOffset/rowH);for(let i=start;i<Math.min(items.length,start+Math.ceil(height/rowH)+1);i++)make(items[i],i,top+i*rowH-p._labOffset);});if(!items.length)empty(s,p);
}
function row(s,item,i,y,method,detail){s.rect(88,y+49,812,1,UI.line);text(s,String(i+1).padStart(2,'0'),38,y+9,36,28,14,muted);text(s,item.title||item.name,88,y+2,602,25,16);text(s,detail||(typeof item.singer==='object'?JSON.stringify(item.singer):item.singer)||item.author,88,y+26,690,18,13,muted);s.icon('chevron',874,y+15,16,muted);s.hit(24,y,888,46,'portAction',action(method,item,i));}
function modal(s,title){s.hit(0,0,936,280,'noop');s.rect(0,0,936,280,'#00000099');s.glass(80,12,776,250,20,legacyModal);text(s,title,104,24,648,32,20);s.iconButton('close',800,20,'portAction',action('panel',''));}
function shop(s,v,p){
 tabs(s,p,[['全部应用','all','fetchShopList'],['已安装','installed','loadDeviceApps',true]]);grid(s,v,p,p.keyword?p.searchResults:p._labTab==='installed'?p.installedApps||[]:p.allApps||[],'shop');
 if(p._labPanel==='shop'&&p._labItem){const it=p._labItem;modal(s,it.name);text(s,it.description||it.desc,104,72,704,72,16);text(s,[it.version,it.developer].filter(Boolean).join(' · '),104,152,704,28,14,muted);(it.channels||[]).slice(0,3).forEach((ch,i)=>button(s,p.dlActive?'下载中 '+p.dlProgress+'%':ch.name||'安装',104+i*232,208,216,'downloadAndInstall',[ch.url,it,null],i===0));}
}
function timetable(s,p){
 button(s,'增加节次',650,54,120,'addPeriod');button(s,'识别课程表',782,54,130,'pickImages');text(s,p.todayLabel,24,54,560,36,18,muted);
 const data=p.data||{days:5,periods:[],grid:[]},days=Math.min(7,data.days||5),w=788/days,offset=p._labOffset||0;p._labMax=Math.max(0,data.periods.length*48-132);
 for(let d=0;d<days;d++)text(s,['周一','周二','周三','周四','周五','周六','周日'][d],124+d*w,96,w,26,14,muted);
 s.withClip([24,128,888,134],()=>{const first=Math.floor(offset/48);for(let i=first;i<Math.min(data.periods.length,first+4);i++){const y=128+i*48-offset;text(s,'第 '+(i+1)+' 节',24,y,92,42,14,muted);s.hit(24,y,92,42,'portAction',action('editPeriodTime',i));for(let d=0;d<days;d++){panel(s,124+d*w,y,w-8,42);text(s,data.grid[i]&&data.grid[i][d]||'—',132+d*w,y+4,w-24,34,14);s.hit(124+d*w,y,w-8,42,'portAction',action('editCell',i,d));}}});
 if(p._labPanel==='ai'){modal(s,'识别课程表');text(s,p.aiStatus||'已选择图片，可开始识别',104,76,704,52,16);button(s,p.aiBusy?'识别中…':'开始识别',104,174,180,'runAiRecognize',[],true);if(p.aiResult)button(s,'应用识别结果',304,174,200,'applyAiResult');}
}
function tools(s,p,id){const entries=id==='tools'?[['camera','拍照','camera'],['gallery','相册','image'],['files','文件管理','folder'],['calculator','计算器','calculator'],['notes','备忘录','note'],['timetable','课程表','calendar']]:[[id,id==='camera'?'拍摄照片':'选择照片',id==='camera'?'camera':'image']];
 entries.forEach(([key,title,icon],i)=>{const x=24+(i%3)*300,y=64+Math.floor(i/3)*100;panel(s,x,y,288,88);s.icon(icon,x+20,y+24,32,palette.accent);text(s,title,x+72,y+25,190,36,18);s.hit(x,y,288,88,['camera','gallery'].includes(key)?'portAction':'loliApp',['camera','gallery'].includes(key)?action('tool',key):{id:key,local:true});});
 if(p._labResult&&id!=='tools')picture(s,{canvasImage:x=>x},typeof p._labResult==='string'?p._labResult:p._labResult.path,348,64,564,196);
}
export function portScene(v,workspace=v._workspace){
 if(workspace==='keyboard'&&v._appPages.keyboard)return keyboardScene(v._appPages.keyboard);
 if(workspace==='player'&&v._appPages.biliFeed&&v._appPages.biliFeed.active)return biliFeedScene(v,v._appPages.biliFeed);
 if(workspace==='player'&&v._appPages.nativePlayer&&v._appPages.nativePlayer.active)return nativePlayerScene(v._appPages.nativePlayer);
 const id=v._appPages.active,p=v._appPages.get(),portrait=v._loli?.orientation==='portrait';
 if(!p||p._labBootError)return appFailure(portrait,p?._labBootError);
 if(p._plugin)return pluginScene(p,portrait,v._toast,workspace==='port'?v._appPages.keyboard:null);
 if(p._labPanel==='options')return optionsScene(v,p,id);
 const rendered=legacyApps[id]?.render(v,id,p);if(rendered)return rendered;
 const s=new Scene(936,280);wallpaper(s,true);header(s);s.iconButton('chevron',24,8,'loliPage','desktop');const icon=appIcon(id);if(icon)s.image(icon,72,12,26,26,7);text(s,titles[id],icon?110:72,9,350,30,20);s.iconButton('search',792,8,'portAction',action('search'));s.iconButton('refresh',836,8,'portAction',action('refresh'));s.iconButton('more',880,8,'portAction',action('original'));
 s.group('loli-page',id+':'+(p._labTab||'')+':'+(p.tab||p.view||'')+':'+(p._labPanel||''),()=>{if(!v._appPages.allowed(id)){empty(s,{_labError:'会员权益尚未确认，请刷新账户后重试'});return;}if(id==='shop')shop(s,v,p);else if(id==='timetable')timetable(s,p);else tools(s,p,id);});
 toast(s,v._toast);
 return s;
}

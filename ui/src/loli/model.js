import {AppUpdater} from './updater';
import {APP_VERSION} from '../framework/app-version';
import {DeviceStatus} from '../framework/device-status';
import {StorageBrowser} from './storage';
import CalculatorCore from './calculator/core';
import {defaultKeyMap,invKeyMap} from './calculator/key-map';
import {createMemberAccess,memberAllows} from './membership';
import {setAccent,setFont,ACCENTS} from '../framework/theme';
const HOST='8001687764241341';
const REGISTRY=['/userdata/miniapp/data/mini_app/pkg/packages.json','/userdisk/secondary/miniapp/data/mini_app/pkg/packages.json','/userdisk/miniapp/data/mini_app/pkg/packages.json'];
export function parsePackages(raw){try{const p=typeof raw==='string'?JSON.parse(raw):raw;return (Array.isArray(p)?p:p&&p.packages||p&&p.apps||[]).filter(a=>a&&/^\d{6,20}$/.test(String(a.appid||a.appId||a.id||'')));}catch(e){return [];}}
export const appId=a=>String(a.appid||a.appId||a.id||'');
export const APPS=[
 {id:'qq',name:'笔上 QQ',icon:'chat',local:true,desc:'框架内运行'},
 {id:'files',name:'文件管理',icon:'folder',local:true,desc:'浏览本机文件'},
 {id:'calculator',name:'计算器',icon:'calculator',local:true,desc:'科学计算'},
 {id:'settings',name:'设置',icon:'settings',local:true},
 {id:'notes',name:'备忘录',icon:'note',local:true,desc:'独立保存'},
 {id:'chaty',name:'Chaty',icon:'chat',route:'apps_chaty'},
 {id:'shop',name:'应用商店',icon:'shop',route:'apps_shop'},
 {id:'camera',name:'拍照',icon:'camera',route:'tools_camera'},
 {id:'gallery',name:'相册',icon:'image',local:true},
 {id:'timetable',name:'课程表',icon:'calendar',route:'apps_timetable'},
 {id:'tools',name:'工具箱',icon:'grid',route:'apps_tools'},
 {id:'rccws',name:'CC 远程',icon:'monitor',local:true},
 {id:'assis',name:'笔上 Ai',icon:'spark',local:true},
 {id:'bilibili',name:'哔哩',icon:'video',route:'apps_bilis',tier:'lite'},
 {id:'music',name:'音乐',icon:'music',route:'apps_music',tier:'plus'},
 {id:'novel',name:'小说',icon:'book',route:'apps_novel',tier:'pro'}
];
function instance(value,method){return typeof value==='function'&&!value[method]?new value():value;}
export class LoliModel {
 constructor(bridge,host,changed){
  this.bridge=bridge;this.host=host;this.changed=changed;this.page='calculator';this.unlocked=false;this.entrySecret='1999';this.brightness=1;this.orientation='landscape';this.homePage=0;this.homeOffset=0;this.settingsTab='general';this.accent='sage';this.font='modern';this.offset=0;this.query='';this.apps=[];this.registryReady=false;this.hostReady=false;this.refreshing=false;this.session=null;this.files=[];this.path='/userdisk';this.fileError='';this.fileOffset=0;this.fileQuery='';this.selection=null;this.dialog='';this.preview='';this.previewTitle='';this.motion=true;this.clock='';this.date='';this.core=new CalculatorCore();this.calculateError=false;this.note='';this.system=null;this.member=null;this.destroyed=false;
  try{this.nativeFiles=instance(bridge&&bridge.Files,'listFiles');}catch(e){}
  try{const s=bridge.Dbase.read('lab_loli_preferences');this.brightness=s&&Number.isFinite(s.brightness)?Math.max(.25,Math.min(1,s.brightness)):1;this.orientation=s&&s.orientation==='portrait'?'portrait':'landscape';this.note=s&&s.note||'';this.motion=!(s&&s.motion===false);this.accent=s&&ACCENTS[s.accent]?s.accent:'sage';this.font=s&&s.font==='classic'?'classic':'modern';
   let config=null;try{config=bridge.Dbase.read('sys_adaptation_configs');}catch(e){}
   const secret=s&&s.entrySecret||config&&config.desktopEntrySecret;
   if(/^\d{1,12}$/.test(String(secret||'')))this.entrySecret=String(Number(secret));}catch(e){}
  if(bridge&&bridge.Fetch)this.member=createMemberAccess({Fetch:bridge.Fetch,statusUrl:'https://auth.loliyc.com/api/member_status',getCookie:()=>this.session&&this.session.cookie||'',onChange:()=>{if(!this.destroyed)changed();}});
  this.deviceStatus={battery:null,charging:false,wifi:null,bluetooth:null};this.statusReader=new DeviceStatus(bridge&&bridge.Shell,value=>{if(!this.destroyed){this.deviceStatus=value;this.changed();}});
  this.storage=new StorageBrowser(this);this.updater=new AppUpdater(bridge,APP_VERSION,changed);
  setAccent(this.accent);setFont(this.font);this.tick();
 }
 tick(){const d=new Date(),time=String(d.getHours()).padStart(2,'0')+':'+String(d.getMinutes()).padStart(2,'0');if(time===this.clock)return false;this.clock=time;this.date=(d.getMonth()+1)+'月'+d.getDate()+'日 星期'+'日一二三四五六'[d.getDay()];return true;}
 async refresh(){
  if(!this.unlocked||this.refreshing||this.destroyed)return;this.refreshing=true;this.changed();
  try{
   this.apps=[];this.registryReady=false;
   for(const path of REGISTRY){try{const r=this.bridge.Shell.exec('cat '+path+' 2>/dev/null');const raw=String(r&&typeof r==='object'?r.output||'':r||'').trim();if(raw){const list=parsePackages(raw);if(list.length){this.apps=list;this.registryReady=true;break;}}}catch(e){}}
   try{this.system=this.nativeFiles&&this.nativeFiles.getSystemInfo();}catch(e){}
   try{const r=await this.host('/app/session');this.hostReady=!!(r.data&&r.data.ok);this.session=this.hostReady?r.data.session||null:null;}catch(e){this.hostReady=false;this.session=null;}
   if(this.member)await this.member.refresh(true);
  }finally{this.refreshing=false;if(!this.destroyed)this.changed();}
 }
 installed(id){return this.apps.some(a=>appId(a)===String(id));}
 available(query=this.query){const known=new Set(['8001687764241359','8001687764241361',...APPS.filter(a=>a.appid).map(a=>a.appid)]);const seen=new Set();const extra=this.apps.filter(a=>{const id=appId(a),userApp=!!(a.props&&a.props.supportUnInstall===true||a.supportUnInstall===true);if(id==='8001687764241362'||known.has(id)||seen.has(id)||(id!==HOST&&!userApp))return false;seen.add(id);return true;}).map(a=>({id:appId(a)===HOST?'loliapp':'installed:'+appId(a),appid:appId(a),name:String(a.appName||a.name||a.title||(appId(a)===HOST?'LoliAPP':appId(a))),icon:'grid'}));return APPS.concat(extra).filter(a=>!a.appid||this.installed(a.appid)).filter(a=>!a.route||this.installed(HOST)).filter(a=>!a.tier||(this.member&&memberAllows(this.member.snapshot(),a.tier))).filter(a=>!query||a.name.toLowerCase().includes(query.toLowerCase()));}
 keyRows(){const map=this.core.isInv?invKeyMap:defaultKeyMap;return [map.line1,map.line2.map((k,i)=>i===0?{...k,text:this.core.unit==='rad'?'deg':'rad'}:k),map.line3];}
 key(key){
  this.calculateError=false;
  if(key==='equals'){
   this.calculateError=this.core.evaluate()===false;
   if(!this.calculateError&&String(this.core.getDisplay()).trim()===this.entrySecret){this.unlocked=true;this.openPage('desktop');this.core.clearExprs();this.core.result=null;return 'unlocked';}
  }else this.core.input(key.expr);
 }
 lock(){if(this.statusReader)this.statusReader.pause();if(this.storage){this.storage.stopScan();this.storage.stopThumbs();}this.unlocked=false;this.page='calculator';this.dialog='';this.selection=null;this.query='';this.core.clearExprs();this.core.result=null;this.calculateError=false;this.changed();}
 setSecret(secret){if(!/^\d{1,12}$/.test(String(secret)))return false;this.entrySecret=String(Number(secret));this.save();return true;}
 setTypeface(name){this.font=name==='classic'?'classic':'modern';setFont(this.font);this.save();this.changed();}
 setTheme(name){if(!ACCENTS[name])return;this.accent=name;setAccent(name);this.save();this.changed();}

 openPage(page){if(page==='apps')page='desktop';if(!this.unlocked&&page!=='calculator')return false;if(this.storage&&page!=='gallery'){this.storage.stopScan();this.storage.stopThumbs();}if(this.storage&&this.page!==page){this.storage.photo=null;this.storage.error='';this.storage.panel='';if(page==='gallery')this.fileQuery='';}this.page=page;this.offset=0;this.query='';this.selection=null;this.dialog='';if(page==='files')this.loadFiles();if(page==='gallery'&&!this.storage.photos.length)this.storage.scan();this.changed();}
 visibleFiles(){const query=String(this.fileQuery||'').trim().toLowerCase();return this.files.filter(f=>!query||String(f.name||'').toLowerCase().includes(query));}
 loadFiles(path){if(path&&path!==this.path){this.path=path;this.fileQuery='';}this.fileOffset=0;this.selection=null;this.fileError='';try{if(!this.nativeFiles)throw Error('文件模块尚未就绪');const data=this.nativeFiles.listFiles(this.path);this.files=(Array.isArray(data)?data:[]).filter(f=>f&&f.name&&f.name!=='.'&&f.name!=='..');}catch(e){this.files=[];this.fileError='目录读取失败';}this.changed();}
 filePath(f){return this.path.replace(/\/$/,'')+'/'+f.name;}
 selectFile(f){if(f.isDir||f.is_dir||f.type==='folder')this.loadFiles(this.filePath(f));else{this.selection=f;this.dialog='file';this.changed();}}
 previewFile(){const f=this.selection;if(!f)return;const path=this.filePath(f);this.previewTitle=f.name;
  if(/\.(png|jpe?g|bmp)$/i.test(f.name)){this.preview=path;this.dialog='image';}
  else if(/\.(txt|json|md|log|ini|csv)$/i.test(f.name)&&Number.isFinite(Number(f.sizeBytes))&&Number(f.sizeBytes)<=65536){try{const r=this.nativeFiles.readFile(path);if(!r||Number(r.code)!==0)throw Error();this.preview=String(r.content||'').slice(0,6000);this.dialog='text';}catch(e){this.fileError='文件读取失败';this.dialog='';this.changed();return false;}}
  else return false;this.changed();return true;
 }
 save(){this.bridge.Dbase.write('lab_loli_preferences',{brightness:this.brightness,orientation:this.orientation,note:this.note,motion:this.motion,entrySecret:this.entrySecret,accent:this.accent,font:this.font});}
 destroy(){this.destroyed=true;if(this.updater)this.updater.destroy();if(this.statusReader)this.statusReader.pause();if(this.storage)this.storage.destroy();if(this.member)this.member.dispose();this.session=null;}
}
export function routeFor(model,app){if(app.tier&&(!model.member||!memberAllows(model.member.snapshot(),app.tier)))return null;if(app.appid)return model.installed(app.appid)?'falcon://'+app.appid+'/index':null;if(app.route)return model.installed(HOST)?'falcon://'+HOST+'/'+app.route:null;return null;}

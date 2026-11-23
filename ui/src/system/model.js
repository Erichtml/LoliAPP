import {pluginStorageKey} from './plugin-context';
import {readInstalledPackages} from '../compat/device';
import {builtinApps,appAliases} from '../applications/catalog';
import {AppRegistry} from './app-registry';
import {Account} from './account';
import {LocalInstaller} from './services/installer';
import {MembershipPurchase} from './services/membership-purchase';
import {APP_ID,AppUpdater} from './updater';
import {APP_VERSION} from './app-version';
import {DeviceStatus} from './device-status';
import {StorageBrowser} from './storage';
import {MediaSession} from './media-session';
import CalculatorCore from '../applications/calculator/core';
import {defaultKeyMap,invKeyMap} from '../applications/calculator/key-map';
import {createMemberAccess,memberAllows} from './membership';
import {setAccent,setFont,setAppearance,ACCENTS} from '../components/theme';
const SHOP_INSTALLS='apps_shop_installed';
const searchKey=s=>String(s||'').normalize('NFKC').toLowerCase().replace(/\s+/g,'');
export const APPS=builtinApps;
export function matchesApp(app,query){const key=searchKey(query);return !key||[app.name,app.id,...(app.aliases||appAliases[app.id]||'').split(' ')].some(v=>searchKey(v).includes(key));}
function readPackages(raw){const p=typeof raw==='string'?JSON.parse(raw):raw;const rows=Array.isArray(p)?p:p&&(p.packages||p.apps);if(!Array.isArray(rows))throw Error('无效的应用注册表');const valid=rows.filter(a=>a&&/^\d{6,20}$/.test(String(a.appid||a.appId||a.id||'')));if(rows.length&&!valid.length)throw Error('应用注册表缺少有效条目');return valid;}
export function parsePackages(raw){try{return readPackages(raw);}catch(e){return [];}}
export const appId=a=>String(a.appid||a.appId||a.id||'');
function instance(value,method){return typeof value==='function'&&!value[method]?new value():value;}
export class LoliModel {
 constructor(bridge,host,changed,registry=new AppRegistry(builtinApps)){
  this.registry=registry;
  this.bridge=bridge;this.host=host;this.changed=changed;this.page='calculator';this.unlocked=false;this.entrySecret='1999';this.brightness=1;this.orientation='landscape';this.homePage=0;this.homeOffset=0;this.settingsTab='general';this.appearance='dark';this.accent='sage';this.font='modern';this.offset=0;this.query='';this.apps=[];this.registryReady=false;this.hostReady=false;this.refreshing=false;this.session=null;this.files=[];this.path='/userdisk';this.fileError='';this.fileOffset=0;this.fileQuery='';this.selection=null;this.dialog='';this.preview='';this.previewTitle='';this.motion=true;this.clock='';this.date='';this.core=new CalculatorCore();this.calculateError=false;this.note='';this.system=null;this.member=null;this.destroyed=false;
  this.account=new Account(bridge,()=>{const previous=this.session&&this.session.cookie;this.session=this.account.session;if(this.purchase)this.purchase.sync();if(this.member)this.member.snapshot();if(previous!==(this.session&&this.session.cookie)&&this.onAccountChange)this.onAccountChange();if(!this.destroyed)this.changed();});this.session=this.account.session;
  this.storeInstallIds=new Set();
  try{
   const ids=bridge.Dbase.read(SHOP_INSTALLS);
   if(Array.isArray(ids))this.storeInstallIds=new Set(ids.map(String).filter(id=>/^\d{6,20}$/.test(id)));
  }catch(e){}
  this.pinnedApps=[];try{const saved=bridge.Dbase.read('lab_desktop_pins');if(Array.isArray(saved))this.pinnedApps=[...new Set(saved.filter(id=>typeof id==='string'&&/^[a-z0-9:-]+$/.test(id)))].slice(0,128);}catch(e){}
  try{this.nativeFiles=instance(bridge&&bridge.Files,'listFiles');}catch(e){}
  try{const s=bridge.Dbase.read('lab_loli_preferences');this.brightness=s&&Number.isFinite(s.brightness)?Math.max(.25,Math.min(1,s.brightness)):1;this.orientation=s&&s.orientation==='portrait'?'portrait':'landscape';this.note=s&&s.note||'';this.appearance=s?.appearance==='light'?'light':'dark';
   try{
    const pluginStorage=bridge.Datas||bridge.Dbase;
    const noteKey=pluginStorageKey('notes','text');
    if(this.note&&pluginStorage.read(noteKey)==null)pluginStorage.write(noteKey,this.note);
   }catch(e){}this.motion=!(s&&s.motion===false);this.accent=s&&ACCENTS[s.accent]?s.accent:'sage';this.font=s&&s.font==='classic'?'classic':'modern';
   let config=null;try{config=bridge.Dbase.read('sys_adaptation_configs');}catch(e){}
   const secret=s&&s.entrySecret||config&&config.desktopEntrySecret;
   if(/^\d{1,12}$/.test(String(secret||'')))this.entrySecret=String(Number(secret));}catch(e){}
  if(bridge&&bridge.Fetch)this.member=createMemberAccess({Fetch:bridge.Fetch,statusUrl:'https://auth.loliyc.com/api/member_status',getCookie:()=>this.session&&this.session.cookie||'',onChange:()=>{if(!this.destroyed)changed();}});
  this.purchase=new MembershipPurchase(this.account,this.member,changed);
  this.deviceStatus={battery:null,charging:false,wifi:null,bluetooth:null};this.statusReader=new DeviceStatus(bridge&&bridge.Shell,value=>{if(!this.destroyed){this.deviceStatus=value;this.changed();}});
  this.installer=new LocalInstaller(this,bridge&&bridge.Shell);this.storage=new StorageBrowser(this);this.updater=new AppUpdater(bridge,APP_VERSION,changed);this.media=new MediaSession(bridge&&bridge.Fetch,()=>!this.destroyed&&this.unlocked&&this.page==='media'&&this.available().some(a=>a.id==='music'),changed);
  setAppearance(this.appearance);setAccent(this.accent);setFont(this.font);this.tick();
 }
 tick(){const d=new Date(),time=String(d.getHours()).padStart(2,'0')+':'+String(d.getMinutes()).padStart(2,'0');if(time===this.clock)return false;this.clock=time;this.date=(d.getMonth()+1)+'月'+d.getDate()+'日 星期'+'日一二三四五六'[d.getDay()];return true;}
 refreshRegistry(){
  if(!this.unlocked||this.destroyed)return false;
  try {
   this.apps=readInstalledPackages(this.bridge?.Shell,readPackages);
   this.registryReady=true;
   this.registryError='';
   this.changed();
   return true;
  } catch(error) {
   this.registryError=error.message;
   this.changed();
   return false;
  }
 }
 async refresh(){
  if(!this.unlocked||this.refreshing||this.destroyed)return;this.refreshing=true;this.changed();
  try{
   this.refreshRegistry();
   try{this.system=this.nativeFiles&&this.nativeFiles.getSystemInfo();}catch(e){}
   await this.account.refresh();this.session=this.account.session;
   if(this.member)await this.member.refresh(true);
  }finally{this.refreshing=false;if(!this.destroyed)this.changed();}
 }
 installed(id){return this.apps.some(a=>appId(a)===String(id));}
 setStoreInstalled(id,installed){
  if(this.storeInstallIds.has(id)===installed)return;
  if(installed)this.storeInstallIds.add(id);
  else this.storeInstallIds.delete(id);
  try{this.bridge.Dbase.write(SHOP_INSTALLS,[...this.storeInstallIds]);}catch(e){}
  this.changed();
 }
 available(query=this.query){
  const builtins=this.registry.list();
  const seen=new Set([APP_ID,...builtins.filter(app=>app.appid).map(app=>String(app.appid))]);
  const apps=builtins.filter(app=>!app.appid||this.installed(app.appid));
  for(const entry of this.apps){
   const id=appId(entry);
   if(seen.has(id)||!this.storeInstallIds.has(id))continue;
   seen.add(id);
   apps.push({id:id==='8001687764241341'?'loliapp':'installed:'+id,appid:id,name:String(entry.appName||entry.name||entry.title||id),icon:'grid'});
  }
  const visible=apps.filter(app=>(!app.tier||(this.member&&memberAllows(this.member.snapshot(),app.tier)))&&matchesApp(app,query));
  if(!this.pinnedApps.length)return visible;
  const ranks=new Map(this.pinnedApps.map((id,index)=>[id,index]));
  return visible.sort((a,b)=>(ranks.get(a.id)??Infinity)-(ranks.get(b.id)??Infinity));
 }
 togglePin(id){if(!this.available('').some(a=>a.id===id))return null;const pinned=!this.pinnedApps.includes(id),next=pinned?[id,...this.pinnedApps].slice(0,128):this.pinnedApps.filter(key=>key!==id);try{this.bridge.Dbase.write('lab_desktop_pins',next);}catch(e){return null;}this.pinnedApps=next;this.homeOffset=0;this.homePage=0;this.changed();return pinned;}
 keyRows(){const map=this.core.isInv?invKeyMap:defaultKeyMap;return [map.line1,map.line2.map((k,i)=>i===0?{...k,text:this.core.unit==='rad'?'deg':'rad'}:k),map.line3];}
 key(key){
  this.calculateError=false;
  if(key==='equals'){
   this.calculateError=this.core.evaluate()===false;
   if(!this.calculateError&&String(this.core.getDisplay()).trim()===this.entrySecret){this.unlocked=true;this.openPage('desktop');this.core.clearExprs();this.core.result=null;return 'unlocked';}
  }else this.core.input(key.expr);
 }
 lock(){if(this.statusReader)this.statusReader.pause();if(this.storage){this.storage.stopScan();this.storage.stopThumbs();}this.media.reset();this.unlocked=false;this.page='calculator';this.dialog='';this.selection=null;this.query='';this.core.clearExprs();this.core.result=null;this.calculateError=false;this.changed();}
 setSecret(secret){if(!/^\d{1,12}$/.test(String(secret)))return false;this.entrySecret=String(Number(secret));this.save();return true;}
 setTypeface(name){this.font=name==='classic'?'classic':'modern';setFont(this.font);this.save();this.changed();}
 setAppearance(mode){
  if((mode!=='dark'&&mode!=='light')||mode===this.appearance)return false;
  this.save(mode);
  this.appearance=mode;
  setAppearance(mode);
  this.changed();
  return true;
 }
 setTheme(name){if(!ACCENTS[name])return;this.accent=name;setAccent(name);this.save();this.changed();}

 openPage(page){if(page==='apps')page='desktop';if(!this.unlocked&&page!=='calculator')return false;if(this.storage&&page!=='gallery'){this.storage.stopScan();this.storage.stopThumbs();}if(this.storage&&this.page!==page){this.storage.photo=null;this.storage.error='';this.storage.panel='';if(page==='gallery')this.fileQuery='';}this.media.reset();this.page=page;this.offset=0;this.query='';this.selection=null;this.dialog='';if(page==='files')this.loadFiles();if(page==='gallery'&&!this.storage.photos.length)this.storage.scan();if(page==='media')this.media.refresh();this.changed();}
 visibleFiles(){const query=String(this.fileQuery||'').trim().toLowerCase();return this.files.filter(f=>!query||String(f.name||'').toLowerCase().includes(query));}
 loadFiles(path){if(path&&path!==this.path){this.path=path;this.fileQuery='';}this.fileOffset=0;this.selection=null;this.fileError='';try{if(!this.nativeFiles)throw Error('文件模块尚未就绪');const data=this.nativeFiles.listFiles(this.path);this.files=(Array.isArray(data)?data:[]).filter(f=>f&&f.name&&f.name!=='.'&&f.name!=='..');}catch(e){this.files=[];this.fileError='目录读取失败';}this.changed();}
 filePath(f){return this.path.replace(/\/$/,'')+'/'+f.name;}
 selectFile(f){if(f.isDir||f.is_dir||f.type==='folder')this.loadFiles(this.filePath(f));else{this.selection=f;this.dialog='file';this.changed();}}
 previewFile(){const f=this.selection;if(!f)return;const path=this.filePath(f);this.previewTitle=f.name;
  if(/\.(png|jpe?g|bmp)$/i.test(f.name)){this.preview=path;this.dialog='image';}
  else if(/\.(txt|json|md|log|ini|csv)$/i.test(f.name)&&Number.isFinite(Number(f.sizeBytes))&&Number(f.sizeBytes)<=65536){try{const r=this.nativeFiles.readFile(path);if(!r||Number(r.code)!==0)throw Error();this.preview=String(r.content||'').slice(0,6000);this.dialog='text';}catch(e){this.fileError='文件读取失败';this.dialog='';this.changed();return false;}}
  else return false;this.changed();return true;
 }
 save(appearance=this.appearance){this.bridge.Dbase.write('lab_loli_preferences',{brightness:this.brightness,orientation:this.orientation,note:this.note,motion:this.motion,entrySecret:this.entrySecret,accent:this.accent,font:this.font,appearance});}
 destroy(){this.destroyed=true;if(this.installer)this.installer.destroy();if(this.purchase)this.purchase.destroy();if(this.account)this.account.destroy();if(this.updater)this.updater.destroy();if(this.statusReader)this.statusReader.pause();if(this.storage)this.storage.destroy();if(this.member)this.member.dispose();this.session=null;}
}
export function routeFor(model,app){if(app.tier&&(!model.member||!memberAllows(model.member.snapshot(),app.tier)))return null;if(app.appid)return model.available('').some(item=>item.appid===app.appid)?'falcon://'+app.appid+'/index':null;if(app.route)return null;return null;}

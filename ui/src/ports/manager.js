import {toggleChatTheme} from '../framework/chat-theme';
import {BiliFeed} from './bili-feed';
import {readCwsProfiles} from './cws-profiles';
import {initCws,cwsAction} from './cws-actions';
import {NativePlayer} from './native-player';
import {CanvasKeyboard} from './keyboard';
import {addAIImage} from './feature-image';
import AI from './ai/pages/apps/assis';
import CC from './cc/pages/apps/rccws';
import {registerChunkBridge as registerAI} from './ai/res/base';
import {registerChunkBridge as registerCC} from './cc/res/base';
import {aiAssisGetRev,aiAssisStopAll} from './ai/res/other';
import {featureBridge} from './feature-bridge';
import Bili from './original/pages/apps/bilis';
import Chaty from './original/pages/apps/chaty';
import Music from './original/pages/apps/music';
import Novel from './original/pages/apps/novel';
import Shop from './original/pages/apps/shop';
import Timetable from './original/pages/apps/timetable';
import {createController} from './controller';
import {clearInterval,clearTimeout,setTimeout} from '../qq/res/runtime-timers';
import {registerLocalKeyboard,openHostKeyboard,openHostGallery,openHostTool,copyHostText} from '../qq/res/loli-host';
import {memberAllows} from '../loli/membership';
import {registerChunkBridge,setSugarCookieProvider} from './original/res/base';
export const PORTS=['assis','rccws','bilibili','chaty','music','novel','shop','timetable','tools','camera','gallery'];
const OPTIONS={assis:AI,rccws:CC,bilibili:Bili,chaty:Chaty,music:Music,novel:Novel,shop:Shop,timetable:Timetable};
const TIERS={bilibili:'lite',music:'plus',novel:'pro'};
export class AppPages {
 constructor(host,bridge){this.host=host;this.bridge=bridge;this.cwsProfiles=readCwsProfiles(bridge);registerLocalKeyboard((text,options)=>this.openKeyboard(text,options));this.nativePlayer=new NativePlayer(host._portraitVideo?(typeof host._portraitVideo==='function'?new host._portraitVideo():host._portraitVideo):bridge&&bridge.Video,()=>host.invalidateCanvas());this.pages={};this.active='';this.dead=false;this.pollAt=0;globalThis.__frameLabAppsBridge=bridge;registerChunkBridge(bridge);setSugarCookieProvider(()=>host._loli.session&&host._loli.session.cookie||'');}
 openKeyboard(text,options={}){if(this.keyboard)this.keyboard.finish(null);return new Promise(resolve=>{const previous=this.host._workspace==='player'?(this.nativePlayer.returnWorkspace||'port'):this.host._workspace;this.nativePlayer.close();this.keyboard=new CanvasKeyboard(this.bridge,text,value=>{this.keyboard=null;this.host._workspace=previous;this.host.invalidateCanvas();resolve(value);},()=>this.host.invalidateCanvas(),options);this.keyboard.portrait=!!(this.host._loli&&this.host._loli.orientation==='portrait');if(options&&['number','numeric','tel'].includes(options.inputMode))this.keyboard.layout='num';this.host._workspace='keyboard';this.host.invalidateCanvas();});}
 openVideo(url,title){if(this.dead||this.host._hidden)return;if(this.keyboard)this.keyboard.finish(null);if(this.host._workspace!=='player')this.nativePlayer.returnWorkspace=this.host._workspace;this.host._workspace='player';this.nativePlayer.open(url,title,this.host.canvasWidth,this.host.canvasHeight);this.host.invalidateCanvas();}
 closeVideo(){if(this.biliFeed){this.biliFeed.close();this.biliFeed=null;}this.nativePlayer.close();if(this.host._workspace==='player')this.host._workspace=this.nativePlayer.returnWorkspace||'port';this.host.invalidateCanvas();}
 allowed(id){return !TIERS[id]||!!(this.host._loli.member&&memberAllows(this.host._loli.member.snapshot(),TIERS[id]));}
 get(id=this.active){return this.pages[id];}
 async open(id){
  if(!PORTS.includes(id))return false;
  if(!this.allowed(id)){this.host.toast('请先确认对应会员权益');return false;}
  this.pause();this.active=id;
  if(!this.pages[id]){
   const manager=this,options=OPTIONS[id];
   const base={_pageAlive:true,_labOffset:0,_labTab:'',_labPanel:'',_labError:'',_labDraft:'',_labBusy:false,screenWidth:this.host.canvasWidth,screenHeight:this.host.canvasHeight,
    toast(t){manager.host.toast(t);},showToast(t){manager.host.toast(t);},queueCoverReveal(){this.showCover=false;},
    updateCardLayout(){},scrollBottom(){if((this._labOffset||0)<8)this._labOffset=0;this._featureRevision=(this._featureRevision||0)+1;if(this._pageAlive)manager.host.invalidateCanvas();},loadBackgroundMode(){this.backgroundMode=false;},measureViewportWidth(){},initScreenSize(){},updateScreenSize(){},startSyncDesktopState(){},startBiliCtrlHide(){},
    callKeyboard(text,done){return manager.openKeyboard(text||'').then(v=>{if(v!==null)done(v);});},scrollToBottom(){this._labOffset=0;if(this._pageAlive)manager.host.invalidateCanvas();},
    pushDesktopNotification(){},saveScreenSize(){},startEmbeddedPlayback(v,url){this.openPlayerWithCallback(v,url);},
    openPlayerWithCallback(v,url,opts){manager.host.rememberCurrentTask();if(manager.active!=='bilibili'||!this._pageAlive)return;this.stopBiliBackgroundAudio();manager.openVideo(url,v&&v.title||'哔哩视频');},
    $navigate(){},$emit(){},$on(){},$off(){}
   };
   base.canvasImage=this.host.canvasImage.bind(this.host);base.avatarUrl=(user,type)=>{const page=this.pages[id];return page&&page.getChatyAvatarUrl?page.getChatyAvatarUrl(type,user):'';};
   const p=options?createController(options,base,()=>{if(!manager.dead&&manager.active===id&&manager.pages[id]&&manager.pages[id]._pageAlive){manager.host.invalidateCanvas();if(id==='assis'){manager.pages[id]._featureRevision=(manager.pages[id]._featureRevision||0)+1;}}}):base;
   this.pages[id]=p;
   try{this.boot(id,p);p._labBootError='';}catch(e){p._labBootError=p._labError=String(e.message||e);p._pageAlive=false;}
  }
  this.resume();return true;
 }
 boot(id,p){
  if(id==='assis'||id==='rccws'){
   const cores=this.host._featureCores;
   if(!cores)throw new Error('原生功能模块未加载，请重新安装完整应用');
   const profile=id==='rccws'?this.cwsProfiles.current:'default',kind=id==='rccws'&&profile!=='default'?id+'_'+profile:id;
   const bridge=featureBridge(this.bridge,kind,cores,()=>this.host._loli.session||null,{importLegacy:profile==='default'});
   p._featureBridge=bridge;p.splashShow=false;
   if(id==='assis'){globalThis.__frameLabAI=bridge;registerAI(bridge);p.initBridge();p.scheduleAiAssisPull=()=>{if(p._pageAlive)p.pullAiAssisState();};}
   else{globalThis.__frameLabCC=bridge;registerCC(bridge);if(!p._featureWrapped){for(const name of ['pushMsg','_flushDelta','handleRccwsFrame']){const fn=p[name];p[name]=function(...args){const result=fn(...args);p._featureRevision=(p._featureRevision||0)+1;if(p._pageAlive)this.host.invalidateCanvas();return result;}.bind(this);}p._featureWrapped=true;}p.loadBackgroundMode=()=>{p.backgroundMode=false;};p.initRccwsBridge(bridge);p.loadRccwsSettings();p._rcLiveInit();p.initKaxi();initCws(p,this);p._rcAppHidden=false;p._rcHiddenTail='';p._rcHiddenDirty=false;if(p.rcSessionId)p.loadLocalMessages(p.rcSessionId);p.showSettings=false;if(p.rcToken&&p.rcWsUrl)p.rcConnect();}
  }else if(id==='chaty'){
   p._chatyPageDestroyed=false;p._chatyBridgeReady=true;p.shell=this.bridge.Shell;p.Fetch=this.bridge.Fetch;p.showCover=false;p.sideCollapsed=false;
   if(typeof this.bridge.Chaty==='function'&&!this.bridge.Chaty.start)this.bridge.Chaty=new this.bridge.Chaty();
   p.initChatyBridge(this.bridge);p.resetForegroundSessionState();
   // One native Chaty engine and one foreground sync loop, only while visible.
  }else if(OPTIONS[id]){
   p.initBridge();
   if(id==='assis'){try{const ui=p.Dbase.read('ai_assis_ui')||{};p.webSearchEnabled=!!ui.webSearchEnabled;}catch(e){}}
   if(id==='bilibili'){p._labOpening=true;p._biliMemberClosed=false;p.loadCredentials();p.loadSearchHistory();p.fetchMemberTier(true).then(()=>{if(p._pageAlive&&this.allowed(id))return p.memberFull?p.goRcmd():p.goHot();}).catch(e=>{p._labError=e.message;}).finally(()=>{p._labOpening=false;});}
   if(id==='music'){p.loadCredentials();p.goHot();}
   if(id==='novel'){p.loadShelf();p.loadRecommend();}
   if(id==='shop'){p.autoUpdate=false;p.loadInstalledIds();p.loadDeviceApps(true);p.fetchShopList();}
   if(id==='timetable'){p.load();p.refreshClock();}
  }
 }
 pause(){this.closeVideo();if(this.keyboard)this.keyboard.finish(null);const p=this.get();if(!p||!p._labRunning)return;p._labRunning=false;p._pageAlive=false;
  for(const k of ['syncTimer','pollTimer','bCtrlHideTimer','_tick']){if(p[k]){clearInterval(p[k]);p[k]=null;}}
  if(this.active==='chaty'){p._chatyPageDestroyed=true;p._stopBgSync();p.stopChatyBackground();}
  if(this.active==='bilibili')p.stopPolling();
  if(this.active==='rccws'){p.stopSessPoll();p.kxStopTicker();if(p._rcBgSyncActive)p._onAppVisibility(false);}
  if(this.active==='assis'&&p.aiAssisPullTimer){clearTimeout(p.aiAssisPullTimer);p.aiAssisPullTimer=null;}
 }
 resume(){const p=this.get();if(!p||p._labBootError||this.dead||p._labRunning)return;p._labRunning=true;p._pageAlive=true;this.pollAt=0;
  if(this.active==='assis'&&p.bridge){p._labPoll=true;p.pullAiAssisState();}
  if(this.active==='rccws'&&p.$rccwsBridge&&p._rcBgSyncActive)p._onAppVisibility(true);
  if(this.active==='chaty'){p._chatyPageDestroyed=false;p.initChatyBackground(this.bridge);p.setupFixedConnection();}
  if(this.active==='bilibili'&&p.qrKey&&p.tab==='mine')p.startPolling();
 }
 tick(now){if(this.biliFeed)this.biliFeed.tick(now);this.nativePlayer.tick(now);if(this.keyboard)this.keyboard.tick();const p=this.get();if(!p||!p._pageAlive||now<this.pollAt)return;this.pollAt=now+1500;
  if(this.active==='assis'&&p._labPoll&&p.bridge&&p.aiAssisRev!==aiAssisGetRev())p.pullAiAssisState();
  if(this.active==='music')p.syncDesktopState();if(this.active==='novel'&&p._mediaControl)p.syncAudioStateFromDesktop();if(this.active==='timetable')p.refreshClock();
 }
 close(id){const p=this.pages[id];if(!p)return;if(this.active===id){this.pause();this.active='';}if(p._imageReader)p._imageReader.pause();if(id==='assis')p.stopStream();if(id==='assis')aiAssisStopAll();if(p.$destroy)p.$destroy();delete this.pages[id];}
 destroy(){this.dead=true;for(const id of Object.keys(this.pages))this.close(id);}
 async action(payload,long=false){if(payload&&payload.method&&payload.method.startsWith('biliFeed')){const f=this.biliFeed;if(payload.method==='biliFeedOpen'){const p=this.get();if(this.active!=='bilibili'||!this.allowed('bilibili')){this.host.toast('会员状态待确认');return;}if(f)f.close();if(p.stopBiliBackgroundAudio)p.stopBiliBackgroundAudio();this.nativePlayer.returnWorkspace='port';this.host._workspace='player';this.biliFeed=new BiliFeed(this,p);this.biliFeed.start(payload.args?.[0]||p.currentVideo||p.videos?.[0]);}else if(f){if(payload.method==='biliFeedClose')this.closeVideo();else if(payload.method==='biliFeedRetry')f.load();else if(payload.method==='biliFeedNext')f.move(payload.args?.[0]||1);else if(payload.method==='biliFeedToggle')this.nativePlayer.action('toggle');else if(payload.method==='biliFeedSeek')this.nativePlayer.action('seek',payload.args?.[0]);}this.host.invalidateCanvas();return;}if(!payload||!payload.method)return;if(payload.method==='mobileHome'){await this.host.dispatchLoli('loliPage','desktop');return;}if(payload.method==='retryBoot'){const id=this.active;this.close(id);await this.open(id);this.host.invalidateCanvas();return;}if(payload.method==='nativeVideo'){if(payload.args[0]==='close')this.closeVideo();else this.nativePlayer.action(...payload.args);return;}if(payload.method==='canvasKeyboard'){const [key,value]=payload.args||[];if(this.keyboard){if(key==='candidate')this.keyboard.select(value);else this.keyboard.key(key==='insert'?value:key);}this.host.invalidateCanvas();return;}const p=this.get();if(!p||!this.allowed(this.active)){this.host.toast('会员权益尚未确认');return;}const {method,args=[]}=payload;
  p._labError='';
  try{
   if(this.active==='rccws'&&await cwsAction(this,p,method,args,long)){}
   else if(method==='utilityDay'){p._utilityDay=args[0];p._labOffset=0;}
   else if(method==='featureMessage'){if(!long)return;p._featureMessage=args[0];p._labPanel='message';}
   else if(method==='featureCopy'){const m=p._featureMessage||{},body=m.content;await copyHostText(typeof body==='string'?body:Array.isArray(body)?body.map(b=>b.text||'').join('\n'):m.text||'');p._labPanel='';}
   else if(method==='featureRetry'){if(this.active==='assis'){p.initBridge();p._labPoll=true;p.pullAiAssisState();}else{p.initRccwsBridge(p._featureBridge);p.loadRccwsSettings();if(p.rcToken&&p.rcWsUrl)p.rcConnect();}}
   else if(method==='featureStop'){if(this.active==='assis')p.stopStream();else p.onStopClick();}
   else if(method==='featureAccount'){await this.host.dispatchLoli('loliAccount');}
   else if(method==='featureCompose'){const q=await this.openKeyboard(this.active==='assis'?p.inputText:p._labDraft);if(q!==null){if(this.active==='assis')p.inputText=q;else p._labDraft=q;}}
   else if(method==='toggleWebSearch'){p.webSearchEnabled=!p.webSearchEnabled;try{const ui=p.Dbase.read('ai_assis_ui')||{};ui.webSearchEnabled=p.webSearchEnabled;p.Dbase.write('ai_assis_ui',ui);}catch(e){}}
   else if(method==='toggleMute'){}
   else if(method==='featureVoice'){this.host.toast('按住说话暂不可用');}
   else if(method==='featureSend'){if(this.active==='assis'){if(p.webSearchEnabled&&String(p.inputText||'').trim()){p.searchQuery=p.inputText;p.doSearch();for(let i=0;i<60&&p.searchLoading;i++)await new Promise(resolve=>setTimeout(resolve,250));if(p.searchResults&&p.searchResults.length){p.injectAllResults();p.sendMessage();}else this.host.toast(p.searchError||'没有找到搜索结果');}else p.sendMessage();}else{const text=p._labDraft;if(text.trim()||(p.pendingRcImgs||[]).length||(p.pendingRcFiles||[]).length){if(!p.rcWsConnected||!p.rcSessionId){this.host.toast('先连接并新建会话');return;}p.onSendText(text);p._labDraft='';}}p._labOffset=0;}
   else if(method==='featureCamera'){const path=await openHostTool('camera');if(path)await addAIImage(p,path,()=>this.host.invalidateCanvas());}
   else if(method==='featureFile'){const path=await openHostTool('files');if(path)p.rcAddPickedFile(path);}
   else if(method==='featureImage'){const path=await openHostGallery();if(path){if(this.active==='assis')await addAIImage(p,path,()=>this.host.invalidateCanvas());else await p.rcAddPickedImage(path);}}
   else if(method==='featureRemoveImage'){if(this.active==='assis')p.pendingImages=p.pendingImages.filter((_,i)=>i!==args[0]);else p.rcRemovePendingImg(args[0]);}
   else if(method==='featureRemoveFile'){p.rcRemovePendingFile(args[0]);}
   else if(method==='featureField'){const key=args[0];if(!['rcWsUrl','rcToken'].includes(key))return;const q=await this.openKeyboard(p[key]||'');if(q!=null){p[key]=q;p.saveRccwsSettings();}}
   else if(method==='featureHistory'){p._labPanel='history';p._labOffset=0;}
   else if(method==='featureSession'){if(this.active==='assis')p.switchChat(args[0]);else p.onPickSession(args[0]);p._featureRevision=(p._featureRevision||0)+1;p._labPanel='';p._labOffset=0;}
   else if(method==='featureNew'){if(this.active==='assis')p.createNewChat();else p.onNewSessionClick();p._featureRevision=(p._featureRevision||0)+1;p._labPanel='';p._labOffset=0;}
   else if(method==='chatSelect'){p.selectChat(args[0]);p._mobileChatOpen=true;p._labOffset=0;p._labPanel='';}
   else if(method==='chatBack'){if(p._labPanel)p._labPanel='';else p._mobileChatOpen=false;p._labOffset=0;}
   else if(method==='mobileHome'){await this.host.dispatchLoli('loliPage','desktop');}
   else if(method==='search'){const q=await this.openKeyboard(p.keyword||p.searchText||'');if(q==null)return;p._labOffset=0;if(this.active==='chaty')p.searchText=q;else{p.keyword=q;if(this.active==='shop')p.searchResults=(p.allApps||[]).filter(a=>a.name.includes(q));else p.doSearch();}}
   else if(method==='tab'){p._labTab=args[0];p._labOffset=0;p._labPanel='';const target=args[1];if(target&&typeof p[target]==='function')await p[target](...args.slice(2));}
   else if(method==='panel'){p._labPanel=args[0]||'';p._labOffset=0;}
   else if(method==='compose'){const q=await this.openKeyboard(p._labDraft);if(q!=null)p._labDraft=q;}
   else if(method==='send'){if(!p.currentChat)return;if(!p._labDraft.trim()&&!(p.pendingImages||[]).length)return;if(p.sendWithImages(p._labDraft)===true)p._labDraft='';}
   else if(method==='chatTheme'&&this.active==='chaty'){toggleChatTheme(p,'chaty');}
   else if(method==='chatSettings'){p._labPanel=p._labPanel==='settings'?'':'settings';}
   else if(method==='loadMoreMessages'){p.loadMoreMessages();p._featureRevision=(p._featureRevision||0)+1;}
   else if(method==='tool'){if(args[0]==='gallery'){this.pause();this.host._workspace='loli';this.host._loli.openPage('gallery');this.host.animateCanvas();return;}const result=args[0]==='gallery'?await openHostGallery():await openHostTool(args[0]);if(result)p._labResult=result;}
   else if(method==='shopDetail'){p._labItem=args[0];p._labPanel='shop';}
   else if(method==='shopBack'){p._labPanel='';p._labItem=null;p._labOffset=0;}
   else if(method==='shopVideo'){const item=args[0]||{},url=String(item.videoUrl||'').trim();if(!/^(https?:\/\/|file:\/\/|\/userdisk\/|\/storage\/|\/sdcard\/)/i.test(url)){this.host.toast('演示视频地址无效');return;}this.openVideo(url,item.videoTitle||item.name);}
   else if(method==='startApp')p.startApp(args[0]);
   else if(method==='comments'){p.prepareComments(p.currentVideo);p._labPanel='comments';}
   else if(method==='refresh'){const f={bilibili:'goHot',music:'goHot',novel:'loadRecommend',chaty:'refreshData',shop:'fetchShopList',timetable:'load'}[this.active];if(f)await p[f](true);}
   else if(method==='original'){const routes={bilibili:'apps_bilis',chaty:'apps_chaty',music:'apps_music',novel:'apps_novel',shop:'apps_shop',timetable:'apps_timetable',tools:'apps_tools',camera:'tools_camera',gallery:'tools_gallery'};$falcon.navTo('falcon://8001687764241341/'+routes[this.active],{});}
   else if(method==='chatTab'){p.activeTab=args[0];p._listOffset=0;p._labOffset=0;p._mobileChatOpen=false;}
   else if(method==='chatCollapse')p.sideCollapsed=!p.sideCollapsed;
   else if(method==='chatBottom')p._labOffset=0;
   else if(method==='replyMessage'){p._labDraft='[CQ:reply,id='+String(p.selectedMsg&&p.selectedMsg.msgId||'')+'] ';p._labPanel='';}
   else if(method==='chatAdd'){p._labPanel='add';}
   else if(method==='chatSettings'){p._labPanel='settings';}
   else if(method==='chatGallery'){const path=await openHostGallery();if(path){p.pendingImages=(p.pendingImages||[]).concat([path]);this.host.toast('图片已选择，点击发送');}}
   else if(method==='chatMessage'||method==='chatPart'){if(!long)return;p.selectedMsg=method==='chatPart'?args[0].m:args[0];p._labPanel='message';}
   else if(method==='chatImage'){const part=args[0];p._labImage=part.p.url||part.p.src||'';p._labPanel='image';}
   else if(method==='copy'){if(p.selectedMsg)await copyHostText(p.selectedMsg.text||'');p._labPanel='';}
   else if(method==='pickImages'){const path=await openHostGallery();if(path){p.aiImages=[{path}];p.aiPanel=true;p._labPanel='ai';}}
   else if(method==='biliDetailTab'){p._labPanel=args[0]==='comments'?'comments':'video';p._labOffset=0;if(p._labPanel==='comments'&&typeof p.prepareComments==='function'&&!p.commentsOid)p.prepareComments(p.currentVideo);}
   else if(method==='biliCommentSort'){if(typeof p.switchCommentsMode==='function')p.switchCommentsMode(p.commentsMode===2?3:2);p._labOffset=0;}
   else if(method==='biliOpen'){p.currentVideo=args[0];p._labPanel='video';p._labOffset=0;if(typeof p.prepareComments==='function')p.prepareComments(p.currentVideo);p.loadVideoOwner(args[0]);}
   else if(method==='biliPlay'){if(this.host._loli.orientation==='portrait')await this.action({method:'biliFeedOpen',args:[p.currentVideo]});else{p.showModal=true;p.playBiliVideo(p.currentVideo);}}
   else if(typeof p[method]==='function'){await p[method](...args);p._labOffset=0;}
  }catch(e){p._labError=String(e.message||e);this.host.toast(p._labError);}
  if(this.active==='assis'||this.active==='rccws')p._featureRevision=(p._featureRevision||0)+1;
  this.host.animateCanvas();
 }
}

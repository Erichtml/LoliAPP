import {legacyApps} from './definitions';
import {BiliFeed} from '../bilibili/bili-feed';
import {readCwsProfiles} from '../cc/cws-profiles';
import {initCws,cwsAction} from '../cc/cws-actions';
import {NativePlayer} from '../../system/native-player';
import {CanvasKeyboard} from '../../system/keyboard';
import {addAIImage} from './feature-image';
import {registerChunkBridge as registerAI} from '../ai/res/base';
import {registerChunkBridge as registerCC} from '../cc/res/base';
import {aiAssisGetRev,aiAssisStopAll} from '../ai/res/other';
import {featureBridge} from '../../compat/x7/feature-bridge';
import {createController} from '../../system/controller';
import {clearInterval,clearTimeout,setTimeout} from '../../compat/falcon/runtime-timers';
import {registerLocalKeyboard,registerLocalVideo,openHostKeyboard,openHostGallery,openHostTool,copyHostText} from '../../system/services/loli-host';
import {AppRegistry} from '../../system/app-registry';
import {callPlugin,mountPlugin} from '../../system/plugin-runtime';
import {builtinApps} from '../catalog';
import {registerChunkBridge,setSugarCookieProvider} from './original/res/base';
export class AppPages {
 constructor(host,bridge,registry=host._loli?.registry||new AppRegistry(builtinApps)){this.registry=registry;this.host=host;this.bridge=bridge;this.cwsProfiles=readCwsProfiles(bridge);registerLocalKeyboard((text,options)=>this.openKeyboard(text,options));this.nativePlayer=new NativePlayer(host._portraitVideo?(typeof host._portraitVideo==='function'?new host._portraitVideo():host._portraitVideo):bridge&&bridge.Video,()=>host.invalidateCanvas());registerLocalVideo((path,title)=>this.openVideo(path,title));this.pages={};this.active='';this.dead=false;this.pollAt=0;globalThis.__frameLabAppsBridge=bridge;registerChunkBridge(bridge);setSugarCookieProvider(()=>host._loli.session&&host._loli.session.cookie||'');}
 openKeyboard(text,options={}){
  if(this.host._services?.pending){this.host.toast('请先完成当前选择');return Promise.resolve(null);}
  if(this.keyboard)this.keyboard.finish(null);
  const previous=this.host._workspace;
  const owner=this.get();
  const chat=previous==='qq'?this.host.currentChat:owner?.currentChat;
  const session=owner?.rcSessionId;
  return new Promise(resolve=>{
   const keyboard=new CanvasKeyboard(this.bridge,text,(value,target)=>{
    this.keyboard=null;
    this.host._workspace=previous;
    this.syncVideoCover();
    this.host.invalidateCanvas();
    resolve(value);
    if(target)Promise.resolve().then(()=>{
     const currentChat=previous==='qq'?this.host.currentChat:owner?.currentChat;
     if(!this.dead&&this.host._workspace===previous&&this.get()===owner&&currentChat===chat&&owner?.rcSessionId===session){
      this.host.dispatch(target);
     }
    });
   },()=>this.host.invalidateCanvas(),{...options,systemAppearance:true});
   keyboard.portrait=this.host._loli?.orientation==='portrait';
   keyboard.returnWorkspace=previous;
   if(keyboard.portrait&&this.host._loli?.motion!==false)keyboard.slideStartedAt=Date.now();
   if(options&&['number','numeric','tel'].includes(options.inputMode))keyboard.layout='num';
   this.keyboard=keyboard;
   this.host._navigationMotion?.reset();
   this.host._workspace='keyboard';
   this.syncVideoCover();
   this.host.invalidateCanvas();
  });
 }
 rotateVideo(portrait){
  if(this.biliFeed?.active)this.biliFeed.rotate(portrait);
  else this.nativePlayer.rotate(portrait);
 }
 syncVideoCover(){const h=this.host;this.nativePlayer.setCovered(!!(h._hidden||h._overview||h._controlOpen||h._workspace!=='player'));}
 claimVideoFocus(){if(this.dead||this.host._hidden)return false;if(this.host._qqRecording||this.host._qqRecordStarting){this.host.toast('请先完成当前录音');return false;}if(this.host._media)this.host._media.interrupt();if(this.host.stopRecordPlayback)this.host.stopRecordPlayback();return true;}
 openVideo(url,title){if(!this.claimVideoFocus())return;if(this.keyboard)this.keyboard.finish(null);if(this.host._workspace!=='player')this.nativePlayer.returnWorkspace=this.host._workspace;this.host._workspace='player';this.syncVideoCover();this.nativePlayer.open(url,title,this.host.canvasWidth,this.host.canvasHeight,this.host._loli&&this.host._loli.orientation==='portrait');this.host.invalidateCanvas();}
 closeVideo(){if(this.biliFeed){this.biliFeed.close();this.biliFeed=null;}this.nativePlayer.close();if(this.host._workspace==='player')this.host._workspace=this.nativePlayer.returnWorkspace||'port';this.host.invalidateCanvas();}
 allowed(id){return this.registry.allowed(id,this.host._loli?.member);}
 get(id=this.active){return this.pages[id];}
 async open(id){
  if(this.dead||!this.registry.opensInPort(id))return false;
  if(!this.allowed(id)){this.host.toast('请先确认对应会员权益');return false;}
  this.pause();this.active=id;
  const app=this.registry.get(id);
  if(app.create){
   if(!this.pages[id])mountPlugin(app,this,this.host,this.bridge?.Datas||this.bridge?.Dbase);
   this.resume();return true;
  }
  this.prepare(id);
  this.resume();return true;
 }
 prepare(id){
  if(!this.pages[id]){
   const manager=this,options=legacyApps[id]?.controller;
   const base={_pageAlive:true,_labOffset:0,_labTab:'',_labPanel:'',_labError:'',_labDraft:'',_labBusy:false,screenWidth:this.host.canvasWidth,screenHeight:this.host.canvasHeight,
    toast(t){manager.host.toast(t);},showToast(t){manager.host.toast(t);},queueCoverReveal(){this.showCover=false;},
    beginBiliAction(name,message){const ok=legacyApps.bilibili.controller.methods.beginBiliAction.call(this,name,message);if(!ok&&!this.actionLocks?.[name])manager.host.toast(this.videoUrl);return ok;},
    finishBiliAction(name,message){legacyApps.bilibili.controller.methods.finishBiliAction.call(this,name,message);if(message&&manager.active==='bilibili'&&this._pageAlive)manager.host.toast(message);},
    updateCardLayout(){},scrollBottom(){if((this._labOffset||0)<8)this._labOffset=0;this._featureRevision=(this._featureRevision||0)+1;if(this._pageAlive)manager.host.invalidateCanvas();},loadBackgroundMode(){this.backgroundMode=false;},measureViewportWidth(){},initScreenSize(){},updateScreenSize(){},startSyncDesktopState(){},startBiliCtrlHide(){},
    callKeyboard(text,done){return manager.openKeyboard(text||'').then(v=>{if(v!==null)done(v);});},scrollToBottom(){this._labOffset=0;if(this._pageAlive)manager.host.invalidateCanvas();},
    pushDesktopNotification(msg){if(manager.host._services)manager.host._services.notifications.push(msg);},saveScreenSize(){},startEmbeddedPlayback(v,url){this.openPlayerWithCallback(v,url);},
    openPlayerWithCallback(v,url,opts){manager.host.rememberCurrentTask();if(manager.active!=='bilibili'||!this._pageAlive)return;if(!manager.allowed('bilibili')){manager.host.toast('会员状态待确认，请刷新账户后重试');return;}this.stopBiliBackgroundAudio();manager.openVideo(url,v&&v.title||'哔哩视频');},
    $navigate(){},$emit(){},$on(){},$off(){}
   };
   base.canvasImage=this.host.canvasImage.bind(this.host);base.avatarUrl=(user,type)=>{const page=this.pages[id];return page&&page.getChatyAvatarUrl?page.getChatyAvatarUrl(type,user):'';};
   const p=options?createController(options,base,()=>{if(!manager.dead&&manager.active===id&&manager.pages[id]&&manager.pages[id]._pageAlive){manager.host.invalidateCanvas();if(id==='assis'){manager.pages[id]._featureRevision=(manager.pages[id]._featureRevision||0)+1;}}}):base;
   this.pages[id]=p;
   try{this.boot(id,p);p._labBootError='';}catch(e){p._labBootError=p._labError=String(e.message||e);p._pageAlive=false;}
  }
  return this.pages[id];
 }
 startChatyService(context){
  const page=this.prepare('chaty');
  if(page._labBootError)throw new Error(page._labBootError);
  page._labChatyService=context;
  page._labChatyVisible=(type,id)=>{
   const host=this.host;
   const workspace=host._workspace==='keyboard'?this.keyboard?.returnWorkspace:host._workspace;
   return !host._hidden&&!host._overview&&!host._controlOpen&&workspace==='port'&&this.active==='chaty'&&page._pageAlive&&page._mobileChatOpen&&page.currentChat?.type===type&&String(page.currentChat.id)===String(id);
  };
  context.onStop(()=>page.stopManagedChatyBackground());
  page.initChatyBackground(this.bridge);
 }
 boot(id,p){
  if(id==='assis'||id==='rccws'){
   const cores=this.host._featureCores;
   if(!cores)throw new Error('原生功能模块未加载，请重新安装完整应用');
   const profile=id==='rccws'?this.cwsProfiles.current:'default',kind=id==='rccws'&&profile!=='default'?id+'_'+profile:id;
   const bridge=featureBridge(this.bridge,kind,cores,()=>this.host._loli.session||null,{importLegacy:false});
   p._featureBridge=bridge;p.splashShow=false;
   if(id==='assis'){globalThis.__frameLabAI=bridge;registerAI(bridge);p.initBridge();p.scheduleAiAssisPull=()=>{if(p._pageAlive)p.pullAiAssisState();};}
   else{globalThis.__frameLabCC=bridge;registerCC(bridge);if(!p._featureWrapped){for(const name of ['pushMsg','_flushDelta','handleRccwsFrame','onRccwsRequestTimeout']){const fn=p[name];p[name]=function(...args){const result=fn(...args);p._featureRevision=(p._featureRevision||0)+1;if(p._pageAlive)this.host.invalidateCanvas();return result;}.bind(this);}p._featureWrapped=true;}p.loadBackgroundMode=()=>{p.backgroundMode=false;};p.initRccwsBridge(bridge);p.loadRccwsSettings();p._rcLiveInit();p.initKaxi();initCws(p,this);p._rcAppHidden=false;p._rcHiddenTail='';p._rcHiddenDirty=false;if(p.rcSessionId)p.loadLocalMessages(p.rcSessionId);p.showSettings=false;if(p.rcToken&&p.rcWsUrl)p.rcConnect();}
  }else if(id==='chaty'){
   p._chatyPageDestroyed=false;p._chatyBridgeReady=true;p.shell=this.bridge.Shell;p.Fetch=this.bridge.Fetch;p.showCover=false;p.sideCollapsed=false;
   if(typeof this.bridge.Chaty==='function'&&!this.bridge.Chaty.start)this.bridge.Chaty=new this.bridge.Chaty();
   p.initChatyBridge(this.bridge);p.resetForegroundSessionState();
   p._labChatyRead=(type,id)=>this.host._services?.notifications?.readConversation?.('chaty',type,id);

  }else if(legacyApps[id]?.controller){
   p.initBridge();
   if(id==='assis'){try{const ui=p.Dbase.read('ai_assis_ui')||{};p.webSearchEnabled=!!ui.webSearchEnabled;}catch(e){}}
   if(id==='bilibili'){p._labOpening=true;p._biliMemberClosed=false;p.loadCredentials();p.loadSearchHistory();p.fetchMemberTier(true).then(()=>{if(p._pageAlive&&this.allowed(id))return p.memberFull?p.goRcmd():p.goHot();}).catch(e=>{p._labError=e.message;}).finally(()=>{p._labOpening=false;});}
   if(id==='music'){p.updateLoginQrSize=()=>{p.loginQrSize=Math.min(this.host.canvasWidth,this.host.canvasHeight)-28;};p.loadCredentials();p.goHot();}
   if(id==='novel'){p.loadShelf();p.loadRecommend();}
   if(id==='shop'){p._localInstaller=this.host._loli.installer;p.autoUpdate=false;p.loadInstalledIds();p.loadDeviceApps(true);p.fetchShopList();}
   if(id==='timetable'){p.load();p.refreshClock();}
  }
 }
 pause(){const active=this.get();if(active&&active.closeLoginModal)active.closeLoginModal();if(this.keyboard)this.keyboard.finish(null);this.closeVideo();const p=this.get();if(!p||!p._labRunning)return;p._labRunning=false;p._pageAlive=false;
  if(p._plugin){callPlugin(this,p,'onPause');return;}
  for(const k of ['syncTimer','pollTimer','bCtrlHideTimer','_tick']){if(p[k]){clearInterval(p[k]);p[k]=null;}}
  if(this.active==='chaty'){p._chatyPageDestroyed=true;p.pauseManagedChatyPage();}
  if(this.active==='bilibili')p.stopPolling();
  if(this.active==='rccws'){p.stopSessPoll();p.kxStopTicker();if(p._rcBgSyncActive)p._onAppVisibility(false);}
  if(this.active==='assis'&&p.aiAssisPullTimer){clearTimeout(p.aiAssisPullTimer);p.aiAssisPullTimer=null;}
 }
 resume(){const p=this.get();if(!p||p._labBootError||this.dead||p._labRunning)return;p._labRunning=true;p._pageAlive=true;this.pollAt=0;
  if(p._plugin){callPlugin(this,p,'onResume');return;}
  if(this.active==='assis'&&p.bridge){p._labPoll=true;p.pullAiAssisState();}
  if(this.active==='rccws'&&p.$rccwsBridge&&p._rcBgSyncActive)p._onAppVisibility(true);
  if(this.active==='chaty'){p._chatyPageDestroyed=false;p._startBgSync();}
  if(this.active==='bilibili'&&p.qrKey&&p.tab==='mine')p.startPolling();
 }
 tick(now){if(this.biliFeed)this.biliFeed.tick(now);this.nativePlayer.tick(now);if(this.keyboard)this.keyboard.tick();const p=this.get();if(!p||!p._pageAlive||now<this.pollAt)return;this.pollAt=now+1500;
  if(p._plugin){if(!p._labBootError)callPlugin(this,p,'onTick',now);return;}
  if(this.active==='assis'&&p._labPoll&&p.bridge&&p.aiAssisRev!==aiAssisGetRev())p.pullAiAssisState();
  if(this.active==='music')p.syncDesktopState();if(this.active==='bilibili'&&p.restoreBackgroundAudioState)p.restoreBackgroundAudioState();if(this.active==='novel'&&p._mediaControl)p.syncAudioStateFromDesktop();if(this.active==='timetable')p.refreshClock();
 }
 close(id){const p=this.pages[id];if(!p)return;if(this.active===id){this.pause();this.active='';}if(id==='chaty'&&!this.dead){p.currentChat=null;p._mobileChatOpen=false;p._labPanel='';return;}if(p._plugin)callPlugin(this,p,'onClose');if(p._imageReader)p._imageReader.pause();if(id==='assis')p.stopStream();if(id==='assis')aiAssisStopAll();if(p.$destroy)p.$destroy();delete this.pages[id];}
 destroy(){this.dead=true;if(this.keyboard)this.keyboard.finish(null);this.closeVideo();for(const id of Object.keys(this.pages))this.close(id);}
 async action(payload,long=false){
  if(!payload?.method)return;
  if(payload.method.startsWith('biliFeed')){
   const feed=this.biliFeed,[value,item]=payload.args||[];
   if(payload.method==='biliFeedClose'){this.closeVideo();return;}
   if(this.active!=='bilibili'||!this.allowed('bilibili')){if(feed)this.closeVideo();this.host.toast('会员状态待确认');return;}
   if(payload.method==='biliFeedOpen'){
    const page=this.get();if(!page||!this.claimVideoFocus())return;
    if(feed)feed.close();page.stopBiliBackgroundAudio?.();this.host.rememberCurrentTask?.();
    this.nativePlayer.returnWorkspace='port';this.host._workspace='player';this.syncVideoCover();
    this.biliFeed=new BiliFeed(this,page);this.biliFeed.start(value||(page.currentVideo?.bvid?page.currentVideo:page.videos?.[0]));
   }else if(feed){
    if(payload.method==='biliFeedRetry')feed.load();
    else if(payload.method==='biliFeedNext')feed.move(value||1);
    else if(payload.method==='biliFeedToggle')this.nativePlayer.action('toggle');
    else if(payload.method==='biliFeedSeek')this.nativePlayer.action('seek',value);
    else if(payload.method==='biliFeedRate'){const rates=[1,1.25,1.5,2];this.nativePlayer.action('rate',rates[(rates.indexOf(this.nativePlayer.rate)+1)%rates.length]);}
    else if(payload.method==='biliFeedReact'&&item===feed.items[feed.index]&&item.aid&&['actionLike','actionCoin','actionFavorite'].includes(value))feed.page[value](item);
   }
   this.host.invalidateCanvas();return;
  }
  if(payload.method==='mobileHome'){await this.host.dispatchLoli('loliPage','desktop');return;}if(payload.method==='retryBoot'){const id=this.active;this.close(id);await this.open(id);this.host.invalidateCanvas();return;}if(payload.method==='nativeVideo'){if(payload.args[0]==='close')this.closeVideo();else this.nativePlayer.action(...payload.args);return;}if(payload.method==='canvasKeyboard'){const [key,value]=payload.args||[];if(this.keyboard){if(key==='candidate')this.keyboard.select(value);else this.keyboard.key(key==='insert'?value:key,key==='insert'?undefined:value);}this.host.invalidateCanvas();return;}const p=this.get();if(!p||!this.allowed(this.active)){this.host.toast('会员权益尚未确认');return;}const {method,args=[]}=payload;
  if(p._plugin){if(method==='pluginAction'&&!p._labBootError){await callPlugin(this,p,'onAction',args[0],args[1],long);if(this.get()===p&&!this.dead)this.host.invalidateCanvas();}return;}
  p._labError='';
  try{
   if(this.active==='rccws'&&await cwsAction(this,p,method,args,long)){}
   else if(method==='utilityDay'){p._utilityDay=args[0];p._labOffset=0;}
   else if(method==='featureMessage'){if(!long)return;p._featureMessage=args[0];p._labPanel='message';}
   else if(method==='featureCopy'){const m=p._featureMessage||{},body=m.content;await copyHostText(typeof body==='string'?body:Array.isArray(body)?body.map(b=>b.text||'').join('\n'):m.text||'');p._labPanel='';}
   else if(method==='featureRetry'){if(this.active==='assis'){p.initBridge();p._labPoll=true;p.pullAiAssisState();}else{p.initRccwsBridge(p._featureBridge);p.loadRccwsSettings();if(p.rcToken&&p.rcWsUrl)p.rcConnect();}}
   else if(method==='featureStop'){if(this.active==='assis')p.stopStream();else p.onStopClick();}
   else if(method==='featureAccount'){await this.host.dispatchLoli('loliAccount');}
   else if(method==='featureCompose'){const key=this.active==='assis'?'inputText':'_labDraft';const update=value=>{if(this.get()===p)p[key]=value;};const q=await this.openKeyboard(p[key],{field:'assistant-message',onInput:update});if(q!==null)update(q);}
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
   else if(method==='search'){const q=await this.openKeyboard(p.keyword||p.searchText||'',{field:'port-search',placeholder:'搜索'});if(q==null)return;p._labOffset=0;if(this.active==='chaty')p.searchText=q;else{p.keyword=q;if(this.active==='shop')p.searchResults=(p.allApps||[]).filter(a=>a.name.includes(q));else p.doSearch();}}
   else if(method==='tab'){p._labTab=args[0];p._labOffset=0;p._labPanel='';const target=args[1];if(target&&typeof p[target]==='function')await p[target](...args.slice(2));}
   else if(method==='panel'){p._labPanel=args[0]||'';p._labOffset=0;}
   else if(method==='compose'){const chat=p.currentChat;const update=value=>{if(this.get()===p&&p.currentChat===chat)p._labDraft=value;};const q=await this.openKeyboard(p._labDraft,{field:'chaty-message',onInput:update});if(q!=null)update(q);}
   else if(method==='send'){if(!p.currentChat)return;if(!p._labDraft.trim()&&!(p.pendingImages||[]).length)return;if(p.sendWithImages(p._labDraft)===true)p._labDraft='';}
   else if(method==='chatSettings'){p._labPanel=p._labPanel==='settings'?'':'settings';}
   else if(method==='loadMoreMessages'){p.loadMoreMessages();p._featureRevision=(p._featureRevision||0)+1;}
   else if(method==='tool'){if(args[0]==='gallery'){this.pause();this.host._workspace='loli';this.host._loli.openPage('gallery');this.host.animateCanvas();return;}const result=args[0]==='gallery'?await openHostGallery():await openHostTool(args[0]);if(result)p._labResult=result;}
   else if(method==='shopDetail'){p._labItem=args[0];p._labPanel='shop';}
   else if(method==='shopBack'){p._labPanel='';p._labItem=null;p._labOffset=0;}
   else if(method==='shopVideo'){const item=args[0]||{},url=String(item.videoUrl||'').trim();if(!/^(https?:\/\/|file:\/\/|\/userdisk\/|\/storage\/|\/sdcard\/)/i.test(url)){this.host.toast('演示视频地址无效');return;}this.openVideo(url,item.videoTitle||item.name);}
   else if(method==='startApp')p.startApp(args[0]);
   else if(method==='comments'){p.prepareComments(p.currentVideo);p._labPanel='comments';}
   else if(method==='localAccount'){await this.host.dispatchLoli('loliAccount');}
   else if(method==='mediaCommand'){if(this.host._media)await this.host._media.command(args[0]);}
   else if(method==='refresh'){const f={bilibili:'goHot',music:'goHot',novel:'loadRecommend',chaty:'refreshData',shop:'fetchShopList',timetable:'load'}[this.active];if(f)await p[f](true);}
   else if(method==='localOptionsClose'){if(p.closeLoginModal)p.closeLoginModal();p.showLogoutModal=false;p._labPanel='';}
   else if(method==='localOptionsRefresh'){p._labPanel='';await this.action({method:'refresh'});}
   else if(method==='localMusicLogin'){p.onLoginBtnClick();}
   else if(method==='localMusicLogoutCancel'){p.showLogoutModal=false;}
   else if(method==='localMusicLocal'){p._labPanel='';p.goLocal();}
   else if(method==='localNovelShelf'){p._labPanel='';p.showShelf();}
   else if(method==='original'){p._labPanel='options';p._labOffset=0;}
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
   else if(method==='biliOpen'||method==='biliPlaybackDetail'){const item=args[0];if(!item)return;if(method==='biliPlaybackDetail')this.closeVideo();p.currentVideo=item;p.videoLiked=false;p.videoFollowed=false;p._labBiliExpanded=false;p._labPanel=args[1]==='comments'?'comments':'video';p._labOffset=0;if(typeof p.prepareComments==='function')p.prepareComments(item);p.loadVideoOwner?.(item);p.loadDetailRelated?.(item);p.loadVideoStat?.();p.loadVideoRelation?.();}
   else if(method==='biliExpand'){p._labBiliExpanded=!p._labBiliExpanded;}
   else if(method==='biliCopyLink'){const id=(args[0]||p.currentVideo)?.bvid;if(id)this.host.toast(await copyHostText('https://www.bilibili.com/video/'+encodeURIComponent(id))?'链接已复制':'复制失败');}
   else if(method==='biliPlay'){await this.action({method:'biliFeedOpen',args:[p.currentVideo]});}
   else if(typeof p[method]==='function'){await p[method](...args);p._labOffset=0;}
  }catch(e){p._labError=String(e.message||e);this.host.toast(p._labError);}
  if(this.active==='assis'||this.active==='rccws')p._featureRevision=(p._featureRevision||0)+1;
  this.host.animateCanvas();
 }
}

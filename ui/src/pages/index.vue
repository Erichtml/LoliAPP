<template>
  <div class="screen" :style="{width:canvasWidth?canvasWidth+'px':'100%',height:canvasHeight?canvasHeight+'px':'100%'}">
    <text v-if="canvasWidth>0&&canvasHeight>0" class="inputSurface" :style="{width:canvasWidth+'px',height:canvasHeight+'px'}" @touchstart="touchStart" @touchmove="touchMove" @touchend="touchEnd" @touchcancel="touchCancel" @click="inputClick">{{' '}}</text>
    <hole :style="hostVideoHole" @touchstart="touchStart" @touchmove="touchMove" @touchend="touchEnd" @touchcancel="touchCancel" @click="inputClick" />
    <div v-if="canvasError" class="error" :style="{left:'8%',top:'34%',width:'84%',height:'32%'}" @click="retryCanvas"><text class="errorText">{{canvasError}}</text></div>
  </div>
</template>
<script>
import {Scene} from '../framework/scene';
import {videoHoleStyle} from '../framework/video-hole';
import globalModule from 'global';
import * as featureCores from 'labcores';
import {Video as portraitVideo} from 'labvideo';
import {createScans} from '../ports/original/res/scans';
import {PersistentFont} from '../framework/persistent-font';
import {NavigationMotion} from '../framework/navigation-motion';
import {SystemSettings} from '../framework/system-settings';
import {configureHostPage} from '../framework/host-page';
import {createSystemVolume} from '../framework/system-volume';
import {controlScene,sliderValue} from '../loli/control-center';
import { Frame } from 'framelab';
import {AppPages,PORTS} from '../ports/manager';
import {portScene} from '../ports/view';
import OriginalQQ from '../qq/original-page';
import { isolateQQBridge } from '../qq/isolation';
import { qqScene } from '../qq/view';
import {mobileQQScene} from '../qq/mobile';
import {pauseTransfer} from '../qq/mobile-transfer';
import {qqMobileAction} from '../qq/mobile-actions';
import {saveDraft,restoreDraft,selectDraftChat,insertDraft} from '../qq/mobile-state';
import {setTextMetricsProvider,setTextMetricsScale} from '../framework/text-layout';
import {stepScroll} from '../framework/scroll';
import { SceneMotion } from '../framework/motion';
import { RecentTasks } from '../framework/tasks';
import { tasksScene,gestureBar,taskMeta } from '../loli/tasks-view';
import { LoliModel, routeFor } from '../loli/model';
import { loliScene } from '../loli/view';
import { registerChunkBridge } from '../qq/res/base';
import { openHostKeyboard, registerLocalKeyboard, refreshHostSession, copyHostText, hostRequest } from '../qq/res/loli-host';
import { setTimeout, clearTimeout } from '../qq/res/runtime-timers';
import { lifecycle } from '../lifecycle';
// Module evaluation precedes inherited mounted hooks; no shared QQ writes occur.
let systemVolumeModule=null;try{systemVolumeModule=require('volume');}catch(e){}
let bridgeModule=null;
try { bridgeModule=isolateQQBridge(require('bridge'));globalThis.__frameLabQQBridge=bridgeModule;registerChunkBridge(bridgeModule); } catch(e) {}
export default {
  mixins:[OriginalQQ],
  data(){
    let size={width:0,height:0};
    try{size=Frame.displayConfig();}catch(e){}
    return {hostVideoHole:{position:'fixed',left:'-2px',top:'-2px',width:'1px',height:'1px',zIndex:10000,backgroundColor:'transparent'},canvasError:'',canvasWidth:size.width,canvasHeight:size.height,_unused:false};
  },
  watch:{
    messages:{deep:true,handler(){this._msgRevision=(this._msgRevision||0)+1;this.invalidateCanvas();}},
    chatList:{deep:true,handler(){this.invalidateCanvas();}},
    friendList:{deep:true,handler(){this.invalidateCanvas();}},
    groupList:{deep:true,handler(){this.invalidateCanvas();}},
    imgLocal:{deep:true,handler(){this.invalidateCanvas();}},
    imgThumb:{deep:true,handler(){this.invalidateCanvas();}},
    pendingImages:{deep:true,handler(){this.invalidateCanvas();}},
    forwardPreviewItems:{deep:true,handler(){this.invalidateCanvas();}},
    memeList:{deep:true,handler(){this.invalidateCanvas();}},
    memePickerLoading:{deep:true,handler(){this.invalidateCanvas();}},
    memePickerError:{deep:true,handler(){this.invalidateCanvas();}},
    groupMembers:{deep:true,handler(){this.invalidateCanvas();}},
    groupMembersLoading:{deep:true,handler(){this.invalidateCanvas();}},
    addRequests:{deep:true,handler(){this.invalidateCanvas();}},
    addReqOpBusy:{deep:true,handler(){this.invalidateCanvas();}},
    selectedMember:{deep:true,handler(){this.invalidateCanvas();}},
    memberOpBusy:{deep:true,handler(){this.invalidateCanvas();}},
    memberCardConfirmKick:{deep:true,handler(){this.invalidateCanvas();}},
    fileDownloadStatus:{deep:true,handler(){this.invalidateCanvas();}},
    fileDownloadProgress:{deep:true,handler(){this.invalidateCanvas();}},
    fileDownloadError:{deep:true,handler(){this.invalidateCanvas();}},
    groupEssenceText:{deep:true,handler(){this.invalidateCanvas();}},
    groupNoticeText:{deep:true,handler(){this.invalidateCanvas();}},
    groupAlbumText:{deep:true,handler(){this.invalidateCanvas();}},
    qzoneResultText:{deep:true,handler(){this.invalidateCanvas();}},
    groupAlbums:{deep:true,handler(){this.invalidateCanvas();}},
    groupAlbumMedia:{deep:true,handler(){this.invalidateCanvas();}},
    activeTab(value,old){this.animateCanvas(old);},searchText(){this.invalidateCanvas();},currentChat(){this.animateCanvas();},
    historyPulling(){this.invalidateCanvas();},histPullStatus(){this.invalidateCanvas();},wsStatusMessage(){this.invalidateCanvas();},
    wsState(){this.invalidateCanvas();},wsConnected(){this.invalidateCanvas();},qqServiceError(){this.invalidateCanvas();},
    selfId(){this.invalidateCanvas();},selfNick(){this.invalidateCanvas();},showSettings(){this.invalidateCanvas();},showChatSettings(){this.invalidateCanvas();},
    directEndpoint(){this.invalidateCanvas();},directToken(){this.invalidateCanvas();},directSaveText(){this.invalidateCanvas();},
    viewerVisible(){this.invalidateCanvas();},forwardPreviewVisible(){this.invalidateCanvas();},forwardPreviewLoading(){this.invalidateCanvas();},forwardPreviewError(){this.invalidateCanvas();}
  },
  mounted(){
    if(bridgeModule){try{bridgeModule.KeyboardServices={createScans,global:new globalModule.Global()};}catch(e){bridgeModule.KeyboardServices={createScans};}}
    this._alive=true;this._hidden=false;this._listOffset=0;this._messageOffset=0;
    this._panel='';this._draft='';this._scene=null;this._lastScene='';this._imageJobs={};this._imageQueue=[];this._bootError='';this._inputEpoch=0;
    this._featureCores=featureCores;this._portraitVideo=portraitVideo;this._systemSettings=new SystemSettings(bridgeModule&&bridgeModule.Shell,()=>this.invalidateCanvas());this._tasks=new RecentTasks();this._overview=false;this._workspace='loli';this._loli=new LoliModel(bridgeModule,hostRequest,()=>this.invalidateCanvas());this._appPages=new AppPages(this,bridgeModule);this._motion=new SceneMotion();this._qqBridge=bridgeModule;this._sceneDirty=true;this._msgRevision=0;this._frameStats={frames:0,buildMs:0,renderMs:0,putMs:0};
    this._tasksEvent=()=>{if(this._hidden)this._tasksPending=true;else this.openTasks();};try{$falcon.on('framelab_tasks',this._tasksEvent);}catch(e){}
    lifecycle.hide=()=>this.suspendCanvas();lifecycle.show=()=>this.resumeCanvas();
    this._fontCache=new PersistentFont(bridgeModule&&bridgeModule.Fetch,bridgeModule&&bridgeModule.Shell,()=>{if(!this._alive||this._hidden||!this._canvasReady)return;Frame.stop();this._canvasReady=false;this._lastScene='';this._defer(()=>this.setupCanvas(),100);});this._fontCache.start();this._loli.updater.resume();
    this.disconnectWS(false);this.retryCanvas();this.reportHostIntegration();
  },
  beforeDestroy(){registerLocalKeyboard(null);try{$falcon.off('framelab_tasks',this._tasksEvent);}catch(e){}if(this._fontCache)this._fontCache.close();if(this._appPages)this._appPages.destroy();if(this._tasks)this._tasks.clear();if(this._loli)this._loli.destroy();this._alive=false;this.suspendCanvas();lifecycle.hide=null;lifecycle.show=null;},
  methods:{
    inputClick(){},
    // Experiment isolation: foreground connection only, no shared desktop engine.
    saveQQDraft(){saveDraft(this);},
    pauseQQTransfer(){pauseTransfer(this);},
    selectChat(chat){this._qqSelecting=false;this._qqSelected=[];this._qqSearchGeneration=(this._qqSearchGeneration||0)+1;selectDraftChat(this,chat,OriginalQQ.mixins[0].methods.selectChat);},
    loadBackgroundMode(){this.backgroundMode=false;},saveBackgroundMode(){},_startBgSync(){},_notifyBgEngine(){return false;},
    connectWS(){if(this._hidden||(this._loli&&!this._loli.unlocked))return;return OriginalQQ.mixins[0].methods.connectWS.call(this);},
    scheduleOwnConnectionRetry(){if(!this._hidden&&(!this._loli||this._loli.unlocked))return OriginalQQ.methods.scheduleOwnConnectionRetry.call(this);},
    _startMediaDownscaleSweep(){},_resumeMediaSweep(){},queueCoverReveal(){this.showCover=false;},
    loadSideCollapsedState(){this.sideCollapsed=false;},saveSideCollapsedState(){},
    scrollToBottom(force){if(force||this.msgAtBottom){this._messageOffset=0;this.msgAtBottom=true;this.invalidateCanvas();}},
    toast(message){this._toast=String(message||'');this._toastUntil=Date.now()+3500;this.invalidateCanvas();},
    animateCanvas(previousTab){if(this._loli&&this._loli.motion===false){this._transitionStart=0;this._transitionProgress=1;this.invalidateCanvas();return;}this._tabFrom=Math.max(0,['chats','contacts','groups'].indexOf(previousTab||this.activeTab));this._transitionStart=Date.now();this._transitionProgress=0;this.invalidateCanvas();},
    openVideoViewer(path){this._appPages.openVideo(String(path||''),'QQ 视频');},
    invalidateCanvas(){this._sceneDirty=true;if(!this._alive||this._hidden||!this._canvasReady||this._paintQueued)return;this._paintQueued=true;this._defer(()=>{this._paintQueued=false;this.paint();},16);},
    _defer(fn,ms){if(this._renderTimer)clearTimeout(this._renderTimer);this._renderTimer=setTimeout(()=>{this._renderTimer=null;if(this._alive&&!this._hidden)fn();},ms);},
    suspendCanvas(){this.hostVideoHole={...this.hostVideoHole,left:'-2px',top:'-2px',width:'1px',height:'1px'};this._hostHoleKey=null;if(this.saveQQDraft)this.saveQQDraft();if(this.pauseQQTransfer)this.pauseQQTransfer();this._exitBackAt=null;if(this._loli&&this._loli.updater)this._loli.updater.pause();if(this._loli&&this._loli.statusReader)this._loli.statusReader.pause();if(this._navigationMotion)this._navigationMotion.reset();if(this._loli&&this._loli.storage){this._loli.storage.stopScan();this._loli.storage.stopThumbs();}this.cancelNavHold();this._backBubble=null;if(this._systemSettings)this._systemSettings.pause();this._presentedTaskId='';if(this._tasks)for(const task of this._tasks.items)delete task.snapshot;this._controlOpen=false;this._controlSnapshot='';this._homeTween=null;this._kinetic=null;if(this._appPages)this._appPages.pause();this._touch=null;this._presentRetries=0;this.cancelLongPress();this._pressed=null;this._scrollTween=null;if(this._motion)this._motion.reset();this._hidden=true;this._canvasReady=false;this._paintQueued=false;if(this._renderTimer)clearTimeout(this._renderTimer);this._renderTimer=null;Frame.stop();this._stopMediaSweep();this._stopImageJobs();if(this._ownConnTimer){clearTimeout(this._ownConnTimer);this._ownConnTimer=null;}this.disconnectWS(false);},
    resumeCanvas(){if(!this._alive)return;if(this._loli&&this._loli.updater)this._loli.updater.resume();this._hidden=false;if(this._tasksPending){this._tasksPending=false;this.openTasks();}if(this._workspace==='port'&&this._appPages)this._appPages.resume();this._lastScene='';this.retryCanvas();if(this._loli&&this._loli.unlocked){refreshHostSession();this._loli.refresh();}if(this.wsUrl&&!this.wsManualStop)this.connectWS();},
    updateScreenSize(){
      if(!this._displayConfig){
        const config=Frame.displayConfig();
        if(!config||!Number.isInteger(config.width)||!Number.isInteger(config.height)||config.width<640||config.width>1600||config.height<240||config.height>640)throw new Error('cfg.json 画面尺寸无效');
        this._displayConfig={width:config.width,height:config.height};
      }
      this.screenWidth=this._displayConfig.width;this.screenHeight=this._displayConfig.height;
    },
    syncCanvasSize(){
      // Resolve once per page instance. Never feed DOM measurements back into
      // canvas geometry: this host can reflow percentage heights recursively.
      if(this._viewportSizeLocked)return false;
      this.updateScreenSize();
      const w=Math.round(Number(this.screenWidth)),h=Math.round(Number(this.screenHeight));
      // Match native renderer limits; reject incomplete/transient system reports.
      if(!Number.isFinite(w)||!Number.isFinite(h)||w<640||w>1600||h<240||h>640)return false;
      this._viewportSizeLocked=true;
      if(w===this.canvasWidth&&h===this.canvasHeight)return false;
      this.canvasWidth=w;this.canvasHeight=h;
      this.cancelLongPress();this._touch=null;this._pressed=null;
      if(this._motion)this._motion.reset();
      return true;
    },
    retryCanvas(){this._canvasReady=false;this._paintQueued=false;this.canvasError='';this._attempt=0;try{this.syncCanvasSize();}catch(e){this.canvasError='读取画面配置失败，点击重试';this._bootError=String(e.message||e);return;}this._defer(()=>this.setupCanvas(),150);},
    setupCanvas(){
      try{
        const width=this.canvasWidth,height=this.canvasHeight;
        Frame.start(width,height);
        setTextMetricsProvider(typeof Frame.measureText==='function'?request=>Frame.measureText(JSON.stringify(request)):null);
        this._lastScene='';this._sceneDirty=true;this._paintQueued=false;this._canvasReady=true;this.paint();
      }catch(e){try{Frame.stop();}catch(_){}if(++this._attempt<3)this._defer(()=>this.setupCanvas(),150);else this.canvasError=(e.message||'画布启动失败')+'，点击重试';}
    },
    paint(){
      this._paintQueued=false;
      if(!this._alive||this._hidden||!this._canvasReady)return;
      const tickStart=Date.now();
      try{
        if(this._loli&&this._loli.tick())this._sceneDirty=true;
        if(this._loli&&this._loli.unlocked&&this._workspace==='loli'&&['desktop','apps'].includes(this._loli.page)&&this._loli.statusReader)this._loli.statusReader.refresh(tickStart);
        if(this._toast&&Date.now()>this._toastUntil){this._toast='';this._sceneDirty=true;}
        if(this._navigationMotion&&this._navigationMotion.active)this._sceneDirty=true;
        const elapsed=Date.now()-(this._transitionStart||0);
        const animating=elapsed<160;
        if((animating||this._transitionProgress<1)&&!this._controlOpen){const t=Math.min(1,elapsed/160);this._transitionProgress=1-Math.pow(1-t,3);this._sceneDirty=true;}
        if(this._motion&&this._motion.active)this._sceneDirty=true;
        if(this._pressed&&this._pressed.release!=null){this._sceneDirty=true;if(Date.now()-this._pressed.release>=120)this._pressed=null;}
        if(this._scrollTween){const t=Math.min(1,(Date.now()-this._scrollTween.start)/180);this._messageOffset=this._scrollTween.from*Math.pow(1-t,3);this.msgAtBottom=this._messageOffset<8;this._sceneDirty=true;if(t>=1)this._scrollTween=null;}
        if(this._kinetic){const k=this._kinetic,now=Date.now(),obj=k.target==='tasks'?this._tasks:this._appPages.get();
          if(!obj)this._kinetic=null;else{const portrait=k.target==='tasks'&&this._loli.orientation==='portrait',field=k.target==='tasks'?(portrait?'portraitOffset':'offset'):'_labOffset',max=k.target==='tasks'?obj.maxOffset(portrait):obj._labMax||0;const next=stepScroll(obj[field]||0,k.velocity,now-k.at,max);obj[field]=next.offset;k.velocity=next.velocity;k.at=now;this._sceneDirty=true;if(!k.velocity)this._kinetic=null;}}
        if(this._homeTween&&this._loli){const t=Math.min(1,(Date.now()-this._homeTween.start)/200);this._loli.homeOffset=this._homeTween.from+(this._homeTween.to-this._homeTween.from)*(1-Math.pow(1-t,3));this._sceneDirty=true;if(t>=1)this._homeTween=null;}
        this._pollImages();
        if(!this._controlOpen&&['port','keyboard','player'].includes(this._workspace)&&this._appPages)this._appPages.tick(Date.now());
        if(this._sceneDirty){
          this._sceneDirty=false;
          const sx=this.canvasWidth/936,sy=this.canvasHeight/280;setTextMetricsScale(Math.min(sx,sy),this._loli&&this._loli.orientation==='portrait'?sy:sx);
          const dragging=this._navigationMotion&&this._navigationMotion.active&&!this._navigationMotion.settling;const start=Date.now(),buildDestination=()=>this._controlOpen?controlScene(this):this._overview?tasksScene(this):['port','keyboard','player'].includes(this._workspace)?portScene(this):this._workspace==='loli'&&this._loli?loliScene(this):mobileQQScene(this,this._loli&&this._loli.orientation==='portrait'),scene=dragging?new Scene(this._navigationMotion.state.w,this._navigationMotion.state.h):this._navigationMotion?this._navigationMotion.destination(buildDestination):buildDestination();if(dragging){scene.portrait=scene.h>scene.w;scene.light=this._navigationMotion.state.light;}if(this._workspace!=='keyboard'&&!this._controlOpen&&!this._overview&&this._loli&&this._loli.unlocked)gestureBar(scene);if(this._lastPortrait!==!!scene.portrait){if(this._motion)this._motion.reset();this._lastPortrait=!!scene.portrait;}if(this._motion&&(!this._loli||this._loli.motion))this._motion.compose(scene,Date.now(),this._pressed);else if(this._motion)this._motion.reset();if(!this._controlOpen&&this._loli&&this._loli.brightness<1)scene.dim('#000000'+Math.round((1-this._loli.brightness)*180).toString(16).padStart(2,'0'));if(this._navigationMotion)this._navigationMotion.compose(scene,Date.now());this.paintBackGesture(scene);const data=scene.portrait?scene.serialize(this.canvasHeight,this.canvasWidth):scene.serialize(this.canvasWidth,this.canvasHeight);const hostHole=videoHoleStyle(scene,this.canvasWidth,this.canvasHeight),hostHoleKey=JSON.stringify(hostHole);if(hostHoleKey!==this._hostHoleKey){this.hostVideoHole=hostHole;this._hostHoleKey=hostHoleKey;}this._scene=scene;this._sceneOwner=this.inputOwner();
          this._frameStats.buildMs=Date.now()-start;
          if(data!==this._lastScene){
            const rendered=Date.now();Frame.render(null,scene.portrait?-2:-1,-1,0,0,data);
            this._frameStats.renderMs=Date.now()-rendered;
            this._frameStats.frames++;this._lastScene=data;this._presentedTaskId=this._controlOpen||this._overview?'':this._workspace==='port'?this._appPages.active:this._workspace==='qq'?'qq':this._loli&&this._loli.page;
          }
        }
        if(this.$qqDbase&&!this._touch&&!this._homeTween&&!this._kinetic&&!this._scrollTween&&!(this._navigationMotion&&this._navigationMotion.active)&&!(this._motion&&this._motion.active)&&!animating&&Date.now()-(this._diagAt||0)>5000){this._diagAt=Date.now();this.$qqDbase.write('lab_ui',{width:this.canvasWidth,height:this.canvasHeight,workspace:this._workspace||'qq',page:this._loli?this._loli.page:'',apps:this._loli?this._loli.available().length:0,filesReady:!!(this._loli&&this._loli.nativeFiles),connected:!!this.wsConnected,state:this.wsState,configured:!!this.wsUrl,chats:this.chatList.length,sceneBytes:this._lastScene.length,frames:this._frameStats.frames,buildMs:this._frameStats.buildMs,renderMs:this._frameStats.renderMs,putMs:this._frameStats.putMs,inputStarts:this._inputStarts||0,inputEnds:this._inputEnds||0,layoutBuilds:this._messageLayout?this._messageLayout.builds:0});}
      }catch(e){try{Frame.stop();}catch(_){}this._canvasReady=false;this._bootError=String(e.message||'绘制异常').slice(0,120);this.canvasError='绘制失败：'+this._bootError+'，点击重试';return;}
      if(!this._paintQueued)this._defer(()=>this.paint(),(this._appPages&&this._appPages.keyboard&&this._appPages.keyboard.touches&&this._appPages.keyboard.touches.size)||(this._navigationMotion&&this._navigationMotion.active)||(this._motion&&this._motion.active)||this._kinetic||this._homeTween||this._scrollTween||(this._pressed&&this._pressed.release!=null)||Date.now()-(this._transitionStart||0)<160?Math.max(4,16-(Date.now()-tickStart)):this._imageQueue.length?80:250);
    },
    async refreshSystemSettings(){
      if(this._systemSettings.tab==='sound'){
        try{if(!this._systemVolume)this._systemVolume=createSystemVolume(()=>systemVolumeModule,bridgeModule&&bridgeModule.Shell);this._systemLevel=(await this._systemVolume.read()).value;}catch(e){this._systemSettings.error='无法读取系统音量';}
      }else await this._systemSettings.refresh();this.invalidateCanvas();
    },
    async reportHostIntegration(){
      if(this._reportingHost)return;this._reportingHost=true;
      const status={gestures:configureHostPage(this.$page),nativePage:!!(this.$page&&this.$page.$npage),volumeSource:'unavailable',volume:null};
      try{if(!this._systemVolume)this._systemVolume=createSystemVolume(()=>systemVolumeModule,bridgeModule&&bridgeModule.Shell||this.shell);const value=await this._systemVolume.read();status.volumeSource=value.source;status.volume=Math.round(value.value*100);}catch(e){status.error=String(e.message||e);}if(this._systemVolume)status.api=this._systemVolume.inspect();
      try{const reads=await Promise.all([this._systemSettings.run('wpa_cli -i wlan0 status'),this._systemSettings.run('bluetoothctl show')]);status.wifiConnected=/wpa_state=COMPLETED/.test(reads[0]);status.bluetoothAvailable=/Controller /.test(reads[1]);status.bluetoothPowered=/Powered: yes/.test(reads[1]);}catch(e){status.systemError=e.message;}
      try{const quoted="'"+JSON.stringify(status).split("'").join("")+"'";(bridgeModule&&bridgeModule.Shell||this.shell).exec("mkdir -p /userdisk/loli-frame-lab && printf %s "+quoted+" > /userdisk/loli-frame-lab/host-status.json");}catch(e){}this._reportingHost=false;
    },
    openControl(){
      if(this._appPages&&this._appPages.keyboard&&this._appPages.keyboard.touches)this._appPages.keyboard.touches.clear();
      if(!this._loli||!this._loli.unlocked||this._controlOpen||this._hidden)return;
      this.rememberCurrentTask();this._controlPortrait=!!(this._scene&&this._scene.portrait);this._controlSnapshot='';
      if(this._canvasReady)try{Frame.render(null,-3,-1,0,0,'control');this._controlSnapshot='task://control?'+Date.now();}catch(e){}
      this._controls={brightness:this._loli.brightness||1,volume:0,volumeAvailable:false,volumeLoading:true};this._controlOpen=true;this._kinetic=null;this._pressed=null;this.cancelLongPress();this.animateCanvas();
      if(!this._systemVolume)this._systemVolume=createSystemVolume(()=>systemVolumeModule,bridgeModule&&bridgeModule.Shell||this.shell);
      const controls=this._controls;
      this._systemVolume.read().then(current=>{if(!this._controlOpen||this._controls!==controls)return;controls.volume=current.value;controls.volumeAvailable=true;controls.volumeLoading=false;this._volumeSource=current.source;this.invalidateCanvas();},e=>{if(this._controls===controls){controls.volumeLoading=false;this._volumeError=String(e.message||e);this.invalidateCanvas();}});
    },
    async captureScreen(){
      if(this._captureBusy)return;this._captureBusy=true;
      try{
        this.closeControl();this._pressed=null;this._toast='';this._motion.reset();this._transitionStart=0;this._transitionProgress=1;this._sceneDirty=true;
        this.paint();
        // Export the native surface: host screenshots cannot see the DRM overlay.
        await new Promise(resolve=>setTimeout(resolve,120));
        if(this._hidden||!this._alive)return;
        const path='/userdisk/Pictures/Screenshots/Loli-'+Date.now()+'.png';
        Frame.capture(path);
        this.toast('截图已保存：Pictures/Screenshots');
      }catch(e){this.toast('截屏失败：'+String(e.message||e));}finally{this._captureBusy=false;}
    },
    closeControl(){this._controlOpen=false;this._controlSnapshot='';this.dropTaskSnapshot('control');this._pressed=null;this.animateCanvas();},
    moveControlSlider(hit,p){this._controls[hit.payload.key]=sliderValue(hit,p);this.invalidateCanvas();},
    async commitControlSlider(hit){
      const key=hit.payload.key,value=this._controls[key];
      if(key==='brightness'){this._loli.brightness=value;this._loli.save();this.invalidateCanvas();return;}
      const serial=this._volumeWriteSerial=(this._volumeWriteSerial||0)+1;
      try{
        const target=this._systemVolume.write(value);let actual=await this._systemVolume.read();
        if(Math.abs(actual.value-target)>.02){await new Promise(resolve=>setTimeout(resolve,100));actual=await this._systemVolume.read();}
        if(serial!==this._volumeWriteSerial)return;
        this._controls.volume=actual.value;
        if(Math.abs(actual.value-target)>.02)this.toast('系统音量未应用，已恢复实际读数');
      }catch(e){if(serial===this._volumeWriteSerial){try{this._controls.volume=(await this._systemVolume.read()).value;}catch(_){}this.toast('音量调节失败：'+String(e.message||e));}}
      this.invalidateCanvas();
    },
    dropTaskSnapshot(id){if(this._canvasReady)try{Frame.render(null,-4,-1,0,0,id||'*');}catch(e){}},
    rememberCurrentTask(){
      const m=this._loli;if(!this._tasks||!m||!m.unlocked||this._overview||this._controlOpen||this._workspace==='keyboard')return;
      const id=this._workspace==='port'?this._appPages.active:this._workspace==='qq'?'qq':m.page;if(id==='desktop'||id==='apps')return;
      const meta=taskMeta(id),state={offset:m.offset,query:m.query};
      if(id==='files'){state.fileOffset=m.fileOffset;state.path=m.path;state.fileQuery=m.fileQuery;}
      if(id==='gallery'&&m.storage){state.album=m.storage.album;state.galleryOffset=m.storage.galleryOffset;}
      if(id==='settings')state.settingsTab=m.settingsTab;if(id==='system')state.systemTab=this._systemSettings.tab;
      let snapshot;
      if(!(this._navigationMotion&&this._navigationMotion.active)&&this._presentedTaskId===id&&this._canvasReady){
        try{Frame.render(null,-3,-1,0,0,id);snapshot='task://'+id+'?'+(this._shotRevision=(this._shotRevision||0)+1);}catch(e){/* Keep the last valid snapshot, or use the icon fallback. */}
      }
      this._tasks.remember({id,...meta,state,...(snapshot?{snapshot}:{})});
    },
    openTasks(){
      if(!this._loli||!this._loli.unlocked||this._hidden||this._overview)return;
      this.rememberCurrentTask();if(this._appPages)this._appPages.nativePlayer.close();this._tasks.offset=0;this._tasks.portraitOffset=0;this._overview=true;this.cancelLongPress();this._pressed=null;this.animateCanvas();
    },
    async selectTask(id){
      if(!this._loli||!this._loli.unlocked||this._hidden)return;
      const task=this._tasks.get(id);if(!task)return;
      this._overview=false;
      if(id==='gallery'){if(this._appPages)this._appPages.pause();this._workspace='loli';this._loli.openPage('gallery');if(task.state){this._loli.storage.album=task.state.album||'';this._loli.storage.galleryOffset=task.state.galleryOffset||0;}this.animateCanvas();return;}
      if(this._appPages&&PORTS.includes(id)){if(await this._appPages.open(id)){this._workspace='port';this.rememberCurrentTask();}this.animateCanvas();return;}
      if(this._appPages)this._appPages.pause();
      if(task.external){await this.dispatchLoli('loliApp',task.app);}
      else{
        const m=this._loli;this._workspace=id==='qq'?'qq':'loli';
        if(id!=='qq'){m.page=id;m.dialog='';m.query=task.state&&task.state.query||'';m.offset=task.state&&task.state.offset||0;if(id==='files'){const state=task.state||{};if(state.path&&state.path!==m.path)m.loadFiles(state.path);m.fileQuery=state.fileQuery||'';m.fileOffset=state.fileOffset||0;}if(id==='settings')m.settingsTab=task.state&&task.state.settingsTab||'general';}
        if(id==='system'){this._systemSettings.tab=task.state&&task.state.systemTab||'wifi';await this.refreshSystemSettings();}
        this.rememberCurrentTask();
      }
      this.animateCanvas();
    },
    // Image I/O is bounded and polled by the same page loop; failed URLs back off.
    canvasImage(url){
      url=String(url||'');if(url.indexOf('file://')===0||url.indexOf('/userdisk/')===0)return url;
      if(/^data:image\/png;base64,[A-Za-z0-9+/=\r\n]+$/.test(url)&&url.length<262144){
        if(this._imageJobs[url])return this._imageJobs[url].path;
        if(Object.keys(this._imageJobs).length>=128||!this.shell)return '';
        let h=2166136261;for(let i=0;i<url.length;i++)h=Math.imul(h^url.charCodeAt(i),16777619);
        const path='/userdisk/loli-frame-lab/qq/images/qr-'+(h>>>0).toString(16)+'.png';
        const payload=url.slice(url.indexOf(',')+1).replace(/[\r\n]/g,'');
        try{(bridgeModule&&bridgeModule.Shell||this.shell).exec("mkdir -p /userdisk/loli-frame-lab/qq/images && printf %s '"+payload+"' | base64 -d > '"+path+"'");this._imageJobs[url]={path,done:true};return path;}catch(e){return '';}
      }
      if(!/^https?:\/\//.test(url)||url.length>8192)return '';
      const job=this._imageJobs[url];if(job){if(job.done)return job.path;if(job.failed&&Date.now()-job.failed>60000){delete this._imageJobs[url];}else return '';}
      if(Object.keys(this._imageJobs).length>=128)return '';
      let hash=2166136261;for(let i=0;i<url.length;i++)hash=Math.imul(hash^url.charCodeAt(i),16777619);
      this._imageJobs[url]={path:'/userdisk/loli-frame-lab/qq/images/'+(hash>>>0).toString(16)+'.img',url,handle:null,done:false};this._imageQueue.push(url);return '';
    },
    _pollImages(){
      if(!this.Fetch||!this.Fetch.downloadFile||!this.shell)return;
      let active=0;
      for(const key in this._imageJobs){const j=this._imageJobs[key];if(!j.handle)continue;active++;
        try{const events=j.handle.poll()||[];if(events.some(e=>e.type==='done')){j.done=true;this._sceneDirty=true;j.handle.destroy();j.handle=null;active--;}else if(events.some(e=>e.type==='error')||Date.now()-j.started>30000){j.failed=Date.now();this._sceneDirty=true;j.handle.destroy();j.handle=null;active--;}}catch(e){j.failed=Date.now();try{j.handle.destroy();}catch(_){}j.handle=null;active--;}}
      if(active<2&&this._imageQueue.length){const key=this._imageQueue.shift(),j=this._imageJobs[key];if(!j)return;try{if(!this._imageDir){this.shell.exec('mkdir -p /userdisk/loli-frame-lab/qq/images');this._imageDir=true;}j.started=Date.now();j.handle=this.Fetch.downloadFile(j.url,j.path,{timeout:25});}catch(e){j.failed=Date.now();}}
    },
    _stopImageJobs(){if(!this._imageJobs)return;for(const k in this._imageJobs){const j=this._imageJobs[k];if(j.handle){try{j.handle.destroy();}catch(e){}j.handle=null;j.failed=Date.now();}}},
    point(e){for(const s of [e,e&&e.data,e&&e.detail,e&&e.detail&&e.detail.data]){if(!s)continue;const a=s.changedTouches||s.touches;if(!a||!a.length)continue;const t=a[0],x=Number(t.pageX!==undefined?t.pageX:t.clientX!==undefined?t.clientX:t.x),y=Number(t.pageY!==undefined?t.pageY:t.clientY!==undefined?t.clientY:t.y);if(Number.isFinite(x)&&Number.isFinite(y)){const scene=this._scene;if(scene&&scene.portrait){const vp=scene.viewport(this.canvasHeight,this.canvasWidth);return{x:(this.canvasHeight-y-vp.offsetX)/vp.scale,y:(x-vp.offsetY)/vp.scale};}const vp=scene?scene.viewport(this.canvasWidth,this.canvasHeight):{scale:Math.min(this.canvasWidth/936,this.canvasHeight/280),offsetX:0,offsetY:0};return{x:(x-vp.offsetX)/vp.scale,y:(y-vp.offsetY)/vp.scale};}}return null;},
    cancelLongPress(){if(this._longPressTimer){clearTimeout(this._longPressTimer);this._longPressTimer=null;}},
    openMessageIsland(m){this.selectedMsg=m;this._messageAnchor=this._messageRects&&this._messageRects.get(m);this._panel='message';this.animateCanvas();},
    beginNavigationMotion(kind){
      if(!this._canvasReady||this._loli.motion===false)return;
      try{const oldBack=this._navigationMotion&&this._navigationMotion.state&&this._navigationMotion.state.backHit;if(!this._navigationMotion)this._navigationMotion=new NavigationMotion();this.rememberCurrentTask();Frame.render(null,-3,-1,0,0,'navigation');const s=this._scene;this._navigationMotion.begin(kind,'task://navigation?'+Date.now(),s.w,s.h);this._navigationMotion.state.light=s.light;this._navigationMotion.state.backHit=s.hits.slice().reverse().find(h=>h.action==='portAction'&&h.x<32&&h.y<32)||oldBack;}catch(e){}
    },
    finishNavigationMotion(commit){if(this._navigationMotion&&this._navigationMotion.active){this._navigationMotion.finish(commit,Date.now());this.invalidateCanvas();}},
    homeGesture(t,p){
      const distance=t.y-p.y,across=p.x-t.x;
      return distance>=32&&distance>Math.abs(across)*1.4;
    },
    cancelNavHold(){if(this._navHoldTimer){clearTimeout(this._navHoldTimer);this._navHoldTimer=null;}},
    updateNavHold(t,p){
      if(t.holdReady)return;
      if(!this.homeGesture(t,p)){this.cancelNavHold();t.holdAnchor=null;return;}
      if(t.holdAnchor&&Math.hypot(p.x-t.holdAnchor.x,p.y-t.holdAnchor.y)<=7)return;
      this.cancelNavHold();t.holdAnchor={x:p.x,y:p.y};const anchor=t.holdAnchor;
      this._navHoldTimer=setTimeout(()=>{this._navHoldTimer=null;if(this._touch!==t||t.holdAnchor!==anchor||this._hidden||t.held)return;t.holdReady=true;},520);
    },
    gestureHome(){
      this._exitBackAt=null;
      if(!this._loli||!this._loli.unlocked)return;
      this.rememberCurrentTask();if(this._appPages)this._appPages.pause();
      this._overview=false;this._controlOpen=false;this._workspace='loli';this._loli.openPage('desktop');this.animateCanvas();
    },
    exitFromHome(){
      const now=Date.now(),last=this._exitBackAt;
      if(last==null||now<last||now-last>2000){this._exitBackAt=now;this.toast('再返回一次退出计算器');return;}
      this._exitBackAt=null;
      if(!this.$page||typeof this.$page.finish!=='function'){this.toast('当前固件不支持关闭页面');return;}
      this.suspendCanvas();
      try{this.$page.finish();}catch(e){this.resumeCanvas();this.toast('退出失败，请重试');}
    },
    gestureBack(){
      if(!this._loli)return;
      if(!this._loli.unlocked){if(this._workspace==='loli'&&this._loli.page==='calculator')this.exitFromHome();return;}
      if(this._workspace==='loli'&&['desktop','apps'].includes(this._loli.page)&&!this._controlOpen&&!this._overview&&!this._loli.dialog&&!(this._loli.storage&&this._loli.storage.photo)){this.exitFromHome();return;}
      this._exitBackAt=null;
      if(this._workspace==='player'){this._appPages.closeVideo();return;}
      if(this._controlOpen){this.closeControl();return;}
      if(this._overview){this._overview=false;this.animateCanvas();return;}
      if(this._workspace==='keyboard'&&this._appPages.keyboard){this._appPages.keyboard.finish(null);return;}
      if(this._workspace==='qq'){
        if(this._panel||this.showSettings||this.showChatSettings||this.viewerVisible||this.forwardPreviewVisible){this.dispatch({action:'closeModal'});return;}
        if(this._qqMobileChat){this.dispatch({action:'qqMobileBack'});return;}
      }
      if(this._workspace==='port'){
        // Reuse the visible page's back button, including novel chapter navigation.
        const h=this._navigationMotion&&this._navigationMotion.state&&this._navigationMotion.state.backHit||this._scene&&this._scene.hits.slice().reverse().find(h=>h.action==='portAction'&&h.x<32&&h.y<32);
        if(h){this.dispatch(h);return;}
      }
      if(this._loli.dialog){this._loli.dialog='';this.invalidateCanvas();return;}
      if(this._loli.storage&&this._loli.storage.photo){this._loli.storage.photo=null;this.invalidateCanvas();return;}
      if(this._workspace==='loli'&&this._loli.page==='files'&&this._loli.path!=='/userdisk'){this._loli.loadFiles(this._loli.path.replace(/\/[^/]+\/?$/,'')||'/userdisk');return;}
      this.gestureHome();
    },
    paintBackGesture(s){
      const b=this._backBubble;if(!b)return;
      const width=Math.min(54,10+b.dx*.48),half=32,cy=Math.max(half,Math.min(s.h-half,b.y));
      const color=s.light?'#242830ee':'#e8edf5ee',arrow=s.light?'#ffffff':'#20242b';
      s.add('svg',0,cy-half,width,half*2,{data:'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 '+width+' 64"><path fill="'+color+'" d="M0 0 C0 12 '+width+' 4 '+width+' 32 C'+width+' 60 0 52 0 64Z"/></svg>'});
      if(width>22)s.icon('chevron',Math.max(2,width*.42-7),cy-10,20,arrow);
    },
    canGestureBack(){
      if(!this._loli)return false;
      if(!this._loli.unlocked)return this._workspace==='loli'&&this._loli.page==='calculator';
      if(this._workspace==='loli'&&['desktop','apps'].includes(this._loli.page))return true;
      if(this._controlOpen||this._overview)return true;
      if(this._workspace==='qq')return true;
      if(this._workspace==='port')return true;
      if(this._loli.dialog||this._loli.storage&&this._loli.storage.photo)return true;
      if(this._workspace==='loli'&&this._loli.page==='files'&&this._loli.path!=='/userdisk')return true;
      return this._loli.page!=='desktop'&&this._loli.page!=='apps';
    },
    inputHitKey(hit){if(!hit)return '';try{return hit.action+':'+JSON.stringify(hit.payload);}catch(_){return null;}},
    inputOwner(){const p=this._appPages&&this._appPages.get();return JSON.stringify([this._hidden,this._workspace,this._controlOpen,this._overview,this._appPages&&this._appPages.active,p&&p._labPanel,p&&p.currentChat&&p.currentChat.id,p&&p._mobileChatOpen,p&&p._cwsView,p&&p.rcSessionId,this.currentChat&&this.currentChat.id,this._qqMobileChat,this._loli&&this._loli.page,this._loli&&this._loli.dialog,!!(this._loli&&this._loli.storage&&this._loli.storage.photo),this._panel,this.showSettings,this.showChatSettings,this.viewerVisible,this.forwardPreviewVisible]);},
    keyboardTouchEvent(phase,e){const k=this._appPages&&this._appPages.keyboard;return !!(this._workspace==='keyboard'&&k&&typeof k.handleTouch==='function'&&k.handleTouch(this,phase,e));},
    touchStart(e){
      if(this.keyboardTouchEvent('start',e)){this._inputStarts=(this._inputStarts||0)+1;return;}
      this._inputStarts=(this._inputStarts||0)+1;
      if(this._sceneOwner!=null&&this._sceneOwner!==this.inputOwner()){this.touchCancel();return;}
      // A new touch interrupts a settling transition. Its destination state has
      // already been committed, so discard only the visual overlay.
      if(this._navigationMotion&&this._navigationMotion.active){this._navigationMotion.reset();this._sceneDirty=true;this.invalidateCanvas();}
      this.cancelLongPress();this.cancelNavHold();this._backBubble=null;this._kinetic=null;this._homeTween=null;this._scrollTween=null;const p=this.point(e);if(!p)return;
      const desktopEdge=!!(this._workspace==='loli'&&this._loli&&['desktop','apps'].includes(this._loli.page)&&!this._loli.dialog&&!(this._loli.storage&&this._loli.storage.photo));
      const t=this._touch={desktopEdge,x:p.x,y:p.y,lastY:p.y,time:Date.now(),lastX:p.x,lastAt:Date.now(),vx:0,vy:0,moved:false,held:false,pull:!!(this._loli&&this._loli.unlocked&&!this._controlOpen&&p.y<=24),edge:!!(this._loli&&this._loli.unlocked&&!this._overview&&!this._controlOpen&&p.y>=((this._scene?this._scene.h:280)-18))};
      if(this._workspace==='keyboard')t.edge=false;
      t.back=!!(this.canGestureBack()&&!t.edge&&!t.pull&&p.x<=16);
      const hit=this._scene&&this._scene.at(p.x,p.y);t.hit=hit;t.hitKey=this.inputHitKey(hit);t.owner=this.inputOwner();if(this._workspace==='keyboard'||this._workspace==='player'||this._controlOpen||this._overview||this._loli&&this._loli.dialog||this._panel||this.showSettings||this.showChatSettings||this.viewerVisible||this.forwardPreviewVisible||this._workspace==='port'&&this._appPages.get()&&this._appPages.get()._labPanel){if(this._workspace!=='keyboard')t.pull=false;t.edge=false;t.back=false;}if(this._controlOpen&&hit&&hit.action==='controlSlider'){if(hit.payload.key==='volume'&&this._controls.volumeAvailable===false){this.toast('系统音量接口不可用');t.held=true;return;}t.slider=hit;t.sliderStart=this._controls[hit.payload.key];this.moveControlSlider(hit,p);return;}
      const qqListHit=hit&&hit.action==='chat';
      const chatHit=hit&&hit.action==='portAction'&&hit.payload&&['chatMessage','chatPart','chatImage','featureMessage','cwsSession'].includes(hit.payload.method);
      if(!t.edge&&!t.back&&hit&&!['noop','message','part','image','closeIsland'].includes(hit.action)&&hit.w<350){this._pressed={hit};this.invalidateCanvas();}
      if(!t.edge&&!t.back&&hit&&(['message','part','image'].includes(hit.action)||chatHit||qqListHit)){
        this._longPressTimer=setTimeout(()=>{this._longPressTimer=null;if(this._touch!==t||t.moved||this._hidden||t.owner!==this.inputOwner())return;t.held=true;this.dispatch(hit,true);},450);
      }
    },
    touchMove(e){if(this.keyboardTouchEvent('move',e))return;const p=this.point(e),t=this._touch;if(!p||!t)return;if(t.owner!==this.inputOwner()){t.held=true;return;}const dy=p.y-t.lastY,dx=p.x-t.lastX,now=Date.now(),dt=Math.max(8,now-t.lastAt);t.vx=Math.max(-2,Math.min(2,dx/dt));t.vy=Math.max(-2,Math.min(2,dy/dt));t.lastAt=now;t.lastY=p.y;t.lastX=p.x;if(Math.hypot(p.x-t.x,p.y-t.y)>6){t.moved=true;this.cancelLongPress();this._pressed=null;}if(t.edge&&t.holdReady&&t.holdAnchor&&Math.hypot(p.x-t.holdAnchor.x,p.y-t.holdAnchor.y)>7){t.holdReady=false;t.holdAnchor=null;}
      if(t.slider){this.moveControlSlider(t.slider,p);return;}
      if(this._controlOpen){if(t.moved&&t.y-p.y>52&&Math.abs(t.x-p.x)<(t.y-p.y)){t.held=true;this.closeControl();}return;}
      if(t.pull){if(!t.held&&p.y-t.y>34&&p.y-t.y>Math.abs(p.x-t.x)*1.3){t.held=true;this.openControl();}return;}
      if(t.edge){const portrait=!!(this._scene&&this._scene.portrait),distance=t.y-p.y;if(!t.desktopEdge&&!t.navStarted&&this.homeGesture(t,p)){t.navStarted=true;this.beginNavigationMotion('home');}if(t.navStarted&&this._navigationMotion&&!t.held)this._navigationMotion.follow(Math.max(0,distance),p.x-t.x,p.y-t.y,portrait);this.updateNavHold(t,p);this.invalidateCanvas();return;}
      if(t.back){const travel=p.x-t.x,vertical=Math.abs(p.y-t.y);if(!this.canGestureBack()){t.back=false;}else if(!t.backActive&&vertical>12&&vertical>Math.max(0,travel)){t.back=false;}else{if(travel>24&&travel>vertical*1.5&&!t.backActive)t.backActive=true;if(t.backActive){this._backBubble={dx:Math.max(0,travel),y:p.y};this.invalidateCanvas();}return;}}
      if(this._workspace==='player'&&this._appPages.biliFeed)return;
      if(!t.moved||t.held)return;
      if(t.hit&&t.hit.action==='noop'){t.held=true;return;}
      if(this.showSettings||this.showChatSettings||this.viewerVisible){t.held=true;return;}
      if(this._overview){const portrait=this._loli.orientation==='portrait';this._tasks.scroll(portrait?-dy:-dx,portrait);this.invalidateCanvas();return;}
      if(this._workspace==='port'){const p=this._appPages.get();if(p._wideChat&&t.x<348){p._wideListOffset=Math.max(0,Math.min(p._wideListMax||0,(p._wideListOffset||0)-dy));t.held=true;this.invalidateCanvas();return;}p._labOffset=Math.max(0,Math.min(p._labMax||0,(p._labOffset||0)+(p._labReverse?dy:-dy)));if(this._appPages.active==='assis')p.followBottom=p._labOffset<8;this.invalidateCanvas();return;}
      if(this._workspace==='loli'){const m=this._loli;if(m.storage&&m.storage.photo&&!m.dialog){const b=m.storage;if(b.zoom>1){b.panX=Math.max(-this._scene.w/2,Math.min(this._scene.w/2,b.panX+dx));b.panY=Math.max(-this._scene.h/2,Math.min(this._scene.h/2,b.panY+dy));}else if(Math.abs(p.x-t.x)>20)t.photoSwipe=true;this.invalidateCanvas();return;}if(m.dialog){if(m.storage&&['text','trash'].includes(m.dialog)){const b=m.storage,body=(this._scene.h>400?470:this._scene.h-28)-78,max=Math.max(0,(m.dialog==='trash'?b.trash.length*56:(b.textLines||[]).length*24)-body);b.textOffset=Math.max(0,Math.min(max,b.textOffset-dy));this.invalidateCanvas();}return;}if(m.page==='gallery'){m.storage.galleryOffset=Math.max(0,Math.min(m.storage.maxOffset||0,m.storage.galleryOffset-dy));this.invalidateCanvas();return;}
       if(['desktop','apps'].includes(m.page)){if(!t.homeSwipe&&Math.abs(p.x-t.x)>Math.abs(p.y-t.y)*1.2)t.homeSwipe=true;if(t.homeSwipe){m.homeOffset=Math.max(0,Math.min(((m.homePages||1)-1)*(m.homeWidth||936),(m.homeOffset||0)-dx));this.invalidateCanvas();}return;}if(m.page==='files')m.fileOffset=Math.max(0,Math.min(m.scrollMax||0,m.fileOffset-dy));else m.offset=Math.max(0,Math.min(m.scrollMax||0,m.offset-dy));this.invalidateCanvas();return;}
      if(this._panel==='message'){this._panel='';this.invalidateCanvas();return;}
      if(this._panel||this.forwardPreviewVisible){this._panelOffset=Math.max(0,(this._panelOffset||0)-dy);}
      else if(p.x<(this._chatListWidth||0)&&!this.sideCollapsed){this._listOffset=Math.max(0,Math.min(this._listMax||0,(this._listOffset||0)-dy));}
      else{this._messageOffset=Math.max(0,Math.min(this._messageMax||0,(this._messageOffset||0)+dy));this.msgAtBottom=this._messageOffset<8;}
      this.invalidateCanvas();
    },
    touchEnd(e){if(this.keyboardTouchEvent('end',e)){this._inputEnds=(this._inputEnds||0)+1;return;}this._inputEnds=(this._inputEnds||0)+1;this.cancelLongPress();this.cancelNavHold();this._backBubble=null;this.invalidateCanvas();if(this._pressed){this._pressed.release=Date.now();this.invalidateCanvas();}const t=this._touch,p=this.point(e)||t;this._touch=null;
      if(t&&(t.owner!==this.inputOwner()||this._sceneOwner!=null&&this._sceneOwner!==t.owner))return;
      if(t&&this._workspace==='player'&&this._appPages.biliFeed&&t.y>=64&&t.y<=744&&t.moved&&!t.held){if(p&&Math.abs(p.y-t.y)>=52&&Math.abs(p.y-t.y)>Math.abs(p.x-t.x)*1.4)this._appPages.biliFeed.move(p.y<t.y?1:-1);return;}
      if(t&&t.edge){if(!t.held){const commit=!!p&&this.homeGesture(t,p);if(t.navStarted)this.finishNavigationMotion(commit);if(t.holdReady&&commit){this.openTasks();return;}if(commit&&!t.desktopEdge)this.gestureHome();}return;}
      if(t&&t.back&&t.moved){const commit=!!p&&t.backActive&&p.x-t.x>=56&&p.x-t.x>Math.abs(p.y-t.y)*1.5;if(commit)this.gestureBack();return;}
      if(t&&t.photoSwipe&&this._loli.storage.photo){if(Math.abs(p.x-t.x)>40)this._loli.storage.nextPhoto(p.x<t.x?1:-1);return;}
      if(t&&t.slider){this.commitControlSlider(t.slider);return;}
      if(t&&t.homeSwipe&&this._loli){const m=this._loli,w=m.homeWidth||936;let page=Math.round(m.homeOffset/w);if(Math.abs(p.x-t.x)>w*.12)page=m.homePage+(p.x<t.x?1:-1);m.homePage=Math.max(0,Math.min((m.homePages||1)-1,page));if(m.motion===false)m.homeOffset=m.homePage*w;else this._homeTween={from:m.homeOffset,to:m.homePage*w,start:Date.now()};this.invalidateCanvas();return;}
      if(t&&t.moved&&!t.edge&&!t.pull&&!t.held&&!this._controlOpen&&Date.now()-t.lastAt<100){const target=this._overview?'tasks':this._workspace==='port'?'port':'';if(target)this._kinetic={target,velocity:target==='tasks'?(this._loli.orientation==='portrait'?-t.vy:-t.vx):(this._appPages.get()._labReverse?t.vy:-t.vy),at:Date.now()};}
      if(!t||!p||t.moved||t.held||!this._scene)return;const hit=this._scene.at(p.x,p.y),start=t.hit;if(start&&hit&&t.hitKey!==null&&t.hitKey===this.inputHitKey(hit))this.dispatch(start,Date.now()-t.time>=450);
    },
    touchCancel(){this.keyboardTouchEvent('cancel');const t=this._touch;if(t&&t.navStarted)this.finishNavigationMotion(false);this.cancelLongPress();this.cancelNavHold();this._backBubble=null;if(t&&t.slider)this._controls[t.slider.payload.key]=t.sliderStart;if(t&&t.homeSwipe&&this._loli)this._loli.homeOffset=(this._loli.homePage||0)*(this._loli.homeWidth||936);this._touch=null;this._pressed=null;this.invalidateCanvas();},
    async dispatchLoli(action,p){
      const m=this._loli;if(!m||(!m.unlocked&&action!=='loliCalc'))return;
      if(action==='loliPage'){if(m.page==='system'&&this._systemSettings)this._systemSettings.pause();if(this._appPages)this._appPages.pause();this._workspace='loli';m.openPage(p);}
      else if(action==='loliUpdate'){if(m.updater.status==='ready')await m.updater.install();else await m.updater.check(true);}
      else if(action==='loliAutoUpdate'){m.updater.toggle();}
      else if(action==='loliRefresh')await m.refresh();
      else if(action==='loliApp'){
        if(p.id!=='gallery'&&m.storage){m.storage.stopScan();m.storage.stopThumbs();}
        if(p.id==='gallery'){if(this._appPages)this._appPages.pause();this._workspace='loli';m.openPage('gallery');return;}
        if(this._appPages&&PORTS.includes(p.id)){if(await this._appPages.open(p.id))this._workspace='port';return;}
        if(this._appPages)this._appPages.pause();
        if(p.local){if(p.id==='qq'){this._workspace='qq';this._motion.reset();}else m.openPage(p.id==='calculator'?'calculator':p.id);}
        else{if(p.tier&&m.member)await m.member.refresh(true);const route=routeFor(m,p);if(route){this._tasks.remember({id:'external:'+p.id,title:p.name,icon:p.icon,external:true,app:{...p}});$falcon.navTo(route,{});}else this.toast('应用未安装或会员状态尚未确认');}
      }
      else if(action==='loliChat'){this._qqMobileChat=true;this._workspace='qq';this._motion.reset();this.selectChat({id:p.id,type:p.type||'private',name:p.name||p.id});}
      else if(action==='loliHost'||action==='loliAccount'){
        if(!m.installed('8001687764241341')){this.toast('请先安装原 LoliAPP');return;}
        const route=action==='loliAccount'?'tools_settings':p;
        if(['tools_settings','tools_files'].includes(route))$falcon.navTo('falcon://8001687764241341/'+route,{});
      }
      else if(action==='loliSearch'){const value=await openHostKeyboard(m.query);if(value!=null){m.query=String(value);m.page='desktop';m.homePage=0;m.homeOffset=0;m.offset=0;}}
      else if(action==='loliClearSearch'){m.query='';m.offset=0;}
      else if(action==='loliFileSearch'){const value=await openHostKeyboard(m.fileQuery||'');if(value!=null){m.fileQuery=String(value);m.fileOffset=0;}}
      else if(action==='loliCalc'){if(m.key(p)==='unlocked'){this._pressed=null;this._motion.reset();refreshHostSession();m.refresh();this.connectWS();}}
      else if(action==='loliSystemOpen'||action==='loliSystemTab'){
        this._workspace='loli';m.openPage('system');this._systemSettings.tab=p||'wifi';this._systemSettings.offset=0;this._systemSettings.selected=null;await this.refreshSystemSettings();
      }
      else if(action==='loliSystemRefresh')await this.refreshSystemSettings();
      else if(action==='loliSystemScan')await this._systemSettings.scan();
      else if(action==='loliSystemPage'){const c=this._systemSettings,list=c.tab==='wifi'?c.networks:c.devices;c.offset=Math.max(0,Math.min(Math.max(0,list.length-1),(c.offset||0)+p));}
      else if(action==='loliBluetoothPower')await this._systemSettings.power();
      else if(action==='loliBluetoothSelect'){this._systemSettings.selected=p;await this._systemSettings.refresh();}
      else if(action==='loliBluetoothDeselect')this._systemSettings.selected=null;
      else if(action==='loliBluetoothDevice')await this._systemSettings.device(p);
      else if(action==='loliWifiMenu')this._systemSettings.selected=this._systemSettings.selected?null:{ssid:this._systemSettings.status.ssid};
      else if(action==='loliWifiManage')await this._systemSettings.wifiManage(p);
      else if(action==='loliWifiConnect'){
        if(this._systemSettings.busy||p.ssid===this._systemSettings.status.ssid)return;
        if(/WEP|EAP/.test(p.flags)){this.toast('暂不支持此网络的认证方式');return;}
        const password=/WPA/.test(p.flags)?await openHostKeyboard('',{placeholder:'输入 '+p.ssid+' 的密码'}):'';
        if(password===null||password===undefined||m.page!=='system'||this._systemSettings.tab!=='wifi')return;
        try{await this._systemSettings.connect(p,String(password));}catch(e){this.toast(e.message);}
      }
      else if(action==='loliSystemBrightness'){m.brightness=Math.max(.25,Math.min(1,(m.brightness||1)+p));m.save();}
      else if(action==='loliSystemVolume'){
        try{const current=await this._systemVolume.read();this._systemVolume.write(Math.max(0,Math.min(1,current.value+p)));this._systemLevel=(await this._systemVolume.read()).value;}catch(e){this.toast('音量调节失败');}
      }
      else if(action==='loliSettingsTab'){m.settingsTab=p;}
      else if(action==='loliOrientation'){m.orientation=m.orientation==='portrait'?'landscape':'portrait';m.homeOffset=0;m.homePage=0;this._homeTween=null;m.save();m.openPage('desktop');this._motion.reset();this.animateCanvas();}
      else if(action==='loliFont'){m.setTypeface(p);}
      else if(action==='loliAccent'){m.setTheme(p);}
      else if(action==='loliSecret'){const value=await openHostKeyboard('',{inputMode:'number',placeholder:'输入 1–12 位数字口令'});if(value!==null&&value!==undefined){if(m.setSecret(String(value)))this.toast('入口口令已更新');else this.toast('口令需为 1–12 位数字');}}
      else if(action==='loliLock'){this.dropTaskSnapshot('*');if(this._appPages){this._appPages.destroy();this._appPages=new AppPages(this,bridgeModule);}this._tasks.clear();this._overview=false;m.lock();this._workspace='loli';this._pressed=null;this._toast='';this._motion.reset();this.disconnectWS(false);}
      else if(action==='loliFile')m.selectFile(p);
      else if(action==='loliParent')m.loadFiles(m.path.replace(/\/[^/]+\/?$/,'')||'/');
      else if(action==='loliFilesRefresh')m.loadFiles();
      else if(action==='loliClose'){m.dialog='';m.previewTitle='';m.preview='';}
      else if(action==='loliPreview'){if(m.storage&&m.selection&&/\.(png|jpe?g)$/i.test(m.selection.name))m.storage.openPhoto({...m.selection,path:m.storage.path()});else if(!m.previewFile())this.toast('此类型或大小暂不支持预览');}
      else if(action==='loliOpenFile'){
        if(m.installed('8001687764241341'))$falcon.navTo('falcon://8001687764241341/tools_files',{path:m.path});else this.toast('请先安装原 LoliAPP');
      }
      else if(action==='loliNote'){const value=await openHostKeyboard(m.note);if(value!=null){m.note=String(value);m.save();}}
      else if(action==='loliMotion'){m.motion=!m.motion;m.save();this._motion.reset();if(this._navigationMotion)this._navigationMotion.reset();}
    },
    async dispatchStorage(a,p){
      const m=this._loli,b=m.storage;if(b.busy)return;
      if(a==='storageBack'){if(b.photo)b.photo=null;else if(m.page==='files'&&m.path!=='/userdisk')m.loadFiles(m.path.replace(/\/[^/]+\/?$/,'')||'/userdisk');else this.gestureHome();}
      else if(a==='storagePath')m.loadFiles(p);
      else if(a==='storageOpen'){b.textOffset=0;if(p.isDir||p.is_dir)m.selectFile(p);else if(/\.(png|jpe?g)$/i.test(p.name))b.openPhoto({...p,path:b.path(p)});else{m.selection=p;if(!m.previewFile())m.dialog='file';}}
      else if(a==='storageMenu'){m.selection=p;b.textOffset=0;m.dialog='file';}
      else if(a==='storageFilter'){const kinds=['all','image','music','text','package','folder'];b.filter=kinds[(kinds.indexOf(b.filter)+1)%kinds.length];m.fileOffset=0;}
      else if(a==='storageSort'){b.sort=b.sort==='name'?'date':b.sort==='date'?'size':'name';m.fileOffset=0;}
      else if(a==='storageHidden')b.hidden=!b.hidden;
      else if(a==='storageMkdir'){const n=await openHostKeyboard('');if(n!=null)await b.mkdir(String(n));}
      else if(a==='storageRename'){const n=await openHostKeyboard(m.selection.name);if(n!=null)await b.rename(String(n));}
      else if(a==='storageCopy'||a==='storageCut'){b.copy(a==='storageCut');this.toast(a==='storageCut'?'请选择目标文件夹并粘贴':'已复制，可进入目标文件夹粘贴');}
      else if(a==='storagePaste')await b.paste();
      else if(a==='storageRecycle')await b.recycle();
      else if(a==='storageTrash'){b.textOffset=0;m.dialog='trash';}
      else if(a==='storageRestore')await b.restore(p);
      else if(a==='storageInstall'){await b.install();this.toast('安装成功');}
      else if(a==='storageScan'){b.stopScan();b.scan();}
      else if(a==='storageAlbum'){b.album=p;b.galleryOffset=0;}
      else if(a==='storagePhoto')b.openPhoto(p);
      else if(a==='storagePhotoClose')b.photo=null;
      else if(a==='storagePrevious')b.nextPhoto(-1);
      else if(a==='storageNext')b.nextPhoto(1);
      else if(a==='storageZoom'){b.zoom=b.zoom===1?2:1;b.panX=0;b.panY=0;}
      b.changed();
    },
    async dispatch(hit,long){
      const a=hit.action,p=hit.payload;this._kinetic=null;if(a!=='noop')this._exitBackAt=null;
      if(this._loli&&!this._loli.unlocked&&a!=='loliCalc')return;
      const navigation=['loliPage','loliApp','loliChat','home'].includes(a);if(navigation)this.rememberCurrentTask();
      try{
        if(a.startsWith('qqMobile'))await qqMobileAction(this,a,p);
        else if(a==='portAction')await this._appPages.action(p,long);
        else if(a==='controlOpen')this.openControl();
        else if(a==='controlClose')this.closeControl();
        else if(a==='controlSlider'){}
        else if(a==='controlOrientation'){this.closeControl();this._overview=false;await this.dispatchLoli('loliOrientation');}
        else if(a==='controlSettings'){this.closeControl();this._overview=false;await this.dispatchLoli('loliPage','settings');}
        else if(a==='controlHost'){this.closeControl();this._overview=false;await this.dispatchLoli('loliSystemOpen','wifi');}
        else if(a==='controlBluetooth'){this.closeControl();await this.dispatchLoli('loliSystemOpen','bluetooth');}
        else if(a==='controlCapture'){await this.captureScreen();}
        else if(a==='controlHome'){this.closeControl();this._overview=false;await this.dispatchLoli('loliPage','desktop');}
        else if(a==='controlMusic'){const app=this._loli.available().find(x=>x.id==='music');if(app){this.closeControl();this._overview=false;await this.dispatchLoli('loliApp',app);}else this.toast('当前账户尚未开通音乐权益');}
        else if(a==='tasksOpen')this.openTasks();
        else if(a==='tasksClose'){this._overview=false;this.animateCanvas();}
        else if(a==='tasksHome'){if(this._appPages)this._appPages.pause();this._overview=false;this._workspace='loli';this._loli.openPage('desktop');this.animateCanvas();}
        else if(a==='tasksClear'){this.dropTaskSnapshot('*');if(this._appPages){this._appPages.destroy();this._appPages=new AppPages(this,bridgeModule);}this._tasks.clear();this._workspace='loli';this._loli.openPage('desktop');this.invalidateCanvas();}
        else if(a==='taskRemove'){this.dropTaskSnapshot(p);if(this._appPages)this._appPages.close(p);if(this._workspace==='port'&&!this._appPages.active){this._workspace='loli';this._loli.openPage('desktop');}this._tasks.remove(p);this.invalidateCanvas();}
        else if(a==='taskSelect')await this.selectTask(p);
        else if(a.indexOf('loli')===0){await this.dispatchLoli(a,p);}
        else if(a==='home'){this._workspace='loli';this._motion.reset();this._loli.openPage('desktop');this._loli.refresh();}
        else if(a.indexOf('storage')===0)await this.dispatchStorage(a,p);
        else if(a==='tab'){this.activeTab=p;this._listOffset=0;}
        else if(a==='qqUnsupported')this.toast(p);
        else if(a==='qqEssence'){if(!this.currentChat||this.currentChat.type!=='group')this.toast('群聊中才有精华消息');else{this._panel='qqEssence';this.loadGroupEssence();}}
        else if(a==='qqActivity')this._panel='qqActivity';
        else if(a==='qqQzoneEdit'){const value=await openHostKeyboard(this.qzoneContent||'');if(value!=null)this.qzoneContent=String(value);}
        else if(a==='qqQzonePublish')this.publishQzonePost();
        else if(long&&a==='chat')await qqMobileAction(this,'qqMobileChatMenu',p);
        else if(a==='chat'){this._qqMobileChat=true;this.selectChat(p);this._messageOffset=0;}
        else if(a==='settings')this.openSettings();
        else if(a==='refreshLists'){this.wsSend({action:'get_friend_list',echo:'e_friends'});this.wsSend({action:'get_group_list',echo:'e_groups'});}
        else if(a==='profile'){this.showSettings=false;this._panel='profile';}
        else if(a==='collapse')this.sideCollapsed=!this.sideCollapsed;
        else if(a==='search'){const v=await openHostKeyboard(this.searchText||'');if(v!=null){this.searchText=v;this._listOffset=0;}}
        else if(a==='compose'){if(!this.currentChat){this.toast('请先选择会话');return;}const v=await openHostKeyboard(this._draft||'');if(v!=null){this._draft=String(v);saveDraft(this);}}
        else if(a==='send'){if(!this.currentChat){this.toast('请先选择会话');return;}if(!this._draft&&!this.pendingImages.length){this.toast('请先输入消息');return;}if(!this.qqConnectionReady){this.toast(this.connectionLabel||'QQ 尚未就绪，草稿已保留');return;}const text=this._draft;if(this.sendWithImages(text)){this._draft='';saveDraft(this);this._messageOffset=0;}}
        else if(a==='gallery'){const owner=this.currentChat&&{...this.currentChat};await this.openGallery();if(owner&&String(owner.id)===String(this.currentChat?.id)&&owner.type===this.currentChat?.type)saveDraft(this);}
        else if(a==='history'){if(this.currentChat)this.retryMessageHistory();else this.toast('请先选择会话');}
        else if(a==='chatInfo')this.openChatSettings();
        else if(a==='bottom'){this._scrollTween={from:this._messageOffset||0,start:Date.now()};}
        else if(a==='closeModal'){this._qqSearchGeneration=(this._qqSearchGeneration||0)+1;if(this._qqRecording){this.toast('请先停止或取消录音');return;}if(this._panel==='qqFaces')this.closeMemePicker();this._panel='';this.showSettings=false;this.showChatSettings=false;this.viewerVisible=false;this.forwardPreviewVisible=false;this._panelOffset=0;}
        else if(a==='editEndpoint')this.editDirectEndpoint();
        else if(a==='editToken')this.editDirectToken();
        else if(a==='saveConfig')await this.saveDirectConfig();
        else if(a==='reconnect'){this.wsManualStop=false;this.applyOwnServerConnection();this.connectWS();}
        else if(a==='copyChat')await copyHostText(String(this.currentChat&&this.currentChat.id||''));
        else if(a==='retry')this.retrySendMessage(p);
        else if(this._qqSelecting&&['message','part','image'].includes(a))await qqMobileAction(this,'qqMobileToggleSelected',a==='message'?p:p.m);
        else if(long&&['message','part','image'].includes(a)){this.openMessageIsland(a==='message'?p:p.m);}
        else if(a==='message'){}
        else if(a==='closeIsland'){this._panel='';}
        else if(a==='copyMessage'){await copyHostText(this.selectedMsg.text||'');this._panel='';this.toast('已复制');}
        else if(a==='reply'){if(!this.selectedMsg?.msgId){this.toast('此消息尚无可引用的编号');return;}this._draft='[CQ:reply,id='+this.selectedMsg.msgId+']'+(this._draft||'');saveDraft(this);this._panel='';}
        else if(a==='expand'){this._qqFullMessage=this.selectedMsg;this._panel='qqFullText';this._panelOffset=0;}
        else if(a==='image'){let src=this.imageViewerSrc(p.p,p.m,p.pi);this.viewerImageUrl=src||p.p.src||'';this.viewerVisible=true;}
        else if(a==='part'){if(p.p.type==='record')this.toggleRecordPartPlayback(p.p);else if(p.p.type==='forward')this.openForwardViewer(p.p);else if(p.p.type==='file'){this._qqFilePart=p.p;this._panel='qqFile';this._panelOffset=0;}else if(p.p.type==='video')this.openVideoPart(p.p,p.m,p.pi);else if(p.p.type==='reply')await qqMobileAction(this,'qqMobileReplySource',p.p);else if(p.p.type!=='text'&&p.p.type!=='at'&&p.p.type!=='face'){this.openMessageIsland(p.m);}}
        else if(a==='searchMessages'){this.showChatSettings=false;this._panel='searchMessages';this._panelOffset=0;await qqMobileAction(this,'qqMobileSearch');}
        else if(a==='editMessageQuery'){const q=await openHostKeyboard(this._messageQuery||'');if(q!=null){this._messageQuery=q;await qqMobileAction(this,'qqMobileSearch');}}
      }catch(e){this.toast('操作失败：'+String(e.message||e).slice(0,70));}
      if(navigation&&!(a==='loliApp'&&!p.local&&this._workspace!=='port')&&!this._hidden)this.rememberCurrentTask();
      if(this._alive&&!this._hidden)this.invalidateCanvas();
    }
  }
};
</script>
<style>
.screen{background-color:#151515;}
.inputSurface{position:absolute;left:0px;top:0px;font-size:1px;color:#151515;background-color:#151515;}
.error{position:absolute;left:80px;top:95px;width:776px;height:90px;background-color:#303030;border-radius:12px;align-items:center;justify-content:center;}
.errorText{font-size:20px;color:#eeeeee;}
</style>

import assert from 'node:assert/strict';
import {AppPages} from '../ui/src/applications/legacy/manager.js';
import {nativePlayerScene} from '../ui/src/system/native-player.js';
import {videoHoleStyle} from '../ui/src/components/video-hole.js';
import {AppServices} from '../ui/src/system/services/app-services.js';
let plays=[],interrupts=0,stoppedVoice=0;
const video={play(...args){plays.push(args);return true;},pause(){},resume(){},stop(){},release(){}};
const host={canvasWidth:966,canvasHeight:260,_workspace:'port',_loli:{orientation:'portrait'},invalidateCanvas(){},toast(t){this.message=t;},_media:{interrupt(){interrupts++;}},stopRecordPlayback(){stoppedVoice++;}};
const manager=host._appPages=new AppPages(host,{Video:video});
for(const orientation of ['portrait','landscape']){
 host._loli.orientation=orientation;host._workspace='port';manager.openVideo('/userdisk/test.mp4','Test');
 const args=plays.at(-1);assert.equal(args[6],orientation==='portrait'?180:270);
 assert.equal(manager.nativePlayer.portrait,orientation==='portrait');assert.equal(manager.nativePlayer.returnWorkspace,'port');
 const [x,y,w,h]=args.slice(1,5);assert.ok(x>=0&&y>=0&&x+w<=host.canvasHeight&&y+h<=host.canvasWidth);
 manager.closeVideo();assert.equal(host._workspace,'port');
}
assert.equal(interrupts,2);assert.equal(stoppedVoice,2);
for(const flag of ['_qqRecording','_qqRecordStarting','_hidden']){
 host[flag]=true;manager.openVideo('/userdisk/test.mp4','Blocked');host[flag]=false;
 assert.equal(plays.length,2);assert.equal(interrupts,2);assert.equal(host._workspace,'port');
}
// Camera and video cannot retain ownership of the same DRM plane.
host._loli.orientation='portrait';host.rememberCurrentTask=()=>{};manager.openVideo('/userdisk/test.mp4','Test');
const events=[];const camera={available:()=>true,startPreview(){events.push('camera');assert.equal(manager.nativePlayer.active,false);},state:()=>({preview:true}),release(){}};
const services=new AppServices(host,{},camera);const request=services.capture();assert.deepEqual(events,['camera']);assert.equal(host._workspace,'camera');services.cancel();assert.equal((await request).status,'cancelled');assert.equal(host._workspace,'port','return must not restore a released player workspace');
host._qqRecording=true;assert.equal((await services.capture()).status,'error');assert.equal(events.length,1);host._qqRecording=false;
const closeVideo=manager.closeVideo;manager.nativePlayer.active=true;manager.closeVideo=()=>{throw Error('release failed');};
assert.deepEqual(await services.capture(),{status:'error',error:'release failed'});assert.equal(services.pending,null);assert.equal(host._workspace,'port');assert.equal(events.length,1);
manager.closeVideo=closeVideo;manager.nativePlayer.active=false;
const playback=[];
Object.assign(video,{pause(){playback.push('pause');},getInfo:()=>({position:0,duration:120000}),getState:()=>({}),seek(value){playback.push(value);}});
host._loli.orientation='landscape';manager.openVideo('/userdisk/test.mp4','Test');
manager.nativePlayer.position=18000;manager.nativePlayer.paused=true;
manager.rotateVideo(true);manager.nativePlayer.tick(Date.now());
const portraitScene=nativePlayerScene(manager.nativePlayer);
assert.equal(portraitScene.portrait,true);assert.equal(host._workspace,'player');assert.equal(plays.at(-1)[6],180);
const {left,top,width,height}=videoHoleStyle(portraitScene,host.canvasWidth,host.canvasHeight);
const px=parseInt(left),py=parseInt(top),pw=parseInt(width),ph=parseInt(height);
assert.deepEqual(plays.at(-1).slice(1,5),[py,host.canvasWidth-px-pw,ph,pw]);
assert.deepEqual(playback,[18000,'pause']);assert.equal(manager.nativePlayer.paused,true);
manager.closeVideo();
services.destroy();manager.destroy();
console.log('PASS embedded portrait/landscape video routing, microphone/audio focus, hidden-start guards and camera hardware-plane handoff');

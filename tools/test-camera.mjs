import assert from 'node:assert/strict';
import {LocalCamera} from '../ui/src/system/services/camera.js';
import {AppServices} from '../ui/src/system/services/app-services.js';
import {registerLocalServices,openHostTool} from '../ui/src/system/services/loli-host.js';
const delay=ms=>new Promise(resolve=>setTimeout(resolve,ms));
function native(){return {value:{preview:true},releases:0,available:()=>true,startPreview(rect){this.rect=rect;this.value={preview:true};},stopPreview(){this.value={preview:false};},capture(){this.value={capturing:true};this.captures=(this.captures||0)+1;},state(){return this.value;},release(){this.releases++;}};}
for(const portrait of [false,true])for(const [width,height] of [[936,280],[966,260]]){
 const n=native();let result;const c=new LocalCamera(n,x=>result=x,()=>{},portrait,width,height);assert.equal(c.phase,'preview');assert.ok(n.rect.x>=0&&n.rect.y>=0&&n.rect.x+n.rect.w<=height&&n.rect.y+n.rect.h<=width);assert.equal(c.scene().commands.filter(x=>x.kind==='videoHole').length,1);
 c.action('capture');c.action('capture');assert.equal(c.phase,'stopping');assert.ok(!c.scene().commands.some(x=>x.kind==='videoHole'));await delay(160);assert.equal(c.phase,'capturing');assert.equal(n.captures,1);n.value={captureDone:true,captureOk:true,path:'/userdisk/Pictures/LoliFrameLab/test.jpg'};await delay(160);assert.equal(c.phase,'result');assert.ok(c.scene().commands.some(x=>x.kind==='image'));c.action('use');assert.equal(result.status,'selected');c.action('cancel');assert.equal(result.status,'selected');assert.equal(n.releases,1);
}
const rotatingNative=native(),rotating=new LocalCamera(rotatingNative,()=>{},()=>{},false,966,260);
rotating.setPortrait(true);assert.equal(rotating.phase,'rotating');assert.equal(rotating.scene().portrait,true);
assert.ok(!rotating.scene().commands.some(x=>x.kind==='videoHole'),'Old preview must not remain exposed');
await delay(160);assert.equal(rotating.phase,'preview');assert.equal(rotatingNative.rect.rotation,180);rotating.back();
const missing=new LocalCamera(null,()=>{},()=>{},false,936,280);assert.equal(missing.phase,'error');assert.match(missing.error,/不可用/);missing.back();
const brokenNative=native(),broken=new LocalCamera(brokenNative,()=>{},()=>{},false,936,280);brokenNative.value={previewExited:true};await delay(160);assert.equal(broken.phase,'error');assert.equal(brokenNative.releases,1);broken.action('retry');assert.equal(broken.phase,'preview');broken.back();
const failedNative=native(),failed=new LocalCamera(failedNative,()=>{},()=>{},false,936,280);failed.action('capture');await delay(160);failedNative.value={captureDone:true,captureOk:false,error:'磁盘已满'};await delay(160);assert.equal(failed.phase,'error');assert.equal(failed.error,'磁盘已满');failed.back();
const n=native(),host={canvasWidth:966,canvasHeight:260,_workspace:'qq',_loli:{orientation:'portrait',session:{cookie:'a'}},rememberCurrentTask(){},invalidateCanvas(){},_appPages:{syncVideoCover(){}}},services=new AppServices(host,{},n);registerLocalServices(services);
const result=openHostTool('camera');assert.equal(host._workspace,'camera');assert.equal((await services.pick('image')).status,'error');host._loli.session.cookie='b';services.camera.path='/userdisk/test.jpg';services.camera.phase='result';services.camera.action('use');assert.equal(await result,null);assert.equal(host._workspace,'qq');
const cancelled=services.capture();const old=services.camera;services.destroy();assert.equal((await cancelled).status,'cancelled');assert.equal(old.closed,true);await delay(160);assert.equal(services.pending,null);assert.equal((await services.capture()).status,'error');registerLocalServices(null);
console.log('PASS local camera sizing, state transitions, capture once, results, errors, retry, cancellation, identity, teardown and no host fallback');

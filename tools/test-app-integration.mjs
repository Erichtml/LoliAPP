import assert from 'node:assert/strict';
import {mkdirSync,writeFileSync} from 'node:fs';
import {Scene} from '../ui/src/components/scene.js';
import {toast} from '../ui/src/components/feedback.js';
import {portScene} from '../ui/src/applications/legacy/view.js';
import {AppPages} from '../ui/src/applications/legacy/manager.js';
const dir='out/app-integration';mkdirSync(dir,{recursive:true});
for(const portrait of [false,true]){
 const scene=new Scene(portrait?280:936,portrait?936:280);scene.portrait=portrait;scene.hit(0,0,scene.w,scene.h,'underlying');toast(scene,'设置已保存，下次打开时生效');
 assert.equal(scene.at(4,4).action,'underlying','Toast must not lock the whole screen');
 const hit=scene.hits.at(-1);assert.equal(scene.at(hit.x+1,hit.y+1).action,'noop');
 for(const id of ['tools','camera','gallery','timetable']){
  const p={data:{days:7,periods:Array(30).fill({}),grid:Array.from({length:30},()=>['语文','数学','英语'])},_labOffset:10000};
  const host={_loli:{orientation:portrait?'portrait':'landscape'},_appPages:{active:id,get:()=>p,allowed:()=>true},canvasImage:()=>''};
  const s=portScene(host);assert.equal(s.w,scene.w);assert.equal(s.h,scene.h);
  for(const h of s.hits)assert.ok(h.x>=0&&h.y>=0&&h.x+h.w<=s.w+.01&&h.y+h.h<=s.h+.01,id+' hit outside viewport');
  writeFileSync(dir+'/'+id+'-'+(portrait?'portrait':'landscape')+'.json',s.serialize());
 }
}
for(const portrait of [false,true]){
 const p={_labOpening:true,videos:[]};const host={_loli:{orientation:portrait?'portrait':'landscape'},_appPages:{active:'bilibili',get:()=>p,allowed:()=>true}};
 const s=portScene(host);assert.ok(s.hits.some(h=>h.payload?.method==='mobileHome'),'Loading must retain an exit');
}
const bridge={Dbase:{read:()=>null,write(){}},Fetch:{},Shell:{}};
let homes=0;const host={_loli:{session:null,orientation:'portrait'},canvasWidth:936,canvasHeight:280,canvasImage:()=>'',invalidateCanvas(){},toast(){},dispatchLoli(){homes++;}};
const manager=host._appPages=new AppPages(host,bridge);await manager.open('rccws');
assert.ok(manager.get()._labBootError);assert.ok(!manager.get()._labRunning);
const failed=portScene(host);assert.ok(failed.hits.some(h=>h.payload?.method==='retryBoot'));
writeFileSync(dir+'/startup-error.json',failed.serialize());
await manager.action({method:'mobileHome'});assert.equal(homes,1);
const broken=manager.get();host._featureCores={CCCore:{invoke:op=>op==='version'?1:[]}};
await manager.action({method:'retryBoot'});assert.notEqual(manager.get(),broken);assert.equal(manager.get()._labBootError,'');assert.equal(manager.get()._labRunning,true);
manager.allowed=()=>false;await manager.action({method:'mobileHome'});assert.equal(homes,2,'Lost membership cannot trap users inside an app');
manager.destroy();console.log('PASS toast input boundaries, utility layout, failed startup recovery and membership exit');

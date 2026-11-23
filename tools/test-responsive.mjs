import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {setTextMetricsProvider} from '../ui/src/components/text-layout.js';
import {Scene} from '../ui/src/components/scene.js';
import {portraitKeyboardOverlay} from '../ui/src/components/keyboard-view.js';
import {gestureBar} from '../ui/src/components/shell/tasks-view.js';
import {LoliModel} from '../ui/src/system/model.js';
import {loliScene} from '../ui/src/components/shell/view.js';
const source=readFileSync(new URL('../ui/src/pages/index.vue',import.meta.url),'utf8').split('<script>')[1].split('</script>')[0].replace(/^import .*;$/gm,'').replace('export default','return');
let started,configReads=0;let config={width:936,height:280};
const page=new Function('OriginalQQ','setTextMetricsProvider','display',source)({},setTextMetricsProvider, {textMetrics(){return null;},start(w,h){started=[w,h];},config(){configReads++;return config;}});
assert.deepEqual([page.data().canvasWidth,page.data().canvasHeight],[936,280],'Canvas must be created at cfg size, never host default 300px');configReads=0;
const cfgView={...page.methods,canvasWidth:0,canvasHeight:0,cancelLongPress(){}};
assert.equal(cfgView.syncCanvasSize(),true);assert.equal(cfgView.canvasWidth,936);assert.equal(cfgView.canvasHeight,280);
for(let i=0;i<100;i++)cfgView.updateScreenSize();assert.equal(configReads,1,'Config is read once per page');
config={width:NaN,height:280};let scheduled=0;
const broken={...page.methods,canvasWidth:0,canvasHeight:0,_defer(){scheduled++;}};
broken.retryCanvas();assert.equal(scheduled,0);assert.ok(broken.canvasError.includes('配置'));assert.equal(broken.canvasWidth,0);
assert.ok(!source.includes('getScreenSize'));assert.ok(!source.includes('weex.requireModule'));
const v={...page.methods,canvasWidth:936,canvasHeight:280,screenWidth:960,screenHeight:300,updateScreenSize(){},cancelLongPress(){},_motion:{reset(){}}};
assert.equal(v.syncCanvasSize(),true);assert.equal(v.syncCanvasSize(),false);
v._scene=new Scene(936,280);assert.ok(Math.abs(v.point({changedTouches:[{pageX:480,pageY:150}]}).x-468)<1e-9);assert.ok(Math.abs(v.point({changedTouches:[{pageX:480,pageY:150}]}).y-140)<1e-9,'touch conversion shares the centered uniform viewport');
v.screenWidth=NaN;assert.equal(v.syncCanvasSize(),false);assert.equal(v.canvasWidth,960);
// A drifting host report must not cause repeated native restarts or buffers.
for(let i=0;i<1000;i++){v.screenWidth=936+i%20;v.screenHeight=266+i%10;assert.equal(v.syncCanvasSize(),false);}
assert.equal(v.canvasWidth,960);assert.equal(v.canvasHeight,300);
assert.ok(!source.includes('getComponentRect'));
assert.ok(!source.includes('_sizeCheckedAt'));
// Native startup must work without a Canvas element, context, or pixel buffer.
const setup={...page.methods,canvasWidth:960,canvasHeight:300,paint(){},_attempt:0};
setup.setupCanvas();assert.deepEqual(started,[960,300]);assert.equal(setup._pixels,undefined);assert.equal(setup._canvasReady,true);
assert.ok(!source.includes('getImageData'));assert.ok(!source.includes('putImageData'));assert.ok(!source.includes('createCanvasContext'));
const m=new LoliModel(null,async()=>({}),()=>{});
for(const [w,h] of [[936,280],[960,280],[960,300],[854,240],[1280,400],[966,260]]){
 v.canvasWidth=w;v.canvasHeight=h;
 for(const unlocked of [false,true]){
  m.unlocked=unlocked;
  for(const route of ['calculator','desktop','settings','files','notes']){
   m.page=route;const scene=loliScene({_loli:m,chatList:[]});
   if(!unlocked){const bottoms=scene.hits.filter(x=>x.action==='loliCalc').map(x=>x.y+x.h);assert.equal(Math.max(...bottoms),264,'Calculator uses full logical height before target-size scaling');}
   const commands=JSON.parse(scene.serialize(w,h)),vp=scene.viewport(w,h),shapeScene=new Scene(936,280);shapeScene.rect(100,40,80,80,'#fff');const shape=JSON.parse(shapeScene.serialize(w,h))[0];
   if(scene.w===936&&scene.h===280){assert.ok(Math.abs(vp.scale-Math.min(w/936,h/280))<1e-9);assert.ok(Math.abs(shape.w-shape.h)<=1,'uniform scaling preserves square geometry within pixel rounding');}
   for(let ci=0;ci<commands.length;ci++){const c=commands[ci],original=scene.commands[ci];assert.ok([c.x,c.y,c.w,c.h].every(Number.isFinite));if(c.kind==='svg'&&original.w===original.h)assert.ok(Math.abs(c.w-c.h)<=1,'icon must remain square');if(original.w===original.h&&original.kind==='rect')assert.ok(Math.abs(c.w-c.h)<=1,'square controls must retain their aspect ratio');}
   for(const hit of scene.hits){v._scene=scene;const p=v.point({touches:[{x:vp.offsetX+(hit.x+hit.w/2)*vp.scale,y:vp.offsetY+(hit.y+hit.h/2)*vp.scale}]});assert.equal(scene.at(p.x,p.y),scene.at(hit.x+hit.w/2,hit.y+hit.h/2),'touch and visual coordinates agree');}
   if(unlocked&&route==='desktop'){
    const layout=JSON.parse(scene.serialize(w,h));
    assert.ok(scene.hits.filter(x=>x.action==='loliApp').every(x=>x.y>=0&&x.y+x.h<=scene.h),'desktop app hit regions stay inside viewport');
    assert.ok(scene.hits.filter(x=>x.action==='loliPage'&&x.payload==='settings').every(x=>x.y>=0&&x.y+x.h<=scene.h),'desktop dock stays inside viewport');
    assert.ok(layout.every(c=>c.x>=0&&c.y>=0&&c.x+c.w<=w&&c.y+c.h<=h),'fitted desktop commands stay in viewport');
   }
  }
 }
}
const s=new Scene(936,280);s.withClip([10,10,100,50],()=>s.text('中文 ABC +',10,10,100,50,16));const before=s.serialize();const fitted=JSON.parse(s.serialize(966,260));assert.equal(s.serialize(),before,'resizing must not mutate animation source');assert.equal(s.viewport(966,260).scale,260/280);assert.ok(fitted.every(c=>c.w>=0&&c.h>=0));
const icons=new Scene(936,280);icons.image('asset://desktop/qq2.png',40,40,48,48,12);icons.icon('settings',100,40,48);const scaledIcons=JSON.parse(icons.serialize(966,260));assert.equal(scaledIcons[0].w,scaledIcons[0].h,'bitmap app icons stay square');assert.equal(scaledIcons[0].w,scaledIcons[1].w,'bitmap and SVG use the same icon scale');
m.unlocked=true;m.page='calculator';m.orientation='portrait';
const calculator=loliScene({_loli:m});assert.equal(calculator.portrait,true);
const keys=calculator.hits.filter(h=>h.action==='loliCalc');
assert.equal(keys.length,m.keyRows().flat().length+1);
for(const h of keys)assert.equal(calculator.at(h.x+h.w/2,h.y+h.h/2),h);
assert.ok(keys.every(h=>h.x>=0&&h.y>=0&&h.x+h.w<=calculator.w&&h.y+h.h<=calculator.h));
m.destroy();console.log('PASS responsive geometry, square icons, touch mapping, invalid sizes and unchanged scene source');

// The screen dimensions come from cfg.json in physical orientation. Exercise
// portrait layout and actual incoming touch coordinates together.
m.orientation='portrait';m.unlocked=true;m.page='desktop';
for(const [width,height] of [[936,280],[966,260],[960,266],[940,274]]){
 v.canvasWidth=width;v.canvasHeight=height;
 const desktop=loliScene({_loli:m,chatList:[]});gestureBar(desktop);
 const keyboard=portraitKeyboardOverlay({layout:'en',portrait:true,text:'draft'},desktop);
 for(const scene of [desktop,keyboard]){
  const commands=JSON.parse(scene.serialize(height,width));
  assert.ok(commands.some(c=>c.kind==='rect'&&c.x===0&&c.y===0&&c.w===height&&c.h===width),'portrait background fills every edge');
  assert.ok(commands.every((c,i)=>!(c.kind==='svg'&&scene.commands[i].w===scene.commands[i].h)||c.w===c.h),'portrait icons keep square pixels');
  const viewport=scene.viewport(height,width);
  v._scene=scene;
  for(const hit of scene.hits){
   const x=hit.x+hit.w/2,y=hit.y+hit.h/2;
   const point=v.point({changedTouches:[{pageX:y*viewport.scaleY,pageY:height-x*viewport.scaleX}]});
   assert.equal(scene.at(point.x,point.y),scene.at(x,y),'rotated touch matches drawing');
  }
  const bottom=v.point({changedTouches:[{pageX:width-1,pageY:height/2}]});
  const top=v.point({changedTouches:[{pageX:0,pageY:height/2}]});
  assert.ok(bottom.y>scene.h-3);assert.equal(top.y,0);
 }
 const panel=JSON.parse(keyboard.serialize(height,width)).find(c=>c.kind==='rect'&&c.w===height&&c.y>0&&c.y+c.h===width);
 assert.ok(panel&&panel.y>=width*.61&&panel.y<=width*.65,'keyboard panel docks at the physical bottom');
}
console.log('PASS nearby portrait sizes fill the screen with touch, keyboard and navigation aligned');

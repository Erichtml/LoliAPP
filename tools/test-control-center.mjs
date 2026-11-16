import assert from 'node:assert/strict';
import {readFileSync,mkdirSync,writeFileSync} from 'node:fs';
import {controlScene,sliderValue} from '../ui/src/loli/control-center.js';
import {loliScene} from '../ui/src/loli/view.js';
import {tasksScene,taskMeta} from '../ui/src/loli/tasks-view.js';
import {RecentTasks,taskGesture} from '../ui/src/framework/tasks.js';
import {LoliModel,routeFor} from '../ui/src/loli/model.js';
import {qqScene} from '../ui/src/qq/view.js';
const store=new Map();const m=new LoliModel({Dbase:{read:k=>store.get(k),write:(k,v)=>store.set(k,v)}},async()=>({}),()=>{});m.unlocked=true;m.orientation='portrait';m.page='settings';m.clock='09:41';m.date='11月11日 星期三';
const v={_loli:m,_controls:{brightness:.72,volume:.4},_controlOpen:true,_controlPortrait:true,_controlSnapshot:'task://control?1'};
const dir=new URL('../out/control-center/',import.meta.url);mkdirSync(dir,{recursive:true});
function save(name,s){writeFileSync(new URL(name+'.json',dir),s.serialize());for(const h of s.hits)assert.ok(h.x>=0&&h.y>=0&&h.x+h.w<=s.w&&h.y+h.h<=s.h,name+JSON.stringify(h));}
for(const tab of ['general','appearance','account','device']){m.settingsTab=tab;save('settings-'+tab,loliScene(v));}
save('portrait',controlScene(v));v._controlPortrait=false;save('landscape',controlScene(v));v._controlPortrait=true;
for(const portrait of [false,true]){v._controlPortrait=portrait;const actions=controlScene(v).hits.map(h=>h.action);for(const action of ['controlOrientation','controlCapture','controlHome','controlSettings'])assert.ok(actions.includes(action));for(const action of ['controlMotion','controlRefresh','controlLock'])assert.ok(!actions.includes(action));}v._controlPortrait=true;
const s=controlScene(v),slider=s.hits.find(h=>h.action==='controlSlider'&&h.payload.key==='brightness');assert.equal(sliderValue(slider,{x:0,y:9999}),.25);assert.equal(sliderValue(slider,{x:0,y:-9}),1);
const tasks=new RecentTasks();for(let i=0;i<9;i++)tasks.remember({id:'notes'+i,title:'备忘录 '+i,icon:'note'});tasks.scroll(10000,true);assert.equal(tasks.portraitOffset,tasks.maxOffset(true));save('tasks',tasksScene({_loli:m,_tasks:tasks}));
// Exercise actual page gesture arbitration without native I/O.
const source=readFileSync(new URL('../ui/src/pages/index.vue',import.meta.url),'utf8').split('<script>')[1].split('</script>')[0].replace(/^import .*;$/gm,'').replace('export default','return');
const page=new Function('OriginalQQ','Frame','RecentTasks','taskGesture','taskMeta','loliScene','qqScene','setTimeout','clearTimeout','routeFor','sliderValue',source)({}, {stop(){}},RecentTasks,taskGesture,taskMeta,loliScene,qqScene,()=>1,()=>{},routeFor,sliderValue);
let opened=0,committed=0;Object.assign(v,page.methods,{_controlOpen:false,_scene:loliScene(v),_alive:true,_hidden:false,_workspace:'loli',canvasWidth:936,canvasHeight:280,_motion:{reset(){}},invalidateCanvas(){},animateCanvas(){},openControl(){opened++;this._controlOpen=true;},commitControlSlider(){committed++;}});
const e=(x,y)=>({changedTouches:[{pageX:y,pageY:280-x}]});
v.touchStart(e(180,10));v.touchMove(e(182,68));v.touchEnd(e(182,68));assert.equal(opened,1);assert.equal(m.offset,0);
v._scene=s;v._controls={brightness:.5,volume:.5};v.touchStart(e(60,460));v.touchMove(e(60,500));v.touchEnd(e(60,500));assert.equal(committed,1);assert.equal(opened,1,'Slider drag cannot trigger another pull-down');
v._overview=true;v._controlOpen=true;await v.dispatch({action:'controlSettings'});assert.equal(v._overview,false);assert.equal(m.page,'settings');assert.equal(v._controlOpen,false);
m.destroy();console.log('PASS portrait settings, control bounds, slider limits, paged tasks and pull-down gesture isolation');

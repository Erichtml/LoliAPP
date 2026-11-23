import assert from 'node:assert/strict';
import {notificationScene} from '../ui/src/components/shell/notifications-view.js';
import {NotificationCenter} from '../ui/src/system/services/notifications.js';
import {readFileSync,mkdirSync,writeFileSync} from 'node:fs';
import {controlScene,sliderValue} from '../ui/src/components/shell/control-center.js';
import {loliScene} from '../ui/src/components/shell/view.js';
import {tasksScene,taskMeta} from '../ui/src/components/shell/tasks-view.js';
import {RecentTasks,taskGesture} from '../ui/src/system/tasks.js';
import {LoliModel,routeFor} from '../ui/src/system/model.js';
import {qqScene} from '../ui/src/applications/qq/view.js';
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
const page=new Function('OriginalQQ','Frame','RecentTasks','taskGesture','taskMeta','loliScene','qqScene','setTimeout','clearTimeout','routeFor','sliderValue','controlScene','tasksScene','notificationScene',source)({}, {stop(){}},RecentTasks,taskGesture,taskMeta,loliScene,qqScene,()=>1,()=>{},routeFor,sliderValue,controlScene,tasksScene,notificationScene);
let opened=0,committed=0;Object.assign(v,page.methods,{_controlOpen:false,_scene:loliScene(v),_alive:true,_hidden:false,_workspace:'loli',canvasWidth:936,canvasHeight:280,_motion:{reset(){}},invalidateCanvas(){},animateCanvas(){},openControl(){opened++;this._controlOpen=true;},commitControlSlider(){committed++;}});
const e=(x,y)=>({changedTouches:[{pageX:y,pageY:280-x}]});
v.touchStart(e(180,10));v.touchMove(e(182,68));v.touchEnd(e(182,68));assert.equal(opened,1);assert.equal(m.offset,0);
v._scene=s;v._controls={brightness:.5,volume:.5};v.touchStart(e(60,460));v.touchMove(e(60,500));v.touchEnd(e(60,500));assert.equal(committed,1);assert.equal(opened,1,'Slider drag cannot trigger another pull-down');
v._overview=true;v._controlOpen=true;await v.dispatch({action:'controlSettings'});assert.equal(v._overview,false);assert.equal(m.page,'settings');assert.equal(v._controlOpen,false);
// Use physical coordinates and exercise the rendered control above an active overlay.
for(const [width,height] of [[936,280],[966,260]])for(const portrait of [false,true]){
 for(const workspace of ['camera','picker','keyboard','qq','port','loli']){
  const content=new (s.constructor)(portrait?280:936,portrait?936:280);content.portrait=portrait;content.blockInput();
  let saves=0,pickerTaps=0;
  const camera={phase:'preview',scene:()=>content,setPortrait(value){this.portrait=value;},action(){pickerTaps++;}};
  const picker={path:'/userdisk/Download',scene:()=>content,action(){pickerTaps++;}};
  const keyboard={portrait,text:'未发送的内容'};
  const host={...page.methods,canvasWidth:width,canvasHeight:height,_workspace:workspace,_scene:content,
   _services:{camera:workspace==='camera'?camera:null,picker:workspace==='picker'?picker:null},
   _appPages:{keyboard:workspace==='keyboard'?keyboard:null,get:()=>workspace==='port'?{_labPanel:'options'}:null},_panel:workspace==='qq'?'message':'',
   _loli:{unlocked:true,page:workspace==='loli'?'desktop':'settings',orientation:portrait?'portrait':'landscape',
    dialog:workspace==='loli'?'file':'',save(){saves++;}},
   _systemVolume:{read:async()=>({value:.5})},
   rememberCurrentTask(){},invalidateCanvas(){},animateCanvas(){},
  };
  const event=(scene,x,y)=>{
   const {scaleX,scaleY,offsetX,offsetY}=scene.viewport(scene.portrait?height:width,scene.portrait?width:height);
   const a=x*scaleX+offsetX,b=y*scaleY+offsetY;
   return {changedTouches:[scene.portrait?{pageX:b,pageY:height-a}:{pageX:a,pageY:b}]};
  };
  // Some firmware delivers the release without an intermediate move.
  host.touchStart(event(content,content.w/2,7));host.touchEnd(event(content,content.w/2,68));
  assert.equal(host._controlOpen,true,workspace+' top pull');
  host._scene=host.buildScene();host._sceneOwner=host.inputOwner();
  const h=host._scene.hits.find(hit=>hit.action==='controlOrientation');assert.ok(h,workspace+' paints the control above the foreground');
  const tap=event(host._scene,h.x+h.w/2,portrait?h.y+h.h-10:h.y+h.h/2);
  host.touchStart(tap);host.touchEnd(tap);
  assert.equal(host._controlOpen,false);assert.equal(saves,1);assert.equal(pickerTaps,0);
  assert.equal(host._loli.orientation,portrait?'landscape':'portrait');assert.equal(host._workspace,workspace);
  if(workspace==='camera')assert.equal(camera.portrait,!portrait);
  if(workspace==='keyboard'){assert.equal(keyboard.portrait,!portrait);assert.equal(keyboard.text,'未发送的内容');}
  if(workspace==='picker'){assert.equal(picker.portrait,!portrait);assert.equal(picker.path,'/userdisk/Download');}
 }
}
const notificationCenter=new NotificationCenter(null);
for(let i=0;i<24;i++)notificationCenter.push({title:'消息 '+i,desc:'预览',route:'chaty'});
const shadeHost={...page.methods,_loli:m,_workspace:'port',_scene:s,_services:{notifications:notificationCenter},_appPages:{get:()=>null},
 canvasWidth:936,canvasHeight:280,rememberCurrentTask(){},invalidateCanvas(){},animateCanvas(){},
 _systemVolume:{read:async()=>({value:.5})},chatList:[]};
shadeHost.touchStart(e(70,8));shadeHost.touchEnd(e(70,64));
assert.equal(shadeHost._controlTab,'notifications');
shadeHost._scene=shadeHost.buildScene();
assert.ok(shadeHost._scene.hits.some(hit=>hit.action==='loliNotificationOpen'));
assert.equal(shadeHost._scene.at(5,400).action,'noop');
shadeHost.touchStart(e(80,300));shadeHost.touchMove(e(80,225));shadeHost.touchEnd(e(80,225));
assert.ok(shadeHost._notificationOffset>0);assert.equal(shadeHost._controlOpen,true);
await shadeHost.dispatch({action:'controlTab',payload:'controls'});
assert.equal(shadeHost._controlTab,'controls');assert.ok(shadeHost.buildScene().hits.some(hit=>hit.action==='controlSlider'));
m.destroy();console.log('PASS portrait settings, control bounds, slider limits, paged tasks and pull-down gesture isolation');

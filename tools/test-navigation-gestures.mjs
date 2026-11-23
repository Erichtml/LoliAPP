import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {taskGesture} from '../ui/src/system/tasks.js';
import {Scene} from '../ui/src/components/scene.js';
import {NavigationMotion} from '../ui/src/system/navigation-motion.js';
const source=readFileSync(new URL('../ui/src/pages/index.vue',import.meta.url),'utf8').split('<script>')[1].split('</script>')[0].replace(/^import .*;$/gm,'').replace('export default','return');
let serial=0;const jobs=new Map();
const page=new Function('OriginalQQ','taskGesture','setTimeout','clearTimeout','display','NavigationMotion',source)({},taskGesture,(fn,ms)=>{jobs.set(++serial,{fn,ms});return serial;},id=>jobs.delete(id),{saveTask(id){assert.equal(id,'navigation');}},NavigationMotion);
function setup(portrait=false){const scene=new Scene(portrait?280:936,portrait?936:280);scene.portrait=portrait;const v={...page.methods,_workspace:'qq',_loli:{unlocked:true,orientation:portrait?'portrait':'landscape',openPage(p){this.page=p;}},_scene:scene,_qqMobileChat:true,_messageMax:500,point:e=>e,invalidateCanvas(){},animateCanvas(){},rememberCurrentTask(){this.remembered=true;},dispatch(h){this.action=h.action;},openTasks(){this._overview=true;}};return v;}
function fire(){const tasks=[...jobs.values()];jobs.clear();for(const t of tasks)t.fn();}
for(const portrait of [false,true]){
 let v=setup(portrait),H=v._scene.h,W=v._scene.w;
 const startY=H-3,moveY=H-65,retractY=H-10;
 v.touchStart({x:W/2,y:startY});v.touchMove({x:W/2,y:moveY});assert.equal(v._overview,undefined);assert.equal(jobs.size,1);assert.equal([...jobs.values()][0].ms,520);v.touchEnd({x:W/2,y:moveY});assert.equal(v._loli.page,'desktop');assert.equal(jobs.size,0);assert.ok(v.remembered);
 v=setup(portrait);v.touchStart({x:W/2,y:startY});v.touchMove({x:W/2,y:moveY});fire();assert.equal(v._overview,undefined,'Long hold marks readiness but waits for release');assert.equal(v._touch.holdReady,true);v.touchEnd({x:W/2,y:moveY});assert.equal(v._overview,true,'Release after a stationary hold opens tasks');assert.equal(v._loli.page,undefined,'Hold release must not go home');
 v=setup(portrait);v.touchStart({x:W/2,y:startY});v.touchMove({x:W/2,y:moveY});v.touchMove({x:W/2,y:retractY});assert.equal(jobs.size,0);v.touchEnd({x:W/2,y:retractY});assert.equal(v._loli.page,undefined,'Retracted swipe cancels');
 v=setup(portrait);v.touchStart({x:W/2,y:startY});v.touchMove({x:W/2,y:moveY});v.touchCancel();fire();assert.equal(v._overview,undefined);
 v=setup(portrait);v.touchStart({x:2,y:H/2});v.touchMove({x:66,y:H/2+4});assert.ok(v._backBubble);assert.equal(v._navigationMotion,undefined,'Back gesture uses only its edge bubble, not a full-screen snapshot');const s=new Scene(W,H);v.paintBackGesture(s);assert.ok(s.commands.some(c=>c.kind==='svg'&&c.x===0));v.touchEnd({x:66,y:H/2+4});assert.equal(v.action,'qqMobileBack');assert.equal(v._backBubble,null);
 v=setup(portrait);v.touchStart({x:2,y:H/2});v.touchMove({x:66,y:H/2});v.touchMove({x:10,y:H/2});v.touchEnd({x:10,y:H/2});assert.equal(v.action,undefined);
 v=setup(portrait);v.touchStart({x:2,y:H/2});v.touchMove({x:3,y:H/2-40});assert.equal(v._touch.back,false,'Vertical edge scrolling stays content scrolling');v.touchCancel();
 v=setup(portrait);v._loli.unlocked=false;v.touchStart({x:W/2,y:H-3});assert.equal(v._touch.edge,false);v.touchCancel();
}
let v=setup();v._panel='message';v.gestureBack();assert.equal(v.action,'closeModal');v=setup();v._overview=true;v.gestureBack();assert.equal(v._overview,false);v=setup();v._workspace='port';v._scene.hit(0,0,40,40,'portAction',{method:'backToChapters'});v.gestureBack();assert.equal(v.action,'portAction');
v=setup();v.touchStart({x:200,y:278});v.touchMove({x:200,y:220});let timer=v._navHoldTimer;const stale=jobs.get(timer).fn;v.touchMove({x:202,y:222});assert.equal(v._navHoldTimer,timer,'Small jitter must not prevent holding');v.touchMove({x:202,y:202});assert.notEqual(v._navHoldTimer,timer,'Continued drag resets hold');v.touchCancel();stale();assert.equal(v._overview,undefined,'Stale callback cannot open tasks');
v=setup();v.touchStart({x:200,y:278});v.touchMove({x:215,y:220});v._navigationMotion={follow(distance,dx,dy){this.args=[distance,dx,dy];},finish(){},active:true};v.touchMove({x:225,y:195});assert.deepEqual(v._navigationMotion.args,[83,25,-83],'Home transform follows both axes');v.touchCancel();
v=setup();v._scene.hit(0,40,40,40,'backButton');v.touchStart({x:10,y:60});v.touchEnd({x:10,y:60});assert.equal(v.action,'backButton','Left-edge tap remains clickable');
v=setup();let finishes=0;v._navigationMotion={active:true,reset(){this.active=false;this.resets=(this.resets||0)+1;},finish(){finishes++;},follow(){}};v.touchStart({x:300,y:140});assert.equal(v._navigationMotion.resets,1,'A new touch interrupts a stale transition overlay');v.touchMove({x:305,y:140});v.touchEnd({x:305,y:140});assert.equal(finishes,0,'Ordinary content touch must not finish a navigation transition');
for(const pageName of ['desktop','apps'])for(const portrait of [false,true]){
 v=setup(portrait);v._workspace='loli';v._loli.page=pageName;
 let begins=0;v.beginNavigationMotion=()=>{begins++;};
 const start={x:v._scene.w/2,y:v._scene.h-3},move={x:start.x,y:start.y-62};
 v.touchStart(start);v.touchMove({x:start.x,y:start.y-20});
 const first=v._desktopGlass.progress;
 v.touchMove(move);
 assert.ok(v._desktopGlass.progress>first);
 assert.equal(begins,0,'Desktop must not capture or shrink');
 assert.equal(jobs.size,0,'Desktop gesture must never arm a hold timer');
 v.touchEnd(move);assert.equal(v._overview,true);assert.equal(v._loli.page,pageName);
 assert.equal(v._desktopGlass.commit,true);
 v=setup(portrait);v._workspace='loli';v._loli.page=pageName;
 v.touchStart(start);v.touchMove(move);v.touchMove({x:start.x,y:start.y-20});
 v.touchEnd({x:start.x,y:start.y-20});assert.ok(!v._overview);assert.equal(v._desktopGlass.commit,false);
}
v=setup(true);v.touchStart({x:140,y:933});v.touchMove({x:220,y:933});assert.ok(!v._touch.navStarted,'Portrait horizontal swipe cannot count as upward home gesture');v.touchCancel();
v=setup();v._workspace='loli';v._qqMobileChat=false;v._loli.page='files';v._loli.path='/userdisk/docs';v._loli.loadFiles=path=>{v._loli.path=path;};finishes=0;v._navigationMotion={active:false,begin(){},finish(){finishes++;},follow(){}};v.touchStart({x:2,y:120});v.touchMove({x:30,y:120});assert.ok(v._touch.backActive,'Valid page back starts after deliberate travel');v.touchEnd({x:70,y:120});assert.equal(v._loli.path,'/userdisk','Valid page back follows file navigation hierarchy');
v=setup();v._navigationMotion={active:false,finish(){finishes++;},follow(){}};v.touchStart({x:2,y:120});v.touchMove({x:12,y:120});v.touchEnd({x:12,y:120});assert.equal(finishes,0,'Short edge movement must not start or settle a back animation');
v=setup();v._navigationMotion={active:false,finish(){finishes++;},follow(){}};v.touchStart({x:300,y:278});v.touchMove({x:320,y:277});v.touchEnd({x:320,y:277});assert.equal(finishes,0,'Horizontal bottom-edge movement must not settle a home animation');
for(const portrait of [false,true])for(const workspace of ['qq','port','loli']){v=setup(portrait);v._workspace=workspace;v._loli.page=workspace==='loli'?'files':'desktop';v._appPages={get(){return {};},pause(){}};let starts=0;v.beginNavigationMotion=()=>{starts++;};const x=v._scene.w/2,y=v._scene.h-3;v.touchStart({x,y});assert.equal(v._touch.edge,true,workspace+' foreground must allow home swipe despite retained desktop page');v.touchMove({x:x+5,y:y-70});assert.equal(starts,1);assert.equal(v._touch.navStarted,true);v.touchCancel();}
v=setup(true);v._loli.page='desktop';v.canvasWidth=936;v.canvasHeight=280;v.point=page.methods.point;let captured=0;v.beginNavigationMotion=()=>{captured++;};const event=(x,y)=>({changedTouches:[{pageX:y,pageY:280-x}]});v.touchStart(event(140,933));v.touchMove(event(155,850));assert.equal(captured,1,'Real portrait input mapping must start app navigation');assert.ok(v.homeGesture(v._touch,v.point(event(155,850))));v.touchCancel();
for(const portrait of [false,true]){v=setup(portrait);v._canvasReady=true;v._loli.motion=true;const x=v._scene.w/2,y=v._scene.h-3;v.touchStart({x,y});v.touchMove({x:x+10,y:y-80});assert.equal(v._navigationMotion.active,true,'Real native snapshot starts without a JS pixel buffer');v.touchCancel();}
v=setup();v._workspace='port';const chaty={_wideChat:true,_wideListMax:600,_labMax:600};v._appPages={active:'chaty',get:()=>chaty};
v.touchStart({x:330,y:180});v.touchMove({x:332,y:160});v.touchMove({x:350,y:130});v.touchMove({x:360,y:110});v.touchEnd({x:360,y:110});
assert.equal(chaty._wideListOffset,70);assert.equal(chaty._labOffset,undefined);assert.equal(v._kinetic,null);
v=setup();v.touchStart({x:200,y:278});v.touchMove({x:205,y:210});let settled=0;v._navigationMotion={active:true,finish(commit){settled++;this.commit=commit;},follow(){}};v._loli.orientation='portrait';v.touchMove({x:205,y:190});assert.equal(v._touch,null,'Rotation cancels an active gesture in its old coordinate space');assert.equal(settled,1);assert.equal(v._navigationMotion.commit,false);
v=setup();v.touchStart({x:200,y:278});v.touchMove({x:200,y:210});v.touchStart({x:210,y:210,touches:[{},{ }]});assert.equal(v._touch,null,'A second pointer cancels the single-pointer recognizer');assert.equal(v._navHoldTimer,null);
v=setup();v.touchStart({x:200,y:140});v._workspace='port';v.touchMove({x:210,y:140});assert.equal(v._touch,null,'Workspace change fully cancels and releases touch ownership');
for(const portrait of [false,true]){
 v=setup(portrait);v._panel='message';v._scene.blockInput();
 const y=v._scene.h/2;
 v.touchStart({x:2,y});v.touchMove({x:32,y});v.touchEnd({x:72,y});
 assert.equal(v.action,'closeModal','Modal edge back must close the foreground');
 v=setup(portrait);v._controlOpen=true;v._workspace='picker';
 v._services={picker:{back(){assert.fail('Control back reached the picker behind it');}}};
 v.closeControl=()=>{v._controlOpen=false;};
 v.touchStart({x:2,y});v.touchEnd({x:72,y});
 assert.equal(v._controlOpen,false,'Edge back closes the control above a system service');
}
assert.equal(jobs.size,0);console.log('PASS quick-home, pause-overview, cancellation, edge bubble, back hierarchy, lock and portrait/landscape, Chaty list gesture ownership');

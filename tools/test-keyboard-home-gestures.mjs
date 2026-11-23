import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {Scene} from '../ui/src/components/scene.js';
const source=readFileSync(new URL('../ui/src/pages/index.vue',import.meta.url),'utf8').split('<script>')[1].split('</script>')[0].replace(/^import .*;$/gm,'').replace('export default','return');
const page=new Function('OriginalQQ',source)({});
function setup(portrait=false){
 const s=new Scene(portrait?280:936,portrait?936:280);s.portrait=portrait;
 return {...page.methods,_workspace:'loli',_scene:s,_loli:{unlocked:true,page:'desktop',storage:{},openPage(page){this.page=page;}},_appPages:{get(){return null;},pause(){}},point:e=>e,invalidateCanvas(){},animateCanvas(){},toast(t){this.lastToast=t;},rememberCurrentTask(){},suspendCanvas(){this.stopped=(this.stopped||0)+1;},resumeCanvas(){this.resumed=true;},$page:{finish(){this.finished=(this.finished||0)+1;}}};
}
function back(v,finish=82){const y=v._scene.h/2;v.touchStart({x:2,y});v.touchMove({x:finish,y:y+2});v.touchEnd({x:finish,y:y+2});}
for(const portrait of [false,true]){
 let v=setup(portrait),dispatches=0;v._workspace='keyboard';v._appPages.keyboard={text:'未发送草稿',session:'rime-session'};v._scene.hit(0,0,100,44,'cancel-keyboard');v.dispatch=()=>dispatches++;
 v._systemVolume={read:async()=>({value:.5,source:'test'})};v.touchStart({x:10,y:8});assert.equal(v._touch.pull,true);assert.equal(v._touch.back,true);assert.equal(v._touch.edge,false);v.touchMove({x:12,y:65});assert.equal(v._controlOpen,true);v.touchEnd({x:12,y:65});assert.equal(dispatches,0,'Pull cannot activate keyboard cancel underneath');assert.equal(v._appPages.keyboard.text,'未发送草稿');assert.equal(v._appPages.keyboard.session,'rime-session');
 v.closeControl();assert.equal(v._workspace,'keyboard');assert.equal(v._appPages.keyboard.session,'rime-session');
 v=setup(portrait);v._workspace='keyboard';v._appPages.keyboard={finish(value){assert.equal(value,null);v._workspace='port';}};back(v);assert.equal(v._workspace,'port','Left edge closes the keyboard without navigating its caller');
 v=setup(portrait);v._workspace='keyboard';let opens=0;v.openControl=()=>opens++;v.touchStart({x:100,y:100});v.touchMove({x:100,y:170});v.touchEnd({x:100,y:170});assert.equal(opens,0,'Only top edge pulls control center');
 v=setup(portrait);v._workspace='keyboard';v.openControl=()=>opens++;v.touchStart({x:30,y:6});v.touchMove({x:120,y:14});v.touchCancel();assert.equal(opens,0,'Horizontal/cancelled keyboard touch must not pull');
 for(const locked of [false,true]){
  v=setup(portrait);v._loli.unlocked=!locked;v._loli.page=locked?'calculator':'desktop';let snapshots=0;v.beginNavigationMotion=()=>snapshots++;
  back(v);assert.match(v.lastToast,/再返回一次/);assert.equal(v.stopped,undefined);assert.equal(v.$page.finished,undefined);assert.equal(v._backBubble,null);
  back(v);assert.equal(v.stopped,1);assert.equal(v.$page.finished,1);assert.equal(snapshots,0,'Back must never animate the whole desktop');
 }
 v=setup(portrait);back(v,20);assert.equal(v._exitBackAt,undefined,'Short swipe must not arm exit');back(v);v._exitBackAt=Date.now()-2001;back(v);assert.equal(v.$page.finished,undefined,'Expired second back re-arms instead of exiting');
 v=setup(portrait);v._loli.page='settings';back(v);assert.equal(v._loli.page,'desktop');assert.equal(v._exitBackAt,null);assert.equal(v.$page.finished,undefined);back(v);assert.equal(v.$page.finished,undefined,'Returning from a child does not count as first root exit');back(v);assert.equal(v.$page.finished,1);
 v=setup(portrait);v._workspace='qq';v._qqMobileChat=false;back(v);assert.equal(v._workspace,'loli');assert.equal(v._loli.page,'desktop');assert.equal(v.$page.finished,undefined,'QQ list root returns to desktop');
 v=setup(portrait);v._workspace='port';v._scene.hit(0,0,40,40,'portAction',{method:'back'});v.dispatch=h=>{v.dispatched=h;};back(v);assert.equal(v.dispatched.payload.method,'back','Nested app back button keeps precedence');
 v=setup(portrait);v._workspace='keyboard';v._tasks={};v.rememberCurrentTask=page.methods.rememberCurrentTask;v.rememberCurrentTask();assert.equal(v._tasks.items,undefined,'Keyboard must not replace underlying page task snapshot');
}
let v=setup();v._exitBackAt=Date.now();v.$page.finish=()=>{throw Error('host failure');};v.exitFromHome();assert.equal(v.resumed,true);assert.match(v.lastToast,/退出失败/);
console.log('PASS keyboard top pull/input isolation/session preservation and root double-back exit, cancellation, child precedence, portrait/landscape');
const {LoliModel}=await import('../ui/src/system/model.js');const {loliScene}=await import('../ui/src/components/shell/view.js');
const model=new LoliModel({Dbase:{read(){return null;},write(){}}},async()=>({}),()=>{});
const locked=loliScene({_loli:model,_toast:'再返回一次退出计算器'});assert.ok(locked.commands.some(c=>c.text==='再返回一次退出计算器'),'Locked calculator must actually paint the exit confirmation toast');model.destroy();
console.log('PASS locked calculator exit hint is visible');

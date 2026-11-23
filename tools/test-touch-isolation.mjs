import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {Scene} from '../ui/src/components/scene.js';
import {SceneMotion} from '../ui/src/system/motion.js';
import {assistantScene} from '../ui/src/applications/legacy/messaging.js';
const source=readFileSync(new URL('../ui/src/pages/index.vue',import.meta.url),'utf8').split('<script>')[1].split('</script>')[0].replace(/^import .*;$/gm,'').replace('export default','return');
const page=new Function('OriginalQQ',source)({});
function setup(){return {...page.methods,_workspace:'qq',_scene:new Scene(936,280),_loli:{unlocked:true,page:'desktop'},point:e=>e,invalidateCanvas(){},dispatch(h){this.dispatched=h;}};}
let v=setup();v._scene.hit(50,50,100,100,'under');v.touchStart({x:80,y:80});v._panel='settings';v._scene.blockInput();v.touchEnd({x:80,y:80});assert.equal(v.dispatched,undefined,'Opening overlay cancels pending tap');
v=setup();v.touchStart({x:80,y:80});v._scene.hit(50,50,100,100,'new');v.touchEnd({x:80,y:80});assert.equal(v.dispatched,undefined,'Finger cannot acquire new target on release');
v=setup();v.currentChat={id:1};v._scene.hit(50,50,100,100,'send');v.touchStart({x:80,y:80});v.currentChat={id:2};v.touchEnd({x:80,y:80});assert.equal(v.dispatched,undefined,'Conversation changes cancel pending input');
v=setup();v._scene.hit(50,50,100,100,'button',{id:1});v.touchStart({x:80,y:80});v._scene=new Scene(936,280);v._scene.hit(50,50,100,100,'button',{id:1});v.touchEnd({x:80,y:80});assert.equal(v.dispatched.action,'button','Normal redraw preserves captured button');
v=setup();v._workspace='port';const port={_labOffset:40,_labMax:300};v._appPages={get:()=>port};v._scene.blockInput();v.touchStart({x:80,y:80});v.touchMove({x:80,y:120});v.touchEnd({x:80,y:120});assert.equal(port._labOffset,40,'Modal backdrop cannot scroll hidden content');assert.equal(v._kinetic,null);
v=setup();v._scene.hit(50,50,100,100,'old');v._sceneOwner=v.inputOwner();v._workspace='keyboard';v.touchStart({x:80,y:80});v.touchEnd({x:80,y:80});assert.equal(v.dispatched,undefined,'Stale scene cannot receive new workspace touches before redraw');
const s=new Scene(936,280);s.group('base','one',()=>s.hit(0,0,936,280,'under'));s.group('overlay','open',()=>{s.withClip([10,10,20,20],()=>s.blockInput());s.hit(80,80,40,40,'top');});new SceneMotion().compose(s,1000);assert.equal(s.at(400,200).action,'noop','Barrier remains full screen across groups and clip');assert.equal(s.at(90,90).action,'top');
for(const orientation of ['portrait','landscape'])for(const panel of ['history','settings']){const scene=assistantScene({_loli:{orientation},canvasImage:()=>''},'assis',{_labPanel:panel,inputText:'secret',messages:[],chatList:[],pendingImages:[]});assert.ok(!scene.hits.slice(scene.hits.findLastIndex(h=>h.action==='noop')+1).some(h=>['featureSend','featureCompose','featureImage'].includes(h.payload?.method)),'Covered AI composer is blocked');assert.equal(scene.at(1,scene.h-1).action,'noop');}
console.log('Touch isolation regressions passed');

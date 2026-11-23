import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {AppPages} from '../ui/src/applications/legacy/manager.js';
import {portScene} from '../ui/src/applications/legacy/view.js';
import {createAppRegistry} from '../ui/src/applications/plugins.js';
import {AppRegistry, APP_API_VERSION, defineApp} from '../ui/src/system/app-registry.js';
import {LoliModel} from '../ui/src/system/model.js';
import {RecentTasks} from '../ui/src/system/tasks.js';
import {taskMeta} from '../ui/src/components/shell/tasks-view.js';

const events=[];
let context;
const demo=defineApp({apiVersion:APP_API_VERSION,id:'demo',name:'开发示例',icon:'spark',aliases:'example',create(api){
 context=api;
 return {
  onResume(){events.push('resume');},onPause(){events.push('pause');},onClose(){events.push('close');},
  onAction(name,value){if(name==='save')api.storage.write('text',value);},
  render(scene,{action}){scene.button('保存',20,20,100,40,'portAction',action('save','demo value'));}
 };
}});
const builtins=createAppRegistry().list();
assert.throws(()=>new AppRegistry([...builtins,demo,demo]),/already registered/);
const registry=new AppRegistry([...builtins,demo]);
const values=new Map([['lab_loli_preferences',{note:'原有的笔记'}]]);
const storage={read:k=>values.get(k),write:(k,v)=>values.set(k,v)};
const bridge={Dbase:storage};
const model=new LoliModel(bridge,null,()=>{},registry);
model.unlocked=true;model.page='desktop';
const source=readFileSync(new URL('../ui/src/pages/index.vue',import.meta.url),'utf8').split('<script>')[1].split('</script>')[0].replace(/^import .*;$/gm,'').replace('export default','return');
const page=new Function('OriginalQQ','taskMeta',source)({},taskMeta);
const host={...page.methods,_loli:model,_tasks:new RecentTasks(),_workspace:'loli',canvasWidth:936,canvasHeight:280,canvasImage(){return '';},toast(){},invalidateCanvas(){},animateCanvas(){}};
assert.equal(model.available('example')[0],registry.get('demo'));
assert.ok(!model.available().some(app=>app.id==='bilibili'));
const manager=host._appPages=new AppPages(host,bridge);
await host.dispatchLoli('loliApp',registry.get('notes'));
assert.equal(host._workspace,'port');
manager.openKeyboard=async initial=>{assert.equal(initial,'原有的笔记');return '更新后的笔记';};
for (const orientation of ['landscape','portrait']) {
 model.orientation=orientation;
 const scene=portScene(host);
 assert.ok(scene.hits.some(h=>h.payload?.args?.[0]==='edit'&&h.w===44&&h.h===44));
 assert.ok(scene.commands.some(c=>c.text==='原有的笔记'));
}
await manager.action(portScene(host).hits.find(h=>h.payload?.args?.[0]==='edit').payload);
assert.equal(values.get('lab_plugin:notes:text'),'更新后的笔记');
host.rememberCurrentTask();
await host.dispatchLoli('loliApp',demo);
assert.equal(manager.active,'demo');
await manager.action(portScene(host).at(40,40).payload);
assert.equal(values.get('lab_plugin:demo:text'),'demo value');
assert.equal(values.get('lab_plugin:notes:text'),'更新后的笔记');
host.rememberCurrentTask();
assert.equal(host._tasks.get('demo').title,'开发示例');
await host.selectTask('notes');
assert.equal(await context.keyboard('inactive'),null);
await host.selectTask('demo');
manager.destroy();
assert.deepEqual(events,['resume','pause','resume','pause','close']);
model.destroy();
console.log('PASS plugin registration, desktop and task routing, notes migration, action dispatch, lifecycle and storage isolation');

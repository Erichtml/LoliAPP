import assert from 'node:assert/strict';
import {writeFileSync} from 'node:fs';
import {LoliModel,parsePackages,routeFor} from '../ui/src/system/model.js';
import {SceneMotion} from '../ui/src/system/motion.js';
import {loliScene} from '../ui/src/components/shell/view.js';
const writes=[],files=[{name:'照片',isDir:true},{name:'备忘.txt',size:'8 B',sizeBytes:8}];
const bridge={Dbase:{read:()=>null,write:(...args)=>writes.push(args)},Shell:{exec:()=>JSON.stringify([{appid:'8001687764241341'},{appid:'8001687764241361'}])},Files:{listFiles:()=>files,getSystemInfo:()=>({}),readFile:()=>({code:0,content:'本机文件预览'})}};
let lockedNetwork=0;
const imported=new LoliModel({...bridge,Dbase:{read:k=>k==='sys_adaptation_configs'?{desktopEntrySecret:'2468'}:null,write(){}}},async()=>{lockedNetwork++;},()=>{});
assert.equal(imported.entrySecret,'2468');await imported.refresh();assert.equal(lockedNetwork,0);
imported.key(imported.keyRows().flat().find(k=>k.text==='2'));imported.key('equals');assert.equal(imported.unlocked,false);
assert.ok(loliScene({_loli:imported}).hits.every(h=>h.action==='loliCalc'));imported.destroy();
const m=new LoliModel(bridge,async()=>({data:{ok:false}}),()=>{});
assert.equal(m.unlocked,false);assert.equal(m.page,'calculator');
let gate=loliScene({_loli:m});assert.ok(gate.hits.every(h=>h.action==='loliCalc'));assert.ok(!gate.serialize().includes('LoliAPP'));assert.ok(gate.commands.filter(c=>c.kind==='text'&&c.font==='modern').length>=30,'Modern mode must use the same font for labels and math');
assert.equal(m.openPage('settings'),false);
for(const digit of ['1','9','9','9'])m.key(m.keyRows().flat().find(k=>k.text===digit));
assert.equal(m.key('equals'),'unlocked');assert.equal(m.page,'desktop');await m.refresh();
const readRegistry=bridge.Shell.exec;bridge.Shell.exec=()=>'{partial';assert.equal(m.refreshRegistry(),false);assert.equal(m.installed('8001687764241341'),true);assert.ok(m.registryError);
bridge.Shell.exec=()=>'[]';assert.equal(m.refreshRegistry(),true);assert.equal(m.apps.length,0);bridge.Shell.exec=readRegistry;m.refreshRegistry();
assert.equal(parsePackages('invalid').length,0);assert.equal(m.available().some(a=>a.id==='rccws'&&a.local),true);assert.equal(m.available().some(a=>a.id==='assis'),true);assert.equal(m.available().some(a=>a.tier),false);
const music={id:'music',tier:'plus',route:'apps_music'};assert.equal(routeFor(m,music),null);
m.member={snapshot:()=>({status:'ready',tier:2,validUntil:Date.now()+1000}),dispose(){}};assert.equal(routeFor(m,music),null,'Internal apps must never route to the original app');
m.member={snapshot:()=>({status:'ready',tier:4,validUntil:Date.now()-1}),dispose(){}};assert.equal(routeFor(m,music),null);
m.core.clearExprs();m.core.result=null;
m.key({expr:m.keyRows()[0][5].expr}); // 7
m.key({expr:m.keyRows()[1][10].expr}); // +
m.key({expr:m.keyRows()[2][7].expr}); // 3
m.key('equals');assert.equal(Number(m.core.getDisplay()),10);
m.loadFiles();assert.equal(m.files.length,2);m.selectFile(files[1]);assert.equal(m.previewFile(),true);assert.equal(m.preview,'本机文件预览');m.save();assert.equal(writes[0][0],'lab_loli_preferences');
const v={_loli:m,chatList:[]};m.dialog='';
for(const page of ['desktop','apps','notifications','media','calculator','files','settings']){m.page=page;const s=loliScene(v);assert.ok(s.commands.length<200,page);assert.ok(s.hits.every(h=>h.w>0&&h.h>0));if(process.argv[2])writeFileSync(process.argv[2]+'/'+page+'.json',s.serialize());}
m.page='desktop';const desk=loliScene(v);assert.equal(desk.at(330,110).action,'loliApp');
const motion=new SceneMotion();motion.compose(loliScene(v),0);m.dialog='file';m.selection=files[1];motion.compose(loliScene(v),20);motion.compose(loliScene(v),220);m.dialog='';const closing=motion.compose(loliScene(v),240);assert.equal(closing.at(10,10).action,'noop');
assert.equal(m.setSecret('not digits'),false);assert.equal(m.setSecret('2468'),true);assert.ok(!loliScene(v).serialize().includes('2468'));m.lock();assert.equal(m.unlocked,false);assert.equal(m.openPage('desktop'),false);assert.ok(loliScene(v).hits.every(h=>h.action==='loliCalc'));
assert.equal(m.setSecret('001999'),true);assert.equal(m.entrySecret,'1999');
m.setTypeface('classic');assert.equal(m.font,'classic');m.setTypeface('modern');assert.equal(m.font,'modern');
m.unlocked=true;assert.equal(m.available('ＪＳＱ')[0].id,'calculator');assert.equal(m.togglePin('calculator'),true);assert.equal(m.available('')[0].id,'calculator');assert.equal(m.togglePin('calculator'),false);
m.orientation='portrait';for(const page of ['notifications','media']){m.openPage(page);const s=loliScene(v);assert.equal(s.portrait,true);assert.ok(s.hits.every(h=>h.x>=0&&h.y>=0&&h.x+h.w<=s.w&&h.y+h.h<=s.h));}
m.destroy();console.log('PASS Loli views, native file integration, calculator, isolated preferences, installed-app and membership gates');

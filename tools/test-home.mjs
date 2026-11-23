import assert from 'node:assert/strict';
import {existsSync} from 'node:fs';
import {LoliModel,APPS} from '../ui/src/system/model.js';
import {loliScene} from '../ui/src/components/shell/view.js';
import {appIcon} from '../ui/src/components/shell/home.js';
const m=new LoliModel(null,async()=>({}),()=>{});
let s=loliScene({_loli:m});assert.ok(!s.commands.some(c=>c.kind==='glass'),'Hidden entrance must remain calculator-only');
m.unlocked=true;m.page='desktop';m.apps=[{appid:'8001687764241341'},{appid:'8001687764241361'}];
s=loliScene({_loli:m,chatList:[]});
assert.equal(s.commands.filter(c=>c.kind==='glass').length,1,'Only the floating dock needs glass');
assert.ok(s.commands.some(c=>c.kind==='image'&&c.path==='asset://desktop/qq2.png'));
assert.ok(!s.hits.some(h=>h.payload&&h.payload.id==='music'),'Membership-gated apps remain hidden');
assert.ok(s.hits.some(h=>h.payload&&h.payload.id==='rccws'&&h.payload.local),'Ported CC must open inside the framework');
assert.ok(s.hits.some(h=>h.action==='loliPage'&&h.payload==='settings'));
for(const app of APPS){const path=appIcon(app.id);if(path)assert.ok(existsSync(new URL('../assets/'+path.slice(8),import.meta.url)),path);}
// Horizontal pages paint only the current page and immediate entering items.
m.available=()=>Array.from({length:80},(_,i)=>({id:'test'+i,name:'应用'+i,icon:'grid',local:true}));
s=loliScene({_loli:m,chatList:[]});assert.equal(m.homePages,5);m.homePage=4;m.homeOffset=4*936;s=loliScene({_loli:m,chatList:[]});
for(const h of s.hits.filter(h=>h.action==='loliApp'))assert.ok(h.y>=48&&h.y+h.h<=200);
assert.ok(!s.hits.some(h=>h.payload&&h.payload.id==='test0'));
m.orientation='portrait';m.homeOffset=0;m.homePage=0;s=loliScene({_loli:m});
assert.equal(s.w,280);assert.equal(s.h,936);assert.equal(s.portrait,true);
assert.ok(s.hits.filter(h=>h.action==='loliApp').every(h=>h.x>=0&&h.x+h.w<=280&&h.y+h.h<=802));
m.destroy();console.log('PASS paged home, portrait grid, bounded rendering, icons and membership gates');

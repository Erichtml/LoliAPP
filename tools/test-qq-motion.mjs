import assert from 'node:assert/strict';
import {Scene} from '../ui/src/framework/scene.js';
import {SceneMotion} from '../ui/src/framework/motion.js';
function scene(key){const s=new Scene(936,280);s.rect(0,0,936,280,'#151515');s.hit(0,0,50,50,'base');s.group('overlay',key,()=>{if(key){s.hit(0,0,936,280,'noop');s.rect(100,20,720,240,'#252525',16);s.button(key,120,80,160,36,'action');}});return s;}
const m=new SceneMotion();m.compose(scene(''),0);assert.equal(m.active,false);
let s=m.compose(scene('A'),20);assert.equal(m.active,true);assert.equal(s.at(10,10).action,'noop');
s=m.compose(scene('A'),110);assert.ok(s.commands.some(c=>c.opacity>0&&c.opacity<1));
s=m.compose(scene('A'),220);assert.equal(m.active,false);assert.equal(s.at(130,90).action,'action');
s=m.compose(scene(''),240);assert.equal(m.active,true);assert.equal(s.at(10,10).action,'noop','Closing overlay blocks click-through');
s=m.compose(scene(''),440);assert.equal(m.active,false);assert.equal(s.at(10,10).action,'base');
for(let i=0;i<100;i++){s=m.compose(scene('screen'+i),460+i*10);assert.ok(s.commands.length<410,'Interrupted animations must remain bounded');}
m.compose(scene('screen99'),2000);assert.equal(m.active,false);
m.compose(scene('screen99'),2010,{hit:{x:120,y:80,w:160,h:36},release:2000});assert.equal(m.active,true);
m.compose(scene('screen99'),2200,{hit:{x:120,y:80,w:160,h:36},release:2000});assert.equal(m.active,false);
m.reset();assert.equal(m.layers.size,0);
console.log('PASS enter/exit, overlay hit blocking, interruptions, bounded snapshots, press decay, idle stop');

const pageMotion=new SceneMotion();
function page(key){const s=new Scene(936,280);s.group('loli-page',key,()=>{for(let i=0;i<120;i++)s.rect(i,0,10,10,'#222222');});return s;}
pageMotion.compose(page('home'),0);const entering=pageMotion.compose(page('settings'),10);assert.equal(entering.commands.length,120,'Page transitions render only the incoming page');
pageMotion.compose(page('settings'),220);const idle=page('settings'),originalCommands=idle.commands;pageMotion.compose(idle,300);assert.equal(idle.commands,originalCommands,'Idle frames reuse command and hit arrays');
console.log('PASS page transitions avoid outgoing redraw and settled layers skip array copies');

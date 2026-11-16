import assert from 'node:assert/strict';
import {keyboardScene} from '../ui/src/ports/keyboard.js';
for(const portrait of [false,true])for(const layout of ['cn','en','num']){
 const scene=keyboardScene({portrait,text:'编辑内容',layout,composition:'ni',candidates:Array.from({length:8},(_,i)=>({word:'候选'+i,rimeIndex:i})),error:''});
 assert.equal(scene.light,false);
 for(const h of scene.hits){assert.ok(h.x>=0&&h.y>=0&&h.x+h.w<=scene.w&&h.y+h.h<=scene.h,'all keyboard controls fit');}
 for(let i=0;i<scene.hits.length;i++)for(let j=i+1;j<scene.hits.length;j++){
  const a=scene.hits[i],b=scene.hits[j];
  assert.ok(Math.min(a.x+a.w,b.x+b.w)<=Math.max(a.x,b.x)||Math.min(a.y+a.h,b.y+b.h)<=Math.max(a.y,b.y),'keyboard targets must never overlap');
 }
 const mode=scene.hits.find(h=>h.payload.args[0]==='language');assert.ok(mode.w>=50,'function labels have readable widths');
 const candidates=scene.hits.filter(h=>h.payload.args[0]==='candidate'),letters=scene.hits.filter(h=>h.payload.args[0]==='insert');
 assert.ok(Math.max(...candidates.map(h=>h.y+h.h))+8<=Math.min(...letters.map(h=>h.y)),'candidate lane is separate from keys');
 assert.equal(scene.commands[0].color,'#000000');assert.ok(!scene.commands.some(c=>c.kind==='rect'&&c.radius>=7),'no keycap cards');
 const fitted=JSON.parse(scene.serialize(portrait?260:966,portrait?966:260));
 for(const c of fitted)assert.ok([c.x,c.y,c.w,c.h].every(Number.isFinite));
}
console.log('PASS dark keyboard, bounded nonoverlapping targets, readable function keys and candidate separation');

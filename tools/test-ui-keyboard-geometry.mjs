import assert from 'node:assert/strict';
import {keyboardScene,portraitKeyboardOverlay} from '../ui/src/components/keyboard-view.js';
import {inputField,PORTRAIT_KEYBOARD_TOP} from '../ui/src/components/input-field.js';
import {Scene} from '../ui/src/components/scene.js';
const fixtures=['你好','呢','拟','霓虹','逆光','昵称','你好吗','这是很长的候选词','倪'];
for(const portrait of [false,true])for(const dark of [true,false])for(const layout of ['cn','en','9','num','sym']){
 const scene=keyboardScene({portrait,dark,text:'编辑内容',layout,composition:'ni',candidates:fixtures.map((word,rimeIndex)=>({word,rimeIndex})),error:''});
 assert.equal(scene.light,!dark);
 for(const h of scene.hits){assert.ok(h.x>=0&&h.y>=0&&h.x+h.w<=scene.w&&h.y+h.h<=scene.h,'all keyboard controls fit');}
 for(let i=0;i<scene.hits.length;i++)for(let j=i+1;j<scene.hits.length;j++){
  const a=scene.hits[i],b=scene.hits[j];
  assert.ok(Math.min(a.x+a.w,b.x+b.w)<=Math.max(a.x,b.x)+.001||Math.min(a.y+a.h,b.y+b.h)<=Math.max(a.y,b.y)+.001,'keyboard targets must never overlap');
 }
 const byAction=action=>scene.hits.find(h=>h.payload.args[0]===action);
 if(portrait){assert.equal(byAction('cancel'),undefined);assert.equal(byAction('done'),undefined);assert.ok(byAction('dismiss'));assert.ok(scene.commands.every(c=>c.text!=='编辑内容'));}
 else assert.ok(byAction('cancel').y>24&&byAction('done').y>24,'the top edge belongs to the control center gesture');
 const mode=byAction(layout==='sym'?'symMode':'language');assert.ok(mode.w>=(portrait&&layout!=='sym'?30:50),'function labels have readable widths');
 const candidates=scene.hits.filter(h=>h.payload.args[0]==='candidate'),letters=scene.hits.filter(h=>h.payload.args[0]==='insert');
 assert.ok(Math.max(...candidates.map(h=>h.y+h.h))+6<=Math.min(...letters.map(h=>h.y)),'candidate lane is separate from keys');
 assert.equal(candidates.length,portrait?5:8);assert.ok(byAction('nextCandidates'));assert.equal(byAction('prevCandidates'),undefined);
 assert.equal(byAction('space').y,portrait?866:232,'all layouts share a baseline');
 if(layout==='9'){
  const digit=value=>letters.find(h=>h.payload.args[1]===value);
  assert.equal(digit('1').x,digit('4').x);
  assert.equal(digit('4').x,digit('7').x);
  assert.equal(digit('2').x,digit('5').x);
  assert.equal(digit('0').x,byAction('clear').x);
  assert.equal(digit('？').x,digit('！').x);
 }
 if(portrait){
  assert.ok(scene.hits.some(h=>h.payload.args[0]==='layout'&&h.payload.args[1]==='num'));
  if(layout!=='sym')assert.ok(scene.commands.some(c=>c.text===(layout==='en'?'英':'中')));
 }
 for(const [w,h] of [[936,280],[966,260],[960,280]]){
  const [width,height]=portrait?[h,w]:[w,h];
  for(const c of JSON.parse(scene.serialize(width,height)))assert.ok([c.x,c.y,c.w,c.h].every(Number.isFinite));
 }
}
console.log('PASS both themes, all layouts, stable bottom row, T9 alignment, reserved gesture edge, and nonoverlapping targets');

// The launch animation and parked video must not expose the page's hit targets.
const draft={portrait:true,dark:true,text:'输入草稿',field:'chat',layout:'cn',slideStartedAt:1000};
const page=new Scene(280,936);
page.text('聊天记录',0,80,280,30);
page.hit(0,80,280,30,'openMessage');
inputField(page,'chat','','发消息',22,510,200,42,14,'#ffffff','#999999');
page.add('videoHole',0,150,280,250,{});
const first=portraitKeyboardOverlay(draft,page,1000);
const middle=portraitKeyboardOverlay(draft,page,1070);
const last=portraitKeyboardOverlay(draft,page,1210);
const panel=s=>s.commands.find(c=>c.kind==='rect'&&c.radius===16);
assert.equal(panel(first).y,936);
assert.ok(panel(middle).y>panel(last).y&&panel(middle).y<936);
assert.equal(panel(last).y,PORTRAIT_KEYBOARD_TOP);
assert.ok(first.keyboardAnimating&&!last.keyboardAnimating);
assert.equal(first.hits.length,0);
assert.equal(last.at(100,95).payload.args[0],'dismiss','tapping the background only dismisses the keyboard');
assert.equal(last.at(120,530).payload.args[0],'position');
assert.ok(last.commands.some(c=>c.text==='草'&&c.y===510));
assert.ok(!last.commands.some(c=>c.text==='发消息'||c.text==='输入文本'));
assert.ok(last.commands.some(c=>c.text==='聊天记录'&&c.y===80));
assert.ok(!last.commands.some(c=>c.kind==='videoHole'));
for(const mode of ['edit','clip','scan']){
 const scene=portraitKeyboardOverlay({...draft,panel:mode,history:['剪贴板记录']},page,1210);
 assert.ok(scene.hits.filter(h=>!['dismiss','position'].includes(h.payload?.args[0])).every(h=>h.y>=panel(scene).y&&h.y+h.h<=scene.h));
 if(mode==='edit')assert.ok(scene.hits.some(h=>h.payload?.args[0]==='clearLearning'));
}
console.log('PASS portrait panel enters from the bottom, retains the page, isolates input and keeps accessory controls in bounds');

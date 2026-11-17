import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {AppPages} from '../ui/src/ports/manager.js';
import {portScene} from '../ui/src/ports/view.js';
import {openHostKeyboard,registerLocalKeyboard} from '../ui/src/qq/res/loli-host.js';
const calls=[];const bridge={Video:{play(...args){calls.push(args);return true;},stop(){},release(){}},Dbase:{read(){},write(){}},Datas:{read(){},write(){}},Fetch:{},Shell:{}};
const host={_workspace:'qq',_loli:{orientation:'landscape'},invalidateCanvas(){},canvasWidth:960,canvasHeight:280};
const manager=host._appPages=new AppPages(host,bridge);
let pending=openHostKeyboard('draft');assert.equal(host._workspace,'keyboard');let scene=portScene(host);assert.equal(scene.portrait,false);assert.equal(scene.w,936);assert.ok(scene.at(340,96));await manager.action({method:'canvasKeyboard',args:['insert','!']});await manager.action({method:'canvasKeyboard',args:['done']});assert.equal(await pending,'draft!');assert.equal(host._workspace,'qq');
host._loli.orientation='portrait';pending=openHostKeyboard('draft');scene=portScene(host);assert.equal(scene.portrait,true);await manager.action({method:'canvasKeyboard',args:['cancel']});assert.equal(await pending,null);assert.equal(host._workspace,'qq');
manager.openVideo('https://example.invalid/test.mp4','测试');assert.equal(host._workspace,'player');assert.equal(calls.length,1);scene=portScene(host);assert.ok(scene.commands.some(c=>c.kind==='videoHole'));await manager.action({method:'nativeVideo',args:['close']});assert.equal(host._workspace,'qq');assert.equal(manager.nativePlayer.active,false);
const root=readFileSync(new URL('../ui/src/pages/index.vue',import.meta.url),'utf8');assert.ok(root.includes("['port','keyboard','player'].includes(this._workspace)?portScene(this)"),'Root must render both keyboard and player workspaces');
const managerSource=readFileSync(new URL('../ui/src/ports/manager.js',import.meta.url),'utf8');assert.ok(!managerSource.includes('Bili.methods.openPlayerWithCallback.call'),'Bili playback must not invoke Vue route');
registerLocalKeyboard(null);console.log('PASS local input from QQ, landscape/portrait keyboard, cancel/confirm, internal video surface and return route');
const {videoViewport,nativePlayerScene}=await import('../ui/src/ports/native-player.js');
for(const [width,height] of [[936,280],[966,260],[960,280]]){
 const s=nativePlayerScene({title:'视频',position:0,duration:0});s.dim('#000000b0');
 const hole=s.commands.find(c=>c.kind==='videoHole');
 for(const c of s.commands.filter(c=>c.kind==='rect'&&c.color==='#000000b0'))assert.ok(c.x+c.w<=hole.x||c.x>=hole.x+hole.w||c.y+c.h<=hole.y||c.y>=hole.y+hole.h,'Brightness must not fill video aperture');
 const scaled=JSON.parse(s.serialize(width,height)).find(c=>c.kind==='videoHole'),r=videoViewport(width,height);
 assert.deepEqual(r,{x:scaled.y,y:width-scaled.x-scaled.w,w:scaled.h,h:scaled.w});
}
console.log('PASS video plane rectangle matches scaled aperture and brightness excludes video');

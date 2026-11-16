import assert from 'node:assert/strict';
import {mkdirSync,writeFileSync} from 'node:fs';
import {mobilePortScene} from '../ui/src/ports/mobile.js';
import {AppPages} from '../ui/src/ports/manager.js';
const folder=new URL('../out/bili-dark/',import.meta.url);mkdirSync(folder,{recursive:true});
const p={tab:'rcmd',videos:Array.from({length:10000},(_,i)=>({aid:i+1,title:'记录生活中的每个瞬间 · '+i,author:'生活记录者',play:12500,stat:{view:12500,reply:360,like:944,coin:71,favorite:225}}))};
const host={_loli:{orientation:'portrait'},_appPages:{allowed:()=>true},canvasImage:()=>''};
for(const orientation of ['portrait','landscape'])for(const panel of ['','video','comments']){
 host._loli.orientation=orientation;p._labPanel=panel;p._labOffset=0;p.currentVideo=p.videos[0];p.comments=Array.from({length:5000},(_,i)=>({uname:'用户 '+i,message:'这是评论正文，检查暗色页面的排版、行距和对比度。',like:232,replies:[{uname:'另一位用户',message:'一条楼中楼回复'}]}));
 const s=mobilePortScene(host,'bilibili',p);assert.equal(s.light,false);assert.equal(s.commands[0].color,'#171719');assert.ok(s.commands.length<250);
 for(const h of s.hits)assert.ok(h.x>=0&&h.y>=0&&h.x+h.w<=s.w+.01&&h.y+h.h<=s.h+.01);
 assert.ok(!s.commands.some(c=>c.kind==='rect'&&c.color==='#ffffff'),'No white page panels');
 if(panel)assert.ok(s.hits.some(h=>h.payload?.method==='biliPlay'),'Player stays accessible in details/comments');
 if(panel==='comments')assert.ok(s.commands.some(c=>c.text==='用户 0'),'Normalized API comment fields rendered');
 writeFileSync(new URL((panel||'home')+'-'+orientation+'.json',folder),s.serialize());
}
// Test actions against the existing controller methods, without real API writes.
let prepared=0,mode=0;const page={currentVideo:{aid:1},prepareComments(v){prepared++;assert.equal(v.aid,1);this.commentsOid=1;},switchCommentsMode(v){mode=v;this.commentsMode=v;}};
const manager={get:()=>page,allowed:()=>true,active:'bilibili',host:{animateCanvas(){},toast(){}}};
await AppPages.prototype.action.call(manager,{method:'biliDetailTab',args:['comments']});assert.equal(prepared,1);assert.equal(page._labPanel,'comments');
await AppPages.prototype.action.call(manager,{method:'biliCommentSort'});assert.equal(mode,2);
await AppPages.prototype.action.call(manager,{method:'biliDetailTab',args:['video']});assert.equal(page._labPanel,'video');assert.equal(prepared,1);
// Opening another video must invalidate the previous video's comment identity.
let owner;page.loadVideoOwner=v=>{owner=v.aid;};page.prepareComments=v=>{prepared++;page.commentsOid=v.aid;};
await AppPages.prototype.action.call(manager,{method:'biliOpen',args:[{aid:2}]});assert.equal(page.commentsOid,2);assert.equal(owner,2);assert.equal(prepared,2);
await AppPages.prototype.action.call(manager,{method:'biliDetailTab',args:['comments']});assert.equal(prepared,2);
assert.equal(mobilePortScene(host,'music',{songs:[]}).light,true,'Bili theme must not change music');
console.log('PASS dark bili reference layouts, bounded cards/comments, normalized data, real comment routing and scoped theme');

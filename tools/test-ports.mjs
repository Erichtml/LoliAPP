import assert from 'node:assert/strict';
import {createController} from '../ui/src/system/controller.js';
import {AppPages} from '../ui/src/applications/legacy/manager.js';
import {portScene} from '../ui/src/applications/legacy/view.js';
import {LoliModel} from '../ui/src/system/model.js';
let changes=0;
const c=createController({data:()=>({n:1}),methods:{inc(){this.n++;}},computed:{double(){return this.n*2;}},watch:{n(){this.seen=this.n;}}},{},()=>changes++);c.inc();assert.equal(c.double,4);assert.equal(c.seen,2);assert.ok(changes>0);c.$destroy();
const db=new Map();const store={read:k=>db.get(k),write:(k,v)=>db.set(k,v),keys:()=>[]};
const fetcher={fetch:async()=>({ok:true,status:200,text:()=>JSON.stringify({code:1,data:{videos:[],songs:[],books:[]}}),json:()=>({code:1,data:{}})})};
const bridge={Dbase:store,Datas:store,Fetch:fetcher,Shell:{exec:()=>({output:'[]'}),getWlan0Address:()=>''}};
const m=new LoliModel(null,()=>{},()=>{});m.unlocked=true;m.member={snapshot:()=>({status:'ready',tier:4,validUntil:Date.now()+60000}),dispose(){}};
const host={_loli:m,canvasWidth:936,canvasHeight:280,invalidateCanvas(){},animateCanvas(){},canvasImage:()=>'',toast(t){this.lastToast=t;},rememberCurrentTask(){}};
const manager=host._appPages=new AppPages(host,bridge);
let videoRoute=null;globalThis.$falcon={navTo:(route,options)=>{videoRoute={route,options};},on(){},off(){},trigger(){}};
for(const id of ['bilibili','music','novel','shop','timetable','tools','camera','gallery','chaty']){
 assert.equal(await manager.open(id),true,id);await new Promise(r=>setTimeout(r,10));const p=manager.get();assert.ok(p,id);const scene=portScene(host);assert.ok((scene.hits.some(h=>h.action==='loliPage'||h.payload&&h.payload.method==='mobileHome')||scene.commands.some(c=>c.path==='asset://mobile/bili-wordmark.png')),id);assert.ok(scene.commands.length<1500,id);assert.ok(!scene.commands.some(c=>c.kind==='rect'&&c.w===56&&c.h===280),id);console.log('PASS page',id,p._labError||'');
}
manager.active='shop';await manager.action({method:'shopVideo',args:[{videoUrl:'https://cdn.example.invalid/demo.mp4',videoTitle:'应用演示',name:'测试应用'}]});assert.equal(manager.nativePlayer.active,true);assert.equal(videoRoute,null);await manager.action({method:'shopVideo',args:[{videoUrl:'javascript:alert(1)'}]});assert.equal(manager.nativePlayer.url,'https://cdn.example.invalid/demo.mp4');manager.nativePlayer.close();delete globalThis.$falcon;
manager.active='music';manager.get()._labOffset=42;manager.pause();assert.equal(manager.get()._pageAlive,false);manager.resume();assert.equal(manager.get()._labOffset,42);
m.member.snapshot=()=>({status:'ready',tier:0,validUntil:Date.now()+60000});assert.equal(await manager.open('bilibili'),false);assert.equal(manager.allowed('music'),false);
manager.destroy();m.destroy();console.log('PASS port state, lifecycle, scene bounds and membership');

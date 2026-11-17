import assert from 'node:assert/strict';
import {mkdirSync,writeFileSync} from 'node:fs';
import {BiliFeed,biliFeedScene} from '../ui/src/ports/bili-feed.js';
import {NativePlayer} from '../ui/src/ports/native-player.js';
const requests=[],played=[];let stops=0;
const native={play(...args){played.push(args);return true;},stop(){stops++;},release(){},getInfo:()=>({}),getState:()=>({})};
const host={canvasWidth:966,canvasHeight:260,invalidateCanvas(){},toast(t){this.lastToast=t;}};
const p={videos:[{bvid:'A',title:'山间的清晨',author:'旅行记录'},{bvid:'B',title:'今天也要认真生活'},{bvid:'C',title:'街角的声音'}],baseUrl:'https://example.invalid',resText:r=>r.body,Fetch:{fetch:()=>new Promise((resolve,reject)=>requests.push({resolve,reject}))},saveWatchHistory(){}};
const manager=host._appPages={nativePlayer:new NativePlayer(native,()=>{}),host,allowed:()=>true};
const feed=manager.biliFeed=new BiliFeed(manager,p);feed.start(p.videos[0]);assert.equal(feed.loading,true);
feed.move(1);assert.equal(feed.index,1);
requests[0].resolve({ok:true,body:JSON.stringify({code:1,data:{play_url:'https://example.invalid/stale.mp4'}})});await Promise.resolve();assert.equal(played.length,0);
requests[1].resolve({ok:true,body:JSON.stringify({code:1,data:{play_url:'https://example.invalid/current.mp4'}})});await Promise.resolve();assert.equal(played.length,1);assert.equal(played[0][6],180);assert.equal(manager.nativePlayer.portrait,true);
const s=biliFeedScene(host,feed);assert.equal(s.portrait,true);const hole=JSON.parse(s.serialize(260,966)).find(c=>c.kind==='videoHole');
assert.deepEqual(played[0].slice(1,5),[260-hole.x-hole.w,966-hole.y-hole.h,hole.w,hole.h]);
for(const h of s.hits)assert.ok(h.x>=0&&h.y>=0&&h.x+h.w<=280.01&&h.y+h.h<=936.01);
mkdirSync('out/bili-feed',{recursive:true});writeFileSync('out/bili-feed/playing.json',s.serialize());
feed.move(1);requests[2].reject(Error('网络连接失败'));await Promise.resolve();assert.match(feed.error,/网络/);writeFileSync('out/bili-feed/error.json',biliFeedScene(host,feed).serialize());
feed.load();requests[3].resolve({ok:true,body:'{}'});await Promise.resolve();assert.match(feed.error,/播放地址/);
feed.load();feed.tick(Date.now()+21000);assert.match(feed.error,/超时/);requests[4].resolve({ok:true,body:JSON.stringify({code:1,data:{play_url:'https://example.invalid/late.mp4'}})});await Promise.resolve();assert.equal(played.length,1);
feed.load();feed.close();requests[5].resolve({ok:true,body:JSON.stringify({code:1,data:{play_url:'https://example.invalid/closed.mp4'}})});await Promise.resolve();assert.equal(played.length,1);assert.ok(stops);
const last=feed.index;feed.move(1);assert.equal(feed.index,last);assert.match(host.lastToast,/最后/);
console.log('PASS feed stale-request rejection, rotated video bounds, network/error/timeout, close cancellation and list boundaries');
// Exercise the actual host touch dispatcher, not just feed.move().
const {readFileSync}=await import('node:fs');
const source=readFileSync(new URL('../ui/src/pages/index.vue',import.meta.url),'utf8').split('<script>')[1].split('</script>')[0].replace(/^import .*;$/gm,'').replace('export default','return');
const page=new Function('OriginalQQ',source)({});
for(const [start,end,expected] of [[500,400,1],[400,500,-1],[400,425,0]]){
 let delta=0;const v={...page.methods,_workspace:'player',_loli:{unlocked:true},_scene:s,_appPages:{biliFeed:{move:d=>delta=d},get:()=>({})},point:e=>e,invalidateCanvas(){},cancelLongPress(){},cancelNavHold(){},dispatch(){}};
 v.touchStart({x:140,y:start});v.touchMove({x:144,y:end});v.touchEnd({x:144,y:end});assert.equal(delta,expected);
}
console.log('PASS actual player touch routing for next, previous and short-swipe cancellation');

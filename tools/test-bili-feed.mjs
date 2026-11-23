import assert from 'node:assert/strict';
import {mkdirSync,writeFileSync} from 'node:fs';
import {BiliFeed,biliFeedScene} from '../ui/src/applications/bilibili/bili-feed.js';
import {NativePlayer} from '../ui/src/system/native-player.js';
import {AppPages} from '../ui/src/applications/legacy/manager.js';
import {videoHoleStyle} from '../ui/src/components/video-hole.js';
import Bili from '../ui/src/applications/bilibili/controller.js';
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
const last=feed.index,toastBefore=host.lastToast,stopsBefore=stops;feed.move(-1);await feed.load();feed.tick(Date.now()+30000);assert.equal(feed.index,last);assert.equal(host.lastToast,toastBefore);assert.equal(stops,stopsBefore,'Closed feed must not stop a later player');
// Rights and account identity must still match when an address arrives.
for(const change of ['rights','account','hidden']){host._hidden=false;host._loli={session:{cookie:'one'}};let allowed=true;manager.allowed=()=>allowed;const pending=new BiliFeed(manager,p);pending.start(p.videos[0]);const request=requests.at(-1);if(change==='rights')allowed=false;else if(change==='account')host._loli.session.cookie='two';else host._hidden=true;request.resolve({ok:true,body:JSON.stringify({code:1,data:{play_url:'https://example.invalid/denied.mp4'}})});await Promise.resolve();assert.equal(played.length,1,'Late URL must not start after '+change);pending.close();}host._hidden=false;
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
for(const portrait of [true,false]){
 const scene=new (s.constructor)(portrait?280:936,portrait?936:280);
 const view={...page.methods,_workspace:'player',_loli:{unlocked:true,page:'desktop'},_scene:scene,_appPages:{get:()=>null,biliFeed:{portrait},closeVideo(){view.closed=true;}},point:event=>event,invalidateCanvas(){}};
 view.touchStart({x:2,y:120});view.touchMove({x:70,y:120});view.touchEnd({x:70,y:120});
 assert.equal(view.closed,true,'The player owns left-edge back even if the retained desktop route is home');
}

const item={bvid:'A',aid:1,title:'山间的清晨',author:'旅行记录',stat:{like:12000,reply:38}};
const related={bvid:'R',aid:2,title:'下一段旅程'};
const inlineHost={...host,_workspace:'port',_loli:{unlocked:true,orientation:'landscape'},animateCanvas(){}};
const inline=new AppPages(inlineHost,{Video:native});inlineHost._appPages=inline;inline.active='bilibili';inline.allowed=()=>true;
inline.pages.bilibili={...p,currentVideo:item,detailRelated:[related],actionCoin(target){this.coinTarget=target;}};
await inline.action({method:'biliPlay'});
assert.equal(inlineHost._workspace,'player');assert.equal(inline.biliFeed.portrait,false);
assert.deepEqual(inline.biliFeed.items,[item,related]);
requests.at(-1).resolve({ok:true,body:JSON.stringify({code:1,data:{play_url:'https://example.invalid/landscape.mp4'}})});await Promise.resolve();
inline.nativePlayer.loading=false;inline.nativePlayer.duration=240000;inline.nativePlayer.position=15000;
const landscape=biliFeedScene(inlineHost,inline.biliFeed),aperture=videoHoleStyle(landscape,966,260),lastPlay=played.at(-1);
const [left,top,width,height]=['left','top','width','height'].map(key=>parseInt(aperture[key],10));
assert.deepEqual(lastPlay.slice(1,7),[top,966-left-width,height,width,true,270]);
assert.ok(landscape.hits.every(hit=>hit.x>=0&&hit.y>=0&&hit.x+hit.w<=936&&hit.y+hit.h<=280));
assert.equal(landscape.at(468,241).payload.method,'biliFeedSeek');
const coin=landscape.hits.find(hit=>hit.payload.method==='biliFeedReact'&&hit.payload.args[0]==='actionCoin');
await inline.action(coin.payload);assert.equal(inline.get().coinTarget,item);
inline.get().coinTarget=null;inline.biliFeed.index=1;await inline.action(coin.payload);assert.equal(inline.get().coinTarget,null);
writeFileSync('out/bili-feed/landscape.json',landscape.serialize());
await inline.action({method:'biliPlaybackDetail',args:[related,'comments']});
assert.equal(inlineHost._workspace,'port');assert.equal(inline.biliFeed,null);assert.equal(inline.get().currentVideo,related);assert.equal(inline.get()._labPanel,'comments');
inline.destroy();

let resolveFolders,posted;
const controller={currentVideo:item,userInfo:{mid:1},beginBiliAction:()=>true,getCsrf:()=>'fixture',getBiliHeaders:()=>({}),resText:r=>r.body,finishBiliAction(){},Fetch:{fetch(url,options){if(!options.body)return new Promise(resolve=>{resolveFolders=resolve;});posted=options.body;return Promise.resolve({body:'{"code":0}'});}},doFavoriteTo:Bili.methods.doFavoriteTo};
Bili.methods.actionFavorite.call(controller,item);controller.currentVideo=related;
resolveFolders({body:'{"code":0,"data":{"list":[{"id":10}]}}'});await Promise.resolve();
assert.equal(new URLSearchParams(posted).get('rid'),'1');
console.log('PASS landscape playback routing, aperture, seek, current-video reactions and delayed favorite target');

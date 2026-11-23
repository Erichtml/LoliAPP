import assert from 'node:assert/strict';
import {LocalMedia,registerMediaService} from '../ui/src/system/services/media.js';
import {createMediaControl} from '../ui/src/applications/legacy/original/res/media-control.js';
const delay=ms=>new Promise(r=>setTimeout(r,ms));
let id=0,s={},commands=[],hits=0;
const native={play(url){hits++;s={id:++id,playing:true,position:0};return id;},state:()=>s,command:(...args)=>commands.push(args)};
const host={_loli:{session:{cookie:'one'},member:{snapshot:()=>({status:'ready',tier:4,validUntil:Date.now()+999999}),refresh:async()=>{}}},invalidateCanvas(){}};
const media=new LocalMedia(host,{Fetch:{fetch(){throw Error('unexpected network');}}},native,null);registerMediaService(media);const c=createMediaControl();
const songs=[0,1].map(i=>({song_mid:'local'+i,title:'song'+i,local_path:'/userdisk/song'+i+'.mp3'}));
await c.command({action:'play_list',list:songs});await delay(30);assert.equal(hits,1);assert.equal((await c.state()).queue.length,2);s={...s,playing:false,end_reason:'eos'};media.poll();media.poll();await delay(30);assert.equal(hits,2);assert.equal(media.index,1);
await c.command({action:'toggle'});assert.equal(media.paused,true);assert.equal(commands.at(-1)[0],'pause');await c.command({action:'toggle'});assert.equal(commands.at(-1)[0],'resume');
s={...s,playing:false,paused:true,end_reason:'bt_drop'};media.poll();await delay(10);assert.equal(hits,2);assert.equal(media.paused,true);
await assert.rejects(c.command({action:'seek',position:-1}),/定位/);await c.command({action:'set_speed',value:1.5});assert.equal(media.speed,1.5);await c.command({action:'set_volume',value:.4});assert.equal(media.volume,.4);
media.reset();assert.equal((await c.state()).queue.length,0);assert.equal(media.id,0);assert.equal(media.credentials,null);
let denied=false;host._loli.member.snapshot=()=>({status:'guest'});try{await c.command({action:'play_song',song:{song_mid:'online',play_url:'https://example.com/1.mp3'}});}catch(e){denied=true;}assert.equal(denied,true);
await c.command({action:'play_song',song:songs[0]});await delay(10);s={...s,end_reason:'error',playing:false,error:'decode failed'};media.poll();assert.equal(media.loading,false);assert.match(media.error,/decode/);assert.equal(media.id,0);
// A slow address resolution must not start audio after video/voice takes ownership.
media.resolver.fetchUrlAndPlay=()=>{};media.begin(0);await delay(10);assert.equal(media.loading,true);media.interrupt();const before=hits;media.start('https://example.com/stale');assert.equal(hits,before);assert.equal(media.paused,true);
media.begin(0);await delay(10);media.resolveAt=Date.now()-41000;media.poll();assert.match(media.error,/超时/);
// The newest user request wins even when authorization finishes out of order.
let auth=[];media.authorize=()=>new Promise(resolve=>auth.push(resolve));const first=c.command({action:'play_song',song:songs[0]}).catch(e=>e);await delay(2);const second=c.command({action:'play_song',song:songs[1]});await delay(2);auth[1]();await second;auth[0]();assert.ok(await first instanceof Error);assert.equal(media.queue[0].song_mid,songs[1].song_mid);
media.destroy();registerMediaService(null);await assert.rejects(c.state(),/未就绪/);
console.log('PASS shared local media queue, exact-once EOS, Bluetooth pause, controls, entitlement, reset, failure and teardown');

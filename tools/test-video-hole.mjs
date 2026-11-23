import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {videoHoleStyle} from '../ui/src/components/video-hole.js';
import {Scene} from '../ui/src/components/scene.js';
import {videoViewport} from '../ui/src/system/native-player.js';
for(const [w,h] of [[936,280],[966,260],[960,280]])for(const portrait of [false,true]){
 const s=new Scene(portrait?280:936,portrait?936:280);s.portrait=portrait;s.add('videoHole',0,portrait?64:44,portrait?280:936,portrait?680:168,{});
 const style=videoHoleStyle(s,w,h),r=Object.fromEntries(['left','top','width','height'].map(k=>[k,parseFloat(style[k])]));
 assert.ok(r.left>=0&&r.top>=0&&r.left+r.width<=w&&r.top+r.height<=h);
 const logical=JSON.parse(s.serialize(portrait?h:w,portrait?w:h))[0];
 assert.deepEqual(r,portrait?{left:logical.y,top:h-logical.x-logical.w,width:logical.h,height:logical.w}:{left:logical.x,top:logical.y,width:logical.w,height:logical.h});
 const native=videoViewport(w,h,portrait);
 assert.deepEqual(native,{x:r.top,y:w-r.left-r.width,w:r.height,h:r.width});
 if(portrait){assert.equal(r.top,0);assert.equal(r.height,h);}
 s.commands=[];assert.equal(videoHoleStyle(s,w,h).left,'-2px','Closing must park the persistent hole');
}
const template=readFileSync(new URL('../ui/src/pages/index.vue',import.meta.url),'utf8').split('</template>')[0];
assert.match(template,/<hole :style="hostVideoHole" @touchstart="touchStart" @touchmove="touchMove" @touchend="touchEnd"/);
assert.doesNotMatch(template,/<hole[^>]*v-if/);
console.log('PASS host/native video apertures match across orientation and cfg sizes, touch forwarding, parked close');

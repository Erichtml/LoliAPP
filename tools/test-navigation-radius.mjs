import assert from 'node:assert/strict';
import {NavigationMotion} from '../ui/src/framework/navigation-motion.js';
import {Scene} from '../ui/src/framework/scene.js';
for(const [w,h] of [[936,280],[280,936],[1280,400]])for(const commit of [false,true]){
 const motion=new NavigationMotion();motion.begin('home','task://navigation?1',w,h);
 const expected=20/280;let previous=Infinity;
 function verify(now){const scene=new Scene(w,h);motion.compose(scene,now);const c=scene.commands.at(-1);assert.equal(c.kind,'image');assert.ok(Math.abs(c.radius/Math.min(c.w,c.h)-expected)<1e-10);assert.equal(c.radius,motion.state.value.radius);return c;}
 for(const d of [32,60,100,180,260]){motion.follow(d,0,-d);const c=verify(0);assert.ok(c.radius<=previous,'Dragging upward must not inflate corners');previous=c.radius;}
 const last=verify(0);motion.finish(commit,100);assert.deepEqual(verify(100),last,'Release must keep exact geometry');
 for(const t of [130,180,230,290])verify(t);
 motion.compose(new Scene(w,h),500);assert.equal(motion.active,false);
}
console.log('PASS proportional corner radius across drag, release, cancellation, orientation and cfg scales');

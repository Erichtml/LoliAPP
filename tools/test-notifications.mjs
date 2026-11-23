import assert from 'node:assert/strict';
import {NotificationCenter} from '../ui/src/system/services/notifications.js';
const disk=new Map(),n=new NotificationCenter({read:k=>disk.get(k),write:(k,v)=>disk.set(k,v)});
assert.equal(n.push({title:'hello',route:'chaty',desc:'one',_mergeKey:'user',id:'1'}),true);assert.equal(n.push({title:'hello',route:'chaty',desc:'one',_mergeKey:'user',id:'1'}),false);assert.equal(n.entries.length,1);n.push({title:'hello',route:'chaty',desc:'two',_mergeKey:'user',id:'2'});assert.equal(n.entries[0].count,2);assert.equal(n.badge(4),6);n.read(n.entries[0].id);assert.equal(n.badge(4),4);n.mute('chaty');assert.equal(n.push({title:'muted',route:'chaty',desc:'three'}),false);assert.equal(n.entries.length,2);n.clear('chaty');assert.equal(n.entries.length,0);for(let i=0;i<200;i++)n.push({title:'n'+i,route:'qq'});assert.equal(n.entries.length,120);n.clear();assert.equal(n.badge(),0);assert.equal(new NotificationCenter({read:k=>disk.get(k)}).entries.length,0,'Private message previews must not leak into disk or another account');n.destroy();assert.equal(n.push({title:'late'}),false);console.log('PASS bounded local notifications, deduplication, merge, read, mute, clear, badges and ephemeral previews');

const center=new NotificationCenter(null);
center.push({title:'新版本',route:'update',_mergeKey:'release',id:'1'});
assert.equal(center.visibleBanner(false,1000),null);
assert.equal(center.visibleBanner(true,1200).route,'update');
center.push({title:'其他消息',route:'qq'});
assert.equal(center.visibleBanner(true,1500).route,'update');
assert.equal(center.visibleBanner(true,9000),null);
assert.equal(center.entries.length,2,'Banner expiry keeps notifications in the history');
center.reset();assert.equal(center.entries.length,1);assert.equal(center.entries[0].route,'update');

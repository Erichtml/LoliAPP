import assert from 'node:assert/strict';
import {stepScroll} from '../ui/src/components/scroll.js';
assert.equal(stepScroll(10,-2,32,500).offset,0);
assert.equal(stepScroll(490,2,32,500).velocity,0);
assert.equal(stepScroll(100,1,30000,500).offset,132);
let p={offset:0,velocity:2};for(let i=0;i<100;i++)p=stepScroll(p.offset,p.velocity,16,500);assert.equal(p.velocity,0);assert.ok(p.offset>150&&p.offset<300);
console.log('PASS frame-loop inertia decays, clamps and cannot catch up after hide');

import assert from 'node:assert/strict';
import {configureHostPage} from '../ui/src/compat/falcon/host-page.js';
import {createSystemVolume} from '../ui/src/compat/x7/system-volume.js';
let calls=[];assert.equal(configureHostPage({$npage:{setSupportBack:v=>calls.push(['back',v]),setSupportTopPanel:v=>calls.push(['top',v])}}),true);assert.deepEqual(calls,[['back',false],['top',false]]);assert.equal(configureHostPage({}),false);
let level=37;const volume=createSystemVolume(name=>{assert.equal(name,'volume');return {Volume:class {getVolume(){return level;}setVolume(v){level=v;}}};},{exec(){throw Error('Must not bypass system manager');}});
assert.deepEqual(await volume.read(),{value:.37,source:'system'});assert.equal(volume.write(.623),.62);assert.equal(level,62);assert.equal((await volume.read()).value,.62);assert.throws(()=>volume.write(NaN));
const fail=createSystemVolume(()=>{throw Error();},{exec:()=>({code:1,output:''})});await assert.rejects(fail.read());assert.throws(()=>fail.write(.5));
console.log('PASS native page gesture policy, real system volume scale, readback and unsupported-device errors');

let listener,removed=0;const signal={on(fn){listener=fn;return 71;},off(token){assert.equal(token,71);listener=null;removed++;}};
const asyncVolume=createSystemVolume(()=>({Volume:class{constructor(){this.callBackVolumeValue=signal;}getVolume(){assert.equal(typeof listener,'function');queueMicrotask(()=>listener(43));}setVolume(){}}}),null);
const first=asyncVolume.read();assert.equal(asyncVolume.read(),first);assert.deepEqual(await first,{value:.43,source:'system'});assert.equal(listener,null);assert.equal(removed,1);
const timeoutVolume=createSystemVolume(()=>({Volume:class{constructor(){this.callBackVolumeValue=signal;}getVolume(){}}}),null);await assert.rejects(timeoutVolume.read(),/超时/);assert.equal(listener,null);assert.equal(removed,2);
console.log('PASS signal subscription, concurrent reads, cleanup and bounded timeout');

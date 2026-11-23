import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const source=readFileSync(new URL('../ui/src/pages/index.vue',import.meta.url),'utf8').split('<script>')[1].split('</script>')[0].replace(/^import .*;$/gm,'').replace('export default','return');
let now=0,presents=0;
const page=new Function('OriginalQQ','display','Date','saveDraft','pauseTransfer',source)({}, {stop(){}}, {now:()=>now},()=>{},()=>{});
const v={...page.methods,_sizeCheckedAt:10000,_alive:true,_hidden:false,_canvasReady:true,_sceneDirty:false,_lastScene:'[]',_transitionStart:-1000,_transitionProgress:1,_presentRetries:3,_presentRetryAt:0,_frameStats:{},_pixels:{},_ctx:{putImageData(){presents++;}},_imageQueue:[],_pollImages(){},_defer(){},_stopMediaSweep(){},_stopImageJobs(){},disconnectWS(){}};
for(const t of [0,100,250,500,750,1000,10000]){now=t;v.paint();}
assert.equal(presents,0);
v._presentRetries=3;v.suspendCanvas();assert.equal(v._presentRetries,0);assert.equal(v._canvasReady,false);
assert.ok(!source.includes('putImageData'));
assert.ok(!readFileSync(new URL('../ui/src/pages/index.vue',import.meta.url),'utf8').includes('<canvas '));
console.log('PASS direct display has no Canvas, idle pixel submits or full-frame JS allocations');

import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const script=readFileSync(new URL('../ui/src/pages/player.vue',import.meta.url),'utf8').split('<script>')[1].split('</script>')[0].replace(/^import .*;$/gm,'').replace('export default','return');
let reads=0;const Frame={displayConfig(){reads++;return {width:1024,height:320};}};
const page=new Function('Frame','require','isCvi',script)(Frame,()=>'',false);
const d=page.data();assert.equal(d.screenWidth,1024);assert.equal(d.screenHeight,320);
const v={...d,calculateLayout(){this.layout=true;},shell:{getScreenSize(){throw Error('must not read system sizes');}}};page.methods.getScreenSize.call(v);assert.equal(v.layout,true);assert.equal(v.screenWidth,1024);assert.equal(reads,3);
console.log('PASS player initialization and resize use only Frame.displayConfig');

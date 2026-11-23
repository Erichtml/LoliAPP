import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const source=readFileSync(new URL('../ui/src/pages/index.vue',import.meta.url),'utf8').split('<script>')[1].split('</script>')[0].replace(/^import .*;$/gm,'').replace('export default','return');
const page=new Function('OriginalQQ','setTimeout','display',source)({},fn=>{fn();return 1;},{screenshot(path){runs++;assert.equal(closed,1);assert.equal(painted,1);assert.ok(path.startsWith('/userdisk/Pictures/Screenshots/Loli-'));}});
let closed=0,painted=0,runs=0,message='';
const v={...page.methods,_alive:true,_hidden:false,_motion:{reset(){}},closeControl(){closed++;},paint(){painted++;},toast(s){message=s;},_systemSettings:{async run(){throw new Error('Host screenshots must not be used with native overlay');}}};
await Promise.all([v.captureScreen(),v.captureScreen()]);assert.equal(runs,1);assert.ok(message.includes('截图已保存'));assert.equal(v._captureBusy,false);
v._hidden=true;await v.captureScreen();assert.equal(runs,1,'Do not capture another foreground application after hiding');
console.log('PASS capture hides controls, presents source page, prevents duplicate saves and cancels on hide');

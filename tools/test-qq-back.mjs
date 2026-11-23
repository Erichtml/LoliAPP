import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {qqMobileAction} from '../ui/src/applications/qq/mobile-actions.js';
import {Scene} from '../ui/src/components/scene.js';
import {mobileQQScene} from '../ui/src/applications/qq/mobile.js';
const source=readFileSync(new URL('../ui/src/pages/index.vue',import.meta.url),'utf8').split('<script>')[1].split('</script>')[0].replace(/^import .*;$/gm,'').replace('export default','return');
const page=new Function('OriginalQQ','qqMobileAction',source)({},qqMobileAction);
for(const portrait of [false,true])for(const input of ['button','gesture']){
 let dirty=0;const writes=new Map();
 const v={...page.methods,_workspace:'qq',_loli:{unlocked:true},_qqMobileChat:true,currentChat:{id:'123',type:'private',name:'测试'},_draft:'保留的草稿',pendingImages:[],_qqSelecting:true,_qqSelected:['1'],_scene:new Scene(portrait?280:936,portrait?936:280),$qqDbase:{read:()=>null,write:(k,v)=>writes.set(k,v)},invalidateCanvas(){dirty++;},animateCanvas(){},toast(t){throw Error(t);},point:e=>e,cancelLongPress(){},cancelNavHold(){}};
 if(input==='button')await v.dispatch({action:'qqMobileBack'});
 else{v.touchStart({x:2,y:120});v.touchMove({x:70,y:121});v.touchEnd({x:70,y:121});await Promise.resolve();}
 assert.equal(v._qqMobileChat,false,input+' must leave the QQ chat');assert.equal(v._qqSelecting,false);assert.deepEqual(v._qqSelected,[]);assert.equal(v._draft,'保留的草稿');assert.ok(writes.size);assert.ok(dirty);assert.equal(v._workspace,'qq');assert.equal(v._navigationMotion,undefined);
}
console.log('PASS real QQ dispatch for back button and edge gesture, both orientations, draft retention and selection cleanup');

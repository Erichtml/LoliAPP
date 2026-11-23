import assert from 'node:assert/strict';
import {createController} from '../ui/src/system/controller.js';
import {AppPages} from '../ui/src/applications/legacy/manager.js';
import {mobilePortScene} from '../ui/src/applications/legacy/mobile.js';
import {LoliModel} from '../ui/src/system/model.js';
import Shop from '../ui/src/applications/shop/controller.js';

// Exercise actual rendered hits through the action dispatcher and shop methods.
// No network, installer or hardware side effects are performed by these mocks.
for(const orientation of ['landscape','portrait']){
 for(const [id,version,name] of [['8001687764241341','2.2.1','LoliAPP'],['8001687764241362','0.5.86','计算器']]){
  const url='https://sq.loliyc.com/a/posc/apps/'+id+'.'+version.replaceAll('.','_')+'.amr';
  const channel={name:'x7/aarch64',url},item={id,name,version,channels:[channel]};
  const downloads=[],operations=[],toasts=[];
  const p=createController(Shop,{
   _pageAlive:true,_labPanel:'shop',_labItem:item,
   Fetch:{downloadFile(...args){downloads.push(args);return 17;}},
   startDlPoll(){},toast(message){toasts.push(message);},
   _localInstaller:{async operate(...args){operations.push(args);}},
   isInstalled:()=>true,
  },()=>{});
  const host={_loli:{orientation},_appPages:{allowed:()=>true},canvasImage:()=>'',animateCanvas(){},toast(message){toasts.push(message);}};
  const manager={active:'shop',get:()=>p,allowed:()=>true,host};
  let scene=mobilePortScene(host,'shop',p);
  const download=scene.hits.find(hit=>hit.payload?.method==='downloadAndInstall');
  assert.ok(download,'download must be visible in '+orientation);
  await AppPages.prototype.action.call(manager,download.payload);
  assert.equal(downloads.length,1,'rendered download must reach Fetch in '+orientation+': '+toasts.join('; '));
  assert.equal(downloads[0][0],url,'Fetch must receive a URL string');
  assert.deepEqual(download.payload.args,[url,item,channel],'app identity and channel must survive dispatch');
  assert.equal(downloads[0][1],'/userdisk/Favorite/'+id+'.'+version.replaceAll('.','_')+'.amr');
  assert.equal(p.dlCurrentCh,channel);
  assert.equal(channel._downloading,true);
  p._cleanDownloadState(channel);
  assert.equal(channel._downloading,false);

  item.channels=[];
  scene=mobilePortScene(host,'shop',p);
  const open=scene.hits.find(hit=>hit.payload?.method==='startApp');
  assert.ok(open,'installed app must have open action');
  assert.deepEqual(open.payload.args,[id],'AppID must not be nested in an array');
  await AppPages.prototype.action.call(manager,open.payload);
  assert.deepEqual(operations,[['start',id]]);

  p.downloadAndInstall('javascript:alert(1)',item,null);
  assert.equal(downloads.length,1,'invalid protocols must still be rejected');
  assert.equal(p.dlActive,false);
  assert.ok(toasts.includes('下载地址无效'));
  p.$destroy();
 }
}
// Follow the real shop completion hook and installer confirmation into desktop storage.
const store=new Map(),appid='123456789',manualId='123456788';
let packages=[],manifest={appid,version:'1.0.0'};
const bridge={Dbase:{read:key=>store.get(key),write:(key,value)=>store.set(key,value)},Shell:{exec:()=>JSON.stringify(packages)}};
const model=new LoliModel(bridge,async()=>({}),()=>{});model.unlocked=true;
model.installer.io={
 async readManifest(){return JSON.stringify(manifest);},
 async install(){packages.push({...manifest,supportUnInstall:true});return '{"ret":0}';},
 async operate(operation,id){assert.equal(operation,'uninstall');packages=packages.filter(app=>app.appid!==id);return '{"ret":0}';},
 pause(){},
};
const p=createController(Shop,{_pageAlive:true,_localInstaller:model.installer,Dbase:bridge.Dbase,loadDeviceApps(){},toast(){}},()=>{});
const path='/userdisk/Favorite/app.amr';
await p._finishInstall(path,{id:manualId},null);
assert.equal(model.available('').some(app=>app.appid===appid),false,'Mismatched AMR cannot add a shortcut');
await p._finishInstall(path,{id:appid},null);
assert.ok(model.available('').some(app=>app.appid===appid));
assert.deepEqual(store.get('apps_shop_installed'),[appid]);
manifest={appid:manualId,version:'1.0.0'};
await model.installer.install(path);
assert.equal(model.available('').some(app=>app.appid===manualId),false,'Manual installation does not create a shop shortcut');
const reopened=new LoliModel(bridge,async()=>({}),()=>{});reopened.unlocked=true;reopened.refreshRegistry();
assert.deepEqual(reopened.available('').filter(app=>app.appid).map(app=>app.appid),[appid]);
reopened.destroy();
await p.uninstallApp(appid);
assert.deepEqual(store.get('apps_shop_installed'),[]);
assert.equal(model.available('').some(app=>app.appid===appid),false);
p.$destroy();model.destroy();
console.log('PASS shop rendered download/open actions, URL/AppID/channel arguments, state cleanup and protocol validation in both orientations');

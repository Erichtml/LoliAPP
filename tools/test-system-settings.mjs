import assert from 'node:assert/strict';
import {mkdirSync,writeFileSync} from 'node:fs';
import {SystemSettings,shellQuote,wifiStatus,wifiNetworks,bluetoothDevices} from '../ui/src/compat/x7/system-settings.js';
import {systemSettingsScene} from '../ui/src/applications/settings/system-settings-view.js';
const raw='wpa_state=COMPLETED\nssid=Home=5G\nip_address=192.168.1.2\nAA:BB:CC:DD:EE:FF\t2412\t-70\t[WPA2-PSK-CCMP][ESS]\tHome=5G\n00:11:22:33:44:55\t2412\t-40\t[WPA2-PSK-CCMP][ESS]\tHome=5G';
assert.equal(wifiStatus(raw).ssid,'Home=5G');assert.equal(wifiNetworks(raw).length,1);assert.equal(wifiNetworks(raw)[0].signal,-40);
assert.deepEqual(bluetoothDevices('Device AA:BB:CC:DD:EE:FF My headphones'),[{address:'AA:BB:CC:DD:EE:FF',name:'My headphones'}]);assert.equal(shellQuote("a'b"),"'a'\\''b'");
const c=new SystemSettings(null,()=>{});let command='';c.action=async value=>{command=value;};
await c.connect({ssid:"Guest'$(touch /tmp/nope)",flags:'[WPA2]'},"p'$(id)word");assert.ok(command.includes('trap'));assert.ok(command.includes("'\\''"));assert.ok(!command.includes("Guest'$("));await assert.rejects(c.connect({ssid:'x',flags:'WEP'},'12345678'));await assert.rejects(c.connect({ssid:'x',flags:'WPA2'},'short'));await assert.rejects(c.connect({ssid:'x',flags:'WPA2'},'12345678\n'));
await assert.rejects(c.connect({ssid:'x',flags:'WPA2'},''));
c.selected={address:'AA; bad'};assert.throws(()=>c.device('connect'));
const dir=new URL('../out/system-settings/',import.meta.url);mkdirSync(dir,{recursive:true});
c.status=wifiStatus(raw);c.networks=wifiNetworks(raw);c.devices=bluetoothDevices('Device AA:BB:CC:DD:EE:FF My headphones');c.selected=null;c.bluetooth={powered:true,name:'词典笔'};
for(const orientation of ['landscape','portrait'])for(const tab of ['wifi','bluetooth','sound','display']){c.tab=tab;const s=systemSettingsScene({_systemSettings:c,_loli:{orientation,brightness:.8},_systemLevel:.4});for(const hit of s.hits)assert.ok(hit.x>=0&&hit.y>=0&&hit.x+hit.w<=s.w&&hit.y+hit.h<=s.h);writeFileSync(new URL(orientation+'-'+tab+'.json',dir),s.serialize());}
// Firmware may report pclose=-1 even when its child succeeded.
const native=new SystemSettings({execAsync:async()=>({code:-1,output:'hello\n__LFL_EXIT__0\n'})},()=>{});assert.equal(await native.run('true'),'hello');
native.shell.execAsync=async()=>({code:-1,output:'failed\n__LFL_EXIT__1\n'});await assert.rejects(native.run('false'));
const pendingController=new SystemSettings({execAsync:()=>new Promise(()=>{})},()=>{});const pending=pendingController.run('true');pendingController.pause();await assert.rejects(pending,/页面已关闭/);assert.equal(pendingController.jobs.size,0);
const race=new SystemSettings(null,()=>{});race.tab='bluetooth';let finishInfo;
race.run=cmd=>cmd.includes(' info ')?new Promise(resolve=>{finishInfo=resolve;}):Promise.resolve('Powered: yes');
race.selected={address:'AA:BB:CC:DD:EE:FF'};const oldRefresh=race.refresh();await Promise.resolve();const current={address:'11:22:33:44:55:66'};race.selected=current;finishInfo('Connected: yes\nPaired: yes');await oldRefresh;
assert.equal(race.selected,current);assert.equal(race.busy,false);
console.log('PASS system parsers, credential quoting, partial-network cleanup, Bluetooth validation, page bounds, child exit status and cancellation');

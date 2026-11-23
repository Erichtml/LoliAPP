import {ShellJobs,shellQuote} from "./shell-jobs";
export {shellQuote} from "./shell-jobs";

export function wifiStatus(raw){const data={};String(raw).split(/\r?\n/).forEach(line=>{const i=line.indexOf('=');if(i>0)data[line.slice(0,i)]=line.slice(i+1);});return data;}
export function wifiNetworks(raw){const found=new Map();String(raw).split(/\r?\n/).forEach(line=>{const fields=line.split('\t');if(fields.length<5||!/^([a-f\d]{2}:){5}[a-f\d]{2}$/i.test(fields[0]))return;const item={bssid:fields[0],signal:Number(fields[2]),flags:fields[3],ssid:fields.slice(4).join('\t')};if(item.ssid&&(!found.has(item.ssid)||found.get(item.ssid).signal<item.signal))found.set(item.ssid,item);});return [...found.values()].sort((a,b)=>b.signal-a.signal);}
export function bluetoothDevices(raw){return String(raw).split(/\r?\n/).map(line=>line.match(/^Device ((?:[A-F\d]{2}:){5}[A-F\d]{2}) (.+)$/i)).filter(Boolean).map(m=>({address:m[1],name:m[2]}));}
const address=value=>{if(!/^(?:[a-f\d]{2}:){5}[a-f\d]{2}$/i.test(value))throw Error('无效设备地址');return value;};
// Commands run outside the UI thread; only short file reads use the bridge.
export class SystemSettings extends ShellJobs {
 constructor(shell,changed){super(shell);this.changed=changed;this.tab='wifi';this.busy=false;this.error='';this.status={};this.networks=[];this.devices=[];this.bluetooth={};this.sequence=0;this.epoch=0;this.selected=null;}

 async refresh(){
  const epoch=++this.epoch;this.busy=true;this.error='';this.changed();
  const tab=this.tab,current=()=>epoch===this.epoch&&tab===this.tab;
  try{if(tab==='wifi'){const raw=await this.run('wpa_cli -i wlan0 status; wpa_cli -i wlan0 scan_results');if(!current())return;this.status=wifiStatus(raw);this.networks=wifiNetworks(raw);}else if(tab==='bluetooth'){const raw=await this.run('bluetoothctl show; bluetoothctl devices');if(!current())return;this.bluetooth={powered:/Powered: yes/.test(raw),name:(raw.match(/Alias: (.+)/)||[])[1]||'蓝牙'};this.devices=bluetoothDevices(raw);const selected=this.selected;if(selected){try{const info=await this.run('bluetoothctl info '+address(selected.address));if(current()&&this.selected===selected)this.selected={...selected,connected:/Connected: yes/.test(info),paired:/Paired: yes/.test(info)};}catch(e){if(current()&&this.selected===selected)throw e;}}}}catch(e){if(current())this.error=e.message;}finally{if(epoch===this.epoch){this.busy=false;this.changed();}}
 }
 async action(command,seconds){if(this.busy)return;this.busy=true;this.error='';this.changed();try{await this.run(command,seconds);}catch(e){this.error=e.message;this.busy=false;this.changed();return;}this.busy=false;await this.refresh();}
 scan(){return this.tab==='wifi'?this.action('wpa_cli -i wlan0 scan; sleep 2'):this.action('bluetoothctl --timeout 6 scan on',9);}
 wifiManage(operation){const id=this.status.id;if(!/^\d+$/.test(id||''))return;if(operation==='disconnect'){this.selected=null;return this.action('wpa_cli -i wlan0 disconnect');}if(operation==='forget'){this.selected=null;return this.action('wpa_cli -i wlan0 remove_network '+id+'; wpa_cli -i wlan0 save_config');}}
 power(){return this.action('bluetoothctl power '+(this.bluetooth.powered?'off':'on'));}
 device(operation){if(!this.selected||!['connect','disconnect','pair','remove'].includes(operation))return;return this.action('bluetoothctl --agent NoInputNoOutput --timeout 12 '+operation+' '+address(this.selected.address),14);}
 async connect(network,password){
  if(this.busy)return;
  if(/WPA/.test(network.flags)&&!password)throw Error('此网络需要密码');
  if(/WEP|EAP/.test(network.flags))throw Error('此网络认证方式暂不支持');
  if(/[\x00-\x1f\x7f]/.test(password))throw Error('密码不能包含控制字符');
  if(password&&!(password.length>=8&&password.length<=63)&&!/^[a-f\d]{64}$/i.test(password))throw Error('密码需要 8–63 个字符');
  const ssid=Array.from(unescape(encodeURIComponent(network.ssid))).map(c=>c.charCodeAt(0).toString(16).padStart(2,'0')).join('');
  // All untrusted values remain single shell arguments. Remove incomplete entries on failure.
  const psk=/^[a-f\d]{64}$/i.test(password)?password:'"'+String(password).replace(/\\/g,'\\\\').replace(/"/g,'\\"')+'"';
  const command='set -e; id=$(wpa_cli -i wlan0 add_network); case "$id" in ""|*[!0-9]*) exit 1;; esac; trap \'wpa_cli -i wlan0 remove_network "$id" >/dev/null\' EXIT; '+
   'test "$(wpa_cli -i wlan0 set_network "$id" ssid '+shellQuote(ssid)+')" = OK; '+
   'test "$(wpa_cli -i wlan0 set_network "$id" '+(password?'psk '+shellQuote(psk):'key_mgmt NONE')+')" = OK; '+
   'test "$(wpa_cli -i wlan0 enable_network "$id")" = OK; trap - EXIT; wpa_cli -i wlan0 select_network "$id"; wpa_cli -i wlan0 save_config; sleep 2';
  return this.action(command,8);
 }
 pause(){this.epoch++;this.busy=false;super.pause();}
}

import {SystemSettings} from './system-settings';
// Read-only, bounded probes. No scans, pairing or connectivity changes.
export const STATUS_COMMAND=`printf '__BATTERY__\\n'; for d in /sys/class/power_supply/*; do [ -r "$d/type" ] || continue; [ "$(cat "$d/type")" = Battery ] || continue; cat "$d/capacity" 2>/dev/null; cat "$d/status" 2>/dev/null; break; done; printf '__WIFI__\\n'; timeout 2 wpa_cli -i wlan0 status 2>/dev/null | grep '^wpa_state='; printf '__BT__\\n'; timeout 2 bluetoothctl show 2>/dev/null | grep 'Powered:'; printf '__END__\\n'; true`;
export function parseDeviceStatus(raw){
 const section=(a,b)=>{const start=raw.indexOf(a);if(start<0)return '';const end=raw.indexOf(b,start+a.length);return end<0?'':raw.slice(start+a.length,end).trim();};
 raw=String(raw||'');const battery=section('__BATTERY__','__WIFI__'),wifi=section('__WIFI__','__BT__'),bt=section('__BT__','__END__');
 const lines=battery.split(/\r?\n/),level=/^\d{1,3}$/.test(lines[0])?Number(lines[0]):null;
 return {battery:level!==null&&level<=100?level:null,charging:/^Charging$/mi.test(battery),wifi:/^wpa_state=COMPLETED$/m.test(wifi)?true:/^wpa_state=/m.test(wifi)?false:null,bluetooth:/Powered: yes/.test(bt)?true:/Powered: no/.test(bt)?false:null};
}
export class DeviceStatus {
 constructor(shell,changed){this.runner=new SystemSettings(shell,()=>{});this.changed=changed;this.value={battery:null,charging:false,wifi:null,bluetooth:null};this.next=0;this.pending=false;this.epoch=0;}
 async refresh(now=Date.now()){
  if(this.pending||now<this.next)return;this.pending=true;this.next=now+30000;const epoch=this.epoch;
  try{const raw=await this.runner.run(STATUS_COMMAND,6);if(epoch!==this.epoch)return;this.value=parseDeviceStatus(raw);this.changed(this.value);}catch(e){if(epoch===this.epoch){this.value={battery:null,charging:false,wifi:null,bluetooth:null};this.changed(this.value);}}
  finally{if(epoch===this.epoch)this.pending=false;}
 }
 pause(){this.epoch++;this.pending=false;this.next=0;this.runner.pause();}
}

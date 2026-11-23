import {createStatusReader} from '../compat/device';
export {STATUS_COMMAND,parseDeviceStatus} from '../compat/x7/device-status';
export class DeviceStatus {
 constructor(shell,changed,reader=createStatusReader(shell)){this.runner=reader;this.changed=changed;this.value={battery:null,charging:false,wifi:null,bluetooth:null};this.next=0;this.pending=false;this.epoch=0;}
 async refresh(now=Date.now()){
  if(this.pending||now<this.next)return;this.pending=true;this.next=now+30000;const epoch=this.epoch;
  try{const value=await this.runner.read();if(epoch!==this.epoch)return;this.value=value;this.changed(this.value);}catch(e){if(epoch===this.epoch){this.value={battery:null,charging:false,wifi:null,bluetooth:null};this.changed(this.value);}}
  finally{if(epoch===this.epoch)this.pending=false;}
 }
 pause(){this.epoch++;this.pending=false;this.next=0;this.runner.pause();}
}

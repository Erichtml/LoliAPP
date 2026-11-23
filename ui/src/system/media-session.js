import {createMediaControl} from '../applications/legacy/original/res/media-control';

// The existing local playback service owns the actual audio session.
export class MediaSession {
 constructor(fetch,allowed,changed){this.control=createMediaControl(fetch);this.allowed=allowed;this.changed=changed;this.state=null;this.busy=false;this.error='';this.epoch=0;}
 reset(){this.epoch++;this.state=null;this.error='';this.busy=false;}
 async update(toggle){
  if(this.busy||!this.allowed()||(toggle&&!this.state?.nowPlaying?.song_mid))return;
  this.busy=true;this.error='';const epoch=this.epoch;this.changed();
  try{if(toggle)await this.control.command({action:'toggle'});if(epoch!==this.epoch||!this.allowed())return;const state=await this.control.state();if(epoch===this.epoch&&this.allowed())this.state=state;}
  catch(e){if(epoch===this.epoch){this.state=null;this.error='本机播控暂不可用';}}
  finally{if(epoch===this.epoch){this.busy=false;this.changed();}}
 }
 refresh(){return this.update(false);}
 toggle(){return this.update(true);}
}

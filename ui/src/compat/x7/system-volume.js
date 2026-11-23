// Use the firmware volume manager so the OS, amplifier and volume UI stay in sync.
export function createSystemVolume(load,shell){
 let native=null,moduleKeys=[],initializationError='';
 try{const mod=load('volume');moduleKeys=Object.keys(mod||{});const Type=mod.Volume||mod.default;native=typeof Type==='function'?new Type():Type;}catch(e){initializationError=String(e.message||e);}
 let pending=null;
 function read(){
  if(native&&typeof native.getVolume==='function'){
   if(pending)return pending;
   const request=new Promise((resolve,reject)=>{
    let done=false,timer=null,token;
    const signal=native.callBackVolumeValue;
    const receive=raw=>{const value=typeof raw==='number'?raw:raw&&(raw.volume!==undefined?raw.volume:raw.value);if(!Number.isFinite(value)||value<0||value>100)return;finish(null,{value:value/100,source:'system'});};
    const finish=(error,value)=>{if(done)return;done=true;if(timer!==null)clearTimeout(timer);try{if(signal&&typeof signal.off==='function')signal.off(token!==undefined?token:receive);}catch(e){}if(error)reject(error);else resolve(value);};
    try{
     if(signal&&typeof signal.on==='function')token=signal.on(receive);
     timer=setTimeout(()=>finish(Error('等待系统音量回调超时')),1200);
     const result=native.getVolume();if(result!==undefined)receive(result);
    }catch(e){finish(e);}
   });
   pending=request;request.then(()=>{if(pending===request)pending=null;},()=>{if(pending===request)pending=null;});return request;
  }
  try{
   if(!shell||typeof shell.exec!=='function')throw Error('系统音量接口不可用');
   const r=shell.exec('amixer -c 0 sget Master 2>/dev/null');
   if(r&&r.code!==undefined&&r.code!==0)throw Error('设备不支持音量读取');
   const m=String(r&&r.output||'').match(/\[(\d+)%\]/);if(!m)throw Error('设备没有可用的音量读数');
   return Promise.resolve({value:Math.max(0,Math.min(100,Number(m[1])))/100,source:'alsa'});
  }catch(e){return Promise.reject(e);}
 }
 function write(value){
  if(!Number.isFinite(value))throw Error('无效的音量');const percent=Math.round(Math.max(0,Math.min(1,value))*100);
  if(native&&typeof native.setVolume==='function')native.setVolume(percent);
  else{const r=shell.exec('amixer -c 0 -q sset Master '+percent+'% 2>/dev/null');if(!r||r.code!==0)throw Error('设备不支持音量调节');}
  return percent/100;
 }
 return {read,write,inspect:()=>({moduleKeys,initializationError,nativeType:typeof native,getType:native&&typeof native.getVolume,setType:native&&typeof native.setVolume})};
}

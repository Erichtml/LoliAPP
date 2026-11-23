import {setTimeout,clearTimeout} from '../falcon/runtime-timers';
export const shellQuote=s=>"'"+String(s).replace(/'/g,"'\\''")+"'";

export class ShellJobs {
 constructor(shell){this.shell=shell;this.jobs=new Set();}
 run(command,seconds=8){
  const shell=this.shell;
  if(!shell||typeof shell.execAsync!=='function')return Promise.reject(Error('固件不支持异步系统设置'));
  return new Promise((resolve,reject)=>{
   let done=false;const job={timer:null,reject:error=>finish(error)};
   const finish=(error,value)=>{if(done)return;done=true;clearTimeout(job.timer);this.jobs.delete(job);error?reject(error):resolve(value);};
   this.jobs.add(job);job.timer=setTimeout(()=>finish(Error('设备响应超时')),(seconds+1)*1000);
   // Some firmware reaps children before pclose(), producing code=-1 even on
   // success. Read a status marker emitted by the child shell itself instead.
   const script='( '+command+' ); result=$?; printf "\\n__LFL_EXIT__%s\\n" "$result"';
   try{Promise.resolve(shell.execAsync('timeout '+seconds+' sh -c '+shellQuote(script))).then(result=>{
    const raw=String(result&&result.output||''),match=raw.match(/\n__LFL_EXIT__(\d+)\s*$/);
    if(!match){finish(Error('设备未完成操作或已超时'));return;}
    const value=raw.slice(0,match.index);
    if(Number(match[1])!==0||/^(FAIL|Failed|Error|No default controller)/mi.test(value))finish(Error('系统未能完成操作'));
    else finish(null,value);
   },error=>finish(error));}catch(error){finish(error);}
  });
 }

 pause(){for(const job of [...this.jobs])job.reject(Error('页面已关闭'));}
}

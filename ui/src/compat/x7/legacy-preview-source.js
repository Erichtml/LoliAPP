import {ShellJobs,shellQuote as q} from './shell-jobs';
// Explicit, read-only migration. Never constructed during a normal startup.
const ROOT='/userdisk/loli/datas/';
export function legacyPreviewSource(shell){
 const io=new ShellJobs(shell);
 return {async list(){const raw=await io.run('for file in '+ROOT+'framelab_qq_*.db; do test -f "$file" && basename "$file" .db; done; :');return raw.split('\n').filter(x=>/^framelab_qq_[a-zA-Z0-9_.-]+$/.test(x));},
  async read(key){if(!/^framelab_qq_[a-zA-Z0-9_.-]+$/.test(key))throw Error('不允许导入此数据');const path=ROOT+key+'.db';const raw=await io.run('test ! -L '+q(path)+' && head -c 2097153 '+q(path));if(raw.length>2097152)throw Error('旧预览数据过大，请手动处理');return JSON.parse(raw);},
  close(){io.pause();}};
}

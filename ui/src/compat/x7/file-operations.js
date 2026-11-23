import {ShellJobs,shellQuote as q} from './shell-jobs';
const inside=p=>p==='/userdisk'||p.startsWith('/userdisk/');
function check(path){if(!inside(path)||path==='/userdisk'||path.includes('/../')||path.includes('/./'))throw Error('只能修改用户文件');return 'resolved=$(realpath '+q(path)+'); case "$resolved" in /userdisk/*) ;; *) exit 1;; esac; ';}
function destination(path){const parent=path.slice(0,path.lastIndexOf('/'));if(!inside(parent))throw Error('请选择用户目录');return 'parent=$(realpath '+q(parent)+'); case "$parent" in /userdisk|/userdisk/*) ;; *) exit 1;; esac; test ! -e '+q(path)+' && test ! -L '+q(path)+' && ';}

export function createFileOperations(shell) {
 const io=new ShellJobs(shell),thumbIO=new ShellJobs(shell);
 return {
  mkdir:path=>io.run(destination(path)+'mkdir -- '+q(path),30),
  rename:(src,dst)=>io.run(check(src)+destination(dst)+'mv -- '+q(src)+' '+q(dst),30),
  paste:(src,dst,cut)=>io.run(check(src)+destination(dst)+(cut?'mv -- ':'cp -R -- ')+q(src)+' '+q(dst),30),
  listTrash:TRASH=>io.run('if test -d '+q(TRASH)+' && test ! -L '+q(TRASH)+'; then for entry in '+q(TRASH)+'/*; do if test -e "$entry/item" || test -L "$entry/item"; then test -f "$entry/meta.json" && cat -- "$entry/meta.json" && printf "\\n"; elif test -e "$entry" || test -L "$entry"; then printf "legacy:%s\\n" "$entry"; fi; done; fi; :',30),
  recycle:(src,dir,item,TRASH)=>io.run(check(src)+'mkdir -p '+q(TRASH)+' && test ! -L '+q(TRASH)+' && '+destination(dir)+'mkdir -m 700 -- '+q(dir)+' && printf "%s" '+q(JSON.stringify(item))+' > '+q(dir+'/meta.json')+' && sync && mv -- '+q(src)+' '+q(item.path)+' && sync',30),
  restore:(item,dir,journal)=>io.run(check(item.path)+destination(item.original)+'mv -- '+q(item.path)+' '+q(item.original)+' && sync'+(journal?' && (rm -f -- '+q(dir+'/meta.json')+' && rmdir -- '+q(dir)+' || :)':''),30),
  thumbnail(job) {
   const bound=job.large?1024:240;
   const filter='scale='+bound+':'+bound+':force_original_aspect_ratio=decrease';
   return thumbIO.run('mkdir -p /userdisk/loli-frame-lab/gallery-cache && (test -s '+q(job.path)+' || (nice -n 10 ffmpeg -nostdin -v error -threads 1 -filter_threads 1 -i '+q(job.src)+' -frames:v 1 -vf '+q(filter)+' -q:v 3 -y '+q(job.path+'.tmp.jpg')+' && mv -- '+q(job.path+'.tmp.jpg')+' '+q(job.path)+'))',15);
  },
  pause(){thumbIO.pause();io.pause();}
 };
}

import {ShellJobs,shellQuote as q} from './shell-jobs';
const ROOT='/userdisk/loli-frame-lab/updates';
export function downloadScript(m){
 const file=ROOT+'/'+m.version+'.amr',part=file+'.part';
 // HTTPS must validate certificates. A corrupt/interrupted download never replaces
 // a verified package; state advances only after hash and size checks.
 const verify=p=>'test "$(wc -c < '+q(p)+')" -eq '+m.size+' && printf "%s  %s\\n" '+q(m.sha256)+' '+q(p)+' | sha256sum -c - >/dev/null';
 return 'set -e; mkdir -p '+q(ROOT)+'; if ! ( '+verify(file)+' ) 2>/dev/null; then '+
 'trap '+q('rm -f '+q(part))+' EXIT; curl --fail --location --proto "=https" --proto-redir "=https" --connect-timeout 12 --max-time 150 --max-filesize '+m.size+' --output '+q(part)+' '+q(m.url)+'; '+verify(part)+'; mv -f '+q(part)+' '+q(file)+'; fi; printf VERIFIED';
}
export function createUpdateIO(shell) {
 const jobs=new ShellJobs(shell);
 return {
  download: manifest=>jobs.run(downloadScript(manifest),165),
  install(m) {
   const file=ROOT+'/'+m.version+'.amr';
   const command='set -e; printf "%s  %s\\n" '+q(m.sha256)+' '+q(file)+' | sha256sum -c - >/dev/null; miniapp_cli install '+q(file);
   const log=ROOT+'/install.log';
   return jobs.run('nohup sh -c '+q(command)+' > '+q(log)+' 2>&1 < /dev/null & pid=$!; wait "$pid"; code=$?; cat '+q(log)+'; exit "$code"',60);
  },
  pause:()=>jobs.pause()
 };
}

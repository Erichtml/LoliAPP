import {ShellJobs,shellQuote as q} from './shell-jobs';

export function createRimeIO(shell, root, resource, url) {
 const jobs = new ShellJobs(shell);
 return {
  ensure(verify) {
    const path=root+'/packages/'+resource.name,part=path+'.partial',seal=path+'.sha256';
    const command='mkdir -p '+q(root+'/packages')+' && '+
     'if '+(verify?'false && ':'')+'test "$(wc -c < '+q(path)+' 2>/dev/null)" = '+resource.size+' && grep -qx '+q(resource.sha256)+' '+q(seal)+' 2>/dev/null; then :; else '+
     'trap '+q('rm -f '+q(part))+' EXIT; '+
     // A valid previously downloaded archive is re-sealed, never downloaded again.
     'if test "$(sha256sum '+q(path)+' 2>/dev/null | cut -d " " -f 1)" != '+q(resource.sha256)+'; then '+
     'curl --fail --location --proto =https --proto-redir =https --connect-timeout 15 --max-time 570 '+q(url)+' -o '+q(part)+' && '+
     'test "$(wc -c < '+q(part)+')" = '+resource.size+' && '+
     'test "$(sha256sum '+q(part)+' | cut -d " " -f 1)" = '+q(resource.sha256)+' && mv -f '+q(part)+' '+q(path)+' || exit 1; fi; '+
     'printf "%s\\n" '+q(resource.sha256)+' > '+q(seal)+'; fi; test -s '+q(path);
   return jobs.run(command,580);
  },
  pause: () => jobs.pause()
 };
}

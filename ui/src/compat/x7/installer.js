import {ShellJobs, shellQuote as quote} from './shell-jobs';

const guard = path => 'resolved=$(realpath ' + quote(path) + '); case "$resolved" in /userdisk/*) ;; *) exit 1;; esac; test -f ' + quote(path) + ' && ';

export function createPackageInstaller(shell) {
  const jobs = new ShellJobs(shell);
  return {
    readManifest: path => jobs.run(guard(path) + 'unzip -p ' + quote(path) + ' manifest.json | head -c 1048577', 10),
    install: path => jobs.run(guard(path) + 'miniapp_cli install ' + quote(path), 90),
    operate(operation, id) {
      if (!['start', 'uninstall'].includes(operation)) throw new Error('应用操作无效');
      return jobs.run('miniapp_cli ' + operation + ' ' + quote(id), 45);
    },
    download(url, path) {
      const partial = path + '.partial-' + Date.now();
      const safeDir = 'mkdir -p /userdisk/Favorite; resolved=$(realpath /userdisk/Favorite); case "$resolved" in /userdisk/*) ;; *) exit 1;; esac; ';
      const cleanup = 'trap ' + quote('rm -f ' + quote(partial)) + ' EXIT; ';
      return jobs.run(safeDir + cleanup + 'curl --fail --location --proto =http,https --proto-redir =http,https --connect-timeout 15 --max-time 115 ' + quote(url) +
        ' -o ' + quote(partial) + ' && test -s ' + quote(partial) + ' && mv -f ' + quote(partial) + ' ' + quote(path), 120);
    },
    pause: () => jobs.pause()
  };
}

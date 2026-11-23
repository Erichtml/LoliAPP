import {shellQuote as quote} from './shell-jobs';

const output = result => String(result && result.output || result || '');

export function createFontIO(shell, path, size, sha256) {
  if (!shell || typeof shell.exec !== 'function') return null;
  const target = quote(path);
  const marker = quote(path + '.sha256');
  const directory = quote(path.slice(0, path.lastIndexOf('/')));
  const remove = temp => shell.exec('rm -f ' + quote(temp));
  return {
    remove,
    cached: () => output(shell.exec('test "$(wc -c < ' + target + ' 2>/dev/null)" = ' + size + ' && grep -qx ' + sha256 + ' ' + marker + ' && echo READY')).includes('READY'),
    prepare: temp => shell.exec('mkdir -p ' + directory + '; rm -f ' + quote(temp)),
    install(temp, complete, failed) {
      const part = quote(temp);
      const command = 'actual=$(sha256sum ' + part + ' 2>/dev/null | cut -d " " -f 1); if [ "$actual" = "' + sha256 +
        '" ] && test "$(wc -c < ' + part + ')" = ' + size + '; then mv -f ' + part + ' ' + target +
        ' && printf "%s\\n" "' + sha256 + '" > ' + marker + ' && echo READY; else rm -f ' + part + '; echo INVALID; fi';
      const receive = result => complete(output(result).includes('READY'));
      if (shell.execAsync) Promise.resolve(shell.execAsync(command)).then(receive, failed);
      else receive(shell.exec(command));
    }
  };
}

import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import {execFileSync} from 'node:child_process';
const paths = ['../ui/src/pages/tools/camera.vue'];
for (const file of paths) {
  const script = fs.readFileSync(new URL(file, import.meta.url), 'utf8').split('<script>')[1].split('</script>')[0];
  const component = vm.runInNewContext(script.replace('export default', 'const component =') + ';component', {setTimeout, clearTimeout, setInterval, clearInterval});
  function context(bridgeCode = -1) {
    const x = {...component.data(), bridgeReady: true};
    for (const [key, method] of Object.entries(component.methods)) x[key] = method.bind(x);
    x.shell = {exec(command) {
      const output = execFileSync(process.env.BASH_BIN || (process.platform === 'win32' ? 'bash.exe' : '/bin/sh'), ['-c', command], {encoding: 'utf8', timeout: 5000});
      return {code: bridgeCode, output};
    }};
    return x;
  }
  test(file + ': successful output survives unavailable native wait status', async () => {
    assert.equal(await context().execCmd("printf 'fixture'"), 'fixture');
  });
  test(file + ': explicit shell failure still rejects when native status is unavailable', async () => {
    await assert.rejects(context().execCmd('exit 7'), /Shell command failed \(exit 7\)/);
  });
  test(file + ': native success cannot hide an explicit command failure', async () => {
    await assert.rejects(context(0).execCmd('exit 8'), /Shell command failed \(exit 8\)/);
  });
  test(file + ': missing status marker must not turn native -1 into success', async () => {
    const x = context(); x.shell.exec = () => ({code: -1, output: 'unconfirmed'});
    await assert.rejects(x.execCmd('fixture'), /Shell command failed/);
  });
  test(file + ': background PID output is returned without status trailer', async () => {
    assert.equal(await context().execCmd("printf '123\n'"), '123\n');
  });
}

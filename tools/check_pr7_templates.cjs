const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
if (!process.argv[2]) throw new Error('Usage: node tools/check_pr7_templates.cjs <Falcon template compiler module path>');
const compiler = require(path.resolve(process.argv[2]));
for (const file of ['ui/src/pages/tools/gallery.vue', 'ui/src/pages/tools/camera.vue', 'ui/src/pages/index/index.vue']) {
  const source = fs.readFileSync(path.resolve(__dirname, '..', file), 'utf8');
  const scriptStart = source.indexOf('<script>');
  const template = source.slice(source.indexOf('<template>') + 10, source.lastIndexOf('</template>', scriptStart));
  const result = compiler.compile(template);
  console.log(file, JSON.stringify({ errors: result.errors, tips: result.tips }));
  if (result.errors.length) process.exitCode = 1;
  // Syntax only: platform imports are not evaluated on the desktop.
  const script = source.split('<script>')[1].split('</script>')[0]
    .replace(/^import[\s\S]*?;/gm, '').replace('export default', 'const component =');
  new vm.Script(script, { filename: file });
  console.log('SCRIPT_SYNTAX_OK', file);
}

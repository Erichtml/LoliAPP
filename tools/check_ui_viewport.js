const fs = require('fs');
const path = require('path');

const appFile = path.join(__dirname, '..', 'ui', 'src', 'app.js');
const source = fs.readFileSync(appFile, 'utf8');
const activeViewportCalls = source
  .split(/\r?\n/)
  .filter((line) => !line.trim().startsWith('//') && /\bthis\.setViewPort\s*\(/.test(line));

if (
  activeViewportCalls.length !== 1 ||
  !/\bthis\.setViewPort\s*\(\s*936\s*\)/.test(activeViewportCalls[0])
) {
  console.error(
    'UI viewport must match upstream exactly: expected one active this.setViewPort(936) call.'
  );
  process.exit(1);
}

console.log('UI viewport check passed: upstream setViewPort(936) is preserved.');

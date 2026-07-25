const fs = require('fs');
const path = require('path');

const uiRoot = path.resolve(__dirname, '..', 'ui');
const packagePath = path.join(uiRoot, 'node_modules', 'crypto-js', 'package.json');
const corePath = path.join(uiRoot, 'node_modules', 'crypto-js', 'core.js');
const expectedVersion = '4.2.0';

if (!fs.existsSync(packagePath) || !fs.existsSync(corePath)) {
  throw new Error('crypto-js is not installed; run npm install in ui first');
}

const packageInfo = JSON.parse(fs.readFileSync(packagePath, 'utf8'));
if (packageInfo.version !== expectedVersion) {
  throw new Error(`Unsupported crypto-js version ${packageInfo.version}; expected ${expectedVersion}`);
}

const source = fs.readFileSync(corePath, 'utf8');
if (!source.includes("require('crypto')")) {
  process.stdout.write('crypto-js Falcon compatibility patch already applied\n');
  process.exit(0);
}

const nodeCryptoFallback = /\r?\n[ \t]*\/\/ Native crypto import via require \(NodeJS\)\r?\n[ \t]*if \(!crypto && typeof require === 'function'\) \{\r?\n[ \t]*try \{\r?\n[ \t]*crypto = require\('crypto'\);\r?\n[ \t]*\} catch \(err\) \{\}\r?\n[ \t]*\}\r?\n/;
const patched = source.replace(
  nodeCryptoFallback,
  '\n\t    // Falcon uses the application-provided Web Crypto or /dev/urandom source.\n'
);
if (patched === source || patched.includes("require('crypto')")) {
  throw new Error('crypto-js core layout changed; refusing an unverified compatibility patch');
}

fs.writeFileSync(corePath, patched, 'utf8');
process.stdout.write(`Patched crypto-js@${expectedVersion} for Falcon runtime compatibility\n`);

const fs = require('fs');
const path = require('path');

const repoRoot = path.resolve(__dirname, '..');
const versionFile = path.join(repoRoot, 'ui', 'src', 'res', 'version.js');
const packageFile = path.join(repoRoot, 'ui', 'package.json');

const pkg = JSON.parse(fs.readFileSync(packageFile, 'utf8'));
const appid = pkg.appid;

function readValue(filePath, pattern, fallback) {
  try {
    const m = fs.readFileSync(filePath, 'utf8').match(pattern);
    return m ? m[1] : fallback;
  } catch { return fallback; }
}

function pad2(v) { return String(v).padStart(2, '0'); }

const nowVersion = pkg.version;
const buildCode = (d => `${d.getFullYear()}${pad2(d.getMonth()+1)}${pad2(d.getDate())}${pad2(d.getHours())}${pad2(d.getMinutes())}`)(new Date());
const clib = process.env.LOLIAPP_CLIB || process.env.CLIB || readValue(versionFile, /export const clib = '([^']+)'/, 'glibc');
const isCvi = process.env.ISCVI !== undefined ? (process.env.ISCVI === 'true') : (readValue(versionFile, /export const isCvi = (true|false)/, 'false') === 'true');
const updateDir = `toolchains/${clib}`;
const pstoreBaseUrl = 'https://store.posc.net';

const output =
  `export const nowVersion = '${nowVersion}';\n` +
  `export const buildCode = '${buildCode}';\n` +
  `export const clib = '${clib}';\n` +
  `export const updateDir = '${updateDir}';\n` +
  `export const appid = '${appid}';\n` +
  `export const pstoreBaseUrl = '${pstoreBaseUrl}';\n` +
  `export const isCvi = ${isCvi};\n`;

fs.writeFileSync(versionFile, output, 'utf8');
process.stdout.write(`Generated ui version: version=${nowVersion} buildCode=${buildCode} appid=${appid}\n`);

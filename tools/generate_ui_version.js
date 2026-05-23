const fs = require('fs');
const path = require('path');

const repoRoot = path.resolve(__dirname, '..');
const versionFile = path.join(repoRoot, 'ui', 'src', 'res', 'version.js');

function readCurrentVersion(filePath) {
  let text = '';
  try {
    text = fs.readFileSync(filePath, 'utf8');
  } catch (e) {
    return '1.0.0';
  }
  const match = text.match(/export const nowVersion = '([^']+)'/);
  return match ? match[1] : '1.0.0';
}

function pad2(v) {
  return String(v).padStart(2, '0');
}

function makeBuildCode(date) {
  return [
    date.getFullYear(),
    pad2(date.getMonth() + 1),
    pad2(date.getDate()),
    pad2(date.getHours()),
    pad2(date.getMinutes())
  ].join('');
}

const deviceModel = process.env.LOLIAPP_DEVICE || 's6';
const updateDirMap = { s6: 'x5-s6-s7', a6: 'a6-a7' };
const updateDir = updateDirMap[deviceModel] || 'x5-s6-s7';

const nowVersion = readCurrentVersion(versionFile);
const buildCode = makeBuildCode(new Date());
const output = `export const nowVersion = '${nowVersion}';\nexport const buildCode = '${buildCode}';\nexport const deviceModel = '${deviceModel}';\nexport const updateDir = '${updateDir}';\n`;

fs.writeFileSync(versionFile, output, 'utf8');
process.stdout.write(`Generated ui version metadata: version=${nowVersion} buildCode=${buildCode}\n`);

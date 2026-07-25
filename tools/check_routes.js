const fs = require('fs');
const path = require('path');

const repoRoot = path.resolve(__dirname, '..');
const uiSourceRoot = path.join(repoRoot, 'ui', 'src');
const appConfigPath = path.join(uiSourceRoot, 'app.json');
const pageContextPath = path.join(repoRoot, 'jsapi', 'src', 'PageContext.cpp');
const errors = [];
const knownUpstreamUnregisteredRoutes = new Map([
  ['ui/src/pages/index/index.vue', new Set(['tools_voice'])],
]);

function relative(filePath) {
  return path.relative(repoRoot, filePath).split(path.sep).join('/');
}

function walk(dir) {
  const files = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const fullPath = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      if (entry.name !== '__pycache__') files.push(...walk(fullPath));
    } else if (entry.isFile() && /\.(?:js|vue)$/.test(entry.name)) {
      files.push(fullPath);
    }
  }
  return files;
}

let config;
try {
  config = JSON.parse(fs.readFileSync(appConfigPath, 'utf8'));
} catch (error) {
  console.error(`Cannot parse ${relative(appConfigPath)}: ${error.message}`);
  process.exit(1);
}

const pages = config && config.pages;
if (!pages || typeof pages !== 'object' || Array.isArray(pages)) {
  console.error(`${relative(appConfigPath)} must contain a pages object.`);
  process.exit(1);
}

for (const [route, target] of Object.entries(pages)) {
  if (!route || typeof target !== 'string' || !target.trim()) {
    errors.push(`Invalid route entry: ${JSON.stringify(route)} -> ${JSON.stringify(target)}`);
    continue;
  }

  const targetPath = path.resolve(uiSourceRoot, target);
  const relativeTarget = path.relative(uiSourceRoot, targetPath);
  if (relativeTarget.startsWith('..') || path.isAbsolute(relativeTarget)) {
    errors.push(`Route ${route} escapes ui/src: ${target}`);
    continue;
  }
  if (!fs.existsSync(targetPath) || !fs.statSync(targetPath).isFile()) {
    errors.push(`Route ${route} points to missing file: ui/src/${target}`);
  }
}

const routeCallPattern = /(?:this\.\$falcon|\$falcon|falcon)\s*\.\s*navTo\s*\(\s*(['"])([^'"]+)\1/g;
for (const filePath of walk(uiSourceRoot)) {
  const source = fs.readFileSync(filePath, 'utf8');
  const sourcePath = relative(filePath);
  for (const match of source.matchAll(routeCallPattern)) {
    const route = match[2];
    if (
      route.startsWith('/') ||
      route.includes('://') ||
      Object.prototype.hasOwnProperty.call(pages, route) ||
      (knownUpstreamUnregisteredRoutes.get(sourcePath) || new Set()).has(route)
    ) {
      continue;
    }
    const line = source.slice(0, match.index).split(/\r?\n/).length;
    errors.push(`Unregistered navTo route ${JSON.stringify(route)} at ${sourcePath}:${line}`);
  }
}

try {
  const pageContextSource = fs.readFileSync(pageContextPath, 'utf8');
  const pageKeyArray = pageContextSource.match(
    /static\s+const\s+char\*\s+kKnownPageKeys\[\]\s*=\s*\{([\s\S]*?)\};/
  );
  if (!pageKeyArray) {
    errors.push(`Cannot find kKnownPageKeys in ${relative(pageContextPath)}`);
  } else {
    const pageContextKeys = new Set(
      [...pageKeyArray[1].matchAll(/"([^"]+)"/g)].map((match) => match[1])
    );
    const routeKeys = new Set(Object.keys(pages));
    for (const route of routeKeys) {
      if (!pageContextKeys.has(route)) errors.push(`PageContext is missing route ${JSON.stringify(route)}`);
    }
    for (const route of pageContextKeys) {
      if (!routeKeys.has(route)) errors.push(`PageContext contains unregistered route ${JSON.stringify(route)}`);
    }
  }
} catch (error) {
  errors.push(`Cannot validate ${relative(pageContextPath)}: ${error.message}`);
}

if (errors.length) {
  console.error('Route integrity check failed:');
  for (const error of errors) console.error(`- ${error}`);
  process.exit(1);
}

console.log(
  `Route integrity check passed: ${Object.keys(pages).length} registered routes and PageContext keys match.`
);

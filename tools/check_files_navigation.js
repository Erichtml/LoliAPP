const fs = require('fs');
const path = require('path');
const vm = require('vm');

const repoRoot = path.resolve(__dirname, '..');
const legacyFilesPath = path.join(repoRoot, 'ui/src/pages/tools/files_legacy.vue');
const modernFilesPath = path.join(repoRoot, 'ui/src/pages/tools/files.vue');
const errors = [];

function readText(filePath) {
  return fs.readFileSync(filePath, 'utf8');
}

function assert(condition, message) {
  if (!condition) errors.push(message);
}

function loadVueComponent(filePath, sandbox = {}) {
  const source = readText(filePath);
  const match = source.match(/<script(?:\s[^>]*)?>([\s\S]*?)<\/script>/i);
  if (!match) throw new Error(`Cannot find script block in ${filePath}.`);
  const script = match[1]
    .replace(/^\s*import\s+[\s\S]*?\s+from\s+(['"])[^'"]+\1\s*;?\s*$/gm, '')
    .replace(/\bexport\s+default\b/, 'globalThis.__component =');
  const context = vm.createContext({
    console: { log() {}, warn() {}, error() {} },
    ...sandbox,
  });
  new vm.Script(script, { filename: filePath }).runInContext(context);
  return context.__component;
}

function bindMethods(component, page) {
  for (const [name, method] of Object.entries(component.methods || {})) {
    if (typeof method === 'function') page[name] = (...args) => method.apply(page, args);
  }
}

async function main() {
  try {
    const legacySource = readText(legacyFilesPath);
    const modernSource = readText(modernFilesPath);

    assert(
      /@click="switchTab\('files'\)"/.test(legacySource) && />本地<\/text>/.test(legacySource),
      'The legacy search page must expose its original local-files tab.'
    );
    assert(
      /<div\s+v-show="currentTab === 'files'"\s+class="panel-files">/.test(legacySource),
      'The original local-files panel must be rendered when currentTab is files.'
    );
    assert(
      !/files_pending_initial_path_v1|tools_files_locate|readPendingInitialPath|applyPendingInitialPath|bindLocateRequestListener|unbindLocateRequestListener|handleLocateRequest|locateRequestHandler/.test(legacySource + modernSource),
      'Same-component locate must not retain pending-path or cross-page event plumbing.'
    );
    assert(
      !/\$falcon\.navTo\(\s*['"]tools_files['"]/.test(legacySource),
      'Locating a search result must not navigate to the resident tools_files page.'
    );

    const navigation = [];
    const listedPaths = [];
    const writes = [];
    const targetPath = '/userdisk/Favorite/bili';
    const targetName = 'video.mp4';
    const savedWindows = [{ id: 'saved-window', path: '/userdisk/Favorite' }];
    const targetFiles = [
      { name: targetName, type: 'video', size: '12 MB', is_dir: false },
      { name: 'cover.jpg', type: 'img', size: '2 MB', is_dir: false },
    ];
    const falcon = {
      navTo(route, options) { navigation.push({ route, options }); },
      trigger() { errors.push('Locate must not dispatch a cross-page Falcon event.'); },
    };
    const component = loadVueComponent(legacyFilesPath, {
      $falcon: falcon,
      FILES_CLOUD_API_BASE_URL: '',
      openKeyboard: async () => null,
      acquireFetchUpdater() { return null; },
      releaseFetchUpdater() {},
      isSupportedAudioFile(name) { return /\.(?:mp3|flac)$/i.test(String(name || '')); },
      isSupportedImageFile(name) { return /\.(?:jpg|png|tiff)$/i.test(String(name || '')); },
      isSupportedVideoFile(name) { return /\.(?:mp4|mkv)$/i.test(String(name || '')); },
      setTimeout(callback) { callback(); },
    });
    const page = {
      ...component.data(),
      shell: null,
      filesBridge: {
        listFiles(directory) {
          listedPaths.push(directory);
          return directory === targetPath ? targetFiles : [];
        },
      },
      Dbase: {
        read(key) {
          if (key === 'files_last_path') return '/userdisk/Favorite';
          if (key === 'files_dir_windows') return savedWindows;
          if (key === 'files_active_dir_id') return 'saved-window';
          return null;
        },
        write(key, value) { writes.push({ key, value }); },
      },
    };
    bindMethods(component, page);

    page.loadLastPath();
    page.initDirWindows();
    page.refreshFiles();
    page.currentTab = 'search';
    listedPaths.length = 0;
    writes.length = 0;
    page.searchActionItem = {
      name: targetName,
      path: `${targetPath}/${targetName}`,
      parentPath: targetPath,
      type: 'video',
      isDir: false,
    };

    await page.performSearchResultAction('locate');

    assert(navigation.length === 0, 'Locate must stay in files_legacy without page navigation.');
    assert(page.currentTab === 'files', `Locate must switch to the local panel (got ${page.currentTab}).`);
    assert(page.currentPath === targetPath, `Locate must immediately show ${targetPath} (got ${page.currentPath}).`);
    assert(
      listedPaths.length > 0 && listedPaths.every((listedPath) => listedPath === targetPath),
      `Locate must synchronously refresh only the target directory (got ${JSON.stringify(listedPaths)}).`
    );
    assert(
      page.selectedFile && page.selectedFile.name === targetName,
      'Locate must select the matching file after refreshing the target directory.'
    );
    const activeWindow = (page.dirWindows || []).find((window) => window.id === page.activeDirId);
    assert(
      activeWindow && activeWindow.path === targetPath,
      'Locate must update the active directory window in the same component.'
    );
    assert(
      writes.some((entry) => entry.key === 'files_last_path' && entry.value === targetPath),
      'Locate must persist the displayed directory as files_last_path.'
    );
    assert(
      writes.some((entry) => entry.key === 'files_dir_windows'
        && entry.value.some((window) => window.id === 'saved-window' && window.path === targetPath)),
      'Locate must persist the target path in the active directory window.'
    );
  } catch (error) {
    errors.push(`Files navigation harness failed: ${error.stack || error.message}`);
  }

  if (errors.length) {
    console.error('Files navigation check failed:');
    for (const error of errors) console.error(`- ${error}`);
    process.exit(1);
  }

  console.log('Files navigation check passed: search locate switches to the local panel immediately.');
}

main();

const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const repoRoot = path.resolve(__dirname, '..');
const currentUiRoot = path.join(repoRoot, 'ui');
const legacyUiRoot = process.env.LOLIAPP_LEGACY_UI
  ? path.resolve(process.env.LOLIAPP_LEGACY_UI)
  : null;
const mediaRelativePath = 'src/res/mediaFormats.js';
const filesRelativePath = 'src/pages/tools/files_legacy.vue';
const appConfigRelativePath = 'src/app.json';
const preservedFileHashes = new Map([
  [mediaRelativePath, 'f91fd8c7074a820dca76bf259acda86684f07144bbf4e87c7ed5684103a3ddd3'],
  [
    'src/pages/tools/audio.vue',
    '8fed05f2861ff2860315e682c70dd7dbb94f10ec8aa66092ee3d006266938540',
  ],
  [
    'src/pages/tools/image.vue',
    '5bf959897f6e4bdc92b209cd4943182b3e2587d2c38f2a05dc420fa04f7a6600',
  ],
]);
const expectedExtensions = {
  IMAGE_EXTENSIONS: [
    '.jpg', '.jpeg', '.jpe', '.jfif', '.png', '.apng', '.gif', '.bmp', '.dib', '.webp',
    '.svg', '.tif', '.tiff', '.tga', '.pcx', '.ico', '.ppm', '.pgm', '.pbm', '.pam',
    '.pnm', '.dds', '.psd', '.exr', '.dpx', '.jp2', '.j2k', '.j2c', '.jpf', '.jpx',
    '.sgi', '.ras', '.fits', '.xbm', '.xpm', '.xwd',
  ],
  DIRECT_IMAGE_EXTENSIONS: [
    '.jpg', '.jpeg', '.jpe', '.jfif', '.png', '.gif', '.bmp', '.dib', '.svg',
  ],
  VIDEO_EXTENSIONS: [
    '.mp4', '.m4v', '.mov', '.qt', '.avi', '.mkv', '.webm', '.wmv', '.asf', '.flv',
    '.f4v', '.mpeg', '.mpg', '.mpe', '.m1v', '.m2v', '.ts', '.m2ts', '.mts', '.vob',
    '.3gp', '.3g2', '.ogv', '.rm', '.rmvb', '.mxf', '.dv', '.amv',
  ],
  AUDIO_EXTENSIONS: [
    '.mp3', '.mp2', '.mp1', '.wav', '.wave', '.w64', '.flac', '.aac', '.m4a', '.m4b',
    '.m4p', '.ogg', '.oga', '.opus', '.wma', '.ape', '.ac3', '.eac3', '.dts', '.tta',
    '.tak', '.wv', '.aiff', '.aif', '.aifc', '.au', '.snd', '.caf', '.ra', '.spx',
    '.mka', '.mpc', '.mp+', '.shn', '.voc', '.awb',
  ],
};
const errors = [];

function normalize(filePath) {
  return filePath.split(path.sep).join('/');
}

function displayPath(filePath) {
  const relativeToRepo = path.relative(repoRoot, filePath);
  if (!relativeToRepo.startsWith('..') && !path.isAbsolute(relativeToRepo)) {
    return normalize(relativeToRepo);
  }
  return normalize(filePath);
}

function digest(buffer) {
  return crypto.createHash('sha256').update(buffer).digest('hex');
}

function readBuffer(filePath) {
  try {
    return fs.readFileSync(filePath);
  } catch (error) {
    errors.push(`Cannot read ${displayPath(filePath)}: ${error.message}`);
    return null;
  }
}

function readText(filePath) {
  const buffer = readBuffer(filePath);
  return buffer ? buffer.toString('utf8') : '';
}

function checkPreservedFile(relativePath, expectedHash) {
  const currentPath = path.join(currentUiRoot, relativePath);
  const current = readBuffer(currentPath);
  if (!current) return null;

  const currentHash = digest(current);
  if (currentHash !== expectedHash) {
    errors.push(
      `${displayPath(currentPath)} must preserve the legacy bytes ` +
      `(expected sha256 ${expectedHash}, got ${currentHash}).`
    );
  }

  if (legacyUiRoot) {
    const legacyPath = path.join(legacyUiRoot, relativePath);
    const legacy = readBuffer(legacyPath);
    if (legacy && !current.equals(legacy)) {
      errors.push(
        `${displayPath(currentPath)} differs byte-for-byte from ${displayPath(legacyPath)}.`
      );
    }
  }
  return currentHash;
}

async function loadEsmModule(filePath) {
  const source = readText(filePath);
  if (!source) return null;
  const url = `data:text/javascript;base64,${Buffer.from(source).toString('base64')}`;
  try {
    return await import(url);
  } catch (error) {
    errors.push(`Cannot load ${displayPath(filePath)}: ${error.message}`);
    return null;
  }
}

function stripImports(source) {
  return source.replace(
    /^\s*import\s+[\s\S]*?\s+from\s+(['"])[^'"]+\1\s*;?\s*$/gm,
    ''
  );
}

function loadVueComponent(filePath, globals) {
  const source = readText(filePath);
  const scriptMatch = source.match(/<script(?:\s[^>]*)?>([\s\S]*?)<\/script>/i);
  if (!scriptMatch) {
    errors.push(`Cannot find a script block in ${displayPath(filePath)}.`);
    return null;
  }

  let script = stripImports(scriptMatch[1]);
  if (!/\bexport\s+default\b/.test(script)) {
    errors.push(`Cannot find export default in ${displayPath(filePath)}.`);
    return null;
  }
  script = script.replace(/\bexport\s+default\b/, 'globalThis.__component =');

  const context = vm.createContext({
    console: { log() {}, warn() {}, error() {} },
    ...globals,
  });
  try {
    new vm.Script(script, { filename: filePath }).runInContext(context);
    return context.__component;
  } catch (error) {
    errors.push(`Cannot evaluate ${displayPath(filePath)}: ${error.message}`);
    return null;
  }
}

function assert(condition, message) {
  if (!condition) errors.push(message);
}

function arraysEqual(left, right) {
  return JSON.stringify(Array.from(left || [])) === JSON.stringify(Array.from(right || []));
}

async function main() {
  if (legacyUiRoot && !fs.existsSync(legacyUiRoot)) {
    console.error(`Legacy UI baseline does not exist: ${legacyUiRoot}`);
    console.error('Unset LOLIAPP_LEGACY_UI or point it at the original ui directory.');
    process.exit(1);
  }

  const currentMediaPath = path.join(currentUiRoot, mediaRelativePath);
  const currentMedia = await loadEsmModule(currentMediaPath);

  if (currentMedia) {
    for (const [exportName, expected] of Object.entries(expectedExtensions)) {
      assert(
        arraysEqual(currentMedia[exportName], expected),
        `${displayPath(currentMediaPath)} export ${exportName} must match the complete legacy list.`
      );
    }
    assert(
      currentMedia.isAudioFile('/userdisk/Music/LOSSLESS.FLAC'),
      'Legacy media recognition must include case-insensitive .flac audio files.'
    );
    assert(
      currentMedia.isImageFile('/userdisk/Pictures/archive.TIFF'),
      'Legacy media recognition must include case-insensitive .tiff image files.'
    );
    assert(
      currentMedia.isImageFile('/userdisk/Pictures/source.PSD') &&
        currentMedia.isImageFile('/userdisk/Pictures/render.EXR'),
      'Legacy media recognition must retain extended image formats such as .psd and .exr.'
    );
  }

  let appConfig = null;
  const appConfigPath = path.join(currentUiRoot, appConfigRelativePath);
  try {
    appConfig = JSON.parse(readText(appConfigPath));
  } catch (error) {
    errors.push(`Cannot parse ${displayPath(appConfigPath)}: ${error.message}`);
  }
  const pages = appConfig && appConfig.pages;
  assert(
    pages && pages.tools_audio === 'pages/tools/audio.vue',
    `${displayPath(appConfigPath)} must register tools_audio -> pages/tools/audio.vue.`
  );
  assert(
    pages && pages.tools_image === 'pages/tools/image.vue',
    `${displayPath(appConfigPath)} must register tools_image -> pages/tools/image.vue.`
  );

  const fileHashes = new Map();
  for (const [relativePath, expectedHash] of preservedFileHashes) {
    fileHashes.set(relativePath, checkPreservedFile(relativePath, expectedHash));
  }

  const filesPath = path.join(currentUiRoot, filesRelativePath);
  const filesSource = readText(filesPath);
  assert(
    !/\b(?:Files|filesBridge)\s*\.\s*openFile\s*\(/.test(filesSource),
    `${displayPath(filesPath)} must not depend on the unavailable Files.openFile bridge.`
  );

  if (currentMedia && filesSource) {
    const navCalls = [];
    const toastCalls = [];
    const listedPaths = [];
    const locateWrites = [];
    const falcon = {
      navTo(route, options) {
        navCalls.push({ route, options });
      },
    };
    const component = loadVueComponent(filesPath, {
      $falcon: falcon,
      FILES_CLOUD_API_BASE_URL: '',
      openKeyboard: async () => null,
      acquireFetchUpdater() {},
      releaseFetchUpdater() {},
      isSupportedAudioFile: currentMedia.isAudioFile,
      isSupportedImageFile: currentMedia.isImageFile,
      isSupportedVideoFile: currentMedia.isVideoFile,
    });

    if (component) {
      const methods = component.methods || {};
      const page = {
        ...component.data(),
        shell: null,
        dirWindows: [{ id: 'media-window', path: '/userdisk' }],
        activeDirId: 'media-window',
        filesBridge: {
          listFiles(directory) {
            listedPaths.push(directory);
            if (directory !== '/userdisk/Pictures') return [];
            return [{ name: 'archive.TIFF', type: 'img', size: '2 MB', is_dir: false }];
          },
        },
        Dbase: {
          read() { return null; },
          write(key, value) { locateWrites.push({ key, value }); },
        },
      };
      for (const [name, method] of Object.entries(methods)) {
        if (typeof method === 'function') {
          page[name] = (...args) => method.apply(page, args);
        }
      }
      page.toast = (message) => { toastCalls.push(message); };

      const cases = [
        {
          item: { name: 'LOSSLESS.FLAC', path: '/userdisk/Music/LOSSLESS.FLAC', isDir: false },
          route: 'tools_audio',
        },
        {
          item: { name: 'archive.TIFF', path: '/userdisk/Pictures/archive.TIFF', isDir: false },
          route: 'tools_image',
        },
        {
          item: { name: 'settings.JSON', path: '/userdisk/config/settings.JSON', type: 'text', isDir: false },
          route: 'tools_reader',
        },
      ];
      for (const testCase of cases) {
        const before = navCalls.length;
        try {
          page.openSearchResult(testCase.item);
        } catch (error) {
          errors.push(
            `Opening ${testCase.item.name} through files_legacy threw: ${error.message}`
          );
          continue;
        }
        const call = navCalls[before];
        assert(
          navCalls.length === before + 1,
          `Opening ${testCase.item.name} must perform exactly one navigation.`
        );
        assert(
          call && call.route === testCase.route,
          `Opening ${testCase.item.name} must navigate to ${testCase.route}.`
        );
        assert(
          call && call.options && call.options.path === testCase.item.path,
          `Opening ${testCase.item.name} must preserve its full file path.`
        );
        assert(
          call && call.options && call.options.title === testCase.item.name,
          `Opening ${testCase.item.name} must preserve its display title.`
        );
      }
      page.searchActionItem = {
        ...cases[1].item,
        parentPath: '/userdisk/Pictures',
      };
      const beforeAction = navCalls.length;
      await page.performSearchResultAction('open');
      const actionCall = navCalls[beforeAction];
      assert(
        navCalls.length === beforeAction + 1 && actionCall && actionCall.route === 'tools_image',
        'Opening an indexed image must navigate even when the optional shell preflight is unavailable.'
      );
      page.searchActionItem = {
        ...cases[1].item,
        parentPath: '/userdisk/Pictures',
      };
      const beforeLocate = navCalls.length;
      await page.performSearchResultAction('locate');
      assert(
        navCalls.length === beforeLocate,
        'Locating an indexed file must stay in files_legacy when the optional shell is unavailable.'
      );
      assert(
        page.currentTab === 'files' && page.currentPath === '/userdisk/Pictures',
        'Locating an indexed file must switch to the local panel at its parent directory.'
      );
      assert(
        listedPaths.includes('/userdisk/Pictures'),
        'Locating an indexed file must refresh its parent directory immediately.'
      );
      assert(
        page.selectedFile && page.selectedFile.name === 'archive.TIFF',
        'Locating an indexed image must select the matching local file.'
      );
      assert(
        locateWrites.some((entry) => entry.key === 'files_last_path' && entry.value === '/userdisk/Pictures'),
        'Locating an indexed file must persist the displayed parent directory.'
      );
      assert(
        toastCalls.length === 0,
        `Supported legacy media must not fall back to a toast: ${toastCalls.join(', ')}`
      );
    }
  }

  if (errors.length) {
    console.error('Legacy media integration check failed:');
    for (const error of errors) console.error(`- ${error}`);
    process.exit(1);
  }

  const audioHash = fileHashes.get('src/pages/tools/audio.vue');
  const imageHash = fileHashes.get('src/pages/tools/image.vue');
  console.log(
    'Legacy media integration check passed: complete media formats, tools_audio/tools_image ' +
    'routing, and preserved page bytes match.'
  );
  console.log(`- audio.vue sha256 ${audioHash}`);
  console.log(`- image.vue sha256 ${imageHash}`);
}

main().catch((error) => {
  console.error(`Legacy media integration check failed unexpectedly: ${error.stack || error}`);
  process.exit(1);
});

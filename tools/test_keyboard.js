'use strict';

const assert = require('assert');
const crypto = require('crypto');
const childProcess = require('child_process');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const root = path.resolve(__dirname, '..');
let coreSource = fs.readFileSync(path.join(root, 'ui/src/res/keyboard_core.js'), 'utf8');
coreSource = coreSource.replace(/export function /g, 'function ');
coreSource += '\nmodule.exports={normalizeKeyboardInputMode,chooseKeyboardLayout,calculateKeyboardLayout,normalizeKeyboardScreen,extractKeyboardTouchPoint,beginKeyPress,moveKeyPress,finishKeyPress,moveCursorByVisualLine,buildKeyboardDisplayLayout,cursorIndexFromDisplayPoint,trimFrequencyMap};';
const sandboxModule = { exports: {} };
vm.runInNewContext(coreSource, {
  module: sandboxModule,
  exports: sandboxModule.exports,
  Math, Number, String, Array, Object, Date, isFinite
}, { filename: 'keyboard_core.js' });
const core = sandboxModule.exports;

let rimeCoreSource = fs.readFileSync(path.join(root, 'ui/src/res/rime_keyboard_core.js'), 'utf8');
rimeCoreSource = rimeCoreSource.replace(/export function /g, 'function ');
rimeCoreSource += '\nmodule.exports={normalizeRimeState,isRimeGenerationCurrent,shouldSuppressSyntheticEvent,shouldShowLetterKeyPreview};';
const rimeSandboxModule = { exports: {} };
vm.runInNewContext(rimeCoreSource, {
  module: rimeSandboxModule,
  exports: rimeSandboxModule.exports,
  Math, Number, String, Array, Object
}, { filename: 'rime_keyboard_core.js' });
const rimeCore = rimeSandboxModule.exports;

assert.strictEqual(core.normalizeKeyboardInputMode('tel'), 'number');
assert.strictEqual(core.normalizeKeyboardInputMode('password'), 'password');
assert.strictEqual(core.normalizeKeyboardInputMode('unknown'), 'text');
assert.strictEqual(core.chooseKeyboardLayout('number', 'cn'), 'num');
assert.strictEqual(core.chooseKeyboardLayout('password', 'cn'), 'en');
assert.strictEqual(core.chooseKeyboardLayout('chinese', 'en'), 'cn');
assert.strictEqual(core.chooseKeyboardLayout('text', '9'), '9');
assert.strictEqual(core.chooseKeyboardLayout('text', ''), 'cn');

const x7 = core.calculateKeyboardLayout(960);
assert.strictEqual(x7.leftWidth, 365);
assert.strictEqual(x7.keyboardWidth, 595);
assert.strictEqual(x7.styleLeftWidth, 356);
assert.strictEqual(x7.styleKeyboardWidth, 580);
const s6 = core.calculateKeyboardLayout(640);
assert.strictEqual(s6.leftWidth, 243);
assert.strictEqual(s6.keyboardWidth, 397);
assert.strictEqual(s6.styleLeftWidth, 355);
assert.strictEqual(s6.styleKeyboardWidth, 581);
assert.strictEqual(s6.compact, true);
assert.deepStrictEqual(JSON.parse(JSON.stringify(core.normalizeKeyboardScreen(260, 640, 270))), { width: 640, height: 260 });
assert.deepStrictEqual(JSON.parse(JSON.stringify(core.normalizeKeyboardScreen(266, 960, 270))), { width: 960, height: 266 });
assert.deepStrictEqual(JSON.parse(JSON.stringify(core.normalizeKeyboardScreen(960, 266, 270))), { width: 960, height: 266 });

const downEvent = { changedTouches: [{ pageX: 500, pageY: 180 }] };
assert.deepStrictEqual(
  JSON.parse(JSON.stringify(core.extractKeyboardTouchPoint({ changedTouches: [{ screenX: 410, screenY: 125 }] }))),
  { x: 410, y: 125 }
);
let press = core.beginKeyPress('cn-a', 'a', true, downEvent, 10);
assert.strictEqual(press.character, true);
assert.strictEqual(core.finishKeyPress(press, false).commit, true);
press = core.moveKeyPress(press, { changedTouches: [{ pageX: 505, pageY: 182 }] }, 30);
assert.strictEqual(press.cancelled, false);
press = core.moveKeyPress(press, { changedTouches: [{ pageX: 550, pageY: 240 }] }, 30);
assert.strictEqual(core.finishKeyPress(press, false).commit, false);
assert.strictEqual(core.finishKeyPress(core.beginKeyPress('cn-b', 'b', true, downEvent, 11), true).commit, false);

const multiline = 'first line\nsecond longer line\nthird';
const secondLinePos = multiline.indexOf('second') + 4;
const up = core.moveCursorByVisualLine(multiline, secondLinePos, 'up', 20);
assert.strictEqual(up, 4);
const down = core.moveCursorByVisualLine(multiline, secondLinePos, 'down', 20);
assert.strictEqual(down, multiline.indexOf('third') + 4);

const simpleDisplay = core.buildKeyboardDisplayLayout('abcd', 2, {
  maxChars: 360, width: 120, fontSize: 16, markerWidth: 28
});
assert.strictEqual(simpleDisplay.rows.length, 1);
assert.strictEqual(core.cursorIndexFromDisplayPoint(simpleDisplay, 0, 0, { lineHeight: 22 }), 0);
assert.strictEqual(core.cursorIndexFromDisplayPoint(simpleDisplay, 11, 0, { lineHeight: 22 }), 1);
assert.strictEqual(core.cursorIndexFromDisplayPoint(simpleDisplay, 38, 0, { lineHeight: 22 }), 4);

const newlineDisplay = core.buildKeyboardDisplayLayout('ab\ncd', 0, {
  maxChars: 360, width: 120, fontSize: 16
});
assert.strictEqual(newlineDisplay.rows.length, 2);
assert.strictEqual(core.cursorIndexFromDisplayPoint(newlineDisplay, 0, 24, { lineHeight: 22 }), 3);
assert.strictEqual(core.cursorIndexFromDisplayPoint(newlineDisplay, 20, 24, { lineHeight: 22 }), 5);

const wrappedDisplay = core.buildKeyboardDisplayLayout('abcdefg', 0, {
  maxChars: 360, width: 20, fontSize: 16
});
assert.strictEqual(wrappedDisplay.rows.length, 3);
assert.strictEqual(wrappedDisplay.rows[0].breakType, 'wrap');
assert.strictEqual(core.cursorIndexFromDisplayPoint(wrappedDisplay, 0, 23, { lineHeight: 22 }), 3);
const cjkDisplay = core.buildKeyboardDisplayLayout('你好中国', 0, {
  maxChars: 360, width: 32, fontSize: 16
});
assert.strictEqual(cjkDisplay.rows.length, 2);
assert.strictEqual(core.cursorIndexFromDisplayPoint(cjkDisplay, 0, 23, { lineHeight: 22 }), 2);

const longDisplay = core.buildKeyboardDisplayLayout('x'.repeat(500), 250, {
  maxChars: 100, width: 120, fontSize: 16, markerWidth: 28
});
assert.strictEqual(longDisplay.sliceStart, 200);
assert.strictEqual(longDisplay.sliceEnd, 300);
assert.strictEqual(longDisplay.hasPrefixMarker, true);
assert.strictEqual(longDisplay.hasSuffixMarker, true);
assert.strictEqual(core.cursorIndexFromDisplayPoint(longDisplay, -100, -100, { lineHeight: 22 }), 200);
assert(core.cursorIndexFromDisplayPoint(longDisplay, 1000, 1000, { lineHeight: 22 }) <= 300);
assert.deepStrictEqual(JSON.parse(JSON.stringify(core.trimFrequencyMap({ a: 1, b: 5, c: 3 }, 2))), { b: 5, c: 3 });

const normalizedRime = rimeCore.normalizeRimeState({
  handled: true,
  composition: 'nihao',
  cursor: 5,
  candidates: [{ text: '你好', comment: 'ni hao', index: 0 }],
  page: 0,
  isLastPage: true,
  commit: ''
});
assert.strictEqual(normalizedRime.composition, 'nihao');
assert.strictEqual(normalizedRime.candidates[0].word, '你好');
assert.strictEqual(normalizedRime.candidates[0].rimeIndex, 0);
assert.strictEqual(rimeCore.isRimeGenerationCurrent(7, 7), true);
assert.strictEqual(rimeCore.isRimeGenerationCurrent(7, 8), false);
assert.strictEqual(rimeCore.shouldSuppressSyntheticEvent(1000, 1100, 420), true);
assert.strictEqual(rimeCore.shouldSuppressSyntheticEvent(1000, 1500, 420), false);
assert.strictEqual(rimeCore.shouldShowLetterKeyPreview('cn', 'cn-a', true, true), true);
assert.strictEqual(rimeCore.shouldShowLetterKeyPreview('en', 'en-z', true, true), true);
assert.strictEqual(rimeCore.shouldShowLetterKeyPreview('9', 't9-2', true, true), false);
assert.strictEqual(rimeCore.shouldShowLetterKeyPreview('cn', 'cn-a', true, false), false);
assert.strictEqual(rimeCore.shouldShowLetterKeyPreview('num', 'num-1', true, true), false);

const keyboard = fs.readFileSync(path.join(root, 'ui/src/pages/tools/keyboard.vue'), 'utf8');
const rimeBridge = fs.readFileSync(path.join(root, 'jsapi/src/RimeIme/RimeIme.cpp'), 'utf8');
const nativeBridge = fs.readFileSync(path.join(root, 'jsapi/src/bridge.cpp'), 'utf8');
const shellKeyboard = fs.readFileSync(path.join(root, 'ui/src/pages/tools/shell.vue'), 'utf8');
const settings = fs.readFileSync(path.join(root, 'ui/src/pages/tools/settings.vue'), 'utf8');
const packagingPatch = fs.readFileSync(path.join(root, 'tools/patch_aiot_toolchain.js'), 'utf8');
const resourceManager = fs.readFileSync(path.join(root, 'jsapi/src/RimeIme/RimeResources.cpp'), 'utf8');
const resourceHeader = fs.readFileSync(path.join(root, 'jsapi/src/RimeIme/RimeResources.h'), 'utf8');
assert(keyboard.includes("inputMode: 'text'"));
assert(keyboard.includes('signature === this._lastSessionSignature'));
assert(keyboard.includes('this._suppressedClicks = {}'));
assert(keyboard.includes('scheduleClickFallback(id, callback)'));
assert(!keyboard.includes('}, 140);'));
assert(keyboard.includes('this.cancelPendingClickFallback(finished.id)'));
assert(keyboard.includes('deferVirtualKeyAction(kind, value)'));
const deferredAction = keyboard.slice(keyboard.indexOf('deferVirtualKeyAction(kind, value)'), keyboard.indexOf('updateKeyPressMovement(event'));
assert(!deferredAction.includes('setTimeout'));
assert(keyboard.includes('this._activeKeyPress = next'));
assert(!keyboard.includes('this.keyPress = moveKeyPress(this.keyPress, event, 34)'));
assert(keyboard.includes('key-preview-bubble'));
assert(keyboard.includes('key-preview-cap'));
assert(keyboard.includes('key-preview-bridge'));
assert(keyboard.includes('keyPreviewExpandFromKey'));
assert(keyboard.includes("transformOrigin: Math.round(bubbleWidth / 2) + 'px ' + bubbleHeight + 'px'"));
assert(keyboard.includes('background-color: #4b4b4f'));
assert(keyboard.includes('this.keyPress.startY || this.keyPress.y'));
assert(keyboard.includes('resolveKeyPreviewCenterX()'));
assert(keyboard.includes('shouldShowLetterKeyPreview'));
assert(keyboard.includes('keyboard-letter-animation-disabled'));
assert(keyboard.includes('class="key letter-key"'));
assert(keyboard.includes('class="key cn-key letter-key"'));
assert(keyboard.includes("'t9-' + k.num, k.num, 'pinyin', k.char, $event, false"));
assert(settings.includes('keyboardKeyPreviewEnabled'));
assert(settings.includes('26键按键动画'));
assert(keyboard.includes("@longpress=\"onDisplayLongPress($event)\""));
assert(keyboard.includes('ref="displayScreen"'));
assert(keyboard.includes('refreshDisplayContentRect()'));
assert(keyboard.includes('Math.sqrt(dx * dx + dy * dy) > 28'));
assert(keyboard.includes("@touchcancel=\"onDisplayCursorTouch('cancel', $event)\""));
assert(keyboard.includes(':scrollable="!cursorDrag.active"'));
assert(keyboard.includes('cursorIndexFromDisplayPoint'));
assert(keyboard.includes('this.displayClickSuppressedUntil = Date.now() + 500'));
assert(keyboard.includes('this.clearCursorDrag(false)'));
assert(!keyboard.includes('background-color: #f4f4f6'));
assert(keyboard.includes("@touchcancel=\"onVirtualKeyTouch('cancel'"));
assert(keyboard.includes("this.rime.processKey(this.rimeSessionId"));
assert(keyboard.includes("this.rime.selectCandidate(this.rimeSessionId"));
assert(keyboard.includes("this._suppressedClicks[String(id || '')] = Date.now() + 700"));
assert(keyboard.includes("this.Dbase.write('tools_keyboard_preferences_v1'"));
assert(keyboard.includes("if (this.inputMode === 'password' || this.inputMode === 'number') return"));
assert(keyboard.includes("'你好': ['啊', '，', '！']"));
assert(keyboard.includes("'中国': ['人', '的', '文化']"));
assert(!keyboard.includes('_lastCandidateTapAt'));
assert(!keyboard.includes("placeholder: '请输入内容'"));
const finalizeComposition = keyboard.slice(keyboard.indexOf('finalizeCompositionSession()'), keyboard.indexOf('scheduleUserWordDictSave()'));
assert(!finalizeComposition.includes('recordUserWord'));
const recordFrequencyStart = keyboard.indexOf('recordWordFrequency(word)');
const recordFrequency = keyboard.slice(recordFrequencyStart, keyboard.indexOf('    resetPinyinState(', recordFrequencyStart));
assert(!recordFrequency.includes("tools_keyboard_user_freq"));
assert(recordFrequency.includes("tools_keyboard_bigram_freq"));

assert(rimeBridge.includes('traits.prebuilt_data_dir'));
assert(rimeBridge.includes('/userdisk/loliapp/rime/user'));
assert(rimeBridge.includes('std::min(20, context.menu.num_candidates)'));
assert(rimeBridge.includes('makeOpaqueId()'));
assert(rimeBridge.includes('ImportLegacy'));
assert(keyboard.includes("migrationId: 'rime_legacy_import_v1'"));
assert(nativeBridge.includes('"RimeIme"'));
assert(!nativeBridge.includes('"Spell"'));
assert(shellKeyboard.includes('M.RimeIme'));
assert(!keyboard.includes('Spell.search'));
assert(!keyboard.includes('searchT9'));
assert(!shellKeyboard.includes('M.Spell'));

const pureSchema = fs.readFileSync(path.join(root, 'rime/source/loli_wanxiang_pure.schema.yaml'), 'utf8');
const t9Schema = fs.readFileSync(path.join(root, 'rime/source/loli_wanxiang_t9.schema.yaml'), 'utf8');
const packageManifest = JSON.parse(fs.readFileSync(path.join(root, 'rime/package.json'), 'utf8'));
const archivePath = path.join(root, 'rime', packageManifest.archive.path);
assert(pureSchema.includes('dictionary: wanxiang_pure'));
assert(!pureSchema.includes('lua_'));
assert(!pureSchema.includes('grammar:'));
assert(t9Schema.includes('xlit/abcdefghijklmnopqrstuvwxyz/22233344455566677778889999/'));
assert.strictEqual(packageManifest.dataVersion, 'wanxiang-pure-17.2.5+loli.1');
assert.strictEqual(packageManifest.packageId, 'wanxiang-pure-17.2.5-loli.1');
assert.strictEqual(packageManifest.archive.format, 'zip');
assert(packageManifest.files.some(file => file.path === 'build/wanxiang_pure.table.bin' && file.size > 70000000));
assert(fs.statSync(archivePath).isFile());
assert.strictEqual(fs.statSync(archivePath).size, packageManifest.archive.size);
assert.strictEqual(crypto.createHash('sha256').update(fs.readFileSync(archivePath)).digest('hex'), packageManifest.archive.sha256);
const archiveEntries = childProcess.execFileSync('unzip', ['-Z1', archivePath], { encoding: 'utf8' })
  .trim().split(/\r?\n/).filter(Boolean).sort();
assert.deepStrictEqual(archiveEntries, packageManifest.files.map(file => file.path).sort());
assert(!archiveEntries.some(file => file.includes('lua') || file.includes('grammar') || file.includes('__MACOSX')));
const trackedRuntimeFiles = childProcess.execFileSync('git', ['ls-files', 'rime/runtime'], {
  cwd: root,
  encoding: 'utf8'
}).trim();
assert.strictEqual(trackedRuntimeFiles, '', 'loose runtime files must not remain tracked');
assert(!fs.existsSync(path.join(root, 'jsapi/src/Spell/Spell.cpp')));
assert(!fs.existsSync(path.join(root, 'jsapi/src/Spell/DictData.h')));
assert(settings.includes('开源使用声明'));
assert(settings.includes("name: 'librime 1.16.1'"));
assert(settings.includes("name: '万象拼音 Pure 17.2.5'"));
assert(settings.includes("license: 'CC BY 4.0'"));
assert(settings.includes("name: 'Boost 1.89.0'"));
assert(settings.includes("name: 'LevelDB'"));
assert(settings.includes("name: 'OpenCC'"));
assert(settings.includes("name: 'yaml-cpp'"));
assert(settings.includes("name: 'marisa-trie'"));
assert(settings.includes("name: 'miniz 3.1.2'"));
assert(packagingPatch.includes('LOLIAPP_RIME_LICENSES'));
assert(packagingPatch.includes("THIRD_PARTY_NOTICES.md"));
assert(packagingPatch.includes("rimePackage.archive.path"));
assert(resourceHeader.includes('class ResourcePackageProvider'));
assert(resourceHeader.includes('class DownloadedArchiveProvider'));
assert(resourceManager.includes('class BundledArchiveProvider'));
assert(resourceManager.includes('/userdisk/loliapp/rime'));
assert(resourceManager.includes('mz_zip_reader_extract_to_file'));
assert(resourceManager.includes('IsSafeRelativePath'));
assert(resourceManager.includes('archive_invalid'));
assert(resourceManager.includes('CleanupChildrenExcept(resources, descriptor.packageId)'));
assert(rimeBridge.includes('resourceState'));
assert(rimeBridge.includes('resourceSource'));
assert(rimeBridge.includes('resourceProgress'));
assert(fs.existsSync(path.join(root, 'rime/licenses/librime-BSD-3-Clause.txt')));
assert(fs.existsSync(path.join(root, 'rime/licenses/wanxiang-pinyin-CC-BY-4.0.txt')));
assert(fs.existsSync(path.join(root, 'rime/licenses/miniz-MIT.txt')));

console.log('keyboard behavior tests passed');

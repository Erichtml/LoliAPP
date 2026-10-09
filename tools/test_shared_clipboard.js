// Run with Node.js >= 18: node --test tools/test_shared_clipboard.js
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

function component(file, timers = {}) {
  const source = fs.readFileSync(path.join(__dirname, '../ui/src', file), 'utf8');
  if (file.endsWith('.js')) {
    const method = source.match(/    copyMessage: function \(\) \{[\s\S]*?\n    \},/)[0];
    return vm.runInNewContext('({ methods: { ' + method + ' } })');
  }
  let script = file.endsWith('.vue') ? source.match(/<script>([\s\S]*?)<\/script>/)[1] : source;
  script = script.replace(/^import[\s\S]*?from\s+['"][^'"]+['"];?\s*$/gm, '');
  script = script.replace('export default', 'const component =');
  return vm.runInNewContext(script + '\ncomponent', { ...timers, require() { return {}; } });
}

function storage() {
  let entries = [];
  return {
    clipboard(operation, text) {
      if (operation === 'clear') entries = [];
      if (operation === 'add' || operation === 'remove') entries = entries.filter(entry => entry !== text);
      if (operation === 'add' && text) entries.unshift(text);
      entries = entries.slice(0, 50);
      return entries.slice();
    },
    // Regression guard: no UI writer may use stale whole-table updates.
    read() { throw new Error('generic cached reads are forbidden'); },
    write() { throw new Error('whole-table writes are forbidden'); }
  };
}

function copyMethod(file, name) {
  const source = fs.readFileSync(path.join(__dirname, '../ui/src/pages/apps', file + '.vue'), 'utf8');
  const method = source.match(new RegExp('    ' + name + ': function[\\s\\S]*?\\n    \\},'))[0];
  return vm.runInNewContext('({' + method + '})')[name];
}

for (const name of ['keyboard', 'shell']) {
  test(name + ': external copies appear while visible; hide stops reads and show refreshes', () => {
    let nextId = 0;
    const timers = new Map();
    const page = component('pages/tools/' + name + '.vue', {
      setInterval(callback) { const id = nextId++; timers.set(id, callback); return id; },
      clearInterval(id) { timers.delete(id); }
    });
    const store = storage();
    const ctx = { ...page.methods, Dbase: store, clipMaxHistory: 50, clipboard: '', clipboardHistory: [], clipboardRefreshTimer: null };
    ctx.startClipboardRefresh();
    ctx.startClipboardRefresh();
    assert.equal(timers.size, 1);
    store.clipboard('add', '来自外部网页');
    [...timers.values()][0]();
    assert.deepEqual(Array.from(ctx.clipboardHistory), ['来自外部网页']);
    // Unchanged refreshes do not rerender the list.
    const displayed = ctx.clipboardHistory;
    [...timers.values()][0]();
    assert.equal(ctx.clipboardHistory, displayed);
    page.onHide.call(ctx);
    assert.equal(timers.size, 0);
    store.clipboard('clear');
    ctx.startClipboardRefresh();
    assert.equal(ctx.clipboardHistory.length, 0);
    assert.equal(ctx.clipboard, '');
    ctx.stopClipboardRefresh();
    assert.equal(timers.size, 0);
  });

  test(name + ': stale pages add and remove without overwriting other copies or resurrecting cleared history', () => {
    const page = component('pages/tools/' + name + '.vue');
    const store = storage();
    const create = () => ({ ...page.methods, Dbase: store, clipMaxHistory: 50, clipboard: '', clipboardHistory: [] });
    const first = create(), second = create();
    first.addToClipboardHistory('first');
    second.addToClipboardHistory('second');
    // first still displays first, but deletion must preserve second.
    first.removeClipItem(0);
    assert.deepEqual(store.clipboard('read'), ['second']);
    first.clearClipboardHistory();
    second.addToClipboardHistory('third');
    assert.deepEqual(store.clipboard('read'), ['third']);
    first.loadClipboardHistory();
    assert.deepEqual(Array.from(first.clipboardHistory), ['third']);
    store.clipboard('clear');
    first.loadClipboardHistory();
    assert.equal(first.clipboard, '');
  });

  test(name + ': storage errors keep the last confirmed history', () => {
    const page = component('pages/tools/' + name + '.vue');
    const ctx = { ...page.methods, Dbase: { clipboard() { throw Error('disk failure'); } }, clipMaxHistory: 50,
      clipboard: 'confirmed', clipboardHistory: ['confirmed'] };
    ctx.clearClipboardHistory();
    ctx.addToClipboardHistory('uncommitted');
    ctx.loadClipboardHistory();
    assert.deepEqual(ctx.clipboardHistory, ['confirmed']);
    assert.equal(ctx.clipboard, 'confirmed');
  });
}

test('all copy entry points append through the atomic clipboard API', () => {
  const store = storage();
  for (const name of ['qqbot', 'chaty']) {
    const page = component('res/' + name + '.js');
    const ctx = { $qqDbase: store, selectedMsg: { text: name } };
    page.methods.copyMessage.call(ctx);
    assert.equal(ctx.selectedMsg, null);
  }
  const settings = component('pages/tools/settings.vue');
  settings.methods.copyCookieToClipboard.call({ Dbase: store, userInfo: { cookie: 'test-cookie' }, log() {} });
  const video = component('pages/tools/video.vue');
  video.methods.copyErrorLog.call({ getBridgeModule() { return { Datas: store }; }, errorPopupText: 'test-video-error' });
  assert.deepEqual(store.clipboard('read'), ['test-video-error', 'test-cookie', 'chaty', 'qqbot']);
});

test('assistant, chat, QQ and RCCWS copies preserve other writers and report failed commits', () => {
  const store = storage();
  for (const name of ['assis', 'chats']) {
    const ctx = { Dbase: store, selectedMsgIndex: 0, messages: [name], getDisplayText(message) { return message; } };
    copyMethod(name, 'copyMessage').call(ctx);
    assert.equal(ctx.selectedMsgIndex, null);
  }
  for (const [file, method, field] of [['qqbot_new', 'copyTextToClipboard', '$qqDbase'], ['rccws', 'rcCopyText', '$rccwsDbase']]) {
    const copy = copyMethod(file, method);
    assert.equal(copy.call({ [field]: store }, file), true);
    assert.equal(copy.call({ [field]: null }, 'uncommitted'), false);
  }
  assert.deepEqual(store.clipboard('read'), ['rccws', 'qqbot_new', 'chats', 'assis']);
});

test('QQ diagnostic copy acknowledges only successful clipboard commits', () => {
  const copy = copyMethod('qqbot', 'probeLayers');
  const store = storage(), notices = [];
  const ctx = { $qqDbase: store, messageContextMenu: { visible: true }, toast(message) { notices.push(message); } };
  copy.call(ctx);
  assert.equal(store.clipboard('read').length, 1);
  assert.equal(notices[0], '诊断已复制');
  ctx.$qqDbase = { clipboard() { throw Error('disk failure'); } };
  copy.call(ctx);
  assert.equal(notices[1], '诊断复制失败');
});

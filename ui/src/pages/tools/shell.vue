<template>
  <div class="wrapper">
    <div class="left-panel">
      <div class="action-bar">
        <div class="action-btn cancel" @click="goBack">
          <text class="action-btn-text cancel-text">返回</text>
        </div>
        <div class="action-bar-spacer"></div>
        <div class="action-btn-sys" @click="toggleSysKeyboard">
          <text class="sys-text">{{ useSysKb ? '使用虚拟键盘' : '使用系统键盘' }}</text>
        </div>
        <div class="action-bar-spacer"></div>
        <div class="action-btn confirm" @click="sendTerminalEnter">
          <text class="action-btn-text confirm-text">回车</text>
        </div>
      </div>

      <div v-if="useSysKb" class="sys-kb-area">
        <text class="sys-kb-hint">系统键盘输入中...</text>
        <text class="sys-kb-preview">{{ inputBuf || '确认后直接发送到终端' }}</text>
      </div>

      <scroller v-if="!useSysKb" class="display-screen terminal-bg" scroll-direction="vertical" :scroll-top="termScrollTop" @scroll="onTermScroll">
        <div class="display-inner" @click="focusEnd">
          <text
            v-for="(line, lineIndex) in terminalLines"
            :key="'term-' + lineIndex"
            class="terminal-output-line"
          >{{ line || ' ' }}</text>
          <text class="terminal-status-line">{{ statusText }}</text>
        </div>
      </scroller>

      <div v-if="!useSysKb" class="nav-toolbar">
        <div class="nav-btn" @click="moveCursor('start')"><text class="nav-icon">|<</text></div>
        <div class="nav-btn" @click="moveCursor('left')"><text class="nav-icon"><</text></div>
        <div class="nav-btn" @click="moveCursor('right')"><text class="nav-icon">></text></div>
        <div class="nav-btn" @click="moveCursor('end')"><text class="nav-icon">>|</text></div>
      </div>
    </div>

    <div v-if="!useSysKb" class="keyboard-panel">
      <div class="top-bar-container">
        <div class="tabs">
          <div
            v-for="tab in tabs"
            :key="tab.id"
            class="tab-item"
            :class="[currentLayout === tab.id ? 'tab-active' : '']"
            @click="switchLayout(tab.id)"
          >
            <text class="tab-text" :class="[currentLayout === tab.id ? 'tab-text-active' : '']">{{ tab.name }}</text>
          </div>
        </div>

        <div class="candidate-box" v-if="pinyinBuffer.length > 0">
          <div class="pinyin-preview">
            <text class="pinyin-text">{{ pinyinBuffer }}</text>
          </div>
          <scroller class="candidate-scroll" scroll-direction="horizontal" show-scrollbar="false">
            <div class="candidate-inner">
              <div
                v-for="(candidate, index) in candidates"
                :key="index"
                class="candidate-word"
                @touchend="onCandidateTap($event, candidate)"
              >
                <text class="candidate-text">{{ candidate.word }}</text>
              </div>
            </div>
          </scroller>
          <div class="close-candidate" @click="resetPinyinState()">
            <text class="close-icon">x</text>
          </div>
        </div>
      </div>

      <div class="term-shortcut-row">
        <div class="term-shortcut-btn" @click="handleTerminalShortcut('ctrlC')"><text class="term-shortcut-text">^C</text></div>
        <div class="term-shortcut-btn" @click="handleTerminalShortcut('ctrlZ')"><text class="term-shortcut-text">^Z</text></div>
        <div class="term-shortcut-btn" @click="handleTerminalShortcut('ctrlD')"><text class="term-shortcut-text">^D</text></div>
        <div class="term-shortcut-btn" @click="handleTerminalShortcut('esc')"><text class="term-shortcut-text">ESC</text></div>
        <div class="term-shortcut-btn" @click="handleTerminalShortcut('tab')"><text class="term-shortcut-text">TAB</text></div>
        <div class="term-shortcut-btn" @click="handleTerminalShortcut('up')"><text class="term-shortcut-text">UP</text></div>
        <div class="term-shortcut-btn" @click="handleTerminalShortcut('down')"><text class="term-shortcut-text">DN</text></div>
        <div class="term-shortcut-btn danger" @click="handleTerminalShortcut('del')"><text class="term-shortcut-text">DEL</text></div>
      </div>

      <div class="keys-container">
        <div class="keys-area" v-if="currentLayout === 'en'">
          <div class="flex-row">
            <div class="key" v-for="char in keysRow1" :key="char" @click="insert(getCase(char))">
              <text class="key-text">{{ getCase(char) }}</text>
            </div>
          </div>
          <div class="flex-row row-padded">
            <div class="key" v-for="char in keysRow2" :key="char" @click="insert(getCase(char))">
              <text class="key-text">{{ getCase(char) }}</text>
            </div>
          </div>
          <div class="flex-row">
            <div class="key special" @click="insert('\t')"><text class="special-text">Tab</text></div>
            <div class="key" v-for="char in keysRow3" :key="char" @click="insert(getCase(char))">
              <text class="key-text">{{ getCase(char) }}</text>
            </div>
            <div class="key special" @click="backspace"><text class="special-text">DEL</text></div>
          </div>
          <div class="flex-row">
            <div class="key special" :class="[isShifted ? 'toggle-active' : '']" @click="toggleShift">
              <text class="special-text" :class="[isShifted ? 'text-white' : '']">Shift</text>
            </div>
            <div class="key space" @click="insert(' ')"><text class="special-text">Space</text></div>
            <div class="key special" @click="insert('.')"><text class="key-text">.</text></div>
            <div class="key action" @click="insert('\n')"><text class="action-text">Enter</text></div>
          </div>
        </div>

        <div class="keys-area" v-if="currentLayout === 'cn'">
          <div class="flex-row">
            <div class="key cn-key" v-for="char in keysRow1" :key="char" @click="handlePinyinInput(char)">
              <text class="key-text">{{ char }}</text>
            </div>
          </div>
          <div class="flex-row row-padded">
            <div class="key cn-key" v-for="char in keysRow2" :key="char" @click="handlePinyinInput(char)">
              <text class="key-text">{{ char }}</text>
            </div>
          </div>
          <div class="flex-row">
            <div class="key special" :class="[isFilterOn ? 'toggle-active' : '']" @click="toggleFilter">
              <text class="special-text" :class="[isFilterOn ? 'text-white' : '']">Filter</text>
            </div>
            <div class="key cn-key" v-for="char in keysRow3" :key="char" @click="handlePinyinInput(char)">
              <text class="key-text">{{ char }}</text>
            </div>
            <div class="key special" @click="handleCNBackspace"><text class="special-text">DEL</text></div>
          </div>
          <div class="flex-row">
            <div class="key special" @click="insert('，')"><text class="key-text">，</text></div>
            <div class="key space" @click="handleCNSpace"><text class="special-text">拼音/Space</text></div>
            <div class="key special" @click="insert('。')"><text class="key-text">。</text></div>
            <div class="key action" @click="insert('\n')"><text class="action-text">换行</text></div>
          </div>
        </div>

        <div class="keys-area" v-if="currentLayout === '9'">
          <div class="flex-row">
            <div class="key-wrapper w-25">
              <div class="key special-dark" @click="handleCNBackspace"><text class="special-text">DEL</text></div>
            </div>
            <div class="key-wrapper w-25">
              <div class="key special-dark" @click="resetPinyinState()"><text class="special-text">重输</text></div>
            </div>
            <div class="key-wrapper w-25" v-for="(k, i) in t9KeysSlice1" :key="i">
              <div class="key t9-key" @click="handlePinyinInput(k.char)">
                <text class="t9-sub">{{ k.num }}</text><text class="t9-main">{{ k.main }}</text>
              </div>
            </div>
          </div>
          <div class="flex-row">
            <div class="key-wrapper w-25">
              <div class="key special-dark" @click="insert('，')"><text class="key-text">，</text></div>
            </div>
            <div class="key-wrapper w-25" v-for="(k, i) in t9KeysSlice2" :key="i">
              <div class="key t9-key" @click="handlePinyinInput(k.char)">
                <text class="t9-sub">{{ k.num }}</text><text class="t9-main">{{ k.main }}</text>
              </div>
            </div>
          </div>
          <div class="flex-row">
            <div class="key-wrapper w-25">
              <div class="key special-dark" @click="insert('。')"><text class="key-text">。</text></div>
            </div>
            <div class="key-wrapper w-25" v-for="(k, i) in t9KeysSlice3" :key="i">
              <div class="key t9-key" @click="handlePinyinInput(k.char)">
                <text class="t9-sub">{{ k.num }}</text><text class="t9-main">{{ k.main }}</text>
              </div>
            </div>
          </div>
        </div>

        <div class="keys-area" v-if="currentLayout === 'num'">
          <div class="flex-row" v-for="(row, rIndex) in numPadRows" :key="rIndex">
            <div class="key-wrapper w-20" v-for="(item, cIndex) in row" :key="cIndex">
              <div class="key" :class="[item.cls || '']" @click="handleGenericInput(item)">
                <text :class="[item.cls === 'action' ? 'action-text' : (item.cls === 'special' ? 'special-text' : 'key-text')]">{{ item.label }}</text>
              </div>
            </div>
          </div>
        </div>

        <div class="keys-area" v-if="currentLayout === 'sym'">
          <div class="flex-row" v-for="(row, rIndex) in symRows" :key="rIndex">
            <div class="key-wrapper w-20" v-for="(sym, cIndex) in row" :key="cIndex">
              <div class="key" @click="insert(sym)">
                <text class="key-text">{{ sym }}</text>
              </div>
            </div>
          </div>
          <div class="flex-row">
            <div class="key-wrapper w-20"><div class="key special" :class="[isSymEn ? 'toggle-active' : '']" @click="toggleSymMode"><text class="special-text" :class="[isSymEn?'text-white':'']">中/英</text></div></div>
            <div class="key-wrapper w-20"><div class="key" @click="insert('#')"><text class="key-text">#</text></div></div>
            <div class="key-wrapper w-20"><div class="key" @click="insert('&')"><text class="key-text">&</text></div></div>
            <div class="key-wrapper w-20"><div class="key special" @click="backspace"><text class="special-text">DEL</text></div></div>
            <div class="key-wrapper w-20"><div class="key action" @click="insert('\n')"><text class="action-text">Enter</text></div></div>
          </div>
        </div>

        <div class="keys-area" v-if="currentLayout === 'edit'">
          <div class="flex-row" v-for="(row, rIndex) in editRows" :key="rIndex">
            <div class="key-wrapper w-25" v-for="(item, cIndex) in row" :key="cIndex">
              <div
                class="key edit-key"
                :class="[
                  item.highlight ? 'edit-highlight' : '',
                  (item.action === 'select' && selectionActive) ? 'toggle-active' : ''
                ]"
                @click="handleEditAction(item)"
              >
                <text
                  class="small-text"
                  :class="[
                    item.highlight ? 'text-white' : '',
                    (item.action === 'select' && selectionActive) ? 'text-white' : ''
                  ]"
                >{{ item.label }}</text>
              </div>
            </div>
          </div>
        </div>

        <div class="keys-area clip-area" v-if="currentLayout === 'clip'">
          <div class="clip-header-row">
            <text class="clip-header-text">粘贴板历史（点击条目插入）</text>
            <div class="clip-clear-btn" @click="clearClipboardHistory">
              <text class="clip-clear-text">清空</text>
            </div>
          </div>
          <scroller class="clip-list-scroll" scroll-direction="vertical" show-scrollbar="true">
            <div v-if="clipboardHistory.length === 0" class="clip-empty-row">
              <text class="clip-empty-text">暂无记录，复制内容后自动添加</text>
            </div>
            <div
              v-for="(item, index) in clipboardHistory"
              :key="index"
              class="clip-item"
              @click="pasteFromHistory(index)"
            >
              <div class="clip-item-left">
                <text class="clip-index-text">{{ index + 1 }}</text>
                <text class="clip-item-text" :lines="2">{{ clipPreview(item) }}</text>
              </div>
              <div class="clip-item-del" @click.stop="removeClipItem(index)">
                <text class="clip-del-icon">x</text>
              </div>
            </div>
          </scroller>
        </div>
      </div>
    </div>

    <div v-if="clawMode" class="claw-overlay">
      <div class="claw-panel">
        <div class="claw-header">
          <text class="claw-title">Claw AI</text>
          <div class="claw-settings-btn" @click="showClawSettings = !showClawSettings"><text class="claw-close-t">⚙</text></div>
          <div class="claw-close" @click="clawMode = false"><text class="claw-close-t">X</text></div>
        </div>
        <div v-if="showClawSettings" class="claw-settings-panel">
          <div class="claw-set-row" @click="editClawApiBase">
            <text class="claw-set-label">Base URL</text>
            <text class="claw-set-val">{{ aiApiBase }}</text>
          </div>
          <div class="claw-set-row" @click="editClawApiKey">
            <text class="claw-set-label">API Key</text>
            <text class="claw-set-val">{{ aiApiKey.substring(0, 12) }}...</text>
          </div>
          <div class="claw-set-actions">
            <div class="claw-set-btn" @click="resetClawConfig"><text class="claw-set-btn-t">恢复默认</text></div>
          </div>
        </div>
        <scroller class="claw-output">
          <div v-if="clawMessages.length === 0" class="claw-empty">
            <text class="claw-empty-t">描述操作，AI 给出命令建议</text>
          </div>
          <div v-for="(m, mi) in clawMessages" :key="'cm'+mi" class="claw-msg">
            <text class="claw-role">{{ m.role === 'user' ? '你' : 'AI' }}</text>
            <text class="claw-content" :style="{ color: m.role === 'user' ? '#aaddff' : '#ccffcc' }">{{ m.text }}</text>
            <div v-for="(cmd, ci) in (m.cmds || [])" :key="'cmd'+ci" class="claw-cmd-row">
              <text class="claw-cmd-txt">$ {{ cmd.cmd }}</text>
              <div v-if="cmd.state === 'pending'" class="claw-cmd-btn" @click="confirmCmd(mi, ci)">
                <text class="claw-cmd-btn-t">执行</text>
              </div>
              <text v-if="cmd.state === 'done'" class="claw-cmd-result">{{ cmd.output || '(完成)' }}</text>
            </div>
          </div>
          <div v-if="clawLoading" class="claw-thinking">
            <text class="claw-thinking-t">AI 思考中...</text>
          </div>
        </scroller>
        <div class="claw-bottom">
          <div class="claw-input-box" @click="openClawKeyboard">
            <text class="claw-input-ph" v-if="!clawInput">输入需求...</text>
            <text class="claw-input-val" v-if="clawInput">{{ clawInput }}</text>
          </div>
          <div class="claw-continue" @click="continueClawTask" v-if="clawMessages.length > 0 && !clawLoading">
            <text class="claw-btn-t">继续</text>
          </div>
          <div class="claw-send" @click="sendClawMessage">
            <text class="claw-btn-t">发送</text>
          </div>
        </div>
      </div>
    </div>
  </div>
</template>

<script>
// 剪切板历史刷新间隔：原生 read 是同步桥调用（开锁+读文件+解析+转 JS），
// 每秒一次会让唯一 JS 线程持续有底噪；历史上同文件的 500ms 光标闪烁已因此加过护栏。
const CLIPBOARD_REFRESH_MS = 5000;
var _gm = null;
function getGlobalModule() {
  if (_gm) return _gm;
  try {
    var mod = require('global');
    _gm = new mod.Global();
  } catch (e) {}
  return _gm;
}

var DEFAULT_API_BASE = 'http://103.40.14.174:27447';
var API_BASE_STORAGE_KEY = 'global_api_base';
function normalizeApiBase(input) {
  var value = '';
  if (typeof input === 'string') value = input.trim();
  else if (input && typeof input === 'object' && typeof input.url === 'string') value = input.url.trim();
  if (!value) return DEFAULT_API_BASE;
  if (!/^https?:\/\//i.test(value)) value = 'https://' + value;
  value = value.replace(/\/+$/, '');
  return value || DEFAULT_API_BASE;
}
function readStoredValue(Dbase, key) {
  if (Dbase && typeof Dbase.read === 'function') {
    try { return Dbase.read(key); } catch (e) { console.error(e); }
  }
  try {
    if (typeof localStorage !== 'undefined') return localStorage.getItem(key);
  } catch (e) { console.error(e); }
  return null;
}
function loadApiBase(Dbase) {
  var savedBase = readStoredValue(Dbase, API_BASE_STORAGE_KEY);
  if (savedBase) return normalizeApiBase(savedBase);
  return DEFAULT_API_BASE;
}

var COLS = 42;
var ROWS = 12;
var MAX_SCROLLBACK = 400;
var ANSI_COLORS = ['#000000','#cc0000','#00cc00','#cccc00','#0000cc','#cc00cc','#00cccc','#cccccc','#444444','#ff3333','#33ff33','#ffff33','#3333ff','#ff33ff','#33ffff','#ffffff'];
function ansiColor(n) { return (n >= 0 && n < 16) ? ANSI_COLORS[n] : '#cccccc'; }

function TermBuffer(onScrollback) {
  this.cols = COLS;
  this.rows = ROWS;
  this.screen = [];
  this.curX = 0;
  this.curY = 0;
  this.attrFg = 7;
  this.attrBg = 0;
  this.attrBold = false;
  this.attrReverse = false;
  this.scrollTop = 0;
  this.scrollBot = ROWS - 1;
  this.savedX = 0;
  this.savedY = 0;
  this.parseState = 'N';
  this.parseParam = '';
  this._pendingCPR = '';
  this._onScrollback = onScrollback || null;
  this.reset();
}
TermBuffer.prototype.emptyLine = function () {
  var a = [];
  for (var i = 0; i < this.cols; i++) a.push({ ch: ' ', fg: 7, bg: 0, rv: false, bold: false });
  return a;
};
TermBuffer.prototype.reset = function () {
  this.screen = [];
  for (var r = 0; r < this.rows; r++) this.screen.push(this.emptyLine());
  this.curX = 0;
  this.curY = 0;
  this.attrFg = 7;
  this.attrBg = 0;
  this.attrBold = false;
  this.attrReverse = false;
  this.scrollTop = 0;
  this.scrollBot = this.rows - 1;
  this.parseState = 'N';
  this.parseParam = '';
};
TermBuffer.prototype.putCell = function (x, y, ch) {
  if (y < 0 || y >= this.rows || x < 0 || x >= this.cols) return;
  this.screen[y][x] = { ch: ch, fg: this.attrFg, bg: this.attrBg, rv: this.attrReverse, bold: this.attrBold };
};
TermBuffer.prototype.eraseRange = function (y, x0, x1) {
  if (y < 0 || y >= this.rows) return;
  for (var x = x0; x <= x1 && x < this.cols; x++) this.screen[y][x] = { ch: ' ', fg: 7, bg: 0, rv: false, bold: false };
};
TermBuffer.prototype._rowToText = function (row) {
  var t = '';
  for (var c = 0; c < row.length; c++) t += (row[c] ? row[c].ch : ' ');
  return t.replace(/\s+$/, '');
};
TermBuffer.prototype.scrollUp = function (n) {
  for (var i = 0; i < n; i++) {
    var line = this.screen[this.scrollTop];
    if (this._onScrollback && line) {
      var fg = line[0] ? (line[0].rv ? line[0].bg : line[0].fg) : 7;
      var bg = line[0] ? (line[0].rv ? line[0].fg : line[0].bg) : 0;
      this._onScrollback({ text: this._rowToText(line), fg: fg, bg: bg });
    }
    this.screen.splice(this.scrollTop, 1);
    this.screen.splice(this.scrollBot, 0, this.emptyLine());
  }
};
TermBuffer.prototype.scrollDown = function (n) {
  for (var i = 0; i < n; i++) {
    this.screen.splice(this.scrollBot, 1);
    this.screen.splice(this.scrollTop, 0, this.emptyLine());
  }
};
TermBuffer.prototype.lineFeed = function () {
  if (this.curY === this.scrollBot) this.scrollUp(1);
  else if (this.curY < this.rows - 1) this.curY++;
};
TermBuffer.prototype.write = function (data) {
  this._pendingCPR = '';
  for (var i = 0; i < data.length; i++) this._processChar(data.charCodeAt(i), data[i]);
  return this._pendingCPR;
};
TermBuffer.prototype._processChar = function (code, ch) {
  if (this.parseState === 'N') {
    if (code === 0x1b) { this.parseState = 'E'; this.parseParam = ''; }
    else if (code === 0x0d) { this.curX = 0; }
    else if (code === 0x0a) { this.lineFeed(); }
    else if (code === 0x08) { if (this.curX > 0) this.curX--; }
    else if (code === 0x09) { this.curX = Math.min(this.cols - 1, (Math.floor(this.curX / 8) + 1) * 8); }
    else if (code >= 0x20) {
      this.putCell(this.curX, this.curY, ch);
      this.curX++;
      if (this.curX >= this.cols) { this.curX = 0; this.lineFeed(); }
    }
  } else if (this.parseState === 'E') {
    if (ch === '[') { this.parseState = 'C'; this.parseParam = ''; }
    else if (ch === ']') { this.parseState = 'O'; }
    else if (ch === '7') { this.savedX = this.curX; this.savedY = this.curY; this.parseState = 'N'; }
    else if (ch === '8') { this.curX = this.savedX; this.curY = this.savedY; this.parseState = 'N'; }
    else if (ch === 'M') { if (this.curY === this.scrollTop) this.scrollDown(1); else if (this.curY > 0) this.curY--; this.parseState = 'N'; }
    else if (ch === 'c') { this.reset(); this.parseState = 'N'; }
    else { this.parseState = 'N'; }
  } else if (this.parseState === 'C') {
    if ((code >= 0x30 && code <= 0x3f) || ch === '?') this.parseParam += ch;
    else if (code >= 0x40 && code <= 0x7e) { this._handleCSI(ch, this.parseParam); this.parseState = 'N'; this.parseParam = ''; }
    else if (code < 0x20) { this.parseState = 'N'; }
  } else if (this.parseState === 'O') {
    if (code === 0x07 || code === 0x1b) this.parseState = 'N';
  }
};
TermBuffer.prototype._handleCSI = function (cmd, params) {
  var priv = params.charAt(0) === '?';
  var ps = (priv ? params.slice(1) : params).split(';').map(function (s) {
    var n = parseInt(s, 10);
    return isNaN(n) ? 0 : n;
  });
  var p0 = ps[0] || 0;
  var p1 = ps[1] || 0;
  var r;
  switch (cmd) {
    case 'A': this.curY = Math.max(this.scrollTop, this.curY - (p0 || 1)); break;
    case 'B': this.curY = Math.min(this.scrollBot, this.curY + (p0 || 1)); break;
    case 'C': this.curX = Math.min(this.cols - 1, this.curX + (p0 || 1)); break;
    case 'D': this.curX = Math.max(0, this.curX - (p0 || 1)); break;
    case 'H':
    case 'f':
      this.curY = Math.min(this.rows - 1, Math.max(0, (p0 || 1) - 1));
      this.curX = Math.min(this.cols - 1, Math.max(0, (p1 || 1) - 1));
      break;
    case 'J':
      if (p0 === 0) {
        this.eraseRange(this.curY, this.curX, this.cols - 1);
        for (r = this.curY + 1; r < this.rows; r++) this.screen[r] = this.emptyLine();
      } else if (p0 === 1) {
        for (r = 0; r < this.curY; r++) this.screen[r] = this.emptyLine();
        this.eraseRange(this.curY, 0, this.curX);
      } else {
        for (r = 0; r < this.rows; r++) this.screen[r] = this.emptyLine();
        this.curX = 0;
        this.curY = 0;
      }
      break;
    case 'K':
      if (p0 === 0) this.eraseRange(this.curY, this.curX, this.cols - 1);
      else if (p0 === 1) this.eraseRange(this.curY, 0, this.curX);
      else this.eraseRange(this.curY, 0, this.cols - 1);
      break;
    case 'S': this.scrollUp(p0 || 1); break;
    case 'T': this.scrollDown(p0 || 1); break;
    case 'm': this._handleSGR(ps); break;
    case 'n': if (p0 === 6) this._pendingCPR = '\x1b[' + (this.curY + 1) + ';' + (this.curX + 1) + 'R'; break;
    case 'r':
      this.scrollTop = Math.max(0, (p0 || 1) - 1);
      this.scrollBot = Math.min(this.rows - 1, (p1 || this.rows) - 1);
      this.curX = 0;
      this.curY = this.scrollTop;
      break;
  }
};
TermBuffer.prototype._handleSGR = function (ps) {
  if (!ps.length || (ps.length === 1 && ps[0] === 0)) {
    this.attrFg = 7;
    this.attrBg = 0;
    this.attrBold = false;
    this.attrReverse = false;
    return;
  }
  for (var i = 0; i < ps.length; i++) {
    var p = ps[i];
    if (p === 0) { this.attrFg = 7; this.attrBg = 0; this.attrBold = false; this.attrReverse = false; }
    else if (p === 1) { this.attrBold = true; }
    else if (p === 7) { this.attrReverse = true; }
    else if (p === 22) { this.attrBold = false; }
    else if (p === 27) { this.attrReverse = false; }
    else if (p >= 30 && p <= 37) { this.attrFg = p - 30; }
    else if (p === 39) { this.attrFg = 7; }
    else if (p >= 40 && p <= 47) { this.attrBg = p - 40; }
    else if (p === 49) { this.attrBg = 0; }
    else if (p >= 90 && p <= 97) { this.attrFg = p - 90 + 8; }
    else if (p >= 100 && p <= 107) { this.attrBg = p - 100 + 8; }
  }
};
export default {
  name: 'shell',
  data() {
    return {
      shell: null,
      Fetch: null,
      Dbase: null,
      spell: null,
      buf: null,
      scrollbackLines: [],
      screenLines: [],
      cursorChar: '_',
      statusText: '终端未启动',
      ptyRunning: false,
      inputBuf: '',
      readTimer: null,
      blinkTimer: null,
      autoScroll: true,
      termScrollTop: 0,
      _tabSyncTimer: null,
      _pendingInitPath: null,
      _lastPtyDataTime: 0,

      clipboard: '',
      clipboardHistory: [],
      clipMaxHistory: 50,

      clipboardRefreshTimer: null,

      clipboardHistoryFingerprint: null,
      userWordFreq: {},
      userWordDict: [],
      clearConfirmTimer: null,
      freqSaveTimer: null,
      userWordDictSaveTimer: null,
      composingOriginalBuffer: '',
      composingCommittedText: '',
      composingSegments: [],
      useSysKb: false,
      sysKbUuid: '',
      _sysKbHandler: null,
      selectionActive: false,
      selectionAnchor: -1,
      currentLayout: 'en',
      pinyinBuffer: '',
      candidateList: [],
      tabs: [
        { id: 'en', name: '英' },
        { id: 'cn', name: '中' },
        { id: '9', name: '九' },
        { id: 'num', name: '数' },
        { id: 'sym', name: '符' },
        { id: 'edit', name: '编' },
        { id: 'clip', name: '贴' }
      ],
      isShifted: false,
      isFilterOn: false,
      isSymEn: false,
      keysRow1: ['q','w','e','r','t','y','u','i','o','p'],
      keysRow2: ['a','s','d','f','g','h','j','k','l'],
      keysRow3: ['z','x','c','v','b','n','m'],
      t9AllKeys: [
        {char: 'a', num: '2', main: 'ABC'}, {char: 'd', num: '3', main: 'DEF'},
        {char: 'g', num: '4', main: 'GHI'}, {char: 'j', num: '5', main: 'JKL'},
        {char: 'm', num: '6', main: 'MNO'}, {char: 'p', num: '7', main: 'PQRS'},
        {char: 't', num: '8', main: 'TUV'}, {char: 'w', num: '9', main: 'WXYZ'}
      ],
      cnSyms: ['，','。','？','！','…','：','、','"','"','~','（','）','《','》','@'],
      enSyms: [',', '.', '?', '!', '^', ':', ';', '"', '\'', '`', '(', ')', '<', '>', '@'],
      numPadRows: [
        [{label: '1', val: '1'}, {label: '2', val: '2'}, {label: '3', val: '3'}, {label: '+', val: '+'}, {label: '-', val: '-'}],
        [{label: '4', val: '4'}, {label: '5', val: '5'}, {label: '6', val: '6'}, {label: '*', val: '*'}, {label: '/', val: '/'}],
        [{label: '7', val: '7'}, {label: '8', val: '8'}, {label: '9', val: '9'}, {label: '=', val: '='}, {label: '%', val: '%'}],
        [{label: '∞', val: '∞', cls:'special'}, {label: '0', val: '0'}, {label: '.', val: '.'}, {label: 'DEL', type:'back', cls:'special'}, {label: 'Enter', type:'enter', cls:'action'}]
      ],
      editRows: [
        [{label: 'Copy', action: 'copy'}, {label: '↑', action: 'up', highlight: true}, {label: 'Paste', action: 'paste'}, {label: 'Clear', action: 'clear'}],
        [{label: '←', action: 'left', highlight: true}, {label: '↓', action: 'down', highlight: true}, {label: '→', action: 'right', highlight: true}, {label: 'Enter', action: 'enter', highlight: true}],
        [{label: '|◀', action: 'start'}, {label: '▶|', action: 'end'}, {label: 'Select', action: 'select'}, {label: 'DEL', action: 'backspace', highlight: true}]
      ],

      clawMode: false,
      clawInput: '',
      clawMessages: [],
      clawLoading: false,
      showClawSettings: false,
      aiApiBase: DEFAULT_API_BASE,
      aiApiKey: '',
      aiModel: 'deepseek'
    };
  },
  computed: {
    candidates() { return this.candidateList; },
    terminalLines() {
      var lines = [];
      for (var i = 0; i < this.scrollbackLines.length; i++) lines.push(this.scrollbackLines[i].text || '');
      for (var j = 0; j < this.screenLines.length; j++) lines.push((this.screenLines[j].text || '').replace(/\s+$/, ''));
      return lines.slice(-MAX_SCROLLBACK);
    },
    t9KeysSlice1() { return this.t9AllKeys.slice(0, 2); },
    t9KeysSlice2() { return this.t9AllKeys.slice(2, 5); },
    t9KeysSlice3() { return this.t9AllKeys.slice(5, 8); },
    currentSymbolSet() { return this.isSymEn ? this.enSyms : this.cnSyms; },
    symRows() { var all = this.currentSymbolSet; return [all.slice(0, 5), all.slice(5, 10), all.slice(10, 15)]; }
  },
  mounted() {
    try {
      var M = require('bridge');
      if (M.__pageContext) M.__pageContext.setPageId('tools_shell');
      this.spell = M.Spell || (M.default && M.default.Spell) || null;
      if (this.spell && this.spell.init) this.spell.init();
      this.Dbase = M.Datas || M.Dbase || null;
      this.startClipboardRefresh();
      this.userWordFreq = (this.Dbase && this.Dbase.read) ? (this.Dbase.read('tools_keyboard_user_freq') || {}) : {};
      this.userWordDict = this.normalizeUserWordDict(this.Dbase && this.Dbase.read ? this.Dbase.read('tools_keyboard_user_dict') : []);
    } catch (e) { console.error(e); }
    var self = this;
    self.buf = new TermBuffer(function (line) { self.addScrollback(line); });
    self.refreshScreen();
    setTimeout(function () { self.initShell(); }, 500);
  },
  onShow() {
    try {
      var M = require('bridge');
      if (M.__pageContext) M.__pageContext.setPageId('tools_shell');
    } catch (e) { console.error(e); }
    // 恢复切页时暂停的 PTY 轮询/光标闪烁（两个方法都先清旧定时器，幂等）
    if (this.ptyRunning) {
      this.startReadLoop();
      this.startBlink();
    }
    this.startClipboardRefresh();
    try {
      var p = this.$page && this.$page.options && this.$page.options.initPath;
      if (p) {
        var safe = this._sanitizePath(p);
        if (safe) {
          if (this.ptyRunning && this.shell) this.writeTerminal('cd ' + safe + '\n');
          else this._pendingInitPath = safe;
        }
      }
    } catch (e) { console.error(e); }
  },
  onHide() {
    this.stopClipboardRefresh();
    // 页面切走必须停表：50ms PTY 轮询 + 500ms 光标闪烁若在后台继续跑，
    // JS 线程（全 app 单线程）被持续占用，表现为"整个 app 都卡"。
    // onShow 里恢复。PTY 本身不受影响，切回后下一轮 read 会补上输出。
    if (this.readTimer) { clearTimeout(this.readTimer); this.readTimer = null; }
    if (this.blinkTimer) { clearInterval(this.blinkTimer); this.blinkTimer = null; }
    if (this._candTimer) { clearTimeout(this._candTimer); this._candTimer = null; }
  },
  beforeDestroy() {
    this.closeSysKeyboard();
    this.stopClipboardRefresh();
    if (this.freqSaveTimer) clearTimeout(this.freqSaveTimer);
    if (this.userWordDictSaveTimer) clearTimeout(this.userWordDictSaveTimer);
    if (this.clearConfirmTimer) clearTimeout(this.clearConfirmTimer);
    this.cleanup();
  },
  methods: {
    _sanitizePath: function (p) {
      if (typeof p !== 'string') return '';
      if (/[;|$`(){}[\]<>#&!~*?\\\n\r]/.test(p)) return '';
      var t = p.trim();
      if (!t || t.length > 1024) return '';
      return t;
    },
    addScrollback(line) {
      this.scrollbackLines.push({ text: line.text, color: ansiColor(line.fg), bg: (line.bg && line.bg !== 0) ? ansiColor(line.bg) : '#000000' });
      if (this.scrollbackLines.length > MAX_SCROLLBACK) this.scrollbackLines.splice(0, this.scrollbackLines.length - MAX_SCROLLBACK);
    },
    initShell() {
      var self = this;
      var M = null;
      try { M = require('bridge'); } catch (e) { console.error(e); }
      if (!M && typeof bridge !== 'undefined') M = bridge;
      if (!M || !M.Shell || !M.Shell.openPty) {
        self.statusText = 'Bridge不可用';
        self.addScrollback({ text: '[错误] Bridge不可用', fg: 1, bg: 0 });
        self.refreshScreen();
        return;
      }
      self.shell = M.Shell;
      if (M.Fetch) self.Fetch = M.Fetch;
      self.Dbase = M.Datas || M.Dbase || self.Dbase || null;
      self.aiApiBase = self.loadAiApiBase();
      self.aiApiKey = self.loadAiApiKey();
      var ok = false;
      try { ok = self.shell.openPty(COLS, ROWS); } catch (e) {
        self.addScrollback({ text: '[PTY错误] ' + String(e), fg: 1, bg: 0 });
        self.refreshScreen();
        return;
      }
      if (!ok) {
        self.statusText = 'PTY失败';
        self.addScrollback({ text: '[错误] openPty失败', fg: 1, bg: 0 });
        self.refreshScreen();
        return;
      }
      self.ptyRunning = true;
      self.statusText = 'PTY就绪';
      self.startReadLoop();
      self.startBlink();
      if (self._pendingInitPath) {
        var p = self._pendingInitPath;
        self._pendingInitPath = null;
        var safe = self._sanitizePath(p);
        if (safe) {
          setTimeout(function () {
            self.writeTerminal('cd ' + safe + '\n');
          }, 300);
        }
      }
    },
    startReadLoop() {
      var self = this;
      if (self.readTimer) {
        clearTimeout(self.readTimer);
        self.readTimer = null;
      }
      function loop() {
        if (!self.shell || !self.ptyRunning) return;
        var dirty = false;
        try {
          for (var i = 0; i < 8; i++) {
            var data = self.shell.readPty() || '';
            if (!data.length) break;
            self._lastPtyDataTime = Date.now();
            if (data.indexOf('Display all') >= 0 && data.indexOf('possibilities') >= 0) {
              try { self.shell.writePty('y\n'); } catch (e2) { console.error(e2); }
            }
            var cpr = self.buf.write(data);
            if (cpr) {
              self.buf._pendingCPR = '';
              try { self.shell.writePty(cpr); } catch (e3) { console.error(e3); }
            }
            dirty = true;
          }
        } catch (e) { console.error(e); }
        if (dirty) {
          self.refreshScreen();
          self.inputBuf = self.getInputLineFromScreen();
          if (self.autoScroll) self.scrollToBottom();
        }
        try {
          if (!self.shell.isPtyRunning()) {
            self.ptyRunning = false;
            self.statusText = 'PTY已退出';
            return;
          }
        } catch (e) { console.error(e); }
        // 空闲退避：有输出时 50ms 跟手，持续 1.5s 无输出降到 150ms
        //（降低常驻 JS 唤醒频率；写命令时会刷新 _lastPtyDataTime，回显不受影响）
        var idleMs = Date.now() - (self._lastPtyDataTime || 0);
        self.readTimer = setTimeout(loop, idleMs < 1500 ? 50 : 150);
      }
      loop();
    },
    startBlink() {
      var self = this;
      var on = true;
      if (self.blinkTimer) clearInterval(self.blinkTimer);
      self.blinkTimer = setInterval(function () {
        on = !on;
        self.cursorChar = on ? '_' : ' ';
      }, 500);
    },
    refreshScreen() {
      var lines = [];
      for (var r = 0; r < this.buf.rows; r++) {
        var row = this.buf.screen[r];
        var text = '';
        var fg = 7;
        var bg = 0;
        for (var c = 0; c < row.length; c++) text += (row[c] ? row[c].ch : ' ');
        if (row[0]) {
          fg = row[0].rv ? row[0].bg : row[0].fg;
          bg = row[0].rv ? row[0].fg : row[0].bg;
        }
        lines.push({ text: text, color: ansiColor(fg), bg: bg !== 0 ? ansiColor(bg) : '#000000' });
      }
      this.screenLines = lines;
    },
    scrollToBottom() {
      this.termScrollTop = (this.terminalLines.length + 4) * 24 + 9999;
    },
    onTermScroll(e) {
      if (!e) return;
      var st = e.scrollTop || 0;
      var sh = e.scrollHeight || 0;
      var ch = e.clientHeight || 0;
      this.autoScroll = (sh - st - ch < 60);
    },
    writeTerminal(text) {
      if (!this.shell || !this.ptyRunning) return;
      this._lastPtyDataTime = Date.now();  // 空闲退避下也保证回显跟手
      try { this.shell.writePty(text); } catch (e) { console.error(e); }
    },
    getInputLineFromScreen() {
      try {
        var row = this.buf.screen[this.buf.curY];
        if (!row) return '';
        var text = '';
        for (var c = 0; c < row.length; c++) text += (row[c] ? row[c].ch : ' ');
        text = text.replace(/\s+$/, '');
        var prompts = ['$ ', '# ', '% ', '> '];
        for (var i = 0; i < prompts.length; i++) {
          var idx = text.lastIndexOf(prompts[i]);
          if (idx >= 0) return text.substring(idx + prompts[i].length);
        }
        return text;
      } catch (e) {
        return this.inputBuf;
      }
    },
    scheduleInputSync(delay) {
      var self = this;
      if (self._tabSyncTimer) clearTimeout(self._tabSyncTimer);
      self._tabSyncTimer = setTimeout(function () {
        self.inputBuf = self.getInputLineFromScreen();
      }, delay || 180);
    },
    sendTerminalEnter() {
      this.resetPinyinState();
      this.writeTerminal('\r');
      this.inputBuf = '';
      this.autoScroll = true;
      this.scrollToBottom();
    },
    insertLogic(text) {
      if (!text) return;
      this.exitSelectionMode();
      var normalized = String(text).replace(/\r\n/g, '\n');
      for (var i = 0; i < normalized.length; i++) {
        var ch = normalized[i];
        if (ch === '\n') {
          this.sendTerminalEnter();
        } else if (ch === '\t') {
          this.writeTerminal('\t');
          this.scheduleInputSync(250);
        } else {
          this.writeTerminal(ch);
          this.inputBuf += ch;
        }
      }
      this.scrollToBottom();
    },
    insert(char) { this.insertLogic(char); },
    backspace() {
      this.resetPinyinState();
      if (this.inputBuf.length > 0) this.inputBuf = this.inputBuf.slice(0, -1);
      this.writeTerminal('\x7f');
    },
    clear() {
      this.resetPinyinState();
      this.inputBuf = '';
      this.writeTerminal('\x15');
    },
    getCase(char) { return this.isShifted ? char.toUpperCase() : char.toLowerCase(); },
    toggleShift() { this.isShifted = !this.isShifted; },
    toggleSelectionMode() { this.selectionActive = !this.selectionActive; this.selectionAnchor = this.selectionActive ? 0 : -1; },
    exitSelectionMode() { this.selectionActive = false; this.selectionAnchor = -1; },
    moveCursor(direction) {
      this.resetPinyinState();
      if (direction === 'left') this.writeTerminal('\x1b[D');
      else if (direction === 'right') this.writeTerminal('\x1b[C');
      else if (direction === 'up') this.writeTerminal('\x1b[A');
      else if (direction === 'down') this.writeTerminal('\x1b[B');
      else if (direction === 'start') this.writeTerminal('\x01');
      else if (direction === 'end') this.writeTerminal('\x05');
      this.scheduleInputSync(120);
    },
    focusEnd() {
      this.exitSelectionMode();
      this.scrollToBottom();
    },
    toggleFilter() { this.isFilterOn = !this.isFilterOn; },
    toggleSymMode() { this.isSymEn = !this.isSymEn; },
    handleGenericInput(item) {
      if (item.type === 'back') this.backspace();
      else if (item.type === 'enter') this.sendTerminalEnter();
      else this.insertLogic(item.val);
    },
    handleTerminalShortcut(action) {
      this.resetPinyinState();
      switch (action) {
        case 'ctrlC':
          this.writeTerminal('\x03');
          this.inputBuf = '';
          break;
        case 'ctrlZ':
          this.writeTerminal('\x1a');
          this.scheduleInputSync(120);
          break;
        case 'ctrlD':
          this.writeTerminal('\x04');
          this.scheduleInputSync(120);
          break;
        case 'esc':
          this.writeTerminal('\x1b');
          this.scheduleInputSync(120);
          break;
        case 'tab':
          this.writeTerminal('\t');
          this.scheduleInputSync(250);
          break;
        case 'up':
          this.moveCursor('up');
          break;
        case 'down':
          this.moveCursor('down');
          break;
        case 'del':
          this.backspace();
          break;
      }
    },
    handleEditAction(item) {
      if (item.action !== 'clear' && this.clearConfirmTimer) {
        clearTimeout(this.clearConfirmTimer);
        this.clearConfirmTimer = null;
        this.editRows[0][3].label = 'Clear';
        this.editRows[0][3].highlight = false;
      }
      switch (item.action) {
        case 'select':
          this.toggleSelectionMode();
          break;
        case 'copy':
          this.addToClipboardHistory(this.inputBuf || this.getInputLineFromScreen() || '');
          break;
        case 'paste':
          this.pasteLatestClipboard();
          break;
        case 'clear':
          if (item.label === 'Clear') {
            item.label = '确认清空';
            item.highlight = true;
            var self = this;
            this.clearConfirmTimer = setTimeout(function () {
              item.label = 'Clear';
              item.highlight = false;
              self.clearConfirmTimer = null;
            }, 2000);
          } else {
            this.clear();
            item.label = 'Clear';
            item.highlight = false;
            if (this.clearConfirmTimer) {
              clearTimeout(this.clearConfirmTimer);
              this.clearConfirmTimer = null;
            }
          }
          break;
        case 'up': this.moveCursor('up'); break;
        case 'down': this.moveCursor('down'); break;
        case 'left': this.moveCursor('left'); break;
        case 'right': this.moveCursor('right'); break;
        case 'enter': this.sendTerminalEnter(); break;
        case 'start': this.moveCursor('start'); break;
        case 'end': this.moveCursor('end'); break;
        case 'backspace': this.backspace(); break;
      }
    },
    toggleSysKeyboard() {
      this.useSysKb = !this.useSysKb;
      if (this.useSysKb) this.openSysKeyboard();
      else this.closeSysKeyboard();
    },
    openSysKeyboard() {
      var self = this;
      var g = getGlobalModule();
      if (!g || typeof g.startTextEdit !== 'function') {
        self.useSysKb = false;
        return;
      }
      if (self._sysKbHandler && g.textEditFinished && g.textEditFinished.off) {
        try { g.textEditFinished.off(self._sysKbHandler); } catch (e) {}
        self._sysKbHandler = null;
      }
      self.sysKbUuid = g.startTextEdit(JSON.stringify({
        text: self.inputBuf || '',
        placeholder: '输入命令',
        autofocus: true,
        maxlength: -1,
        showCursor: true,
        confirmButtonDisabledOnTextEmpty: false,
        inputType: 'ZhCNPreferred',
        multiLinesEditVisible: true,
        enterButtonText: '发送'
      }));
      self._sysKbHandler = function (uuid, jsonData) {
        if (uuid !== self.sysKbUuid) return;
        try { g.textEditFinished.off(self._sysKbHandler); } catch (e) {}
        self._sysKbHandler = null;
        try {
          var result = JSON.parse(jsonData);
          if (result.editConfirmed) {
            var text = typeof result.text === 'string' ? result.text : '';
            if (text) self.insertLogic(text);
            self.sendTerminalEnter();
          }
        } catch (e) {}
        try { g.closeTextEdit && g.closeTextEdit(self.sysKbUuid); } catch (e2) {}
        self.sysKbUuid = '';
        self.useSysKb = false;
      };
      if (g.textEditFinished && typeof g.textEditFinished.on === 'function') g.textEditFinished.on(self._sysKbHandler);
    },
    closeSysKeyboard() {
      var g = getGlobalModule();
      if (!g) return;
      if (this._sysKbHandler && g.textEditFinished && g.textEditFinished.off) {
        try { g.textEditFinished.off(this._sysKbHandler); } catch (e) {}
        this._sysKbHandler = null;
      }
      if (typeof g.closeTextEdit === 'function' && this.sysKbUuid) {
        try { g.closeTextEdit(this.sysKbUuid); } catch (e) {}
        this.sysKbUuid = '';
      }
    },
    normalizePinyinInput(input, allowDigits) {
      if (!input) return '';
      var out = '';
      for (var i = 0; i < input.length; i++) {
        var c = input[i];
        var code = c.charCodeAt(0);
        if (code >= 65 && code <= 90) out += String.fromCharCode(code + 32);
        else if (code >= 97 && code <= 122) out += c;
        else if (allowDigits && code >= 48 && code <= 57) out += c;
      }
      return out;
    },
    normalizeUserWordDict(rawList) {
      var list = Array.isArray(rawList) ? rawList : [];
      var normalized = [];
      var seen = {};
      for (var i = 0; i < list.length; i++) {
        var item = list[i] || {};
        var word = typeof item.word === 'string' ? item.word : '';
        var pinyin = this.normalizePinyinInput(item.pinyin, false);
        var initials = this.normalizePinyinInput(item.initials, false);
        if (!word || !pinyin) continue;
        if (!initials) initials = pinyin.slice(0, 1);
        var key = word + '\u0000' + pinyin;
        if (seen[key]) continue;
        seen[key] = true;
        normalized.push({
          word: word,
          pinyin: pinyin,
          initials: initials,
          t9: this.convertToT9Key(pinyin),
          t9Initials: this.convertToT9Key(initials)
        });
      }
      return normalized;
    },
    convertToT9Key(input) {
      var normalized = this.normalizePinyinInput(input, false);
      var out = '';
      for (var i = 0; i < normalized.length; i++) out += this.charToT9Digit(normalized[i]);
      return out;
    },
    clearCompositionSession() {
      this.composingOriginalBuffer = '';
      this.composingCommittedText = '';
      this.composingSegments = [];
    },
    appendCompositionSegment(word, consumedKey, originalBuffer) {
      if (!word || !consumedKey) return;
      if (!this.composingOriginalBuffer) this.composingOriginalBuffer = originalBuffer || consumedKey;
      this.composingCommittedText += word;
      this.composingSegments.push({ word: word, pinyin: consumedKey });
    },
    finalizeCompositionSession() {
      if (!this.composingSegments || this.composingSegments.length === 0) {
        this.clearCompositionSession();
        return;
      }
      if (this.currentLayout !== '9') {
        var fullWord = this.composingCommittedText;
        var fullPinyin = '';
        var initials = '';
        for (var i = 0; i < this.composingSegments.length; i++) {
          var seg = this.composingSegments[i];
          var pinyin = this.normalizePinyinInput(seg && seg.pinyin, false);
          if (!pinyin) continue;
          fullPinyin += pinyin;
          initials += pinyin.slice(0, 1);
        }
        if (fullWord && fullWord.length > 1 && fullWord.length <= 6 && fullPinyin.length > 1 && this.composingSegments.length > 1) {
          this.recordUserWord(fullWord, fullPinyin, initials);
        }
      }
      this.clearCompositionSession();
    },
    scheduleUserWordDictSave() {
      var self = this;
      if (self.userWordDictSaveTimer) clearTimeout(self.userWordDictSaveTimer);
      self.userWordDictSaveTimer = setTimeout(function () {
        try {
          if (self.Dbase && typeof self.Dbase.write === 'function') self.Dbase.write('tools_keyboard_user_dict', self.userWordDict);
        } catch (e) {}
      }, 1000);
    },
    recordUserWord(word, pinyin, initials) {
      var normalizedPinyin = this.normalizePinyinInput(pinyin, false);
      var normalizedInitials = this.normalizePinyinInput(initials, false);
      if (!word || word.length < 2 || normalizedPinyin.length < 2) return;
      if (!normalizedInitials) normalizedInitials = normalizedPinyin.slice(0, 1);
      var existing = null;
      for (var i = 0; i < this.userWordDict.length; i++) {
        var item = this.userWordDict[i];
        if (item.word === word && item.pinyin === normalizedPinyin) { existing = item; break; }
      }
      if (existing) {
        existing.initials = normalizedInitials;
        existing.t9 = this.convertToT9Key(normalizedPinyin);
        existing.t9Initials = this.convertToT9Key(normalizedInitials);
      } else {
        this.userWordDict.unshift({
          word: word,
          pinyin: normalizedPinyin,
          initials: normalizedInitials,
          t9: this.convertToT9Key(normalizedPinyin),
          t9Initials: this.convertToT9Key(normalizedInitials)
        });
        if (this.userWordDict.length > 500) this.userWordDict = this.userWordDict.slice(0, 500);
      }
      this.recordWordFrequency(word);
      this.scheduleUserWordDictSave();
    },
    buildUserCandidates(buffer) {
      var query = this.normalizePinyinInput(buffer, this.currentLayout === '9');
      if (!query) return [];
      var resultMap = {};
      for (var i = 0; i < this.userWordDict.length; i++) {
        var item = this.userWordDict[i];
        var keys = this.currentLayout === '9'
          ? [{ value: item.t9, type: 'full' }, { value: item.t9Initials, type: 'initials' }]
          : [{ value: item.pinyin, type: 'full' }, { value: item.initials, type: 'initials' }];
        for (var j = 0; j < keys.length; j++) {
          var keyInfo = keys[j];
          var keyValue = keyInfo.value || '';
          var isMatch = false;
          var matchLength = 0;
          if (keyValue.indexOf(query) === 0) { isMatch = true; matchLength = query.length; }
          else if (query.indexOf(keyValue) === 0) { isMatch = true; matchLength = keyValue.length; }
          if (!keyValue || !isMatch) continue;
          var baseRank = 0;
          if (keyValue === query) baseRank = query.length * 100 + 50;
          else if (query.indexOf(keyValue) === 0) baseRank = keyValue.length * 100 + 40;
          if (keyInfo.type === 'full') baseRank += 20;
          var freqScore = Math.min(500, (this.userWordFreq[item.word] || 0) * 10);
          var rank = baseRank + freqScore;
          var prev = resultMap[item.word];
          if (!prev || rank > prev.rank) {
            resultMap[item.word] = { word: item.word, source: 'user', matchType: keyInfo.type, consumeLength: matchLength, order: i, rank: rank };
          }
        }
      }
      var list = [];
      for (var word in resultMap) list.push(resultMap[word]);
      list.sort(function (a, b) {
        if (a.rank !== b.rank) return b.rank - a.rank;
        return a.order - b.order;
      });
      return list.slice(0, 30);
    },
    buildSystemCandidates(buffer) {
      if (!this.spell) return [];
      var query = this.normalizePinyinInput(buffer, this.currentLayout === '9');
      if (!query) return [];
      var searchFunc = this.currentLayout === '9' ? this.spell.searchT9.bind(this.spell) : this.spell.search.bind(this.spell);
      var list = [];
      var seenSystem = {};
      for (var len = query.length; len >= 1; len--) {
        var partial = query.slice(0, len);
        var partialList = searchFunc(partial);
        if (!partialList || partialList.length === 0) continue;
        var limit = len === query.length ? partialList.length : Math.min(15, partialList.length);
        for (var i = 0; i < limit; i++) {
          var word = partialList[i];
          if (seenSystem[word]) continue;
          seenSystem[word] = true;
          var freq = this.userWordFreq[word] || 0;
          var lengthScore = len * 100;
          var orderScore = Math.max(0, 30 - i);
          var freqScore = Math.min(200, freq * 5);
          list.push({ word: word, source: 'system', order: list.length, rank: lengthScore + orderScore + freqScore, consumeLength: len });
        }
      }
      list.sort(function (a, b) { return b.rank - a.rank; });
      return list.slice(0, 60);
    },
    updateCandidates() {
      if (!this.pinyinBuffer) { this.candidateList = []; return; }
      // 60ms 尾沿防抖：每键的候选合并（用户词典全扫 + O(N) 前缀同步查词）
      // 在 JS 线程开销很大，快速连按只算最后一次，能力不变
      var self = this;
      if (this._candTimer) clearTimeout(this._candTimer);
      this._candTimer = setTimeout(function () {
        self._candTimer = null;
        self.doUpdateCandidates();
      }, 60);
    },
    doUpdateCandidates() {
      var merged = [];
      var seen = {};
      var all = this.buildUserCandidates(this.pinyinBuffer).concat(this.buildSystemCandidates(this.pinyinBuffer));
      all.sort(function (a, b) { return b.rank - a.rank; });
      for (var i = 0; i < all.length; i++) {
        var item = all[i];
        if (!item || seen[item.word]) continue;
        seen[item.word] = true;
        merged.push(item);
      }
      this.candidateList = merged;
    },
    charToT9Digit(c) {
      if (['a','b','c'].indexOf(c) >= 0) return '2';
      if (['d','e','f'].indexOf(c) >= 0) return '3';
      if (['g','h','i'].indexOf(c) >= 0) return '4';
      if (['j','k','l'].indexOf(c) >= 0) return '5';
      if (['m','n','o'].indexOf(c) >= 0) return '6';
      if (['p','q','r','s'].indexOf(c) >= 0) return '7';
      if (['t','u','v'].indexOf(c) >= 0) return '8';
      if (['w','x','y','z'].indexOf(c) >= 0) return '9';
      return '0';
    },
    handlePinyinInput(char) {
      if (this.selectionActive) this.exitSelectionMode();
      char = char.toLowerCase();
      if (this.currentLayout === '9') {
        this.pinyinBuffer += this.charToT9Digit(char);
        this.updateCandidates();
        return;
      }
      if (this.isFilterOn) {
        if (this.pinyinBuffer.length > 0 && this.pinyinBuffer.slice(-1) === char) {
          if (['a','e','i','o','u','n','g'].indexOf(char) < 0) return;
        }
      }
      this.pinyinBuffer += char;
      this.updateCandidates();
    },
    handleCNBackspace() {
      if (this.pinyinBuffer.length > 0) {
        if (this.composingSegments.length > 0) this.clearCompositionSession();
        this.pinyinBuffer = this.pinyinBuffer.slice(0, -1);
        this.updateCandidates();
      } else {
        this.backspace();
      }
    },
    resolveCandidateConsumeLength(candidate, buffer) {
      if (!candidate || !buffer) return 0;
      if (candidate.consumeLength) return candidate.consumeLength;
      return buffer.length;
    },
    selectCandidate(candidate) {
      if (!candidate) return;
      var item = typeof candidate === 'string' ? { word: candidate, source: 'system' } : candidate;
      var word = item.word;
      var originalBuffer = this.pinyinBuffer;
      if (!word || !originalBuffer) return;
      var consumeLength = this.resolveCandidateConsumeLength(item, originalBuffer);
      consumeLength = Math.max(1, Math.min(consumeLength, originalBuffer.length));
      var consumedKey = originalBuffer.slice(0, consumeLength);
      var remainingBuffer = originalBuffer.slice(consumeLength);
      this.insertLogic(word);
      this.recordWordFrequency(word);
      this.appendCompositionSegment(word, consumedKey, originalBuffer);
      if (remainingBuffer.length > 0) {
        this.pinyinBuffer = remainingBuffer;
        this.updateCandidates();
      } else {
        this.resetPinyinState(true);
      }
    },
    recordWordFrequency(word) {
      this.userWordFreq[word] = (this.userWordFreq[word] || 0) + 1;
      var self = this;
      if (self.freqSaveTimer) clearTimeout(self.freqSaveTimer);
      self.freqSaveTimer = setTimeout(function () {
        try {
          var keys = Object.keys(self.userWordFreq);
          if (keys.length > 1000) {
            var entries = keys.map(function (k) { return { w: k, f: self.userWordFreq[k] }; });
            entries.sort(function (a, b) { return b.f - a.f; });
            entries = entries.slice(0, 800);
            var newFreq = {};
            entries.forEach(function (e) { newFreq[e.w] = e.f; });
            self.userWordFreq = newFreq;
          }
          if (self.Dbase && typeof self.Dbase.write === 'function') self.Dbase.write('tools_keyboard_user_freq', self.userWordFreq);
        } catch (e) {}
      }, 1000);
    },
    resetPinyinState(shouldLearnCurrentWord) {
      this.pinyinBuffer = '';
      this.candidateList = [];
      if (shouldLearnCurrentWord === true) this.finalizeCompositionSession();
      else this.clearCompositionSession();
    },
    onCandidateTap(event, candidate) {
      if (event && event.changedTouches && event.changedTouches.length > 0) this.selectCandidate(candidate);
    },
    handleCNSpace() {
      if (this.pinyinBuffer.length > 0 && this.candidates.length > 0) this.selectCandidate(this.candidates[0]);
      else this.insert(' ');
    },
    switchLayout(id) {
      this.resetPinyinState();
      this.exitSelectionMode();
      this.currentLayout = id;
      if (id === 'clip') this.loadClipboardHistory();
    },
    notifyClipboardError() {
      try { var modal = weex.requireModule('modal'); if (modal && modal.toast) modal.toast({ message: '剪切板操作失败，请稍后重试', duration: 2 }); } catch (e) {}
    },
    // 指纹只描述「条数 + 每条长度」，避免每秒对最多 50 条各最长 16KB 的内容做全量 stringify。
    clipboardFingerprintOf(arr) {
      var list = Array.isArray(arr) ? arr : [];
      var parts = [String(list.length)];
      for (var i = 0; i < list.length; i++) {
        parts.push(typeof list[i] === 'string' ? String(list[i].length) : 'x');
      }
      return parts.join(':');
    },

    applyClipboardOperation(operation, text, quiet) {
      try {
        if (!this.Dbase || typeof this.Dbase.clipboard !== 'function') throw new Error('Clipboard bridge unavailable');
        var arr = text === undefined ? this.Dbase.clipboard(operation) : this.Dbase.clipboard(operation, text);
        if (!Array.isArray(arr)) throw new Error('Invalid clipboard response');
        arr = arr.slice(0, this.clipMaxHistory);
        var fingerprint = this.clipboardFingerprintOf(arr);
      if (fingerprint !== this.clipboardHistoryFingerprint) {
        this.clipboardHistoryFingerprint = fingerprint;
        this.clipboardHistory = arr;
      }
        this.clipboard = arr.length ? arr[0] : '';
        return true;
      } catch (e) { if (!quiet) this.notifyClipboardError(); return false; }
    },
    loadClipboardHistory(quiet) { return this.applyClipboardOperation('read', undefined, quiet); },
    startClipboardRefresh() {
      this.stopClipboardRefresh();
      this.loadClipboardHistory(true);
      var self = this;
      this.clipboardRefreshTimer = setInterval(function () { self.loadClipboardHistory(true); }, CLIPBOARD_REFRESH_MS);
    },
    stopClipboardRefresh() {
      if (this.clipboardRefreshTimer !== null) clearInterval(this.clipboardRefreshTimer);
      this.clipboardRefreshTimer = null;
    },
    addToClipboardHistory(text) { return !!text && this.applyClipboardOperation('add', text); },
    pasteLatestClipboard() {
      if (!this.loadClipboardHistory()) return false;
      if (this.clipboardHistory.length) this.insertLogic(this.clipboardHistory[0]);
      return true;
    },
    pasteFromHistory(index) {
      var text = this.clipboardHistory[index];
      if (!this.loadClipboardHistory()) return false;
      if (typeof text !== 'string' || this.clipboardHistory.indexOf(text) < 0) return false;
      this.insertLogic(text); return true;
    },
    removeClipItem(index) {
      var text = this.clipboardHistory[index];
      return typeof text === 'string' && this.applyClipboardOperation('remove', text);
    },
    clearClipboardHistory() { return this.applyClipboardOperation('clear'); },
    clipPreview(text) {
      if (!text) return '';
      var preview = text.replace(/\n/g, '↵');
      if (preview.length > 60) return preview.substring(0, 60) + '...';
      return preview;
    },
    loadAiApiBase() {
      if (!this.Dbase) return loadApiBase(null);
      try {
        var s = this.Dbase.read('ai_api_base');
        if (s && typeof s === 'string' && s.trim()) return s.trim();
      } catch (e) { console.error(e); }
      return loadApiBase(this.Dbase);
    },
    loadAiApiKey() {
      if (!this.Dbase) return this.aiApiKey;
      try {
        var s = this.Dbase.read('ai_api_key');
        if (s && typeof s === 'string' && s.trim()) return s.trim();
      } catch (e) { console.error(e); }
      return this.aiApiKey;
    },
    saveClawConfig() {
      if (!this.Dbase) return;
      try {
        this.Dbase.write('ai_api_base', this.aiApiBase);
        this.Dbase.write('ai_api_key', this.aiApiKey);
      } catch (e) { console.error(e); }
    },
    resetClawConfig() {
      this.aiApiBase = loadApiBase(this.Dbase);
      this.aiApiKey = '';
      if (this.Dbase) {
        try {
          this.Dbase.write('ai_api_base', null);
          this.Dbase.write('ai_api_key', null);
        } catch (e) { console.error(e); }
      }
    },
    editClawApiBase() {
      var self = this;
      try {
        $falcon.navTo('tools_keyboard', { data: self.aiApiBase });
        var handler = function (e) {
          $falcon.off('tools_keyboard', handler);
          var val = '';
          if (typeof e === 'string') val = e;
          else if (e && typeof e === 'object') {
            if (typeof e.data === 'string') val = e.data;
            else if (e.data && typeof e.data === 'object' && typeof e.data.data === 'string') val = e.data.data;
            else if (typeof e.value === 'string') val = e.value;
            else if (typeof e.text === 'string') val = e.text;
          }
          if (typeof val === 'string' && val.trim()) {
            self.aiApiBase = val.trim().replace(/\/+$/, '');
            self.saveClawConfig();
          }
        };
        $falcon.on('tools_keyboard', handler);
      } catch (e) { console.error(e); }
    },
    editClawApiKey() {
      var self = this;
      try {
        $falcon.navTo('tools_keyboard', { data: self.aiApiKey });
        var handler = function (e) {
          $falcon.off('tools_keyboard', handler);
          var val = '';
          if (typeof e === 'string') val = e;
          else if (e && typeof e === 'object') {
            if (typeof e.data === 'string') val = e.data;
            else if (e.data && typeof e.data === 'object' && typeof e.data.data === 'string') val = e.data.data;
            else if (typeof e.value === 'string') val = e.value;
            else if (typeof e.text === 'string') val = e.text;
          }
          if (typeof val === 'string' && val.trim()) {
            self.aiApiKey = val.trim();
            self.saveClawConfig();
          }
        };
        $falcon.on('tools_keyboard', handler);
      } catch (e) { console.error(e); }
    },
    toggleClaw() {
      this.clawMode = !this.clawMode;
      this.showClawSettings = false;
    },
    openClawKeyboard() {
      var self = this;
      try {
        $falcon.navTo('tools_keyboard', { data: self.clawInput });
        var handler = function (e) {
          $falcon.off('tools_keyboard', handler);
          var d = e && e.data !== undefined ? e.data : e;
          self.clawInput = (typeof d === 'string') ? d : (d && d.value) || '';
        };
        $falcon.on('tools_keyboard', handler);
      } catch (e) { console.error(e); }
    },
    getTermContext() {
      return this.terminalLines.join('\n');
    },
    buildClawHistory() {
      var msgs = [];
      var start = Math.max(0, this.clawMessages.length - 10);
      for (var i = start; i < this.clawMessages.length; i++) {
        var m = this.clawMessages[i];
        if (m.role === 'user') msgs.push({ role: 'user', content: m.text });
        else if (m.role === 'ai') {
          var content = m.text;
          if (m.cmds) {
            for (var j = 0; j < m.cmds.length; j++) {
              var c = m.cmds[j];
              content += '\n```shell\n' + c.cmd + '\n```';
              if (c.state === 'done' && c.output) content += '\n' + c.output;
            }
          }
          msgs.push({ role: 'assistant', content: content });
        }
      }
      return msgs;
    },
    sendClawMessage() {
      var t = (this.clawInput || '').trim();
      if (!t || this.clawLoading) return;
      this.clawMessages.push({ role: 'user', text: t, cmds: [] });
      this.clawInput = '';
      this.callClawAI(null);
    },
    callClawAI(extraMsg) {
      var self = this;
      if (!self.Fetch) {
        self.clawMessages.push({ role: 'ai', text: 'Fetch不可用', cmds: [] });
        return;
      }
      var termCtx = '【终端】\n```\n' + self.getTermContext() + '\n```';
      var sysPrompt = '你是Linux嵌入式终端AI助手。简短中文回复，命令用```shell\\n命令\\n```格式。';
      var history = self.buildClawHistory();
      if (extraMsg) history.push({ role: 'user', content: termCtx + '\n\n' + extraMsg });
      else if (history.length > 0 && history[history.length - 1].role === 'user') history[history.length - 1].content = termCtx + '\n\n' + history[history.length - 1].content;
      else history.push({ role: 'user', content: termCtx });
      self.clawLoading = true;
      self.Fetch.fetch(self.aiApiBase + '/v1/chat/completions', {
        method: 'POST',
        timeout: 45,
        headers: { 'Content-Type': 'application/json', 'Authorization': 'Bearer ' + self.aiApiKey },
        body: JSON.stringify({ model: self.aiModel, max_tokens: 600, messages: [{ role: 'system', content: sysPrompt }].concat(history) })
      }).then(function (res) {
        self.clawLoading = false;
        try {
          var d = JSON.parse(res.body || res._body || '{}');
          var c = d.choices && d.choices[0] && d.choices[0].message ? d.choices[0].message.content : '(无回复)';
          self.parseClawResponse(c);
        } catch (e) {
          self.clawMessages.push({ role: 'ai', text: '解析失败', cmds: [] });
        }
      }).catch(function (err) {
        self.clawLoading = false;
        self.clawMessages.push({ role: 'ai', text: '请求失败:' + String(err), cmds: [] });
      });
    },
    parseClawResponse(content) {
      var cmds = [];
      var re = /```(?:shell|bash|sh)?\n?([\s\S]*?)```/g;
      var match;
      while ((match = re.exec(content)) !== null) {
        var cs = (match[1] || '').trim();
        if (cs) cmds.push({ cmd: cs, safe: false, state: 'pending', output: '' });
      }
      var plain = content.replace(/```(?:shell|bash|sh)?\n?[\s\S]*?```/g, '[命令]').trim();
      this.clawMessages.push({ role: 'ai', text: plain, cmds: cmds });
    },
    confirmCmd(msgIdx, cmdIdx) {
      var msg = this.clawMessages[msgIdx];
      if (!msg || !msg.cmds || !msg.cmds[cmdIdx]) return;
      var cmdObj = msg.cmds[cmdIdx];
      if (this.shell) {
        try {
          var res = this.shell.exec(cmdObj.cmd);
          cmdObj.output = (typeof res === 'object' ? (res.output || '') : String(res || ''));
        } catch (e) {
          cmdObj.output = '出错:' + String(e);
        }
      }
      cmdObj.state = 'done';
      this.clawMessages = this.clawMessages.slice();
    },
    continueClawTask() {
      if (this.clawLoading) return;
      var summary = [];
      for (var i = 0; i < this.clawMessages.length; i++) {
        var m = this.clawMessages[i];
        if (m.role === 'ai' && m.cmds) {
          for (var j = 0; j < m.cmds.length; j++) {
            var c = m.cmds[j];
            if (c.state === 'done' && c.output) summary.push('$ ' + c.cmd + '\n' + c.output);
          }
        }
      }
      var fu = summary.length > 0 ? '已执行：\n' + summary.join('\n') + '\n\n请继续。' : '请继续执行未完成的步骤。';
      this.clawMessages.push({ role: 'user', text: '[继续]', cmds: [] });
      this.callClawAI(fu);
    },
    cleanup() {
      if (this.readTimer) {
        clearTimeout(this.readTimer);
        this.readTimer = null;
      }
      if (this.blinkTimer) {
        clearInterval(this.blinkTimer);
        this.blinkTimer = null;
      }
      if (this._tabSyncTimer) {
        clearTimeout(this._tabSyncTimer);
        this._tabSyncTimer = null;
      }
      if (this.shell) {
        try { this.shell.closePty(); } catch (e) { console.error(e); }
      }
      this.ptyRunning = false;
    },
    goBack() {
      this.cleanup();
      try {
        if (this.$page && typeof this.$page.finish === 'function') this.$page.finish();
        else $falcon.navTo('desktop', {});
      } catch (e) {
        $falcon.navTo('desktop', {});
      }
    }
  }
};
</script>

<style scoped>
.wrapper {
  background-color: #121212;
  width: 100%;
  height: 100%;
  flex-direction: row;
  border-width: 1px;
  border-color: #333333;
}
.left-panel {
  width: 380px;
  background-color: #0d0d0d;
  border-right-width: 1px;
  border-right-color: #2a2a2a;
  flex-direction: column;
}
.display-screen {
  flex: 1;
  margin: 10px;
  background-color: #000000;
  border-width: 1px;
  border-color: #333333;
  border-radius: 4px;
}
.display-inner {
  padding: 8px;
  flex-direction: column;
  min-height: 100%;
}
.terminal-output-line {
  min-height: 22px;
  color: #e0e0e0;
  font-size: 16px;
  font-family: monospace;
}
.terminal-status-line {
  min-height: 22px;
  color: #666666;
  font-size: 12px;
}
.nav-toolbar { height: 50px; background-color: #1a1a1a; border-top-width: 1px; border-top-color: #333333; flex-direction: row; padding: 4px; }
.nav-btn { flex: 1; background-color: #252525; margin: 2px; border-width: 1px; border-color: #333333; border-radius: 4px; justify-content: center; align-items: center; }
.nav-icon { color: #aaaaaa; font-size: 14px; }
.keyboard-panel { flex: 1; background-color: #1e1e1e; flex-direction: column; }
.top-bar-container { height: 40px; background-color: #252525; border-bottom-width: 1px; border-bottom-color: #333333; flex-direction: row; position: relative; }
.tabs { flex: 1; flex-direction: row; }
.tab-item { flex: 1; justify-content: center; align-items: center; background-color: #222222; border-right-width: 1px; border-right-color: #2f2f2f; }
.tab-active { background-color: #333333; border-bottom-width: 2px; border-bottom-color: #007bff; }
.tab-text { color: #888888; font-size: 16px; }
.tab-text-active { color: #ffffff; font-weight: bold; }
.term-shortcut-row { height: 36px; min-height: 36px; background-color: #1a1a1a; border-bottom-width: 1px; border-bottom-color: #2f2f2f; flex-direction: row; padding-left: 3px; padding-right: 3px; align-items: center; }
.term-shortcut-btn { flex: 1; height: 28px; margin-left: 2px; margin-right: 2px; background-color: #243040; border-radius: 5px; justify-content: center; align-items: center; }
.term-shortcut-btn.danger { background-color: #3a2222; }
.term-shortcut-text { color: #cfe3ff; font-size: 12px; font-weight: bold; }
.candidate-box { position: absolute; top: 0; left: 0; right: 0; bottom: 0; background-color: #2d2d2d; flex-direction: row; align-items: center; z-index: 100; }
.pinyin-preview { padding-left: 10px; padding-right: 10px; background-color: #f0f0f0; height: 100%; justify-content: center; border-right-width: 1px; border-right-color: #cccccc; }
.pinyin-text { color: #000000; font-weight: bold; font-size: 16px; }
.candidate-scroll { flex: 1; flex-direction: row; overflow: hidden; align-items: center; padding-left: 5px; height: 100%; }
.candidate-inner { flex-direction: row; align-items: center; padding-left: 5px; padding-right: 5px; height: 100%; }
.candidate-word { padding-top: 5px; padding-bottom: 5px; padding-left: 14px; padding-right: 14px; background-color: #3e3e3e; border-radius: 4px; margin-right: 8px; border-width: 1px; border-color: #4d4d4d; justify-content: center; align-items: center; }
.candidate-text { color: #ffffff; font-size: 16px; }
.close-candidate { width: 40px; justify-content: center; align-items: center; background-color: #2a2a2a; border-left-width: 1px; border-left-color: #333333; height: 100%; }
.close-icon { color: #aaaaaa; font-size: 20px; }
.keys-container { flex: 1; padding: 1px; flex-direction: column; }
.keys-area { flex: 1; flex-direction: column; }
.flex-row { flex: 1; flex-direction: row; }
.row-padded { padding-left: 15px; padding-right: 15px; }
.key { flex: 1; background-color: #333333; border-radius: 3px; margin: 1.5px; justify-content: center; align-items: center; }
.key-wrapper { flex-direction: column; justify-content: flex-start; }
.w-20 { flex: 1; }
.w-25 { flex: 1; }
.toggle-active { background-color: #007bff; }
.special { background-color: #262626; }
.special-dark { background-color: #383838; }
.action { background-color: #0056b3; }
.space { flex: 4; }
.key-text { color: #cccccc; font-size: 18px; }
.special-text { color: #999999; font-size: 14px; }
.action-text { color: #ffffff; font-size: 16px; }
.small-text { color: #aaa; font-size: 14px; }
.text-white { color: #ffffff; }
.t9-key { flex-direction: column; }
.t9-main { font-size: 16px; color: #dddddd; font-weight: bold; }
.t9-sub { font-size: 10px; color: #666666; margin-bottom: -2px; }
.edit-key { background-color: #2b2b2b; border-width: 1px; border-color: #3a3a3a; }
.edit-highlight { background-color: #383838; }
.action-bar {
  height: 44px;
  flex-direction: row;
  align-items: center;
  justify-content: space-between;
  padding-left: 10px;
  padding-right: 10px;
  background-color: #1a1a1a;
  border-bottom-width: 1px;
  border-bottom-color: #333333;
}
.action-bar-spacer { flex: 1; }
.action-btn {
  padding-left: 16px;
  padding-right: 16px;
  padding-top: 8px;
  padding-bottom: 8px;
  border-radius: 6px;
  justify-content: center;
  align-items: center;
}
.cancel { background-color: transparent; }
.confirm { background-color: transparent; }
.action-btn-text { font-size: 16px; color: #ffffff; }
.cancel-text { color: #aaaaaa; }
.confirm-text { color: #007bff; font-weight: bold; }
.clip-area { flex-direction: column; }
.clip-header-row {
  height: 40px;
  min-height: 40px;
  max-height: 40px;
  overflow: hidden;
  flex-direction: row;
  align-items: center;
  justify-content: space-between;
  padding-left: 12px;
  padding-right: 8px;
  background-color: #252525;
  border-bottom-width: 1px;
  border-bottom-color: #333333;
}
.clip-header-text { color: #888888; font-size: 13px; height: 20px; line-height: 20px; }
.clip-clear-btn {
  padding-left: 10px;
  padding-right: 10px;
  height: 30px;
  background-color: #3a2222;
  border-radius: 4px;
  justify-content: center;
  align-items: center;
}
.clip-clear-text { color: #ff6666; font-size: 11px; line-height: 16px; }
.clip-list-scroll { flex: 1; padding-left: 6px; padding-right: 6px; padding-top: 4px; }
.clip-empty-row { height: 80px; justify-content: center; align-items: center; }
.clip-empty-text { color: #555555; font-size: 14px; }
.clip-item {
  flex-direction: row;
  align-items: center;
  background-color: #2a2a2a;
  border-radius: 6px;
  margin-bottom: 6px;
  padding-left: 10px;
  padding-right: 4px;
  padding-top: 10px;
  padding-bottom: 10px;
  border-width: 1px;
  border-color: #3a3a3a;
}
.clip-item-left { flex: 1; flex-direction: row; align-items: center; }
.clip-index-text { color: #007bff; font-size: 14px; font-weight: bold; margin-right: 10px; width: 24px; text-align: center; }
.clip-item-text { flex: 1; color: #cccccc; font-size: 14px; text-overflow: ellipsis; }
.clip-item-del {
  width: 36px;
  height: 36px;
  justify-content: center;
  align-items: center;
  border-radius: 18px;
  background-color: #3a2222;
  margin-left: 6px;
}
.clip-del-icon { color: #ff6666; font-size: 18px; }
.action-btn-sys { background-color: #1a3a2a; padding-left: 12px; padding-right: 12px; padding-top: 8px; padding-bottom: 8px; border-radius: 6px; justify-content: center; align-items: center; border-width: 1px; border-color: #2a5a3a; }
.action-btn-sys:active { background-color: #2a5a3a; }
.sys-text { color: #44cc88; font-size: 12px; }
.sys-kb-area {
  flex: 1;
  justify-content: center;
  align-items: center;
  padding: 12px;
  background-color: #0a1a0a;
}
.sys-kb-hint { color: #44cc88; font-size: 14px; margin-bottom: 10px; text-align: center; }
.sys-kb-preview { color: #cccccc; font-size: 16px; text-align: center; }
.claw-overlay { position: absolute; top: 0; left: 0; width: 100%; height: 100%; background-color: #050a0a; z-index: 50; flex-direction: column; }
.claw-panel { flex: 1; flex-direction: column; }
.claw-header { height: 28px; background-color: #0a1a10; flex-direction: row; align-items: center; padding-left: 10px; padding-right: 8px; border-bottom-width: 1px; border-bottom-color: #1a3a20; border-bottom-style: solid; }
.claw-title { color: #44ff88; font-size: 13px; font-weight: bold; flex: 1; }
.claw-close { width: 24px; height: 22px; background-color: #2a1010; border-radius: 8px; justify-content: center; align-items: center; }
.claw-close:active { background-color: #5a2020; }
.claw-close-t { color: #ff5555; font-size: 12px; }
.claw-output { flex: 1; padding-left: 8px; padding-right: 8px; padding-top: 5px; }
.claw-empty { padding-top: 16px; justify-content: center; align-items: center; }
.claw-empty-t { color: #336644; font-size: 12px; }
.claw-msg { margin-bottom: 7px; background-color: #0e1a10; border-radius: 8px; padding-top: 5px; padding-bottom: 5px; padding-left: 7px; padding-right: 7px; border-width: 1px; border-color: #1a3a20; border-style: solid; }
.claw-role { color: #33aa44; font-size: 11px; margin-bottom: 2px; }
.claw-content { font-size: 12px; }
.claw-cmd-row { flex-direction: row; align-items: center; background-color: #090e09; border-radius: 3px; margin-top: 3px; padding-top: 3px; padding-bottom: 3px; padding-left: 6px; padding-right: 5px; border-width: 1px; border-color: #1e3e1e; border-style: solid; }
.claw-cmd-txt { flex: 1; color: #88ffaa; font-size: 12px; font-family: monospace; }
.claw-cmd-btn { height: 24px; padding-left: 10px; padding-right: 10px; border-radius: 3px; background-color: #1a4a1a; justify-content: center; align-items: center; margin-left: 5px; }
.claw-cmd-btn:active { background-color: #2a7a2a; }
.claw-cmd-btn-t { color: #fff; font-size: 12px; }
.claw-cmd-result { flex: 1; color: #666; font-size: 11px; margin-left: 5px; }
.claw-thinking { height: 24px; justify-content: center; align-items: center; }
.claw-thinking-t { color: #44aa44; font-size: 12px; }
.claw-bottom { height: 34px; flex-direction: row; align-items: center; padding-left: 8px; padding-right: 8px; background-color: #0a1208; border-top-width: 1px; border-top-color: #1a3020; border-top-style: solid; }
.claw-input-box { flex: 1; height: 26px; background-color: #101810; border-radius: 8px; padding-left: 8px; justify-content: center; margin-right: 7px; border-width: 1px; border-color: #1e3a1e; border-style: solid; }
.claw-input-ph { color: #336644; font-size: 12px; }
.claw-input-val { color: #aaffaa; font-size: 12px; }
.claw-continue { width: 48px; height: 26px; background-color: #2a2a10; border-radius: 8px; justify-content: center; align-items: center; margin-right: 5px; }
.claw-continue:active { background-color: #4a4a1a; }
.claw-send { width: 48px; height: 26px; background-color: #1a4a1a; border-radius: 8px; justify-content: center; align-items: center; }
.claw-send:active { background-color: #2a7a2a; }
.claw-btn-t { color: #fff; font-size: 12px; font-weight: bold; }
.claw-settings-btn { width: 24px; height: 22px; background-color: #1a2a1a; border-radius: 8px; justify-content: center; align-items: center; margin-right: 4px; }
.claw-settings-btn:active { background-color: #2a4a2a; }
.claw-settings-panel { padding: 8px 10px; flex-direction: column; border-bottom-width: 1px; border-bottom-color: #1a3a20; border-bottom-style: solid; background-color: #0d1a10; }
.claw-set-row { flex-direction: row; align-items: center; justify-content: space-between; padding: 6px 8px; background-color: #1a2a1a; border-radius: 8px; margin-bottom: 4px; }
.claw-set-row:active { background-color: #2a4a2a; }
.claw-set-label { color: #6a8a6a; font-size: 11px; }
.claw-set-val { color: #ccffcc; font-size: 11px; max-width: 140px; text-overflow: ellipsis; overflow: hidden; }
.claw-set-actions { flex-direction: row; margin-top: 4px; }
.claw-set-btn { height: 24px; background-color: #1a2a1a; border-radius: 8px; justify-content: center; align-items: center; padding: 0 10px; }
.claw-set-btn:active { opacity: 0.6; }
.claw-set-btn-t { color: #6a8a6a; font-size: 11px; }
</style>

<template>
  <div class="term-root">

    <!-- 左侧：终端预览区 -->
    <div class="term-panel">
      <div class="term-statusbar">
        <div class="st-dot" :style="{ backgroundColor: ptyRunning ? '#00e676' : '#ff5252' }"></div>
        <text class="st-label">{{ statusText }}</text>
        <div class="st-btn" @click="toggleClaw"><text class="st-bt" :style="{ color: clawMode ? '#44ff88' : '#666' }">AI</text></div>
        <div class="st-btn" @click="goBack"><text class="st-bt" style="color:#ff5555;">X</text></div>
      </div>
      <scroller class="term-screen" scroll-y :scroll-top="termScrollTop" @scroll="onTermScroll">
        <div v-for="(line, li) in scrollbackLines" :key="'sb'+li" class="term-row">
          <text class="term-line" :style="{ color: line.color || '#555', backgroundColor: line.bg || '#000' }">{{ line.text }}</text>
        </div>
        <div v-for="(row, ri) in screenLines" :key="'sc'+ri" class="term-row">
          <text class="term-line" :style="{ color: row.color, backgroundColor: row.bg }">{{ ri === cursorRow ? injectCursor(row.text, cursorCol) : row.text }}</text>
        </div>
      </scroller>
      <div class="input-preview">
        <text class="input-prompt">$ </text>
        <text class="input-text">{{ inputBuf }}{{ cursorChar }}</text>
      </div>
    </div>

    <!-- 右侧：键盘区域 -->
    <div class="kb-panel">

      <!-- 键盘模式切换条 -->
      <div class="kb-mode-row">
<div class="kb-mode-btn" :class="{ 'kb-mode-on': kbMode === 'sys' }" @click="setKbMode('sys')"><text class="kb-mode-t" :style="{color:kbMode==='sys'?'#44ff88':'#888'}">系统</text></div>
<div class="kb-mode-btn" :class="{ 'kb-mode-on': kbMode === 'normal' }" @click="setKbMode('normal')"><text class="kb-mode-t" :style="{color:kbMode==='normal'?'#44ff88':'#888'}">普通</text></div>
<div class="kb-mode-btn" :class="{ 'kb-mode-on': kbMode === 'terminal' }" @click="setKbMode('terminal')"><text class="kb-mode-t" :style="{color:kbMode==='terminal'?'#44ff88':'#888'}">终端</text></div>
      </div>

      <!-- 系统键盘模式 -->
      <div v-if="kbMode === 'sys'" class="kb-placeholder">
        <text class="kb-placeholder-t">点击下方按钮打开系统键盘</text>
        <div class="kb-open-btn" @click="openSysKeyboard"><text class="kb-open-t">打开系统键盘</text></div>
      </div>

      <!-- 普通键盘模式 -->
      <div v-if="kbMode === 'normal'" class="kb-placeholder">
        <text class="kb-placeholder-t">点击下方按钮打开普通键盘</text>
        <div class="kb-open-btn" @click="openNormalKeyboard"><text class="kb-open-t">打开普通键盘</text></div>
      </div>

      <!-- 终端键盘模式 -->
      <template v-if="kbMode === 'terminal'">
      <div class="fn-row">
        <div class="fn-key" @click="kbCtrlC"><text class="fn-t">^C</text></div>
        <div class="fn-key" @click="kbCtrlZ"><text class="fn-t">^Z</text></div>
        <div class="fn-key" @click="kbCtrlD"><text class="fn-t">^D</text></div>
        <div class="fn-key" @click="kbEsc"><text class="fn-t">ESC</text></div>
        <div class="fn-key" @click="kbTab"><text class="fn-t">TAB</text></div>
        <div class="fn-key" @click="kbUp"><text class="fn-t">UP</text></div>
        <div class="fn-key" @click="kbDown"><text class="fn-t">DN</text></div>
        <div class="fn-key-del" @click="kbDel"><text class="fn-t">DEL</text></div>
      </div>
      <div class="kb-row">
        <div v-for="k in row1" :key="k" class="kb-key" @click="kbChar(k)"><text class="kb-t">{{ shifted ? k.toUpperCase() : k }}</text></div>
      </div>
      <div class="kb-row">
        <div v-for="k in row2" :key="k" class="kb-key" @click="kbChar(k)"><text class="kb-t">{{ shifted ? k.toUpperCase() : k }}</text></div>
        <div class="kb-enter" @click="kbEnter"><text class="fn-t">RET</text></div>
      </div>
      <div class="kb-row">
        <div class="kb-shift" @click="toggleShift"><text class="fn-t" :style="{ color: shifted ? '#38bdf8' : '#aaa' }">SFT</text></div>
        <div v-for="k in row3" :key="k" class="kb-key" @click="kbChar(k)"><text class="kb-t">{{ shifted ? k.toUpperCase() : k }}</text></div>
      </div>
      <div class="kb-row">
        <div class="kb-sym" @click="toggleSym"><text class="fn-t" :style="{ color: symMode ? '#38bdf8' : '#aaa' }">SYM</text></div>
        <div v-if="!symMode" class="kb-space" @click="kbChar(' ')"><text class="kb-t">space</text></div>
        <div v-if="symMode" class="kb-sym-char" @click="kbChar('/')"><text class="kb-t">/</text></div>
        <div v-if="symMode" class="kb-sym-char" @click="kbChar('_')"><text class="kb-t">_</text></div>
        <div v-if="symMode" class="kb-sym-char" @click="kbChar('-')"><text class="kb-t">-</text></div>
        <div v-if="symMode" class="kb-sym-char" @click="kbChar('.')"><text class="kb-t">.</text></div>
        <div v-if="symMode" class="kb-sym-char" @click="kbChar('~')"><text class="kb-t">~</text></div>
        <div v-if="symMode" class="kb-sym-char" @click="kbChar('*')"><text class="kb-t">*</text></div>
        <div v-if="symMode" class="kb-sym-char" @click="kbChar('|')"><text class="kb-t">|</text></div>
        <div v-if="symMode" class="kb-sym-char" @click="kbChar('>')"><text class="kb-t">></text></div>
        <div v-if="symMode" class="kb-sym-char" @click="kbChar(' ')"><text class="kb-t">sp</text></div>
        <div v-if="!symMode" class="kb-sym-char" @click="kbChar('/')"><text class="kb-t">/</text></div>
        <div v-if="!symMode" class="kb-sym-char" @click="kbChar('.')"><text class="kb-t">.</text></div>
        <div v-if="!symMode" class="kb-sym-char" @click="kbChar('-')"><text class="kb-t">-</text></div>
      </div>
      </template>
    </div>

    <!-- Claw AI 全屏浮层 -->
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
import { DEFAULT_API_BASE, loadApiBase } from '../../utils/api-config.js';

var COLS = 42;
var ROWS = 12;
var MAX_SCROLLBACK = 400;
var ANSI_COLORS = ['#000000','#cc0000','#00cc00','#cccc00','#0000cc','#cc00cc','#00cccc','#cccccc','#444444','#ff3333','#33ff33','#ffff33','#3333ff','#ff33ff','#33ffff','#ffffff'];
function ansiColor(n) { return (n >= 0 && n < 16) ? ANSI_COLORS[n] : '#cccccc'; }
var SAFE_CMD_RE = /^\s*(ls|ll|la|cat\s|head\s|tail\s|pwd|echo\s|whoami|id|uname|hostname|ps[\s$]|df[\s$]|du\s|free|env|printenv|which\s|file\s|find\s|grep\s|wc\s|sort|uniq|stat\s|date|uptime)\b/;

function TermBuffer(onScrollback) {
  this.cols = COLS; this.rows = ROWS; this.screen = [];
  this.curX = 0; this.curY = 0; this.attrFg = 7; this.attrBg = 0; this.attrBold = false; this.attrReverse = false;
  this.scrollTop = 0; this.scrollBot = ROWS - 1; this.savedX = 0; this.savedY = 0;
  this.parseState = 'N'; this.parseParam = ''; this._pendingCPR = ''; this._onScrollback = onScrollback || null;
  this.reset();
}
TermBuffer.prototype.emptyLine = function() { var a = []; for (var i = 0; i < this.cols; i++) a.push({ ch: ' ', fg: 7, bg: 0, rv: false, bold: false }); return a; };
TermBuffer.prototype.reset = function() { this.screen = []; for (var r = 0; r < this.rows; r++) this.screen.push(this.emptyLine()); this.curX = 0; this.curY = 0; this.attrFg = 7; this.attrBg = 0; this.attrBold = false; this.attrReverse = false; this.scrollTop = 0; this.scrollBot = this.rows - 1; this.parseState = 'N'; this.parseParam = ''; };
TermBuffer.prototype.putCell = function(x, y, ch) { if (y < 0 || y >= this.rows || x < 0 || x >= this.cols) return; this.screen[y][x] = { ch: ch, fg: this.attrFg, bg: this.attrBg, rv: this.attrReverse, bold: this.attrBold }; };
TermBuffer.prototype.eraseRange = function(y, x0, x1) { if (y < 0 || y >= this.rows) return; for (var x = x0; x <= x1 && x < this.cols; x++) this.screen[y][x] = { ch: ' ', fg: 7, bg: 0, rv: false, bold: false }; };
TermBuffer.prototype._rowToText = function(row) { var t = ''; for (var c = 0; c < row.length; c++) t += (row[c] ? row[c].ch : ' '); return t.replace(/\s+$/, ''); };
TermBuffer.prototype.scrollUp = function(n) { for (var i = 0; i < n; i++) { var line = this.screen[this.scrollTop]; if (this._onScrollback && line) { var fg = line[0] ? (line[0].rv ? line[0].bg : line[0].fg) : 7; var bg = line[0] ? (line[0].rv ? line[0].fg : line[0].bg) : 0; this._onScrollback({ text: this._rowToText(line), fg: fg, bg: bg }); } this.screen.splice(this.scrollTop, 1); this.screen.splice(this.scrollBot, 0, this.emptyLine()); } };
TermBuffer.prototype.scrollDown = function(n) { for (var i = 0; i < n; i++) { this.screen.splice(this.scrollBot, 1); this.screen.splice(this.scrollTop, 0, this.emptyLine()); } };
TermBuffer.prototype.lineFeed = function() { if (this.curY === this.scrollBot) this.scrollUp(1); else if (this.curY < this.rows - 1) this.curY++; };
TermBuffer.prototype.write = function(data) { this._pendingCPR = ''; for (var i = 0; i < data.length; i++) this._processChar(data.charCodeAt(i), data[i]); return this._pendingCPR; };
TermBuffer.prototype._processChar = function(code, ch) {
  if (this.parseState === 'N') {
    if (code === 0x1b) { this.parseState = 'E'; this.parseParam = ''; } else if (code === 0x0d) { this.curX = 0; } else if (code === 0x0a) { this.lineFeed(); } else if (code === 0x08) { if (this.curX > 0) this.curX--; } else if (code === 0x09) { this.curX = Math.min(this.cols - 1, (Math.floor(this.curX / 8) + 1) * 8); } else if (code === 0x07) {} else if (code >= 0x20) { this.putCell(this.curX, this.curY, ch); this.curX++; if (this.curX >= this.cols) { this.curX = 0; this.lineFeed(); } }
  } else if (this.parseState === 'E') {
    if (ch === '[') { this.parseState = 'C'; this.parseParam = ''; } else if (ch === ']') { this.parseState = 'O'; } else if (ch === '7') { this.savedX = this.curX; this.savedY = this.curY; this.parseState = 'N'; } else if (ch === '8') { this.curX = this.savedX; this.curY = this.savedY; this.parseState = 'N'; } else if (ch === 'M') { if (this.curY === this.scrollTop) this.scrollDown(1); else if (this.curY > 0) this.curY--; this.parseState = 'N'; } else if (ch === 'c') { this.reset(); this.parseState = 'N'; } else { this.parseState = 'N'; }
  } else if (this.parseState === 'C') {
    if ((code >= 0x30 && code <= 0x3f) || ch === '?') { this.parseParam += ch; } else if (code >= 0x40 && code <= 0x7e) { this._handleCSI(ch, this.parseParam); this.parseState = 'N'; this.parseParam = ''; } else if (code < 0x20) { this.parseState = 'N'; }
  } else if (this.parseState === 'O') { if (code === 0x07 || code === 0x1b) this.parseState = 'N'; }
};
TermBuffer.prototype._handleCSI = function(cmd, params) {
  var priv = params.charAt(0) === '?'; var ps = (priv ? params.slice(1) : params).split(';').map(function(s) { var n = parseInt(s, 10); return isNaN(n) ? 0 : n; });
  var p0 = ps[0] || 0, p1 = ps[1] || 0, i, r;
  switch (cmd) {
    case 'A': this.curY = Math.max(this.scrollTop, this.curY - (p0||1)); break; case 'B': this.curY = Math.min(this.scrollBot, this.curY + (p0||1)); break; case 'C': this.curX = Math.min(this.cols-1, this.curX+(p0||1)); break; case 'D': this.curX = Math.max(0, this.curX-(p0||1)); break;
    case 'H': case 'f': this.curY = Math.min(this.rows-1, Math.max(0,(p0||1)-1)); this.curX = Math.min(this.cols-1, Math.max(0,(p1||1)-1)); break;
    case 'J': if (p0===0) { this.eraseRange(this.curY,this.curX,this.cols-1); for(r=this.curY+1;r<this.rows;r++) this.screen[r]=this.emptyLine(); } else if (p0===1) { for(r=0;r<this.curY;r++) this.screen[r]=this.emptyLine(); this.eraseRange(this.curY,0,this.curX); } else { for(r=0;r<this.rows;r++) this.screen[r]=this.emptyLine(); this.curX=0; this.curY=0; } break;
    case 'K': if (p0===0) this.eraseRange(this.curY,this.curX,this.cols-1); else if (p0===1) this.eraseRange(this.curY,0,this.curX); else this.eraseRange(this.curY,0,this.cols-1); break;
    case 'S': this.scrollUp(p0||1); break; case 'T': this.scrollDown(p0||1); break;
    case 'm': this._handleSGR(ps); break;
    case 'n': if (p0===6) this._pendingCPR='\x1b['+(this.curY+1)+';'+(this.curX+1)+'R'; break;
    case 'r': this.scrollTop=Math.max(0,(p0||1)-1); this.scrollBot=Math.min(this.rows-1,(p1||this.rows)-1); this.curX=0; this.curY=this.scrollTop; break;
  }
};
TermBuffer.prototype._handleSGR = function(ps) {
  if (!ps.length||(ps.length===1&&ps[0]===0)) { this.attrFg=7; this.attrBg=0; this.attrBold=false; this.attrReverse=false; return; }
  for (var i=0; i<ps.length; i++) { var p=ps[i]; if(p===0){this.attrFg=7;this.attrBg=0;this.attrBold=false;this.attrReverse=false;} else if(p===1){this.attrBold=true;} else if(p===7){this.attrReverse=true;} else if(p===22){this.attrBold=false;} else if(p===27){this.attrReverse=false;} else if(p>=30&&p<=37){this.attrFg=p-30;} else if(p===39){this.attrFg=7;} else if(p>=40&&p<=47){this.attrBg=p-40;} else if(p===49){this.attrBg=0;} else if(p>=90&&p<=97){this.attrFg=p-90+8;} else if(p>=100&&p<=107){this.attrBg=p-100+8;} }
};

export default {
  name: 'terminal',
  data() {
    return {
      shell: null, Fetch: null, Dbase: null, buf: null,
      scrollbackLines: [], screenLines: [],
      cursorRow: 0, cursorCol: 0,
      statusText: '终端未启动', ptyRunning: false,
      inputBuf: '', cursorChar: '_',
      readTimer: null, blinkTimer: null, autoScroll: true, termScrollTop: 0,
      shifted: false, symMode: false,
      row1: ['q','w','e','r','t','y','u','i','o','p'],
      row2: ['a','s','d','f','g','h','j','k','l'],
      row3: ['z','x','c','v','b','n','m'],
      clawMode: false, clawInput: '', clawMessages: [], clawLoading: false, showClawSettings: false,
      aiApiBase: DEFAULT_API_BASE,
      aiApiKey: '',
      aiModel: 'deepseek',
      _pendingInitPath: null, _lastPtyDataTime: 0, _tabSyncTimer: null,
      kbMode: 'terminal', sysKbUuid: '', _sysKbHandler: null, _normalKbHandler: null, _g: null
    };
  },
  mounted() {
    try { var M = require('bridge'); if (M.__pageContext) M.__pageContext.setPageId('tools_terminal'); } catch(e) {console.error(e)}
    var self = this;
    self.buf = new TermBuffer(function(line) { self.addScrollback(line); });
    self.refreshScreen();
    setTimeout(function() { self.initShell(); }, 500);
  },
  beforeDestroy() { this.closeSysKeyboard(); this.cleanupNormalKeyboard(); this.cleanup(); },
  methods: {
    _sanitizePath: function(p) {
      if (typeof p !== 'string') return '';
      // Only allow alphanumeric, /, -, _, ., and spaces (basic path chars)
      if (/[;|$`(){}[\]<>#&!~*?\\\n\r]/.test(p)) return '';
      // Prevent going too deep or empty
      var t = p.trim();
      if (!t || t.length > 1024) return '';
      return t;
    },
    onShow() { try { var M = require('bridge'); if (M.__pageContext) M.__pageContext.setPageId('tools_terminal'); } catch(e) {console.error(e)} try { var p = this.$page && this.$page.options && this.$page.options.initPath; if (p) { var safe = this._sanitizePath(p); if (safe) { if (this.ptyRunning && this.shell) this.shell.writePty('cd '+safe+'\n'); else this._pendingInitPath = safe; } } } catch(e) {console.error(e)} },
    addScrollback(line) { this.scrollbackLines.push({ text: line.text, color: ansiColor(line.fg), bg: (line.bg && line.bg !== 0) ? ansiColor(line.bg) : '#000000' }); if (this.scrollbackLines.length > MAX_SCROLLBACK) this.scrollbackLines.splice(0, this.scrollbackLines.length - MAX_SCROLLBACK); },
    initShell() {
      var self = this; var M = null;
      try { M = require('bridge'); } catch(e) {console.error(e)}
      if (!M && typeof bridge !== 'undefined') M = bridge;
      if (!M || !M.Shell || !M.Shell.openPty) { self.statusText = 'Bridge不可用'; self.addScrollback({ text: '[错误] Bridge不可用', fg: 1, bg: 0 }); self.refreshScreen(); return; }
      self.shell = M.Shell; if (M.Fetch) self.Fetch = M.Fetch;
      self.Dbase = M.Datas || M.Dbase || null;
      self.aiApiBase = self.loadAiApiBase();
      self.aiApiKey = self.loadAiApiKey();
      var ok = false; try { ok = self.shell.openPty(COLS, ROWS); } catch(e) { self.addScrollback({ text: '[PTY错误] '+String(e), fg: 1, bg: 0 }); self.refreshScreen(); return; }
      if (!ok) { self.statusText = 'PTY失败'; self.addScrollback({ text: '[错误] openPty失败', fg: 1, bg: 0 }); self.refreshScreen(); return; }
      self.ptyRunning = true; self.statusText = 'PTY就绪'; self.startReadLoop(); self.startBlink();
      if (self._pendingInitPath) { var p = self._pendingInitPath; self._pendingInitPath = null; var safe = self._sanitizePath(p); if (safe) { setTimeout(function() { try { self.shell.writePty('cd '+safe+'\n'); } catch(e) {console.error(e)} }, 300); } }
      // 仅对当前终端会话注入本地代理环境变量（不影响系统其他进程）
      self._applyLocalSocksProxy();
    },
    _applyLocalSocksProxy: function() {
      var self = this;
      if (!self.shell || !self.ptyRunning) return;
      var enabled = false;
      if (self.Dbase) {
        try { var cfg = self.Dbase.read('sys_adaptation_configs'); if (cfg && cfg.enableLocalSocksProxy) enabled = true; } catch(e) { console.error(e); }
      }
      if (!enabled) return;
      try { self.shell.writePty('export ALL_PROXY=socks5h://127.0.0.1:1055\n'); } catch(e) { console.error(e); }
    },
    startReadLoop() {
      var self = this; if (self.readTimer) { clearTimeout(self.readTimer); self.readTimer = null; }
      function loop() {
        if (!self.shell || !self.ptyRunning) return;
        var dirty = false;
        try { for (var i = 0; i < 8; i++) { var data = self.shell.readPty() || ''; if (!data.length) break; self._lastPtyDataTime = Date.now(); if (data.indexOf('Display all') >= 0 && data.indexOf('possibilities') >= 0) { try { self.shell.writePty('y\n'); } catch(e2) {console.error(e2)} } var cpr = self.buf.write(data); if (cpr) { self.buf._pendingCPR = ''; try { self.shell.writePty(cpr); } catch(e2) {console.error(e2)} } dirty = true; } } catch(e) {console.error(e)}
        if (dirty) { self.refreshScreen(); if (self.autoScroll) self.scrollToBottom(); }
        try { if (!self.shell.isPtyRunning()) { self.ptyRunning = false; self.statusText = 'PTY已退出'; return; } } catch(e) {console.error(e)}
        self.readTimer = setTimeout(loop, 50);
      }
      loop();
    },
    startBlink() { var self = this; var on = true; if (self.blinkTimer) clearInterval(self.blinkTimer); self.blinkTimer = setInterval(function() { on = !on; self.cursorChar = on ? '_' : ' '; }, 500); },
    refreshScreen() { var lines = []; for (var r = 0; r < this.buf.rows; r++) { var row = this.buf.screen[r]; var text = '', fg = 7, bg = 0; for (var c = 0; c < row.length; c++) text += (row[c] ? row[c].ch : ' '); if (row[0]) { fg = row[0].rv ? row[0].bg : row[0].fg; bg = row[0].rv ? row[0].fg : row[0].bg; } lines.push({ text: text, color: ansiColor(fg), bg: bg !== 0 ? ansiColor(bg) : '#000000' }); } this.screenLines = lines; this.cursorRow = this.buf.curY; this.cursorCol = this.buf.curX; },
    injectCursor(text, col) { if (!text) text = ''; return text.slice(0, col) + '|' + (text[col] || ' ') + text.slice(col + 1); },
    scrollToBottom() { this.termScrollTop = (this.scrollbackLines.length + ROWS) * 14 + 9999; },
    onTermScroll(e) { if (!e) return; var st = e.scrollTop||0, sh = e.scrollHeight||0, ch = e.clientHeight||0; this.autoScroll = (sh - st - ch < 60); },
    toggleShift() { this.shifted = !this.shifted; },
    toggleSym()   { this.symMode = !this.symMode; },

    getGlobalModule: function() {
      try { var mod = require('global'); if (!this._g) { this._g = new mod.Global(); } return this._g; } catch(e) { return null; }
    },

    setKbMode: function(mode) {
      this.closeSysKeyboard();
      this.cleanupNormalKeyboard();
      this.kbMode = mode;
      if (mode === 'sys') this.openSysKeyboard();
      else if (mode === 'normal') this.openNormalKeyboard();
    },

    openSysKeyboard: function() {
      if (this.sysKbUuid) return;
      var g = this.getGlobalModule();
      if (!g || typeof g.startTextEdit !== 'function') return;
      var self = this;
      self._sysKbHandler = function(uuid, jsonData) {
        if (uuid !== self.sysKbUuid) return;
        if (!self._sysKbHandler) return; // already cleaned up (re-entrance guard)
        var input = '';
        var confirmed = false;
        try {
          var result = JSON.parse(jsonData);
          if (result.editConfirmed) {
            input = typeof result.text === 'string' ? result.text : '';
            confirmed = true;
          }
        } catch(e) {console.error(e)}
        if (!confirmed) return;
        var savedUuid = self.sysKbUuid;
        try { g.textEditFinished.off(self._sysKbHandler); } catch(e) {console.error(e)}
        self._sysKbHandler = null;
        self.sysKbUuid = '';
        try { g.closeTextEdit && g.closeTextEdit(savedUuid); } catch(e) {console.error(e)}
        if (input && self.ptyRunning && self.shell) {
          try { self.shell.writePty(input + '\n'); } catch(e) {console.error(e)}
          self.inputBuf = '';
        }
        self.kbMode = 'terminal';
      };
      if (g.textEditFinished && typeof g.textEditFinished.on === 'function') {
        g.textEditFinished.on(self._sysKbHandler);
      }
      self.sysKbUuid = g.startTextEdit(JSON.stringify({
        text: self.inputBuf,
        placeholder: '输入命令...',
        autofocus: true,
        maxlength: -1,
        showCursor: true,
        confirmButtonDisabledOnTextEmpty: false,
        inputType: 'AsciiCapable',
        enterButtonText: '发送',
      }));
    },

    openNormalKeyboard: function() {
      if (typeof $falcon === 'undefined') return;
      this.cleanupNormalKeyboard();
      var self = this;
      self._normalKbHandler = function(e) {
        $falcon.off('tools_keyboard', self._normalKbHandler);
        self._normalKbHandler = null;
        var input = '';
        if (e && e.data != null) {
          input = e.data;
          if (typeof input === 'object') input = input.value || input.text || input.data || '';
          if (typeof input !== 'string') input = String(input);
        }
        if (input && self.ptyRunning && self.shell) {
          try { self.shell.writePty(input + '\n'); } catch(e) {console.error(e)}
          self.inputBuf = '';
        }
        self.kbMode = 'terminal';
      };
      $falcon.navTo('tools_keyboard', { data: self.inputBuf });
      $falcon.on('tools_keyboard', self._normalKbHandler);
    },

    closeSysKeyboard: function() {
      var g = this.getGlobalModule();
      if (this._sysKbHandler && g && g.textEditFinished && g.textEditFinished.off) {
        try { g.textEditFinished.off(this._sysKbHandler); } catch(e) {console.error(e)}
      }
      if (this.sysKbUuid && g && g.closeTextEdit) {
        try { g.closeTextEdit(this.sysKbUuid); } catch(e) {console.error(e)}
      }
      this._sysKbHandler = null;
      this.sysKbUuid = '';
    },

    cleanupNormalKeyboard: function() {
      if (this._normalKbHandler && typeof $falcon !== 'undefined') {
        try { $falcon.off('tools_keyboard', this._normalKbHandler); } catch(e) {console.error(e)}
        this._normalKbHandler = null;
      }
    },

    kbChar(ch) { if (this.shifted && ch.length === 1 && ch >= 'a' && ch <= 'z') { ch = ch.toUpperCase(); this.shifted = false; } this.inputBuf += ch; if (this.ptyRunning && this.shell) { try { this.shell.writePty(ch); } catch(e) {console.error(e)} } },
    kbDel() { if (this.inputBuf.length > 0) this.inputBuf = this.inputBuf.slice(0,-1); if (this.ptyRunning && this.shell) { try { this.shell.writePty('\x7f'); } catch(e) {console.error(e)} } },
    kbEnter() { if (this.ptyRunning && this.shell) { try { this.shell.writePty('\r'); } catch(e) {console.error(e)} } this.inputBuf = ''; this.autoScroll = true; },
    kbCtrlC() { if (this.shell) try { this.shell.writePty('\x03'); } catch(e) {console.error(e)} },
    kbCtrlZ() { if (this.shell) try { this.shell.writePty('\x1a'); } catch(e) {console.error(e)} },
    kbCtrlD() { if (this.shell) try { this.shell.writePty('\x04'); } catch(e) {console.error(e)} },
    kbEsc()   { if (this.shell) try { this.shell.writePty('\x1b'); } catch(e) {console.error(e)} },
    kbTab() {
      if (!this.shell || !this.ptyRunning) return;
      try { this.shell.writePty('\t'); } catch(e) {console.error(e)}
      this._lastPtyDataTime = Date.now(); var self = this;
      if (self._tabSyncTimer) clearTimeout(self._tabSyncTimer);
      self._tabSyncTimer = setTimeout(function() { var line = self.getInputLineFromScreen(); if (line !== self.inputBuf) self.inputBuf = line; }, 400);
    },
    kbUp()   { if (this.shell) try { this.shell.writePty('\x1b[A'); } catch(e) {console.error(e)} },
    kbDown() { if (this.shell) try { this.shell.writePty('\x1b[B'); } catch(e) {console.error(e)} },
    getInputLineFromScreen() { try { var row = this.buf.screen[this.buf.curY]; if (!row) return ''; var text = ''; for (var c = 0; c < row.length; c++) text += (row[c] ? row[c].ch : ' '); text = text.replace(/\s+$/, ''); var prompts = ['$ ','# ','% ','> ']; for (var i = 0; i < prompts.length; i++) { var idx = text.lastIndexOf(prompts[i]); if (idx >= 0) return text.substring(idx + prompts[i].length); } return text; } catch(e) { return ''; } },
    goBack() { this.cleanup(); try { if (this.$page && typeof this.$page.finish === 'function') this.$page.finish(); else $falcon.navTo('desktop', {}); } catch(e) { $falcon.navTo('desktop', {}); } },
    cleanup() { if (this.readTimer) { clearTimeout(this.readTimer); this.readTimer = null; } if (this.blinkTimer) { clearInterval(this.blinkTimer); this.blinkTimer = null; } if (this._tabSyncTimer) { clearTimeout(this._tabSyncTimer); this._tabSyncTimer = null; } if (this.shell) { try { this.shell.closePty(); } catch(e) {console.error(e)} } this.ptyRunning = false; },
    // ========== AI 配置管理 ==========
    loadAiApiBase() {
      if (!this.Dbase) return loadApiBase(null);
      try { var s = this.Dbase.read('ai_api_base'); if (s && typeof s === 'string' && s.trim()) return s.trim(); } catch (e) {console.error(e)}
      return loadApiBase(this.Dbase);
    },
    loadAiApiKey() {
      if (!this.Dbase) return this.aiApiKey;
      try { var s = this.Dbase.read('ai_api_key'); if (s && typeof s === 'string' && s.trim()) return s.trim(); } catch (e) {console.error(e)}
      return this.aiApiKey;
    },
    saveClawConfig() {
      if (!this.Dbase) return;
      try { this.Dbase.write('ai_api_base', this.aiApiBase); this.Dbase.write('ai_api_key', this.aiApiKey); } catch (e) {console.error(e)}
    },
    resetClawConfig() {
      this.aiApiBase = loadApiBase(this.Dbase);
      this.aiApiKey = '';
      if (this.Dbase) { try { this.Dbase.write('ai_api_base', null); this.Dbase.write('ai_api_key', null); } catch (e) {console.error(e)} }
    },
    editClawApiBase() {
      var self = this;
      try {
        $falcon.navTo('tools_keyboard', { data: self.aiApiBase });
        var handler = function(e) { $falcon.off('tools_keyboard', handler); var val = ''; if (typeof e === 'string') val = e; else if (e && typeof e === 'object') { if (typeof e.data === 'string') val = e.data; else if (e.data && typeof e.data === 'object' && typeof e.data.data === 'string') val = e.data.data; else if (typeof e.value === 'string') val = e.value; else if (typeof e.text === 'string') val = e.text; } if (typeof val === 'string' && val.trim()) { self.aiApiBase = val.trim().replace(/\/+$/, ''); self.saveClawConfig(); } };
        $falcon.on('tools_keyboard', handler);
      } catch (e) {console.error(e)}
    },
    editClawApiKey() {
      var self = this;
      try {
        $falcon.navTo('tools_keyboard', { data: self.aiApiKey });
        var handler = function(e) { $falcon.off('tools_keyboard', handler); var val = ''; if (typeof e === 'string') val = e; else if (e && typeof e === 'object') { if (typeof e.data === 'string') val = e.data; else if (e.data && typeof e.data === 'object' && typeof e.data.data === 'string') val = e.data.data; else if (typeof e.value === 'string') val = e.value; else if (typeof e.text === 'string') val = e.text; } if (typeof val === 'string' && val.trim()) { self.aiApiKey = val.trim(); self.saveClawConfig(); } };
        $falcon.on('tools_keyboard', handler);
      } catch (e) {console.error(e)}
    },

    toggleClaw() { this.clawMode = !this.clawMode; this.showClawSettings = false; },
    openClawKeyboard() { var self = this; try { $falcon.navTo('tools_keyboard', { data: self.clawInput }); var handler = function(e) { $falcon.off('tools_keyboard', handler); var d = e && e.data !== undefined ? e.data : e; self.clawInput = (typeof d === 'string') ? d : (d && d.value) || ''; }; $falcon.on('tools_keyboard', handler); } catch(e) {console.error(e)} },
    getTermContext() { var lines = []; var start = Math.max(0, this.scrollbackLines.length - 10); for (var i = start; i < this.scrollbackLines.length; i++) lines.push(this.scrollbackLines[i].text); for (var j = 0; j < this.screenLines.length; j++) lines.push(this.screenLines[j].text); return lines.join('\n'); },
    buildClawHistory() { var msgs = []; var start = Math.max(0, this.clawMessages.length - 10); for (var i = start; i < this.clawMessages.length; i++) { var m = this.clawMessages[i]; if (m.role === 'user') { msgs.push({ role: 'user', content: m.text }); } else if (m.role === 'ai') { var content = m.text; if (m.cmds) for (var j = 0; j < m.cmds.length; j++) { var c = m.cmds[j]; content += '\n```shell\n'+c.cmd+'\n```'; if (c.state==='done'&&c.output) content += '\n'+c.output; } msgs.push({ role: 'assistant', content: content }); } } return msgs; },
    sendClawMessage() { var t = (this.clawInput||'').trim(); if (!t||this.clawLoading) return; this.clawMessages.push({ role:'user', text:t, cmds:[] }); this.clawInput = ''; this.callClawAI(null); },
    callClawAI(extraMsg) {
      var self = this; if (!self.Fetch) { self.clawMessages.push({ role:'ai', text:'Fetch不可用', cmds:[] }); return; }
      var termCtx = '【终端】\n```\n'+self.getTermContext()+'\n```';
      var sysPrompt = '你是Linux嵌入式终端AI助手。简短中文回复，命令用```shell\n命令\n```格式。';
      var history = self.buildClawHistory();
      if (extraMsg) { history.push({ role:'user', content:termCtx+'\n\n'+extraMsg }); } else if (history.length>0&&history[history.length-1].role==='user') { history[history.length-1].content = termCtx+'\n\n'+history[history.length-1].content; } else { history.push({ role:'user', content:termCtx }); }
      self.clawLoading = true;
      self.Fetch.fetch(self.aiApiBase+'/v1/chat/completions', { method:'POST', timeout:45, headers:{'Content-Type':'application/json','Authorization':'Bearer '+self.aiApiKey}, body:JSON.stringify({ model:self.aiModel, max_tokens:600, messages:[{role:'system',content:sysPrompt}].concat(history) }) })
        .then(function(res) { self.clawLoading = false; try { var d = JSON.parse(res.body||res._body||'{}'); var c = d.choices&&d.choices[0]&&d.choices[0].message?d.choices[0].message.content:'(无回复)'; self.parseClawResponse(c); } catch(e) { self.clawMessages.push({ role:'ai', text:'解析失败', cmds:[] }); } })
        .catch(function(err) { self.clawLoading = false; self.clawMessages.push({ role:'ai', text:'请求失败:'+String(err), cmds:[] }); });
    },
    parseClawResponse(content) { var cmds=[]; var re=/```(?:shell|bash|sh)?\n?([\s\S]*?)```/g; var match; while((match=re.exec(content))!==null) { var cs=(match[1]||'').trim(); if(cs) cmds.push({ cmd:cs, safe:SAFE_CMD_RE.test(cs), state:'pending', output:'' }); } var plain=content.replace(/```(?:shell|bash|sh)?\n?[\s\S]*?```/g,'[命令]').trim(); var msgIdx=this.clawMessages.length; this.clawMessages.push({ role:'ai', text:plain, cmds:cmds }); var self=this; for(var i=0;i<cmds.length;i++) { if(cmds[i].safe) { (function(ci){ setTimeout(function(){ self.autoExecCmd(msgIdx,ci); }, 300*(ci+1)); })(i); } } },
    autoExecCmd(msgIdx, cmdIdx) { var msg=this.clawMessages[msgIdx]; if(!msg||!msg.cmds||!msg.cmds[cmdIdx]) return; var cmdObj=msg.cmds[cmdIdx]; if(!this.shell){cmdObj.state='done';cmdObj.output='(Shell不可用)';return;} try{var res=this.shell.exec(cmdObj.cmd);cmdObj.output=(typeof res==='object'?(res.output||''):String(res||'')).substring(0,200);}catch(e){cmdObj.output='出错:'+String(e);} cmdObj.state='done'; this.clawMessages=this.clawMessages.slice(); },
    confirmCmd(msgIdx, cmdIdx) { var msg=this.clawMessages[msgIdx]; if(!msg||!msg.cmds||!msg.cmds[cmdIdx]) return; var cmdObj=msg.cmds[cmdIdx]; if(this.shell){try{var res=this.shell.exec(cmdObj.cmd);cmdObj.output=(typeof res==='object'?(res.output||''):String(res||'')).substring(0,300);}catch(e){cmdObj.output='出错:'+String(e);}} cmdObj.state='done'; this.clawMessages=this.clawMessages.slice(); },
    continueClawTask() { if(this.clawLoading) return; var summary=[]; for(var i=0;i<this.clawMessages.length;i++){var m=this.clawMessages[i];if(m.role==='ai'&&m.cmds)for(var j=0;j<m.cmds.length;j++){var c=m.cmds[j];if(c.state==='done'&&c.output)summary.push('$ '+c.cmd+'\n'+c.output);}} var fu=summary.length>0?'已执行：\n'+summary.join('\n')+'\n\n请继续。':'请继续执行未完成的步骤。'; this.clawMessages.push({role:'user',text:'[继续]',cmds:[]}); this.callClawAI(fu); }
  }
};
</script>

<style scoped>
.term-root { background-color: #1A1A2E; width: 640px; height: 260px; flex-direction: row; }


/* 左侧终端预览 */
.term-panel { width: 42%; height: 100%; flex-direction: column; background-color: #1A1A2E; border-right-width: 1px; border-right-color: rgba(255,255,255,0.08); border-right-style: solid; }
.term-statusbar { height: 20px; background-color: #111; flex-direction: row; align-items: center; padding-left: 5px; padding-right: 4px; }
.st-dot { width: 6px; height: 6px; border-radius: 4px; margin-right: 4px; }
.st-label { color: #888; font-size: 11px; flex: 1; }
.st-btn { width: 24px; height: 16px; background-color: #1e1e1e; border-radius: 4px; margin-left: 4px; justify-content: center; align-items: center; }
.st-btn:active { background-color: #333; }
.st-bt { font-size: 11px; }
.term-screen { flex: 1; background-color: #000; padding-left: 2px; }
.term-row { min-height: 14px; overflow: hidden; }
.term-line { font-size: 11px; line-height: 14px; color: #ccc; font-family: monospace; }
.input-preview { height: 20px; background-color: #0d1117; flex-direction: row; align-items: center; padding-left: 5px; padding-right: 3px; border-top-width: 1px; border-top-color: #1e2430; border-top-style: solid; }
.input-prompt { color: #00e676; font-size: 11px; margin-right: 2px; }
.input-text { color: #fff; font-size: 11px; flex: 1; }

/* 右侧键盘 */
.kb-panel { flex: 1; height: 100%; background-color: #111; flex-direction: column; padding-top: 4px; padding-bottom: 4px; padding-left: 4px; padding-right: 4px; }
.kb-mode-row { flex-direction: row; height: 22px; margin-bottom: 4px; align-items: center; justify-content: space-around; }
.kb-mode-btn { flex: 1; height: 20px; background-color: #1a1a1a; border-radius: 8px; margin-right: 2px; justify-content: center; align-items: center; }
.kb-mode-btn:active { background-color: #2a2a2a; }
.kb-mode-on { background-color: #1a3a2a; }
.kb-mode-t { color: #888; font-size: 11px; }

.kb-placeholder { flex: 1; justify-content: center; align-items: center; }
.kb-placeholder-t { color: #777777; font-size: 11px; margin-bottom: 8px; }
.kb-open-btn { height: 36px; padding-left: 20px; padding-right: 20px; background-color: #1a4a1a; border-radius: 8px; justify-content: center; align-items: center; }
.kb-open-btn:active { background-color: #2a7a2a; }
.kb-open-t { color: #fff; font-size: 14px; }
.fn-row { flex-direction: row; height: 32px; margin-bottom: 4px; }
.fn-key { flex: 1; height: 28px; background-color: #1c2a3a; border-radius: 8px; margin-right: 2px; justify-content: center; align-items: center; }
.fn-key:active { background-color: #2a4060; }
.fn-key-del { flex: 1; height: 28px; background-color: #2a1515; border-radius: 8px; margin-right: 2px; justify-content: center; align-items: center; }
.fn-key-del:active { background-color: #4a2020; }
.fn-t { color: #a0c4e8; font-size: 12px; font-weight: bold; }
.kb-row { flex-direction: row; height: 44px; margin-bottom: 2px; align-items: center; }
.kb-key { flex: 1; height: 40px; background-color: #1e1e1e; border-radius: 8px; margin-right: 2px; justify-content: center; align-items: center; }
.kb-key:active { background-color: #3a3a3a; }
.kb-t { color: #e2e8f0; font-size: 15px; }
.kb-enter { height: 40px; flex: 1.5; background-color: #1a3a1a; border-radius: 8px; margin-right: 2px; justify-content: center; align-items: center; }
.kb-enter:active { background-color: #2a6a2a; }
.kb-shift { height: 40px; flex: 1.4; background-color: #1a1a2a; border-radius: 8px; margin-right: 2px; justify-content: center; align-items: center; }
.kb-shift:active { background-color: #2a2a4a; }
.kb-space { flex: 4; height: 40px; background-color: #252525; border-radius: 8px; margin-right: 2px; justify-content: center; align-items: center; }
.kb-space:active { background-color: #3a3a3a; }
.kb-sym { flex: 1.4; height: 40px; background-color: #1a1a2a; border-radius: 8px; margin-right: 2px; justify-content: center; align-items: center; }
.kb-sym:active { background-color: #2a2a4a; }
.kb-sym-char { flex: 1; height: 40px; background-color: #1e1e28; border-radius: 8px; margin-right: 2px; justify-content: center; align-items: center; }
.kb-sym-char:active { background-color: #2e2e3e; }

/* Claw AI 浮层 */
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
.claw-msg { margin-bottom: 8px; background-color: #0e1a10; border-radius: 8px; padding-top: 5px; padding-bottom: 5px; padding-left: 7px; padding-right: 7px; border-width: 1px; border-color: #1a3a20; border-style: solid; }
.claw-role { color: #33aa44; font-size: 11px; margin-bottom: 2px; }
.claw-content { font-size: 12px; }
.claw-cmd-row { flex-direction: row; align-items: center; background-color: #090e09; border-radius: 4px; margin-top: 4px; padding-top: 3px; padding-bottom: 3px; padding-left: 6px; padding-right: 5px; border-width: 1px; border-color: #1e3e1e; border-style: solid; }
.claw-cmd-txt { flex: 1; color: #88ffaa; font-size: 12px; font-family: monospace; }
.claw-cmd-btn { height: 24px; padding-left: 10px; padding-right: 10px; border-radius: 4px; background-color: #1a4a1a; justify-content: center; align-items: center; margin-left: 4px; }
.claw-cmd-btn:active { background-color: #2a7a2a; }
.claw-cmd-btn-t { color: #fff; font-size: 12px; }
.claw-cmd-result { flex: 1; color: #666; font-size: 11px; margin-left: 4px; }
.claw-thinking { height: 24px; justify-content: center; align-items: center; }
.claw-thinking-t { color: #66cc66; font-size: 12px; }
.claw-bottom { height: 34px; flex-direction: row; align-items: center; padding-left: 8px; padding-right: 8px; background-color: #0a1208; border-top-width: 1px; border-top-color: #1a3020; border-top-style: solid; }
.claw-input-box { flex: 1; height: 26px; background-color: #101810; border-radius: 8px; padding-left: 8px; justify-content: center; margin-right: 8px; border-width: 1px; border-color: #1e3a1e; border-style: solid; }
.claw-input-ph { color: #336644; font-size: 12px; }
.claw-input-val { color: #aaffaa; font-size: 12px; }
.claw-continue { width: 48px; height: 26px; background-color: #2a2a10; border-radius: 8px; justify-content: center; align-items: center; margin-right: 4px; }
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

/* auto-added press states */
.claw-input-box:active { opacity: 0.65; }
</style>

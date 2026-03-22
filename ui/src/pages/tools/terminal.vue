<template>
  <div class="term-root">
    <!-- 终端显示区域 -->
    <div class="term-screen">
      <div v-for="(row, ri) in screenLines" :key="ri" class="term-row">
        <text class="term-line" :style="getRowStyle(row)">{{ getRowText(row) }}</text>
      </div>
    </div>
    <!-- 底部状态栏 -->
    <div class="term-status">
      <text class="status-txt">{{ statusText }}</text>
      <div class="status-btns">
        <div class="st-btn" @click="sendCtrlC"><text class="st-bt">Ctrl+C</text></div>
        <div class="st-btn" @click="sendCtrlZ"><text class="st-bt">Ctrl+Z</text></div>
        <div class="st-btn" @click="sendCtrlD"><text class="st-bt">Ctrl+D</text></div>
        <div class="st-btn" @click="sendEsc"><text class="st-bt">ESC</text></div>
        <div class="st-btn" @click="sendTab"><text class="st-bt">TAB</text></div>
        <div class="st-btn" @click="goBack"><text class="st-bt">[退]</text></div>
      </div>
    </div>
    <!-- 键盘输入区（调用系统键盘页） -->
    <div class="term-input-bar">
      <div class="input-area" @click="openKeyboard">
        <text class="input-prompt">$ </text>
        <text class="input-txt">{{ inputBuf }}{{ cursorChar }}</text>
      </div>
      <div class="send-btn" @click="sendInput"><text class="send-t">发送</text></div>
      <div class="send-btn send-enter" @click="sendEnter"><text class="send-t">↵</text></div>
    </div>
  </div>
</template>

<script>
/**
 * terminal.vue — 全功能 PTY 终端
 * 支持 vim、bash 交互等，ANSI 转义序列完整解析
 * 80×20 字符网格，每 50ms 轮询读取 PTY 输出
 */

var COLS = 80;
var ROWS = 20;

// ═══════════════════════════════════════════════════════════
//  终端缓冲区管理
// ═══════════════════════════════════════════════════════════
function TermBuffer() {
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
    this.parseState = 'N';  // N=Normal E=Escape C=CSI O=OSC
    this.parseParam = '';
    this._pendingCPR = ''; // cursor position report 待发送
    this.reset();
}

TermBuffer.prototype.emptyLine = function() {
    var arr = [];
    for (var i = 0; i < this.cols; i++)
        arr.push({ ch: ' ', fg: 7, bg: 0, rv: false, bold: false });
    return arr;
};

TermBuffer.prototype.reset = function() {
    this.screen = [];
    for (var r = 0; r < this.rows; r++) this.screen.push(this.emptyLine());
    this.curX = 0; this.curY = 0;
    this.attrFg = 7; this.attrBg = 0; this.attrBold = false; this.attrReverse = false;
    this.scrollTop = 0; this.scrollBot = this.rows - 1;
    this.parseState = 'N'; this.parseParam = '';
};

TermBuffer.prototype.putCell = function(x, y, ch) {
    if (y < 0 || y >= this.rows || x < 0 || x >= this.cols) return;
    this.screen[y][x] = {
        ch: ch,
        fg: this.attrFg, bg: this.attrBg,
        rv: this.attrReverse, bold: this.attrBold
    };
};

TermBuffer.prototype.eraseRange = function(y, x0, x1) {
    if (y < 0 || y >= this.rows) return;
    for (var x = x0; x <= x1 && x < this.cols; x++)
        this.screen[y][x] = { ch: ' ', fg: 7, bg: 0, rv: false, bold: false };
};

TermBuffer.prototype.scrollUp = function(n) {
    for (var i = 0; i < n; i++) {
        this.screen.splice(this.scrollTop, 1);
        this.screen.splice(this.scrollBot, 0, this.emptyLine());
    }
};

TermBuffer.prototype.scrollDown = function(n) {
    for (var i = 0; i < n; i++) {
        this.screen.splice(this.scrollBot, 1);
        this.screen.splice(this.scrollTop, 0, this.emptyLine());
    }
};

TermBuffer.prototype.lineFeed = function() {
    if (this.curY === this.scrollBot) this.scrollUp(1);
    else if (this.curY < this.rows - 1) this.curY++;
};

TermBuffer.prototype.write = function(data) {
    for (var i = 0; i < data.length; i++) {
        var code = data.charCodeAt(i);
        var ch = data[i];
        this._processChar(code, ch);
    }
    return this._pendingCPR;
};

TermBuffer.prototype._processChar = function(code, ch) {
    if (this.parseState === 'N') {
        if (code === 0x1b) { this.parseState = 'E'; this.parseParam = ''; }
        else if (code === 0x0d) { this.curX = 0; }
        else if (code === 0x0a) { this.lineFeed(); }
        else if (code === 0x08) { if (this.curX > 0) this.curX--; }
        else if (code === 0x09) { this.curX = Math.min(this.cols-1, (Math.floor(this.curX/8)+1)*8); }
        else if (code === 0x07) { /* BEL 忽略 */ }
        else if (code >= 0x20) {
            this.putCell(this.curX, this.curY, ch);
            this.curX++;
            if (this.curX >= this.cols) { this.curX = 0; this.lineFeed(); }
        }
    } else if (this.parseState === 'E') {
        if (ch === '[')  { this.parseState = 'C'; this.parseParam = ''; }
        else if (ch === ']') { this.parseState = 'O'; }
        else if (ch === '7') { this.savedX = this.curX; this.savedY = this.curY; this.parseState = 'N'; }
        else if (ch === '8') { this.curX = this.savedX; this.curY = this.savedY; this.parseState = 'N'; }
        else if (ch === 'M') { // reverse index
            if (this.curY === this.scrollTop) this.scrollDown(1);
            else if (this.curY > 0) this.curY--;
            this.parseState = 'N';
        }
        else if (ch === 'c') { this.reset(); this.parseState = 'N'; }
        else if (ch === '=' || ch === '>') { this.parseState = 'N'; }
        else { this.parseState = 'N'; }
    } else if (this.parseState === 'C') {
        if ((code >= 0x30 && code <= 0x3f) || ch === '?') { this.parseParam += ch; }
        else if (code >= 0x40 && code <= 0x7e) {
            this._handleCSI(ch, this.parseParam);
            this.parseState = 'N'; this.parseParam = '';
        } else if (code >= 0x20 && code <= 0x2f) { /* intermediate */ }
        else { this.parseState = 'N'; }
    } else if (this.parseState === 'O') {
        if (code === 0x07 || code === 0x1b) this.parseState = 'N';
    }
};

TermBuffer.prototype._handleCSI = function(cmd, params) {
    var priv = params.charAt(0) === '?';
    var ps = (priv ? params.slice(1) : params).split(';').map(function(s) {
        var n = parseInt(s, 10); return isNaN(n) ? 0 : n;
    });
    var p0 = ps[0] || 0, p1 = ps[1] || 0;

    switch (cmd) {
        case 'A': this.curY = Math.max(this.scrollTop, this.curY - (p0||1)); break;
        case 'B': this.curY = Math.min(this.scrollBot, this.curY + (p0||1)); break;
        case 'C': this.curX = Math.min(this.cols-1, this.curX + (p0||1)); break;
        case 'D': this.curX = Math.max(0, this.curX - (p0||1)); break;
        case 'E': this.curY = Math.min(this.rows-1, this.curY+(p0||1)); this.curX=0; break;
        case 'F': this.curY = Math.max(0, this.curY-(p0||1)); this.curX=0; break;
        case 'G': this.curX = Math.min(this.cols-1, Math.max(0,(p0||1)-1)); break;
        case 'H': case 'f':
            this.curY = Math.min(this.rows-1, Math.max(0,(p0||1)-1));
            this.curX = Math.min(this.cols-1, Math.max(0,(p1||1)-1));
            break;
        case 'J':
            if (p0===0) { this.eraseRange(this.curY,this.curX,this.cols-1); for(var r=this.curY+1;r<this.rows;r++) this.screen[r]=this.emptyLine(); }
            else if (p0===1) { for(var r=0;r<this.curY;r++) this.screen[r]=this.emptyLine(); this.eraseRange(this.curY,0,this.curX); }
            else { for(var r=0;r<this.rows;r++) this.screen[r]=this.emptyLine(); this.curX=0; this.curY=0; }
            break;
        case 'K':
            if (p0===0) this.eraseRange(this.curY,this.curX,this.cols-1);
            else if (p0===1) this.eraseRange(this.curY,0,this.curX);
            else this.eraseRange(this.curY,0,this.cols-1);
            break;
        case 'L': for(var i=0;i<(p0||1);i++){this.screen.splice(this.curY,0,this.emptyLine()); if(this.screen.length>this.rows)this.screen.splice(this.scrollBot+1,1);} break;
        case 'M': for(var i=0;i<(p0||1);i++){this.screen.splice(this.curY,1); if(this.screen.length<this.rows)this.screen.splice(this.scrollBot,0,this.emptyLine());} break;
        case 'P': this.screen[this.curY].splice(this.curX,p0||1); while(this.screen[this.curY].length<this.cols)this.screen[this.curY].push({ch:' ',fg:7,bg:0,rv:false,bold:false}); break;
        case 'S': this.scrollUp(p0||1); break;
        case 'T': this.scrollDown(p0||1); break;
        case 'X': this.eraseRange(this.curY,this.curX,this.curX+(p0||1)-1); break;
        case 'd': this.curY=Math.min(this.rows-1,Math.max(0,(p0||1)-1)); break;
        case 'h': if(priv && p0===25){/* show cursor */} break;
        case 'l': if(priv && p0===25){/* hide cursor */} break;
        case 'm': this._handleSGR(ps); break;
        case 'n':
            if (p0===6) {
                // CPR：返回光标位置
                this._pendingCPR = '\x1b[' + (this.curY+1) + ';' + (this.curX+1) + 'R';
            }
            break;
        case 'r':
            this.scrollTop = Math.max(0,(p0||1)-1);
            this.scrollBot = Math.min(this.rows-1,(p1||this.rows)-1);
            this.curX=0; this.curY=this.scrollTop;
            break;
        case 's': this.savedX=this.curX; this.savedY=this.curY; break;
        case 'u': this.curX=this.savedX; this.curY=this.savedY; break;
    }
};

TermBuffer.prototype._handleSGR = function(ps) {
    if (!ps.length || (ps.length===1 && ps[0]===0)) {
        this.attrFg=7; this.attrBg=0; this.attrBold=false; this.attrReverse=false; return;
    }
    var i=0;
    while (i<ps.length) {
        var p=ps[i];
        if (p===0){this.attrFg=7;this.attrBg=0;this.attrBold=false;this.attrReverse=false;}
        else if(p===1){this.attrBold=true;}
        else if(p===7){this.attrReverse=true;}
        else if(p===22){this.attrBold=false;}
        else if(p===27){this.attrReverse=false;}
        else if(p>=30&&p<=37){this.attrFg=p-30;}
        else if(p===38&&ps[i+1]===5){this.attrFg=ps[i+2]||0;i+=2;}
        else if(p===38&&ps[i+1]===2){i+=4;} // truecolor skip
        else if(p===39){this.attrFg=7;}
        else if(p>=40&&p<=47){this.attrBg=p-40;}
        else if(p===48&&ps[i+1]===5){this.attrBg=ps[i+2]||0;i+=2;}
        else if(p===48&&ps[i+1]===2){i+=4;}
        else if(p===49){this.attrBg=0;}
        else if(p>=90&&p<=97){this.attrFg=p-90+8;}
        else if(p>=100&&p<=107){this.attrBg=p-100+8;}
        i++;
    }
};

// 16色映射（ANSI→近似颜色字符串）
var ANSI_COLORS = [
    '#000000','#cc0000','#00cc00','#cccc00','#0000cc','#cc00cc','#00cccc','#cccccc',
    '#444444','#ff3333','#33ff33','#ffff33','#3333ff','#ff33ff','#33ffff','#ffffff'
];

function ansiColor(n) {
    if (n >= 0 && n < 16) return ANSI_COLORS[n];
    return '#cccccc';
}

export default {
    name: 'terminal',
    data() {
        return {
            shell: null,
            buf: null,
            screenLines: [],  // [{text, fg, bg}] per row
            cursorRow: 0,
            cursorCol: 0,
            statusText: '终端未启动',
            inputBuf: '',
            cursorChar: '_',
            cursorTimer: null,
            readTimer: null,
            blinkTimer: null,
        };
    },

    mounted() {
        var self = this;
        self.buf = new TermBuffer();
        self.refreshScreen();
        setTimeout(function() { self.initShell(); }, 300);
    },

    beforeDestroy() {
        this.cleanup();
    },

    methods: {
        onShow() {},

        initShell() {
            var self = this;
            var M = null;
            try { M = require('bridge'); } catch(e) {}
            if (!M && typeof bridge !== 'undefined') M = bridge;
            if (!M || !M.Shell || !M.Shell.exec) {
                self.statusText = 'Bridge 不可用';
                return;
            }
            self.shell = M.Shell;
            // 启动 PTY (80×20)
            var ok = false;
            try { ok = self.shell.openPty(COLS, ROWS); } catch(e) {}
            if (!ok) {
                self.statusText = 'PTY 启动失败';
                return;
            }
            self.statusText = 'PTY 运行中';
            self.startReadLoop();
            self.startBlink();
        },

        startReadLoop() {
            var self = this;
            if (self.readTimer) clearInterval(self.readTimer);
            self.readTimer = setInterval(function() {
                if (!self.shell) return;
                var data = '';
                try { data = self.shell.readPty() || ''; } catch(e) { return; }
                if (data.length > 0) {
                    var cpr = self.buf.write(data);
                    // 发送 CPR 响应（vim 需要）
                    if (cpr) {
                        self.buf._pendingCPR = '';
                        try { self.shell.writePty(cpr); } catch(e) {}
                    }
                    self.refreshScreen();
                }
                // 检查进程是否还活着
                var alive = false;
                try { alive = self.shell.isPtyRunning(); } catch(e) {}
                if (!alive && self.statusText === 'PTY 运行中') {
                    self.statusText = 'PTY 已退出';
                    clearInterval(self.readTimer);
                    self.readTimer = null;
                }
            }, 50);
        },

        startBlink() {
            var self = this;
            if (self.blinkTimer) clearInterval(self.blinkTimer);
            var on = true;
            self.blinkTimer = setInterval(function() {
                on = !on;
                self.cursorChar = on ? '_' : ' ';
            }, 500);
        },

        refreshScreen() {
            var lines = [];
            for (var r = 0; r < this.buf.rows; r++) {
                var rowCells = this.buf.screen[r];
                // 压缩相邻同色的字符成段
                var text = '';
                var fg = rowCells[0] ? (rowCells[0].rv ? rowCells[0].bg : rowCells[0].fg) : 7;
                var bg = rowCells[0] ? (rowCells[0].rv ? rowCells[0].fg : rowCells[0].bg) : 0;
                // 用当前行第一个非默认颜色
                for (var c = 0; c < rowCells.length; c++) {
                    text += (rowCells[c] ? rowCells[c].ch : ' ');
                    if (r === this.buf.curY && c === this.buf.curX) {
                        fg = rowCells[c] ? rowCells[c].bg : 0;
                        bg = rowCells[c] ? rowCells[c].fg : 7;
                    }
                }
                lines.push({ text: text, fg: fg, bg: bg });
            }
            this.screenLines = lines;
            this.cursorRow = this.buf.curY;
            this.cursorCol = this.buf.curX;
        },

        getRowText(row) {
            return row.text;
        },

        getRowStyle(row) {
            return {
                color: ansiColor(row.fg),
                backgroundColor: row.bg !== 0 ? ansiColor(row.bg) : 'transparent'
            };
        },

        // ── 输入规范化（与 bilis 完全一致，处理嵌套对象情况）──
        normalizeKbData(d) {
            if (typeof d === 'string') return d;
            if (d && typeof d === 'object') {
                if (typeof d.value === 'string') return d.value;
                if (typeof d.text  === 'string') return d.text;
                if (typeof d.data  === 'string') return d.data;
                if (typeof d.key   === 'string') return d.key;
            }
            return '';
        },

        // ── 输入处理 ─────────────────────────────────────────
        openKeyboard() {
            var self = this;
            try {
                $falcon.navTo('tools_keyboard', { data: self.inputBuf });
                var handler = function(e) {
                    $falcon.off('tools_keyboard', handler);
                    var val = self.normalizeKbData(e && e.data !== undefined ? e.data : e);
                    if (val && self.shell) {
                        try { self.shell.writePty(val); } catch(err) {}
                    }
                    self.inputBuf = '';
                };
                $falcon.on('tools_keyboard', handler);
            } catch(e) {}
        },

        sendInput() {
            if (!this.shell || !this.inputBuf) return;
            try { this.shell.writePty(this.inputBuf); } catch(e) {}
            this.inputBuf = '';
        },

        sendEnter() {
            if (!this.shell) return;
            try {
                this.shell.writePty(this.inputBuf + '\r');
            } catch(e) {}
            this.inputBuf = '';
        },

        // ── 特殊键 ───────────────────────────────────────────
        sendCtrlC() { if (this.shell) try { this.shell.writePty('\x03'); } catch(e) {} },
        sendCtrlZ() { if (this.shell) try { this.shell.writePty('\x1a'); } catch(e) {} },
        sendCtrlD() { if (this.shell) try { this.shell.writePty('\x04'); } catch(e) {} },
        sendEsc()   { if (this.shell) try { this.shell.writePty('\x1b'); } catch(e) {} },
        sendTab()   { if (this.shell) try { this.shell.writePty('\t'); } catch(e) {} },

        // 方向键
        sendUp()    { if (this.shell) try { this.shell.writePty('\x1b[A'); } catch(e) {} },
        sendDown()  { if (this.shell) try { this.shell.writePty('\x1b[B'); } catch(e) {} },
        sendRight() { if (this.shell) try { this.shell.writePty('\x1b[C'); } catch(e) {} },
        sendLeft()  { if (this.shell) try { this.shell.writePty('\x1b[D'); } catch(e) {} },

        // F键（xterm 格式）
        sendFn(n) {
            if (!this.shell) return;
            var codes = ['','OP','OQ','OR','OS','[15~','[17~','[18~','[19~','[20~','[21~','[23~','[24~'];
            var code = (n >= 1 && n <= 12) ? '\x1b' + codes[n] : '';
            if (code) try { this.shell.writePty(code); } catch(e) {}
        },

        goBack() {
            this.cleanup();
            try {
                if (this.$page && typeof this.$page.finish === 'function') this.$page.finish();
                else $falcon.navTo('tools_settings', { devMode: true });
            } catch(e) { $falcon.navTo('tools_settings', { devMode: true }); }
        },

        cleanup() {
            if (this.readTimer)  clearInterval(this.readTimer);
            if (this.blinkTimer) clearInterval(this.blinkTimer);
            if (this.shell) { try { this.shell.closePty(); } catch(e) {} }
        }
    }
};
</script>

<style scoped>
.term-root {
  background-color: #000000;
  width: 640px;
  height: 260px;
  flex-direction: column;
}

.term-screen {
  flex: 1;
  background-color: #0a0a0a;
  overflow: hidden;
  padding-left: 2px;
}

.term-row {
  height: 13px;
  overflow: hidden;
}

.term-line {
  font-size: 11px;
  lines: 1;
  color: #cccccc;
}

.term-status {
  height: 24px;
  background-color: #1a1a1a;
  flex-direction: row;
  align-items: center;
  padding-left: 6px;
  padding-right: 4px;
  border-top-width: 1px;
  border-top-color: #333333;
}

.status-txt {
  color: #666666;
  font-size: 10px;
  flex: 1;
}

.status-btns {
  flex-direction: row;
  align-items: center;
}

.st-btn {
  padding-left: 5px;
  padding-right: 5px;
  height: 20px;
  background-color: #2a2a2a;
  border-radius: 3px;
  margin-left: 2px;
  justify-content: center;
  align-items: center;
}

.st-btn:active { background-color: #444444; }

.st-bt {
  color: #aaaaaa;
  font-size: 10px;
}

.term-input-bar {
  height: 32px;
  background-color: #111111;
  flex-direction: row;
  align-items: center;
  padding-left: 6px;
  padding-right: 4px;
  border-top-width: 1px;
  border-top-color: #222222;
}

.input-area {
  flex: 1;
  height: 28px;
  background-color: #1a1a1a;
  border-radius: 4px;
  flex-direction: row;
  align-items: center;
  padding-left: 6px;
  margin-right: 6px;
}

.input-prompt {
  color: #00ff00;
  font-size: 12px;
}

.input-txt {
  color: #ffffff;
  font-size: 12px;
  flex: 1;
}

.send-btn {
  width: 38px;
  height: 28px;
  background-color: #2a5a2a;
  border-radius: 4px;
  justify-content: center;
  align-items: center;
  margin-left: 3px;
}

.send-btn:active { background-color: #3a8a3a; }
.send-enter { background-color: #1a3a6a; }
.send-enter:active { background-color: #2a4a9a; }

.send-t {
  color: #ffffff;
  font-size: 12px;
}
</style>

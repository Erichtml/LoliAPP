<template>
  <div class="wrapper">
    <!-- 左侧：显示与导航区 -->
    <div class="left-panel">
      <div class="action-bar">
        <div class="action-btn cancel" @click="goBack">
          <text class="action-btn-text cancel-text">返回</text>
        </div>
        <div class="action-bar-spacer"></div>
        <div class="action-btn-sys" @click="toggleSysKeyboard">
          <text class="sys-text">{{ useSysKb ? '关闭系统键盘' : '打开系统键盘' }}</text>
        </div>
        <div class="action-bar-spacer"></div>
        <div class="action-btn confirm" @click="sendTerminalEnter">
          <text class="action-btn-text confirm-text">回车</text>
        </div>
      </div>

      <div v-if="useSysKb" class="sys-kb-area">
        <text class="sys-kb-hint">系统键盘已打开，确认后会直接输入到终端</text>
        <text class="sys-kb-preview">拼音候选仍然可用，终端按键继续在右侧操作</text>
      </div>

      <scroller class="display-screen terminal-bg" scroll-direction="vertical" ref="termScroller" :scroll-top="termScrollTop">
        <div class="display-inner" @click="focusEnd">
          <text
            v-for="(line, lineIndex) in terminalLines"
            :key="'term-' + lineIndex"
            class="terminal-output-line"
          >{{ line || ' ' }}</text>
          <div v-if="pendingTerminalInput" class="draft-divider">
            <text class="draft-divider-text">当前输入</text>
          </div>
          <text v-if="pendingTerminalInput" class="terminal-draft-line">{{ pendingTerminalInput }}</text>
          <text class="terminal-status-line">{{ statusText }}</text>
          <div ref="termBottom" class="term-bottom-anchor"></div>
        </div>
      </scroller>
      
      <div class="nav-toolbar">
        <div class="nav-btn" @click="moveCursor('start')"><text class="nav-icon">|<</text></div>
        <div class="nav-btn" @click="moveCursor('left')"><text class="nav-icon"><</text></div>
        <div class="nav-btn" @click="moveCursor('right')"><text class="nav-icon">></text></div>
        <div class="nav-btn" @click="moveCursor('end')"><text class="nav-icon">>|</text></div>
      </div>
    </div>

    <!-- 右侧：键盘区 -->
    <div class="keyboard-panel">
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

        <!-- 候选词遮罩 -->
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
            <text class="close-icon">×</text>
          </div>
        </div>
      </div>

      <div class="keys-container">

        <!-- 英文键盘 -->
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
            <div class="key special" @click="insert('    ')"><text class="special-text">Tab</text></div>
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

        <!-- 中文键盘 -->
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

        <!-- 九键 -->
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

        <!-- 数字键盘 -->
        <div class="keys-area" v-if="currentLayout === 'num'">
          <div class="flex-row" v-for="(row, rIndex) in numPadRows" :key="rIndex">
             <div class="key-wrapper w-20" v-for="(item, cIndex) in row" :key="cIndex">
                <div class="key" :class="[item.cls || '']" @click="handleGenericInput(item)">
                   <text :class="[item.cls === 'action' ? 'action-text' : (item.cls === 'special' ? 'special-text' : 'key-text')]">{{ item.label }}</text>
                </div>
             </div>
          </div>
        </div>

        <!-- 符号键盘 -->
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

        <!-- 编辑键盘 -->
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

        <div class="keys-area" v-if="currentLayout === 'term'">
          <div class="flex-row" v-for="(row, rIndex) in termRows" :key="'term-row-' + rIndex">
             <div class="key-wrapper w-25" v-for="(item, cIndex) in row" :key="'term-key-' + rIndex + '-' + cIndex">
                <div class="key edit-key" :class="[item.cls || '']" @click="handleTermAction(item.action)">
                   <text class="small-text" :class="[(item.cls === 'action' || item.cls === 'toggle') ? 'text-white' : '']">{{ item.label }}</text>
                </div>
             </div>
          </div>
        </div>

        <!-- 粘贴板键盘 -->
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
                <text class="clip-del-icon">×</text>
              </div>
            </div>
          </scroller>
        </div>
      
      </div>
    </div>
  </div>
</template>

<script>
// 模块级单例，避免每次调用重复构造
var _gm = null;
function getGlobalModule() {
  if (_gm) return _gm;
  try {
    var mod = require('global');
    _gm = new mod.Global();
  } catch (e) {}
  return _gm;
}

export default {
  name: 'UltraWideKeyboardReal',
  
  props: {
    pageData: {
      type: Object,
      default: () => ({})
    }
  },
  
  data() {
    return {
      content: "",
      cursorIdx: 0,
      clipboard: "",
      Dbase: null,
      clipboardHistory: [],
      clipMaxHistory: 50,
      clipboardSaveTimer: null,
      maxRenderChars: 1200,
      userWordFreq: {},
      userWordDict: [],
      clearConfirmTimer: null,
      freqSaveTimer: null,
      userWordDictSaveTimer: null,

      composingOriginalBuffer: "",
      composingCommittedText: "",
      composingSegments: [],

      // 键盘模式
      useSysKb: false,
      sysKbUuid: null,
      _sysKbHandler: null,
      adaptationConfigs: {
        nativeSoftKeyboard: false
      },

      spell: null,
      shell: null,
      bridgeReady: false,
      shellReady: false,
      ptyReady: false,
      ptyTimer: null,
      ptyInitTimer: null,
      termScrollTop: 0,
      terminalText: "",
      terminalDisplayLines: [''],
      terminalCursorRow: 0,
      terminalCursorCol: 0,
      terminalSavedCursorRow: 0,
      terminalSavedCursorCol: 0,
      terminalParserState: 'normal',
      terminalParserBuffer: '',
      terminalOscEsc: false,
      terminalMaxLines: 1200,
      terminalLineHeight: 18,
      pendingTerminalInput: '',
      statusText: "终端未启动",
      
      selectionActive: false,
      selectionAnchor: -1,

      currentLayout: 'en',
      
      pinyinBuffer: "",
      candidateList: [],

      tabs: [
        { id: 'en', name: '英' },
        { id: 'cn', name: '中' },
        { id: '9', name: '九' },
        { id: 'num', name: '数' },
        { id: 'sym', name: '符' },
        { id: 'edit', name: '编' },
        { id: 'term', name: '终' },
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

      cnSyms: ["，","。","？","！","…","：","、","\"","\"","~","（","）","《","》","@"],
      enSyms: [",", ".", "?", "!", "^", ":", ";", "\"", "'", "`", "(", ")", "<", ">", "@"],
      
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
      termRows: [
        [{label: '回车', action: 'send', cls: 'action'}, {label: 'Ctrl+C', action: 'ctrlC'}, {label: 'Ctrl+D', action: 'ctrlD'}, {label: 'Tab', action: 'tab'}],
        [{label: 'Up', action: 'up'}, {label: 'Down', action: 'down'}, {label: 'Left', action: 'left'}, {label: 'Right', action: 'right'}],
        [{label: '清屏', action: 'clearTerm'}, {label: '重连', action: 'restart'}, {label: 'Esc', action: 'esc'}, {label: '回车', action: 'enter', cls: 'action'}]
      ],

    };
  },
  
  computed: {
    candidates() {
      return this.candidateList;
    },

    terminalLines() {
      var lines = Array.isArray(this.terminalDisplayLines) && this.terminalDisplayLines.length
        ? this.terminalDisplayLines.slice(-600)
        : [''];
      var display = [];
      for (var i = 0; i < lines.length; i++) {
        display.push(this.filterTerminalPromptLine(lines[i] || ''));
      }
      return display;
    },

    renderLines() {
      var lines = [];
      var currentLine = [];
      var content = this.content || "";
      var totalLen = content.length;
      var sliceStart = 0;
      if (totalLen > this.maxRenderChars) {
        sliceStart = Math.max(0, this.cursorIdx - Math.floor(this.maxRenderChars / 2));
        sliceStart = Math.min(sliceStart, totalLen - this.maxRenderChars);
      }
      var sliceEnd = Math.min(totalLen, sliceStart + this.maxRenderChars);
      var viewContent = content.slice(sliceStart, sliceEnd);
      var len = viewContent.length;
      var cursorPos = Math.max(sliceStart, Math.min(totalLen, this.cursorIdx)) - sliceStart;
      
      var selectStart = -1;
      var selectEnd = -1;
      if (this.selectionActive) {
        selectStart = Math.min(this.selectionAnchor, this.cursorIdx);
        selectEnd = Math.max(this.selectionAnchor, this.cursorIdx);
      }

      if (sliceStart > 0) {
        currentLine.push({ type: 'marker', char: '...', pos: -1, isSelect: false });
      }
      
      for (var i = 0; i < len; i++) {
        if (i === cursorPos) {
          currentLine.push({ type: 'cursor', pos: sliceStart + i, isSelect: false });
        }
        var absolutePos = sliceStart + i;
        var isSelect = this.selectionActive && absolutePos >= selectStart && absolutePos < selectEnd;
        var isNewline = viewContent[i] === '\n';
        
        if (isNewline) {
          lines.push(currentLine);
          currentLine = [];
        } else {
          currentLine.push({
            type: 'char',
            char: viewContent[i],
            isSelect: isSelect,
            pos: absolutePos
          });
        }
      }
      
      if (cursorPos >= len) {
        currentLine.push({ type: 'cursor', pos: sliceEnd, isSelect: false });
      }
      if (sliceEnd < totalLen) {
        currentLine.push({ type: 'marker', char: '...', pos: -1, isSelect: false });
      }
      lines.push(currentLine);
      
      return lines;
    },
    
    safeDisplayText() {
      var c = this.content || "";
      var len = c.length;
      if (this.selectionActive) {
        var start = this.selectionAnchor;
        var end = this.cursorIdx;
        if (start > end) { var tmp = start; start = end; end = tmp; }
        start = Math.max(0, start);
        end = Math.min(len, end);
        return c.substring(0, start) + "【 " + c.substring(start, end) + " 】" + c.substring(end);
      }
      var idx = Math.max(0, Math.min(len, this.cursorIdx));
      return c.slice(0, idx) + "┃" + c.slice(idx);
    },
    
    selectionRange() {
      if (!this.selectionActive) return [this.cursorIdx, this.cursorIdx];
      var s = Math.min(this.selectionAnchor, this.cursorIdx);
      var e = Math.max(this.selectionAnchor, this.cursorIdx);
      return [s, e];
    },
    selectionLength() { var r = this.selectionRange; return r[1] - r[0]; },
    
    t9KeysSlice1() { return this.t9AllKeys.slice(0, 2); },
    t9KeysSlice2() { return this.t9AllKeys.slice(2, 5); },
    t9KeysSlice3() { return this.t9AllKeys.slice(5, 8); },
    currentSymbolSet() { return this.isSymEn ? this.enSyms : this.cnSyms; },
    symRows() { var all = this.currentSymbolSet; return [all.slice(0, 5), all.slice(5, 10), all.slice(10, 15)]; },
  },

  mounted() {
    this.init();
    
    if (this.$page && this.$page.loadOptions && this.$page.loadOptions.data) {
      this.content = this.$page.loadOptions.data;
    } else if (this.pageData && this.pageData.data) {
      this.content = this.pageData.data;
    }
    
    this.cursorIdx = this.content.length;
    this.loadClipboardHistory();
    this.startTerminal();
  },

  beforeDestroy() {
    if (this.clipboardSaveTimer) {
      clearTimeout(this.clipboardSaveTimer);
      this.clipboardSaveTimer = null;
    }
      if (this.freqSaveTimer) {
        clearTimeout(this.freqSaveTimer);
        this.freqSaveTimer = null;
      }
      if (this.userWordDictSaveTimer) {
        clearTimeout(this.userWordDictSaveTimer);
        this.userWordDictSaveTimer = null;
      }
    this.stopPtyLoop();
    this.clearPtyInitTimer();
    if (this.shell && this.shell.closePty) {
      try { this.shell.closePty(); } catch(e) {}
    }
    this.closeSysKeyboard();
  },

  methods: {
    getLoadOption(key, fallbackValue) {
      if (this.$page && this.$page.loadOptions && this.$page.loadOptions[key] !== undefined) {
        return this.$page.loadOptions[key];
      }
      if (this.pageData && this.pageData[key] !== undefined) {
        return this.pageData[key];
      }
      return fallbackValue;
    },

    emitKeyboardResult(value, cancelled) {
      var eventName = this.getLoadOption('eventName', 'tools_keyboard');
      if (this.$falcon && typeof this.$falcon.trigger === 'function') {
        this.$falcon.trigger(eventName, {
          data: value,
          cancelled: cancelled === true
        });
      }
    },

    init() {
      try {
        var M = null;
        try { M = require('bridge'); } catch(e){}
        if (!M && typeof bridge !== 'undefined') M = bridge;
        
        if (M) {
          this.spell = M.Spell || (M.default && M.default.Spell);
          if (this.spell) {
            this.spell.init();
            this.bridgeReady = true;
          } else {
            this.content = "找不到 Spell";
          }
          if (M.Shell && M.Shell.exec) {
            this.shell = M.Shell;
            this.shellReady = true;
            this.ptyReady = !!(M.Shell.openPty && M.Shell.readPty && M.Shell.writePty);
          } else {
            this.shellReady = false;
            this.ptyReady = false;
          }
          if (M.Video) {
            this.player = M.Video;
          }
          if (M.Datas) {
            this.Dbase = M.Datas;
          } else if (M.Dbase) {
            this.Dbase = M.Dbase;
          }
          
          try {
            if (this.Dbase && typeof this.Dbase.read === 'function') {
              let configs = this.Dbase.read('sys_adaptation_configs');
              if (configs && typeof configs === 'object') {
                this.adaptationConfigs = Object.assign({}, this.adaptationConfigs, configs);
              }
              this.useSysKb = false;
              this.userWordFreq = this.Dbase.read('tools_keyboard_user_freq') || {};
              this.userWordDict = this.normalizeUserWordDict(this.Dbase.read('tools_keyboard_user_dict'));
            }
          } catch(e) {}
        }
      } catch(e) {
        this.content = "Err: " + e.message;
      }
    },

    // ── 系统键盘切换 ─────────────────────────────────────────
    toggleSysKeyboard() {
      this.adaptationConfigs.nativeSoftKeyboard = !this.useSysKb;
      this.useSysKb = this.adaptationConfigs.nativeSoftKeyboard;
      
      //if (this.Dbase) {
      //  try { this.Dbase.write('sys_adaptation_configs', this.adaptationConfigs); } catch(e) {}
      //}
      
      if (this.useSysKb) {
        this.openSysKeyboard();
      } else {
        this.closeSysKeyboard();
      }
    },

    clearPtyInitTimer() {
      if (!this.ptyInitTimer) return;
      if (this.$page && this.$page.clearTimeout) this.$page.clearTimeout(this.ptyInitTimer);
      else clearTimeout(this.ptyInitTimer);
      this.ptyInitTimer = null;
    },

    stopPtyLoop() {
      if (!this.ptyTimer) return;
      if (this.$page && this.$page.clearInterval) this.$page.clearInterval(this.ptyTimer);
      else clearInterval(this.ptyTimer);
      this.ptyTimer = null;
    },

    resetTerminalDisplay() {
      this.terminalText = '';
      this.terminalDisplayLines = [''];
      this.terminalCursorRow = 0;
      this.terminalCursorCol = 0;
      this.terminalSavedCursorRow = 0;
      this.terminalSavedCursorCol = 0;
    },

    resetTerminalBuffer() {
      this.resetTerminalDisplay();
      this.terminalParserState = 'normal';
      this.terminalParserBuffer = '';
      this.terminalOscEsc = false;
      this.pendingTerminalInput = '';
    },

    clearPendingTerminalInput() {
      this.pendingTerminalInput = '';
    },

    applyPendingTerminalInput(text) {
      var input = String(text || '');
      if (!input) return;
      for (var i = 0; i < input.length; i++) {
        var char = input[i];
        var code = char.charCodeAt(0);
        if (char === '\r' || char === '\n') {
          this.clearPendingTerminalInput();
          continue;
        }
        if (char === '\b' || char === '\x7f') {
          if (this.pendingTerminalInput.length > 0) {
            this.pendingTerminalInput = this.pendingTerminalInput.slice(0, -1);
          }
          continue;
        }
        if (char === '\t') {
          this.pendingTerminalInput += '    ';
          continue;
        }
        if (char === '\x1b' || code < 32) {
          continue;
        }
        this.pendingTerminalInput += char;
      }
      if (this.pendingTerminalInput.length > 200) {
        this.pendingTerminalInput = this.pendingTerminalInput.slice(this.pendingTerminalInput.length - 200);
      }
    },

    ensureTerminalRow(row) {
      while (this.terminalDisplayLines.length <= row) {
        this.terminalDisplayLines.push('');
      }
    },

    getTerminalLine(row) {
      this.ensureTerminalRow(row);
      return this.terminalDisplayLines[row] || '';
    },

    setTerminalLine(row, text) {
      this.ensureTerminalRow(row);
      this.terminalDisplayLines.splice(row, 1, text || '');
    },

    trimTerminalBuffer() {
      var maxLines = this.terminalMaxLines || 1200;
      var extra = this.terminalDisplayLines.length - maxLines;
      if (extra <= 0) return;
      this.terminalDisplayLines.splice(0, extra);
      this.terminalCursorRow = Math.max(0, this.terminalCursorRow - extra);
      this.terminalSavedCursorRow = Math.max(0, this.terminalSavedCursorRow - extra);
      if (this.terminalDisplayLines.length === 0) this.terminalDisplayLines = [''];
    },

    filterTerminalPromptLine(line) {
      return String(line || '').replace(/^[^@\s]+@[A-Za-z0-9._-]{8,}:/, '');
    },

    writeTerminalGlyph(char) {
      this.ensureTerminalRow(this.terminalCursorRow);
      var line = this.getTerminalLine(this.terminalCursorRow);
      if (this.terminalCursorCol > line.length) {
        line += new Array(this.terminalCursorCol - line.length + 1).join(' ');
      }
      line = line.slice(0, this.terminalCursorCol) + char + line.slice(this.terminalCursorCol + 1);
      this.setTerminalLine(this.terminalCursorRow, line);
      this.terminalCursorCol += 1;
    },

    applyTerminalCsi(seq) {
      if (!seq) return;
      var finalChar = seq.slice(-1);
      var rawParams = seq.slice(0, -1);
      var privateMode = rawParams && (rawParams[0] === '?' || rawParams[0] === '>' || rawParams[0] === '!');
      if (privateMode) rawParams = rawParams.slice(1);
      var parts = rawParams ? rawParams.split(';') : [];
      var first = parseInt(parts[0], 10);
      if (isNaN(first)) first = 0;
      var second = parseInt(parts[1], 10);
      if (isNaN(second)) second = 0;

      if (finalChar === 'A') {
        this.terminalCursorRow = Math.max(0, this.terminalCursorRow - (first || 1));
      } else if (finalChar === 'B') {
        this.terminalCursorRow += (first || 1);
        this.ensureTerminalRow(this.terminalCursorRow);
      } else if (finalChar === 'C') {
        this.terminalCursorCol += (first || 1);
      } else if (finalChar === 'D') {
        this.terminalCursorCol = Math.max(0, this.terminalCursorCol - (first || 1));
      } else if (finalChar === 'G') {
        this.terminalCursorCol = Math.max(0, (first || 1) - 1);
      } else if (finalChar === 'H' || finalChar === 'f') {
        this.terminalCursorRow = Math.max(0, (first || 1) - 1);
        this.terminalCursorCol = Math.max(0, (second || 1) - 1);
        this.ensureTerminalRow(this.terminalCursorRow);
      } else if (finalChar === 'J') {
        if (first === 2 || first === 3) this.resetTerminalDisplay();
      } else if (finalChar === 'K') {
        var line = this.getTerminalLine(this.terminalCursorRow);
        if (first === 1) {
          line = new Array(this.terminalCursorCol + 1).join(' ') + line.slice(this.terminalCursorCol);
        } else if (first === 2) {
          line = '';
          this.terminalCursorCol = 0;
        } else {
          line = line.slice(0, this.terminalCursorCol);
        }
        this.setTerminalLine(this.terminalCursorRow, line);
      } else if (finalChar === 'P') {
        var deleteLine = this.getTerminalLine(this.terminalCursorRow);
        var count = first || 1;
        deleteLine = deleteLine.slice(0, this.terminalCursorCol) + deleteLine.slice(this.terminalCursorCol + count);
        this.setTerminalLine(this.terminalCursorRow, deleteLine);
      } else if (finalChar === '@') {
        var insertLine = this.getTerminalLine(this.terminalCursorRow);
        var insertCount = first || 1;
        var spaces = new Array(insertCount + 1).join(' ');
        insertLine = insertLine.slice(0, this.terminalCursorCol) + spaces + insertLine.slice(this.terminalCursorCol);
        this.setTerminalLine(this.terminalCursorRow, insertLine);
      } else if (finalChar === 'X') {
        var eraseLine = this.getTerminalLine(this.terminalCursorRow);
        var eraseCount = first || 1;
        var eraseSpaces = new Array(eraseCount + 1).join(' ');
        eraseLine = eraseLine.slice(0, this.terminalCursorCol) + eraseSpaces + eraseLine.slice(this.terminalCursorCol + eraseCount);
        this.setTerminalLine(this.terminalCursorRow, eraseLine);
      } else if (finalChar === 's') {
        this.terminalSavedCursorRow = this.terminalCursorRow;
        this.terminalSavedCursorCol = this.terminalCursorCol;
      } else if (finalChar === 'u') {
        this.terminalCursorRow = Math.max(0, this.terminalSavedCursorRow || 0);
        this.terminalCursorCol = Math.max(0, this.terminalSavedCursorCol || 0);
        this.ensureTerminalRow(this.terminalCursorRow);
      }

      this.trimTerminalBuffer();
    },

    appendTerminalChunk(chunk) {
      if (!chunk) return;
      var text = String(chunk).replace(/\u0000/g, '');
      if (this.pendingTerminalInput) {
        this.clearPendingTerminalInput();
      }
      for (var i = 0; i < text.length; i++) {
        var char = text[i];

        if (this.terminalParserState === 'osc') {
          if (this.terminalOscEsc) {
            this.terminalOscEsc = false;
            if (char === '\\') {
              this.terminalParserState = 'normal';
              this.terminalParserBuffer = '';
              continue;
            }
          }
          if (char === '\x07') {
            this.terminalParserState = 'normal';
            this.terminalParserBuffer = '';
            continue;
          }
          this.terminalOscEsc = char === '\x1b';
          continue;
        }

        if (this.terminalParserState === 'csi') {
          this.terminalParserBuffer += char;
          var code = char.charCodeAt(0);
          if (code >= 0x40 && code <= 0x7e) {
            this.applyTerminalCsi(this.terminalParserBuffer);
            this.terminalParserState = 'normal';
            this.terminalParserBuffer = '';
          }
          continue;
        }

        if (this.terminalParserState === 'esc') {
          if (char === '[') {
            this.terminalParserState = 'csi';
            this.terminalParserBuffer = '';
          } else if (char === ']') {
            this.terminalParserState = 'osc';
            this.terminalParserBuffer = '';
            this.terminalOscEsc = false;
          } else {
            this.terminalParserState = 'normal';
            this.terminalParserBuffer = '';
          }
          continue;
        }

        if (char === '\x1b') {
          this.terminalParserState = 'esc';
          this.terminalParserBuffer = '';
          continue;
        }

        if (char === '\r') {
          this.terminalCursorCol = 0;
          continue;
        }
        if (char === '\n') {
          this.terminalCursorRow += 1;
          this.terminalCursorCol = 0;
          this.ensureTerminalRow(this.terminalCursorRow);
          this.trimTerminalBuffer();
          continue;
        }
        if (char === '\b' || char === '\x7f') {
          this.terminalCursorCol = Math.max(0, this.terminalCursorCol - 1);
          continue;
        }
        if (char === '\t') {
          var spacesToInsert = 4 - (this.terminalCursorCol % 4);
          for (var j = 0; j < spacesToInsert; j++) this.writeTerminalGlyph(' ');
          continue;
        }
        if (char.charCodeAt(0) < 32) continue;

        this.writeTerminalGlyph(char);
      }

      this.trimTerminalBuffer();
      this.terminalText = this.terminalDisplayLines.join('\n');
    },

    startTerminal() {
      if (!this.shell || !this.ptyReady) {
        this.statusText = 'PTY 接口不可用';
        return;
      }
      this.stopPtyLoop();
      this.clearPtyInitTimer();
      try { this.shell.closePty && this.shell.closePty(); } catch(e) {}
      this.resetTerminalBuffer();
      this.termScrollTop = 0;
      var ok = false;
      try { ok = !!this.shell.openPty(80, 24); } catch(e) { this.statusText = 'openPty 异常: ' + e.message; }
      if (!ok) {
        this.statusText = 'PTY 启动失败';
        return;
      }
      this.statusText = '终端已连接';
      this.schedulePtyLoop();
      this.scrollTerminalToBottom();
    },

    schedulePtyLoop() {
      var self = this;
      self.stopPtyLoop();
      var start = function(cb, ms) {
        if (self.$page && self.$page.setInterval) return self.$page.setInterval(cb, ms);
        return setInterval(cb, ms);
      };
      self.ptyTimer = start(function() {
        self.readTerminalOutput();
      }, 50);
    },

    readTerminalOutput() {
      if (!this.shell || !this.ptyReady) return;
      var dirty = false;
      try {
        for (var i = 0; i < 8; i++) {
          var chunk = this.shell.readPty ? (this.shell.readPty() || '') : '';
          if (!chunk) break;
          this.appendTerminalChunk(chunk);
          dirty = true;
        }
      } catch(e) {
        this.statusText = 'readPty 异常';
      }
      if (dirty) this.scrollTerminalToBottom();
      try {
        if (this.shell.isPtyRunning && !this.shell.isPtyRunning()) {
          this.statusText = '终端已退出';
          this.stopPtyLoop();
        }
      } catch(e2) {}
    },

    scrollTerminalToBottom() {
      var self = this;
      self.$nextTick(function() {
        self.termScrollTop = (self.terminalLines.length + 8) * self.terminalLineHeight;
        try {
          var scroller = self.$refs.termScroller;
          var bottom = self.$refs.termBottom;
          if (scroller && bottom && typeof scroller.scrollToElement === 'function') {
            scroller.scrollToElement(bottom);
          }
        } catch(e) {}
      });
    },

    writeTerminal(text) {
      if (!this.shell || !this.ptyReady) {
        this.statusText = 'PTY 接口不可用';
        return false;
      }
      try {
        if (this.shell.isPtyRunning && !this.shell.isPtyRunning()) {
          this.statusText = '终端未连接，请先重连';
          this.stopPtyLoop();
          return false;
        }
      } catch(e0) {}
      try {
        this.applyPendingTerminalInput(text);
        var ok = !!this.shell.writePty(String(text));
        if (ok) this.scrollTerminalToBottom();
        else {
          this.statusText = '写入失败';
          this.clearPendingTerminalInput();
        }
        return ok;
      } catch(e) {
        this.statusText = 'writePty 异常';
        this.clearPendingTerminalInput();
        return false;
      }
    },

    sendTerminalEnter() {
      this.writeTerminal('\r');
      this.scrollTerminalToBottom();
    },

    openSysKeyboard() {
      var self = this;
      var g = getGlobalModule();
      if (!g || typeof g.startTextEdit !== 'function') {
        self.useSysKb = false;
        return;
      }
      // 先 off 旧监听，防止重复注册
      if (self._sysKbHandler && g.textEditFinished && g.textEditFinished.off) {
        try { g.textEditFinished.off(self._sysKbHandler); } catch(e) {}
        self._sysKbHandler = null;
      }
      // startTextEdit 的默认 config，JSON.stringify 传给 native
      self.sysKbUuid = g.startTextEdit(JSON.stringify({
        text: self.content || '',
        placeholder: '请输入内容',
        placeholderColor: '#878A99',
        autofocus: true,
        maxlength: -1,
        showCursor: true,
        cursorColor: '#FF683D',
        cursorSize: 3,
        confirmButtonDisabledOnTextEmpty: false,
        inputType: 'ZhCNPreferred',
        multiLinesEditVisible: true,
        capsLockSwitchOn: false,
        enterButtonText: '确认',
      }));
      // handler 里 uuid 比对，确认后 off + closeTextEdit
      self._sysKbHandler = function(uuid, jsonData) {
        if (uuid !== self.sysKbUuid) return;
        try { g.textEditFinished.off(self._sysKbHandler); } catch(e) {}
        self._sysKbHandler = null;
        try {
          var result = JSON.parse(jsonData);
          if (result.editConfirmed) {
            var committed = result.text !== undefined ? String(result.text) : '';
            if (committed) self.writeTerminal(committed);
            self.content = "";
            self.cursorIdx = 0;
          }
        } catch(e) {}
        try { g.closeTextEdit && g.closeTextEdit(self.sysKbUuid); } catch(e) {}
        self.sysKbUuid = '';
        self.useSysKb = false;
        self.scrollTerminalToBottom();
      };
      if (g.textEditFinished && typeof g.textEditFinished.on === 'function') {
        g.textEditFinished.on(self._sysKbHandler);
      }
    },

    closeSysKeyboard() {
      var g = getGlobalModule();
      if (!g) return;
      if (this._sysKbHandler && g.textEditFinished && g.textEditFinished.off) {
        try { g.textEditFinished.off(this._sysKbHandler); } catch(e) {}
        this._sysKbHandler = null;
      }
      if (typeof g.closeTextEdit === 'function' && this.sysKbUuid) {
        try { g.closeTextEdit(this.sysKbUuid); } catch(e) {}
        this.sysKbUuid = '';
      }
    },

    execCmd(cmd) {
      if (!this.shell || !this.shell.exec) return '';
      var res = this.shell.exec(cmd);
      if (res && typeof res === 'object' && typeof res.output === 'string') {
        return res.output;
      }
      return res ? String(res) : '';
    },

    handlePinyinInput(char) {
      if (this.selectionActive) this.exitSelectionMode();
      char = char.toLowerCase();
      if (this.currentLayout === '9') {
        var digit = this.charToT9Digit(char);
        this.pinyinBuffer += digit;
        this.updateCandidates();
        return;
      }
      if (this.isFilterOn) {
        if (this.pinyinBuffer.length > 0 && this.pinyinBuffer.slice(-1) === char) {
          if (!['a','e','i','o','u','n','g'].includes(char)) return;
        }
      }
      this.pinyinBuffer += char;
      this.updateCandidates();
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
      for (var i = 0; i < normalized.length; i++) {
        out += this.charToT9Digit(normalized[i]);
      }
      return out;
    },
    clearCompositionSession() {
      this.composingOriginalBuffer = "";
      this.composingCommittedText = "";
      this.composingSegments = [];
    },
    appendCompositionSegment(word, consumedKey, originalBuffer) {
      if (!word || !consumedKey) return;
      if (!this.composingOriginalBuffer) {
        this.composingOriginalBuffer = originalBuffer || consumedKey;
      }
      this.composingCommittedText += word;
      this.composingSegments.push({
        word: word,
        pinyin: consumedKey
      });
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
      self.userWordDictSaveTimer = setTimeout(function() {
        try {
          if (self.Dbase && typeof self.Dbase.write === 'function') {
            self.Dbase.write('tools_keyboard_user_dict', self.userWordDict);
          }
        } catch(e) {}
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
        if (item.word === word && item.pinyin === normalizedPinyin) {
          existing = item;
          break;
        }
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
        if (this.userWordDict.length > 500) {
          this.userWordDict = this.userWordDict.slice(0, 500);
        }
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
          ? [
              { value: item.t9, type: 'full' },
              { value: item.t9Initials, type: 'initials' }
            ]
          : [
              { value: item.pinyin, type: 'full' },
              { value: item.initials, type: 'initials' }
            ];
        for (var j = 0; j < keys.length; j++) {
          var keyInfo = keys[j];
          var keyValue = keyInfo.value || '';
          var isMatch = false;
          var matchLength = 0;
          if (keyValue.indexOf(query) === 0) {
            isMatch = true;
            matchLength = query.length;
          } else if (query.indexOf(keyValue) === 0) {
            isMatch = true;
            matchLength = keyValue.length;
          }
          if (!keyValue || !isMatch) continue;
          var rank = 0;
          var baseRank = 0;
          if (keyValue === query) {
            baseRank = query.length * 100 + 50;
          } else if (query.indexOf(keyValue) === 0) {
            baseRank = keyValue.length * 100 + 40;
          }
          if (keyInfo.type === 'full') baseRank += 20;
          
          var freqScore = Math.min(500, (this.userWordFreq[item.word] || 0) * 10);
          rank = baseRank + freqScore;
          
          var prev = resultMap[item.word];
          if (!prev || rank > prev.rank) {
            resultMap[item.word] = {
              word: item.word,
              source: 'user',
              matchType: keyInfo.type,
              consumeLength: matchLength,
              order: i,
              rank: rank
            };
          }
        }
      }
      var list = [];
      for (var word in resultMap) {
        list.push(resultMap[word]);
      }
      list.sort((a, b) => {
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
          
          var rank = lengthScore + orderScore + freqScore;
          
          list.push({
            word: word,
            source: 'system',
            order: list.length,
            rank: rank,
            consumeLength: len
          });
        }
      }
      
      list.sort((a, b) => b.rank - a.rank);
      return list.slice(0, 60);
    },
    updateCandidates() {
      if (!this.pinyinBuffer) { this.candidateList = []; return; }
      var merged = [];
      var seen = {};
      var userCandidates = this.buildUserCandidates(this.pinyinBuffer);
      var systemCandidates = this.buildSystemCandidates(this.pinyinBuffer);
      var all = userCandidates.concat(systemCandidates);
      all.sort((a, b) => b.rank - a.rank);
      for (var i = 0; i < all.length; i++) {
        var item = all[i];
        if (!item || seen[item.word]) continue;
        seen[item.word] = true;
        merged.push(item);
      }
      this.candidateList = merged;
    },

    charToT9Digit(c) {
      if (['a','b','c'].includes(c)) return '2'; if (['d','e','f'].includes(c)) return '3';
      if (['g','h','i'].includes(c)) return '4'; if (['j','k','l'].includes(c)) return '5';
      if (['m','n','o'].includes(c)) return '6'; if (['p','q','r','s'].includes(c)) return '7';
      if (['t','u','v'].includes(c)) return '8'; if (['w','x','y','z'].includes(c)) return '9'; return '0';
    },

    handleCNBackspace() {
      if (this.pinyinBuffer.length > 0) {
        if (this.composingSegments.length > 0) this.clearCompositionSession();
        this.pinyinBuffer = this.pinyinBuffer.slice(0, -1);
        this.updateCandidates();
      } else { this.backspace(); }
    },

    estimateSystemConsumeLength(word, buffer) {
      if (!this.spell || !word || !buffer) return buffer ? buffer.length : 0;
      var query = this.normalizePinyinInput(buffer, this.currentLayout === '9');
      if (!query) return 0;
      for (var i = query.length; i >= 1; i--) {
        var partial = query.slice(0, i);
        var list = this.currentLayout === '9' ? this.spell.searchT9(partial) : this.spell.search(partial);
        if (list && list.indexOf(word) >= 0) return i;
      }
      return query.length;
    },
    resolveCandidateConsumeLength(candidate, buffer) {
      if (!candidate || !buffer) return 0;
      if (candidate.consumeLength) return candidate.consumeLength;
      if (candidate.source === 'system') {
        return this.estimateSystemConsumeLength(candidate.word, buffer);
      }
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
      this.writeTerminal(word);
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
      
      if (this.freqSaveTimer) clearTimeout(this.freqSaveTimer);
      this.freqSaveTimer = setTimeout(() => {
        try {
          let keys = Object.keys(this.userWordFreq);
          if (keys.length > 1000) {
            let entries = keys.map(k => ({w: k, f: this.userWordFreq[k]}));
            entries.sort((a, b) => b.f - a.f);
            entries = entries.slice(0, 800);
            let newFreq = {};
            entries.forEach(e => newFreq[e.w] = e.f);
            this.userWordFreq = newFreq;
          }
          if (this.Dbase && typeof this.Dbase.write === 'function') {
            this.Dbase.write('tools_keyboard_user_freq', this.userWordFreq);
          }
        } catch(e) {}
      }, 1000);
    },
    resetPinyinState(shouldLearnCurrentWord) {
      this.pinyinBuffer = "";
      this.candidateList = [];
      if (shouldLearnCurrentWord === true) this.finalizeCompositionSession();
      else this.clearCompositionSession();
    },
    onCandidateTap(event, candidate) { if (event && event.changedTouches && event.changedTouches.length > 0) this.selectCandidate(candidate); },
    handleCNSpace() { if (this.pinyinBuffer.length > 0 && this.candidates.length > 0) { this.selectCandidate(this.candidates[0]); } else { this.writeTerminal(' '); } },

    switchLayout(id) {
      this.resetPinyinState(); this.exitSelectionMode();
      this.currentLayout = id;
    },

    loadClipboardHistory() {
      try {
        if (this.Dbase) {
          var arr = this.Dbase.read('tools_clipboard_history');
          if (Array.isArray(arr)) this.clipboardHistory = arr.slice(0, this.clipMaxHistory);
        }
      } catch(e) {}
    },
    saveClipboardHistory() { try { if (this.Dbase) this.Dbase.write('tools_clipboard_history', this.clipboardHistory); } catch(e) {} },
    scheduleClipboardSave() {
      var self = this;
      if (self.clipboardSaveTimer) clearTimeout(self.clipboardSaveTimer);
      self.clipboardSaveTimer = setTimeout(function() { self.saveClipboardHistory(); }, 200);
    },

    addToClipboardHistory(text) {
      if (!text || text.length === 0) return;
      var idx = this.clipboardHistory.indexOf(text);
      if (idx >= 0) this.clipboardHistory.splice(idx, 1);
      this.clipboardHistory.unshift(text);
      if (this.clipboardHistory.length > this.clipMaxHistory) this.clipboardHistory = this.clipboardHistory.slice(0, this.clipMaxHistory);
      this.scheduleClipboardSave();
    },

    pasteFromHistory(index) { var text = this.clipboardHistory[index]; if (text) this.writeTerminal(text); },
    removeClipItem(index) { this.clipboardHistory.splice(index, 1); this.scheduleClipboardSave(); },
    clearClipboardHistory() { this.clipboardHistory = []; this.clipboard = ""; this.scheduleClipboardSave(); },
    clipPreview(text) {
      if (!text) return ''; var preview = text.replace(/\n/g, '↵'); 
      if (preview.length > 60) return preview.substring(0, 60) + '...'; return preview;
    },

    deleteLogic() {
      this.backspace();
    },
    insertLogic(text) {
      if (!text) return;
      this.insert(text);
    },
    insert(char) {
      if (char === '\n') this.writeTerminal('\r');
      else if (char === '    ') this.writeTerminal('\t');
      else this.writeTerminal(char);
    },
    backspace() {
      this.writeTerminal('\x7f');
    },
    clear() { this.writeTerminal('\x15'); },
    getCase(char) { return this.isShifted ? char.toUpperCase() : char.toLowerCase(); },
    toggleShift() { this.isShifted = !this.isShifted; },
    toggleSelectionMode() { this.selectionActive = !this.selectionActive; this.selectionAnchor = this.selectionActive ? this.cursorIdx : -1; },
    exitSelectionMode() { this.selectionActive = false; this.selectionAnchor = -1; },
    moveCursor(direction) {
      if (direction === 'left') this.writeTerminal('\x1b[D');
      else if (direction === 'right') this.writeTerminal('\x1b[C');
      else if (direction === 'up') this.writeTerminal('\x1b[A');
      else if (direction === 'down') this.writeTerminal('\x1b[B');
      else if (direction === 'start') this.writeTerminal('\x01');
      else if (direction === 'end') this.writeTerminal('\x05');
    },
    focusEnd() { this.exitSelectionMode(); },
    focusEnd() { this.exitSelectionMode(); this.scrollTerminalToBottom(); },
    toggleFilter() { this.isFilterOn = !this.isFilterOn; },
    toggleSymMode() { this.isSymEn = !this.isSymEn; },
    handleGenericInput(item) {
      if (item.type === 'back') this.backspace();
      else if (item.type === 'enter') this.writeTerminal('\r');
      else this.writeTerminal(item.val);
    },
    handleTermAction(action) {
      switch(action) {
        case 'send': this.sendTerminalEnter(); break;
        case 'ctrlC': this.writeTerminal('\x03'); break;
        case 'ctrlD': this.writeTerminal('\x04'); break;
        case 'tab': this.writeTerminal('\t'); break;
        case 'up': this.writeTerminal('\x1b[A'); break;
        case 'down': this.writeTerminal('\x1b[B'); break;
        case 'left': this.writeTerminal('\x1b[D'); break;
        case 'right': this.writeTerminal('\x1b[C'); break;
        case 'clearTerm':
          this.resetTerminalDisplay();
          this.writeTerminal('clear\r');
          break;
        case 'restart': this.startTerminal(); break;
        case 'esc': this.writeTerminal('\x1b'); break;
        case 'enter': this.writeTerminal('\r'); break;
      }
    },
    handleEditAction(item) {
      if (item.action !== 'clear' && this.clearConfirmTimer) {
        clearTimeout(this.clearConfirmTimer);
        this.clearConfirmTimer = null;
        this.editRows[0][3].label = 'Clear';
        this.editRows[0][3].highlight = false;
      }
      switch(item.action) {
        case 'select': this.statusText = '终端模式下不支持本地选区'; break;
        case 'copy': 
          this.statusText = '请使用贴板页管理复制内容';
          break;
        case 'paste':
          if (this.clipboardHistory.length > 0) this.writeTerminal(this.clipboardHistory[0]);
          else if (this.clipboard) this.writeTerminal(this.clipboard);
          break;
        case 'clear': 
          if (item.label === 'Clear') {
            item.label = '确认清空';
            item.highlight = true;
            this.clearConfirmTimer = setTimeout(() => {
              item.label = 'Clear';
              item.highlight = false;
              this.clearConfirmTimer = null;
            }, 2000);
          } else {
            this.clear();
            item.label = 'Clear';
            item.highlight = false;
            if (this.clearConfirmTimer) { clearTimeout(this.clearConfirmTimer); this.clearConfirmTimer = null; }
          }
          break;
        case 'up': this.moveCursor('up'); break; case 'down': this.moveCursor('down'); break;
        case 'left': this.moveCursor('left'); break; case 'right': this.moveCursor('right'); break;
        case 'enter': this.writeTerminal('\r'); break; case 'start': this.moveCursor('start'); break;
        case 'end': this.moveCursor('end'); break; case 'backspace': this.deleteLogic(); break;
      }
    },

    goBack() {
      this.closeSysKeyboard();
      this.stopPtyLoop();
      this.clearPtyInitTimer();
      if (this.shell && this.shell.closePty) {
        try { this.shell.closePty(); } catch(e) {}
      }
      if (this.$page && typeof this.$page.finish === 'function') this.$page.finish();
    },

    onCharTap(item) {
      if (item.type === 'cursor') {
        this._charTapped = true;
        return;
      }
      if (typeof item.pos !== 'number' || item.pos < 0) return;
      
      this._charTapped = true;
      
      if (this.selectionActive) {
        this.cursorIdx = item.pos;
      } else {
        this.cursorIdx = item.pos;
      }
    },

    onDisplayTap() {
      if (this._charTapped) {
        this._charTapped = false;
        return;
      }
      this.cursorIdx = this.content.length;
      this.exitSelectionMode();
    }
  }
}
</script>

<style scoped>
.wrapper {
  background-color: #121212;
  width: 100%;
  height: 100%; 
  flex-direction: row;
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
  margin: 6px;
  background-color: #000000;
}

.display-inner {
  padding-top: 5px;
  padding-bottom: 5px;
  padding-left: 6px;
  padding-right: 6px;
  flex-direction: column;
  min-height: 100%;
}

.terminal-bg { background-color: #000000; }
.terminal-output-line {
  color: #d6d6d6;
  font-size: 12px;
  line-height: 18px;
  font-family: monospace;
}
.terminal-draft-line {
  color: #7dd3fc;
  font-size: 12px;
  line-height: 18px;
  font-family: monospace;
}
.terminal-status-line {
  color: #6ee7b7;
  font-size: 11px;
  line-height: 16px;
  margin-top: 4px;
}
.draft-divider {
  margin-top: 8px;
  margin-bottom: 4px;
  padding-top: 4px;
  border-top-width: 1px;
  border-top-color: #333333;
}
.draft-divider-text {
  color: #888888;
  font-size: 12px;
}
.term-bottom-anchor {
  width: 1px;
  height: 1px;
}

.bg-select { background-color: #0056b3; }
.text-white { color: #ffffff; }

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
.candidate-box { position: absolute; top: 0; left: 0; right: 0; bottom: 0; background-color: #2d2d2d; flex-direction: row; align-items: center; z-index: 100; }
.pinyin-preview { padding-left: 10px; padding-right: 10px; background-color: #f0f0f0; height: 100%; justify-content: center; border-right-width: 1px; border-right-color: #cccccc; }
.pinyin-text { color: #000000; font-weight: bold; font-size: 16px; }
.candidate-scroll { flex: 1; flex-direction: row; overflow: hidden; align-items: center; padding-left: 5px; height: 100%; }
.candidate-word { padding-top: 5px; padding-bottom: 5px; padding-left: 14px; padding-right: 14px; background-color: #3e3e3e; border-radius: 4px; margin-right: 8px; border-width: 1px; border-color: #4d4d4d; justify-content: center; align-items: center; }
.candidate-text { color: #ffffff; font-size: 16px; }
.close-candidate { width: 40px; justify-content: center; align-items: center; background-color: #2a2a2a; border-left-width: 1px; border-left-color: #333333; height: 100%; }
.close-icon { color: #aaaaaa; font-size: 20px; }

/* ========== 核心按键间距重构 ========== */
.keys-container { 
  flex: 1; 
  padding: 1px; /* 搭配 margin:3px，边缘间距将表现为 5px，非常协调 */
  flex-direction: column; 
}
.keys-area { flex: 1; flex-direction: column; }
.flex-row { 
  flex: 1; 
  flex-direction: row; 
  /* 移除 margin-bottom，间距全权交给按键自身的 margin 控制 */
}
.row-padded { padding-left: 15px; padding-right: 15px; }

.key { 
  flex: 1; 
  background-color: #333333; 
  border-radius: 3px; /* 增加一点圆角提升质感 */
  margin: 1.5px; /* 🔥 统一所有按键的四周间距，使得横纵间隙均为 6px */
  justify-content: center; 
  align-items: center; 
}

.key-wrapper { 
  flex-direction: column; 
  justify-content: flex-start; 
  /* 移除了导致错乱的 padding: 1px */
}

/* 移除 .key-wrapper .key 的覆盖样式，让内部按键直接继承上方 .key 的 margin: 3px */

.w-33 { flex: 1; } .w-20 { flex: 1; } .w-25 { flex: 1; }
.toggle-active { background-color: #007bff; }
.special { background-color: #262626; }
.special-dark { background-color: #383838; }
.action { background-color: #0056b3; }
.space { flex: 4; }
.key-text { color: #cccccc; font-size: 18px; }
.special-text { color: #999999; font-size: 14px; }
.action-text { color: #ffffff; font-size: 16px; }
.small-text { color: #aaa; font-size: 14px; }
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

.candidate-inner {
  flex-direction: row;
  align-items: center;
  padding-left: 5px;
  padding-right: 5px;
  height: 100%;
}

/* ========== 粘贴板样式 ========== */
.clip-area {
  flex-direction: column;
}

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

.clip-header-text {
  color: #888888;
  font-size: 13px;
  height: 20px; 
  line-height: 20px;
}

.clip-clear-btn {
  padding-left: 10px;
  padding-right: 10px;
  height: 30px; 
  background-color: #3a2222;
  border-radius: 4px;
  justify-content: center;
  align-items: center;
}

.clip-clear-text {
  color: #ff6666;
  font-size: 11px;
  line-height: 16px;
}

.clip-list-scroll {
  flex: 1;
  padding-left: 6px;
  padding-right: 6px;
  padding-top: 4px;
}

.clip-empty-row {
  height: 80px;
  justify-content: center;
  align-items: center;
}

.clip-empty-text {
  color: #555555;
  font-size: 14px;
}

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

.clip-item-left {
  flex: 1;
  flex-direction: row;
  align-items: center;
}

.clip-index-text {
  color: #007bff;
  font-size: 14px;
  font-weight: bold;
  margin-right: 10px;
  width: 24px;
  text-align: center;
}

.clip-item-text {
  flex: 1;
  color: #cccccc;
  font-size: 14px;
  text-overflow: ellipsis;
}

.clip-item-del {
  width: 36px;
  height: 36px;
  justify-content: center;
  align-items: center;
  border-radius: 18px;
  background-color: #3a2222;
  margin-left: 6px;
}

.clip-del-icon {
  color: #ff6666;
  font-size: 18px;
}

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
</style>

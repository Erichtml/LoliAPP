<template>
  <div class="wrapper">
    <!-- 左侧：显示与导航区 -->
    <div class="left-panel">
      <!-- 顶部操作栏 -->
      <div class="action-bar">
        <div class="action-btn cancel" @click="cancelAndReturn">
          <text class="action-btn-text cancel-text">取消</text>
        </div>
        <div class="action-bar-spacer"></div>
        <div class="action-btn-sys" @click="toggleSysKeyboard">
          <text class="sys-text">{{ useSysKb ? '使用虚拟键盘' : '使用系统键盘' }}</text>
        </div>
        <div class="action-bar-spacer"></div>
        <div class="action-btn confirm" @click="confirmAndReturn">
          <text class="action-btn-text confirm-text">确认</text>
        </div>
      </div>

      <!-- 系统键盘模式：此处仅显示等待状态 -->
      <div v-if="useSysKb" class="sys-kb-area">
        <text class="sys-kb-hint">系统键盘输入中...</text>
        <text class="sys-kb-preview">{{ content }}</text>
      </div>

      <!-- 改用 scroller 组件恢复文本滚动能力 -->
      <scroller v-if="!useSysKb" class="display-screen" scroll-direction="vertical">
        <div class="display-inner" @click="onDisplayTap">
          <div
            v-for="(line, lineIndex) in renderLines"
            :key="'line-' + lineIndex"
            class="display-line"
          >
            <div
              v-for="(item, index) in line"
              :key="lineIndex + '-' + index"
              class="char-box"
              :class="[item.isSelect ? 'bg-select' : '']"
              @click="onCharTap(item)"
            >
              <div v-if="item.type === 'cursor'" class="cursor-caret"></div>
              <text v-else-if="item.type === 'marker'" class="marker-text">{{ item.char }}</text>
              <text v-else-if="item.type === 'char'" class="char-text" :class="[item.isSelect ? 'text-white' : '']">{{ item.char }}</text>
            </div>
          </div>
        </div>
      </scroller>
      
      <div v-if="!useSysKb" class="nav-toolbar">
        <div class="nav-btn" @click="moveCursor('start')"><text class="nav-icon">|<</text></div>
        <div class="nav-btn" @click="moveCursor('left')"><text class="nav-icon"><</text></div>
        <div class="nav-btn" @click="moveCursor('right')"><text class="nav-icon">></text></div>
        <div class="nav-btn" @click="moveCursor('end')"><text class="nav-icon">>|</text></div>
      </div>
    </div>

    <!-- 右侧：键盘区 -->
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

    };
  },
  
  computed: {
    candidates() {
      return this.candidateList;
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
  },

  onShow() {
    this.loadClipboardHistory();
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
          } else {
            this.shellReady = false;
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
              if (this.adaptationConfigs.nativeSoftKeyboard) {
                this.useSysKb = true;
                var self = this;
                setTimeout(function() { self.openSysKeyboard(); }, 100);
              }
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
        // 先注销，防止任何重复触发
        try { g.textEditFinished.off(self._sysKbHandler); } catch(e) {}
        self._sysKbHandler = null;
        try {
          var result = JSON.parse(jsonData);
          if (result.editConfirmed) {
            self.content = result.text !== undefined ? result.text : self.content;
            self.cursorIdx = (self.content || '').length;
          }
        } catch(e) {}
        try { g.closeTextEdit && g.closeTextEdit(self.sysKbUuid); } catch(e) {}
        self.sysKbUuid = '';
        // 回传结果并关闭页面
        self.emitKeyboardResult(self.content, false);
        if (self.$page && typeof self.$page.finish === 'function') self.$page.finish();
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
      } else { this.deleteLogic(); }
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
    handleCNSpace() { if (this.pinyinBuffer.length > 0 && this.candidates.length > 0) { this.selectCandidate(this.candidates[0]); } else { this.insert(' '); } },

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

    pasteFromHistory(index) { var text = this.clipboardHistory[index]; if (text) this.insertLogic(text); },
    removeClipItem(index) { this.clipboardHistory.splice(index, 1); this.scheduleClipboardSave(); },
    clearClipboardHistory() { this.clipboardHistory = []; this.clipboard = ""; this.scheduleClipboardSave(); },
    clipPreview(text) {
      if (!text) return ''; var preview = text.replace(/\n/g, '↵'); 
      if (preview.length > 60) return preview.substring(0, 60) + '...'; return preview;
    },

    deleteLogic() {
      if (this.selectionActive && this.selectionLength > 0) {
        var r = this.selectionRange; this.content = this.content.slice(0, r[0]) + this.content.slice(r[1]); 
        this.cursorIdx = r[0]; this.exitSelectionMode(); 
      } else { this.backspace(); }
    },
    insertLogic(text) {
      if (!text) return; var startPos = this.cursorIdx;
      if (this.selectionActive && this.selectionLength > 0) {
        var r = this.selectionRange; this.content = this.content.slice(0, r[0]) + this.content.slice(r[1]);
        startPos = r[0]; this.exitSelectionMode(); 
      }
      this.content = this.content.slice(0, startPos) + text + this.content.slice(startPos);
      this.cursorIdx = startPos + text.length;
    },
    insert(char) { this.insertLogic(char); },
    backspace() {
      if (this.cursorIdx > 0) { this.content = this.content.slice(0, this.cursorIdx - 1) + this.content.slice(this.cursorIdx); this.cursorIdx--; }
    },
    clear() { this.content = ""; this.cursorIdx = 0; this.exitSelectionMode(); },
    getCase(char) { return this.isShifted ? char.toUpperCase() : char.toLowerCase(); },
    toggleShift() { this.isShifted = !this.isShifted; },
    toggleSelectionMode() { this.selectionActive = !this.selectionActive; this.selectionAnchor = this.selectionActive ? this.cursorIdx : -1; },
    exitSelectionMode() { this.selectionActive = false; this.selectionAnchor = -1; },
    moveCursor(direction) {
      var len = this.content.length;
      if (direction === 'left') { if (this.cursorIdx > 0) this.cursorIdx--; } else if (direction === 'right') { if (this.cursorIdx < len) this.cursorIdx++; }
      else if (direction === 'start') { this.cursorIdx = 0; } else if (direction === 'end') { this.cursorIdx = len; }
      else if (direction === 'up' || direction === 'down') {
         var jump = 30; if (direction === 'up') this.cursorIdx = Math.max(0, this.cursorIdx - jump); else this.cursorIdx = Math.min(len, this.cursorIdx + jump);
      }
    },
    focusEnd() { this.cursorIdx = this.content.length; this.exitSelectionMode(); },
    toggleFilter() { this.isFilterOn = !this.isFilterOn; },
    toggleSymMode() { this.isSymEn = !this.isSymEn; },
    handleGenericInput(item) {
      if (item.type === 'back') this.deleteLogic(); else if (item.type === 'enter') this.insertLogic('\n'); else this.insertLogic(item.val);
    },
    handleEditAction(item) {
      if (item.action !== 'clear' && this.clearConfirmTimer) {
        clearTimeout(this.clearConfirmTimer);
        this.clearConfirmTimer = null;
        this.editRows[0][3].label = 'Clear';
        this.editRows[0][3].highlight = false;
      }
      switch(item.action) {
        case 'select': this.toggleSelectionMode(); break;
        case 'copy': 
          if (this.selectionActive) { var r = this.selectionRange; if(r[0]!==r[1]) { this.clipboard = this.content.substring(r[0], r[1]); this.addToClipboardHistory(this.clipboard); } } 
          else { this.clipboard = this.content; this.addToClipboardHistory(this.clipboard); } break;
        case 'paste': if (this.clipboardHistory.length > 0) { this.insertLogic(this.clipboardHistory[0]); } else if (this.clipboard) { this.insertLogic(this.clipboard); } break;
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
        case 'enter': this.insertLogic('\n'); break; case 'start': this.moveCursor('start'); break;
        case 'end': this.moveCursor('end'); break; case 'backspace': this.deleteLogic(); break;
      }
    },

    confirmAndReturn() {
      this.closeSysKeyboard();
      this.emitKeyboardResult(this.content, false);
      if (this.$page && typeof this.$page.finish === 'function') this.$page.finish();
    },

    cancelAndReturn() {
      this.closeSysKeyboard();
      this.emitKeyboardResult('', true);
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

.display-line {
  min-height: 22px;
  flex-direction: row;
  align-items: center;
  flex-wrap: wrap; /* 允许换行，防止单行超长文本无法显示 */
}

.char-box {
  height: 22px;
  align-items: center;
  justify-content: center;
  min-width: 1px;
  flex-shrink: 0;
}

.char-text {
  color: #e0e0e0;
  font-size: 16px;
  font-family: monospace;
}

.marker-text {
  color: #666666;
  font-size: 12px;
  padding-left: 4px;
  padding-right: 4px;
}

.bg-select { background-color: #0056b3; }
.text-white { color: #ffffff; }

.cursor-caret {
  width: 2px;
  height: 18px;
  background-color: #00aaff;
  margin-left: 0;
  margin-right: 0;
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

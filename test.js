
// 模块级单例，避免每次调用重复构造
var _gm = null;
function getGlobalModule() {
  if (_gm) return _gm;
  try {
    var mod = require('global');
    _gm = new mod.Global();
  } catch(e) {}
  return _gm;
}

function getAppBridgeModule() {
  try {
    if (typeof globalThis !== 'undefined' && globalThis) {
      if (globalThis.$appBridge) return globalThis.$appBridge;
      if (globalThis.appBridge) return globalThis.appBridge;
    }
  } catch (e) {}

  try {
    var appModule = require('app');
    if (appModule) {
      if (typeof appModule.App === 'function') return new appModule.App();
      if (typeof appModule.default === 'function') return new appModule.default();
      if (appModule.default && typeof appModule.default.App === 'function') return new appModule.default.App();
      return appModule;
    }
  } catch (e) {}

  try {
    var appBridgeModule = require('appBridge');
    if (appBridgeModule) {
      if (typeof appBridgeModule.AppBridge === 'function') return new appBridgeModule.AppBridge();
      if (typeof appBridgeModule.default === 'function') return new appBridgeModule.default();
      if (appBridgeModule.default && typeof appBridgeModule.default.AppBridge === 'function') return new appBridgeModule.default.AppBridge();
      return appBridgeModule;
    }
  } catch (e) {}

  return null;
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

    renderItems() {
      var items = [];
      var content = this.content || "";
      var len = content.length;
      var cursorPos = Math.max(0, Math.min(len, this.cursorIdx));
      
      var selectStart = -1;
      var selectEnd = -1;
      if (this.selectionActive) {
        selectStart = Math.min(this.selectionAnchor, this.cursorIdx);
        selectEnd = Math.max(this.selectionAnchor, this.cursorIdx);
      }
      
      for (var i = 0; i < len; i++) {
        if (i === cursorPos) {
          items.push({ type: 'cursor', pos: -1 });
        }
        var isSelect = this.selectionActive && i >= selectStart && i < selectEnd;
        var isNewline = content[i] === '\n';
        items.push({
          type: isNewline ? 'newline' : 'char',
          char: isNewline ? '' : content[i],
          isSelect: isSelect,
          pos: i
        });
      }
      
      if (cursorPos >= len) {
        items.push({ type: 'cursor', pos: -1 });
      }
      
      return items;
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
    this.applyLoadOptions(this.$page && this.$page.loadOptions ? this.$page.loadOptions : this.pageData);
    this.loadClipboardHistory();
  },

  beforeDestroy() {
  },

  methods: {
    getAppBridge() {
      return getAppBridgeModule();
    },

    applyLoadOptions(options) {
      if (!options || typeof options !== 'object') return;
      if (options.data !== undefined) {
        this.content = String(options.data === undefined || options.data === null ? '' : options.data);
        this.cursorIdx = this.content.length;
      }
    },

    onNewOptions(options) {
      this.applyLoadOptions(options);
    },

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
      var requestId = this.getLoadOption('requestId', '') || eventName;
      var sourceAppId = this.getLoadOption('sourceAppId', '');
      var sourceEvent = this.getLoadOption('sourceEvent', 'tools_keyboard_remote_result');
      var payload = {
        requestId: requestId,
        value: value,
        cancelled: cancelled === true
      };

      var appBridge = this.getAppBridge();
      if (sourceAppId && appBridge && typeof appBridge.sendAppEvent === 'function') {
        try {
          appBridge.sendAppEvent(sourceAppId, sourceEvent, JSON.stringify(payload));
          return;
        } catch (e) {}
      }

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

    updateCandidates() {
      if (!this.spell || !this.pinyinBuffer) { this.candidateList = []; return; }
      if (this.currentLayout === '9') this.candidateList = this.spell.searchT9(this.pinyinBuffer);
      else this.candidateList = this.spell.search(this.pinyinBuffer);
    },

    charToT9Digit(c) {
      if (['a','b','c'].includes(c)) return '2'; if (['d','e','f'].includes(c)) return '3';
      if (['g','h','i'].includes(c)) return '4'; if (['j','k','l'].includes(c)) return '5';
      if (['m','n','o'].includes(c)) return '6'; if (['p','q','r','s'].includes(c)) return '7';
      if (['t','u','v'].includes(c)) return '8'; if (['w','x','y','z'].includes(c)) return '9'; return '0';
    },

    handleCNBackspace() {
      if (this.pinyinBuffer.length > 0) { this.pinyinBuffer = this.pinyinBuffer.slice(0, -1); this.updateCandidates(); } else { this.deleteLogic(); }
    },

    selectCandidate(word) { this.insertLogic(word); this.resetPinyinState(); },
    resetPinyinState() { this.pinyinBuffer = ""; this.candidateList = []; },
    onCandidateTap(event, word) { if (event && event.changedTouches && event.changedTouches.length > 0) this.selectCandidate(word); },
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
      switch(item.action) {
        case 'select': this.toggleSelectionMode(); break;
        case 'copy': 
          if (this.selectionActive) { var r = this.selectionRange; if(r[0]!==r[1]) { this.clipboard = this.content.substring(r[0], r[1]); this.addToClipboardHistory(this.clipboard); } } 
          else { this.clipboard = this.content; this.addToClipboardHistory(this.clipboard); } break;
        case 'paste': if (this.clipboardHistory.length > 0) { this.insertLogic(this.clipboardHistory[0]); } else if (this.clipboard) { this.insertLogic(this.clipboard); } break;
        case 'clear': this.clear(); break;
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

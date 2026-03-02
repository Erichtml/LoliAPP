import __$_require_bridge__ from 'bridge';

//
//
//
//
//
//
//
//
//
//
//
//
//
//
//
//
//
//
//
//
//
//
//
//
//
//
//
//
//
//
//
//
//
//
//
//
//
//
//
//
//
//
//
//
//
//
//
//
//
//
//
//
//
//
//
//
//
//
//
//
//
//
//
//
//
//
//
//
//
//
//
//
//
//
//
//
//
//
//
//
//
//
//
//
//
//
//
//
//
//
//
//
//
//
//
//
//
//
//
//
//
//
//
//
//
//
//
//
//
//
//
//
//
//
//
//
//
//
//
//
//
//
//
//
//
//
//
//
//
//
//
//
//
//
//
//
//
//
//
//
//
//
//
//
//
//
//
//
//
//
//
//
//
//
//
//
//
//
//
//
//
//
//
//
//
//
//
//
//
//
//
//
//
//
//
//
//
//
//
//
//
//
//
//
//
//
//
//
//
//
//
//
//
//
//
//
//
//
//
//
//
//
//
//
//
//
//
//
//
//
//
//
//
//
//

var script = {
  name: 'UltraWideKeyboardReal',
  
  // 【新增】接收页面参数
  props: {
    pageData: {
      type: Object,
      default: () => ({})
    }
  },
  
  data() {
    return {
      content: "",  // 改为空，由 mounted 初始化
      cursorIdx: 0,
      clipboard: "",

      // --- 桥接与输入法状态 ---
      spell: null,        // C++ Spell 实例
      bridgeReady: false,
      
      selectionActive: false,
      selectionAnchor: -1,

      currentLayout: 'en', // 默认布局
      
      // --- 拼音相关 ---
      pinyinBuffer: "",   // 拼音(cn)或数字(9键)缓存
      candidateList: [],  // 【修改】改为 data 属性，存储 C++ 返回的结果

      // --- UI 配置 (保持不变) ---
      tabs: [
        { id: 'en', name: '英' },
        { id: 'cn', name: '中' },
        { id: '9', name: '九' },
        { id: 'num', name: '数' },
        { id: 'sym', name: '符' },
        { id: 'edit', name: '编' }
      ],

      isShifted: false,
      isFilterOn: false,
      isSymEn: false,

      // --- 键位数据 (保持不变) ---
      keysRow1: ['q','w','e','r','t','y','u','i','o','p'],
      keysRow2: ['a','s','d','f','g','h','j','k','l'],
      keysRow3: ['z','x','c','v','b','n','m'],

      t9AllKeys: [
        {char: 'a', num: '2', main: 'ABC'}, {char: 'd', num: '3', main: 'DEF'},
        {char: 'g', num: '4', main: 'GHI'}, {char: 'j', num: '5', main: 'JKL'},
        {char: 'm', num: '6', main: 'MNO'}, {char: 'p', num: '7', main: 'PQRS'},
        {char: 't', num: '8', main: 'TUV'}, {char: 'w', num: '9', main: 'WXYZ'}
      ],

      cnSyms: ["，","。","？","！","…","：","、","“","”","~","（","）","《","》","@"],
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
      ]
    };
  },
  
  computed: {
    // 【修改】直接返回 data 中的 candidateList
    candidates() {
      return this.candidateList;
    },

    renderItems() {
      const items = [];
      const content = this.content || "";
      const len = content.length;
      const cursorPos = Math.max(0, Math.min(len, this.cursorIdx));
      
      // 计算选区范围
      let selectStart = -1;
      let selectEnd = -1;
      if (this.selectionActive) {
        selectStart = Math.min(this.selectionAnchor, this.cursorIdx);
        selectEnd = Math.max(this.selectionAnchor, this.cursorIdx);
      }
      
      for (let i = 0; i < len; i++) {
        // 在光标位置插入光标对象
        if (i === cursorPos) {
          items.push({ type: 'cursor' });
        }
        
        // 添加字符对象
        const isSelect = this.selectionActive && i >= selectStart && i < selectEnd;
        items.push({
          type: 'char',
          char: content[i],
          isSelect: isSelect
        });
      }
      
      // 如果光标在末尾
      if (cursorPos >= len) {
        items.push({ type: 'cursor' });
      }
      
      return items;
    },
    
    // --- 保持原有的渲染逻辑 ---
    safeDisplayText() {
      const c = this.content || "";
      const len = c.length;
      if (this.selectionActive) {
        let start = this.selectionAnchor;
        let end = this.cursorIdx;
        if (start > end) { [start, end] = [end, start]; }
        start = Math.max(0, start);
        end = Math.min(len, end);
        return c.substring(0, start) + "【 " + c.substring(start, end) + " 】" + c.substring(end);
      }
      let idx = Math.max(0, Math.min(len, this.cursorIdx));
      return c.slice(0, idx) + "┃" + c.slice(idx);
    },
    
    selectionRange() {
      if (!this.selectionActive) return [this.cursorIdx, this.cursorIdx];
      const s = Math.min(this.selectionAnchor, this.cursorIdx);
      const e = Math.max(this.selectionAnchor, this.cursorIdx);
      return [s, e];
    },
    selectionLength() { const [s, e] = this.selectionRange; return e - s; },
    
    // UI Helpers
    t9KeysSlice1() { return this.t9AllKeys.slice(0, 2); },
    t9KeysSlice2() { return this.t9AllKeys.slice(2, 5); },
    t9KeysSlice3() { return this.t9AllKeys.slice(5, 8); },
    currentSymbolSet() { return this.isSymEn ? this.enSyms : this.cnSyms; },
    symRows() { const all = this.currentSymbolSet; return [all.slice(0, 5), all.slice(5, 10), all.slice(10, 15)]; },
  },

  mounted() {
    this.init();
    
    // 从 $page.loadOptions 获取参数
    if (this.$page && this.$page.loadOptions && this.$page.loadOptions.data) {
      this.content = this.$page.loadOptions.data;
    } else if (this.pageData && this.pageData.data) {
      this.content = this.pageData.data;
    }
    
    this.cursorIdx = this.content.length;
  },

  methods: {
    init() {
      try {
        let M = null;
        try { M = __$_require_bridge__; } catch(e){}
        if (!M && typeof bridge !== 'undefined') M = bridge;
        
        if (M) {
          this.spell = M.Spell || (M.default && M.default.Spell);
          
          if (this.spell) {
            this.spell.init();
            // 删除下面这段调试代码
            // if (this.spell.debug) {
            //   this.content = this.spell.debug();
            // }
            this.bridgeReady = true;
          } else {
            this.content = "找不到 Spell";
          }
        }
      } catch(e) {
        this.content = "Err: " + e.message;
      }
    },

    // --- 【核心修改】输入处理 ---
    handlePinyinInput(char) {
      if (this.selectionActive) this.exitSelectionMode();
      char = char.toLowerCase();

      // 1. 九键模式逻辑
      if (this.currentLayout === '9') {
        const digit = this.charToT9Digit(char);
        this.pinyinBuffer += digit;
        this.updateCandidates();
        return;
      }

      // 2. 全拼模式逻辑
      // 简单的元音/辅音过滤 (保留你之前的逻辑)
      if (this.isFilterOn) {
        if (this.pinyinBuffer.length > 0 && this.pinyinBuffer.slice(-1) === char) {
          if (!['a','e','i','o','u','n','g'].includes(char)) return;
        }
      }
      this.pinyinBuffer += char;
      this.updateCandidates();
    },

    // --- 【新增】调用 C++ 搜索 ---
    updateCandidates() {
      if (!this.spell || !this.pinyinBuffer) {
        this.candidateList = [];
        return;
      }

      if (this.currentLayout === '9') {
        // 调用 C++ T9 搜索
        this.candidateList = this.spell.searchT9(this.pinyinBuffer);
      } else {
        // 调用 C++ 全拼搜索
        this.candidateList = this.spell.search(this.pinyinBuffer);
      }
    },

    // --- 【新增】T9 字符映射辅助 ---
    charToT9Digit(c) {
      if (['a','b','c'].includes(c)) return '2';
      if (['d','e','f'].includes(c)) return '3';
      if (['g','h','i'].includes(c)) return '4';
      if (['j','k','l'].includes(c)) return '5';
      if (['m','n','o'].includes(c)) return '6';
      if (['p','q','r','s'].includes(c)) return '7';
      if (['t','u','v'].includes(c)) return '8';
      if (['w','x','y','z'].includes(c)) return '9';
      return '0';
    },

    // --- 输入法状态管理 ---
    handleCNBackspace() {
      if (this.pinyinBuffer.length > 0) {
        this.pinyinBuffer = this.pinyinBuffer.slice(0, -1);
        this.updateCandidates(); // 删除时也要更新候选词
      } else {
        this.deleteLogic();
      }
    },

    selectCandidate(word) {
      this.insertLogic(word);
      this.resetPinyinState();
    },

    resetPinyinState() {
      this.pinyinBuffer = "";
      this.candidateList = [];
    },

    // 【新增】候选词触摸选择（解决 scroller 吞掉 click 的问题）
    onCandidateTap(event, word) {
      // 使用 touchend 作为 click 的后备方案
      // 判断是否是轻触（非滑动），通过阻止默认行为来避免重复触发
      if (event && event.changedTouches && event.changedTouches.length > 0) {
        this.selectCandidate(word);
      }
    },

    // 【新增】中文模式空格键处理
    handleCNSpace() {
      if (this.pinyinBuffer.length > 0 && this.candidates.length > 0) {
        // 有拼音缓冲且有候选词时，选中第一个候选词
        this.selectCandidate(this.candidates[0]);
      } else {
        // 否则插入普通空格
        this.insert(' ');
      }
    },

    switchLayout(id) {
      this.currentLayout = id;
      this.resetPinyinState();
      this.exitSelectionMode(); 
    },

    // --- 以下保持原有的编辑逻辑不变 ---
    deleteLogic() {
      if (this.selectionActive && this.selectionLength > 0) {
        const [s, e] = this.selectionRange;
        this.content = this.content.slice(0, s) + this.content.slice(e);
        this.cursorIdx = s; 
        this.exitSelectionMode(); 
      } else {
        this.backspace();
      }
    },
    insertLogic(text) {
      if (!text) return;
      let startPos = this.cursorIdx;
      if (this.selectionActive && this.selectionLength > 0) {
        const [s, e] = this.selectionRange;
        this.content = this.content.slice(0, s) + this.content.slice(e);
        startPos = s; 
        this.exitSelectionMode(); 
      }
      this.content = this.content.slice(0, startPos) + text + this.content.slice(startPos);
      this.cursorIdx = startPos + text.length;
    },
    insert(char) { this.insertLogic(char); },
    backspace() {
      if (this.cursorIdx > 0) {
        this.content = this.content.slice(0, this.cursorIdx - 1) + this.content.slice(this.cursorIdx);
        this.cursorIdx--;
      }
    },
    clear() { this.content = ""; this.cursorIdx = 0; this.exitSelectionMode(); },
    getCase(char) { return this.isShifted ? char.toUpperCase() : char.toLowerCase(); },
    toggleShift() { this.isShifted = !this.isShifted; },
    toggleSelectionMode() {
      this.selectionActive = !this.selectionActive;
      this.selectionAnchor = this.selectionActive ? this.cursorIdx : -1;
    },
    exitSelectionMode() { this.selectionActive = false; this.selectionAnchor = -1; },
    moveCursor(direction) {
      const len = this.content.length;
      if (direction === 'left') { if (this.cursorIdx > 0) this.cursorIdx--; }
      else if (direction === 'right') { if (this.cursorIdx < len) this.cursorIdx++; }
      else if (direction === 'start') { this.cursorIdx = 0; }
      else if (direction === 'end') { this.cursorIdx = len; }
      else if (direction === 'up' || direction === 'down') {
         const jump = 30; 
         if (direction === 'up') this.cursorIdx = Math.max(0, this.cursorIdx - jump);
         else this.cursorIdx = Math.min(len, this.cursorIdx + jump);
      }
    },
    focusEnd() { this.cursorIdx = this.content.length; this.exitSelectionMode(); },
    toggleFilter() { this.isFilterOn = !this.isFilterOn; },
    toggleSymMode() { this.isSymEn = !this.isSymEn; },
    handleGenericInput(item) {
      if (item.type === 'back') this.deleteLogic();
      else if (item.type === 'enter') this.insertLogic('\n');
      else this.insertLogic(item.val);
    },
    handleEditAction(item) {
      switch(item.action) {
        case 'select': this.toggleSelectionMode(); break;
        case 'copy': 
          if (this.selectionActive) {
            const [s, e] = this.selectionRange;
            if(s!==e) this.clipboard = this.content.substring(s, e);
          } else { this.clipboard = this.content; }
          break;
        case 'paste': if(this.clipboard) this.insertLogic(this.clipboard); break;
        case 'clear': this.clear(); break;
        case 'up': this.moveCursor('up'); break;
        case 'down': this.moveCursor('down'); break;
        case 'left': this.moveCursor('left'); break;
        case 'right': this.moveCursor('right'); break;
        case 'enter': this.insertLogic('\n'); break;
        case 'start': this.moveCursor('start'); break;
        case 'end': this.moveCursor('end'); break;
        case 'backspace': this.deleteLogic(); break;
      }
    },

    confirmAndReturn() {
      if (this.$falcon && typeof this.$falcon.trigger === 'function') {
        // 先触发事件
        this.$falcon.trigger('tools/keyboard', { data: this.content });
        // 立即关闭页面，无延迟
        if (this.$page && typeof this.$page.finish === 'function') {
          this.$page.finish();
        }
      }
    },

    cancelAndReturn() {
      if (this.$page && typeof this.$page.finish === 'function') {
        this.$page.finish();
      }
    }
  }
};

var style_0 = { "_": {
  "wrapper": {
    "backgroundColor": "#121212",
    "width": "100%",
    "height": "100%",
    "flexDirection": "row",
    "borderWidth": "1px",
    "borderColor": "#333333"
  },
  "left-panel": {
    "width": "380px",
    "backgroundColor": "#0d0d0d",
    "borderRightWidth": "1px",
    "borderRightColor": "#2a2a2a",
    "flexDirection": "column"
  },
  "display-screen": {
    "flex": 1,
    "marginTop": "10px",
    "marginRight": "10px",
    "marginBottom": "10px",
    "marginLeft": "10px",
    "backgroundColor": "#000000",
    "borderWidth": "1px",
    "borderColor": "#333333",
    "borderRadius": "4px",
    "paddingTop": "8px",
    "paddingRight": "8px",
    "paddingBottom": "8px",
    "paddingLeft": "8px",
    "overflowY": "auto",
    "flexDirection": "row",
    "flexWrap": "wrap",
    "alignContent": "flex-start"
  },
  "char-box": {
    "height": "22px",
    "alignItems": "center",
    "justifyContent": "center",
    "minWidth": "1px"
  },
  "char-text": {
    "color": "#e0e0e0",
    "fontSize": "16px",
    "fontFamily": "monospace"
  },
  "bg-select": {
    "backgroundColor": "#0056b3"
  },
  "text-white": {
    "color": "#ffffff"
  },
  "cursor-caret": {
    "width": "2px",
    "height": "18px",
    "backgroundColor": "#00aaff",
    "marginLeft": 0,
    "marginRight": 0
  },
  "nav-toolbar": {
    "height": "50px",
    "backgroundColor": "#1a1a1a",
    "borderTopWidth": "1px",
    "borderTopColor": "#333333",
    "flexDirection": "row",
    "paddingTop": "4px",
    "paddingRight": "4px",
    "paddingBottom": "4px",
    "paddingLeft": "4px"
  },
  "nav-btn": {
    "flex": 1,
    "backgroundColor": "#252525",
    "marginTop": "2px",
    "marginRight": "2px",
    "marginBottom": "2px",
    "marginLeft": "2px",
    "borderWidth": "1px",
    "borderColor": "#333333",
    "borderRadius": "4px",
    "justifyContent": "center",
    "alignItems": "center"
  },
  "nav-icon": {
    "color": "#aaaaaa",
    "fontSize": "14px"
  },
  "keyboard-panel": {
    "flex": 1,
    "backgroundColor": "#1e1e1e",
    "flexDirection": "column"
  },
  "top-bar-container": {
    "height": "40px",
    "backgroundColor": "#252525",
    "borderBottomWidth": "1px",
    "borderBottomColor": "#333333",
    "flexDirection": "row",
    "position": "relative"
  },
  "tabs": {
    "flex": 1,
    "flexDirection": "row"
  },
  "tab-item": {
    "flex": 1,
    "justifyContent": "center",
    "alignItems": "center",
    "backgroundColor": "#222222",
    "borderRightWidth": "1px",
    "borderRightColor": "#2f2f2f"
  },
  "tab-active": {
    "backgroundColor": "#333333",
    "borderBottomWidth": "2px",
    "borderBottomColor": "#007bff"
  },
  "tab-text": {
    "color": "#888888",
    "fontSize": "16px"
  },
  "tab-text-active": {
    "color": "#ffffff",
    "fontWeight": "bold"
  },
  "candidate-box": {
    "position": "absolute",
    "top": 0,
    "left": 0,
    "right": 0,
    "bottom": 0,
    "backgroundColor": "#2d2d2d",
    "flexDirection": "row",
    "alignItems": "center",
    "zIndex": 100
  },
  "pinyin-preview": {
    "paddingLeft": "10px",
    "paddingRight": "10px",
    "backgroundColor": "#f0f0f0",
    "height": "100%",
    "justifyContent": "center",
    "borderRightWidth": "1px",
    "borderRightColor": "#cccccc"
  },
  "pinyin-text": {
    "color": "#000000",
    "fontWeight": "bold",
    "fontSize": "16px"
  },
  "candidate-scroll": {
    "flex": 1,
    "flexDirection": "row",
    "overflow": "hidden",
    "alignItems": "center",
    "paddingLeft": "5px",
    "height": "100%"
  },
  "candidate-word": {
    "paddingTop": "5px",
    "paddingRight": "14px",
    "paddingBottom": "5px",
    "paddingLeft": "14px",
    "backgroundColor": "#3e3e3e",
    "borderRadius": "4px",
    "marginRight": "8px",
    "borderWidth": "1px",
    "borderColor": "#4d4d4d",
    "justifyContent": "center",
    "alignItems": "center"
  },
  "candidate-text": {
    "color": "#ffffff",
    "fontSize": "16px"
  },
  "close-candidate": {
    "width": "40px",
    "justifyContent": "center",
    "alignItems": "center",
    "backgroundColor": "#2a2a2a",
    "borderLeftWidth": "1px",
    "borderLeftColor": "#333333",
    "height": "100%"
  },
  "close-icon": {
    "color": "#aaaaaa",
    "fontSize": "20px"
  },
  "keys-container": {
    "flex": 1,
    "paddingTop": "4px",
    "paddingRight": "4px",
    "paddingBottom": "4px",
    "paddingLeft": "4px",
    "flexDirection": "column"
  },
  "keys-area": {
    "flex": 1,
    "flexDirection": "column"
  },
  "flex-row": {
    "flex": 1,
    "flexDirection": "row",
    "marginBottom": "2px"
  },
  "row-padded": {
    "paddingLeft": "15px",
    "paddingRight": "15px"
  },
  "key-inner": {
    "flex": 1,
    "backgroundColor": "#333333",
    "borderRadius": "4px",
    "borderWidth": "1px",
    "borderColor": "#333333",
    "justifyContent": "center",
    "alignItems": "center"
  },
  "key-wrapper": {
    "paddingTop": "1px",
    "paddingRight": "1px",
    "paddingBottom": "1px",
    "paddingLeft": "1px",
    "flex": 1,
    "flexDirection": "column"
  },
  "w-33": {
    "flex": 1
  },
  "w-20": {
    "flex": 1
  },
  "w-25": {
    "flex": 1
  },
  "toggle-active": {
    "backgroundColor": "#007bff"
  },
  "special": {
    "backgroundColor": "#262626"
  },
  "special-dark": {
    "backgroundColor": "#383838"
  },
  "action": {
    "backgroundColor": "#0056b3"
  },
  "key-space": {
    "flex": 4,
    "backgroundColor": "#333333",
    "borderRadius": "4px",
    "marginLeft": "2px",
    "marginRight": "2px",
    "justifyContent": "center",
    "alignItems": "center"
  },
  "key-text": {
    "color": "#cccccc",
    "fontSize": "18px"
  },
  "special-text": {
    "color": "#999999",
    "fontSize": "14px"
  },
  "action-text": {
    "color": "#ffffff",
    "fontSize": "16px"
  },
  "small-text": {
    "color": "#aaaaaa",
    "fontSize": "14px"
  },
  "t9-key": {
    "flexDirection": "column"
  },
  "t9-main": {
    "fontSize": "16px",
    "color": "#dddddd",
    "fontWeight": "bold"
  },
  "t9-sub": {
    "fontSize": "10px",
    "color": "#666666",
    "marginBottom": "-2px"
  },
  "edit-key": {
    "backgroundColor": "#2b2b2b",
    "borderWidth": "1px",
    "borderColor": "#3a3a3a"
  },
  "edit-highlight": {
    "backgroundColor": "#383838"
  },
  "action-bar": {
    "height": "44px",
    "flexDirection": "row",
    "alignItems": "center",
    "justifyContent": "space-between",
    "paddingLeft": "10px",
    "paddingRight": "10px",
    "backgroundColor": "#1a1a1a",
    "borderBottomWidth": "1px",
    "borderBottomColor": "#333333"
  },
  "action-bar-spacer": {
    "flex": 1
  },
  "action-btn-cancel": {
    "paddingLeft": "16px",
    "paddingRight": "16px",
    "paddingTop": "8px",
    "paddingBottom": "8px",
    "borderRadius": "6px",
    "justifyContent": "center",
    "alignItems": "center",
    "backgroundColor": "#333333"
  },
  "action-btn-confirm": {
    "paddingLeft": "16px",
    "paddingRight": "16px",
    "paddingTop": "8px",
    "paddingBottom": "8px",
    "borderRadius": "6px",
    "justifyContent": "center",
    "alignItems": "center",
    "backgroundColor": "#007bff"
  },
  "action-btn-text": {
    "fontSize": "16px",
    "color": "#ffffff"
  },
  "cancel-text": {
    "color": "#aaaaaa"
  },
  "confirm-text": {
    "color": "#ffffff",
    "fontWeight": "bold"
  },
  "candidate-inner": {
    "flexDirection": "row",
    "alignItems": "center",
    "paddingLeft": "5px",
    "paddingRight": "5px",
    "height": "100%"
  }
} };

var render = function (){
var _vm=this;var _h=_vm.$createElement;var _c=_vm._self._c||_h;
  return _c('div', {
    staticClass: ["wrapper"]
  }, [_c('div', {
    staticClass: ["left-panel"]
  }, [_c('div', {
    staticClass: ["action-bar"]
  }, [_c('div', {
    staticClass: ["action-btn-cancel"],
    on: {
      "click": _vm.cancelAndReturn
    }
  }, [_c('text', {
    staticClass: ["action-btn-text", "cancel-text"]
  }, [_vm._v("取消")])]), _c('div', {
    staticClass: ["action-bar-spacer"]
  }), _c('div', {
    staticClass: ["action-btn-confirm"],
    on: {
      "click": _vm.confirmAndReturn
    }
  }, [_c('text', {
    staticClass: ["action-btn-text", "confirm-text"]
  }, [_vm._v("确认")])])]), _c('div', {
    staticClass: ["display-screen"],
    on: {
      "click": _vm.focusEnd
    }
  }, _vm._l((_vm.renderItems), function(item, index) {
    return _c('div', {
      key: index,
      staticClass: ["char-box"],
      class: [item.isSelect ? 'bg-select' : '']
    }, [(item.type === 'cursor') ? _c('div', {
      staticClass: ["cursor-caret"]
    }) : _c('text', {
      staticClass: ["char-text"],
      class: [item.isSelect ? 'text-white' : '']
    }, [_vm._v(_vm._s(item.char))])])
  }), 0), _c('div', {
    staticClass: ["nav-toolbar"]
  }, [_c('div', {
    staticClass: ["nav-btn"],
    on: {
      "click": function($event) {
        return _vm.moveCursor('start')
      }
    }
  }, [_c('text', {
    staticClass: ["nav-icon"]
  }, [_vm._v("|<")])]), _c('div', {
    staticClass: ["nav-btn"],
    on: {
      "click": function($event) {
        return _vm.moveCursor('left')
      }
    }
  }, [_c('text', {
    staticClass: ["nav-icon"]
  }, [_vm._v("<")])]), _c('div', {
    staticClass: ["nav-btn"],
    on: {
      "click": function($event) {
        return _vm.moveCursor('right')
      }
    }
  }, [_c('text', {
    staticClass: ["nav-icon"]
  }, [_vm._v(">")])]), _c('div', {
    staticClass: ["nav-btn"],
    on: {
      "click": function($event) {
        return _vm.moveCursor('end')
      }
    }
  }, [_c('text', {
    staticClass: ["nav-icon"]
  }, [_vm._v(">|")])])])]), _c('div', {
    staticClass: ["keyboard-panel"]
  }, [_c('div', {
    staticClass: ["top-bar-container"]
  }, [_c('div', {
    staticClass: ["tabs"]
  }, _vm._l((_vm.tabs), function(tab) {
    return _c('div', {
      key: tab.id,
      staticClass: ["tab-item"],
      class: [_vm.currentLayout === tab.id ? 'tab-active' : ''],
      on: {
        "click": function($event) {
          return _vm.switchLayout(tab.id)
        }
      }
    }, [_c('text', {
      staticClass: ["tab-text"],
      class: [_vm.currentLayout === tab.id ? 'tab-text-active' : '']
    }, [_vm._v(_vm._s(tab.name))])])
  }), 0), (_vm.pinyinBuffer.length > 0) ? _c('div', {
    staticClass: ["candidate-box"]
  }, [_c('div', {
    staticClass: ["pinyin-preview"]
  }, [_c('text', {
    staticClass: ["pinyin-text"]
  }, [_vm._v(_vm._s(_vm.pinyinBuffer))])]), _c('scroller', {
    staticClass: ["candidate-scroll"],
    attrs: {
      "scrollDirection": "horizontal",
      "showScrollbar": "false"
    }
  }, [_c('div', {
    staticClass: ["candidate-inner"]
  }, _vm._l((_vm.candidates), function(word, index) {
    return _c('div', {
      key: index,
      staticClass: ["candidate-word"],
      on: {
        "touchend": function($event) {
          return _vm.onCandidateTap($event, word)
        }
      }
    }, [_c('text', {
      staticClass: ["candidate-text"]
    }, [_vm._v(_vm._s(word))])])
  }), 0)]), _c('div', {
    staticClass: ["close-candidate"],
    on: {
      "click": _vm.resetPinyinState
    }
  }, [_c('text', {
    staticClass: ["close-icon"]
  }, [_vm._v("×")])])]) : _vm._e()]), _c('div', {
    staticClass: ["keys-container"]
  }, [(_vm.currentLayout === 'en') ? _c('div', {
    staticClass: ["keys-area"]
  }, [_c('div', {
    staticClass: ["flex-row"]
  }, _vm._l((_vm.keysRow1), function(char) {
    return _c('div', {
      key: char,
      staticClass: ["key"],
      on: {
        "click": function($event) {
          _vm.insert(_vm.getCase(char));
        }
      }
    }, [_c('text', {
      staticClass: ["key-text"]
    }, [_vm._v(_vm._s(_vm.getCase(char)))])])
  }), 0), _c('div', {
    staticClass: ["flex-row", "row-padded"]
  }, _vm._l((_vm.keysRow2), function(char) {
    return _c('div', {
      key: char,
      staticClass: ["key"],
      on: {
        "click": function($event) {
          _vm.insert(_vm.getCase(char));
        }
      }
    }, [_c('text', {
      staticClass: ["key-text"]
    }, [_vm._v(_vm._s(_vm.getCase(char)))])])
  }), 0), _c('div', {
    staticClass: ["flex-row"]
  }, [_c('div', {
    staticClass: ["key", "special"],
    on: {
      "click": function($event) {
        return _vm.insert('    ')
      }
    }
  }, [_c('text', {
    staticClass: ["special-text"]
  }, [_vm._v("Tab")])]), _vm._l((_vm.keysRow3), function(char) {
    return _c('div', {
      key: char,
      staticClass: ["key"],
      on: {
        "click": function($event) {
          _vm.insert(_vm.getCase(char));
        }
      }
    }, [_c('text', {
      staticClass: ["key-text"]
    }, [_vm._v(_vm._s(_vm.getCase(char)))])])
  }), _c('div', {
    staticClass: ["key", "special"],
    on: {
      "click": _vm.backspace
    }
  }, [_c('text', {
    staticClass: ["special-text"]
  }, [_vm._v("DEL")])])], 2), _c('div', {
    staticClass: ["flex-row"]
  }, [_c('div', {
    staticClass: ["key", "special"],
    class: [_vm.isShifted ? 'toggle-active' : ''],
    on: {
      "click": _vm.toggleShift
    }
  }, [_c('text', {
    staticClass: ["special-text"],
    class: [_vm.isShifted ? 'text-white' : '']
  }, [_vm._v("Shift")])]), _c('div', {
    staticClass: ["key-space"],
    on: {
      "click": function($event) {
        return _vm.insert(' ')
      }
    }
  }, [_c('text', {
    staticClass: ["special-text"]
  }, [_vm._v("Space")])]), _c('div', {
    staticClass: ["key", "special"],
    on: {
      "click": function($event) {
        return _vm.insert('.')
      }
    }
  }, [_c('text', {
    staticClass: ["key-text"]
  }, [_vm._v(".")])]), _c('div', {
    staticClass: ["key", "action"],
    on: {
      "click": function($event) {
        return _vm.insert('\n')
      }
    }
  }, [_c('text', {
    staticClass: ["action-text"]
  }, [_vm._v("Enter")])])])]) : _vm._e(), (_vm.currentLayout === 'cn') ? _c('div', {
    staticClass: ["keys-area"]
  }, [_c('div', {
    staticClass: ["flex-row"]
  }, _vm._l((_vm.keysRow1), function(char) {
    return _c('div', {
      key: char,
      staticClass: ["key", "cn-key"],
      on: {
        "click": function($event) {
          return _vm.handlePinyinInput(char)
        }
      }
    }, [_c('text', {
      staticClass: ["key-text"]
    }, [_vm._v(_vm._s(char))])])
  }), 0), _c('div', {
    staticClass: ["flex-row", "row-padded"]
  }, _vm._l((_vm.keysRow2), function(char) {
    return _c('div', {
      key: char,
      staticClass: ["key", "cn-key"],
      on: {
        "click": function($event) {
          return _vm.handlePinyinInput(char)
        }
      }
    }, [_c('text', {
      staticClass: ["key-text"]
    }, [_vm._v(_vm._s(char))])])
  }), 0), _c('div', {
    staticClass: ["flex-row"]
  }, [_c('div', {
    staticClass: ["key", "special"],
    class: [_vm.isFilterOn ? 'toggle-active' : ''],
    on: {
      "click": _vm.toggleFilter
    }
  }, [_c('text', {
    staticClass: ["special-text"],
    class: [_vm.isFilterOn ? 'text-white' : '']
  }, [_vm._v("Filter")])]), _vm._l((_vm.keysRow3), function(char) {
    return _c('div', {
      key: char,
      staticClass: ["key", "cn-key"],
      on: {
        "click": function($event) {
          return _vm.handlePinyinInput(char)
        }
      }
    }, [_c('text', {
      staticClass: ["key-text"]
    }, [_vm._v(_vm._s(char))])])
  }), _c('div', {
    staticClass: ["key", "special"],
    on: {
      "click": _vm.handleCNBackspace
    }
  }, [_c('text', {
    staticClass: ["special-text"]
  }, [_vm._v("DEL")])])], 2), _c('div', {
    staticClass: ["flex-row"]
  }, [_c('div', {
    staticClass: ["key", "special"],
    on: {
      "click": function($event) {
        return _vm.insert(',')
      }
    }
  }, [_c('text', {
    staticClass: ["key-text"]
  }, [_vm._v(",")])]), _c('div', {
    staticClass: ["key-space"],
    on: {
      "click": _vm.handleCNSpace
    }
  }, [_c('text', {
    staticClass: ["special-text"]
  }, [_vm._v("拼音/Space")])]), _c('div', {
    staticClass: ["key", "special"],
    on: {
      "click": function($event) {
        return _vm.insert('。')
      }
    }
  }, [_c('text', {
    staticClass: ["key-text"]
  }, [_vm._v("。")])]), _c('div', {
    staticClass: ["key", "action"],
    on: {
      "click": function($event) {
        return _vm.insert('\n')
      }
    }
  }, [_c('text', {
    staticClass: ["action-text"]
  }, [_vm._v("换行")])])])]) : _vm._e(), (_vm.currentLayout === '9') ? _c('div', {
    staticClass: ["keys-area"]
  }, [_c('div', {
    staticClass: ["flex-row"]
  }, [_c('div', {
    staticClass: ["key-wrapper", "w-33"]
  }, [_c('div', {
    staticClass: ["key", "special-dark"],
    on: {
      "click": _vm.handleCNBackspace
    }
  }, [_c('text', {
    staticClass: ["special-text"]
  }, [_vm._v("DEL")])])]), _vm._l((_vm.t9KeysSlice1), function(k, i) {
    return _c('div', {
      key: i,
      staticClass: ["key-wrapper", "w-33"]
    }, [_c('div', {
      staticClass: ["key", "t9-key"],
      on: {
        "click": function($event) {
          return _vm.handlePinyinInput(k.char)
        }
      }
    }, [_c('text', {
      staticClass: ["t9-sub"]
    }, [_vm._v(_vm._s(k.num))]), _c('text', {
      staticClass: ["t9-main"]
    }, [_vm._v(_vm._s(k.main))])])])
  })], 2), _c('div', {
    staticClass: ["flex-row"]
  }, _vm._l((_vm.t9KeysSlice2), function(k, i) {
    return _c('div', {
      key: i,
      staticClass: ["key-wrapper", "w-33"]
    }, [_c('div', {
      staticClass: ["key", "t9-key"],
      on: {
        "click": function($event) {
          return _vm.handlePinyinInput(k.char)
        }
      }
    }, [_c('text', {
      staticClass: ["t9-sub"]
    }, [_vm._v(_vm._s(k.num))]), _c('text', {
      staticClass: ["t9-main"]
    }, [_vm._v(_vm._s(k.main))])])])
  }), 0), _c('div', {
    staticClass: ["flex-row"]
  }, _vm._l((_vm.t9KeysSlice3), function(k, i) {
    return _c('div', {
      key: i,
      staticClass: ["key-wrapper", "w-33"]
    }, [_c('div', {
      staticClass: ["key", "t9-key"],
      on: {
        "click": function($event) {
          return _vm.handlePinyinInput(k.char)
        }
      }
    }, [_c('text', {
      staticClass: ["t9-sub"]
    }, [_vm._v(_vm._s(k.num))]), _c('text', {
      staticClass: ["t9-main"]
    }, [_vm._v(_vm._s(k.main))])])])
  }), 0)]) : _vm._e(), (_vm.currentLayout === 'num') ? _c('div', {
    staticClass: ["keys-area"]
  }, _vm._l((_vm.numPadRows), function(row, rIndex) {
    return _c('div', {
      key: rIndex,
      staticClass: ["flex-row"]
    }, _vm._l((row), function(item, cIndex) {
      return _c('div', {
        key: cIndex,
        staticClass: ["key-wrapper", "w-20"]
      }, [_c('div', {
        staticClass: ["key"],
        class: [item.cls || ''],
        on: {
          "click": function($event) {
            return _vm.handleGenericInput(item)
          }
        }
      }, [_c('text', {
        class: [item.cls === 'action' ? 'action-text' : (item.cls === 'special' ? 'special-text' : 'key-text')]
      }, [_vm._v(_vm._s(item.label))])])])
    }), 0)
  }), 0) : _vm._e(), (_vm.currentLayout === 'sym') ? _c('div', {
    staticClass: ["keys-area"]
  }, [_vm._l((_vm.symRows), function(row, rIndex) {
    return _c('div', {
      key: rIndex,
      staticClass: ["flex-row"]
    }, _vm._l((row), function(sym, cIndex) {
      return _c('div', {
        key: cIndex,
        staticClass: ["key-wrapper", "w-20"]
      }, [_c('div', {
        staticClass: ["key"],
        on: {
          "click": function($event) {
            return _vm.insert(sym)
          }
        }
      }, [_c('text', {
        staticClass: ["key-text"]
      }, [_vm._v(_vm._s(sym))])])])
    }), 0)
  }), _c('div', {
    staticClass: ["flex-row"]
  }, [_c('div', {
    staticClass: ["key-wrapper", "w-20"]
  }, [_c('div', {
    staticClass: ["key", "special"],
    class: [_vm.isSymEn ? 'toggle-active' : ''],
    on: {
      "click": _vm.toggleSymMode
    }
  }, [_c('text', {
    staticClass: ["special-text"],
    class: [_vm.isSymEn ? 'text-white' : '']
  }, [_vm._v("中/英")])])]), _c('div', {
    staticClass: ["key-wrapper", "w-20"]
  }, [_c('div', {
    staticClass: ["key"],
    on: {
      "click": function($event) {
        return _vm.insert('#')
      }
    }
  }, [_c('text', {
    staticClass: ["key-text"]
  }, [_vm._v("#")])])]), _c('div', {
    staticClass: ["key-wrapper", "w-20"]
  }, [_c('div', {
    staticClass: ["key"],
    on: {
      "click": function($event) {
        return _vm.insert('&')
      }
    }
  }, [_c('text', {
    staticClass: ["key-text"]
  }, [_vm._v("&")])])]), _c('div', {
    staticClass: ["key-wrapper", "w-20"]
  }, [_c('div', {
    staticClass: ["key", "special"],
    on: {
      "click": _vm.backspace
    }
  }, [_c('text', {
    staticClass: ["special-text"]
  }, [_vm._v("DEL")])])]), _c('div', {
    staticClass: ["key-wrapper", "w-20"]
  }, [_c('div', {
    staticClass: ["key", "action"],
    on: {
      "click": function($event) {
        return _vm.insert('\n')
      }
    }
  }, [_c('text', {
    staticClass: ["action-text"]
  }, [_vm._v("Enter")])])])])], 2) : _vm._e(), (_vm.currentLayout === 'edit') ? _c('div', {
    staticClass: ["keys-area"]
  }, _vm._l((_vm.editRows), function(row, rIndex) {
    return _c('div', {
      key: rIndex,
      staticClass: ["flex-row"]
    }, _vm._l((row), function(item, cIndex) {
      return _c('div', {
        key: cIndex,
        staticClass: ["key-wrapper", "w-25"]
      }, [_c('div', {
        staticClass: ["key", "edit-key"],
        class: [
          item.highlight ? 'edit-highlight' : '',
          (item.action === 'select' && _vm.selectionActive) ? 'toggle-active' : ''
        ],
        on: {
          "click": function($event) {
            return _vm.handleEditAction(item)
          }
        }
      }, [_c('text', {
        staticClass: ["small-text"],
        class: [
          item.highlight ? 'text-white' : '',
          (item.action === 'select' && _vm.selectionActive) ? 'text-white' : ''
        ]
      }, [_vm._v(_vm._s(item.label))])])])
    }), 0)
  }), 0) : _vm._e()])])])
};

var staticRenderFns=[];
render._withStripped = true;
  
const __file = 'src/pages/tools/keyboard.vue';
const _scopeId = 'data-v-7fa6cf9f';

const _exports = script;

_exports.render = render;
_exports.staticRenderFns = staticRenderFns;
_exports._compiled = true;
_exports._scopeId = _scopeId;
_exports.themes = {};
_exports.style = Object.assign({}, style_0['_']);
_exports.__file = __file;

export { _exports as default };

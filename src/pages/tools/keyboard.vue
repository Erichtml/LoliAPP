<template>
  <div class="wrapper">
    <!-- 左侧：显示与导航区 -->
    <div class="left-panel">
      <!-- 顶部操作栏 -->
      <div class="action-bar">
        <div class="action-btn-cancel" @click="cancelAndReturn">
          <text class="action-btn-text cancel-text">取消</text>
        </div>
        <div class="action-bar-spacer"></div>
        <div class="action-btn-confirm" @click="confirmAndReturn">
          <text class="action-btn-text confirm-text">确认</text>
        </div>
      </div>

      <div class="display-screen" @click="focusEnd">
         <!-- ...existing code... -->
         <div 
           v-for="(item, index) in renderItems" 
           :key="index"
           class="char-box"
           :class="[item.isSelect ? 'bg-select' : '']"
         >
           <div v-if="item.type === 'cursor'" class="cursor-caret"></div>
           <text v-else class="char-text" :class="[item.isSelect ? 'text-white' : '']">{{ item.char }}</text>
         </div>
      </div>
      
      <!-- ...existing code... -->
      <div class="nav-toolbar">
        <div class="nav-btn" @click="moveCursor('start')"><text class="nav-icon">|&lt;</text></div>
        <div class="nav-btn" @click="moveCursor('left')"><text class="nav-icon">&lt;</text></div>
        <div class="nav-btn" @click="moveCursor('right')"><text class="nav-icon">&gt;</text></div>
        <div class="nav-btn" @click="moveCursor('end')"><text class="nav-icon">&gt;|</text></div>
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

        <!-- 候选词遮罩 — 使用 scroller 实现滑动 -->
        <div class="candidate-box" v-if="pinyinBuffer.length > 0">
          <div class="pinyin-preview">
            <text class="pinyin-text">{{ pinyinBuffer }}</text>
          </div>
          <scroller class="candidate-scroll" scroll-direction="horizontal" show-scrollbar="false">
            <div class="candidate-inner">
              <div 
                  v-for="(word, index) in candidates" 
                  :key="index"
                  class="candidate-word"
                  @touchend="onCandidateTap($event, word)"
                >
                <text class="candidate-text">{{ word }}</text>
              </div>
            </div>
          </scroller>
          <div class="close-candidate" @click="resetPinyinState">
            <text class="close-icon">×</text>
          </div>
        </div>
      </div>

      <!-- ...existing code... -->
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
            <div class="key-space" @click="insert(' ')"><text class="special-text">Space</text></div>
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
            <div class="key special" @click="insert(',')"><text class="key-text">,</text></div>
            <div class="key-space" @click="handleCNSpace"><text class="special-text">拼音/Space</text></div>
            <div class="key special" @click="insert('。')"><text class="key-text">。</text></div>
            <div class="key action" @click="insert('\n')"><text class="action-text">换行</text></div>
          </div>
        </div>

        <div class="keys-area" v-if="currentLayout === '9'">
          <div class="flex-row">
             <div class="key-wrapper w-33">
                <div class="key special-dark" @click="handleCNBackspace"><text class="special-text">DEL</text></div>
             </div>
             <div class="key-wrapper w-33" v-for="(k, i) in t9KeysSlice1" :key="i">
                <div class="key t9-key" @click="handlePinyinInput(k.char)">
                  <text class="t9-sub">{{ k.num }}</text><text class="t9-main">{{ k.main }}</text>
                </div>
             </div>
          </div>
          <div class="flex-row">
             <div class="key-wrapper w-33" v-for="(k, i) in t9KeysSlice2" :key="i">
                <div class="key t9-key" @click="handlePinyinInput(k.char)">
                  <text class="t9-sub">{{ k.num }}</text><text class="t9-main">{{ k.main }}</text>
                </div>
             </div>
          </div>
          <div class="flex-row">
             <div class="key-wrapper w-33" v-for="(k, i) in t9KeysSlice3" :key="i">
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
      
      </div>
    </div>
  </div>
</template>
<script>
export default {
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
        try { M = require('bridge'); } catch(e){}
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
}
</script>

<style scoped>
/* 容器 */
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

/* 屏幕区域 */
.display-screen {
  flex: 1;
  margin: 10px;
  background-color: #000000;
  border-width: 1px;
  border-color: #333333;
  border-radius: 4px;
  padding: 8px;
  overflow-y: auto; 
  /* 关键：启用 Flex Wrap 让字符自动换行 */
  flex-direction: row;
  flex-wrap: wrap;
  align-content: flex-start; 
}

/* 单个字符容器：高度固定，背景色可变 */
.char-box {
  height: 22px;
  align-items: center;
  justify-content: center;
  /* 防止字符宽度塌缩（如空格） */
  min-width: 1px;
}

.char-text {
  color: #e0e0e0;
  font-size: 16px;
  font-family: monospace;
}

/* 选区背景色 */
.bg-select {
  background-color: #0056b3;
}
.text-white {
  color: #ffffff;
}

/* 2px 细光标 */
.cursor-caret {
  width: 2px;
  height: 18px;
  background-color: #00aaff;
  margin-left: 0;
  margin-right: 0;
}

/* 键盘部分 CSS 保持不变 */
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
.candidate-word { padding: 5px 10px; background-color: #3e3e3e; border-radius: 4px; margin-right: 5px; border-width: 1px; border-color: #4d4d4d; }
.candidate-text { color: #ffffff; font-size: 16px; }
.close-candidate { width: 40px; justify-content: center; align-items: center; background-color: #2a2a2a; border-left-width: 1px; border-left-color: #333333; height: 100%; }
.close-icon { color: #aaaaaa; font-size: 20px; }
.keys-container { flex: 1; padding: 4px; flex-direction: column; }
.keys-area { flex: 1; flex-direction: column; }
.flex-row { flex: 1; flex-direction: row; margin-bottom: 2px; }
.row-padded { padding-left: 15px; padding-right: 15px; }
.key-inner { flex: 1; background-color: #333333; border-radius: 4px; border-width: 1px; border-color: #333333; justify-content: center; align-items: center; }
.key-wrapper { padding: 1px; flex: 1; flex-direction: column; }
.w-33 { flex: 1; } .w-20 { flex: 1; } .w-25 { flex: 1; }
.toggle-active { background-color: #007bff; }
.special { background-color: #262626; }
.special-dark { background-color: #383838; }
.action { background-color: #0056b3; }
.key-space { flex: 4; background-color: #333333; border-radius: 4px; margin-left: 2px; margin-right: 2px; justify-content: center; align-items: center; }
.key-text { color: #cccccc; font-size: 18px; }
.special-text { color: #999999; font-size: 14px; }
.action-text { color: #ffffff; font-size: 16px; }
.text-white { color: #ffffff; }
.small-text { color: #aaa; font-size: 14px; }
.t9-key { flex-direction: column; }
.t9-main { font-size: 16px; color: #dddddd; font-weight: bold; }
.t9-sub { font-size: 10px; color: #666666; margin-bottom: -2px; }
.edit-key { background-color: #2b2b2b; border-width: 1px; border-color: #3a3a3a; }
.edit-highlight { background-color: #383838; }

/* ===== 顶部操作栏样式（新增） ===== */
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

.action-bar-spacer {
  flex: 1;
}

.action-btn-cancel {
  padding-left: 16px;
  padding-right: 16px;
  padding-top: 8px;
  padding-bottom: 8px;
  border-radius: 6px;
  justify-content: center;
  align-items: center;
  background-color: #333333;
}

.action-btn-confirm {
  padding-left: 16px;
  padding-right: 16px;
  padding-top: 8px;
  padding-bottom: 8px;
  border-radius: 6px;
  justify-content: center;
  align-items: center;
  background-color: #007bff;
}

.action-btn-text {
  font-size: 16px;
  color: #ffffff;
}

.cancel-text {
  color: #aaaaaa;
}

.confirm-text {
  color: #ffffff;
  font-weight: bold;
}

/* ===== 候选词滑动修复（修改） ===== */
.candidate-scroll {
  flex: 1;
  height: 100%;
}

.candidate-inner {
  flex-direction: row;
  align-items: center;
  padding-left: 5px;
  padding-right: 5px;
  height: 100%;
}

.candidate-word {
  padding-top: 5px;
  padding-bottom: 5px;
  padding-left: 14px;
  padding-right: 14px;
  background-color: #3e3e3e;
  border-radius: 4px;
  margin-right: 8px;
  border-width: 1px;
  border-color: #4d4d4d;
  justify-content: center;
  align-items: center;
}

</style>
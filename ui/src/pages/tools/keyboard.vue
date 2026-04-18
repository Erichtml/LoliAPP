<template>
  <div class="wrapper">
    <!-- 左侧：显示与导航区 -->
    <div class="left-panel">
      <!-- 顶部操作栏 -->
      <div class="action-bar">
        <div class="action-btn action-btn-cancel" @click="cancelAndReturn">
          <text class="action-btn-text cancel-text">取消</text>
        </div>
        <div class="action-bar-spacer"></div>
        <div class="action-btn action-btn-confirm" @click="confirmAndReturn">
          <text class="action-btn-text confirm-text">确认</text>
        </div>
      </div>

      <!-- 系统键盘模式：globalModule 接管，此处仅显示等待状态 -->
      <div v-if="useSysKb && !isTerminalMode" class="sys-kb-area">
        <text class="sys-kb-hint">系统键盘输入中...</text>
        <text class="sys-kb-preview">{{ content }}</text>
      </div>

      <!-- 终端模式：本地输入缓冲区（Enter 才发送到 PTY） -->
      <div v-if="isTerminalMode" class="term-input-display">
        <text class="term-buf-label">$ 终端输入缓冲</text>
        <div class="term-buf-box">
          <text class="term-buf-text">{{ terminalBuf }}{{ waitingTabResult ? '…' : '▌' }}</text>
        </div>
        <text class="term-buf-hint">{{ waitingTabResult ? 'Tab 补全中...' : 'Enter=执行  Tab=补全  ↑↓=历史' }}</text>
      </div>

      <!-- 虚拟键盘模式：直接在 left-panel 里 -->
      <scroller v-if="!useSysKb && !isTerminalMode" class="display-screen" @click="focusEnd" scroll-direction="vertical">
        <div class="display-inner" @click="focusEnd">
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
      </scroller>

      <div v-if="!useSysKb && !isTerminalMode" class="nav-toolbar">
        <div class="nav-btn" @click="moveCursor('start')"><text class="nav-icon">|<</text></div>
        <div class="nav-btn" @click="moveCursor('left')"><text class="nav-icon"><</text></div>
        <div class="nav-btn" @click="moveCursor('right')"><text class="nav-icon">></text></div>
        <div class="nav-btn" @click="moveCursor('end')"><text class="nav-icon">>|</text></div>
      </div>
    </div>

    <!-- 右侧：键盘区（虚拟键盘模式或终端模式才显示） -->
    <div v-if="!useSysKb || isTerminalMode" class="keyboard-panel">
      <div class="top-bar-container">
        <div class="tabs">
          <div
            v-for="tab in visibleTabs"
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
            <div class="key-space" @click="insert(' ')"><text class="special-text">Space</text></div>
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
            <div class="key-space" @click="handleCNSpace"><text class="special-text">拼音/Space</text></div>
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
                <div class="key special-dark" @click="resetPinyinState"><text class="special-text">重输</text></div>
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

        <!-- 语音输入键盘 -->
        <div class="keys-area voice-area" v-if="currentLayout === 'voice'">
          <div class="voice-status-row">
            <text class="voice-status" :style="{ color: voiceStatusColor }">{{ voiceStatusText }}</text>
            <text class="voice-time" v-if="voiceRecordingTime > 0">{{ formatVoiceTime(voiceRecordingTime) }}</text>
          </div>

          <div class="voice-result-row" v-if="voiceResult">
            <text class="voice-result-text">{{ voiceResult }}</text>
          </div>
          <div class="voice-result-row" v-if="voiceError">
            <text class="voice-error-text">{{ voiceError }}</text>
          </div>

          <div class="voice-btn-row">
            <div
              class="voice-main-btn"
              :class="{ 'voice-main-btn-recording': voiceIsRecording, 'voice-main-btn-uploading': voiceUploading }"
              @click="voiceToggle"
            >
              <text class="voice-main-text">{{ voiceButtonText }}</text>
            </div>
          </div>

          <div class="voice-hint-row">
            <text class="voice-hint">{{ voiceIsRecording ? '再次点击停止录音并识别' : '点击按钮开始语音输入' }}</text>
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

        <!-- 功能键区域：F1-F12 + 特殊键 -->
        <div class="keys-area" v-if="currentLayout === 'fn'">
          <div class="flex-row">
            <div class="key-wrapper w-25" v-for="(fn, fi) in ['F1','F2','F3','F4']" :key="'fa'+fi">
              <div class="key fn-key" @click="sendFnKey(fi+1)"><text class="fn-key-text">{{ fn }}</text></div>
            </div>
          </div>
          <div class="flex-row">
            <div class="key-wrapper w-25" v-for="(fn, fi) in ['F5','F6','F7','F8']" :key="'fb'+fi">
              <div class="key fn-key" @click="sendFnKey(fi+5)"><text class="fn-key-text">{{ fn }}</text></div>
            </div>
          </div>
          <div class="flex-row">
            <div class="key-wrapper w-25" v-for="(fn, fi) in ['F9','F10','F11','F12']" :key="'fc'+fi">
              <div class="key fn-key" @click="sendFnKey(fi+9)"><text class="fn-key-text">{{ fn }}</text></div>
            </div>
          </div>
          <div class="flex-row">
            <div class="key-wrapper w-25"><div class="key special-fn" @click="sendSpecialKey('up')"><text class="fn-key-text">上</text></div></div>
            <div class="key-wrapper w-25"><div class="key special-fn" @click="sendSpecialKey('down')"><text class="fn-key-text">下</text></div></div>
            <div class="key-wrapper w-25"><div class="key special-fn" @click="sendSpecialKey('left')"><text class="fn-key-text">左</text></div></div>
            <div class="key-wrapper w-25"><div class="key special-fn" @click="sendSpecialKey('right')"><text class="fn-key-text">右</text></div></div>
          </div>
          <div class="flex-row">
            <div class="key-wrapper w-20"><div class="key special-fn" @click="sendSpecialKey('home')"><text class="fn-key-text">Home</text></div></div>
            <div class="key-wrapper w-20"><div class="key special-fn" @click="sendSpecialKey('end')"><text class="fn-key-text">End</text></div></div>
            <div class="key-wrapper w-20"><div class="key special-fn" @click="sendSpecialKey('pgup')"><text class="fn-key-text">PgUp</text></div></div>
            <div class="key-wrapper w-20"><div class="key special-fn" @click="sendSpecialKey('pgdn')"><text class="fn-key-text">PgDn</text></div></div>
            <div class="key-wrapper w-20"><div class="key special-fn" @click="sendSpecialKey('ins')"><text class="fn-key-text">Ins</text></div></div>
          </div>
          <div class="flex-row">
            <div class="key-wrapper w-20"><div class="key special-fn" @click="sendCombo('ctrl','a')"><text class="fn-key-text2">C-a</text></div></div>
            <div class="key-wrapper w-20"><div class="key special-fn" @click="sendCombo('ctrl','c')"><text class="fn-key-text2">C-c</text></div></div>
            <div class="key-wrapper w-20"><div class="key special-fn" @click="sendCombo('ctrl','v')"><text class="fn-key-text2">C-v</text></div></div>
            <div class="key-wrapper w-20"><div class="key special-fn" @click="sendCombo('ctrl','z')"><text class="fn-key-text2">C-z</text></div></div>
            <div class="key-wrapper w-20"><div class="key special-fn" @click="sendCombo('ctrl','x')"><text class="fn-key-text2">C-x</text></div></div>
          </div>
          <div class="flex-row">
            <div class="key-wrapper w-20"><div class="key special-fn" @click="sendCombo('ctrl','d')"><text class="fn-key-text2">C-d</text></div></div>
            <div class="key-wrapper w-20"><div class="key special-fn" @click="sendCombo('ctrl','l')"><text class="fn-key-text2">C-l</text></div></div>
            <div class="key-wrapper w-20"><div class="key special-fn" @click="sendCombo('ctrl','w')"><text class="fn-key-text2">C-w</text></div></div>
            <div class="key-wrapper w-20"><div class="key special-fn" @click="sendCombo('ctrl','u')"><text class="fn-key-text2">C-u</text></div></div>
            <div class="key-wrapper w-20"><div class="key special-fn" @click="sendCombo('ctrl','k')"><text class="fn-key-text2">C-k</text></div></div>
          </div>
        </div>

      </div>
    </div>
  </div>
</template>

<script>
import { DEFAULT_API_BASE, loadApiBase } from '../../utils/api-config.js';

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

      spell: null,
      shell: null,
      bridgeReady: false,
      shellReady: false,

      // 键盘模式
      useSysKb: false,
      sysKbUuid: null,
      isTerminalMode: false,

      // 终端本地缓冲区（仅 isTerminalMode 使用）
      terminalBuf: '',
      waitingTabResult: false,
      _kbResultHandler: null,
      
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
        { id: 'voice', name: '音' },
        { id: 'edit', name: '编' },
        { id: 'clip', name: '贴' },
        { id: 'fn', name: 'Fn' }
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

      // 语音输入状态
      voiceIsRecording: false,
      voiceUploading: false,
      voiceRecordingTime: 0,
      voiceRecordStartTime: 0,
      voiceRecordTimer: null,
      voiceRecordPid: null,
      voiceRecordPath: '',
      voiceResult: '',
      voiceError: '',
      voiceApiBase: DEFAULT_API_BASE,
      player: null,
      _useShellRecord: false
    };
  },
  
  computed: {
    candidates() {
      return this.candidateList;
    },

    voiceStatusText() {
      if (this.voiceUploading) return '识别中...';
      if (this.voiceIsRecording) return '● 录音中';
      if (this.voiceResult) return '识别完成';
      return '点击开始';
    },
    voiceStatusColor() {
      if (this.voiceUploading) return '#FF9900';
      if (this.voiceIsRecording) return '#FF3333';
      if (this.voiceResult) return '#33CC66';
      return '#888888';
    },
    voiceButtonText() {
      if (this.voiceUploading) return '⏳ 识别中...';
      if (this.voiceIsRecording) return '⏹ 停止并识别';
      return '· 点击说话';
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
          items.push({ type: 'cursor' });
        }
        var isSelect = this.selectionActive && i >= selectStart && i < selectEnd;
        items.push({
          type: 'char',
          char: content[i],
          isSelect: isSelect
        });
      }
      
      if (cursorPos >= len) {
        items.push({ type: 'cursor' });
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

    visibleTabs() {
      if (this.isTerminalMode) return this.tabs;
      return this.tabs.filter(function(t) { return t.id !== 'fn'; });
    },
    
    t9KeysSlice1() { return this.t9AllKeys.slice(0, 2); },
    t9KeysSlice2() { return this.t9AllKeys.slice(2, 5); },
    t9KeysSlice3() { return this.t9AllKeys.slice(5, 8); },
    currentSymbolSet() { return this.isSymEn ? this.enSyms : this.cnSyms; },
    symRows() { var all = this.currentSymbolSet; return [all.slice(0, 5), all.slice(5, 10), all.slice(10, 15)]; },
  },

  mounted() {
    // 先检测模式
    try {
      var opts = this.$page && (this.$page.loadOptions || this.$page.options);
      if (opts && opts.mode === 'terminal') {
        this.isTerminalMode = true;
        this.currentLayout = 'fn'; // 终端默认显示 Fn 标签
      }
    } catch(e) {}

    this.init();

    if (this.$page && this.$page.loadOptions && this.$page.loadOptions.data) {
      this.content = this.$page.loadOptions.data;
    } else if (this.pageData && this.pageData.data) {
      this.content = this.pageData.data;
    }

    this.cursorIdx = this.content.length;

    // 终端模式：初始化缓冲区并监听 Tab 补全结果
    if (this.isTerminalMode) {
      var initData = '';
      try {
        var opts2 = this.$page && (this.$page.loadOptions || this.$page.options);
        if (opts2 && opts2.data) initData = String(opts2.data);
        else if (this.pageData && this.pageData.data) initData = String(this.pageData.data);
      } catch(e) {}
      this.terminalBuf = initData;
      this.listenForKbResults();
    }

    this.loadClipboardHistory();
  },

  beforeDestroy() {
    this.voiceCleanup();
    if (this._kbResultHandler) {
      try { $falcon.off('tools_keyboard_result', this._kbResultHandler); } catch(e) {}
      this._kbResultHandler = null;
    }
  },

  methods: {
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
          this.voiceApiBase = loadApiBase(this.Dbase);
        }
      } catch(e) {
        this.content = "Err: " + e.message;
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

    // ========== 语音输入、拼音、历史复制等逻辑 ==========
    voiceToggle() {
      if (this.voiceUploading) return;
      if (this.voiceIsRecording) this.voiceStop(); else this.voiceStart();
    },

    voiceStart() {
      if (!this.player && !this.shellReady) { this.voiceError = '录音模块不可用'; return; }
      this.voiceError = ''; this.voiceResult = '';
      var timestamp = Date.now();
      var filePath = '/userdisk/Favorite/voice_' + timestamp + '.wav';
      if (this.shellReady) this.execCmd('killall arecord 2>/dev/null');
      var self = this;
      setTimeout(function() {
        var success = false;
        if (self.player && self.player.startRecord) { try { success = self.player.startRecord(filePath, 44100); } catch(e) {} }
        if (!success && self.shellReady) {
          var cmd = 'arecord -D hw:0,1 -f S16_LE -r 44100 -c 2 ' + filePath + ' & echo $!';
          var result = self.execCmd(cmd);
          var pid = String(result).trim();
          if (pid && !isNaN(parseInt(pid))) { self.voiceRecordPid = pid; self._useShellRecord = true; success = true; }
        }
        if (success) {
          self.voiceIsRecording = true; self.voiceRecordPath = filePath; self.voiceRecordStartTime = Date.now();
          self.voiceRecordingTime = 0; self._useShellRecord = self._useShellRecord || false; self.voiceStartTimer();
        } else {
          self.voiceError = '录音启动失败';
        }
      }, 500);
    },

    voiceStop() {
      this.voiceStopTimer();
      this.voiceIsRecording = false; this.voiceUploading = true;
      var self = this;
      if (this._useShellRecord && this.voiceRecordPid) {
        this.execCmd('kill -INT ' + this.voiceRecordPid);
        this.voiceRecordPid = null; this._useShellRecord = false;
      } else if (this.player && this.player.stopRecord) {
        try {
          var path = this.player.stopRecord();
          if (path && path.length > 0) this.voiceRecordPath = path;
        } catch(e) {}
      }
      setTimeout(function() { self.voiceDoUpload(); }, 1500);
    },

    voiceDoUpload() {
      var checkResult = this.execCmd('ls -l "' + this.voiceRecordPath + '" 2>/dev/null');
      if (!checkResult || checkResult.trim().length === 0 || checkResult.indexOf('No such') >= 0) {
        setTimeout(() => this.voiceDoUploadRetry(), 2000);
        return;
      }
      this.voiceStartUpload();
    },

    voiceDoUploadRetry() {
      var checkResult = this.execCmd('ls -l "' + this.voiceRecordPath + '" 2>/dev/null');
      if (!checkResult || checkResult.trim().length === 0 || checkResult.indexOf('No such') >= 0) {
        this.voiceUploading = false; this.voiceError = '录音文件不存在'; return;
      }
      this.voiceStartUpload();
    },

    voiceStartUpload() {
      var self = this;
      var url = this.voiceApiBase + '/voice/v2t';
      var resultFile = '/tmp/voice_result_' + Date.now() + '.json';
      var cmd = 'curl -s -X POST "' + url + '" -F "file=@' + this.voiceRecordPath + '" --connect-timeout 15 --max-time 60 -o ' + resultFile + ' & echo $!';
      var curlResult = this.execCmd(cmd);
      var curlPid = String(curlResult).trim();
      if (!curlPid || isNaN(parseInt(curlPid))) { this.voiceUploading = false; this.voiceError = 'curl 启动失败'; return; }
      var pollCount = 0; var maxPoll = 60;
      var pollTimer = setInterval(function() {
        pollCount++;
        var checkPid = self.execCmd('kill -0 ' + curlPid + ' 2>&1');
        var stillRunning = (checkPid.indexOf('No such process') < 0 && checkPid.indexOf('not found') < 0 && checkPid.trim().length === 0);
        if (!stillRunning || pollCount >= maxPoll) {
          clearInterval(pollTimer);
          var result = self.execCmd('cat ' + resultFile + ' 2>/dev/null');
          self.execCmd('rm -f ' + resultFile + ' "' + self.voiceRecordPath + '"');
          self.voiceUploading = false;
          if (pollCount >= maxPoll) { self.execCmd('kill -9 ' + curlPid + ' 2>/dev/null'); self.voiceError = '识别超时'; return; }
          if (result && result.trim().length > 0) {
            try {
              var json = JSON.parse(result.trim()); var text = '';
              if (json && typeof json.text === 'string' && json.text.length > 0) text = json.text;
              else if (json && json.data && json.data.result && json.data.result.text) text = json.data.result.text;
              if (text && text.length > 0 && text !== '(未检测到语音)') { self.voiceResult = text; self.insertLogic(text); } else { self.voiceError = '未检测到语音'; }
            } catch (e) { self.voiceError = '解析失败'; }
          } else { self.voiceError = '识别返回空'; }
        }
      }, 1000);
    },

    voiceStartTimer() {
      var self = this;
      if (this.voiceRecordTimer) clearInterval(this.voiceRecordTimer);
      this.voiceRecordTimer = setInterval(function() { self.voiceRecordingTime = Date.now() - self.voiceRecordStartTime; }, 200);
    },

    voiceStopTimer() {
      if (this.voiceRecordTimer) { clearInterval(this.voiceRecordTimer); this.voiceRecordTimer = null; }
    },

    formatVoiceTime(ms) {
      var s = Math.floor((ms || 0) / 1000); var m = Math.floor(s / 60); s = s % 60; return (m < 10 ? '0' + m : m) + ':' + (s < 10 ? '0' + s : s);
    },

    voiceCleanup() {
      this.voiceStopTimer();
      if (this.voiceIsRecording) {
        this.voiceIsRecording = false;
        try {
          if (this._useShellRecord && this.voiceRecordPid) { this.execCmd('kill -INT ' + this.voiceRecordPid); this.voiceRecordPid = null; }
          else if (this.player && this.player.stopRecord) { this.player.stopRecord(); }
        } catch(e) {}
      }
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
      if (this.currentLayout === 'voice' && id !== 'voice') { this.voiceCleanup(); this.voiceIsRecording = false; }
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
    insert(char) {
      if (this.isTerminalMode) {
        // 终端模式：特殊处理 Enter 和 Tab
        if (char === '\n') {
          this.terminalSend(this.terminalBuf + '\n');
          this.terminalBuf = '';
        } else if (char === '\t') {
          this.terminalDoTab();
        } else {
          this.terminalBuf += char;
        }
        return;
      }
      this.insertLogic(char);
    },

    terminalSend(data) {
      try { $falcon.trigger('tools_terminal_input', { data: data }); } catch(e) {}
    },

    terminalDoTab() {
      if (this.waitingTabResult) return;
      this.waitingTabResult = true;
      try { $falcon.trigger('tools_terminal_tab', { buf: this.terminalBuf }); } catch(e) { this.waitingTabResult = false; }
      var self = this;
      setTimeout(function() { self.waitingTabResult = false; }, 3000);
    },

    listenForKbResults() {
      var self = this;
      this._kbResultHandler = function(e) {
        var payload = (e && e.data) ? e.data : (e || {});
        // Tab 补全结果
        if (payload.type === 'tab_result' && typeof payload.text === 'string') {
          self.waitingTabResult = false;
          self.terminalBuf = payload.text;
        }
        // 历史导航结果
        if (payload.type === 'history' && typeof payload.text === 'string') {
          self.terminalBuf = payload.text;
        }
      };
      try { $falcon.on('tools_keyboard_result', this._kbResultHandler); } catch(e) {}
    },

    sendFnKey(n) {
      var seqs = {1:'\x1bOP',2:'\x1bOQ',3:'\x1bOR',4:'\x1bOS',
        5:'\x1b[15~',6:'\x1b[17~',7:'\x1b[18~',8:'\x1b[19~',
        9:'\x1b[20~',10:'\x1b[21~',11:'\x1b[23~',12:'\x1b[24~'};
      var seq = seqs[n] || ('\x1b[' + n + '~');
      if (this.isTerminalMode) { this.terminalSend(seq); } else { this.insertLogic(seq); }
    },

    sendSpecialKey(key) {
      var map = {
        up:'\x1b[A', down:'\x1b[B', right:'\x1b[C', left:'\x1b[D',
        home:'\x1b[H', end:'\x1b[F', pgup:'\x1b[5~', pgdn:'\x1b[6~', ins:'\x1b[2~'
      };
      var seq = map[key] || '';
      if (!seq) return;
      if (this.isTerminalMode) { this.terminalSend(seq); } else { this.insertLogic(seq); }
    },

    sendCombo(mod, key) {
      var seq = '';
      if (mod === 'ctrl') {
        var code = key.toLowerCase().charCodeAt(0) - 96;
        if (code >= 1 && code <= 26) seq = String.fromCharCode(code);
      }
      if (!seq) return;
      if (this.isTerminalMode) { this.terminalSend(seq); } else { this.insertLogic(seq); }
    },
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
      this.voiceCleanup();
      if (this.$falcon && typeof this.$falcon.trigger === 'function') {
        this.$falcon.trigger('tools_keyboard', { data: this.content });
        if (this.$page && typeof this.$page.finish === 'function') this.$page.finish();
      }
    },

    cancelAndReturn() {
      this.voiceCleanup();
      if (this.$page && typeof this.$page.finish === 'function') this.$page.finish();
    }
  }
}
</script>

<style scoped>
.wrapper {
  background-color: #12121e;
  width: 100%;
  height: 100%;
  flex-direction: row;
  border-width: 1px;
  border-color: #2a2a44;
}

.left-panel {
  width: 190px; 
  background-color: #0d0d1a;
  border-right-width: 1px;
  border-right-color: #2a2a44;
  flex-direction: column;
}

.display-screen {
  flex: 1;
  margin: 6px;
  background-color: #000000;
  border-width: 1px;
  border-color: #333333;
  border-radius: 4px;
}

.display-inner {
  padding: 8px;
  flex-direction: row;
  flex-wrap: wrap;
  align-content: flex-start;
  min-height: 100%;
}

.char-box {
  height: 22px;
  align-items: center;
  justify-content: center;
  min-width: 1px;
}

.char-text {
  color: #e0e0e0;
  font-size: 16px;
  font-family: monospace;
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

.nav-toolbar { height: 52px; background-color: #1a1a2e; border-top-width: 1px; border-top-color: #2a2a44; flex-direction: row; padding: 4px; }
.nav-btn { flex: 1; background-color: #252525; margin: 3px; border-width: 1px; border-color: #333333; border-radius: 6px; justify-content: center; align-items: center; }
.nav-icon { color: #d0d0e8; font-size: 18px; font-weight: bold; }
.keyboard-panel { flex: 1; background-color: #12121e; flex-direction: column; }
.top-bar-container { height: 40px; background-color: #1a1a2e; border-bottom-width: 1px; border-bottom-color: #2a2a44; flex-direction: row; position: relative; }
.tabs { flex: 1; flex-direction: row; }
.tab-item { flex: 1; justify-content: center; align-items: center; background-color: #16162a; border-right-width: 1px; border-right-color: #22223a; }
.tab-active { background-color: #22224a; border-bottom-width: 2px; border-bottom-color: #4488ff; }
.tab-text { color: #5555aa; font-size: 15px; }
.tab-text-active { color: #aabbff; font-weight: bold; }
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
  background-color: #3a3a4a;
  border-radius: 8px;
  margin: 3px;
  justify-content: center; 
  align-items: center;
  border-bottom-width: 2px;
  border-bottom-color: #1a1a28;
  border-bottom-style: solid;
}
.key:active { background-color: #555570; border-bottom-width: 1px; }

.key-wrapper { 
  flex-direction: column; 
  justify-content: flex-start; 
}

.w-33 { flex: 1; } .w-20 { flex: 1; } .w-25 { flex: 1; }
.toggle-active { background-color: #1d6fff; border-bottom-color: #0040cc; }
.special { background-color: #232334; border-bottom-color: #10101e; }
.special:active { background-color: #32324a; }
.special-dark { background-color: #1c1c2e; border-bottom-color: #0a0a18; }
.action { background-color: #0066e0; border-bottom-color: #0040a0; }
.action:active { background-color: #2277ee; }
.key-space { flex: 4; background-color: #4a4a60; border-bottom-color: #22223a; border-radius: 8px; margin: 3px; justify-content: center; align-items: center; border-bottom-width: 2px; border-bottom-style: solid; }
.key-space:active { background-color: #666688; }
.key-text { color: #e8e8f0; font-size: 18px; font-weight: bold; }
.special-text { color: #a0a0b8; font-size: 13px; font-weight: bold; }
.action-text { color: #ffffff; font-size: 15px; font-weight: bold; }
.small-text { color: #9090a8; font-size: 13px; }
.t9-key { flex-direction: column; }
.t9-main { font-size: 17px; color: #e8e8f0; font-weight: bold; }
.t9-sub { font-size: 10px; color: #6060a0; margin-bottom: 1px; }
.edit-key { background-color: #292940; border-width: 1px; border-color: #44447a; border-style: solid; }
.edit-highlight { background-color: #38385a; }

.action-bar {
  height: 52px;
  flex-direction: row;
  align-items: center;
  justify-content: space-between;
  padding-left: 8px;
  padding-right: 8px;
  background-color: #1a1a2e;
  border-bottom-width: 1px;
  border-bottom-color: #2a2a44;
}

.action-bar-spacer { flex: 1; }

.action-btn {
  min-width: 64px;
  height: 38px;
  padding-left: 14px;
  padding-right: 14px;
  border-radius: 8px;
  justify-content: center;
  align-items: center;
}

.action-btn-cancel { background-color: #333333; }
.action-btn-confirm { background-color: #007bff; }
.action-btn-text { font-size: 16px; color: #ffffff; font-weight: bold; }
.cancel-text { color: #aaaaaa; }
.confirm-text { color: #ffffff; font-weight: bold; }

.candidate-inner {
  flex-direction: row;
  align-items: center;
  padding-left: 5px;
  padding-right: 5px;
  height: 100%;
}

/* ========== 语音输入键盘样式 ========== */
.voice-area {
  justify-content: center;
  align-items: center;
  padding: 10px;
}

.voice-status-row {
  flex-direction: row;
  align-items: center;
  justify-content: center;
  height: 28px;
  margin-bottom: 4px;
}

.voice-status {
  font-size: 14px;
  margin-right: 10px;
}

.voice-time {
  color: #FF6699;
  font-size: 14px;
}

.voice-result-row {
  height: 36px;
  justify-content: center;
  align-items: center;
  padding-left: 20px;
  padding-right: 20px;
  margin-bottom: 4px;
}

.voice-result-text {
  color: #33CC66;
  font-size: 13px;
  lines: 2;
  text-overflow: ellipsis;
  text-align: center;
}

.voice-error-text {
  color: #FF5555;
  font-size: 13px;
  text-align: center;
}

.voice-btn-row {
  justify-content: center;
  align-items: center;
  margin-bottom: 6px;
}

.voice-main-btn {
  width: 300px;
  height: 56px;
  border-radius: 28px;
  background-color: #9933FF;
  justify-content: center;
  align-items: center;
}

.voice-main-btn-recording {
  background-color: #FF3333;
}

.voice-main-btn-uploading {
  background-color: #666666;
}

.voice-main-text {
  color: #ffffff;
  font-size: 18px;
}

.voice-hint-row {
  height: 24px;
  justify-content: center;
  align-items: center;
}

.voice-hint {
  color: #666666;
  font-size: 11px;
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

/* ===== 系统键盘模式 ===== */
.sys-kb-area {
  flex: 1;
  justify-content: center;
  align-items: center;
  padding: 10px;
}
.sys-kb-hint { color: #888; font-size: 13px; margin-bottom: 6px; }
.sys-kb-preview { color: #eee; font-size: 15px; }

/* ===== 终端缓冲区显示 ===== */
.term-input-display {
  flex: 1;
  padding: 8px 10px;
  justify-content: center;
}
.term-buf-label { color: #4ade80; font-size: 11px; margin-bottom: 4px; }
.term-buf-box {
  background-color: #111;
  border-radius: 6px;
  padding: 6px 8px;
  min-height: 36px;
  justify-content: center;
  border-width: 1px;
  border-color: #333;
  border-style: solid;
}
.term-buf-text { color: #f0f0f0; font-size: 14px; }
.term-buf-hint { color: #555; font-size: 10px; margin-top: 4px; }

/* ===== Fn 键盘样式 ===== */
.fn-key {
  background-color: #1e293b;
  border-radius: 5px;
  justify-content: center;
  align-items: center;
  margin: 1px;
  flex: 1;
  height: 26px;
}
.fn-key:active { background-color: #334155; }
.fn-key-text { color: #94a3b8; font-size: 11px; font-weight: bold; }
.fn-key-text2 { color: #7dd3fc; font-size: 11px; font-weight: bold; }
.special-fn {
  background-color: #0f172a;
  border-radius: 5px;
  justify-content: center;
  align-items: center;
  margin: 1px;
  flex: 1;
  height: 26px;
  border-width: 1px;
  border-color: #1e293b;
  border-style: solid;
}
.special-fn:active { background-color: #1e293b; }
</style>

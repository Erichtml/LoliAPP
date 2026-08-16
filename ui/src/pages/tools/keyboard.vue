<template>
  <div class="wrapper" :class="[keyboardLayout.compact ? 'keyboard-compact' : '', isY07Portrait ? 'keyboard-phone-portrait' : '', keyPreviewAnimationEnabled ? '' : 'keyboard-letter-animation-disabled']">
    <!-- 左侧：显示与导航区 -->
    <div class="left-panel" :style="leftPanelStyle" :class="y07Classes('left-panel')">
      <!-- 顶部操作栏 -->
      <div class="action-bar" :class="y07Classes('action-bar')">
        <div class="action-btn cancel" @click="cancelAndReturn" :class="y07Classes('action-btn cancel')">
          <text class="action-btn-text cancel-text" :class="y07Classes('action-btn-text cancel-text')">取消</text>
        </div>
        <div class="action-bar-spacer" :class="y07Classes('action-bar-spacer')"></div>
        <div class="action-btn-sys" @click="toggleSysKeyboard" :class="y07Classes('action-btn-sys')">
          <text class="sys-text" :class="y07Classes('sys-text')">{{ useSysKb ? '使用虚拟键盘' : '使用系统键盘' }}</text>
        </div>
        <div class="action-bar-spacer" :class="y07Classes('action-bar-spacer')"></div>
        <div class="action-btn confirm" @click="confirmAndReturn" :class="y07Classes('action-btn confirm')">
          <text class="action-btn-text confirm-text" :class="y07Classes('action-btn-text confirm-text')">确认</text>
        </div>
      </div>

      <!-- 系统键盘模式：此处仅显示等待状态 -->
      <div v-if="useSysKb" class="sys-kb-area" :class="y07Classes('sys-kb-area')">
        <text class="sys-kb-hint" :class="y07Classes('sys-kb-hint')">系统键盘输入中...</text>
        <text class="sys-kb-preview" :class="y07Classes('sys-kb-preview')">{{ displayContent }}</text>
      </div>

      <!-- 改用 scroller 组件恢复文本滚动能力 -->
      <scroller
        ref="displayScreen"
        v-if="!useSysKb"
        class="display-screen"
        :class="[cursorDrag.active ? 'display-screen-dragging' : '']"
        scroll-direction="vertical"
        :scrollable="!cursorDrag.active"
        @scroll="onDisplayScroll"
        @touchstart="onDisplayCursorTouch('down', $event)"
        @touchmove="onDisplayCursorTouch('move', $event)"
        @touchend="onDisplayCursorTouch('up', $event)"
        @touchcancel="onDisplayCursorTouch('cancel', $event)"
        @longpress="onDisplayLongPress($event)"
      >
        <div
          ref="displayInner"
          class="display-inner"
          @click="onDisplayTap"
         :class="y07Classes('display-inner')">
          <div
            v-for="(line, lineIndex) in renderLines"
            :key="'line-' + lineIndex"
            class="display-line"
           :class="y07Classes('display-line')">
            <div
              v-for="(item, index) in line"
              :key="lineIndex + '-' + index"
              class="char-box"
              :class="[item.isSelect ? 'bg-select' : '']"
              @click="onCharTap(item, $event)"
            >
              <div v-if="item.type === 'cursor'" class="cursor-caret" :class="y07Classes('cursor-caret')"></div>
              <text v-else-if="item.type === 'marker'" class="marker-text" :class="y07Classes('marker-text')">{{ item.char }}</text>
              <text v-else-if="item.type === 'text'" class="char-text" :class="[item.isSelect ? 'text-white' : '']">{{ item.char }}</text>
            </div>
          </div>
        </div>
      </scroller>
      
      <div v-if="!useSysKb" class="nav-toolbar" :class="y07Classes('nav-toolbar')">
        <div class="nav-btn" @click="moveCursor('start')" :class="y07Classes('nav-btn')"><text class="nav-icon" :class="y07Classes('nav-icon')">|<</text></div>
        <div class="nav-btn" @click="moveCursor('left')" :class="y07Classes('nav-btn')"><text class="nav-icon" :class="y07Classes('nav-icon')"><</text></div>
        <div class="nav-btn" @click="moveCursor('right')" :class="y07Classes('nav-btn')"><text class="nav-icon" :class="y07Classes('nav-icon')">></text></div>
        <div class="nav-btn" @click="moveCursor('end')" :class="y07Classes('nav-btn')"><text class="nav-icon" :class="y07Classes('nav-icon')">>|</text></div>
      </div>
    </div>

    <!-- 右侧：键盘区 -->
    <div v-if="!useSysKb" class="keyboard-panel" :style="keyboardPanelStyle" :class="y07Classes('keyboard-panel')">
      <div v-if="keyPreviewVisible" class="key-preview-bubble" :style="keyPreviewStyle" :class="y07Classes('key-preview-bubble')">
        <div class="key-preview-cap" :class="y07Classes('key-preview-cap')">
          <text class="key-preview-text" :class="y07Classes('key-preview-text')">{{ keyPress.label }}</text>
        </div>
        <div class="key-preview-bridge" :class="y07Classes('key-preview-bridge')"></div>
      </div>
      <div class="top-bar-container" :class="y07Classes('top-bar-container')">
        <div class="tabs" :class="y07Classes('tabs')">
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
        <div class="candidate-box" v-if="pinyinBuffer.length > 0 || predictionList.length > 0" :class="y07Classes('candidate-box')">
          <div class="pinyin-preview" v-if="pinyinBuffer.length > 0" :class="y07Classes('pinyin-preview')">
            <text class="pinyin-text" :class="y07Classes('pinyin-text')">{{ pinyinBuffer }}</text>
          </div>
          <scroller class="candidate-scroll" scroll-direction="horizontal" show-scrollbar="false" :class="y07Classes('candidate-scroll')">
            <div class="candidate-inner" :class="y07Classes('candidate-inner')">
              <div 
                  v-for="(candidate, index) in candidates" 
                  :key="index"
                  class="candidate-word"
                  :class="[isKeyPressed('candidate-' + candidate.rimeIndex + '-' + candidate.word) ? 'key-pressed' : '']"
                  @touchstart="onCandidateTouch('down', candidate, $event)"
                  @touchmove="onCandidateTouch('move', candidate, $event)"
                  @touchend="onCandidateTouch('up', candidate, $event)"
                  @touchcancel="onCandidateTouch('cancel', candidate, $event)"
                  @click="onCandidateTap($event, candidate)"
                >
                <text class="candidate-text" :class="y07Classes('candidate-text')">{{ candidate.word }}</text>
              </div>
            </div>
          </scroller>
          <div class="close-candidate" @click="resetPinyinState()" :class="y07Classes('close-candidate')">
            <text class="close-icon" :class="y07Classes('close-icon')">×</text>
          </div>
        </div>
        <div class="rime-status-box" v-else-if="isChineseLayout && rimeEngineState !== 'ready'" :class="y07Classes('rime-status-box')">
          <text class="rime-status-text" :class="y07Classes('rime-status-text')">{{ rimeStatusText }}</text>
          <div v-if="rimeEngineState === 'error'" class="rime-retry" @click="retryRime" :class="y07Classes('rime-retry')"><text class="rime-retry-text" :class="y07Classes('rime-retry-text')">重试</text></div>
        </div>
      </div>

      <div class="keys-container" :class="y07Classes('keys-container')">

        <!-- 英文键盘 -->
        <div class="keys-area" v-if="currentLayout === 'en'" :class="y07Classes('keys-area')">
          <div class="flex-row" :class="y07Classes('flex-row')">
            <div class="key letter-key" v-for="char in keysRow1" :key="char" :class="[isKeyPressed('en-' + char) ? 'key-pressed' : '', keyPreviewAnimationEnabled ? '' : 'letter-key-static']" @touchstart="onVirtualKeyTouch('down', 'en-' + char, getCase(char), 'insert', getCase(char), $event, true)" @touchmove="onVirtualKeyTouch('move', 'en-' + char, getCase(char), 'insert', getCase(char), $event, true)" @touchend="onVirtualKeyTouch('up', 'en-' + char, getCase(char), 'insert', getCase(char), $event, true)" @touchcancel="onVirtualKeyTouch('cancel', 'en-' + char, getCase(char), 'insert', getCase(char), $event, true)" @click="onVirtualKeyClick('en-' + char, 'insert', getCase(char))">
              <text class="key-text" :class="y07Classes('key-text')">{{ getCase(char) }}</text>
            </div>
          </div>
          <div class="flex-row row-padded" :class="y07Classes('flex-row row-padded')">
            <div class="key letter-key" v-for="char in keysRow2" :key="char" :class="[isKeyPressed('en-' + char) ? 'key-pressed' : '', keyPreviewAnimationEnabled ? '' : 'letter-key-static']" @touchstart="onVirtualKeyTouch('down', 'en-' + char, getCase(char), 'insert', getCase(char), $event, true)" @touchmove="onVirtualKeyTouch('move', 'en-' + char, getCase(char), 'insert', getCase(char), $event, true)" @touchend="onVirtualKeyTouch('up', 'en-' + char, getCase(char), 'insert', getCase(char), $event, true)" @touchcancel="onVirtualKeyTouch('cancel', 'en-' + char, getCase(char), 'insert', getCase(char), $event, true)" @click="onVirtualKeyClick('en-' + char, 'insert', getCase(char))">
              <text class="key-text" :class="y07Classes('key-text')">{{ getCase(char) }}</text>
            </div>
          </div>
          <div class="flex-row" :class="y07Classes('flex-row')">
            <div class="key special" @click="insert('    ')" :class="y07Classes('key special')"><text class="special-text" :class="y07Classes('special-text')">Tab</text></div>
            <div class="key letter-key" v-for="char in keysRow3" :key="char" :class="[isKeyPressed('en-' + char) ? 'key-pressed' : '', keyPreviewAnimationEnabled ? '' : 'letter-key-static']" @touchstart="onVirtualKeyTouch('down', 'en-' + char, getCase(char), 'insert', getCase(char), $event, true)" @touchmove="onVirtualKeyTouch('move', 'en-' + char, getCase(char), 'insert', getCase(char), $event, true)" @touchend="onVirtualKeyTouch('up', 'en-' + char, getCase(char), 'insert', getCase(char), $event, true)" @touchcancel="onVirtualKeyTouch('cancel', 'en-' + char, getCase(char), 'insert', getCase(char), $event, true)" @click="onVirtualKeyClick('en-' + char, 'insert', getCase(char))">
              <text class="key-text" :class="y07Classes('key-text')">{{ getCase(char) }}</text>
            </div>
            <div class="key special" @click="backspace" :class="y07Classes('key special')"><text class="special-text" :class="y07Classes('special-text')">DEL</text></div>
          </div>
          <div class="flex-row" :class="y07Classes('flex-row')">
            <div class="key special" :class="[isShifted ? 'toggle-active' : '']" @click="toggleShift">
              <text class="special-text" :class="[isShifted ? 'text-white' : '']">Shift</text>
            </div>
            <div class="key space" @click="insert(' ')" :class="y07Classes('key space')"><text class="special-text" :class="y07Classes('special-text')">Space</text></div>
            <div class="key special" @click="insert('.')" :class="y07Classes('key special')"><text class="key-text" :class="y07Classes('key-text')">.</text></div>
            <div class="key action" @click="insert('\n')" :class="y07Classes('key action')"><text class="action-text" :class="y07Classes('action-text')">Enter</text></div>
          </div>
        </div>

        <!-- 中文键盘 -->
        <div class="keys-area" v-if="currentLayout === 'cn'" :class="y07Classes('keys-area')">
          <div class="flex-row" :class="y07Classes('flex-row')">
            <div class="key cn-key letter-key" v-for="char in keysRow1" :key="char" :class="[isKeyPressed('cn-' + char) ? 'key-pressed' : '', keyPreviewAnimationEnabled ? '' : 'letter-key-static']" @touchstart="onVirtualKeyTouch('down', 'cn-' + char, char, 'pinyin', char, $event, true)" @touchmove="onVirtualKeyTouch('move', 'cn-' + char, char, 'pinyin', char, $event, true)" @touchend="onVirtualKeyTouch('up', 'cn-' + char, char, 'pinyin', char, $event, true)" @touchcancel="onVirtualKeyTouch('cancel', 'cn-' + char, char, 'pinyin', char, $event, true)" @click="onVirtualKeyClick('cn-' + char, 'pinyin', char)">
              <text class="key-text" :class="y07Classes('key-text')">{{ char }}</text>
            </div>
          </div>
          <div class="flex-row row-padded" :class="y07Classes('flex-row row-padded')">
            <div class="key cn-key letter-key" v-for="char in keysRow2" :key="char" :class="[isKeyPressed('cn-' + char) ? 'key-pressed' : '', keyPreviewAnimationEnabled ? '' : 'letter-key-static']" @touchstart="onVirtualKeyTouch('down', 'cn-' + char, char, 'pinyin', char, $event, true)" @touchmove="onVirtualKeyTouch('move', 'cn-' + char, char, 'pinyin', char, $event, true)" @touchend="onVirtualKeyTouch('up', 'cn-' + char, char, 'pinyin', char, $event, true)" @touchcancel="onVirtualKeyTouch('cancel', 'cn-' + char, char, 'pinyin', char, $event, true)" @click="onVirtualKeyClick('cn-' + char, 'pinyin', char)">
              <text class="key-text" :class="y07Classes('key-text')">{{ char }}</text>
            </div>
          </div>
          <div class="flex-row" :class="y07Classes('flex-row')">
            <div class="key special" :class="[isFilterOn ? 'toggle-active' : '']" @click="toggleFilter">
              <text class="special-text" :class="[isFilterOn ? 'text-white' : '']">Filter</text>
            </div>
            <div class="key cn-key letter-key" v-for="char in keysRow3" :key="char" :class="[isKeyPressed('cn-' + char) ? 'key-pressed' : '', keyPreviewAnimationEnabled ? '' : 'letter-key-static']" @touchstart="onVirtualKeyTouch('down', 'cn-' + char, char, 'pinyin', char, $event, true)" @touchmove="onVirtualKeyTouch('move', 'cn-' + char, char, 'pinyin', char, $event, true)" @touchend="onVirtualKeyTouch('up', 'cn-' + char, char, 'pinyin', char, $event, true)" @touchcancel="onVirtualKeyTouch('cancel', 'cn-' + char, char, 'pinyin', char, $event, true)" @click="onVirtualKeyClick('cn-' + char, 'pinyin', char)">
              <text class="key-text" :class="y07Classes('key-text')">{{ char }}</text>
            </div>
            <div class="key special" @click="handleCNBackspace" :class="y07Classes('key special')"><text class="special-text" :class="y07Classes('special-text')">DEL</text></div>
          </div>
          <div class="flex-row" :class="y07Classes('flex-row')">
            <div class="key special" @click="insert('，')" :class="y07Classes('key special')"><text class="key-text" :class="y07Classes('key-text')">，</text></div>
            <div class="key space" @click="handleCNSpace" :class="y07Classes('key space')"><text class="special-text" :class="y07Classes('special-text')">拼音/Space</text></div>
            <div class="key special" @click="insert('。')" :class="y07Classes('key special')"><text class="key-text" :class="y07Classes('key-text')">。</text></div>
            <div class="key action" @click="handleCNEnter" :class="y07Classes('key action')"><text class="action-text" :class="y07Classes('action-text')">换行</text></div>
          </div>
        </div>

        <!-- 九键 -->
        <div class="keys-area" v-if="currentLayout === '9'" :class="y07Classes('keys-area')">
          <div class="flex-row" :class="y07Classes('flex-row')">
             <div class="key-wrapper w-25" :class="y07Classes('key-wrapper w-25')">
                <div class="key special-dark" @click="handleCNBackspace" :class="y07Classes('key special-dark')"><text class="special-text" :class="y07Classes('special-text')">DEL</text></div>
             </div>
             <div class="key-wrapper w-25" :class="y07Classes('key-wrapper w-25')">
                <div class="key special-dark" @click="resetPinyinState()" :class="y07Classes('key special-dark')"><text class="special-text" :class="y07Classes('special-text')">重输</text></div>
             </div>
             <div class="key-wrapper w-25" v-for="(k, i) in t9KeysSlice1" :key="i" :class="y07Classes('key-wrapper w-25')">
                <div class="key t9-key" :class="[isKeyPressed('t9-' + k.num) ? 'key-pressed' : '']" @touchstart="onVirtualKeyTouch('down', 't9-' + k.num, k.num, 'pinyin', k.char, $event, false)" @touchmove="onVirtualKeyTouch('move', 't9-' + k.num, k.num, 'pinyin', k.char, $event, false)" @touchend="onVirtualKeyTouch('up', 't9-' + k.num, k.num, 'pinyin', k.char, $event, false)" @touchcancel="onVirtualKeyTouch('cancel', 't9-' + k.num, k.num, 'pinyin', k.char, $event, false)" @click="onVirtualKeyClick('t9-' + k.num, 'pinyin', k.char)">
                  <text class="t9-sub" :class="y07Classes('t9-sub')">{{ k.num }}</text><text class="t9-main" :class="y07Classes('t9-main')">{{ k.main }}</text>
                </div>
             </div>
          </div>
          <div class="flex-row" :class="y07Classes('flex-row')">
             <div class="key-wrapper w-25" :class="y07Classes('key-wrapper w-25')">
                <div class="key special-dark" @click="insert('，')" :class="y07Classes('key special-dark')"><text class="key-text" :class="y07Classes('key-text')">，</text></div>
             </div>
             <div class="key-wrapper w-25" v-for="(k, i) in t9KeysSlice2" :key="i" :class="y07Classes('key-wrapper w-25')">
                <div class="key t9-key" :class="[isKeyPressed('t9-' + k.num) ? 'key-pressed' : '']" @touchstart="onVirtualKeyTouch('down', 't9-' + k.num, k.num, 'pinyin', k.char, $event, false)" @touchmove="onVirtualKeyTouch('move', 't9-' + k.num, k.num, 'pinyin', k.char, $event, false)" @touchend="onVirtualKeyTouch('up', 't9-' + k.num, k.num, 'pinyin', k.char, $event, false)" @touchcancel="onVirtualKeyTouch('cancel', 't9-' + k.num, k.num, 'pinyin', k.char, $event, false)" @click="onVirtualKeyClick('t9-' + k.num, 'pinyin', k.char)">
                  <text class="t9-sub" :class="y07Classes('t9-sub')">{{ k.num }}</text><text class="t9-main" :class="y07Classes('t9-main')">{{ k.main }}</text>
                </div>
             </div>
          </div>
          <div class="flex-row" :class="y07Classes('flex-row')">
             <div class="key-wrapper w-25" :class="y07Classes('key-wrapper w-25')">
                <div class="key special-dark" @click="insert('。')" :class="y07Classes('key special-dark')"><text class="key-text" :class="y07Classes('key-text')">。</text></div>
             </div>
             <div class="key-wrapper w-25" v-for="(k, i) in t9KeysSlice3" :key="i" :class="y07Classes('key-wrapper w-25')">
                <div class="key t9-key" :class="[isKeyPressed('t9-' + k.num) ? 'key-pressed' : '']" @touchstart="onVirtualKeyTouch('down', 't9-' + k.num, k.num, 'pinyin', k.char, $event, false)" @touchmove="onVirtualKeyTouch('move', 't9-' + k.num, k.num, 'pinyin', k.char, $event, false)" @touchend="onVirtualKeyTouch('up', 't9-' + k.num, k.num, 'pinyin', k.char, $event, false)" @touchcancel="onVirtualKeyTouch('cancel', 't9-' + k.num, k.num, 'pinyin', k.char, $event, false)" @click="onVirtualKeyClick('t9-' + k.num, 'pinyin', k.char)">
                  <text class="t9-sub" :class="y07Classes('t9-sub')">{{ k.num }}</text><text class="t9-main" :class="y07Classes('t9-main')">{{ k.main }}</text>
                </div>
             </div>
          </div>
        </div>

        <!-- 数字键盘 -->
        <div class="keys-area" v-if="currentLayout === 'num'" :class="y07Classes('keys-area')">
          <div class="flex-row" v-for="(row, rIndex) in numPadRows" :key="rIndex" :class="y07Classes('flex-row')">
             <div class="key-wrapper w-20" v-for="(item, cIndex) in row" :key="cIndex" :class="y07Classes('key-wrapper w-20')">
                <div class="key" :class="[item.cls || '', isKeyPressed('num-' + item.label) ? 'key-pressed' : '']" @touchstart="onVirtualKeyTouch('down', 'num-' + item.label, item.label, 'generic', item, $event, !item.type)" @touchmove="onVirtualKeyTouch('move', 'num-' + item.label, item.label, 'generic', item, $event, !item.type)" @touchend="onVirtualKeyTouch('up', 'num-' + item.label, item.label, 'generic', item, $event, !item.type)" @touchcancel="onVirtualKeyTouch('cancel', 'num-' + item.label, item.label, 'generic', item, $event, !item.type)" @click="onVirtualKeyClick('num-' + item.label, 'generic', item)">
                   <text :class="[item.cls === 'action' ? 'action-text' : (item.cls === 'special' ? 'special-text' : 'key-text')]">{{ item.label }}</text>
                </div>
             </div>
          </div>
        </div>

        <!-- 符号键盘 -->
        <div class="keys-area" v-if="currentLayout === 'sym'" :class="y07Classes('keys-area')">
          <div class="flex-row" v-for="(row, rIndex) in symRows" :key="rIndex" :class="y07Classes('flex-row')">
             <div class="key-wrapper w-20" v-for="(sym, cIndex) in row" :key="cIndex" :class="y07Classes('key-wrapper w-20')">
                <div class="key" :class="[isKeyPressed('sym-' + sym) ? 'key-pressed' : '']" @touchstart="onVirtualKeyTouch('down', 'sym-' + sym, sym, 'insert', sym, $event, true)" @touchmove="onVirtualKeyTouch('move', 'sym-' + sym, sym, 'insert', sym, $event, true)" @touchend="onVirtualKeyTouch('up', 'sym-' + sym, sym, 'insert', sym, $event, true)" @touchcancel="onVirtualKeyTouch('cancel', 'sym-' + sym, sym, 'insert', sym, $event, true)" @click="onVirtualKeyClick('sym-' + sym, 'insert', sym)">
                   <text class="key-text" :class="y07Classes('key-text')">{{ sym }}</text>
                </div>
             </div>
          </div>
          <div class="flex-row" :class="y07Classes('flex-row')">
            <div class="key-wrapper w-20" :class="y07Classes('key-wrapper w-20')"><div class="key special" :class="[isSymEn ? 'toggle-active' : '']" @click="toggleSymMode"><text class="special-text" :class="[isSymEn?'text-white':'']">中/英</text></div></div>
            <div class="key-wrapper w-20" :class="y07Classes('key-wrapper w-20')"><div class="key" @click="insert('#')" :class="y07Classes('key')"><text class="key-text" :class="y07Classes('key-text')">#</text></div></div>
            <div class="key-wrapper w-20" :class="y07Classes('key-wrapper w-20')"><div class="key" @click="insert('&')" :class="y07Classes('key')"><text class="key-text" :class="y07Classes('key-text')">&</text></div></div>
            <div class="key-wrapper w-20" :class="y07Classes('key-wrapper w-20')"><div class="key special" @click="backspace" :class="y07Classes('key special')"><text class="special-text" :class="y07Classes('special-text')">DEL</text></div></div>
            <div class="key-wrapper w-20" :class="y07Classes('key-wrapper w-20')"><div class="key action" @click="insert('\n')" :class="y07Classes('key action')"><text class="action-text" :class="y07Classes('action-text')">Enter</text></div></div>
          </div>
        </div>

        <!-- 编辑键盘 -->
        <div class="keys-area" v-if="currentLayout === 'edit'" :class="y07Classes('keys-area')">
           <div class="flex-row" v-for="(row, rIndex) in editRows" :key="rIndex" :class="y07Classes('flex-row')">
             <div class="key-wrapper w-25" v-for="(item, cIndex) in row" :key="cIndex" :class="y07Classes('key-wrapper w-25')">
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
        <div class="keys-area clip-area" v-if="currentLayout === 'clip'" :class="y07Classes('keys-area clip-area')">
          <div class="clip-header-row" :class="y07Classes('clip-header-row')">
            <text class="clip-header-text" :class="y07Classes('clip-header-text')">粘贴板历史（点击条目插入）</text>
            <div class="clip-clear-btn" @click="clearClipboardHistory" :class="y07Classes('clip-clear-btn')">
              <text class="clip-clear-text" :class="y07Classes('clip-clear-text')">清空</text>
            </div>
          </div>
          <scroller class="clip-list-scroll" scroll-direction="vertical" show-scrollbar="true" :class="y07Classes('clip-list-scroll')">
            <div v-if="clipboardHistory.length === 0" class="clip-empty-row" :class="y07Classes('clip-empty-row')">
              <text class="clip-empty-text" :class="y07Classes('clip-empty-text')">暂无记录，复制内容后自动添加</text>
            </div>
            <div 
              v-for="(item, index) in clipboardHistory" 
              :key="index"
              class="clip-item"
              @click="pasteFromHistory(index)"
             :class="y07Classes('clip-item')">
              <div class="clip-item-left" :class="y07Classes('clip-item-left')">
                <text class="clip-index-text" :class="y07Classes('clip-index-text')">{{ index + 1 }}</text>
                <text class="clip-item-text" :lines="2" :class="y07Classes('clip-item-text')">{{ clipPreview(item) }}</text>
              </div>
              <div class="clip-item-del" @click.stop="removeClipItem(index)" :class="y07Classes('clip-item-del')">
                <text class="clip-del-icon" :class="y07Classes('clip-del-icon')">×</text>
              </div>
            </div>
          </scroller>
        </div>

        <!-- 扫词键盘 -->
        <div class="keys-area scan-area" v-if="currentLayout === 'scan'" :class="y07Classes('keys-area scan-area')">
          <scroller class="scan-result-scroll" scroll-direction="vertical" show-scrollbar="true" :class="y07Classes('scan-result-scroll')">
            <text class="scan-result-text" :class="y07Classes('scan-result-text')">{{ scanText || '把笔头对准文字，按下笔尖扫描' }}</text>
          </scroller>
          <div class="scan-insert-row" :class="y07Classes('scan-insert-row')">
            <div class="scan-multiline-btn" @click="startMultiLineScan" :class="y07Classes('scan-multiline-btn')">
              <text class="scan-multiline-text" :class="y07Classes('scan-multiline-text')">多行扫描</text>
            </div>
            <div class="scan-insert-btn" @click="insertScanText" :class="y07Classes('scan-insert-btn')">
              <text class="scan-insert-text" :class="y07Classes('scan-insert-text')">插入</text>
            </div>
            <div class="scan-clear-btn" @click="clearScanText" :class="y07Classes('scan-clear-btn')">
              <text class="scan-clear-text" :class="y07Classes('scan-clear-text')">清空</text>
            </div>
          </div>
        </div>

      </div>
    </div>
  </div>
</template>

<script>
import { createScans, SCAN_METHOD_WORD, SCAN_METHOD_MULTI_LINE } from '../../res/scans.js';
import {
  normalizeKeyboardInputMode,
  chooseKeyboardLayout,
  calculateKeyboardLayout,
  normalizeKeyboardScreen,
  beginKeyPress,
  moveKeyPress,
  finishKeyPress,
  extractKeyboardTouchPoint,
  buildKeyboardDisplayLayout,
  cursorIndexFromDisplayPoint,
  moveCursorByVisualLine,
  trimFrequencyMap
} from '../../res/keyboard_core.js';
import { normalizeRimeState, isRimeGenerationCurrent, shouldShowLetterKeyPreview } from '../../res/rime_keyboard_core.js';
import { nativeTarget } from '../../res/version.js';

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
      maxRenderChars: 360,
      userWordFreq: {},
      userBigramFreq: {},
      lastCommittedWord: '',
      userWordDict: [],
      clearConfirmTimer: null,
      freqSaveTimer: null,
      userWordDictSaveTimer: null,
      candidateTimer: null,
      candidateEnrichTimer: null,
      candidateGeneration: 0,
      candidateCache: {},
      candidateCacheOrder: [],
      candidatePerfBuffer: [],
      candidatePerfTimer: null,
      candidateNativeCalls: 0,
      _sessionOptions: null,
      _sessionSettled: false,
      sessionGeneration: 0,
      _candidateTouch: null,
      _suppressedClicks: {},

      inputMode: 'text',
      isY07Portrait: nativeTarget === 'y07',
      sessionPlaceholder: '请输入内容',
      keyboardPreferences: { lastTextLayout: 'cn' },
      screenWidth: 960,
      screenHeight: 266,
      keyPress: { id: '', label: '', character: false, cancelled: false, x: 0, y: 0 },
      cursorDrag: {
        pending: false,
        active: false,
        startX: 0,
        startY: 0,
        lastX: 0,
        lastY: 0,
        layoutCursor: 0,
        generation: 0
      },
      displayScrollOffsetY: 0,
      displayContentRect: null,
      displayClickSuppressedUntil: 0,
      userWordIndex: { cn: {}, t9: {} },

      composingOriginalBuffer: "",
      composingCommittedText: "",
      composingSegments: [],

      // 键盘模式
      useSysKb: false,
      sysKbUuid: null,
      _sysKbHandler: null,
      adaptationConfigs: {
        nativeSoftKeyboard: false,
        keyboardKeyPreviewEnabled: true
      },

      rime: null,
      rimeEngineState: 'idle',
      rimeErrorCategory: '',
      rimeDataVersion: '',
      rimeResourceState: 'checking',
      rimeResourceProgress: 0,
      rimeRepairReason: '',
      rimeSessionId: '',
      rimeSessionSchema: '',
      rimeStatusTimer: null,
      rimeMigrationStarted: false,
      shell: null,
      bridgeReady: false,
      shellReady: false,
      
      selectionActive: false,
      selectionAnchor: -1,

      currentLayout: 'en',
      
      pinyinBuffer: "",
      candidateList: [],
      predictionList: [],

      tabs: [
        { id: 'en', name: '英' },
        { id: 'cn', name: '中' },
        { id: '9', name: '九' },
        { id: 'num', name: '数' },
        { id: 'sym', name: '符' },
        { id: 'edit', name: '编' },
        { id: 'clip', name: '贴' },
        { id: 'scan', name: '扫' }
      ],

      scans: null,
      scanEnabled: false,
      scanning: false,
      scanText: "",
      scanHint: "",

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
        [{label: '|◀', action: 'start'}, {label: '▶|', action: 'end'}, {label: 'Select', action: 'select'}, {label: 'DEL', action: 'backspace', highlight: true}],
        [{label: '清除学习', action: 'clearLearning'}, {label: '', action: 'noop'}, {label: '', action: 'noop'}, {label: '', action: 'noop'}]
      ],

    };
  },
  
  computed: {
    keyboardLayout() {
      return calculateKeyboardLayout(this.screenWidth);
    },
    leftPanelStyle() {
      if (this.isY07Portrait) return { width: '100%', height: '650px' };
      return { width: this.keyboardLayout.styleLeftWidth + 'px' };
    },
    keyboardPanelStyle() {
      if (this.isY07Portrait) return { width: '100%', flex: 1 };
      return { width: this.keyboardLayout.styleKeyboardWidth + 'px' };
    },
    displayContent() {
      if (this.inputMode !== 'password') return this.content || '';
      return new Array((this.content || '').length + 1).join('•');
    },
    keyPreviewAnimationEnabled() {
      return this.adaptationConfigs.keyboardKeyPreviewEnabled !== false;
    },
    keyPreviewVisible() {
      return shouldShowLetterKeyPreview(
        this.currentLayout,
        this.keyPress && this.keyPress.id,
        this.keyPress && this.keyPress.character,
        this.keyPreviewAnimationEnabled
      ) && !this.keyPress.cancelled;
    },
    keyPreviewStyle() {
      var keyboardWidth = this.isY07Portrait ? 936 : this.keyboardLayout.styleKeyboardWidth;
      var labelLength = String(this.keyPress.label || '').length;
      var bubbleWidth = this.keyPress.id.indexOf('candidate-') === 0
        ? Math.max(58, Math.min(118, 30 + labelLength * 18))
        : 58;
      if (this.isY07Portrait) {
        bubbleWidth = this.keyPress.id.indexOf('candidate-') === 0
          ? Math.max(150, Math.min(310, 76 + labelLength * 46))
          : 150;
      }
      var centerX = this.resolveKeyPreviewCenterX();
      var anchorY = Number(this.keyPress.startY || this.keyPress.y || 0);
      if (this.isY07Portrait) anchorY -= 650;
      var bubbleHeight = this.isY07Portrait ? 190 : 78;
      var left = Math.max(4, Math.min(keyboardWidth - bubbleWidth - 4, centerX - bubbleWidth / 2));
      var top = Math.max(2, Math.min(this.screenHeight - bubbleHeight - 2, anchorY - bubbleHeight + 25));
      return {
        left: Math.round(left) + 'px',
        top: Math.round(top) + 'px',
        width: Math.round(bubbleWidth) + 'px',
        transformOrigin: Math.round(bubbleWidth / 2) + 'px ' + bubbleHeight + 'px'
      };
    },
    candidates() {
      return this.pinyinBuffer.length > 0 ? this.candidateList : this.predictionList;
    },
    isChineseLayout() {
      return this.currentLayout === 'cn' || this.currentLayout === '9';
    },
    rimeStatusText() {
      if (this.rimeEngineState === 'error') return '万象拼音资源不可用';
      if (this.rimeResourceState === 'checking' || this.rimeResourceState === 'validating') return '正在检查万象拼音';
      if (this.rimeResourceState === 'extracting' || this.rimeResourceState === 'activating') {
        var prefix = this.rimeRepairReason === 'corrupt' ? '正在修复万象拼音' : '正在安装万象拼音';
        return prefix + (this.rimeResourceProgress > 0 ? ' ' + this.rimeResourceProgress + '%' : '');
      }
      return '正在准备万象拼音';
    },

    displayLayout() {
      var layoutCursor = this.cursorDrag.active ? this.cursorDrag.layoutCursor : this.cursorIdx;
      return buildKeyboardDisplayLayout(this.displayContent || '', layoutCursor, {
        maxChars: this.maxRenderChars,
        width: Math.max(80, (this.isY07Portrait ? 852 : this.keyboardLayout.styleLeftWidth - 38)),
        fontSize: this.isY07Portrait ? 38 : 16,
        markerWidth: this.isY07Portrait ? 54 : 28
      });
    },

    renderLines() {
      var lines = [];
      var layout = this.displayLayout;
      var rows = layout.rows || [];
      var cursor = Math.max(layout.sliceStart, Math.min(layout.sliceEnd, this.cursorIdx));
      var selectStart = -1;
      var selectEnd = -1;
      if (this.selectionActive) {
        selectStart = Math.min(this.selectionAnchor, this.cursorIdx);
        selectEnd = Math.max(this.selectionAnchor, this.cursorIdx);
      }
      for (var rowIndex = 0; rowIndex < rows.length; rowIndex++) {
        var row = rows[rowIndex];
        var currentLine = [];
        if (row.prefixMarker) currentLine.push({ type: 'marker', char: '...', pos: -1, isSelect: false });
        var pendingText = '';
        var pendingStart = -1;
        var pendingSelected = false;
        var flushPending = function () {
          if (!pendingText) return;
          currentLine.push({
            type: 'text',
            char: pendingText,
            isSelect: pendingSelected,
            start: pendingStart,
            pos: pendingStart + pendingText.length
          });
          pendingText = '';
          pendingStart = -1;
        };
        for (var glyphIndex = 0; glyphIndex < row.glyphs.length; glyphIndex++) {
          var glyph = row.glyphs[glyphIndex];
          if (cursor === glyph.start) {
            flushPending();
            currentLine.push({ type: 'cursor', pos: cursor, isSelect: false });
          }
          var isSelect = this.selectionActive && glyph.start >= selectStart && glyph.start < selectEnd;
          if (pendingText && (pendingSelected !== isSelect || pendingText.length >= 24)) flushPending();
          if (!pendingText) { pendingStart = glyph.start; pendingSelected = isSelect; }
          pendingText += glyph.text;
        }
        flushPending();
        var cursorAtRowEnd = cursor === row.end
          && (row.breakType !== 'wrap' || rowIndex === rows.length - 1);
        if (cursorAtRowEnd && !currentLine.some(function (item) { return item.type === 'cursor'; })) {
          currentLine.push({ type: 'cursor', pos: cursor, isSelect: false });
        }
        if (rowIndex === rows.length - 1 && layout.hasSuffixMarker) {
          currentLine.push({ type: 'marker', char: '...', pos: -1, isSelect: false });
        }
        lines.push(currentLine);
      }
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
    try {
      if (this.$page && this.$page.$npage && typeof this.$page.$npage.setSupportTopPanel === 'function') {
        this.$page.$npage.setSupportTopPanel(!1);
      }
    } catch(e) {}
    this.init();
    this.startSession(this.$page && this.$page.loadOptions ? this.$page.loadOptions : this.pageData);
    this.loadClipboardHistory();
    this.$nextTick(this.refreshDisplayContentRect);
  },

  onNewOptions(options) {
    var signature = this.sessionOptionsSignature(options || {});
    if (!this._sessionSettled && signature === this._lastSessionSignature
        && Date.now() - this._sessionStartedAt < 350) return;
    this.startSession(options || {});
  },

  onShow() {
    this.loadClipboardHistory();
    if (this.scanEnabled && this.scans) {
      this.scans.refresh();
    }
  },

  beforeDestroy() {
    try {
      if (this.$page && this.$page.$npage && typeof this.$page.$npage.setSupportTopPanel === 'function') {
        this.$page.$npage.setSupportTopPanel(!0);
      }
    } catch(e) {}
    if (this.clipboardSaveTimer) {
      clearTimeout(this.clipboardSaveTimer);
      this.clipboardSaveTimer = null;
    }
    if (this.candidateTimer) clearTimeout(this.candidateTimer);
    if (this.candidateEnrichTimer) clearTimeout(this.candidateEnrichTimer);
    if (this.candidatePerfTimer) clearTimeout(this.candidatePerfTimer);
    this.clearCursorDrag(false);
    this.clearPendingClickFallbacks();
    this.candidateGeneration++;
      if (this.freqSaveTimer) {
        clearTimeout(this.freqSaveTimer);
        this.freqSaveTimer = null;
      }
      if (this.userWordDictSaveTimer) {
        clearTimeout(this.userWordDictSaveTimer);
        this.userWordDictSaveTimer = null;
      }
      try {
        if (this.Dbase && typeof this.Dbase.write === 'function') {
          this.Dbase.write('tools_keyboard_bigram_freq', this.userBigramFreq);
        }
      } catch(e) {}
    this.flushCandidatePerf();
    this.destroyRimeSession(true);
    if (this.rimeStatusTimer) {
      clearTimeout(this.rimeStatusTimer);
      this.rimeStatusTimer = null;
    }
    this.clearKeyPress();
    this.closeSysKeyboard();
    this.releaseScans();
  },

  methods: {
    y07Classes: function (classNames) {
      if (!this.isY07Portrait) return '';
      return String(classNames || '').split(/\s+/).filter(Boolean).map(function (name) { return 'y07-' + name; }).join(' ');
    },
    sessionOptionsSignature(options) {
      var source = options && typeof options === 'object' ? options : {};
      return [
        String(source.eventName || 'tools_keyboard'),
        String(source.inputMode || 'text'),
        String(source.placeholder || ''),
        source.data === undefined || source.data === null ? '' : String(source.data)
      ].join('\u0001');
    },
    startSession(options) {
      this.closeSysKeyboard();
      if (this.candidateTimer) clearTimeout(this.candidateTimer);
      if (this.candidateEnrichTimer) clearTimeout(this.candidateEnrichTimer);
      this.candidateTimer = null;
      this.candidateEnrichTimer = null;
      this.candidateGeneration++;
      var sessionGeneration = ++this.sessionGeneration;
      // Vue 2 deliberately does not proxy data keys beginning with `_`.
      // Create these private maps on the component instance for every session
      // before a Falcon touch/click pair can arrive.
      this._suppressedClicks = {};
      this.clearPendingClickFallbacks();
      this._lastClickFallbackAt = {};
      this._candidateTouch = null;
      this._activeKeyPress = null;
      this.clearKeyPress();
      this.clearCursorDrag(false);
      this.displayScrollOffsetY = 0;
      this.displayContentRect = null;
      this._sessionOptions = options && typeof options === 'object' ? options : {};
      this._lastSessionSignature = this.sessionOptionsSignature(this._sessionOptions);
      this._sessionStartedAt = Date.now();
      this._sessionSettled = false;
      this.inputMode = normalizeKeyboardInputMode(this._sessionOptions.inputMode || 'text');
      this.sessionPlaceholder = String(this._sessionOptions.placeholder || '请输入内容');
      this.content = this._sessionOptions.data === undefined || this._sessionOptions.data === null
        ? '' : String(this._sessionOptions.data);
      this.cursorIdx = this.content.length;
      this.selectionActive = false;
      this.selectionAnchor = -1;
      this.currentLayout = chooseKeyboardLayout(this.inputMode, this.keyboardPreferences.lastTextLayout);
      this.lastCommittedWord = '';
      this.resetPinyinState(false);
      this.ensureRimeSessionForLayout();
      this.closeScan();
      if (this.adaptationConfigs.nativeSoftKeyboard) {
        this.useSysKb = true;
        var self = this;
        setTimeout(function () {
          if (!self._sessionSettled && sessionGeneration === self.sessionGeneration) self.openSysKeyboard();
        }, 50);
      } else {
        this.useSysKb = false;
      }
      if (this.rimeEngineState === 'starting') this.scheduleRimeStatusPoll();
      this.$nextTick(this.refreshDisplayContentRect);
    },
    getLoadOption(key, fallbackValue) {
      if (this._sessionOptions && this._sessionOptions[key] !== undefined) return this._sessionOptions[key];
      if (this.$page && this.$page.loadOptions && this.$page.loadOptions[key] !== undefined) {
        return this.$page.loadOptions[key];
      }
      if (this.pageData && this.pageData[key] !== undefined) {
        return this.pageData[key];
      }
      return fallbackValue;
    },

    persistKeyboardPreferences() {
      try {
        if (this.Dbase && typeof this.Dbase.write === 'function') {
          this.Dbase.write('tools_keyboard_preferences_v1', this.keyboardPreferences);
        }
      } catch(e) {}
    },
    clearKeyPress() {
      this._activeKeyPress = null;
      if (this.keyPress && this.keyPress.id) {
        this.keyPress = { id: '', label: '', character: false, cancelled: false, x: 0, y: 0 };
      }
      this._candidateTouch = null;
    },
    clearCursorDrag(suppressClick) {
      if (this._cursorLongPressTimer) {
        clearTimeout(this._cursorLongPressTimer);
        this._cursorLongPressTimer = null;
      }
      if (this._cursorDragFrameTimer) {
        clearTimeout(this._cursorDragFrameTimer);
        this._cursorDragFrameTimer = null;
      }
      if (suppressClick && this.cursorDrag && this.cursorDrag.active) {
        this.displayClickSuppressedUntil = Date.now() + 500;
      }
      this.cursorDrag = {
        pending: false,
        active: false,
        startX: 0,
        startY: 0,
        lastX: 0,
        lastY: 0,
        layoutCursor: this.cursorIdx,
        generation: this.sessionGeneration
      };
    },
    displayScrollValue(event) {
      var offset = event && event.contentOffset ? event.contentOffset : event;
      var value = Number(offset && offset.y);
      if (!isFinite(value)) value = Number(event && event.scrollTop);
      if (!isFinite(value)) return this.displayScrollOffsetY;
      return Math.max(0, value < 0 ? -value : value);
    },
    onDisplayScroll(event) {
      if (this.cursorDrag.active) return;
      if (this.cursorDrag.pending) this.clearCursorDrag(false);
      this.displayScrollOffsetY = this.displayScrollValue(event);
    },
    refreshDisplayContentRect() {
      var self = this;
      try {
        var dom = this.$page && this.$page.$dom;
        var target = this.$refs && (this.$refs.displayInner || this.$refs.displayScreen);
        if (!dom || typeof dom.getComponentRect !== 'function' || !target) return;
        dom.getComponentRect(target, function (rect) {
          var size = rect && rect.size ? rect.size : rect;
          if (!size) return;
          var left = Number(size.left);
          var top = Number(size.top);
          var width = Number(size.width);
          var height = Number(size.height);
          if (!(width > 0)) width = Number(size.right) - left;
          if (!(height > 0)) height = Number(size.bottom) - top;
          if (!isFinite(left)) left = 0;
          if (!isFinite(top)) top = 0;
          if (width > 0 && height > 0) self.displayContentRect = { left: left, top: top, width: width, height: height };
        });
      } catch(e) {}
    },
    displayCursorIndexForPoint(point, layout) {
      var source = point || { x: 0, y: 0 };
      var currentLayout = layout || this.displayLayout;
      var rect = this.displayContentRect;
      var contentOriginX = rect ? Number(rect.left) || 0 : 19;
      var contentOriginY = rect ? Number(rect.top) || 0 : 63;
      var localX = Number(source.x || 0) - contentOriginX;
      // getComponentRect and touch coordinates share a coordinate system, but
      // the text layout uses the fixed Falcon design width. Scale only within
      // the measured content box so X7 and S6 hit the same character boundary.
      var layoutWidth = Math.max(80, this.keyboardLayout.styleLeftWidth - 38);
      if (rect && Number(rect.width) > 0) localX *= layoutWidth / Number(rect.width);
      return cursorIndexFromDisplayPoint(layout || this.displayLayout,
        localX,
        Number(source.y || 0) - contentOriginY,
        { lineHeight: 22, scrollTop: this.displayScrollOffsetY });
    },
    applyDisplayCursorDragPoint() {
      if (!this.cursorDrag.active || this.cursorDrag.generation !== this.sessionGeneration) return;
      var next = this.displayCursorIndexForPoint({
        x: this.cursorDrag.lastX,
        y: this.cursorDrag.lastY
      }, this.displayLayout);
      this.cursorIdx = Math.max(0, Math.min(this.content.length, next));
    },
    scheduleDisplayCursorDragPoint() {
      if (this._cursorDragFrameTimer || !this.cursorDrag.active) return;
      var self = this;
      this._cursorDragFrameTimer = setTimeout(function () {
        self._cursorDragFrameTimer = null;
        self.applyDisplayCursorDragPoint();
      }, 16);
    },
    beginDisplayCursorDrag(point) {
      if (this.cursorDrag.active || !this.cursorDrag.pending
          || this.cursorDrag.generation !== this.sessionGeneration) return;
      if (this._cursorLongPressTimer) {
        clearTimeout(this._cursorLongPressTimer);
        this._cursorLongPressTimer = null;
      }
      var latest = point || { x: this.cursorDrag.lastX, y: this.cursorDrag.lastY };
      this.cursorDrag = Object.assign({}, this.cursorDrag, {
        pending: false,
        active: true,
        lastX: Number(latest.x || this.cursorDrag.lastX),
        lastY: Number(latest.y || this.cursorDrag.lastY),
        layoutCursor: this.cursorIdx
      });
      this.displayClickSuppressedUntil = Date.now() + 700;
      this.exitSelectionMode();
      this.applyDisplayCursorDragPoint();
    },
    onDisplayCursorTouch(phase, event) {
      var point = extractKeyboardTouchPoint(event);
      if (phase === 'down') {
        this.clearCursorDrag(false);
        this.refreshDisplayContentRect();
        this.cursorDrag = {
          pending: true,
          active: false,
          startX: point.x,
          startY: point.y,
          lastX: point.x,
          lastY: point.y,
          layoutCursor: this.cursorIdx,
          generation: this.sessionGeneration
        };
        var self = this;
        this._cursorLongPressTimer = setTimeout(function () {
          self._cursorLongPressTimer = null;
          self.beginDisplayCursorDrag();
        }, 360);
        return;
      }
      if (!this.cursorDrag.pending && !this.cursorDrag.active) return;
      if (this.cursorDrag.generation !== this.sessionGeneration) {
        this.clearCursorDrag(false);
        return;
      }
      if (phase === 'move') {
        var dx = point.x - this.cursorDrag.startX;
        var dy = point.y - this.cursorDrag.startY;
        if (this.cursorDrag.pending && Math.sqrt(dx * dx + dy * dy) > 28) {
          this.clearCursorDrag(false);
          return;
        }
        this.cursorDrag = Object.assign({}, this.cursorDrag, { lastX: point.x, lastY: point.y });
        if (this.cursorDrag.active) this.scheduleDisplayCursorDragPoint();
        return;
      }
      if (phase === 'up' && this.cursorDrag.active) {
        if (point.x !== 0 || point.y !== 0) {
          this.cursorDrag = Object.assign({}, this.cursorDrag, { lastX: point.x, lastY: point.y });
        }
        this.applyDisplayCursorDragPoint();
        this.clearCursorDrag(true);
        return;
      }
      this.clearCursorDrag(phase === 'cancel' && this.cursorDrag.active);
    },
    onDisplayLongPress(event) {
      if (!this.cursorDrag.pending || this.cursorDrag.active) return;
      var point = extractKeyboardTouchPoint(event);
      var hasCoordinate = point.x !== 0 || point.y !== 0;
      this.beginDisplayCursorDrag(hasCoordinate ? point : null);
    },
    clearPendingClickFallbacks() {
      var pending = this._pendingClickFallbacks || {};
      for (var id in pending) {
        if (!Object.prototype.hasOwnProperty.call(pending, id)) continue;
        try { clearTimeout(pending[id]); } catch(e) {}
      }
      this._pendingClickFallbacks = {};
    },
    cancelPendingClickFallback(id) {
      var key = String(id || '');
      var pending = this._pendingClickFallbacks || {};
      if (!pending[key]) return;
      try { clearTimeout(pending[key]); } catch(e) {}
      delete pending[key];
    },
    scheduleClickFallback(id, callback) {
      var key = String(id || '');
      var now = Date.now();
      if (!key || Number((this._suppressedClicks || {})[key]) > now) return;
      if (!this._lastClickFallbackAt) this._lastClickFallbackAt = {};
      if (now - Number(this._lastClickFallbackAt[key] || 0) < 80) return;
      this._lastClickFallbackAt[key] = now;
      callback();
    },
    isKeyPressed(id) {
      return !!(this.keyPress && this.keyPress.id === String(id || '') && !this.keyPress.cancelled);
    },
    resolveKeyPreviewCenterX() {
      var id = String(this.keyPress && this.keyPress.id || '');
      var width = this.keyboardLayout.styleKeyboardWidth;
      var fallback = Number(this.keyPress && (this.keyPress.startX || this.keyPress.x) || 0)
        - this.keyboardLayout.styleLeftWidth;
      var center = function (column, columns, inset) {
        var padding = Number(inset || 0);
        return padding + (Number(column) + 0.5) * ((width - padding * 2) / columns);
      };
      var prefix = id.slice(0, 3);
      if (prefix === 'en-' || prefix === 'cn-') {
        var letter = id.slice(3).toLowerCase();
        var row = this.keysRow1.indexOf(letter);
        if (row >= 0) return center(row, 10, 0);
        row = this.keysRow2.indexOf(letter);
        if (row >= 0) return center(row, 9, 15);
        row = this.keysRow3.indexOf(letter);
        if (row >= 0) return center(row + 1, 9, 0);
      }
      if (id.indexOf('t9-') === 0) {
        var t9Columns = { '2': 2, '3': 3, '4': 1, '5': 2, '6': 3, '7': 1, '8': 2, '9': 3 };
        var digit = id.slice(3);
        if (t9Columns[digit] !== undefined) return center(t9Columns[digit], 4, 0);
      }
      if (id.indexOf('num-') === 0) {
        var numberLabel = id.slice(4);
        for (var numberRow = 0; numberRow < this.numPadRows.length; numberRow++) {
          for (var numberColumn = 0; numberColumn < this.numPadRows[numberRow].length; numberColumn++) {
            if (String(this.numPadRows[numberRow][numberColumn].label) === numberLabel) {
              return center(numberColumn, 5, 0);
            }
          }
        }
      }
      if (id.indexOf('sym-') === 0) {
        var symbolIndex = this.currentSymbolSet.indexOf(id.slice(4));
        if (symbolIndex >= 0) return center(symbolIndex % 5, 5, 0);
      }
      return Math.max(0, Math.min(width, fallback));
    },
    performVirtualKeyAction(kind, value) {
      if (kind === 'insert') this.insert(String(value === undefined ? '' : value));
      else if (kind === 'pinyin') this.handlePinyinInput(String(value || ''));
      else if (kind === 'generic') this.handleGenericInput(value || {});
      else if (kind === 'back') this.deleteLogic();
      else if (kind === 'cnBack') this.handleCNBackspace();
      else if (kind === 'space') this.handleCNSpace();
      else if (kind === 'enter') this.handleCNEnter();
      else if (kind === 'shift') this.toggleShift();
      else if (kind === 'filter') this.toggleFilter();
      else if (kind === 'layout') this.switchLayout(String(value || 'en'));
    },
    deferVirtualKeyAction(kind, value) {
      if (this._sessionSettled) return;
      this.performVirtualKeyAction(kind, value);
    },
    updateKeyPressMovement(event, cancelDistance) {
      var current = this._activeKeyPress;
      if (!current || !current.id) return;
      var next = moveKeyPress(current, event, cancelDistance);
      this._activeKeyPress = next;
      // The preview is anchored to the key-down position, so stationary touch
      // samples do not need to invalidate the whole keyboard tree. Only the
      // transition to cancelled changes anything visible or semantic.
      if (this.keyPress && this.keyPress.id === current.id
          && !!next.cancelled !== !!current.cancelled) this.keyPress = next;
    },
    onVirtualKeyTouch(phase, id, label, kind, value, event, character) {
      if (phase === 'down') {
        this.cancelPendingClickFallback(id);
        this._suppressedClicks[String(id || '')] = Date.now() + 700;
        var press = beginKeyPress(id, label, character === true, event, Date.now());
        this._activeKeyPress = press;
        if (shouldShowLetterKeyPreview(this.currentLayout, press.id, press.character, this.keyPreviewAnimationEnabled)) {
          this.keyPress = press;
        }
        return;
      }
      if (!this._activeKeyPress || this._activeKeyPress.id !== String(id || '')) return;
      if (phase === 'move') {
        this.updateKeyPressMovement(event, 34);
        return;
      }
      var finished = finishKeyPress(this._activeKeyPress, phase === 'cancel');
      this.cancelPendingClickFallback(finished.id);
      this._suppressedClicks[finished.id] = Date.now() + 420;
      this.clearKeyPress();
      if (finished.commit) this.deferVirtualKeyAction(kind, value);
    },
    onVirtualKeyClick(id, kind, value) {
      var key = String(id || '');
      var self = this;
      this.scheduleClickFallback(key, function () {
        self.performVirtualKeyAction(kind, value);
      });
    },
    onCandidateTouch(phase, candidate, event) {
      var word = candidate && candidate.word ? candidate.word : '';
      var id = 'candidate-' + String(candidate && candidate.rimeIndex !== undefined ? candidate.rimeIndex : '') + '-' + word;
      if (phase === 'down') {
        this.cancelPendingClickFallback(id);
        this._suppressedClicks[id] = Date.now() + 700;
        this._candidateTouch = candidate;
        this._activeKeyPress = beginKeyPress(id, word, false, event, Date.now());
        return;
      }
      if (!this._activeKeyPress || this._activeKeyPress.id !== id) return;
      if (phase === 'move') {
        this.updateKeyPressMovement(event, 38);
        return;
      }
      var finished = finishKeyPress(this._activeKeyPress, phase === 'cancel');
      this.cancelPendingClickFallback(finished.id);
      this._suppressedClicks[id] = Date.now() + 420;
      var selected = this._candidateTouch;
      this.clearKeyPress();
      if (finished.commit && !this._sessionSettled) this.selectCandidate(selected);
    },

    rebuildUserWordIndexes() {
      var index = { cn: {}, t9: {} };
      var add = function (target, key, item, type) {
        if (!key) return;
        for (var len = 1; len <= key.length; len++) {
          var prefix = key.slice(0, len);
          if (!target[prefix]) target[prefix] = [];
          if (target[prefix].length < 80) target[prefix].push({ item: item, key: key, type: type });
        }
      };
      for (var i = 0; i < this.userWordDict.length; i++) {
        var item = this.userWordDict[i];
        add(index.cn, item.pinyin, item, 'full');
        add(index.cn, item.initials, item, 'initials');
        add(index.t9, item.t9, item, 'full');
        add(index.t9, item.t9Initials, item, 'initials');
      }
      this.userWordIndex = index;
    },
    getCandidateCache(key) {
      if (!Object.prototype.hasOwnProperty.call(this.candidateCache, key)) return null;
      var idx = this.candidateCacheOrder.indexOf(key);
      if (idx >= 0) this.candidateCacheOrder.splice(idx, 1);
      this.candidateCacheOrder.push(key);
      return this.candidateCache[key].slice(0, 20);
    },
    setCandidateCache(key, value) {
      this.candidateCache[key] = (value || []).slice(0, 20);
      var idx = this.candidateCacheOrder.indexOf(key);
      if (idx >= 0) this.candidateCacheOrder.splice(idx, 1);
      this.candidateCacheOrder.push(key);
      while (this.candidateCacheOrder.length > 96) {
        var oldest = this.candidateCacheOrder.shift();
        delete this.candidateCache[oldest];
      }
    },
    startRimeEngine() {
      if (!this.rime) return;
      try {
        var status = this.rime.start({ fullSchema: 'loli_wanxiang_pure', t9Schema: 'loli_wanxiang_t9' }) || {};
        this.applyRimeEngineStatus(status);
      } catch(e) {
        this.rimeEngineState = 'error';
        this.rimeErrorCategory = 'start_failed';
      }
      this.scheduleRimeStatusPoll();
    },
    retryRime() {
      this.destroyRimeSession(false);
      this.rimeEngineState = 'starting';
      this.rimeErrorCategory = '';
      this.startRimeEngine();
    },
    applyRimeEngineStatus(status) {
      status = status && typeof status === 'object' ? status : {};
      this.rimeEngineState = String(status.state || 'starting');
      this.rimeDataVersion = String(status.dataVersion || '');
      this.rimeResourceState = String(status.resourceState || 'checking');
      this.rimeResourceProgress = Math.max(0, Math.min(100, Number(status.resourceProgress || 0)));
      this.rimeRepairReason = String(status.repairReason || '');
      this.rimeErrorCategory = String(status.errorCategory || '');
      if (this.rimeEngineState === 'ready') {
        this.ensureRimeSessionForLayout();
        this.migrateLegacyWordsOnce();
      }
    },
    scheduleRimeStatusPoll() {
      if (this.rimeStatusTimer) clearTimeout(this.rimeStatusTimer);
      if (!this.rime || this.rimeEngineState === 'ready') return;
      var self = this;
      var generation = this.sessionGeneration;
      this.rimeStatusTimer = setTimeout(function () {
        self.rimeStatusTimer = null;
        if (!self.rime || generation !== self.sessionGeneration) return;
        try { self.applyRimeEngineStatus(self.rime.getStatus() || {}); }
        catch(e) { self.rimeEngineState = 'error'; self.rimeErrorCategory = 'status_failed'; }
        if (self.rimeEngineState === 'starting') self.scheduleRimeStatusPoll();
      }, 120);
    },
    destroyRimeSession(sync) {
      var sessionId = this.rimeSessionId;
      this.rimeSessionId = '';
      this.rimeSessionSchema = '';
      if (!this.rime) return;
      if (sessionId) {
        try { this.rime.destroySession(sessionId); } catch(e) {}
      }
      if (sync === true) {
        try { this.rime.syncUserData(); } catch(e) {}
      }
    },
    ensureRimeSessionForLayout() {
      if (!this.isChineseLayout) {
        this.destroyRimeSession(false);
        return false;
      }
      if (!this.rime || this.rimeEngineState !== 'ready') return false;
      var schema = this.currentLayout === '9' ? 't9' : 'full';
      if (this.rimeSessionId && this.rimeSessionSchema === schema) return true;
      this.destroyRimeSession(false);
      try {
        var created = this.rime.createSession({ schema: schema }) || {};
        if (created.ok && created.sessionId) {
          this.rimeSessionId = String(created.sessionId);
          this.rimeSessionSchema = schema;
          return true;
        }
        this.rimeEngineState = String(created.state || 'error');
        this.rimeErrorCategory = String(created.errorCategory || 'session_failed');
      } catch(e) {
        this.rimeEngineState = 'error';
        this.rimeErrorCategory = 'session_failed';
      }
      return false;
    },
    applyRimeState(state, generation) {
      if (!isRimeGenerationCurrent(generation, this.sessionGeneration)) return;
      var normalized = normalizeRimeState(state);
      if (normalized.errorCategory && normalized.errorCategory !== 'page_boundary') {
        this.rimeErrorCategory = normalized.errorCategory;
      }
      this.pinyinBuffer = normalized.composition;
      this.candidateList = normalized.candidates;
      if (normalized.commit) {
        var committed = normalized.commit;
        this.insertLogic(committed);
        this.recordWordFrequency(committed);
        this.predictionList = this.buildNextWordPredictions(committed);
      } else if (this.pinyinBuffer) {
        this.predictionList = [];
      }
    },
    processRimeKey(keyCode, modifiers) {
      if (!this.ensureRimeSessionForLayout()) return false;
      var generation = this.sessionGeneration;
      try {
        this.candidateNativeCalls++;
        this.applyRimeState(this.rime.processKey(this.rimeSessionId, keyCode, modifiers || 0), generation);
        return true;
      } catch(e) {
        this.rimeErrorCategory = 'process_failed';
        return false;
      }
    },
    migrateLegacyWordsOnce() {
      if (this.rimeMigrationStarted || !this.rime || this.rimeEngineState !== 'ready') return;
      this.rimeMigrationStarted = true;
      var entries = [];
      var source = Array.isArray(this.userWordDict) ? this.userWordDict : [];
      for (var i = 0; i < source.length && entries.length < 500; i++) {
        var item = source[i] || {};
        if (!item.word || !item.pinyin || /^\d+$/.test(String(item.pinyin))) continue;
        entries.push({
          text: String(item.word),
          code: String(item.pinyin).toLowerCase(),
          weight: Math.max(1, Number(item.frequency || this.userWordFreq[item.word] || 1))
        });
      }
      var self = this;
      setTimeout(function () {
        try {
          var result = self.rime.importLegacyWords({ migrationId: 'rime_legacy_import_v1', entries: entries }) || {};
          if (result.ok && self.Dbase && typeof self.Dbase.write === 'function') {
            self.Dbase.write('rime_legacy_import_v1', {
              state: 'success', imported: Number(result.imported || 0), skipped: Number(result.skipped || 0)
            });
            // librime owns candidate learning after migration. Keep the old
            // database records as evidence, but release their JS copies.
            self.userWordFreq = {};
            self.userWordDict = [];
          }
        } catch(e) {
          self.rimeMigrationStarted = false;
        }
      }, 0);
    },
    flushCandidatePerf() {
      if (!this.candidatePerfBuffer.length || !this.Dbase || typeof this.Dbase.write !== 'function') return;
      try {
        var oldRecords = this.Dbase.read('tools_keyboard_perf');
        if (!Array.isArray(oldRecords)) oldRecords = [];
        this.Dbase.write('tools_keyboard_perf', oldRecords.concat(this.candidatePerfBuffer).slice(-80));
        this.candidatePerfBuffer = [];
      } catch(e) {}
    },
    clearLocalLearning() {
      this.destroyRimeSession(false);
      var rimeCleared = false;
      try {
        var clearResult = this.rime && this.rime.clearLearning ? this.rime.clearLearning() : null;
        rimeCleared = !!(clearResult && clearResult.ok);
      } catch(e) {}
      this.userWordFreq = {};
      this.userBigramFreq = {};
      this.userWordDict = [];
      this.rebuildUserWordIndexes();
      try {
        if (this.Dbase && typeof this.Dbase.write === 'function') {
          this.Dbase.write('tools_keyboard_user_freq', {});
          this.Dbase.write('tools_keyboard_bigram_freq', {});
          this.Dbase.write('tools_keyboard_user_dict', []);
          this.Dbase.write('rime_legacy_import_v1', { state: 'user_cleared', rimeCleared: rimeCleared });
        }
      } catch(e) {}
      this.rimeMigrationStarted = true;
      this.ensureRimeSessionForLayout();
    },

    emitKeyboardResult(value, cancelled) {
      if (this._sessionSettled) return;
      this._sessionSettled = true;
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
          this.rime = M.RimeIme || (M.default && M.default.RimeIme);
          if (this.rime) {
            this.bridgeReady = true;
            this.startRimeEngine();
          } else {
            this.rimeEngineState = 'error';
            this.rimeErrorCategory = 'bridge_unavailable';
          }
          if (M.Shell) {
            this.shell = M.Shell;
            this.shellReady = !!M.Shell.exec;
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
              this.userBigramFreq = this.Dbase.read('tools_keyboard_bigram_freq') || {};
              var migration = this.Dbase.read('rime_legacy_import_v1');
              var migrationState = migration && typeof migration === 'object' ? String(migration.state || '') : '';
              if (migrationState !== 'success' && migrationState !== 'user_cleared') {
                this.userWordFreq = this.Dbase.read('tools_keyboard_user_freq') || {};
                this.userWordDict = this.normalizeUserWordDict(this.Dbase.read('tools_keyboard_user_dict'));
              }
              var preferences = this.Dbase.read('tools_keyboard_preferences_v1');
              if (preferences && typeof preferences === 'object') {
                this.keyboardPreferences = Object.assign({}, this.keyboardPreferences, preferences);
              }
            }
          } catch(e) {}
          try {
            if (M.Shell && typeof M.Shell.getScreenSize === 'function') {
              var screen = M.Shell.getScreenSize() || {};
              var logicalScreen = normalizeKeyboardScreen(screen.width, screen.height, screen.rotation);
              this.screenWidth = logicalScreen.width;
              this.screenHeight = logicalScreen.height;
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
      self.closeSysKeyboard();
      var generation = self.sessionGeneration;
      // startTextEdit 的默认 config，JSON.stringify 传给 native
      self.sysKbUuid = g.startTextEdit(JSON.stringify({
        text: self.content || '',
        placeholder: self.sessionPlaceholder || '请输入内容',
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
        if (uuid !== self.sysKbUuid || generation !== self.sessionGeneration || self._sessionSettled) return;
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
      this.predictionList = [];
      char = char.toLowerCase();
      if (this.currentLayout === '9') {
        var digit = this.charToT9Digit(char);
        this.processRimeKey(digit.charCodeAt(0), 0);
        return;
      }
      if (char && char.length === 1) this.processRimeKey(char.charCodeAt(0), 0);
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
    derivePinyinInitials(pinyin, word) {
      var normalized = this.normalizePinyinInput(pinyin, false);
      if (!normalized || !word) return '';
      var segResults = this.segPinyinFull(normalized);
      var best = null;
      var bestScore = -1;
      for (var i = 0; i < segResults.length; i++) {
        var result = segResults[i];
        if (!result.complete || !result.segs || result.segs.length !== word.length) continue;
        var score = this.scoreSeg(result);
        if (score > bestScore) {
          best = result.segs;
          bestScore = score;
        }
      }
      if (!best) return '';
      var initials = '';
      for (var j = 0; j < best.length; j++) initials += best[j].slice(0, 1);
      return initials;
    },
    normalizeUserWordDict(rawList) {
      var list = Array.isArray(rawList) ? rawList : [];
      var normalized = [];
      var seen = {};
      for (var i = 0; i < list.length; i++) {
        var item = list[i] || {};
        var word = typeof item.word === 'string' ? item.word : '';
        var pinyin = this.normalizePinyinInput(item.pinyin, true);
        var initials = this.normalizePinyinInput(item.initials, true);
        if (!word || !pinyin) continue;
        var isT9 = /^\d+$/.test(pinyin);
        if (!isT9) initials = this.derivePinyinInitials(pinyin, word) || initials;
        if (!initials) initials = pinyin.slice(0, 1);
        var key = word + '\u0000' + pinyin;
        if (seen[key]) continue;
        seen[key] = true;
        normalized.push({
          word: word,
          pinyin: pinyin,
          initials: initials,
          t9: isT9 ? pinyin : this.convertToT9Key(pinyin),
          t9Initials: isT9 ? initials : this.convertToT9Key(initials)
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
      // librime is the sole owner of Chinese candidate learning. Rebuilding
      // the legacy JS indexes here made every commit slower without affecting
      // the candidates shown by Rime.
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
      var isT9 = /^\d+$/.test(pinyin || '');
      var normalizedPinyin = this.normalizePinyinInput(pinyin, isT9);
      var normalizedInitials = this.normalizePinyinInput(initials, isT9);
      if (!word || normalizedPinyin.length < 1) return;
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
        existing.t9 = isT9 ? normalizedPinyin : this.convertToT9Key(normalizedPinyin);
        existing.t9Initials = isT9 ? normalizedInitials : this.convertToT9Key(normalizedInitials);
      } else {
        this.userWordDict.unshift({
          word: word,
          pinyin: normalizedPinyin,
          initials: normalizedInitials,
          t9: isT9 ? normalizedPinyin : this.convertToT9Key(normalizedPinyin),
          t9Initials: isT9 ? normalizedInitials : this.convertToT9Key(normalizedInitials)
        });
        if (this.userWordDict.length > 500) {
          this.userWordDict = this.userWordDict.slice(0, 500);
        }
      }
      this.rebuildUserWordIndexes();
      this.scheduleUserWordDictSave();
    },
    updateCandidates() {},
    computeCandidatesNow() {},
    recordCandidatePerf(inputLength, candidateCount, startedAt, cacheHit) {
      this.candidatePerfBuffer.push({
          inputLength: Math.max(0, Number(inputLength) || 0),
          candidateCount: Math.max(0, Number(candidateCount) || 0),
          elapsed: startedAt ? Math.max(0, Date.now() - Number(startedAt)) : 0,
          cacheHit: cacheHit === true,
          nativeCalls: Math.max(0, Number(this.candidateNativeCalls) || 0)
      });
      if (this.candidatePerfBuffer.length > 24) this.candidatePerfBuffer = this.candidatePerfBuffer.slice(-24);
      if (this.candidatePerfTimer) return;
      var self = this;
      this.candidatePerfTimer = setTimeout(function () {
        self.candidatePerfTimer = null;
        self.flushCandidatePerf();
      }, 3000);
    },

    charToT9Digit(c) {
      if (['a','b','c'].includes(c)) return '2'; if (['d','e','f'].includes(c)) return '3';
      if (['g','h','i'].includes(c)) return '4'; if (['j','k','l'].includes(c)) return '5';
      if (['m','n','o'].includes(c)) return '6'; if (['p','q','r','s'].includes(c)) return '7';
      if (['t','u','v'].includes(c)) return '8'; if (['w','x','y','z'].includes(c)) return '9'; return '0';
    },

    handleCNBackspace() {
      if (this.pinyinBuffer.length > 0) {
        this.processRimeKey(0xff08, 0);
      } else { this.deleteLogic(); }
    },

    estimateSystemConsumeLength(word, buffer) { return buffer ? buffer.length : 0; },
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
      if (item.prediction === true) {
        this.insertLogic(word);
        this.recordWordFrequency(word);
        this.predictionList = this.buildNextWordPredictions(word);
        return;
      }
      if (!word || !this.rimeSessionId || item.source !== 'rime') return;
      var generation = this.sessionGeneration;
      try {
        this.applyRimeState(this.rime.selectCandidate(this.rimeSessionId, Number(item.rimeIndex || 0)), generation);
      } catch(e) { this.rimeErrorCategory = 'candidate_failed'; }
    },
    buildNextWordPredictions(word) {
      var map = {
        '你': ['好', '们', '的'], '你好': ['啊', '，', '！'], '我': ['们', '的', '是'],
        '我们': ['一起', '可以', '去'], '中国': ['人', '的', '文化'], '今天': ['天气', '晚上', '可以'],
        '谢谢': ['你', '大家', '！'], '可以': ['的', '吗', '了'], '好的': ['，', '谢谢', '。']
      };
      var list = [];
      var learned = [];
      var prefix = String(word || '') + '\u0001';
      for (var bigramKey in this.userBigramFreq) {
        if (!Object.prototype.hasOwnProperty.call(this.userBigramFreq, bigramKey) || bigramKey.indexOf(prefix) !== 0) continue;
        learned.push({ word: bigramKey.slice(prefix.length), count: Number(this.userBigramFreq[bigramKey]) || 0 });
      }
      learned.sort(function (a, b) { return b.count - a.count; });
      for (var learnedIdx = 0; learnedIdx < Math.min(learned.length, 5); learnedIdx++) list.push(learned[learnedIdx].word);
      list = list.concat(map[word] || []);
      var out = [];
      var seen = {};
      for (var i = 0; i < list.length && out.length < 8; i++) {
        if (!list[i] || seen[list[i]]) continue;
        seen[list[i]] = true;
        out.push({ word: list[i], prediction: true, rank: 100 - out.length });
      }
      return out;
    },
    recordWordFrequency(word) {
      if (this.inputMode === 'password' || this.inputMode === 'number') return;
      if (this.lastCommittedWord && word) {
        var bigramKey = this.lastCommittedWord + '\u0001' + word;
        this.userBigramFreq[bigramKey] = (this.userBigramFreq[bigramKey] || 0) + 1;
      }
      this.lastCommittedWord = word || '';
      
      if (this.freqSaveTimer) clearTimeout(this.freqSaveTimer);
      this.freqSaveTimer = setTimeout(() => {
        try {
          let bigramKeys = Object.keys(this.userBigramFreq);
          if (bigramKeys.length > 400) {
            let bigrams = bigramKeys.map(k => ({ k: k, f: this.userBigramFreq[k] }));
            bigrams.sort((a, b) => b.f - a.f);
            let nextBigrams = {};
            bigrams.slice(0, 300).forEach(e => nextBigrams[e.k] = e.f);
            this.userBigramFreq = nextBigrams;
          }
          if (this.Dbase && typeof this.Dbase.write === 'function') {
            this.Dbase.write('tools_keyboard_bigram_freq', this.userBigramFreq);
          }
        } catch(e) {}
      }, 1000);
    },
    resetPinyinState(shouldLearnCurrentWord) {
      if (this.rime && this.rimeSessionId) {
        try { this.rime.clearComposition(this.rimeSessionId); } catch(e) {}
      }
      this.pinyinBuffer = "";
      this.candidateList = [];
      this.predictionList = [];
      if (shouldLearnCurrentWord === true) this.finalizeCompositionSession();
      else this.clearCompositionSession();
    },
    onCandidateTap(event, candidate) {
      var id = 'candidate-' + String(candidate && candidate.rimeIndex !== undefined ? candidate.rimeIndex : '') + '-' + (candidate && candidate.word ? candidate.word : '');
      var self = this;
      this.scheduleClickFallback(id, function () {
        self.selectCandidate(candidate);
      });
    },
    handleCNSpace() {
      if (this.pinyinBuffer.length > 0) this.processRimeKey(0x20, 0);
      else this.insert(' ');
    },
    handleCNEnter() {
      if (this.pinyinBuffer.length > 0) {
        this.processRimeKey(0xff0d, 0);
      }
      this.insert('\n');
    },

    switchLayout(id) {
      this.clearPendingClickFallbacks();
      this.clearKeyPress();
      this.resetPinyinState(); this.destroyRimeSession(false); this.exitSelectionMode();
      if (this.currentLayout === 'scan' && id !== 'scan') this.closeScan();
      this.currentLayout = id;
      this.ensureRimeSessionForLayout();
      if (this.inputMode === 'text' && ['cn', '9', 'en'].indexOf(id) >= 0) {
        this.keyboardPreferences.lastTextLayout = id;
        this.persistKeyboardPreferences();
      }
      if (id === 'scan' && !this.scanEnabled) this.startWordScan();
    },

    ensureScans() {
      if (this.scans) return this.scans;
      var s = createScans();
      if (!s.available()) {
        this.scanHint = 'global 模块不可用，无法扫词';
        return null;
      }
      var self = this;
      s.on('ocrStart', function () {
        self.scanning = true;
        self.scanHint = '';
      });
      // OCR 原文优先，查词结果只在没拿到原文时兜底
      s.on('ocrResult', function (text) {
        self.scanning = false;
        self.scanText = text;
        self.scanHint = '';
      });
      s.on('wordResult', function (text) {
        self.scanning = false;
        if (!self.scanText) self.scanText = text;
      });
      s.on('error', function (msg) {
        self.scanning = false;
        self.scanHint = '扫描异常: ' + msg;
      });
      this.scans = s;
      return s;
    },

    startScanWith(scanMethod) {
      var s = this.ensureScans();
      if (!s) return;
      this.scanText = "";
      this.scanHint = '';
      if (!s.start(scanMethod)) {
        this.scanEnabled = false;
        if (!this.scanHint) this.scanHint = '启用扫词失败';
        return;
      }
      this.scanEnabled = true;
      this.scanning = true;
    },

    startWordScan() { this.startScanWith(SCAN_METHOD_WORD); },
    startMultiLineScan() { this.startScanWith(SCAN_METHOD_MULTI_LINE); },

    closeScan() {
      if (this.scans) this.scans.disable();
      this.scanEnabled = false;
      this.scanning = false;
      this.scanHint = '';
    },

    insertScanText() {
      if (!this.scanText) return;
      this.insertLogic(this.scanText);
      this.scanText = "";
    },

    clearScanText() {
      this.scanText = "";
      this.scanHint = '';
    },

    releaseScans() {
      if (!this.scans) return;
      try { this.scans.release(); } catch(e) {}
      this.scans = null;
      this.scanEnabled = false;
      this.scanning = false;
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
         var columns = Math.max(8, Math.floor((this.keyboardLayout.leftWidth - 36) / 9));
         this.cursorIdx = moveCursorByVisualLine(this.content, this.cursorIdx, direction, columns);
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
        case 'clearLearning':
          if (item.label === '清除学习') {
            item.label = '再次确认';
            var self = this;
            setTimeout(function () { if (item.label === '再次确认') item.label = '清除学习'; }, 1800);
          } else {
            this.clearLocalLearning();
            item.label = '清除学习';
          }
          break;
        case 'noop': break;
      }
    },

    confirmAndReturn() {
      this.flushCandidatePerf();
      this.closeSysKeyboard();
      this.emitKeyboardResult(this.content, false);
      if (this.$page && typeof this.$page.finish === 'function') this.$page.finish();
    },

    cancelAndReturn() {
      this.flushCandidatePerf();
      this.closeSysKeyboard();
      this.emitKeyboardResult('', true);
      if (this.$page && typeof this.$page.finish === 'function') this.$page.finish();
    },

    onCharTap(item, event) {
      this._charTapped = true;
      var self = this;
      setTimeout(function () { self._charTapped = false; }, 0);
      if (Date.now() < this.displayClickSuppressedUntil) return;
      if (item.type === 'cursor') {
        return;
      }
      if (typeof item.pos !== 'number' || item.pos < 0) return;
      var point = extractKeyboardTouchPoint(event);
      var hasCoordinate = point.x !== 0 || point.y !== 0;
      this.cursorIdx = hasCoordinate
        ? this.displayCursorIndexForPoint(point, this.displayLayout)
        : item.pos;
    },

    onDisplayTap() {
      if (this._charTapped) {
        this._charTapped = false;
        return;
      }
      if (Date.now() < this.displayClickSuppressedUntil) return;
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

.keyboard-phone-portrait {
  flex-direction: column;
  border-width: 0;
}

.y07-left-panel {
  width: 100%;
  height: 650px;
  border-right-width: 0;
  border-bottom-width: 2px;
  border-bottom-color: #2a2a2a;
  flex-shrink: 0;
}

.y07-action-bar {
  height: 208px;
  padding-top: 83px;
  padding-left: 42px;
  padding-right: 42px;
}

.y07-action-btn,
.y07-action-btn-sys {
  min-width: 156px;
  min-height: 125px;
  justify-content: center;
  align-items: center;
}

.y07-action-btn-text,
.y07-sys-text { font-size: 40px; }
.y07-display-screen { margin: 20px 42px 10px; border-radius: 16px; }
.y07-display-inner { padding: 22px; }
.y07-display-line { min-height: 52px; }
.y07-char-box { min-height: 52px; }
.y07-char-text { font-size: 38px; }
.y07-marker-text { font-size: 30px; }
.y07-cursor-caret { width: 5px; height: 48px; }
.y07-nav-toolbar { height: 125px; padding: 8px 42px; }
.y07-nav-btn { min-height: 104px; border-radius: 18px; margin-left: 6px; margin-right: 6px; }
.y07-nav-icon { font-size: 36px; }
.y07-keyboard-panel { width: 100%; flex: 1; }
.y07-top-bar-container { height: 112px; }
.y07-tab-item { min-width: 104px; }
.y07-tab-text { font-size: 36px; }
.y07-candidate-word { min-height: 92px; padding-left: 26px; padding-right: 26px; border-radius: 16px; }
.y07-candidate-text,
.y07-pinyin-text { font-size: 36px; }
.y07-close-candidate { width: 112px; }
.y07-close-icon { font-size: 52px; }
.y07-keys-container { padding: 8px 10px 83px; }
.y07-key { min-height: 125px; border-radius: 18px; margin: 5px; }
.y07-key-text { font-size: 42px; }
.y07-special-text,
.y07-action-text,
.y07-small-text { font-size: 36px; }
.y07-t9-main { font-size: 38px; }
.y07-t9-sub { font-size: 26px; }
.y07-row-padded { padding-left: 38px; padding-right: 38px; }
.y07-key-preview-bubble { height: 190px; }
.y07-key-preview-cap { height: 142px; border-radius: 22px; }
.y07-key-preview-bridge { width: 72px; height: 48px; border-bottom-left-radius: 12px; border-bottom-right-radius: 12px; }
.y07-key-preview-text { font-size: 68px; }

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

.display-screen-dragging {
  border-color: #00aaff;
  background-color: #03090d;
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
.key-preview-bubble {
  position: absolute;
  height: 78px;
  flex-direction: column;
  align-items: center;
  z-index: 500;
  animation-name: keyPreviewExpandFromKey;
  animation-duration: 90ms;
  animation-timing-function: cubic-bezier(0.2, 0.8, 0.2, 1);
  animation-fill-mode: both;
}
.key-preview-cap {
  width: 100%;
  height: 58px;
  border-radius: 7px;
  background-color: #4b4b4f;
  border-width: 1px;
  border-color: #66666c;
  justify-content: center;
  align-items: center;
}
.key-preview-bridge {
  width: 32px;
  height: 20px;
  margin-top: -2px;
  background-color: #4b4b4f;
  border-left-width: 1px;
  border-right-width: 1px;
  border-bottom-width: 1px;
  border-color: #66666c;
  border-bottom-left-radius: 4px;
  border-bottom-right-radius: 4px;
}
.key-preview-text { color: #f2f2f4; font-size: 28px; font-weight: bold; }
@keyframes keyPreviewExpandFromKey {
  from { opacity: 0.35; transform: translateY(12px) scaleX(0.88) scaleY(0.35); }
  to { opacity: 1; transform: translateY(-3px) scaleX(1) scaleY(1); }
}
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
.rime-status-box { position: absolute; top: 0; left: 0; right: 0; bottom: 0; z-index: 100; flex-direction: row; align-items: center; justify-content: center; background-color: #2d2d2d; }
.rime-status-text { color: #dddddd; font-size: 14px; }
.rime-retry { margin-left: 12px; padding-left: 12px; padding-right: 12px; height: 28px; border-radius: 14px; align-items: center; justify-content: center; background-color: #e75a84; }
.rime-retry-text { color: #ffffff; font-size: 13px; }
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
.key-pressed {
  background-color: #4b4b4f;
  border-width: 1px;
  border-color: #66666c;
  transform: translateY(-2px);
  transition-property: transform;
  transition-duration: 55ms;
  transition-timing-function: ease-out;
}
.key:active, .nav-btn:active, .action-btn:active, .tab-item:active {
  transform: translateY(-2px);
}
.t9-key:active,
.letter-key-static:active {
  transform: none;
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

/* ========== 扫词样式 ========== */
.scan-area {
  flex-direction: column;
  padding-left: 8px;
  padding-right: 8px;
  padding-top: 6px;
}

.scan-result-scroll {
  flex: 1;
  background-color: #000000;
  border-width: 1px;
  border-color: #333333;
  border-radius: 4px;
  padding: 8px;
}

.scan-result-text {
  color: #e0e0e0;
  font-size: 16px;
  line-height: 24px;
}

.scan-insert-row {
  flex-direction: row;
  height: 40px;
  min-height: 40px;
  max-height: 40px;
  margin-top: 6px;
  margin-bottom: 6px;
}

.scan-multiline-btn {
  flex: 1;
  margin-right: 6px;
  background-color: #1a2f3a;
  border-radius: 6px;
  justify-content: center;
  align-items: center;
}

.scan-multiline-btn:active {
  background-color: #2a4a5a;
}

.scan-multiline-text {
  color: #66bbee;
  font-size: 14px;
}

.scan-insert-btn {
  flex: 1;
  margin-right: 6px;
  background-color: #1a3a2a;
  border-radius: 6px;
  justify-content: center;
  align-items: center;
}

.scan-insert-btn:active {
  background-color: #2a5a3a;
}

.scan-insert-text {
  color: #44cc88;
  font-size: 14px;
}

.scan-clear-btn {
  width: 80px;
  background-color: #2a2a2a;
  border-radius: 6px;
  justify-content: center;
  align-items: center;
}

.scan-clear-btn:active {
  background-color: #3a3a3a;
}

.scan-clear-text {
  color: #888888;
  font-size: 13px;
}
</style>

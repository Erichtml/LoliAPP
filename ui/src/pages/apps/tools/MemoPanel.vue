<template>
  <div :class="['page-wrapper', 'anim-base', active ? 'anim-active' : '']">
    <div class="memo-split-view">
      <!-- Left List -->
      <div class="memo-left-panel">
        <scroller class="memo-list-scroller" show-scrollbar="false" over-scroll="30" over-fling="30">
          <div v-if="memoItems.length === 0" class="empty-box-vertical">
            <text class="empty-desc">暂无备忘</text>
          </div>
          <div v-for="(item, index) in memoItems" :key="item.id" 
               class="memo-list-item" 
               :class="{'memo-list-item-active': selectedMemoId === item.id}"
               @click="selectMemo(item)">
            <text class="memo-list-title" :class="{'memo-list-title-active': selectedMemoId === item.id}">{{ item.title || '无标题' }}</text>
            <text class="memo-list-desc" :class="{'memo-list-desc-active': selectedMemoId === item.id}">{{ getMemoDesc(item.text) }}</text>
          </div>
        </scroller>
      </div>
      
      <!-- Right Content -->
      <div class="memo-right-panel">
        <div v-if="!selectedMemo" class="empty-box-vertical">
          <text class="empty-desc">请选择或新建备忘录</text>
        </div>
        <div v-else class="memo-detail-view">
          <div class="memo-detail-header">
            <text class="memo-detail-title" @click="editMemoTitle(selectedMemo)">{{ selectedMemo.title || '无标题' }}</text>
            <div class="memo-detail-actions">
              <text class="memo-act-btn" @click="editMemoContent(selectedMemo)">编辑</text>
              <text class="memo-act-btn memo-act-danger" @click="deleteSelectedMemo()">删除</text>
            </div>
          </div>
          <scroller class="memo-content-scroller" show-scrollbar="false" over-scroll="30" over-fling="30">
            <text class="memo-detail-text">{{ selectedMemo.text || '暂无内容' }}</text>
          </scroller>
        </div>
      </div>
    </div>
    
    <!-- 悬浮添加按钮 (固定到屏幕右下角) -->
    <div class="memo-fab-apple" :class="{'memo-fab-disabled': keyboardPending}" @click="addMemo">
      <text class="memo-fab-icon-apple">+</text>
    </div>
  </div>
</template>

<script>
import { openKeyboard } from '../../../res/base.js';

var STORAGE_KEY = 'tyc/memo_panel_state';
var LEGACY_KEY = 'tyc/index_toolbox_panel_state';

export default {
  name: 'MemoPanel',
  props: {
    active: {
      type: Boolean,
      default: false
    }
  },
  data() {
    return {
      memoDraft: '',
      memoItems: [],
      selectedMemoId: null,
      keyboardPending: false,
      memoIdSeed: 0
    };
  },
  computed: {
    selectedMemo() {
      if (!this.selectedMemoId) return null;
      var found = this.memoItems.find(item => item.id === this.selectedMemoId);
      return found || null;
    }
  },
  created() {
    this.initDbase();
    this.loadState();
  },
  methods: {
    initDbase() {
      try {
        var M = null;
        if (typeof bridge !== 'undefined') M = bridge;
        if (!M) { try { M = require('bridge'); } catch(e) {} }
        if (M) {
          var actualM = M.default ? M.default : M;
          this.$Dbase = actualM.Datas || actualM.Dbase || actualM;
        }
      } catch (e) {}
    },
    loadState() {
      if (!this.$Dbase) return;
      try {
        var saved = this.$Dbase.read(STORAGE_KEY);
        if (!saved) {
          saved = this.$Dbase.read(LEGACY_KEY);
        }
        if (saved && typeof saved === 'object') {
          if (Array.isArray(saved.memoItems)) this.memoItems = saved.memoItems;
          if (typeof saved.memoDraft === 'string') this.memoDraft = saved.memoDraft;
          if (saved.selectedMemoId) this.selectedMemoId = saved.selectedMemoId;
        }
      } catch (e) {}
    },
    saveState() {
      if (!this.$Dbase) return;
      try {
        this.$Dbase.write(STORAGE_KEY, {
          memoDraft: this.memoDraft,
          memoItems: this.memoItems,
          selectedMemoId: this.selectedMemoId
        });
      } catch (e) {}
    },
    formatDateKey(date) {
      return date.getFullYear() + '-' + String(date.getMonth() + 1).padStart(2, '0') + '-' + String(date.getDate()).padStart(2, '0');
    },
    formatDateTime(date) {
      return this.formatDateKey(date) + ' ' + String(date.getHours()).padStart(2, '0') + ':' + String(date.getMinutes()).padStart(2, '0');
    },
    async addMemo() {
      if (this.keyboardPending) return;
      this.keyboardPending = true;
      try {
        var input = await openKeyboard('');
        if (input === null) return;
        var text = String(input || '').trim();
        var now = Date.now();
        var nowText = this.formatDateTime(new Date(now));
        this.memoIdSeed = (this.memoIdSeed + 1) % 1000;
        var newMemo = {
          id: String(now) + '-' + String(this.memoIdSeed),
          title: '新备忘录',
          text: text,
          done: false,
          createdAt: nowText,
          updatedAt: nowText
        };
        this.memoItems.unshift(newMemo);
        this.selectedMemoId = newMemo.id;
        this.saveState();
      } finally {
        this.keyboardPending = false;
      }
    },
    getMemoDesc(text) {
      if (!text) return '暂无内容';
      var str = String(text).replace(/\s+/g, ' ');
      if (str.length > 15) return str.substring(0, 15) + '...';
      return str;
    },
    selectMemo(item) {
      this.selectedMemoId = item.id;
      this.saveState();
    },
    async editMemoTitle(item) {
      if (this.keyboardPending) return;
      this.keyboardPending = true;
      try {
        var input = await openKeyboard(item.title || '新备忘录');
        if (input === null) return;
        var title = String(input || '').trim();
        item.title = title || '无标题';
        item.updatedAt = this.formatDateTime(new Date());
        this.saveState();
      } finally { this.keyboardPending = false; }
    },
    async editMemoContent(item) {
      if (this.keyboardPending) return;
      this.keyboardPending = true;
      try {
        var input = await openKeyboard(item.text || '');
        if (input === null) return;
        item.text = String(input || '').trim();
        item.updatedAt = this.formatDateTime(new Date());
        this.saveState();
      } finally { this.keyboardPending = false; }
    },
    deleteSelectedMemo() {
      if (!this.selectedMemoId) return;
      var index = this.memoItems.findIndex(item => item.id === this.selectedMemoId);
      if (index !== -1) {
        this.memoItems.splice(index, 1);
        this.selectedMemoId = null;
        this.saveState();
      }
    }
  }
};
</script>

<style scoped>
.page-wrapper {
  width: 100%;
  height: 100%;
}
.memo-split-view {
  width: 100%;
  height: 100%;
  flex-direction: row;
  padding-top: 42px;
  padding-bottom: 28px;
}
.memo-left-panel {
  width: 260px;
  height: 100%;
  border-right-width: 1px;
  border-right-color: rgba(255, 255, 255, 0.08);
  position: relative;
}
.memo-list-scroller {
  width: 100%;
  height: 100%;
  padding: 0 10px;
}
.memo-list-item {
  width: 100%;
  padding: 14px 16px;
  background-color: transparent;
  border-radius: 12px;
  margin-bottom: 4px;
  transition-property: background-color, transform;
  transition-duration: 300ms;
  transition-timing-function: cubic-bezier(0.25, 0.1, 0.25, 1);
}
.memo-list-item:active {
  background-color: rgba(255, 255, 255, 0.05);
  transform: scale(0.96);
}
.memo-list-item-active {
  background-color: rgba(255, 255, 255, 0.12);
}
.memo-list-title {
  color: #ffffff;
  font-size: 16px;
  font-weight: 600;
  lines: 1;
  text-overflow: ellipsis;
  margin-bottom: 4px;
  transition-property: color;
  transition-duration: 300ms;
  transition-timing-function: ease;
}
.memo-list-title-active {
  color: #ffffff;
}
.memo-list-desc {
  color: #8e8e93;
  font-size: 14px;
  lines: 1;
  text-overflow: ellipsis;
  transition-property: color;
  transition-duration: 300ms;
  transition-timing-function: ease;
}
.memo-list-desc-active {
  color: #ebebf5;
}
.memo-fab-apple {
  position: absolute;
  right: 32px;
  bottom: 32px;
  width: 56px;
  height: 56px;
  border-radius: 28px;
  background-color: #ffffff;
  justify-content: center;
  align-items: center;
  z-index: 50;
  box-shadow: 0 4px 12px rgba(0, 0, 0, 0.4);
  transition-property: transform, opacity, background-color, box-shadow;
  transition-duration: 300ms;
  transition-timing-function: cubic-bezier(0.25, 0.1, 0.25, 1);
}
.memo-fab-apple:active {
  opacity: 0.8;
  transform: scale(0.9);
}
.memo-fab-disabled { opacity: 0.45; }
.memo-fab-icon-apple {
  color: #000000;
  font-size: 32px;
  line-height: 32px;
  margin-top: -2px;
  font-weight: 300;
}
.memo-right-panel {
  flex: 1;
  height: 100%;
  padding: 0 20px;
}
.memo-detail-view {
  width: 100%;
  height: 100%;
  flex-direction: column;
}
.memo-detail-header {
  width: 100%;
  flex-direction: row;
  justify-content: space-between;
  align-items: flex-start;
  padding-bottom: 16px;
  margin-bottom: 16px;
  border-bottom-width: 1px;
  border-bottom-color: rgba(255, 255, 255, 0.08);
}
.memo-detail-title {
  color: #ffffff;
  font-size: 24px;
  font-weight: bold;
  flex: 1;
  min-width: 0px;
  lines: 2;
  text-overflow: ellipsis;
  margin-right: 12px;
  transition-property: opacity, transform;
  transition-duration: 300ms;
  transition-timing-function: ease;
}
.memo-detail-title:active {
  opacity: 0.6;
  transform: scale(0.98);
}
.memo-detail-actions {
  flex-direction: row;
  align-items: center;
  flex-shrink: 0;
}
.memo-act-btn {
  color: #ffffff;
  font-size: 15px;
  margin-left: 16px;
  padding: 6px 14px;
  background-color: rgba(255, 255, 255, 0.12);
  border-radius: 12px;
  font-weight: 500;
  flex-shrink: 0;
  transition-property: background-color, opacity, transform;
  transition-duration: 300ms;
  transition-timing-function: ease;
}
.memo-act-btn:active {
  opacity: 0.8;
  transform: scale(0.92);
  background-color: rgba(255, 255, 255, 0.2);
}
.memo-act-danger {
  color: #8e8e93;
  background-color: rgba(255, 255, 255, 0.08);
}
.memo-content-scroller {
  flex: 1;
  width: 100%;
}
.memo-detail-text {
  color: #e5e5ea;
  font-size: 16px;
  line-height: 26px;
}
.empty-box-vertical {
  width: 100%;
  height: 200px;
  align-items: center;
  justify-content: center;
}
.empty-desc {
  color: rgba(255, 255, 255, 0.25);
  font-size: 13px;
  margin-top: 8px;
}
.anim-base {
  opacity: 0;
  transition-property: opacity, transform;
  transition-duration: 400ms;
  transition-timing-function: cubic-bezier(0.2, 0.8, 0.2, 1);
  transform: translateY(20px);
}
.anim-active {
  opacity: 1;
  transform: translateY(0);
}
</style>

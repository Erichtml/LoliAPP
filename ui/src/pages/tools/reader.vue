<template>
  <div class="reader-app">
    
    <!-- 左侧工具栏 -->
    <div class="sidebar-tools">
      <!-- 书籍信息卡片 -->
      <div class="book-info-card">
        <text class="book-title">{{ bookTitle }}</text>
        <text class="book-meta">{{ fileSize }} · {{ totalPages }} 页</text>
        <div class="progress-bar-bg">
          <div class="progress-bar-fill" :style="{ width: progressPercent + '%' }"></div>
        </div>
        <text class="progress-text">{{ currentPage }} / {{ totalPages }} ({{ progressPercent }}%)</text>
      </div>

      <!-- 翻页控制 -->
      <div class="control-section">
        <text class="section-title">翻页 / PAGE</text>
        <div class="btn-row">
          <div class="ctrl-btn" @click="prevPage">
            <text class="ctrl-text">◀ PREV</text>
          </div>
          <div class="ctrl-btn" @click="nextPage">
            <text class="ctrl-text">NEXT ▶</text>
          </div>
        </div>
        <div class="btn-row">
          <div class="ctrl-btn secondary" @click="firstPage">
            <text class="ctrl-text">⏮ FIRST</text>
          </div>
          <div class="ctrl-btn secondary" @click="lastPage">
            <text class="ctrl-text">LAST ⏭</text>
          </div>
        </div>
      </div>

      <!-- 跳转页数 -->
      <div class="control-section">
        <text class="section-title">跳转 / JUMP</text>
        <div class="jump-input-box">
          <text class="jump-label">页码:</text>
          <input 
            class="jump-input" 
            type="number" 
            :value="jumpPageInput"
            @input="onJumpInput"
            placeholder="1"
          />
        </div>
        <div class="ctrl-btn primary" @click="jumpToPage">
          <text class="ctrl-text">GO →</text>
        </div>
      </div>

      <!-- 阅读设置 -->
      <div class="control-section">
        <text class="section-title">设置 / SETTINGS</text>
        <div class="setting-row">
          <text class="setting-label">字号:</text>
          <div class="size-btns">
            <div class="size-btn" @click="changeFontSize(-2)">
              <text class="size-text">A-</text>
            </div>
            <text class="size-value">{{ fontSize }}</text>
            <div class="size-btn" @click="changeFontSize(2)">
              <text class="size-text">A+</text>
            </div>
          </div>
        </div>
        <div class="setting-row">
          <text class="setting-label">行距:</text>
          <div class="size-btns">
            <div class="size-btn" @click="changeLineHeight(-2)">
              <text class="size-text">-</text>
            </div>
            <text class="size-value">{{ lineHeight }}</text>
            <div class="size-btn" @click="changeLineHeight(2)">
              <text class="size-text">+</text>
            </div>
          </div>
        </div>
      </div>

      <!-- 底部操作 -->
      <div class="bottom-actions">
        <div class="action-btn" @click="goBack">
          <text class="action-text">← 返回</text>
        </div>
      </div>
    </div>

    <!-- 右侧阅读区 -->
    <div class="reading-area">
      <!-- 顶部状态栏 -->
      <div class="status-bar">
        <text class="status-text">{{ bookTitle }}</text>
        <text class="status-page">第 {{ currentPage }} 页</text>
      </div>

      <!-- 内容显示区 -->
      <scroller class="content-scroller" @scroll="onScroll">
        <div class="content-wrapper">
          <text 
            class="content-text" 
            :style="{ fontSize: fontSize + 'px', lineHeight: lineHeight + 'px' }"
          >{{ currentContent }}</text>
        </div>
        <div style="height: 40px;"></div>
      </scroller>

      <!-- 底部翻页提示 -->
      <div class="page-hint">
        <div class="hint-btn" @click="prevPage" v-if="currentPage > 1">
          <text class="hint-text">◀ 上一页</text>
        </div>
        <div class="hint-spacer"></div>
        <div class="hint-btn" @click="nextPage" v-if="currentPage < totalPages">
          <text class="hint-text">下一页 ▶</text>
        </div>
      </div>
    </div>

  </div>
</template>

<script>
export default {
  data() {
    return {
      // Bridge
      filesBridge: null,
      modal: null,

      // 书籍信息
      filePath: '',
      bookTitle: '加载中...',
      fileSize: '0 KB',
      fullContent: '',
      
      // 分页数据
      currentPage: 1,
      totalPages: 1,
      charsPerPage: 120, // 每页字符数
      currentContent: '',

      // 阅读设置
      fontSize: 16,
      lineHeight: 28,
      
      // 跳转输入
      jumpPageInput: '1',

      lastLoadedPath: ''
    }
  },
  computed: {
    progressPercent() {
      if (this.totalPages === 0) return 0;
      return Math.round((this.currentPage / this.totalPages) * 100);
    }
  },
  mounted() {
    // 加载 Modal
    try { this.modal = weex.requireModule('modal'); } catch(e) {}

    // 延时初始化
    setTimeout(() => {
      this.initBridge();
      this.loadBookFromParams();
    }, 300);
  },
  methods: {
    toast(msg) {
      if (this.modal && this.modal.toast) {
        this.modal.toast({ message: msg, duration: 1 });
      } else {
        console.log('[TOAST] ' + msg);
      }
    },

    // 初始化 Bridge
    initBridge() {
      try {
        let Bridge = null;
        try { Bridge = require('bridge'); } catch(e){}
        if (!Bridge && typeof bridge !== 'undefined') Bridge = bridge;

        if (Bridge) {
          if (Bridge.Files) {
            try { this.filesBridge = new Bridge.Files(); } 
            catch(e) { this.filesBridge = Bridge.Files; }
          } else {
            this.filesBridge = Bridge;
          }
        }
      } catch (e) {
        this.toast("Bridge Init Failed");
      }
    },

    // 从路由参数加载书籍
    loadBookFromParams() {
      const opt = (this.$page && (this.$page.options || this.$page.loadOptions)) ? (this.$page.options || this.$page.loadOptions) : null;
      let incomingPath = '';

      if (opt && typeof opt === 'object') {
        incomingPath =
          (typeof opt.path === 'string' && opt.path) ||
          (typeof opt.filePath === 'string' && opt.filePath) ||
          (typeof opt.uri === 'string' && opt.uri) ||
          '';
      }

      if (!incomingPath) {
        const url = (weex && weex.config && weex.config.bundleUrl) ? String(weex.config.bundleUrl) : '';
        const m = url.match(/[?&]path=([^&#]+)/);
        if (m && m[1]) incomingPath = m[1];
      }

      if (incomingPath) {
        try {
          const decoded = decodeURIComponent(String(incomingPath).replace(/\+/g, '%20'));
          this.filePath = decoded;
        } catch (e) {
          this.filePath = String(incomingPath);
        }
      }

      if (!this.filePath) {
        this.toast("未指定文件路径");
        this.bookTitle = "错误";
        return;
      }

      if (this.filePath === this.lastLoadedPath) return;
      this.loadBook();
    },

    // 加载书籍内容
    loadBook() {
      if (!this.filesBridge || !this.filesBridge.readFile) {
        this.toast("读取功能不可用");
        return;
      }

      try {
        const result = this.filesBridge.readFile(this.filePath);
        
        if (result.code === 0) {
          this.fullContent = result.content || '';
          this.bookTitle = this.extractFileName(this.filePath);
          this.fileSize = this.formatSize(this.fullContent.length);
          this.lastLoadedPath = this.filePath;
          
          // 计算总页数
          this.totalPages = Math.ceil(this.fullContent.length / this.charsPerPage) || 1;
          
          // 加载上次阅读进度
          this.loadProgress();
          
          // 显示第一页
          this.renderPage();
          
          this.toast("加载成功");
        } else {
          this.toast("读取失败: " + result.msg);
          this.bookTitle = "加载失败";
        }
      } catch (e) {
        this.toast("读取异常: " + e.message);
        this.bookTitle = "加载异常";
      }
    },

    // 渲染当前页内容
    renderPage() {
      const start = (this.currentPage - 1) * this.charsPerPage;
      const end = start + this.charsPerPage;
      this.currentContent = this.fullContent.substring(start, end);
      this.jumpPageInput = String(this.currentPage);
      
      // 保存进度
      this.saveProgress();
    },

    // 翻页操作
    prevPage() {
      if (this.currentPage > 1) {
        this.currentPage--;
        this.renderPage();
      } else {
        this.toast("已是第一页");
      }
    },

    nextPage() {
      if (this.currentPage < this.totalPages) {
        this.currentPage++;
        this.renderPage();
      } else {
        this.toast("已是最后一页");
      }
    },

    firstPage() {
      this.currentPage = 1;
      this.renderPage();
    },

    lastPage() {
      this.currentPage = this.totalPages;
      this.renderPage();
    },

    // 跳转到指定页
    onJumpInput(e) {
      this.jumpPageInput = e.value;
    },

    jumpToPage() {
      const page = parseInt(this.jumpPageInput);
      if (isNaN(page) || page < 1 || page > this.totalPages) {
        this.toast(`请输入 1-${this.totalPages} 之间的页码`);
        return;
      }
      this.currentPage = page;
      this.renderPage();
      this.toast(`跳转到第 ${page} 页`);
    },

    // 字体设置
    changeFontSize(delta) {
      this.fontSize = Math.max(12, Math.min(28, this.fontSize + delta));
    },

    changeLineHeight(delta) {
      this.lineHeight = Math.max(20, Math.min(50, this.lineHeight + delta));
    },

    // 进度保存/加载
    saveProgress() {
      try {
        const key = 'reader_progress_' + this.filePath;
        const data = JSON.stringify({
          page: this.currentPage,
          fontSize: this.fontSize,
          lineHeight: this.lineHeight
        });
        // 使用 localStorage 或其他持久化方案
        if (typeof localStorage !== 'undefined') {
          localStorage.setItem(key, data);
        }
      } catch(e) {}
    },

    loadProgress() {
      try {
        const key = 'reader_progress_' + this.filePath;
        if (typeof localStorage !== 'undefined') {
          const data = localStorage.getItem(key);
          if (data) {
            const progress = JSON.parse(data);
            this.currentPage = progress.page || 1;
            this.fontSize = progress.fontSize || 16;
            this.lineHeight = progress.lineHeight || 28;
          }
        }
      } catch(e) {}
    },

    // 工具函数
    extractFileName(path) {
      const parts = String(path || '').split(/[\\/]/);
      return parts[parts.length - 1] || '未命名';
    },

    formatSize(bytes) {
      if (bytes < 1024) return bytes + ' B';
      if (bytes < 1024 * 1024) return (bytes / 1024).toFixed(1) + ' KB';
      return (bytes / (1024 * 1024)).toFixed(1) + ' MB';
    },

    onScroll(e) {
      // 可选：滚动事件处理
    },

    goBack() {
      // 返回上一页
      if (typeof $falcon !== 'undefined' && $falcon.navBack) {
        $falcon.navBack();
      } else {
        this.toast("返回功能不可用");
      }
    },

    onShow() {
      this.loadBookFromParams();
    }
  }
}
</script>

<style scoped>
/* 全局布局 */
.reader-app {
  width: 936px;
  height: 266px;
  background-color: #000;
  flex-direction: row;
}

/* === 左侧工具栏 === */
.sidebar-tools {
  width: 240px;
  background-color: #0a0a0a;
  border-right-width: 1px;
  border-right-color: #222;
  padding: 12px;
}

/* 书籍信息卡片 */
.book-info-card {
  background-color: #111;
  border-radius: 6px;
  padding: 12px;
  margin-bottom: 12px;
  border-width: 1px;
  border-color: #222;
}

.book-title {
  color: #fff;
  font-size: 14px;
  font-weight: bold;
  margin-bottom: 6px;
  lines: 2;
  text-overflow: ellipsis;
}

.book-meta {
  color: #666;
  font-size: 11px;
  margin-bottom: 10px;
}

.progress-bar-bg {
  height: 6px;
  background-color: #222;
  border-radius: 3px;
  margin-bottom: 6px;
}

.progress-bar-fill {
  height: 6px;
  background-color: #00e676;
  border-radius: 3px;
}

.progress-text {
  color: #888;
  font-size: 10px;
  text-align: center;
}

/* 控制区块 */
.control-section {
  margin-bottom: 12px;
  padding-bottom: 12px;
  border-bottom-width: 1px;
  border-bottom-color: #1a1a1a;
}

.section-title {
  color: #666;
  font-size: 11px;
  font-weight: bold;
  margin-bottom: 8px;
}

.btn-row {
  flex-direction: row;
  justify-content: space-between;
  margin-bottom: 6px;
}

.ctrl-btn {
  width: 100px;
  height: 32px;
  background-color: #1a1a1a;
  border-width: 1px;
  border-color: #333;
  border-radius: 4px;
  justify-content: center;
  align-items: center;
}

.ctrl-btn:active {
  background-color: #2a2a2a;
}

.ctrl-btn.secondary {
  background-color: #151515;
  border-color: #282828;
}

.ctrl-btn.primary {
  background-color: #00695c;
  border-color: #00897b;
  width: 100%;
  margin-top: 6px;
}

.ctrl-text {
  color: #ccc;
  font-size: 12px;
  font-weight: bold;
}

/* 跳转输入 */
.jump-input-box {
  flex-direction: row;
  align-items: center;
  background-color: #151515;
  border-radius: 4px;
  padding: 6px 10px;
  margin-bottom: 6px;
  border-width: 1px;
  border-color: #282828;
}

.jump-label {
  color: #888;
  font-size: 12px;
  margin-right: 8px;
}

.jump-input {
  flex: 1;
  color: #fff;
  font-size: 14px;
  background-color: transparent;
  border-width: 0;
  height: 24px;
}

/* 设置行 */
.setting-row {
  flex-direction: row;
  align-items: center;
  justify-content: space-between;
  margin-bottom: 8px;
}

.setting-label {
  color: #888;
  font-size: 12px;
}

.size-btns {
  flex-direction: row;
  align-items: center;
}

.size-btn {
  width: 28px;
  height: 28px;
  background-color: #1a1a1a;
  border-width: 1px;
  border-color: #333;
  border-radius: 4px;
  justify-content: center;
  align-items: center;
}

.size-btn:active {
  background-color: #2a2a2a;
}

.size-text {
  color: #ccc;
  font-size: 12px;
  font-weight: bold;
}

.size-value {
  color: #00e676;
  font-size: 13px;
  font-weight: bold;
  margin: 0 10px;
  width: 30px;
  text-align: center;
}

/* 底部操作 */
.bottom-actions {
  position: absolute;
  bottom: 12px;
  left: 12px;
  right: 12px;
}

.action-btn {
  height: 36px;
  background-color: #1a1a1a;
  border-width: 1px;
  border-color: #333;
  border-radius: 4px;
  justify-content: center;
  align-items: center;
}

.action-btn:active {
  background-color: #2a2a2a;
}

.action-text {
  color: #ccc;
  font-size: 13px;
  font-weight: bold;
}

/* === 右侧阅读区 === */
.reading-area {
  width: 696px;
  background-color: #0f0f0f;
}

/* 顶部状态栏 */
.status-bar {
  height: 36px;
  background-color: #111;
  border-bottom-width: 1px;
  border-bottom-color: #222;
  flex-direction: row;
  align-items: center;
  justify-content: space-between;
  padding: 0 20px;
}

.status-text {
  color: #888;
  font-size: 12px;
  flex: 1;
  lines: 1;
  text-overflow: ellipsis;
}

.status-page {
  color: #00e676;
  font-size: 12px;
  font-weight: bold;
}

/* 内容滚动区 */
.content-scroller {
  height: 204px;
}

.content-wrapper {
  padding: 20px 30px;
}

.content-text {
  color: #ddd;
  font-size: 16px;
  line-height: 28px;
  text-align: justify;
}

/* 底部翻页提示 */
.page-hint {
  height: 40px;
  background-color: #0a0a0a;
  border-top-width: 1px;
  border-top-color: #222;
  flex-direction: row;
  align-items: center;
  padding: 0 20px;
}

.hint-btn {
  height: 28px;
  padding: 0 16px;
  background-color: #1a1a1a;
  border-width: 1px;
  border-color: #333;
  border-radius: 4px;
  justify-content: center;
  align-items: center;
}

.hint-btn:active {
  background-color: #2a2a2a;
}

.hint-text {
  color: #aaa;
  font-size: 12px;
}

.hint-spacer {
  flex: 1;
}
</style>

<template>
  <div class="app">

    <!-- ===== 左侧控制面板 (固定宽 170px) ===== -->
    <div class="panel">
      <!-- 书籍信息 -->
      <div class="p-header">
        <text class="p-title">{{ bookTitle }}</text>
        <div class="prog-bg">
          <div class="prog-fill" :style="{width: progressPercent + '%'}"></div>
        </div>
        <text class="prog-info">{{ fileSize }}  ·  {{ progressPercent }}%</text>
      </div>

      <div class="sep"></div>

      <!-- 翻页控制 -->
      <div class="p-row">
        <div class="p-btn" @click="prevPage"><text class="p-bt">◀</text></div>
        <text class="p-val" style="flex:1">{{ currentPage }}/{{ totalPages }}</text>
        <div class="p-btn" @click="nextPage"><text class="p-bt">▶</text></div>
      </div>

      <!-- 跳转 -->
      <div class="p-row mt6">
        <div class="p-inp" @click="openJumpKeyboard">
          <text class="p-inp-text" :class="[jumpInput ? 'p-inp-has' : 'p-inp-placeholder']">{{ jumpInput || '页码' }}</text>
        </div>
        <div class="p-btn-primary" @click="jumpToPage">
          <text class="p-bt">GO</text>
        </div>
      </div>

      <div class="sep"></div>

      <!-- 字号设置 -->
      <div class="p-row">
        <text class="p-label">字号</text>
        <div class="p-btn-sq" @click="changeFontSize(-1)"><text class="p-bt">A-</text></div>
        <text class="p-val">{{ fontSize }}</text>
        <div class="p-btn-sq" @click="changeFontSize(1)"><text class="p-bt">A+</text></div>
      </div>

      <!-- 行距设置 -->
      <div class="p-row mt6">
        <text class="p-label">行距</text>
        <div class="p-btn-sq" @click="changeLineHeight(-2)"><text class="p-bt">-</text></div>
        <text class="p-val">{{ lineHeight }}</text>
        <div class="p-btn-sq" @click="changeLineHeight(2)"><text class="p-bt">+</text></div>
      </div>

      <div class="flex1"></div>

      <!-- 底部返回 -->
      <div class="p-back" @click="goBack">
        <text class="p-bt">← 返回系统</text>
      </div>
    </div>

    <!-- ===== 右侧阅读区 (固定宽 766px) ===== -->
    <div class="reader">
      
      <!-- 顶栏 -->
      <div class="r-top">
        <text class="r-top-title">{{ bookTitle }}</text>
        <text class="r-top-time">{{ currentTime }}</text>
      </div>

      <!-- 内容区：绝对锁定高度，纯 div，干掉所有 scroller -->
      <div class="r-content">
        <!-- 核心：每一行独立渲染，强行锁死高度和单行显示，绝不越界 -->
        <text 
          class="r-line"
          :key="index" v-for="(line, index) in currentLines" 
          :key="index"
          :style="{
            fontSize: fontSize + 'px', 
            height: lineHeight + 'px', 
            lineHeight: lineHeight + 'px'
          }"
        >{{ line }}</text>
      </div>

      <!-- 底栏 -->
      <div class="r-bot">
        <div class="r-nbtn" @click="prevPage"><text class="r-nt">◀ 上一页</text></div>
        <text class="r-pg">第 {{ currentPage }} 页  /  共 {{ totalPages }} 页</text>
        <div class="r-nbtn" @click="nextPage"><text class="r-nt">下一页 ▶</text></div>
      </div>

    </div>
  </div>
</template>

<script>
export default {
  data() {
    return {
      filesBridge: null,
      modal: null,
      Dbase: null,

      // 书籍元数据
      filePath: '',
      bookTitle: '加载中...',
      fileSize: '0 KB',
      fullContent: '',
      
      // 分页引擎数据
      pages: [],          // 存放所有页的数据，二维数组： pages[页码][行数组]
      currentLines: [],   // 当前页要显示的行数组
      
      // 阅读状态
      currentPage: 1,
      totalPages: 1,
      jumpInput: '1',
      
      // 排版参数
      fontSize: 16,
      lineHeight: 28,
      
      // 布局常量 (右侧阅读区实际可用尺寸)
      contentWidth: 726,  // 766宽 - 左右各20 padding
      contentHeight: 196, // 266总高 - 26顶 - 28底 - 上下各8 padding

      currentTime: '00:00',
      timeTimer: null,
      lastLoadedPath: '',
      progressSaveTimer: null
    };
  },

  computed: {
    progressPercent() {
      if (this.totalPages <= 1) return 0;
      return Math.round((this.currentPage / this.totalPages) * 100);
    }
  },

  mounted() {
    try { this.modal = weex.requireModule('modal'); } catch(e) {}
    this.updateTime();
    this.timeTimer = setInterval(this.updateTime, 60000); // 每分钟更新时间

    setTimeout(() => {
      this.initBridge();
      this.loadBookFromParams();
    }, 200);
  },

  destroyed() {
    if (this.timeTimer) clearInterval(this.timeTimer);
    if (this.progressSaveTimer) clearTimeout(this.progressSaveTimer);
  },

  methods: {
    toast(msg) {
      if (this.modal && this.modal.toast) this.modal.toast({ message: String(msg), duration: 1 });
    },
    
    updateTime() {
      let d = new Date();
      let h = d.getHours() < 10 ? '0' + d.getHours() : d.getHours();
      let m = d.getMinutes() < 10 ? '0' + d.getMinutes() : d.getMinutes();
      this.currentTime = `${h}:${m}`;
    },

    // ================= 初始化与文件读取 =================
    initBridge() {
      try {
        let B = null;
        try { B = require('bridge'); } catch(e){}
        if (!B && typeof bridge !== 'undefined') B = bridge;
        if (B) {
          if (B.Files) {
            try { this.filesBridge = new B.Files(); } catch(e) { this.filesBridge = B.Files; }
          } else {
            this.filesBridge = B;
          }
          if (B.Datas) {
            this.Dbase = B.Datas;
          } else if (B.Dbase) {
            this.Dbase = B.Dbase;
          }
        }
      } catch(e) {}
    },

    loadBookFromParams() {
      let opt = this.$page && (this.$page.options || this.$page.loadOptions);
      let path = '';
      if (opt && typeof opt === 'object') path = opt.path || opt.filePath || '';
      
      if (!path && weex && weex.config && weex.config.bundleUrl) {
        let m = String(weex.config.bundleUrl).match(/[?&]path=([^&#]+)/);
        if (m) path = m[1];
      }

      if (path) {
        try { this.filePath = decodeURIComponent(String(path).replace(/\+/g, '%20')); }
        catch(e) { this.filePath = String(path); }
      }

      if (!this.filePath) { this.bookTitle = '未指定文件'; return; }
      if (this.filePath !== this.lastLoadedPath) this.loadBook();
    },

    loadBook() {
      if (!this.filesBridge || !this.filesBridge.readFile) {
        this.toast('文件读取组件不可用'); return;
      }
      try {
        let r = this.filesBridge.readFile(this.filePath);
        if (r.code === 0) {
          // 清理可能导致排版混乱的特殊字符(如BOM头)
          this.fullContent = (r.content || '').replace(/^\uFEFF/, '').replace(/\r/g, '');
          this.bookTitle = this.filePath.split(/[\\/]/).pop() || '未命名';
          let bytes = this.fullContent.length * 2;
          this.fileSize = bytes < 1048576 ? (bytes/1024).toFixed(1) + ' KB' : (bytes/1048576).toFixed(1) + ' MB';
          this.lastLoadedPath = this.filePath;

          this.loadProgress();
          this.paginateBook(); // 启动排版引擎
        } else {
          this.toast('读取失败: ' + r.msg);
        }
      } catch(e) {
        this.toast('系统异常');
      }
    },

    // 核心：网格排版引擎
    paginateBook() {
      if (!this.fullContent) return;

      // 1. 计算容量 (以向下取整保证绝不溢出)
      // 单行字数 = 宽度 / 字号
      let charsPerLine = Math.floor(this.contentWidth / this.fontSize);
      // 单页行数 = 高度 / 行高
      let linesPerPage = Math.floor(this.contentHeight / this.lineHeight);

      let allPages = [];
      let currentPageLines = [];

      // 2. 按真实回车拆分逻辑段落
      let paragraphs = this.fullContent.split('\n');

      // 3. 遍历段落，切片成行
      for (let i = 0; i < paragraphs.length; i++) {
        let p = paragraphs[i];

        // 处理空行
        if (!p || p.trim() === '') {
          currentPageLines.push('');
          if (currentPageLines.length >= linesPerPage) {
            allPages.push(currentPageLines);
            currentPageLines = [];
          }
          continue;
        }

        // 处理长段落：按 charsPerLine 强制切断
        let pos = 0;
        let pLen = p.length;
        while (pos < pLen) {
          let lineStr = p.substr(pos, charsPerLine);
          currentPageLines.push(lineStr);
          pos += charsPerLine;

          // 这一页塞满了，推入大数组，开辟新页
          if (currentPageLines.length >= linesPerPage) {
            allPages.push(currentPageLines);
            currentPageLines = [];
          }
        }
      }

      // 推入最后一页的剩余内容
      if (currentPageLines.length > 0) {
        allPages.push(currentPageLines);
      }

      this.pages = allPages;
      this.totalPages = allPages.length || 1;

      // 越界保护
      if (this.currentPage > this.totalPages) {
        this.currentPage = this.totalPages;
      }

      this.renderPage();
    },

    renderPage() {
      // 提取当前页的行数组
      this.currentLines = this.pages[this.currentPage - 1] || [];
      this.jumpInput = String(this.currentPage);
      this.scheduleSaveProgress();
    },

    // ================= 翻页与设置操作 =================
    prevPage() {
      if (this.currentPage > 1) { this.currentPage--; this.renderPage(); }
      else { this.toast('已是第一页'); }
    },
    
    nextPage() {
      if (this.currentPage < this.totalPages) { this.currentPage++; this.renderPage(); }
      else { this.toast('已是最后一页'); }
    },

    openJumpKeyboard() {
      var self = this;
      try {
        $falcon.navTo('tools_keyboard', { data: self.jumpInput || '' });
        var handler = function(e) {
          $falcon.off('tools_keyboard', handler);
          var input = self.extractKBValue(e.data);
          self.jumpInput = input;
        };
        $falcon.on('tools_keyboard', handler);
      } catch(e) {}
    },
    
    jumpToPage() {
      let p = parseInt(this.jumpInput);
      if (isNaN(p) || p < 1 || p > this.totalPages) {
        this.toast(`请输入 1~${this.totalPages} 之间的页码`); return;
      }
      this.currentPage = p;
      this.renderPage();
    },

    // 调整字号与行距，必须重排版，并尽量保持阅读进度
    changeFontSize(delta) {
      let newSize = Math.max(12, Math.min(26, this.fontSize + delta));
      if (newSize === this.fontSize) return;
      
      let pct = this.currentPage / this.totalPages; // 记录当前进度百分比
      this.fontSize = newSize;
      this.paginateBook(); 
      
      this.currentPage = Math.max(1, Math.round(this.totalPages * pct));
      this.renderPage();
    },

    changeLineHeight(delta) {
      let newHeight = Math.max(20, Math.min(46, this.lineHeight + delta));
      if (newHeight === this.lineHeight) return;

      let pct = this.currentPage / this.totalPages;
      this.lineHeight = newHeight;
      this.paginateBook();
      
      this.currentPage = Math.max(1, Math.round(this.totalPages * pct));
      this.renderPage();
    },

    extractKBValue(data) {
      if (typeof data === 'string') return data;
      if (data && typeof data === 'object') {
        if (typeof data.value === 'string') return data.value;
        if (typeof data.text === 'string') return data.text;
        if (typeof data.data === 'string') return data.data;
        if (typeof data.key === 'string') return data.key;
      }
      return '';
    },

    scheduleSaveProgress() {
      if (this.progressSaveTimer) clearTimeout(this.progressSaveTimer);
      this.progressSaveTimer = setTimeout(() => {
        this.saveProgress();
      }, 300);
    },

    // ================= 进度存储 =================
    saveProgress() {
      try {
        if (this.Dbase && this.filePath) {
          let all = this.Dbase.read('novel_reader_progress');
          if (!all || typeof all !== 'object') all = {};
          all[this.filePath] = { p: this.currentPage, fs: this.fontSize, lh: this.lineHeight };
          this.Dbase.write('novel_reader_progress', all);
        }
      } catch(e) {}
      try {
        if (typeof localStorage !== 'undefined') {
          localStorage.setItem('nr_prog_' + this.filePath, JSON.stringify({
            p: this.currentPage, fs: this.fontSize, lh: this.lineHeight
          }));
        }
      } catch(e) {}
    },

    loadProgress() {
      try {
        if (this.Dbase && this.filePath) {
          let all = this.Dbase.read('novel_reader_progress');
          if (all && typeof all === 'object' && all[this.filePath]) {
            let o = all[this.filePath];
            if (o.fs) this.fontSize = o.fs;
            if (o.lh) this.lineHeight = o.lh;
            if (o.p && o.p > 0) this.currentPage = o.p;
            return;
          }
        }
      } catch(e) {}
      try {
        if (typeof localStorage !== 'undefined') {
          let d = localStorage.getItem('nr_prog_' + this.filePath);
          if (d) {
            let o = JSON.parse(d);
            if (o.fs) this.fontSize = o.fs;
            if (o.lh) this.lineHeight = o.lh;
            if (o.p && o.p > 0) this.currentPage = o.p;
          }
        }
      } catch(e) {}
    },

    goBack() {
      if (typeof $falcon !== 'undefined' && $falcon.navBack) {
        $falcon.navBack();
      } else {
        this.toast('返回不可用');
      }
    }
  }
};
</script>

<style scoped>
/* ================= 全局 ================= */
.app {
  width: 640px;
  height: 260px;
  background-color: #000;
  flex-direction: row;
}

/* ================= 左侧面板 ================= */
.panel {
  width: 170px;
  height: 260px;
  background-color: #080808;
  border-right-width: 1px;
  border-right-color: #1a1a1a;
  padding: 10px;
  flex-direction: column;
}

/* 信息头部 */
.p-header {
  margin-bottom: 4px;
}
.p-title {
  color: #e0e0e0;
  font-size: 13px;
  font-weight: bold;
  lines: 1;
  text-overflow: ellipsis;
  margin-bottom: 6px;
}
.prog-bg {
  height: 4px;
  background-color: #222;
  border-radius: 2px;
  margin-bottom: 4px;
}
.prog-fill {
  height: 4px;
  background-color: #00e676;
  border-radius: 2px;
}
.prog-info {
  color: #666;
  font-size: 10px;
}

/* 分隔线 */
.sep {
  height: 1px;
  background-color: #1a1a1a;
  margin-top: 6px;
  margin-bottom: 6px;
}

/* 行内布局 */
.p-row {
  flex-direction: row;
  align-items: center;
  justify-content: space-between;
}
.mt6 { margin-top: 6px; }
.flex1 { flex: 1; }

/* 控件 */
.p-btn {
  width: 34px;
  height: 24px;
  background-color: #181818;
  border-width: 1px;
  border-color: #333;
  border-radius: 3px;
  justify-content: center;
  align-items: center;
}
.p-btn:active { background-color: #2a2a2a; }
.p-btn-sq { width: 26px;
  width: 34px;
  height: 24px;
  background-color: #181818;
  border-width: 1px;
  border-color: #333;
  border-radius: 3px;
  justify-content: center;
  align-items: center;
}
.p-btn-primary { width: 34px; background-color: #004d40; border-color: #00695c;
  width: 34px;
  height: 24px;
  background-color: #181818;
  border-width: 1px;
  border-color: #333;
  border-radius: 3px;
  justify-content: center;
  align-items: center;
}

.p-bt { color: #ccc; font-size: 11px; font-weight: bold; }

.p-val {
  color: #00e676;
  font-size: 12px;
  font-weight: bold;
  text-align: center;
  width: 30px;
}
.p-label { color: #888; font-size: 11px; width: 26px; }

/* 输入框 */
.p-inp {
  flex: 1;
  height: 24px;
  background-color: #111;
  border-width: 1px;
  border-color: #333;
  border-radius: 3px;
  padding: 0 4px;
  margin-right: 6px;
  flex-direction: row;
  justify-content: center;
  align-items: center;
}
.p-inp-text { font-size: 12px; }
.p-inp-has { color: #fff; }
.p-inp-placeholder { color: #666; }

/* 返回按钮 */
.p-back {
  height: 28px;
  background-color: #181818;
  border-width: 1px;
  border-color: #333;
  border-radius: 4px;
  justify-content: center;
  align-items: center;
}
.p-back:active { background-color: #b71c1c; border-color: #d32f2f; }

/* ================= 右侧阅读区 ================= */
.reader {
  flex: 1;
  height: 260px;
  background-color: #0c0c0c;
  flex-direction: column;
}

/* 顶栏 (26px) */
.r-top {
  height: 26px;
  background-color: #111;
  border-bottom-width: 1px;
  border-bottom-color: #1a1a1a;
  flex-direction: row;
  align-items: center;
  justify-content: space-between;
  padding: 0 16px;
}
.r-top-title { color: #555; font-size: 11px; }
.r-top-time { color: #00e676; font-size: 11px; font-weight: bold; }

/* 内容区 */
.r-content {
  flex: 1; 
  /* 这里的 padding 非常关键，左右减去的 40px 已算入 726px 内容宽 */
  padding-top: 8px;
  padding-bottom: 8px;
  padding-left: 20px;
  padding-right: 20px;
  overflow: hidden; 
}

/* 单行文本 (防换行防溢出) */
.r-line {
  color: #d0d0d0;
  lines: 1; /* Weex 专属截断属性，等同于 web 的 white-space: nowrap */
  text-overflow: clip; /* 不显示省略号，直接切断 */
}

/* 底栏 (28px) */
.r-bot {
  height: 28px;
  background-color: #0a0a0a;
  border-top-width: 1px;
  border-top-color: #1a1a1a;
  flex-direction: row;
  align-items: center;
  padding: 0 16px;
}
.r-nbtn {
  height: 22px;
  padding: 0 12px;
  background-color: #181818;
  border-radius: 3px;
  justify-content: center;
  align-items: center;
}
.r-nbtn:active { background-color: #333; }
.r-nt { color: #888; font-size: 11px; }

.r-pg {
  flex: 1;
  color: #555;
  font-size: 11px;
  text-align: center;
}
</style>

<template>
  <div class="browser-app">
    <div class="sidebar">
      <div class="header">
        <text class="app-title">MINI BROWSER</text>
        <div class="status-badge" :style="{backgroundColor: statusColor}">
          <text class="status-text">{{ statusText }}</text>
        </div>
      </div>

      <div class="input-box">
        <text class="url-text">{{ shortUrl }}</text>
      </div>

      <div class="btn-group">
        <div class="btn primary" @click="doRequest">
          <text class="btn-txt">GO (GET)</text>
        </div>
        <div class="btn secondary" @click="showBookmarks">
          <text class="btn-txt">BOOKMARKS</text>
        </div>
      </div>

      <div class="meta-info">
        <text class="meta-text">Status: {{ responseCode }}</text>
        <text class="meta-text">Time: {{ responseTime }}ms</text>
      </div>
    </div>
    <div class="content-area">
      <scroller class="scroller">
        <text class="code-content" :style="{color: contentColor}">{{ content }}</text>
      </scroller>
    </div>

    <div v-if="isSelecting" class="full-overlay">
      <div class="overlay-content">
        <text class="overlay-title">SELECT URL</text>
        <div class="bookmark-list">
          <div class="link-item" v-for="(link, i) in bookmarks" :key="i" @click="selectLink(link)">
            <text class="link-url">> {{ link }}</text>
          </div>
        </div>
        <div class="btn cancel-btn" @click="isSelecting = false">
          <text class="btn-txt">CLOSE</text>
        </div>
      </div>
    </div>
  </div>
</template>

<script>
export default {
  data() {
    return {
      bridge: null,
      Fetch: null,
      
      // 状态数据
      url: 'https://httpbin.org/get',
      content: '// Ready to fetch...',
      isFetching: false,
      responseCode: '-',
      responseTime: 0,
      isSelecting: false,
      
      // 预设书签 (方便测试，避免输入)
      bookmarks: [
        'https://httpbin.org/get',
        'https://httpbin.org/ip',
        'https://www.baidu.com',
        'http://connectivitycheck.gstatic.com/generate_204', // 测试网络连通性
        'https://jsonplaceholder.typicode.com/todos/1'
      ]
    }
  },
  computed: {
    statusText() {
      if (!this.Fetch) return 'No Bridge';
      if (this.isFetching) return 'Fetching...';
      return 'Ready';
    },
    statusColor() {
      if (!this.Fetch) return '#ff5252'; // Red
      if (this.isFetching) return '#fb8c00'; // Orange
      return '#00e676'; // Green
    },
    contentColor() {
      if (this.content.startsWith('Error:')) return '#ff5252';
      return '#a0a0a0';
    },
    shortUrl() {
      if (this.url.length > 28) return this.url.substring(0, 25) + '...';
      return this.url;
    }
  },
  mounted() {
    // 延时加载 Bridge，防止 C++ 模块未完全挂载
    setTimeout(() => { this.initBridge(); }, 600);
  },
  methods: {
    initBridge() {
      try {
        let M = null;
        try { M = require('bridge'); } catch(e){}
        if (!M && typeof bridge !== 'undefined') M = bridge;

        if (M && M.Fetch) {
          this.bridge = M;
          this.Fetch = M.Fetch;
          // 启动心跳检测 (如果你的 bridge 需要手动 update)
          if (this.Fetch.__update) {
            setInterval(() => { this.Fetch.__update(); }, 16);
          }
          this.content = "// Bridge Loaded. Fetch Ready.";
        } else {
          this.content = "Error: Bridge or Fetch module not found.";
        }
      } catch (e) {
        this.content = "Error loading bridge: " + e.message;
      }
    },

    showBookmarks() {
      this.isSelecting = true;
    },

    selectLink(link) {
      this.url = link;
      this.isSelecting = false;
      this.doRequest(); // 选中直接请求
    },

    async doRequest() {
      if (!this.Fetch) return;
      if (this.isFetching) return;

      this.isFetching = true;
      this.content = "Loading...";
      this.responseCode = "...";
      
      const startTime = Date.now();

      try {
        // 核心请求逻辑
        // 注意：QuickJS 的 Promise 实现可能因版本而异，这里使用标准 await
        const res = await this.Fetch.fetch(this.url, {
          method: 'GET',
          timeout: 10, // 设置短超时防止卡死界面
          headers: {
            "User-Agent": "Falcon-Browser/1.0"
          }
        });

        const endTime = Date.now();
        this.responseTime = endTime - startTime;
        this.responseCode = res.status;

        if (res.ok) {
          // 尝试获取 JSON，如果失败则获取文本
          // 这里为了安全展示，优先 text()
          let text = "";
          if (res.text) {
             text = res.text(); // 假设 C++ 绑定了同步的 text() 方法
             // 或者如果是 Promise: text = await res.text();
          } else if (res.body) {
             text = res.body; // 兼容旧版绑定
          } else if (res._body) {
             text = res._body;
          }
          
          // 截断过长的内容防止 UI 线程卡死
          if (text.length > 10000) {
            text = text.substring(0, 10000) + "\n...[Content Truncated]";
          }
          this.content = text;
        } else {
          this.content = `Error: HTTP ${res.status}`;
        }

      } catch (err) {
        this.responseCode = "ERR";
        // 将错误对象转为字符串，防止 QuickJS 打印 [Object object]
        let errMsg = err ? (err.message || err.toString()) : "Unknown Error";
        this.content = "Error: " + errMsg;
      } finally {
        this.isFetching = false;
      }
    }
  }
}
</script>

<style scoped>
/* 容器：966px * 280px */
.browser-app {
  width: 966px;
  height: 280px;
  background-color: #000000;
  flex-direction: row; /* 左右布局 */
  padding: 8px;
}

/* --- 左侧侧边栏 --- */
.sidebar {
  width: 240px;
  background-color: #121212;
  border-right-width: 1px;
  border-right-color: #333;
  padding: 10px;
  justify-content: flex-start;
  border-radius: 8px;
  margin-right: 8px;
}

.header {
  flex-direction: row;
  justify-content: space-between;
  align-items: center;
  margin-bottom: 12px;
  border-bottom-width: 1px;
  border-bottom-color: #333;
  padding-bottom: 8px;
}

.app-title {
  color: #888;
  font-size: 14px;
  font-weight: bold;
}

.status-badge {
  padding: 2px 6px;
  border-radius: 4px;
}

.status-text {
  color: #000;
  font-size: 10px;
  font-weight: bold;
}

.input-box {
  background-color: #222;
  border-width: 1px;
  border-color: #444;
  padding: 8px;
  margin-bottom: 10px;
  border-radius: 4px;
}

.url-text {
  color: #fff;
  font-size: 12px;
  lines: 1;
  text-overflow: ellipsis;
}

.btn-group {
  margin-bottom: 15px;
}

.btn {
  height: 36px;
  justify-content: center;
  align-items: center;
  border-radius: 4px;
  margin-bottom: 8px;
}

.primary { background-color: #2196f3; }
.primary:active { background-color: #1976d2; }

.secondary { background-color: #333; border-width: 1px; border-color: #555; }
.secondary:active { background-color: #444; }

.small { height: 28px; background-color: #444; margin-top: 10px; }

.btn-txt {
  color: #fff;
  font-size: 14px;
  font-weight: bold;
}

.meta-info {
  margin-top: auto; /* 推到底部 */
}

.meta-text {
  color: #666;
  font-size: 12px;
  margin-top: 4px;
}

/* --- 右侧内容区 --- */
.content-area {
  flex: 1; /* 占据剩余宽度 */
  background-color: #080808;
  border-radius: 8px;
  border-width: 1px;
  border-color: #222;
  position: relative;
}

/* 滚动区域 */
.scroller {
  flex: 1;
  padding: 10px;
}

.code-content {
  font-family: monospace;
  font-size: 12px;
  line-height: 18px;
}

/* 覆盖层 (书签选择) */
.overlay {
  position: absolute;
  top: 0; left: 0; right: 0; bottom: 0;
  background-color: rgba(0,0,0,0.9);
  padding: 20px;
  justify-content: center;
}

.overlay-title {
  color: #fff;
  font-size: 16px;
  margin-bottom: 10px;
  text-align: center;
}

.link-item {
  padding: 10px;
  border-bottom-width: 1px;
  border-bottom-color: #333;
}
.link-item:active {
  background-color: #222;
}

.link-url {
  color: #4fc3f7;
  font-size: 14px;
}
</style>

<style scoped>
/* 根容器需要 relative 定位，方便子元素全屏覆盖 */
.browser-app {
  width: 966px;
  height: 280px;
  background-color: #000000;
  flex-direction: row;
  padding: 8px;
  position: relative; 
}

/* 修复后的弹窗样式 */
.full-overlay {
  /* 使用绝对定位覆盖全屏 */
  position: absolute;
  top: 0;
  left: 0;
  width: 966px;
  height: 280px;
  /* 必须使用不透明背景，或者 0.95 以上的 alpha */
  background-color: #1a1a1a; 
  /* 确保在最上层 */
  z-index: 999; 
  justify-content: center;
  align-items: center;
}

.overlay-content {
  width: 600px;
  background-color: #222;
  border-width: 1px;
  border-color: #444;
  border-radius: 12px;
  padding: 20px;
}

.bookmark-list {
  margin-bottom: 15px;
}

.link-item {
  padding: 12px;
  border-bottom-width: 1px;
  border-bottom-color: #333;
  /* 增加点击反馈颜色 */
}
/* 注意：在某些 Falcon 版本中 :active 可能无效，确保点击事件绑定正确 */
.link-item:active {
  background-color: #333;
}

.link-url {
  color: #4fc3f7;
  font-size: 16px;
  /* 确保文本不会超出单行 */
  lines: 1;
  text-overflow: ellipsis;
}

.cancel-btn {
  background-color: #444;
  height: 40px;
  justify-content: center;
  align-items: center;
  border-radius: 6px;
}
</style>
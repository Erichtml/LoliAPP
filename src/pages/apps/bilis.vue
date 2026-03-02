<template>
  <div class="bili-app">
    <div class="sidebar">
      <div class="nav-btn hot-btn" @click="getHot">
        <text class="nav-icon">热</text>
      </div>
      <div class="nav-btn search-btn" @click="openKeyboardForSearch">
        <text class="nav-icon">搜</text>
      </div>
      <div class="status-dot" :style="{backgroundColor: statusColor}"></div>
    </div>

    <div class="content-area">
      <scroller class="scroller">
        <div v-if="videos.length === 0" class="empty-tip">
          <text class="tip-text">{{ tipText }}</text>
        </div>

        <div v-for="(row, ri) in videoRows" :key="ri" class="video-row">
          <div
            v-for="(video, ci) in row"
            :key="ci"
            class="video-card"
            @tap="showDetail(video)"
            @click="showDetail(video)"
          >
            <image class="video-cover" :src="video.cover" mode="aspectFill"></image>
            <div class="video-info">
              <text class="video-title">{{ video.title }}</text>
              <text class="video-author">UP: {{ video.author }}</text>
              <div class="video-meta-row">
                <text class="video-stat">{{ formatNum(video.play) }}播放</text>
                <text class="video-stat">{{ formatNum(video.danmaku) }}弹幕</text>
              </div>
            </div>
          </div>
          <div v-if="row.length === 1" class="video-card placeholder"></div>
        </div>
      </scroller>
    </div>

    <!-- 视频详情弹窗 -->
    <div v-if="showModal" class="full-overlay">
      <div class="overlay-content">
        <text class="overlay-title">{{ currentVideo.title }}</text>
        <div class="detail-info">
          <text class="detail-text">UP主: {{ currentVideo.author }}</text>
          <text class="detail-text">BV号: {{ currentVideo.bvid }}</text>
          <text class="detail-text">播放: {{ formatNum(currentVideo.play) }}</text>
          <text class="detail-text">弹幕: {{ formatNum(currentVideo.danmaku) }}</text>
        </div>
        <div class="btn-row">
          <div class="btn primary" @click="getVideoUrl">
            <text class="btn-txt">播放</text>
          </div>
          <div class="btn cancel-btn" @click="showModal = false">
            <text class="btn-txt">关闭</text>
          </div>
        </div>
        <div v-if="videoUrl" class="url-box">
          <text class="url-text">{{ videoUrl }}</text>
        </div>
      </div>
    </div>
  </div>
</template>

<script>
export default {
  data: function() {
    return {
      bridge: null,
      Fetch: null,

      baseUrl: 'https://api.loliyc.com',
      keyword: '',
      videos: [],
      isLoading: false,
      responseTime: 0,
      resultCount: 0,
      tipText: '加载中...',

      showModal: false,
      currentVideo: {},
      videoUrl: ''
    }
  },
  computed: {
    statusColor: function() {
      if (!this.Fetch) return '#ff5252';
      if (this.isLoading) return '#fb8c00';
      return '#00e676';
    },
    videoRows: function() {
      var rows = [];
      for (var i = 0; i < this.videos.length; i += 2) {
        var row = [this.videos[i]];
        if (i + 1 < this.videos.length) {
          row.push(this.videos[i + 1]);
        }
        rows.push(row);
      }
      return rows;
    }
  },
  mounted: function() {
    var self = this;
    setTimeout(function() {
      self.initBridge();
      setTimeout(function() { self.getHot(); }, 300);
    }, 600);
  },
  methods: {
    initBridge: function() {
      try {
        var M = null;
        try { M = require('bridge'); } catch(e){}
        if (!M && typeof bridge !== 'undefined') M = bridge;

        if (M && M.Fetch) {
          this.bridge = M;
          this.Fetch = M.Fetch;
          if (this.Fetch.__update) {
            var F = this.Fetch;
            setInterval(function() { F.__update(); }, 16);
          }
        }
      } catch (e) {
        console.log("Bridge Error: " + e.message);
      }
    },

    formatNum: function(num) {
      if (!num) return '0';
      if (num >= 10000) return (num / 10000).toFixed(1) + '万';
      return num.toString();
    },

    normalizeKbData: function(data) {
      if (typeof data === 'string') return data;
      if (data && typeof data === 'object') {
        if (typeof data.value === 'string') return data.value;
        if (typeof data.text === 'string') return data.text;
        if (typeof data.data === 'string') return data.data;
        if (typeof data.key === 'string') return data.key;
      }
      return '';
    },

    openKeyboardForSearch: function() {
      var self = this;
      $falcon.navTo('tools/keyboard', { data: self.keyword });

      var handler = function(e) {
        $falcon.off('tools/keyboard', handler);
        var newKeyword = self.normalizeKbData(e.data);
        self.keyword = newKeyword;
        if (newKeyword && newKeyword.trim && newKeyword.trim().length > 0) {
          self.doSearch();
        }
      };
      $falcon.on('tools/keyboard', handler);
    },

    doSearch: function() {
      if (!this.Fetch) return;
      if (!this.keyword || !this.keyword.trim()) return;
      if (this.isLoading) return;

      var self = this;
      self.isLoading = true;
      self.videos = [];
      self.tipText = '搜索 "' + self.keyword + '" ...';

      var startTime = Date.now();

      var p = self.Fetch.fetch(self.baseUrl + '/bili/search', {
        method: 'POST',
        timeout: 15,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ keyword: self.keyword, page: 1 })
      });

      p.then(function(res) {
        self.responseTime = Date.now() - startTime;
        if (res.ok) {
          var text = '';
          if (res.text) { text = res.text(); }
          else { text = res.body || res._body || ''; }
          var data = JSON.parse(text);

          if (data.code === 1 && data.data) {
            self.videos = data.data.videos || [];
            self.resultCount = self.videos.length;
            if (self.videos.length === 0) {
              self.tipText = '未找到相关视频';
            }
          } else {
            self.tipText = data.error || '请求失败';
          }
        } else {
          self.tipText = 'HTTP ' + res.status;
        }
        self.isLoading = false;
      }).catch(function(err) {
        self.tipText = err.message || String(err);
        self.isLoading = false;
      });
    },

    getHot: function() {
      if (!this.Fetch) return;
      if (this.isLoading) return;

      var self = this;
      self.isLoading = true;
      self.videos = [];
      self.keyword = '';
      self.tipText = '加载热门...';

      var startTime = Date.now();

      var p = self.Fetch.fetch(self.baseUrl + '/bili/hot?limit=20', {
        method: 'GET',
        timeout: 15,
        headers: { "User-Agent": "Falcon-Bili/1.0" }
      });

      p.then(function(res) {
        self.responseTime = Date.now() - startTime;
        if (res.ok) {
          var text = '';
          if (res.text) { text = res.text(); }
          else { text = res.body || res._body || ''; }
          var data = JSON.parse(text);

          if (data.code === 1 && data.data) {
            self.videos = data.data.videos || [];
            self.resultCount = self.videos.length;
            if (self.videos.length === 0) {
              self.tipText = '暂无热门视频';
            }
          } else {
            self.tipText = data.error || '请求失败';
          }
        } else {
          self.tipText = 'HTTP ' + res.status;
        }
        self.isLoading = false;
      }).catch(function(err) {
        self.tipText = err.message || String(err);
        self.isLoading = false;
      });
    },

    showDetail: function(video) {
      this.currentVideo = video;
      this.videoUrl = '';
      this.showModal = true;
    },

    getVideoUrl: function() {
      if (!this.Fetch || !this.currentVideo.bvid) return;
      var self = this;

      var p = self.Fetch.fetch(
        self.baseUrl + '/bili/video/url/' + self.currentVideo.bvid,
        { method: 'GET', timeout: 15 }
      );

      p.then(function(res) {
        if (res.ok) {
          var text = '';
          if (res.text) { text = res.text(); }
          else { text = res.body || res._body || ''; }
          var data = JSON.parse(text);

          if (data.code === 1 && data.data && data.data.play_url) {
            self.videoUrl = data.data.play_url;
            $falcon.navTo('tools/video', { path: data.data.play_url });
          } else {
            self.videoUrl = '无可用播放地址';
          }
        }
      }).catch(function(err) {
        self.videoUrl = err.message || String(err);
      });
    }
  }
}
</script>

<style scoped>
.bili-app {
  width: 966px;
  height: 280px;
  background-color: #000000;
  flex-direction: row;
  padding: 6px;
  position: relative;
}

/* 左侧窄栏 */
.sidebar {
  width: 48px;
  background-color: #121212;
  border-radius: 8px;
  margin-right: 6px;
  padding: 10px 4px;
  align-items: center;
}

.nav-btn {
  width: 40px;
  height: 40px;
  border-radius: 8px;
  justify-content: center;
  align-items: center;
  margin-bottom: 10px;
}

.hot-btn {
  background-color: #fb7299;
}

.search-btn {
  background-color: #333;
  border-width: 1px;
  border-color: #555;
}

.nav-icon {
  color: #fff;
  font-size: 17px;
  font-weight: bold;
}

.status-dot {
  width: 12px;
  height: 12px;
  border-radius: 6px;
  margin-top: 14px;
}

/* 内容区 - 无边框 */
.content-area {
  flex: 1;
  background-color: #0a0a0a;
  border-radius: 8px;
}

.scroller {
  flex: 1;
  padding: 8px;
}

.empty-tip {
  justify-content: center;
  align-items: center;
  height: 220px;
}

.tip-text {
  color: #555;
  font-size: 16px;
}

/* 两列行容器 */
.video-row {
  flex-direction: row;
  margin-bottom: 8px;
}

/* 卡片样式 - 无边框 */
.video-card {
  flex: 1;
  background-color: #1a1a1a;
  border-radius: 8px;
  margin-right: 8px;
  padding: 8px;
  flex-direction: row;
}

.placeholder {
  background-color: transparent;
}

.video-cover {
  width: 110px;
  height: 70px;
  border-radius: 6px;
  background-color: #2a2a2a;
}

.video-info {
  flex: 1;
  margin-left: 10px;
  justify-content: center;
}

.video-title {
  color: #eee;
  font-size: 15px;
  lines: 2;
  text-overflow: ellipsis;
  margin-bottom: 4px;
}

.video-author {
  color: #fb7299;
  font-size: 13px;
  margin-bottom: 3px;
}

.video-meta-row {
  flex-direction: row;
}

.video-stat {
  color: #666;
  font-size: 12px;
  margin-right: 12px;
}

/* 弹窗 */
.full-overlay {
  position: absolute;
  top: 0;
  left: 0;
  width: 966px;
  height: 280px;
  background-color: rgba(0,0,0,0.95);
  z-index: 999;
  justify-content: center;
  align-items: center;
}

.overlay-content {
  width: 620px;
  background-color: #1a1a1a;
  border-width: 1px;
  border-color: #333;
  border-radius: 12px;
  padding: 18px;
}

.overlay-title {
  color: #fff;
  font-size: 17px;
  font-weight: bold;
  margin-bottom: 14px;
  lines: 2;
  text-overflow: ellipsis;
}

.detail-info {
  margin-bottom: 14px;
}

.detail-text {
  color: #999;
  font-size: 14px;
  margin-bottom: 5px;
}

.btn-row {
  flex-direction: row;
}

.btn {
  height: 38px;
  justify-content: center;
  align-items: center;
  border-radius: 6px;
  flex: 1;
  margin-right: 8px;
}

.primary { background-color: #fb7299; }
.cancel-btn { background-color: #333; }

.btn-txt {
  color: #fff;
  font-size: 15px;
  font-weight: bold;
}

.url-box {
  margin-top: 12px;
  background-color: #222;
  padding: 10px;
  border-radius: 6px;
}

.url-text {
  color: #4fc3f7;
  font-size: 12px;
  lines: 3;
  text-overflow: ellipsis;
}
</style>
<template>
  <div class="app">
    <!-- ===== 左侧导航栏 ===== -->
    <div class="rail">
      <div class="rb" :style="tbs('trending')" @click="goTrending">
        <text class="rl" :style="tfs('trending')">推</text>
      </div>
      <div class="rb" :style="tbs('hot')" @click="goHot">
        <text class="rl" :style="tfs('hot')">热</text>
      </div>
      <div class="rb" :style="tbs('new')" @click="goNew">
        <text class="rl" :style="tfs('new')">新</text>
      </div>
      <div class="rb" :style="tbs('search')" @click="goSearch">
        <text class="rl" :style="tfs('search')">搜</text>
      </div>
      <div class="rb" :style="tbs('history')" @click="goHistory">
        <text class="rl" :style="tfs('history')">历</text>
      </div>
      <div class="rail-sp"></div>
      <div class="dot" :style="{ backgroundColor: statusColor }"></div>
    </div>

    <!-- ===== 主内容区 ===== -->
    <div class="main">
      <scroller class="scroll">
        <div v-if="videos.length === 0" class="empty">
          <text class="empty-txt">{{ tipText }}</text>
        </div>
        <div v-for="(row, ri) in videoRows" :key="ri" class="vrow">
          <div
            v-for="(v, ci) in row"
            :key="ci"
            class="vc"
            @click="onCardClick(v)"
          >
            <image class="vi" :src="thumbProxy(v)" mode="aspectFill"></image>
            <div class="vb">
              <text class="vt">{{ v.title }}</text>
              <text class="va">{{ authorName(v) }}</text>
              <text class="vs">{{ formatStat(v) }}</text>
            </div>
          </div>
          <div v-if="row.length <= 3" class="vc vph"></div>
          <div v-if="row.length <= 2" class="vc vph"></div>
          <div v-if="row.length <= 1" class="vc vph"></div>
        </div>
      </scroller>
    </div>

    <!-- ===== 视频详情 / 播放弹窗 ===== -->
    <div v-if="showModal" class="ov" @click.stop="eatEvent">
      <div class="pn">
        <text class="p-title">{{ currentVideo.title }}</text>
        <text class="p-meta">{{ detailMeta }}</text>

        <!-- 画质选择 -->
        <div v-if="sources.length > 0" class="src-row">
          <div
            v-for="(s, si) in sources"
            :key="si"
            class="src-btn"
            @click="playSource(s)"
          >
            <text class="src-txt">▶ {{ s.quality || 'Source' }}</text>
          </div>
        </div>

        <div v-if="sourceMsg" class="p-url">
          <text class="p-url-t">{{ sourceMsg }}</text>
        </div>

        <div v-if="relatedVideos.length > 0" class="rel-box">
          <text class="rel-title">相关推荐</text>
          <scroller class="rel-scroll" scroll-direction="horizontal" show-scrollbar="false">
            <div
              v-for="(rv, ri) in relatedVideos"
              :key="ri"
              class="rel-card"
              @click="openRelated(rv)"
            >
              <image class="rel-img" :src="thumbProxy(rv)" mode="aspectFill"></image>
              <text class="rel-name">{{ rv.title }}</text>
            </div>
          </scroller>
        </div>

        <div class="p-btns">
          <div class="pb pb-w" @click="fetchSources">
            <text class="pb-t pb-dark">{{ sourceBtnText }}</text>
          </div>
          <div class="pb pb-g" @click="closeModal">
            <text class="pb-t">关闭</text>
          </div>
        </div>
      </div>
    </div>
  </div>
</template>

<script>
import { IWARA_API_URL, openKeyboard } from '../../res/base.js';

export default {
  data: function () {
    return {
      bridge: null,
      Fetch: null,
      Dbase: null,
      baseUrl: IWARA_API_URL,
      keyword: '',
      videos: [],
      isLoading: false,
      tipText: '...',
      tab: 'trending',
      showModal: false,
      currentVideo: {},
      sources: [],
      relatedVideos: [],
      sourceMsg: '',
      sourceFetching: false,
      detailFetching: false
    };
  },

  computed: {
    statusColor: function () {
      if (!this.Fetch) return '#ff453a';
      if (this.isLoading) return '#ff9f0a';
      return '#30d158';
    },
    videoRows: function () {
      var rows = [];
      for (var i = 0; i < this.videos.length; i += 4) {
        var row = [this.videos[i]];
        if (i + 1 < this.videos.length) row.push(this.videos[i + 1]);
        if (i + 2 < this.videos.length) row.push(this.videos[i + 2]);
        if (i + 3 < this.videos.length) row.push(this.videos[i + 3]);
        rows.push(row);
      }
      return rows;
    },
    detailMeta: function () {
      var v = this.currentVideo;
      var parts = [];
      if (v.author && v.author.name) parts.push(v.author.name);
      if (v.views) parts.push(this.formatNum(v.views) + '播放');
      if (v.likes) parts.push(this.formatNum(v.likes) + '赞');
      if (v.comments) parts.push(this.formatNum(v.comments) + '评论');
      if (v.rating) parts.push(v.rating);
      return parts.join(' · ');
    },
    sourceBtnText: function () {
      if (this.sourceFetching) return '加载中...';
      if (this.sources.length > 0) return '刷新';
      return '播放';
    }
  },

  mounted: function () {
    var self = this;
    this._pageAlive = true;
    this._bridgeInitTimer = setTimeout(function () {
      self._bridgeInitTimer = null;
      if (!self._pageAlive) return;
      self.initBridge();
      self._initialLoadTimer = setTimeout(function () {
        self._initialLoadTimer = null;
        if (!self._pageAlive) return;
        self.tab = 'trending';
        self.loadVideos('trending');
      }, 300);
    }, 600);
  },
  beforeDestroy: function () {
    this._pageAlive = false;
    if (this._bridgeInitTimer) clearTimeout(this._bridgeInitTimer);
    if (this._initialLoadTimer) clearTimeout(this._initialLoadTimer);
    this._bridgeInitTimer = null;
    this._initialLoadTimer = null;
  },
  methods: {
    /* ===== 样式工具 ===== */
    tbs: function (t) {
      return { backgroundColor: this.tab === t ? '#ffffff' : '#2c2c2e' };
    },
    tfs: function (t) {
      return { color: this.tab === t ? '#000000' : '#636366' };
    },
    eatEvent: function () {},

    /* ===== 格式化 ===== */
    formatNum: function (n) {
      if (!n) return '0';
      if (n >= 10000) return (n / 10000).toFixed(1) + '万';
      return n.toString();
    },
    formatStat: function (v) {
      return this.formatNum(v.views) + '▶ · ' + this.formatNum(v.likes) + '♡';
    },
    authorName: function (v) {
      if (v.author && v.author.name) return v.author.name;
      if (v.author_name) return v.author_name;
      return '';
    },
    thumbProxy: function (v) {
      if (!v.thumbnail) return '';
      return this.baseUrl + '/iwara/proxy/image?url=' + encodeURIComponent(v.thumbnail);
    },
    resText: function (r) {
      if (r.text) return r.text();
      return r.body || r._body || '';
    },
    normalizeKbData: function (d) {
      if (typeof d === 'string') return d;
      if (d && typeof d === 'object') {
        if (typeof d.value === 'string') return d.value;
        if (typeof d.text === 'string') return d.text;
        if (typeof d.data === 'string') return d.data;
        if (typeof d.key === 'string') return d.key;
      }
      return '';
    },

    /* ===== 导航 ===== */
    goTrending: function () { this.tab = 'trending'; this.loadVideos('trending'); },
    goHot: function () { this.tab = 'hot'; this.loadVideos('popularity'); },
    goNew: function () { this.tab = 'new'; this.loadVideos('date'); },
    goSearch: function () { this.tab = 'search'; this.openKeyboardForSearch(); },
    goHistory: function () { this.tab = 'history'; this.loadHistory(); },

    /* ===== 桥接初始化 ===== */
    initBridge: function () {
      try {
        var M = null;
        try { M = require('bridge'); } catch (e) {}
        if (!M && typeof bridge !== 'undefined') M = bridge;
        if (M) {
          this.bridge = M;
          if (M.Fetch) {
            this.Fetch = M.Fetch;
          }
          this.Dbase = M.Datas || M.Dbase || null;
        }
      } catch (e) {}
    },

    /* ===== 加载视频列表 ===== */
    loadVideos: function (sort) {
      if (!this.Fetch || this.isLoading) return;
      var self = this;
      self.isLoading = true;
      self.videos = [];
      self.tipText = '...';

      var url = self.baseUrl + '/iwara/videos?sort=' + sort + '&page=0&limit=24&rating=all';
      var p = self.Fetch.fetch(url, { method: 'GET', timeout: 20 });

      p.then(function (res) {
        if (res.ok) {
          var data = JSON.parse(self.resText(res));
          if (data.code === 1 && data.data) {
            self.videos = data.data.videos || [];
            if (!self.videos.length) self.tipText = '暂无内容';
          } else {
            self.tipText = data.error || '加载失败';
          }
        } else {
          self.tipText = 'HTTP ' + res.status;
        }
        self.isLoading = false;
      }).catch(function (err) {
        self.tipText = err.message || String(err);
        self.isLoading = false;
      });
    },

    /* ===== 搜索 ===== */
    openKeyboardForSearch: async function () {
      var kw = await openKeyboard(this.keyword);
      if (kw === null) return;
      this.keyword = kw;
      if (kw && kw.trim && kw.trim().length > 0) this.doSearch();
    },

    doSearch: function () {
      if (!this.Fetch || !this.keyword || this.isLoading) return;
      var self = this;
      self.isLoading = true;
      self.videos = [];
      self.tipText = '搜索中...';

      var url = self.baseUrl + '/iwara/search?query=' + encodeURIComponent(self.keyword) + '&page=0&limit=24';
      var p = self.Fetch.fetch(url, { method: 'GET', timeout: 20 });

      p.then(function (res) {
        if (res.ok) {
          var data = JSON.parse(self.resText(res));
          if (data.code === 1 && data.data) {
            self.videos = data.data.videos || [];
            if (!self.videos.length) self.tipText = '未找到';
          } else {
            self.tipText = data.error || '搜索失败';
          }
        } else {
          self.tipText = 'HTTP ' + res.status;
        }
        self.isLoading = false;
      }).catch(function (err) {
        self.tipText = err.message || String(err);
        self.isLoading = false;
      });
    },

    /* ===== 卡片点击 → 弹窗 ===== */
    onCardClick: function (v) {
      if (this.showModal) return;
      this.openVideoDetail(v);
    },
    openRelated: function (v) {
      this.openVideoDetail(v);
    },
    openVideoDetail: function (v) {
      this.currentVideo = v || {};
      this.sources = [];
      this.relatedVideos = [];
      this.sourceMsg = '';
      this.sourceFetching = false;
      this.showModal = true;
      this.fetchDetail();
      this.fetchSources();
    },
    closeModal: function () {
      this.showModal = false;
    },

    /* ===== 获取详情 / 推荐 ===== */
    fetchDetail: function () {
      if (!this.Fetch || !this.currentVideo.id || this.detailFetching) return;
      var self = this;
      self.detailFetching = true;

      var url = self.baseUrl + '/iwara/video/detail/' + encodeURIComponent(self.currentVideo.id) + '?include_related=true';
      var p = self.Fetch.fetch(url, { method: 'GET', timeout: 25 });

      p.then(function (res) {
        self.detailFetching = false;
        if (res.ok) {
          var data = JSON.parse(self.resText(res));
          if (data.code === 1 && data.data) {
            self.currentVideo = Object.assign({}, self.currentVideo, data.data);
            self.relatedVideos = data.data.related_videos || [];
          }
        }
      }).catch(function () {
        self.detailFetching = false;
      });
    },

    /* ===== 获取播放源 ===== */
    fetchSources: function () {
      if (!this.Fetch || !this.currentVideo.id || this.sourceFetching) return;
      var self = this;
      self.sourceFetching = true;
      self.sourceMsg = '获取中...';
      self.sources = [];

      var url = self.baseUrl + '/iwara/video/sources/' + self.currentVideo.id;
      var p = self.Fetch.fetch(url, { method: 'GET', timeout: 20 });

      p.then(function (res) {
        self.sourceFetching = false;
        if (res.ok) {
          var data = JSON.parse(self.resText(res));
          if (data.code === 1 && data.data) {
            if (data.data.type === 'embed') {
              self.sourceMsg = '外部视频: ' + (data.data.embed_url || '');
              self.sources = [];
            } else {
              self.sources = data.data.sources || [];
              self.sourceMsg = self.sources.length ? '' : '无可用源';
            }
          } else {
            self.sourceMsg = data.error || '获取失败';
          }
        } else {
          self.sourceMsg = 'HTTP ' + res.status;
        }
      }).catch(function (err) {
        self.sourceFetching = false;
        self.sourceMsg = err.message || String(err);
      });
    },

    /* ===== 播放指定画质 ===== */
    playSource: function (s) {
      var viewUrl = s.view_url || s.download_url;
      if (!viewUrl) {
        this.sourceMsg = '无可用链接';
        return;
      }
      var proxyUrl = this.baseUrl + '/iwara/proxy/video?url=' + encodeURIComponent(viewUrl);
      this.saveWatchHistory(this.currentVideo, proxyUrl);
      $falcon.navTo('tools_video', { path: proxyUrl });
    },

    /* ===== 观看历史 ===== */
    saveWatchHistory: function (v, url) {
      if (!this.Dbase || !v) return;
      try {
        var key = 'iwara_history';
        var list = this.Dbase.read(key);
        if (!Array.isArray(list)) list = [];
        var vid = v.id || '';
        if (vid) {
          for (var i = 0; i < list.length; i++) {
            if (list[i] && list[i].id === vid) { list.splice(i, 1); break; }
          }
        }
        list.unshift({
          id: vid,
          title: v.title || '',
          author_name: (v.author && v.author.name) ? v.author.name : '',
          thumbnail: v.thumbnail || '',
          views: v.views || 0,
          likes: v.likes || 0,
          playUrl: url || '',
          time: Date.now()
        });
        if (list.length > 200) list = list.slice(0, 200);
        this.Dbase.write(key, list);
      } catch (e) {}
    },

    loadHistory: function () {
      if (!this.Dbase) {
        this.tipText = '无观看记录';
        this.videos = [];
        return;
      }
      try {
        var list = this.Dbase.read('iwara_history');
        if (!Array.isArray(list) || list.length === 0) {
          this.tipText = '无观看记录';
          this.videos = [];
          return;
        }
        this.videos = list.map(function (item) {
          return {
            id: item.id,
            title: item.title,
            author: { name: item.author_name || '' },
            thumbnail: item.thumbnail,
            views: item.views,
            likes: item.likes
          };
        });
        this.tipText = '';
      } catch (e) {
        this.tipText = '读取失败';
        this.videos = [];
      }
    }
  }
};
</script>

<style scoped>
.app {
  width: 100%;
  height: 100%;
  background-color: #000000;
  flex-direction: row;
  padding: 4px;
}

/* ===== 导航栏 ===== */
.rail {
  width: 56px;
  background-color: #1c1c1e;
  border-radius: 12px;
  margin-right: 8px;
  padding: 8px 4px;
  align-items: center;
}
.rb {
  width: 48px;
  height: 36px;
  border-radius: 8px;
  justify-content: center;
  align-items: center;
  margin-bottom: 4px;
}
.rl {
  font-size: 13px;
  font-weight: 500;
}
.rail-sp {
  flex: 1;
}
.dot {
  width: 8px;
  height: 8px;
  border-radius: 4px;
  margin-top: 8px;
}

/* ===== 主内容区 ===== */
.main {
  flex: 1;
  background-color: #000000;
  border-radius: 12px;
}
.scroll {
  flex: 1;
  padding: 6px;
}
.empty {
  justify-content: center;
  align-items: center;
  height: 240px;
}
.empty-txt {
  color: #636366;
  font-size: 14px;
}

/* ===== 视频卡片网格（4列） ===== */
.vrow {
  flex-direction: row;
  margin-bottom: 8px;
}
.vc {
  flex: 1;
  background-color: #1c1c1e;
  border-radius: 4px;
  margin-right: 8px;
  padding: 0;
  overflow: hidden;
}
.vph {
  background-color: transparent;
}
.vi {
  width: 100%;
  height: 130px;
  border-top-left-radius: 5px;
  border-top-right-radius: 5px;
  background-color: #2c2c2e;
}
.vb {
  flex: 1;
  padding: 6px 8px 8px 8px;
}
.vt {
  color: #ffffff;
  font-size: 12px;
  font-weight: 500;
  lines: 2;
  text-overflow: ellipsis;
  margin-bottom: 4px;
}
.va {
  color: #8e8e93;
  font-size: 11px;
  margin-bottom: 2px;
}
.vs {
  color: #636366;
  font-size: 11px;
}

/* ===== 弹窗遮罩 ===== */
.ov {
  position: absolute;
  top: 0;
  left: 0;
  width: 100%;
  height: 100%;
  background-color: rgba(0, 0, 0, 0.88);
  z-index: 999;
  justify-content: center;
  align-items: center;
}

/* ===== 详情面板 ===== */
.pn {
  width: 520px;
  background-color: #1c1c1e;
  border-radius: 12px;
  padding: 16px;
}
.p-title {
  color: #ffffff;
  font-size: 16px;
  font-weight: 600;
  margin-bottom: 8px;
  lines: 2;
  text-overflow: ellipsis;
}
.p-meta {
  color: #8e8e93;
  font-size: 12px;
  margin-bottom: 8px;
}

/* ===== 画质源按钮行 ===== */
.src-row {
  flex-direction: row;
  margin-bottom: 8px;
  flex-wrap: wrap;
}
.src-btn {
  height: 32px;
  padding: 0 14px;
  background-color: #0a84ff;
  border-radius: 8px;
  justify-content: center;
  align-items: center;
  margin-right: 8px;
  margin-bottom: 8px;
}
.src-txt {
  color: #ffffff;
  font-size: 12px;
  font-weight: 500;
}

/* ===== 信息 / URL 区域 ===== */
.p-url {
  margin-bottom: 8px;
  background-color: #2c2c2e;
  padding: 8px;
  border-radius: 8px;
}
.p-url-t {
  color: #0a84ff;
  font-size: 11px;
  lines: 2;
  text-overflow: ellipsis;
}

/* ===== 相关推荐 ===== */
.rel-box {
  margin-bottom: 12px;
}
.rel-title {
  color: #ffffff;
  font-size: 12px;
  font-weight: 600;
  margin-bottom: 8px;
}
.rel-scroll {
  height: 112px;
  flex-direction: row;
}
.rel-card {
  width: 120px;
  margin-right: 8px;
}
.rel-img {
  width: 120px;
  height: 68px;
  border-radius: 8px;
  background-color: #2c2c2e;
  margin-bottom: 4px;
}
.rel-name {
  color: #d1d1d6;
  font-size: 11px;
  lines: 2;
  text-overflow: ellipsis;
}

/* ===== 底部按钮 ===== */
.p-btns {
  flex-direction: row;
}
.pb {
  height: 36px;
  justify-content: center;
  align-items: center;
  border-radius: 8px;
  flex: 1;
  margin-right: 8px;
}
.pb-w {
  background-color: #ffffff;
}
.pb-g {
  background-color: #2c2c2e;
}
.pb-t {
  color: #ffffff;
  font-size: 13px;
  font-weight: 500;
}
.pb-dark {
  color: #000000;
}

/* auto-added press states */
.rb:active { opacity: 0.65; }
.vc:active { opacity: 0.65; }
.ov:active { opacity: 0.65; }
.src-btn:active { opacity: 0.65; }
.rel-card:active { opacity: 0.65; }
.pb:active { opacity: 0.65; }
.pb-w:active { opacity: 0.65; }
.pb-g:active { opacity: 0.65; }
</style>

<template>
  <div class="app">
    <div class="rail">
      <div class="rb rb-s" @click="goSearch" @tap="goSearch">
        <text class="rl rl-s">搜</text>
      </div>
      <div v-if="navStack.length" class="rb rb-bk" @click="goBack" @tap="goBack">
        <text class="rl rl-bk">反{{ navStack.length > 1 ? navStack.length : '' }}</text>
      </div>
      <div class="rail-sp"></div>
      <div class="dot" :style="{ backgroundColor: statusColor }"></div>
    </div>

    <div class="main">
      <div v-if="!hasContent" class="empty">
        <text class="empty-txt">{{ tipText }}</text>
      </div>

      <div v-else class="ct">
        <div v-if="mainVideo.src" class="pv" @click="playVideo" @tap="playVideo">
          <image class="pv-img" :src="mainVideo.poster || ''" mode="aspectFill"></image>
          <div class="pv-mask">
            <text class="pv-btn">▶</text>
          </div>
        </div>

        <scroller class="rv">
          <div v-for="(row, ri) in videoRows" :key="ri" class="vrow">
            <div
              :key="ci" v-for="(v, ci) in row"
              :key="ci"
              class="vc"
              @click="onCardClick(v)"
              @tap="onCardClick(v)"
            >
              <image class="vi" :src="v.thumbnail" mode="aspectFill"></image>
              <div class="vb">
                <text class="vt">{{ v.title }}</text>
                <text class="vs">{{ v.duration || '' }}</text>
              </div>
            </div>
            <div v-if="row.length < cols" class="vc vph"></div>
            <div v-if="row.length < cols - 1" class="vc vph"></div>
            <div v-if="row.length < cols - 2" class="vc vph"></div>
          </div>
        </scroller>
      </div>
    </div>
  </div>
</template>

<script>
import { DEFAULT_API_BASE, loadApiBase } from '../../utils/api-config.js';

export default {
  data: function () {
    return {
      bridge: null,
      Fetch: null,
      Dbase: null,
      baseUrl: DEFAULT_API_BASE,
      keyword: '',
      mainVideo: {},
      relatedVideos: [],
      navStack: [],
      isLoading: false,
      tipText: '搜索以开始'
    };
  },
  computed: {
    statusColor: function () {
      if (!this.Fetch) return '#ff453a';
      if (this.isLoading) return '#ff9f0a';
      return '#30d158';
    },
    hasContent: function () {
      return !!(this.mainVideo.src || this.relatedVideos.length);
    },
    cols: function () {
      return this.mainVideo.src ? 3 : 4;
    },
    videoRows: function () {
      var c = this.cols;
      var rows = [];
      for (var i = 0; i < this.relatedVideos.length; i += c) {
        rows.push(this.relatedVideos.slice(i, i + c));
      }
      return rows;
    }
  },
  mounted: function () {
    var self = this;
    setTimeout(function () { self.initBridge(); }, 600);
  },
  methods: {
    onShow: function () {
      this.applyApiBaseConfig();
    },

    applyApiBaseConfig: function () {
      this.baseUrl = loadApiBase(this.Dbase);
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

    initBridge: function () {
      try {
        var M = null;
        try { M = require('bridge'); } catch (e) {}
        if (!M && typeof bridge !== 'undefined') M = bridge;
        if (M) {
          this.bridge = M;
          if (M.Fetch) {
            this.Fetch = M.Fetch;
            if (this.Fetch.__update) {
              var F = this.Fetch;
              setInterval(function () { F.__update(); }, 16);
            }
          }
          this.Dbase = M.Datas || M.Dbase || null;
          this.applyApiBaseConfig();
        }
      } catch (e) {}
    },

    goSearch: function () {
      this.openKeyboardForSearch();
    },

    goBack: function () {
      if (!this.navStack.length) return;
      var prev = this.navStack.pop();
      this.mainVideo = prev.mainVideo;
      this.relatedVideos = prev.relatedVideos;
    },

    openKeyboardForSearch: function () {
      var self = this;
      $falcon.navTo('tools_keyboard', { data: self.keyword });
      var handler = function (e) {
        $falcon.off('tools_keyboard', handler);
        var kw = self.normalizeKbData(e.data);
        self.keyword = kw;
        if (kw && kw.trim && kw.trim().length > 0) self.doSearch();
      };
      $falcon.on('tools_keyboard', handler);
    },

    doSearch: function () {
      if (!this.keyword || !this.keyword.trim()) return;
      this.navStack = [];
      var url = 'https://www.wetvag.com/search.php?q=' + encodeURIComponent(this.keyword.trim());
      this.fetchPage(url);
    },

    fetchPage: function (url) {
      if (!this.Fetch || this.isLoading) return;
      var self = this;
      self.isLoading = true;
      self.tipText = '...';
      self.mainVideo = {};
      self.relatedVideos = [];

      var api = self.baseUrl + '/wetvag?url=' + encodeURIComponent(url);
      var p = self.Fetch.fetch(api, { method: 'GET', timeout: 15 });

      p.then(function (res) {
        var raw = self.resText(res);
        try {
          var data = JSON.parse(raw);
          if (data.error) {
            self.tipText = data.error;
          } else {
            self.mainVideo = data.main_video || {};
            self.relatedVideos = data.related_videos || [];
            if (!self.mainVideo.src && !self.relatedVideos.length) {
              self.tipText = '无结果';
            }
          }
        } catch (e) {
          self.tipText = '解析失败';
        }
        self.isLoading = false;
      }).catch(function (err) {
        self.tipText = err.message || String(err);
        self.isLoading = false;
      });
    },

    onCardClick: function (v) {
      if (!v || !v.url) return;
      this.navStack.push({
        mainVideo: JSON.parse(JSON.stringify(this.mainVideo)),
        relatedVideos: JSON.parse(JSON.stringify(this.relatedVideos))
      });
      this.fetchPage(v.url);
    },

    playVideo: function () {
      if (this.mainVideo.src) {
        $falcon.navTo('tools_video', { path: this.mainVideo.src });
      }
    }
  }
};
</script>

<style scoped>
.app {
  width: 640px;
  height: 260px;
  background-color: #000000;
  flex-direction: row;
  padding: 4px;
}

/* ===== 侧栏 ===== */
.rail {
  width: 56px;
  background-color: #1c1c1e;
  border-radius: 12px;
  margin-right: 6px;
  padding: 8px 4px;
  align-items: center;
}

.rb {
  width: 48px;
  height: 42px;
  border-radius: 10px;
  justify-content: center;
  align-items: center;
  margin-bottom: 6px;
}

.rl {
  font-size: 13px;
  font-weight: 500;
}

.rb-s {
  background-color: #ffffff;
}

.rl-s {
  color: #000000;
}

.rb-bk {
  background-color: #2c2c2e;
}

.rl-bk {
  color: #ff9f0a;
}

.rail-sp {
  flex: 1;
}

.dot {
  width: 8px;
  height: 8px;
  border-radius: 4px;
  margin-top: 6px;
}

/* ===== 主区域 ===== */
.main {
  flex: 1;
  border-radius: 12px;
}

.empty {
  flex: 1;
  justify-content: center;
  align-items: center;
}

.empty-txt {
  color: #636366;
  font-size: 14px;
}

/* ===== 内容布局 ===== */
.ct {
  flex: 1;
  flex-direction: row;
  padding: 2px;
}

/* ===== 主播放区 ===== */
.pv {
  width: 310px;
  margin-right: 8px;
  border-radius: 10px;
  overflow: hidden;
}

.pv-img {
  width: 310px;
  height: 250px;
  background-color: #1c1c1e;
}

.pv-mask {
  position: absolute;
  left: 0;
  top: 0;
  width: 310px;
  height: 250px;
  justify-content: center;
  align-items: center;
  background-color: #000000;
}

.pv-btn {
  color: #ffffff;
  font-size: 42px;
}

/* ===== 推荐列表 ===== */
.rv {
  flex: 1;
}

.vrow {
  flex-direction: row;
  margin-bottom: 6px;
}

.vc {
  flex: 1;
  background-color: #1c1c1e;
  border-radius: 6px;
  margin-right: 6px;
  overflow: hidden;
}

.vph {
  background-color: transparent;
}

.vi {
  width: 100%;
  height: 95px;
  background-color: #2c2c2e;
}

.vb {
  padding: 4px 6px 6px 6px;
}

.vt {
  color: #ffffff;
  font-size: 11px;
  font-weight: 500;
  lines: 2;
  text-overflow: ellipsis;
  margin-bottom: 2px;
}

.vs {
  color: #636366;
  font-size: 10px;
}
</style>

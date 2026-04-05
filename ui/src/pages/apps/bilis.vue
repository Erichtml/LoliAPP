<template>
  <div class="app">
    <div class="rail">
      <div v-if="!isLoggedIn" class="rb" :style="tbs('hot')" @click="goHot">
        <text class="rl" :style="tfs('hot')">热</text>
      </div>
      <div v-if="isLoggedIn" class="rb" :style="tbs('rcmd')" @click="goRcmd">
        <text class="rl" :style="tfs('rcmd')">推</text>
      </div>
      <div class="rb" :style="tbs('search')" @click="goSearch">
        <text class="rl" :style="tfs('search')">搜</text>
      </div>
      <div class="rb" :style="tbs('history')" @click="goHistory">
        <text class="rl" :style="tfs('history')">历</text>
      </div>
      <div v-if="tab === 'history'" class="rb rb-danger" @click="clearHistory">
        <text class="rl rl-danger">清</text>
      </div>
      <div class="rail-sp"></div>
      <div class="rb" :style="loginBtnStyle" @click="onLoginBtnClick">
        <text class="rl" :style="loginTxtStyle">{{ loginChar }}</text>
      </div>
      <div class="dot" :style="{ backgroundColor: statusColor }"></div>
    </div>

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
            <image class="vi" :src="v.cover" mode="aspectFill"></image>
            <div class="vb">
              <text class="vt">{{ v.title }}</text>
              <text class="va">{{ v.author || '' }}</text>
              <text class="vs">{{ formatPlay(v) }}</text>
            </div>
            <!-- 历史模式：显示单项删除按钮 -->
            <div v-if="tab === 'history'" class="vc-del-btn" @click.stop="deleteHistoryItem(v.bvid)">
              <text class="vc-del-txt">X</text>
            </div>
          </div>
          <div v-if="row.length <= 3" class="vc vph"></div>
          <div v-if="row.length <= 2" class="vc vph"></div>
          <div v-if="row.length <= 1" class="vc vph"></div>
        </div>
      </scroller>
    </div>

    <div v-if="showModal" class="ov" @click="eatEvent">
      <div class="pn">
        <text class="p-title">{{ currentVideo.title }}</text>
        <text class="p-meta">{{ currentVideo.author }} · {{ currentVideo.bvid }} · {{ formatNum(currentVideo.play) }}</text>
        <div class="p-btns">
          <div class="pb pb-w" @click="getVideoUrl">
            <text class="pb-t pb-dark">播放</text>
          </div>
          <div class="pb pb-g" @click="closeVideoModal">
            <text class="pb-t">关闭</text>
          </div>
        </div>
        <div v-if="videoUrl" class="p-url">
          <text class="p-url-t">{{ videoUrl }}</text>
        </div>
      </div>
    </div>

    <div v-if="showLoginModal" class="ov" @click="eatEvent">
      <div class="pn pn-sm">
        <div v-if="!isLoggedIn">
          <text class="p-title">Bilibili</text>
          <div v-if="qrLoading" class="qr-zone">
            <text class="empty-txt">...</text>
          </div>
          <div v-else-if="qrBase64" class="qr-zone">
            <image class="qr-img" :src="qrBase64" mode="aspectFit"></image>
            <text class="qr-st" :style="{ color: qrStatusColor }">{{ qrStatusText }}</text>
          </div>
          <div v-else class="qr-zone">
            <text class="empty-txt">{{ qrError || '点击生成' }}</text>
          </div>
          <div v-if="debugInfo" class="dbg">
            <text class="dbg-t">{{ debugInfo }}</text>
          </div>
          <div class="p-btns">
            <div class="pb pb-w" @click="generateQrCode">
              <text class="pb-t pb-dark">{{ qrBase64 ? '刷新' : '生成' }}</text>
            </div>
            <div class="pb pb-g" @click="closeLogin">
              <text class="pb-t">关闭</text>
            </div>
          </div>
        </div>
        <div v-else>
          <text class="p-title">{{ userInfo.uname || 'User' }}</text>
          <text class="p-meta">UID {{ userInfo.mid || '-' }} · Lv{{ userInfo.level || 0 }}</text>
          <div v-if="debugInfo" class="dbg">
            <text class="dbg-t">{{ debugInfo }}</text>
          </div>
          <div class="p-btns">
            <div class="pb pb-g" @click="testUserInfo">
              <text class="pb-t">验证</text>
            </div>
            <div class="pb pb-g" @click="doLogout">
              <text class="pb-t">退出</text>
            </div>
            <div class="pb pb-g" @click="closeLogin">
              <text class="pb-t">关闭</text>
            </div>
          </div>
        </div>
      </div>
    </div>
  </div>
</template>

<script>
import { DEFAULT_API_BASE, loadApiBase } from '../../utils/api-config.js';

export default {
  data: function () {
    return {
      bridge: null, Fetch: null, Dbase: null,
      baseUrl: DEFAULT_API_BASE,
      keyword: '', videos: [], isLoading: false,
      tipText: '...', tab: 'hot',
      showModal: false, currentVideo: {}, videoUrl: '',
      showLoginModal: false, isLoggedIn: false,
      credentials: null, userInfo: {}, debugInfo: '',
      qrLoading: false, qrBase64: '', qrKey: '', qrError: '',
      qrStatusText: '', qrStatusColor: '#636366', pollTimer: null,
      freshIdx: 1, followOffset: '', followPage: 1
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
    loginChar: function () {
      if (this.isLoggedIn && this.userInfo && this.userInfo.uname) {
        return this.userInfo.uname.substring(0, 1);
      }
      return '登录';
    },
    loginBtnStyle: function () {
      return { backgroundColor: this.isLoggedIn ? '#ffffff' : '#2c2c2e' };
    },
    loginTxtStyle: function () {
      return { color: this.isLoggedIn ? '#000000' : '#636366' };
    }
  },
  mounted: function () {
    var self = this;
    setTimeout(function () {
      self.initBridge();
      setTimeout(function () {
        self.loadCredentials();
        if (self.isLoggedIn) {
          self.tab = 'rcmd';
          self.getRecommend();
        } else {
          self.tab = 'hot';
          self.getHot();
        }
      }, 300);
    }, 600);
  },
  methods: {
    onShow: function () {
      this.applyApiBaseConfig();
    },

    applyApiBaseConfig: function () {
      this.baseUrl = loadApiBase(this.Dbase);
    },

    tbs: function (t) {
      return { backgroundColor: this.tab === t ? '#ffffff' : '#2c2c2e' };
    },
    tfs: function (t) {
      return { color: this.tab === t ? '#000000' : '#636366' };
    },
    goHot: function () { this.tab = 'hot'; this.getHot(); },
    goSearch: function () { this.tab = 'search'; this.openKeyboardForSearch(); },
    goRcmd: function () { this.tab = 'rcmd'; this.getRecommend(); },
    goHistory: function () { this.tab = 'history'; this.loadHistory(); },

    eatEvent: function () {},
    formatNum: function (n) {
      if (!n) return '0';
      if (n >= 10000) return (n / 10000).toFixed(1) + '万';
      return n.toString();
    },
    formatPlay: function (v) {
      return this.formatNum(v.play) + ' · ' + this.formatNum(v.danmaku);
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
    onCardClick: function (v) {
      if (this.showModal || this.showLoginModal) return;
      this.currentVideo = v;
      this.videoUrl = '';
      this.showModal = true;
    },
    closeVideoModal: function () { this.showModal = false; },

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

    loadCredentials: function () {
      if (!this.Dbase) return;
      try {
        var c = this.Dbase.read('bili_credentials');
        if (c && c.sessdata) {
          this.credentials = c;
          this.isLoggedIn = true;
          this.softVerify();
        }
      } catch (e) {}
    },
    saveCredentials: function (c) {
      this.credentials = c;
      this.isLoggedIn = true;
      if (this.Dbase) {
        try { this.Dbase.write('bili_credentials', c); } catch (e) {}
      }
    },
    clearCredentials: function () {
      this.credentials = null;
      this.isLoggedIn = false;
      this.userInfo = {};
      this.debugInfo = '';
      if (this.Dbase) {
        try { this.Dbase.write('bili_credentials', null); } catch (e) {}
      }
    },
    softVerify: function () {
      if (!this.Fetch || !this.credentials) return;
      var self = this;
      self.debugInfo = '...';
      var p = self.Fetch.fetch(self.baseUrl + '/bili/user/info', {
        method: 'POST', timeout: 10,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(self.credentials)
      });
      p.then(function (res) {
        var raw = self.resText(res);
        try {
          var data = JSON.parse(raw);
          if (data.code === 1 && data.data && data.data.is_login) {
            self.userInfo = data.data;
            self.isLoggedIn = true;
            self.debugInfo = '';
          } else {
            self.isLoggedIn = false;
            self.userInfo = {};
            self.debugInfo = data.error || 'invalid';
          }
        } catch (e) {
          self.isLoggedIn = false;
          self.debugInfo = 'parse error';
        }
      }).catch(function (err) {
        self.debugInfo = err.message || String(err);
      });
    },
    testUserInfo: function () { this.debugInfo = '...'; this.softVerify(); },

    onLoginBtnClick: function () {
      this.showLoginModal = true;
      if (!this.isLoggedIn && !this.qrBase64) this.generateQrCode();
    },
    closeLogin: function () { this.showLoginModal = false; this.stopPolling(); },
    doLogout: function () { 
      this.clearCredentials(); 
      this.showLoginModal = false;
      this.tab = 'hot';
      this.getHot();
    },

    generateQrCode: function () {
      if (!this.Fetch) return;
      var self = this;
      self.stopPolling();
      self.qrLoading = true;
      self.qrBase64 = '';
      self.qrError = '';
      self.debugInfo = '';
      self.qrStatusText = '';
      self.qrStatusColor = '#636366';

      var p = self.Fetch.fetch(self.baseUrl + '/bili/login/qrcode/generate', {
        method: 'GET', timeout: 10
      });

      p.then(function (res) {
        self.qrLoading = false;
        if (res.ok) {
          var data = JSON.parse(self.resText(res));
          if (data.code === 1 && data.data) {
            self.qrKey = data.data.qrcode_key;
            self.qrBase64 = data.data.qrcode_base64 || '';
            if (!self.qrBase64) self.qrError = 'URL: ' + data.data.url;
            self.qrStatusText = '请扫码';
            self.qrStatusColor = '#0a84ff';
            self.startPolling();
          } else {
            self.qrError = data.error || '失败';
          }
        } else {
          self.qrError = 'HTTP ' + res.status;
        }
      }).catch(function (err) {
        self.qrLoading = false;
        self.qrError = err.message || String(err);
      });
    },

    startPolling: function () {
      var self = this;
      self.stopPolling();
      self.pollTimer = setInterval(function () { self.pollQrCode(); }, 2500);
    },
    stopPolling: function () {
      if (this.pollTimer) { clearInterval(this.pollTimer); this.pollTimer = null; }
    },

    pollQrCode: function () {
      if (!this.Fetch || !this.qrKey) return;
      var self = this;
      var p = self.Fetch.fetch(
        self.baseUrl + '/bili/login/qrcode/poll?qrcode_key=' + encodeURIComponent(self.qrKey),
        { method: 'GET', timeout: 10 }
      );
      p.then(function (res) {
        if (!res.ok) return;
        var data = JSON.parse(self.resText(res));
        if (data.code !== 1 || !data.data) return;
        var d = data.data;

        if (d.status === 'waiting') {
          self.qrStatusText = '等待扫码';
          self.qrStatusColor = '#636366';
        } else if (d.status === 'scanned') {
          self.qrStatusText = '已扫码';
          self.qrStatusColor = '#ff9f0a';
        } else if (d.status === 'expired') {
          self.qrStatusText = '已过期';
          self.qrStatusColor = '#ff453a';
          self.stopPolling();
        } else if (d.status === 'success') {
          self.stopPolling();
          if (d.credentials && d.credentials.sessdata) {
            self.saveCredentials(d.credentials);
            self.qrStatusText = '成功';
            self.qrStatusColor = '#30d158';
            self.debugInfo = '';
            setTimeout(function () { 
              self.softVerify();
              self.tab = 'rcmd';
              self.getRecommend();
            }, 500);
          } else {
            self.qrStatusText = '失败';
            self.qrStatusColor = '#ff453a';
            self.debugInfo = JSON.stringify(d._debug || d, null, 2);
          }
        }
      }).catch(function () {});
    },

    clearHistory: function () {
      if (!this.Dbase) return;
      try {
        this.Dbase.write('bili_watch_history', []);
        this.videos = [];
        this.tipText = '历史已清空';
      } catch (e) {}
    },

    deleteHistoryItem: function (bvid) {
      if (!this.Dbase) return;
      try {
        var list = this.Dbase.read('bili_watch_history');
        if (!Array.isArray(list)) return;
        list = list.filter(function(item) { return item.bvid !== bvid; });
        this.Dbase.write('bili_watch_history', list);
        this.videos = this.videos.filter(function(v) { return v.bvid !== bvid; });
      } catch (e) {}
    },

    loadHistory: function () {
      if (!this.Dbase) {
        this.tipText = '无历史记录';
        this.videos = [];
        return;
      }
      try {
        var list = this.Dbase.read('bili_watch_history');
        if (!Array.isArray(list) || list.length === 0) {
          this.tipText = '无历史记录';
          this.videos = [];
          return;
        }
        this.videos = list.map(function (item) {
          return {
            bvid: item.bvid,
            title: item.title,
            author: item.author,
            cover: item.cover,
            play: item.play,
            danmaku: item.danmaku
          };
        });
        this.tipText = '';
      } catch (e) {
        this.tipText = '读取失败';
        this.videos = [];
      }
    },

    getRecommend: function () {
      if (!this.Fetch || this.isLoading) return;
      if (!this.isLoggedIn || !this.credentials) {
        this.tipText = '请先登录';
        this.onLoginBtnClick();
        return;
      }
      var self = this;
      self.isLoading = true;
      self.videos = [];
      self.tipText = '...';

      var body = {
        sessdata: self.credentials.sessdata,
        bili_jct: self.credentials.bili_jct,
        dedeuserid: self.credentials.dedeuserid,
        fresh_idx: self.freshIdx,
        ps: 20
      };

      var p = self.Fetch.fetch(self.baseUrl + '/bili/recommend', {
        method: 'POST', timeout: 15,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body)
      });

      p.then(function (res) {
        if (res.ok) {
          var data = JSON.parse(self.resText(res));
          if (data.code === 1 && data.data) {
            self.videos = data.data.videos || [];
            self.freshIdx++;
            if (!self.videos.length) self.tipText = '暂无推荐';
          } else {
            self.tipText = data.error || '失败';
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
      if (!this.Fetch || !this.keyword || this.isLoading) return;
      var self = this;
      self.isLoading = true;
      self.videos = [];
      self.tipText = '...';

      var p = self.Fetch.fetch(self.baseUrl + '/bili/search', {
        method: 'POST', timeout: 15,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ keyword: self.keyword, page: 1 })
      });

      p.then(function (res) {
        if (res.ok) {
          var data = JSON.parse(self.resText(res));
          if (data.code === 1 && data.data) {
            self.videos = data.data.videos || [];
            if (!self.videos.length) self.tipText = '未找到';
          } else {
            self.tipText = data.error || '失败';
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

    getHot: function () {
      if (!this.Fetch || this.isLoading) return;
      var self = this;
      self.isLoading = true;
      self.videos = [];
      self.keyword = '';
      self.tipText = '...';

      var p = self.Fetch.fetch(self.baseUrl + '/bili/hot?limit=20', {
        method: 'GET', timeout: 15
      });

      p.then(function (res) {
        if (res.ok) {
          var data = JSON.parse(self.resText(res));
          if (data.code === 1 && data.data) {
            self.videos = data.data.videos || [];
            if (!self.videos.length) self.tipText = '暂无热门';
          } else {
            self.tipText = data.error || '失败';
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

    saveWatchHistory: function (v, url) {
      if (!this.Dbase || !v) return;
      try {
        var key = 'bili_watch_history';
        var list = this.Dbase.read(key);
        if (!Array.isArray(list)) list = [];
        var bvid = v.bvid || '';
        if (bvid) {
          for (var i = 0; i < list.length; i++) {
            if (list[i] && list[i].bvid === bvid) { list.splice(i, 1); break; }
          }
        }
        list.unshift({
          bvid: bvid, title: v.title || '', author: v.author || '',
          cover: v.cover || '', play: v.play || 0, danmaku: v.danmaku || 0,
          playUrl: url || '', time: Date.now()
        });
        if (list.length > 200) list = list.slice(0, 200);
        this.Dbase.write(key, list);
      } catch (e) {}
    },

    getVideoUrl: function () {
      if (!this.Fetch || !this.currentVideo.bvid) return;
      var self = this;
      // 使用 GET 接口，后端返回可直接播放的合并流 URL
      // ffmpeg 会从合并流中同时解出视频帧（→ fb0）和音频（→ FIFO → aplay）
      self.videoUrl = '获取中...';
      var p = self.Fetch.fetch(
        self.baseUrl + '/bili/video/url/' + self.currentVideo.bvid,
        { method: 'GET', timeout: 20 }
      );
      p.then(function (res) {
        if (res.ok) {
          var data = JSON.parse(self.resText(res));
          if (data.code === 1 && data.data && data.data.play_url) {
            var vurl = data.data.play_url;
            self.videoUrl = vurl;
            self.saveWatchHistory(self.currentVideo, vurl);
            $falcon.navTo('tools_video', { path: vurl });
          } else {
            self.videoUrl = data.error || '无播放地址';
          }
        } else {
          self.videoUrl = 'HTTP ' + res.status;
        }
      }).catch(function (err) {
        self.videoUrl = err.message || String(err);
      });
    }
  },

  beforeDestroy: function () {
    this.stopPolling();
  }
};
</script>

<style scoped>
.app {
  width: 100vw;
  height: 100vh;
  box-sizing: border-box;
  background-color: #000000;
  flex-direction: row;
  padding: 4px;
  overflow: hidden;
}

/* ===== 导航栏 ===== */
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

.rail-sp {
  flex: 1;
}

.dot {
  width: 8px;
  height: 8px;
  border-radius: 4px;
  margin-top: 6px;
}

/* ===== 主内容区 ===== */
.main {
  flex: 1;
  background-color: #000000;
  border-radius: 12px;
  overflow: hidden;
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

/* 历史删除相关 */
.vc-del-btn {
  position: absolute;
  top: 4px;
  right: 4px;
  width: 20px;
  height: 20px;
  background-color: #ff3b30;
  border-radius: 10px;
  justify-content: center;
  align-items: center;
  z-index: 5;
}
.vc-del-txt { color: #fff; font-size: 10px; font-weight: bold; }
.rb-danger { background-color: #2c1010; }
.rl-danger { color: #ff3b30; font-size: 11px; }

/* ===== 视频行（4列布局）===== */
.vrow {
  flex-direction: row;
  margin-bottom: 8px;
}

.vc {
  flex: 1;
  background-color: #1c1c1e;
  border-radius: 5px;
  margin-right: 8px;
  padding: 0;
  overflow: hidden;
  position: relative;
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
  font-size: 10px;
}

/* ===== 弹窗遮罩 ===== */
.ov {
  position: absolute;
  top: 0;
  left: 0;
  width: 100%;
  height: 100%;
  background-color: #000000;
  z-index: 999;
  justify-content: center;
  align-items: center;
}

/* ===== 面板 ===== */
.pn {
  width: 80vw;
  max-width: 345px;
  box-sizing: border-box;
  background-color: #1c1c1e;
  border-radius: 14px;
  padding: 16px;
}

.pn-sm {
  width: 72vw;
  max-width: 252px;
  box-sizing: border-box;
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
  margin-bottom: 12px;
}

.p-btns {
  flex-direction: row;
}

.pb {
  height: 36px;
  justify-content: center;
  align-items: center;
  border-radius: 8px;
  flex: 1;
  margin-right: 6px;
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

.p-url {
  margin-top: 10px;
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

/* ===== 二维码区 ===== */
.qr-zone {
  justify-content: center;
  align-items: center;
  margin-bottom: 12px;
  height: 110px;
  background-color: #2c2c2e;
  border-radius: 10px;
}

.qr-img {
  width: 90px;
  height: 90px;
  border-radius: 8px;
  background-color: #ffffff;
  margin-bottom: 6px;
}

.qr-st {
  font-size: 11px;
  text-align: center;
}

/* ===== 调试信息 ===== */
.dbg {
  background-color: #2c2c2e;
  border-radius: 8px;
  padding: 6px;
  margin-bottom: 10px;
  max-height: 50px;
}

.dbg-t {
  color: #636366;
  font-size: 10px;
  lines: 4;
  text-overflow: ellipsis;
}
</style>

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

        <!-- 画质选择 -->
        <div v-if="availableQualities.length > 0" class="p-quality-row">
          <div v-if="!isLoggedIn" class="q-btn" :style="{backgroundColor: selectedQuality === 0 ? '#0a84ff' : '#2c2c2e'}"
               @click="selectedQuality = 0">
            <text class="q-btn-t">自动</text>
          </div>
          <div v-for="(qid, qi) in availableQualities" :key="qi"
               class="q-btn" :style="{backgroundColor: selectedQuality === qid ? '#0a84ff' : '#2c2c2e'}"
               @click="selectedQuality = qid">
            <text class="q-btn-t">{{ qualityLabel(qid) }}</text>
          </div>
        </div>
        <div v-if="qualityLoading" class="p-quality-hint">
          <text class="p-hint-t">查询可用画质...</text>
        </div>

        <div class="p-btns">
          <div class="pb pb-w" @click="getVideoUrl">
            <text class="pb-t pb-dark">播放</text>
          </div>
          <div class="pb pb-c" :style="cacheBusy ? { opacity: 0.5 } : {}" @click="cacheAndPlay">
            <text class="pb-t">缓存后播放</text>
          </div>
          <div class="pb pb-c2" :style="cacheBusy ? { opacity: 0.5 } : {}" @click="cacheVideo(false)">
            <text class="pb-t">缓存</text>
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
      bridge: null, Fetch: null, Dbase: null, Shell: null,
      baseUrl: DEFAULT_API_BASE,
      keyword: '', videos: [], isLoading: false,
      tipText: '...', tab: 'hot',
      showModal: false, currentVideo: {}, videoUrl: '',
      availableQualities: [], qualityDescMap: {}, selectedQuality: 0, qualityLoading: false,
      cacheBusy: false, cacheTimer: null,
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
    log: function (msg) {
      var line = new Date().toISOString() + ' ' + msg + '\n';
      if (this.Shell && typeof this.Shell.exec === 'function') {
        var escaped = line.replace(/'/g, "'\\''");
        this.Shell.exec("mkdir -p /userdisk/loli && printf '%s' '" + escaped + "' >> /userdisk/loli/network.log");
      }
      console.log(msg);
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
      this.availableQualities = [];
      this.selectedQuality = 0;
      this.showModal = true;
      if (this.isLoggedIn) this.fetchQualityList(v.bvid);
    },
    closeVideoModal: function () { this.showModal = false; },

    // 画质名称：优先用 API 返回的描述，否则用本地 map
    qualityLabel: function(qid) {
      if (this.qualityDescMap && this.qualityDescMap[qid]) return this.qualityDescMap[qid];
      var map = { 127:'8K', 120:'4K', 116:'1080P60', 112:'1080P+', 80:'1080P', 64:'720P', 32:'480P', 16:'360P' };
      return map[qid] || (qid + 'P');
    },

    // 登录后优先用凭据 POST 获取可用画质，默认选择最高可用画质
    fetchQualityList: function(bvid) {
      if (!this.Fetch || !bvid || !this.isLoggedIn) return;
      var self = this;
      self.qualityLoading = true;
      self.availableQualities = [];
      self.qualityDescMap = {};
      var body = { bvid: bvid };
      if (self.credentials) {
        body.sessdata = self.credentials.sessdata;
        body.bili_jct = self.credentials.bili_jct;
        body.dedeuserid = self.credentials.dedeuserid;
      }
      var p = self.Fetch.fetch(self.baseUrl + '/bili/video/url', {
        method: 'POST', timeout: 15,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body)
      });
      p.then(function(res) {
        self.qualityLoading = false;
        if (!res.ok) return;
        try {
          var data = JSON.parse(self.resText(res));
          if (data.code === 1 && data.data) {
            var d = data.data;
            var qualities = Array.isArray(d.accept_quality) ? d.accept_quality : [];
            var descs = Array.isArray(d.accept_description) ? d.accept_description : [];
            // 从高到低排序
            self.availableQualities = qualities.slice().sort(function(a,b){return b-a;});
            // 构建 id→描述 映射
            var descMap = {};
            for (var i = 0; i < qualities.length; i++) {
              if (descs[i]) descMap[qualities[i]] = descs[i];
            }
            self.qualityDescMap = descMap;
            if (self.availableQualities.length > 0) {
              self.selectedQuality = self.availableQualities[0];
            }
          }
        } catch(e) {}
      }).catch(function() { self.qualityLoading = false; });
    },

    ensureLoginQualityReady: function (actionName) {
      if (!this.isLoggedIn) return true;
      if (this.qualityLoading) {
        this.videoUrl = '正在获取画质，请稍候...';
        return false;
      }
      if (!this.availableQualities || this.availableQualities.length === 0) {
        this.videoUrl = '请先选择画质';
        this.fetchQualityList(this.currentVideo && this.currentVideo.bvid);
        return false;
      }
      if (!(this.selectedQuality > 0)) {
        this.selectedQuality = this.availableQualities[0];
      }
      this.videoUrl = '[' + this.qualityLabel(this.selectedQuality) + '] ' + actionName;
      return true;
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
          this.baseUrl = loadApiBase(this.Dbase);
          this.Shell = M.Shell || null;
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

    // 解析 B 站返回的 URL：
    // 1. play_url / audio_url
    // 2. "videoUrl|||audioUrl" 拼接格式
    // 3. url / video_url / backup_urls[0]
    // 4. dash.video[0].baseUrl + dash.audio[0].baseUrl
    // 返回 { vurl, aurl } 与 Video.cpp setAudioTrack 逻辑对齐。
    parseBiliUrls: function (data) {
      var raw = '';
      var vurl = '', aurl = '';
      if (data && typeof data.play_url === 'string' && data.play_url) raw = data.play_url;
      else if (data && typeof data.url === 'string' && data.url) raw = data.url;
      else if (data && typeof data.video_url === 'string' && data.video_url) raw = data.video_url;
      else if (data && Array.isArray(data.backup_urls) && data.backup_urls[0]) raw = data.backup_urls[0];
      var SEP = '|||';
      var sepIdx = raw.indexOf(SEP);
      if (sepIdx >= 0) {
        vurl = raw.substring(0, sepIdx);
        aurl = raw.substring(sepIdx + SEP.length);
      } else {
        vurl = raw;
        aurl = (data && data.audio_url) || (data && data.audioUrl) || '';
      }

      if ((!vurl || !aurl) && data && data.dash) {
        var dash = data.dash || {};
        var dv = Array.isArray(dash.video) ? dash.video[0] : null;
        var da = Array.isArray(dash.audio) ? dash.audio[0] : null;
        if (!vurl && dv) vurl = dv.baseUrl || dv.base_url || dv.url || '';
        if (!aurl && da) aurl = da.baseUrl || da.base_url || da.url || '';
      }

      if (!vurl && data && Array.isArray(data.durl) && data.durl[0]) {
        vurl = data.durl[0].url || '';
      }
      return { vurl: vurl.trim(), aurl: aurl.trim() };
    },

    hasPlayableUrls: function (data) {
      var parsed = this.parseBiliUrls(data || {});
      return !!parsed.vurl;
    },

    shouldRetryWithoutQuality: function (data, raw, statusCode) {
      var detail = '';
      if (data && typeof data.error === 'string') detail += data.error;
      if (typeof raw === 'string') detail += ' ' + raw;
      if (detail.indexOf('force_quality') >= 0) return true;
      if (detail.indexOf("unexpected keyword argument 'qn'") >= 0) return true;
      if (detail.indexOf('unexpected keyword argument "qn"') >= 0) return true;
      if (statusCode === 500) return true;
      return false;
    },

    // ★ 判断是否为 DASH 分片（纯视频流，没有音轨）
    isDashUrl: function(url) {
      if (!url || typeof url !== 'string') return false;
      var u = url.toLowerCase();
      // 仅根据明确特征判断 DASH，避免把普通 mp4 误判
      if (u.indexOf('.m4s') >= 0) return true;
      if (u.indexOf('.mpd') >= 0) return true;
      if (u.indexOf('mime=video%2fmp4') >= 0 && u.indexOf('fnval=') >= 0) return true;
      if (u.indexOf('dash') >= 0 && u.indexOf('qn=') >= 0 && u.indexOf('.mp4') < 0) return true;
      return false;
    },

    // ★ 当 POST 返回 DASH m4s 且没有独立音轨时，
    //   通过 GET 接口拿到合并 MP4 URL，作为 setAudioTrack 的音频源
    fetchAudioFallback: function(bvid, callback) {
      var self = this;
      self.Fetch.fetch(self.baseUrl + '/bili/video/url/' + bvid, { method: 'GET', timeout: 15 })
        .then(function(res) {
          if (res.ok) {
            try {
              var d = JSON.parse(self.resText(res));
              if (d.code === 1 && d.data) {
                var parsed = self.parseBiliUrls(d.data);
                var fallback = parsed.aurl || parsed.vurl || '';
                callback((fallback || '').trim()); return;
              }
            } catch(e) {}
          }
          callback('');
        }).catch(function() { callback(''); });
    },

    // ★ 统一跳转视频页：DASH 无音轨时自动降级用 GET 合并 MP4 补音频
    navToVideo: function(bvid, vurl, aurl) {
      var self = this;
      if (!aurl && self.isDashUrl(vurl)) {
        self.videoUrl += ' (获取音轨...)';
        self.fetchAudioFallback(bvid, function(fallbackAudio) {
          $falcon.navTo('tools_video', { path: vurl, audio: fallbackAudio });
        });
      } else {
        $falcon.navTo('tools_video', { path: vurl, audio: aurl });
      }
    },

    sanitizeName: function (s) {
      var t = (s || '').replace(/[\\/:*?"<>|]/g, '_').replace(/\s+/g, ' ').trim();
      if (!t) t = 'bili_video';
      if (t.length > 64) t = t.substring(0, 64);
      return t;
    },

    cacheBaseDir: function () {
      return '/userdisk/Videos/loli/bili';
    },

    ensureCacheDir: function () {
      if (!this.Shell || !this.Shell.exec) throw new Error('Shell 不可用');
      this.Shell.exec('mkdir -p "' + this.cacheBaseDir() + '"');
    },

    clearCacheTimer: function () {
      if (this.cacheTimer) {
        clearInterval(this.cacheTimer);
        this.cacheTimer = null;
      }
    },

    downloadWithProgress: function (url, dest, label) {
      var self = this;
      return new Promise(function (resolve, reject) {
        if (!self.Fetch || typeof self.Fetch.downloadToFile !== 'function') {
          reject(new Error('Fetch.downloadToFile 不可用'));
          return;
        }
        var handle = null;
        try {
          handle = self.Fetch.downloadToFile(url, dest, {
            timeout: 300,
            followRedirects: true,
            verifySSL: false,
            headers: {
              'User-Agent': 'Mozilla/5.0 (X11; Linux armv7l) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36',
              'Referer': 'https://www.bilibili.com/',
              'Origin': 'https://www.bilibili.com',
              'Accept': '*/*'
            }
          });
          self.log('[Bili][cache][download] ' + label + ' start url=' + url.substring(0, 220) + ' -> ' + dest);
        } catch (e) {
          reject(e);
          return;
        }
        if (!handle || typeof handle.poll !== 'function') {
          reject(new Error('下载句柄无效'));
          return;
        }
        self.clearCacheTimer();
        self.cacheTimer = setInterval(function () {
          try {
            var evts = handle.poll() || [];
            for (var i = 0; i < evts.length; i++) {
              var ev = evts[i] || {};
              if (ev.type === 'progress') {
                var done = Number(ev.downloaded || 0);
                var total = Number(ev.total || 0);
                if (total > 0) {
                  var pct = Math.max(0, Math.min(100, Math.floor(done * 100 / total)));
                  self.videoUrl = label + ' 下载中 ' + pct + '%';
                } else {
                  self.videoUrl = label + ' 下载中 ' + self.formatNum(done) + 'B';
                }
              } else if (ev.type === 'done') {
                var st = Number(ev.status || 0);
                if (st <= 0 || st >= 400) {
                  self.log('[Bili][cache][download] ' + label + ' bad-http=' + st + ' -> ' + dest);
                  self.clearCacheTimer();
                  try { if (handle.destroy) handle.destroy(); } catch (e1) {}
                  reject(new Error('HTTP ' + st));
                  return;
                }
                self.log('[Bili][cache][download] ' + label + ' done -> ' + dest);
                self.clearCacheTimer();
                try { if (handle.destroy) handle.destroy(); } catch (e1) {}
                resolve(dest);
                return;
              } else if (ev.type === 'error') {
                self.log('[Bili][cache][download] ' + label + ' error=' + (ev.error || 'unknown'));
                self.clearCacheTimer();
                try { if (handle.destroy) handle.destroy(); } catch (e2) {}
                reject(new Error(ev.error || (label + ' 下载失败')));
                return;
              }
            }
          } catch (e) {
            self.log('[Bili][cache][download] ' + label + ' exception=' + String(e));
            self.clearCacheTimer();
            try { if (handle && handle.destroy) handle.destroy(); } catch (e3) {}
            reject(e);
          }
        }, 180);
      });
    },

    downloadWithRetry: function (url, dest, label) {
      var self = this;
      return self.downloadWithProgress(url, dest, label).catch(function (e1) {
        self.log('[Bili][cache][download] ' + label + ' retry once, reason=' + String(e1 && e1.message ? e1.message : e1));
        return self.downloadWithProgress(url, dest, label);
      });
    },

    fetchPlayableUrls: function () {
      var self = this;
      return new Promise(function (resolve, reject) {
        if (!self.Fetch || !self.currentVideo || !self.currentVideo.bvid) {
          reject(new Error('无可用视频'));
          return;
        }
        var resolveFromPayload = function (data, usedQuality) {
          if (!(data && data.code === 1 && data.data && self.hasPlayableUrls(data.data))) {
            reject(new Error((data && data.error) || '无播放地址'));
            return;
          }
          var parsed = self.parseBiliUrls(data.data);
          var vurl = parsed.vurl;
          var aurl = parsed.aurl;
          var actualQ = data.data.quality || usedQuality || 0;
          if (!aurl && self.isDashUrl(vurl)) {
            self.fetchAudioFallback(self.currentVideo.bvid, function (fallbackAudio) {
              resolve({
                vurl: vurl,
                aurl: fallbackAudio || '',
                quality: actualQ,
                qualityLabel: self.qualityLabel(actualQ)
              });
            });
          } else {
            resolve({
              vurl: vurl,
              aurl: aurl,
              quality: actualQ,
              qualityLabel: self.qualityLabel(actualQ)
            });
          }
        };

        if (!self.isLoggedIn) {
          self.log('[Bili][fetchPlayableUrls][GET] url=' + self.baseUrl + '/bili/video/url/' + self.currentVideo.bvid);
          self.Fetch.fetch(self.baseUrl + '/bili/video/url/' + self.currentVideo.bvid, {
            method: 'GET', timeout: 20
          }).then(function (res0) {
            self.log('[Bili][fetchPlayableUrls][GET] status=' + res0.status + ' body=' + self.resText(res0).substring(0, 400));
            if (!res0.ok) {
              reject(new Error('HTTP ' + res0.status));
              return;
            }
            try {
              var data0 = JSON.parse(self.resText(res0));
              resolveFromPayload(data0, 0);
            } catch (e0) {
              reject(e0);
            }
          }).catch(function (e0) {
            reject(e0);
          });
          return;
        }

        var body = { bvid: self.currentVideo.bvid };
        if (self.selectedQuality > 0) body.force_quality = self.selectedQuality;
        if (self.isLoggedIn && self.credentials) {
          body.sessdata = self.credentials.sessdata;
          body.bili_jct = self.credentials.bili_jct;
          body.dedeuserid = self.credentials.dedeuserid;
        }
        self.log('[Bili][fetchPlayableUrls][POST] body=' + JSON.stringify(body));
        self.Fetch.fetch(self.baseUrl + '/bili/video/url', {
          method: 'POST', timeout: 20,
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(body)
        }).then(function (res) {
          var raw = self.resText(res);
          self.log('[Bili][fetchPlayableUrls][POST] status=' + res.status + ' body=' + raw.substring(0, 600));
          if (res.ok) {
            var data = JSON.parse(raw);
            if (data && data.code === 1) {
              resolveFromPayload(data, self.selectedQuality);
              return;
            }
            if (self.selectedQuality > 0 && self.shouldRetryWithoutQuality(data, raw, res.status)) {
              var fbBody0 = { bvid: self.currentVideo.bvid };
              if (self.isLoggedIn && self.credentials) {
                fbBody0.sessdata = self.credentials.sessdata;
                fbBody0.bili_jct = self.credentials.bili_jct;
                fbBody0.dedeuserid = self.credentials.dedeuserid;
              }
              self.Fetch.fetch(self.baseUrl + '/bili/video/url', {
                method: 'POST', timeout: 20,
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(fbBody0)
              }).then(function (r0) {
                self.log('[Bili][fetchPlayableUrls][POST retry] status=' + r0.status + ' body=' + self.resText(r0).substring(0, 600));
                if (!r0.ok) {
                  reject(new Error('HTTP ' + r0.status + ' (降级失败)'));
                  return;
                }
                var d0 = JSON.parse(self.resText(r0));
                resolveFromPayload(d0, 0);
              }).catch(function (e0) {
                reject(e0);
              });
              return;
            }
            reject(new Error((data && data.error) || '无播放地址'));
            return;
          }

          // 和播放分支保持一致：后端不支持 force_quality 时自动降级重试
          if (res.status === 500 && self.selectedQuality > 0 && raw.indexOf('force_quality') === -1) {
            var fbBody = { bvid: self.currentVideo.bvid };
            if (self.isLoggedIn && self.credentials) {
              fbBody.sessdata = self.credentials.sessdata;
              fbBody.bili_jct = self.credentials.bili_jct;
              fbBody.dedeuserid = self.credentials.dedeuserid;
            }
            self.Fetch.fetch(self.baseUrl + '/bili/video/url', {
              method: 'POST', timeout: 20,
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify(fbBody)
            }).then(function (r2) {
              self.log('[Bili][fetchPlayableUrls][POST fallback] status=' + r2.status + ' body=' + self.resText(r2).substring(0, 600));
              if (!r2.ok) {
                reject(new Error('HTTP ' + r2.status + ' (降级失败)'));
                return;
              }
              var d2 = JSON.parse(self.resText(r2));
              resolveFromPayload(d2, 0);
            }).catch(function (e2) {
              reject(e2);
            });
            return;
          }

          reject(new Error('HTTP ' + res.status));
        }).catch(function (e) {
          reject(e);
        });
      });
    },

    cacheVideo: function (playAfter) {
      var self = this;
      if (self.cacheBusy) return;
      if (!self.ensureLoginQualityReady(playAfter ? '缓存后播放' : '缓存')) return;
      self.cacheBusy = true;
      self.videoUrl = '准备缓存...';

      Promise.resolve()
        .then(function () {
          self.ensureCacheDir();
          return self.fetchPlayableUrls();
        })
        .then(function (u) {
          self.log('[Bili][cache] urls v=' + (u.vurl || '').substring(0, 180) + ' a=' + (u.aurl || '').substring(0, 180));
          if (!u.vurl) throw new Error('视频地址为空');
          var ts = Date.now();
          var title = self.sanitizeName(self.currentVideo.title || self.currentVideo.bvid);
          var bvid = self.currentVideo.bvid || 'BV';
          var base = self.cacheBaseDir() + '/' + title + '_' + bvid + '_' + ts;
          var vPath = base + '_v.m4s';
          var aPath = base + '_a.m4s';
          var outPath = base + '.mp4';
          // 单路 MP4（无独立音轨）优先直存到最终文件
          if (!u.aurl && !self.isDashUrl(u.vurl) && u.vurl.indexOf('.mp4') >= 0) {
            self.videoUrl = '检测到单路MP4，直接缓存...';
            return self.downloadWithRetry(u.vurl, outPath, '视频')
              .then(function () {
                return { outPath: outPath, vurl: u.vurl, aurl: '' };
              });
          }
          // 某些返回里 aurl 本身就是可播放 mp4，直接落盘
          if (u.aurl && !self.isDashUrl(u.vurl) && !self.isDashUrl(u.aurl) && u.aurl.indexOf('.mp4') >= 0) {
            self.videoUrl = '检测到可直存地址，直接缓存...';
            return self.downloadWithRetry(u.aurl, outPath, '视频')
              .then(function () {
                return { outPath: outPath, vurl: u.vurl, aurl: u.aurl };
              });
          }
          self.videoUrl = '开始下载视频流...';
          return self.downloadWithRetry(u.vurl, vPath, '视频流')
            .then(function () {
              if (!u.aurl) {
                self.videoUrl = '未提供独立音轨，直接缓存视频流';
                self.Shell.exec('cp -f "' + vPath + '" "' + outPath + '"');
                return { outPath: outPath, vurl: u.vurl, aurl: '' };
              }
              self.videoUrl = '开始下载音频流...';
              return self.downloadWithRetry(u.aurl, aPath, '音频流')
                .then(function () {
                  self.videoUrl = '正在合并音视频...';
                  var ff = 'ffmpeg -y -i "' + vPath + '" -i "' + aPath + '" -c copy -movflags +faststart "' + outPath + '"';
                  var r = self.Shell.exec(ff);
                  var out = (typeof r === 'object' ? (r.output || '') : String(r || ''));
                  self.log('[Bili][cache][ffmpeg] out=' + out.substring(0, 400));
                  if (/error|invalid|failed/i.test(out)) {
                    // 某些设备 ffmpeg 缺失或不支持时，降级为直存可播放地址
                    if (u.aurl && u.aurl.indexOf('.mp4') >= 0) {
                      self.videoUrl = 'ffmpeg 不可用，降级为直存...';
                      self.log('[Bili][cache][ffmpeg] fallback direct-save');
                      return self.downloadWithRetry(u.aurl, outPath, '视频')
                        .then(function () {
                          return { outPath: outPath, vurl: u.vurl, aurl: u.aurl };
                        });
                    }
                    throw new Error('ffmpeg 合并失败: ' + out.substring(0, 120));
                  }
                  return { outPath: outPath, vurl: u.vurl, aurl: u.aurl };
                });
            });
        })
        .then(function (ret) {
          if (!ret || !ret.outPath) throw new Error('缓存结果无文件路径');
          self.videoUrl = '缓存完成: ' + ret.outPath;
          self.saveWatchHistory(self.currentVideo, ret.outPath);
          if (playAfter) {
            // 与文件管理本地播放保持一致
            $falcon.navTo('tools_video', { path: ret.outPath });
          }
        })
        .then(function () {
          self.cacheBusy = false;
          self.clearCacheTimer();
        })
        .catch(function (e) {
          self.videoUrl = (e && e.message) ? e.message : String(e);
          self.cacheBusy = false;
          self.clearCacheTimer();
        });
    },

    cacheAndPlay: function () {
      this.cacheVideo(true);
    },

    getVideoUrl: function () {
      if (!this.Fetch || !this.currentVideo.bvid) return;
      var self = this;
      if (!self.ensureLoginQualityReady('播放')) return;
      self.videoUrl = '获取中...';

      if (!self.isLoggedIn) {
        self.log('[Bili][getVideoUrl][GET] url=' + self.baseUrl + '/bili/video/url/' + self.currentVideo.bvid);
        self.Fetch.fetch(self.baseUrl + '/bili/video/url/' + self.currentVideo.bvid, {
          method: 'GET', timeout: 20
        }).then(function (res0) {
          var body0 = self.resText(res0);
          self.log('[Bili][getVideoUrl][GET] status=' + res0.status + ' body=' + body0.substring(0, 400));
          if (!res0.ok) {
            self.videoUrl = 'HTTP ' + res0.status;
            return;
          }
          try {
            var data0 = JSON.parse(body0);
            if (data0.code === 1 && data0.data && self.hasPlayableUrls(data0.data)) {
              var parsed0 = self.parseBiliUrls(data0.data);
              self.videoUrl = '[默认] ' + parsed0.vurl;
              self.saveWatchHistory(self.currentVideo, parsed0.vurl);
              $falcon.navTo('tools_video', { path: parsed0.vurl, audio: '' });
            } else {
              self.videoUrl = data0.error || '无播放地址';
            }
          } catch (e0) {
            self.videoUrl = '解析失败: ' + e0.message;
          }
        }).catch(function (err0) {
          self.videoUrl = err0.message || String(err0);
        });
        return;
      }

      var body = { bvid: self.currentVideo.bvid };
      // selectedQuality=0 表示自动（不指定），让后端返回最高可用画质
      if (self.selectedQuality > 0) body.force_quality = self.selectedQuality;
      if (self.isLoggedIn && self.credentials) {
        body.sessdata   = self.credentials.sessdata;
        body.bili_jct   = self.credentials.bili_jct;
        body.dedeuserid = self.credentials.dedeuserid;
      }
      self.log('[Bili][getVideoUrl][POST] body=' + JSON.stringify(body));
      var p = self.Fetch.fetch(self.baseUrl + '/bili/video/url', {
        method: 'POST', timeout: 20,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body)
      });
      p.then(function (res) {
        var body = self.resText(res);
        self.log('[Bili][getVideoUrl][POST] status=' + res.status + ' body=' + body.substring(0, 600));
        if (res.ok) {
          try {
            var data = JSON.parse(body);
            if (data.code === 1 && data.data && self.hasPlayableUrls(data.data)) {
              var parsed = self.parseBiliUrls(data.data);
              var vurl = parsed.vurl;
              var aurl = parsed.aurl;
              var actualQ = data.data.quality || self.selectedQuality;
              self.videoUrl = '[' + self.qualityLabel(actualQ) + '] ' + vurl;
              self.saveWatchHistory(self.currentVideo, vurl);
              self.navToVideo(self.currentVideo.bvid, vurl, aurl);
            } else if (self.selectedQuality > 0 && self.shouldRetryWithoutQuality(data, body, res.status)) {
              self.videoUrl = '画质参数不兼容，自动降级重试...';
              var fallbackBody00 = { bvid: self.currentVideo.bvid };
              if (self.isLoggedIn && self.credentials) {
                fallbackBody00.sessdata   = self.credentials.sessdata;
                fallbackBody00.bili_jct   = self.credentials.bili_jct;
                fallbackBody00.dedeuserid = self.credentials.dedeuserid;
              }
              self.Fetch.fetch(self.baseUrl + '/bili/video/url', {
                method: 'POST', timeout: 20,
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(fallbackBody00)
              }).then(function(r0) {
                var b0 = self.resText(r0);
                self.log('[Bili][getVideoUrl][POST retry] status=' + r0.status + ' body=' + b0.substring(0, 600));
                if (r0.ok) {
                  try {
                    var d0 = JSON.parse(b0);
                    if (d0.code === 1 && d0.data && self.hasPlayableUrls(d0.data)) {
                      var parsed0 = self.parseBiliUrls(d0.data);
                      var actualQ0 = d0.data.quality || 0;
                      self.videoUrl = '[降级-' + self.qualityLabel(actualQ0) + '] ' + parsed0.vurl;
                      self.saveWatchHistory(self.currentVideo, parsed0.vurl);
                      self.navToVideo(self.currentVideo.bvid, parsed0.vurl, parsed0.aurl);
                    } else { self.videoUrl = d0.error || '无播放地址'; }
                  } catch(e0) { self.videoUrl = '解析失败: ' + e0.message; }
                } else { self.videoUrl = 'HTTP ' + r0.status + ' (降级失败)'; }
              }).catch(function(e0) { self.videoUrl = e0.message || String(e0); });
            } else {
              self.videoUrl = data.error || '无播放地址';
            }
          } catch(e) {
            self.videoUrl = '解析失败: ' + e.message;
          }
        } else if (res.status === 500 && body.indexOf('force_quality') === -1 && self.selectedQuality > 0) {
          // 后端暂不支持 force_quality，自动降级：去掉画质参数重试一次
          self.videoUrl = '画质参数不支持，自动降级重试...';
          var fallbackBody = { bvid: self.currentVideo.bvid };
          if (self.isLoggedIn && self.credentials) {
            fallbackBody.sessdata   = self.credentials.sessdata;
            fallbackBody.bili_jct   = self.credentials.bili_jct;
            fallbackBody.dedeuserid = self.credentials.dedeuserid;
          }
          self.Fetch.fetch(self.baseUrl + '/bili/video/url', {
            method: 'POST', timeout: 20,
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(fallbackBody)
          }).then(function(r2) {
            var b2 = self.resText(r2);
            self.log('[Bili][getVideoUrl][POST fallback] status=' + r2.status + ' body=' + b2.substring(0, 600));
            if (r2.ok) {
              try {
                var d2 = JSON.parse(b2);
                if (d2.code === 1 && d2.data && d2.data.play_url) {
                  var parsed2 = self.parseBiliUrls(d2.data);
                  var actualQ2 = d2.data.quality || 0;
                  self.videoUrl = '[降级-' + self.qualityLabel(actualQ2) + '] ' + parsed2.vurl;
                  var aurl2 = parsed2.aurl;
                  self.saveWatchHistory(self.currentVideo, parsed2.vurl);
                  self.navToVideo(self.currentVideo.bvid, parsed2.vurl, aurl2);
                } else { self.videoUrl = d2.error || '无播放地址'; }
              } catch(e) { self.videoUrl = '解析失败: ' + e.message; }
            } else { self.videoUrl = 'HTTP ' + r2.status + ' (降级亦失败)'; }
          }).catch(function(e2) { self.videoUrl = e2.message || String(e2); });
        } else {
          // 其他错误，展示详情
          var errDetail = '';
          try { errDetail = JSON.parse(body).error || body.substring(0, 200); } catch(e) { errDetail = body.substring(0, 200); }
          self.videoUrl = 'HTTP ' + res.status + ': ' + errDetail;
        }
      }).catch(function (err) {
        self.videoUrl = err.message || String(err);
      });
    }
  },

  beforeDestroy: function () {
    this.stopPolling();
    this.clearCacheTimer();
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
  width: 345px;
  background-color: #1c1c1e;
  border-radius: 14px;
  padding: 16px;
}

.pn-sm {
  width: 252px;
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

.pb-c {
  background-color: #0a84ff;
}

.pb-c2 {
  background-color: #1f6f4a;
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
.p-quality-row { flex-direction: row; flex-wrap: wrap; margin-bottom: 10px; }
.q-btn { height: 24px; padding-left: 8px; padding-right: 8px; border-radius: 5px; justify-content: center; align-items: center; margin-right: 5px; margin-bottom: 4px; }
.q-btn:active { opacity: 0.7; }
.q-btn-t { color: #ffffff; font-size: 11px; font-weight: 500; }
.p-quality-hint { margin-bottom: 8px; }
.p-hint-t { color: #636366; font-size: 11px; }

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

<template>
  <div class="app">
    <!-- ================= 左栏：导航与个人中心 ================= -->
    <div class="sidebar">
      <div class="user-profile" @click="onLoginBtnClick">
        <image class="avatar" :src="isLoggedIn ? (userInfo.avatar || 'https://images.unsplash.com/photo-1535713875002-d1d0cf377fde?w=100&auto=format&fit=crop') : 'https://images.unsplash.com/photo-1535713875002-d1d0cf377fde?w=100&auto=format&fit=crop'" mode="aspectFill"></image>
        <div class="user-info-wrap">
          <text class="user-name">{{ isLoggedIn ? (userInfo.nick || '已登录(点击退出)') : '点击登录' }}</text>
        </div>
        <div class="status-dot" :style="{ backgroundColor: statusColor }"></div>
      </div>
      
      <div class="search-box" @click="goSearch">
        <image class="search-icon" :src="require('./src/res/imgs/svg_search.png')"></image>
        <text class="search-txt">{{ keyword || '搜索音乐...' }}</text>
      </div>

      <scroller class="nav-menu">
        <div class="nav-item" :style="tbs('hot')" @click="goHot">
          <text class="nav-txt" :style="tfs('hot')">热门推荐</text>
        </div>
        <div v-if="isLoggedIn" class="nav-item" :style="tbs('daily')" @click="goDaily">
          <text class="nav-txt" :style="tfs('daily')">每日推荐</text>
        </div>
        <div class="nav-item" :style="tbs('rank')" @click="goRank">
          <text class="nav-txt" :style="tfs('rank')">排行榜单</text>
        </div>
        <div v-if="isLoggedIn" class="nav-item" :style="tbs('fav')" @click="goFav">
          <text class="nav-txt" :style="tfs('fav')">我的收藏</text>
        </div>
        <div class="nav-item" :style="tbs('history')" @click="goHistory">
          <text class="nav-txt" :style="tfs('history')">播放历史</text>
        </div>
      </scroller>
    </div>

    <!-- ================= 中栏：核心列表区 ================= -->
    <div class="main-content">
      <div class="main-header">
        <text class="main-title">{{ viewTitle }}</text>
        <div class="action-btns">
          <div v-if="tab === 'playlist_detail' || songs.length > 0" class="btn-action primary-btn" @click="playAllCurrentView">
            <text class="btn-txt-dark">▶ 播放全部</text>
          </div>
          <div v-if="tab === 'playlist_detail'" class="btn-action default-btn" @click="closePlaylistDetail">
            <text class="btn-txt">返回</text>
          </div>
        </div>
      </div>

      <scroller class="scroll-area">
        <div v-if="isLoading" class="empty-state"><text class="empty-txt">加载中...</text></div>
        <div v-else-if="songs.length === 0 && playlists.length === 0 && playlistSongs.length === 0" class="empty-state">
          <text class="empty-txt">{{ tipText || '暂无数据' }}</text>
        </div>

        <!-- 歌单网格 -->
        <div v-if="tab !== 'playlist_detail' && playlists.length > 0">
          <div v-for="(row, ri) in playlistRows" :key="'pl' + ri" class="grid-row">
            <div v-for="(pl, ci) in row" :key="'plc' + ci" class="grid-card-horizontal" @click="onPlaylistClick(pl)">
              <image class="grid-img-small" :src="pl.cover" mode="aspectFill"></image>
              <div class="grid-info-right">
                <text class="grid-title">{{ pl.title }}</text>
                <text class="grid-sub">{{ pl.song_cnt ? pl.song_cnt + '首' : formatNum(pl.play_count || pl.listen_count || 0) + '次' }}</text>
              </div>
            </div>
            <!-- 占位符保持网格对齐 -->
            <div v-if="row.length <= 2" class="grid-card-horizontal placeholder"></div>
            <div v-if="row.length <= 1" class="grid-card-horizontal placeholder"></div>
          </div>
        </div>

        <!-- 歌曲列表 -->
        <div v-if="tab !== 'playlist_detail' && songs.length > 0">
          <div v-for="(s, si) in songs" :key="'s' + si" class="list-item" @click="onSongClick(s)">
            <text class="item-idx" :style="si < 3 ? { color: '#1ece9b' } : {}">{{ (si + 1).toString().padStart(2, '0') }}</text>
            <div class="item-info">
              <text class="item-title" :style="nowPlaying.song_mid === s.song_mid ? { color: '#1ece9b' } : {}">{{ s.title }}</text>
              <text class="item-artist">{{ s.singer_text }}</text>
            </div>
            <text class="item-time">{{ formatDur(s.duration) }}</text>
          </div>
        </div>

        <!-- 歌单详情歌曲列表 -->
        <div v-if="tab === 'playlist_detail' && playlistSongs.length > 0">
          <div v-for="(s, si) in playlistSongs" :key="'pls' + si" class="list-item" @click="onSongClick(s)">
            <text class="item-idx" :style="si < 3 ? { color: '#1ece9b' } : {}">{{ (si + 1).toString().padStart(2, '0') }}</text>
            <div class="item-info">
              <text class="item-title" :style="nowPlaying.song_mid === s.song_mid ? { color: '#1ece9b' } : {}">{{ s.title }}</text>
              <text class="item-artist">{{ s.singer_text }}</text>
            </div>
            <text class="item-time">{{ formatDur(s.duration) }}</text>
          </div>
        </div>
      </scroller>
    </div>

    <!-- ================= 右栏：播放器 ================= -->
    <div class="player-panel">
      <div class="now-playing-info">
        <image class="cover-art" :src="nowPlaying.cover || 'https://images.unsplash.com/photo-1470225620780-dba8ba36b745?w=150&auto=format&fit=crop'" mode="aspectFill"></image>
        <div class="track-details">
          <text class="track-title">{{ nowPlaying.title || '听你想听的音乐' }}</text>
          <text class="track-artist">{{ nowPlaying.singer_text || 'QQ音乐' }}</text>
          <div class="tags">
            <text class="tag-txt" :style="nowPlaying.quality === 'loading' ? {color:'#ff9f0a', borderColor:'#ff9f0a'} : {}">{{ qualityLabel }}</text>
          </div>
        </div>
      </div>

      <div class="progress-row">
        <text class="time-txt">{{ formatMs(audioPosition) }}</text>
        <div class="progress-bar">
          <div class="progress-current" :style="{ width: progressPercent + '%' }"></div>
        </div>
        <text class="time-txt">{{ formatMs(audioDuration) }}</text>
      </div>

      <div class="controls-row">
        <div class="ctrl-btn" @click="playPrev"><text class="ctrl-icon">|◁</text></div>
        <div class="play-pause-btn" @click="togglePlayPause">
          <text class="play-icon">{{ audioPlaying ? '||' : '▷' }}</text>
        </div>
        <div class="ctrl-btn" @click="playNext"><text class="ctrl-icon">▷|</text></div>
      </div>

      <div class="bottom-actions">
        <div class="action-item" @click="togglePlayMode">
          <text class="action-icon">{{ playModeText }}</text>
        </div>
        <div class="volume-ctrl">
          <div class="vol-btn" @click="volDown"><text class="vol-txt">-</text></div>
          <text class="vol-val">{{ Math.round(audioVolume * 100) }}%</text>
          <div class="vol-btn" @click="volUp"><text class="vol-txt">+</text></div>
        </div>
        <div class="action-item" @click="showQueueModal = true">
          <text class="action-icon">队列</text>
        </div>
      </div>
    </div>

    <!-- ================= 浮层组件 ================= -->
    
    <!-- 排行榜选择弹窗 -->
    <div v-if="showRankModal" class="modal-overlay" @click="showRankModal = false">
      <div class="modal-content" @click="eatEvent">
        <text class="modal-title">选择排行榜</text>
        <scroller class="modal-scroll">
          <div v-for="(rk, ri) in rankList" :key="'rk' + ri" class="modal-list-item" @click="loadRank(rk.id, rk.name)">
            <text class="modal-list-txt" :style="selectedRank === rk.id ? { color: '#1ece9b' } : {}">{{ rk.name }}</text>
          </div>
        </scroller>
        <div class="modal-close-btn" @click="showRankModal = false"><text class="btn-txt">关闭</text></div>
      </div>
    </div>

    <!-- 播放队列弹窗 -->
    <div v-if="showQueueModal" class="modal-overlay" @click="showQueueModal = false">
      <div class="queue-panel" @click="eatEvent">
        <div class="queue-header">
          <text class="queue-title">播放队列 ({{ playQueue.length }})</text>
          <text class="queue-clear" @click="playQueue = []; showQueueModal = false">清空</text>
        </div>
        <scroller class="queue-scroll">
          <div v-if="playQueue.length === 0" class="empty-state"><text class="empty-txt">队列为空</text></div>
          <div v-for="(qs, qi) in playQueue" :key="'q' + qi" class="queue-item" @click="jumpToQueue(qi)">
            <text class="queue-item-txt" :style="qi === playQueueIdx ? { color: '#1ece9b' } : {}">{{ qs.title }} - {{ qs.singer_text }}</text>
          </div>
        </scroller>
      </div>
    </div>

    <!-- 登录弹窗 -->
    <div v-if="showLoginModal" class="modal-overlay" @click="closeLoginModal">
      <div class="modal-content" @click="eatEvent">
        <text class="modal-title">QQ 扫码登录</text>
        <div v-if="qrcodeBase64" class="qrcode-wrap">
          <image class="qrcode-img" :src="qrcodeBase64"></image>
        </div>
        <div v-else class="qrcode-wrap" style="justify-content:center; align-items:center;">
          <text class="login-tip">加载二维码中...</text>
        </div>
        <text class="login-tip">{{ loginStatusText }}</text>
        <div class="modal-close-btn" @click="closeLoginModal"><text class="btn-txt">取消</text></div>
      </div>
    </div>

    <!-- 退出登录确认弹窗 (修复此处) -->
    <div v-if="showLogoutModal" class="modal-overlay" @click="showLogoutModal = false">
      <div class="modal-content" @click="eatEvent">
        <text class="modal-title">退出登录</text>
        <text class="login-tip" style="margin-bottom: 24px;">确定要退出当前账号吗？</text>
        <div style="flex-direction: row; justify-content: space-around; width: 100%;">
          <div class="modal-close-btn" style="background-color: rgba(255,69,58,0.2); margin-top:0;" @click="logout">
            <text class="btn-txt" style="color: #ff453a;">确认退出</text>
          </div>
          <div class="modal-close-btn" style="margin-top:0;" @click="showLogoutModal = false">
            <text class="btn-txt">取消</text>
          </div>
        </div>
      </div>
    </div>

    <!-- Toast 提示 -->
    <div v-if="toastMsg" class="toast-wrap">
      <text class="toast-txt">{{ toastMsg }}</text>
    </div>

  </div>
</template>

<script>
export default {
  data() {
    return {
      bridge: null, Fetch: null, Dbase: null,
      baseUrl: 'https://api.loliyc.com',
      
      songs: [], playlists: [], playlistSongs: [], playlistDetail: {},
      isLoading: false, tipText: '...',
      tab: 'hot', prevTab: 'hot', viewTitle: '热门推荐', keyword: '',
      
      // 遥控器UI状态
      nowPlaying: { song_mid: '', title: '听你想听的音乐', singer_text: 'QQ音乐', quality: '' }, 
      audioPlaying: false, audioPaused: false,
      audioPosition: 0, audioDuration: 0, audioVolume: 1.0,
      playQueue: [], playQueueIdx: -1, playMode: 0,
      syncTimer: null, 
      
      showRankModal: false, showQueueModal: false, showLoginModal: false, showLogoutModal: false,
      selectedRank: 26,
      rankList: [ { id: 26, name: '热歌榜' }, { id: 27, name: '新歌榜' }, { id: 4, name: '流行指数' }, { id: 62, name: '飙升榜' }, { id: 57, name: '电音榜' }, { id: 28, name: '网络歌曲' } ],
      
      isLoggedIn: false, credentials: null, userInfo: {}, 
      qrcodeBase64: '', loginStatusText: '请使用手机 QQ 扫码', qrsig: '', ptqrtoken: '', pollTimer: null,
      toastMsg: '', toastTimer: null
    };
  },

  computed: {
    statusColor() {
      if (!this.Fetch) return '#ff453a';
      if (this.isLoading) return '#ff9f0a';
      return '#1ece9b';
    },
    playlistRows() {
      let rows = [];
      for (let i = 0; i < this.playlists.length; i += 3) {
        let row = [this.playlists[i]];
        if (i + 1 < this.playlists.length) row.push(this.playlists[i + 1]);
        if (i + 2 < this.playlists.length) row.push(this.playlists[i + 2]);
        rows.push(row);
      }
      return rows;
    },
    progressPercent() {
      if (!this.audioDuration || this.audioDuration <= 0) return 0;
      return Math.min(Math.max((this.audioPosition / this.audioDuration) * 100, 0), 100);
    },
    playModeText() {
      if (this.playMode === 0) return '[列表]';
      if (this.playMode === 1) return '[单曲]';
      return '[随机]';
    },
    qualityLabel() {
      let q = this.nowPlaying.quality || '';
      if (q === 'loading') return '获取解析中...';
      if (q === 'error') return '解析失败';
      let m = { 'flac': 'FLAC 无损', '320': '320K', '128': '128K', 'm4a': 'M4A' };
      return (m[q] || 'HQ') + ' 音质';
    }
  },

  mounted() {
    setTimeout(() => {
      this.initBridge();
      setTimeout(() => {
        this.loadCredentials();
        if (this.isLoggedIn) this.goDaily(); else this.goHot();
        // 核心：启动高频读取桌面状态
        this.startSyncDesktopState(); 
      }, 300);
    }, 600);
  },

  methods: {
    tbs(t) { let a = (this.tab === 'playlist_detail' || this.tab === 'search') ? this.prevTab : this.tab; return { backgroundColor: a === t ? 'rgba(255,255,255,0.1)' : 'transparent' }; },
    tfs(t) { let a = (this.tab === 'playlist_detail' || this.tab === 'search') ? this.prevTab : this.tab; return { color: a === t ? '#1ece9b' : '#a0a0a0', fontWeight: a === t ? 'bold' : 'normal' }; },
    eatEvent() {},
    showToast(msg, duration) { this.toastMsg = msg; if (this.toastTimer) clearTimeout(this.toastTimer); this.toastTimer = setTimeout(() => { this.toastMsg = ''; }, duration || 2500); },
    formatNum(n) { if (!n) return '0'; if (n >= 100000000) return (n / 100000000).toFixed(1) + '亿'; if (n >= 10000) return (n / 10000).toFixed(1) + '万'; return n.toString(); },
    formatDur(sec) { if (!sec) return '00:00'; return Math.floor(sec / 60).toString().padStart(2, '0') + ':' + Math.floor(sec % 60).toString().padStart(2, '0'); },
    formatMs(ms) { if (!ms || ms <= 0) return '00:00'; return this.formatDur(Math.floor(ms / 1000)); },
    normalizeKbData(d) { if (typeof d === 'string') return d; if (d && typeof d === 'object') { if (typeof d.data === 'string') return d.data; if (typeof d.value === 'string') return d.value; if (typeof d.text === 'string') return d.text; } return ''; },
    resText(r) { return r.text ? r.text() : (r.body || r._body || ''); },

    // ================= 导航 =================
    goHot() { this.tab = 'hot'; this.prevTab = 'hot'; this.viewTitle = '热门推荐'; this.playlists = []; this.getHot(); },
    goDaily() { this.tab = 'daily'; this.prevTab = 'daily'; this.viewTitle = '每日推荐'; this.playlists = []; this.getDailyRecommend(); },
    goSearch() {
      this.prevTab = this.tab; this.tab = 'search';
      if (typeof $falcon !== 'undefined') {
        $falcon.navTo('tools_keyboard', { data: this.keyword });
        let handler = (e) => {
          $falcon.off('tools_keyboard', handler); let kw = this.normalizeKbData(e.data); this.keyword = kw;
          if (kw && kw.trim()) { this.viewTitle = '搜索: ' + kw; this.doSearch(); } else { this.tab = this.prevTab; }
        };
        $falcon.on('tools_keyboard', handler);
      }
    },
    goRank() { this.showRankModal = true; },
    goHistory() { this.tab = 'history'; this.prevTab = 'history'; this.viewTitle = '播放历史'; this.playlists = []; this.loadHistory(); },
    goFav() { this.tab = 'fav'; this.prevTab = 'fav'; this.viewTitle = '我的收藏歌单'; this.songs = []; this.getUserPlaylists(); },

    // ================= 初始化 =================
    initBridge() {
      try {
        let M = null; try { M = require('bridge'); } catch (e) {}
        if (!M && typeof bridge !== 'undefined') M = bridge;
        if (M) {
          this.bridge = M;
          if (M.Fetch) this.Fetch = M.Fetch;
          this.Dbase = M.Datas || M.Dbase || null;
        }
      } catch (e) {}
    },
    loadCredentials() {
      if (!this.Dbase) return;
      try {
        let c = this.Dbase.read('qqmusic_credentials');
        if (c && c.music_key) { this.credentials = c; this.isLoggedIn = true; this.userInfo = { nick: c.nickname || c.qq_number || '' }; }
      } catch (e) {}
    },

    // 核心：读取桌面引擎的实时状态，刷新UI
    startSyncDesktopState() {
      if (!this.Dbase) return;
      this.syncTimer = setInterval(() => {
        try {
          let state = this.Dbase.read('desktop_player_state');
          if (state) {
            // 修复 1：绝对服从桌面的 nowPlaying 状态，解决闪烁问题
            if (state.nowPlaying && state.nowPlaying.song_mid) {
              this.nowPlaying = state.nowPlaying;
            }
            
            this.audioPlaying = state.playing;
            this.audioPaused = state.paused;
            this.audioPosition = state.position;
            this.audioDuration = state.duration;
            this.playMode = state.mode;
            this.audioVolume = state.volume !== undefined ? state.volume : 1.0;
          }

          let queue = this.Dbase.read('desktop_play_queue');
          if (queue && queue.length) {
            this.playQueue = queue;
            if (this.nowPlaying.song_mid) {
              this.playQueueIdx = this.playQueue.findIndex(q => q.song_mid === this.nowPlaying.song_mid);
            }
          }
        } catch(e) {}
      }, 500); 
    },

    // ================= 登录及注销 =================
    onLoginBtnClick() { if (this.isLoggedIn) { this.showLogoutModal = true; } else { this.showLoginModal = true; this.initLogin(); } },
    logout() { this.isLoggedIn = false; this.credentials = null; this.userInfo = {}; this.showLogoutModal = false; if (this.Dbase) { this.Dbase.delete('qqmusic_credentials'); } this.showToast('已安全退出登录'); this.goHot(); },
    initLogin() {
      if (!this.Fetch) return; this.qrcodeBase64 = ''; this.loginStatusText = '正在获取二维码...';
      this.Fetch.fetch(this.baseUrl + '/music/login/qrcode/generate', { method: 'GET', timeout: 15 }).then(res => {
        if (res.ok) {
          let data = JSON.parse(this.resText(res));
          if (data.code === 1 && data.data) { this.qrcodeBase64 = data.data.qrcode_base64; this.qrsig = data.data.qrsig; this.ptqrtoken = data.data.ptqrtoken; this.loginStatusText = '请使用手机 QQ 扫码'; this.pollLoginStatus(); } else { this.loginStatusText = '获取二维码失败'; }
        }
      }).catch(() => { this.loginStatusText = '网络请求失败'; });
    },
    pollLoginStatus() {
      this.stopPolling();
      this.pollTimer = setInterval(() => {
        if (!this.showLoginModal) { this.stopPolling(); return; }
        this.Fetch.fetch(this.baseUrl + '/music/login/qrcode/poll?qrsig=' + this.qrsig + '&ptqrtoken=' + this.ptqrtoken, { method: 'GET', timeout: 10 }).then(res => {
          if (res.ok) {
            let data = JSON.parse(this.resText(res));
            if (data.code === 1 && data.data) {
              let status = data.data.status;
              if (status === 'scanned') { this.loginStatusText = '已扫码，请在手机上确认'; }
              else if (status === 'expired') { this.loginStatusText = '二维码已失效，请重新打开'; this.stopPolling(); }
              else if (status === 'success') {
                this.loginStatusText = '登录成功！正在加载...'; this.stopPolling(); let creds = data.data.credentials;
                if (creds && creds.music_key) {
                  this.credentials = creds; this.isLoggedIn = true; this.userInfo = { nick: creds.nickname || creds.qq_number };
                  if (this.Dbase) this.Dbase.write('qqmusic_credentials', creds);
                  setTimeout(() => { this.closeLoginModal(); this.showToast('登录成功'); this.goDaily(); }, 1000);
                } else { this.loginStatusText = '授权失败，请重试'; }
              }
            }
          }
        });
      }, 3000);
    },
    closeLoginModal() { this.showLoginModal = false; this.stopPolling(); },
    stopPolling() { if (this.pollTimer) { clearInterval(this.pollTimer); this.pollTimer = null; } },

    // ================= 数据请求 =================
    getHot() {
      if (!this.Fetch) return; this.isLoading = true; this.songs = []; this.tipText = '加载中...';
      this.Fetch.fetch(this.baseUrl + '/music/hot?limit=30', { method: 'GET', timeout: 15 }).then(res => {
        if (res.ok) { let data = JSON.parse(this.resText(res)); if (data.code === 1 && data.data) { this.songs = data.data.songs || []; } }
        this.isLoading = false;
      }).catch(() => { this.isLoading = false; });
    },
    doSearch() {
      if (!this.Fetch || !this.keyword) return; this.isLoading = true; this.songs = []; this.playlists = []; this.tipText = '搜索中...';
      let body = { keyword: this.keyword, page: 1, page_size: 30 }; if (this.credentials) Object.assign(body, this.credentials);
      this.Fetch.fetch(this.baseUrl + '/music/search', { method: 'POST', timeout: 15, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }).then(res => {
        if (res.ok) { let data = JSON.parse(this.resText(res)); if (data.code === 1 && data.data) { this.songs = data.data.songs || []; if (this.songs.length === 0) this.tipText = '未搜索到相关歌曲'; } else { this.songs = []; this.tipText = data.error || '未搜索到结果'; } } else { this.tipText = '搜索请求失败'; }
        this.isLoading = false;
      }).catch(() => { this.isLoading = false; this.tipText = '网络请求异常，请重试'; });
    },
    loadRank(topId, name) {
      if (!this.Fetch) return; this.selectedRank = topId; this.showRankModal = false; this.tab = 'rank'; this.prevTab = 'rank'; this.viewTitle = '榜单: ' + name; this.isLoading = true; this.songs = []; this.playlists = [];
      this.Fetch.fetch(this.baseUrl + '/music/toplist?top_id=' + topId + '&num=50', { method: 'GET', timeout: 15 }).then(res => {
        if (res.ok) { let data = JSON.parse(this.resText(res)); this.songs = data.data ? data.data.songs : []; } this.isLoading = false;
      }).catch(() => { this.isLoading = false; });
    },
    getDailyRecommend() {
      if (!this.Fetch || !this.isLoggedIn) return; this.isLoading = true; this.songs = []; this.playlists = []; this.tipText = '获取推荐中...';
      this.Fetch.fetch(this.baseUrl + '/music/recommend/songs', { method: 'POST', timeout: 15, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(this.credentials) }).then(res => {
        if (res.ok) { let data = JSON.parse(this.resText(res)); if (data.code === 1 && data.data) { this.songs = data.data.songs || []; if (this.songs.length === 0) this.tipText = '今日推荐为空'; } else { this.tipText = data.error || '获取每日推荐失败'; } } else { this.tipText = '推荐请求失败'; }
        this.isLoading = false;
      }).catch(() => { this.isLoading = false; this.tipText = '网络请求异常，请重试'; });
    },
    getUserPlaylists() {
      if (!this.Fetch || !this.isLoggedIn) return; this.isLoading = true; this.playlists = []; this.songs = [];
      this.Fetch.fetch(this.baseUrl + '/music/user/playlists', { method: 'POST', timeout: 15, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(this.credentials) }).then(res => {
        if (res.ok) { let data = JSON.parse(this.resText(res)); if (data.code === 1 && data.data) { this.playlists = (data.data.playlists || []).map(item => ({ playlist_id: item.tid, dir_id: item.dir_id, title: item.diss_name, cover: item.diss_cover || '', song_cnt: item.song_cnt })); } }
        this.isLoading = false;
      }).catch(() => { this.isLoading = false; });
    },
    onPlaylistClick(pl) {
      if (!this.Fetch) return; this.prevTab = this.tab; this.tab = 'playlist_detail'; this.viewTitle = pl.title; this.isLoading = true; this.playlistDetail = pl; this.playlistSongs = [];
      let isFav = (pl.dir_id === 201 && this.credentials); let url = isFav ? (this.baseUrl + '/music/user/favorites') : (this.baseUrl + '/music/playlist/' + (pl.playlist_id || pl.tid) + '?num=1000');
      let opts = isFav ? { method: 'POST', timeout: 20, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(Object.assign({}, this.credentials, { page: 1, num: 1000 })) } : { method: 'GET', timeout: 15 };
      this.Fetch.fetch(url, opts).then(res => { this.isLoading = false; if (res.ok) { let data = JSON.parse(this.resText(res)); if (data.code === 1 && data.data) this.playlistSongs = data.data.songs || []; } }).catch(() => { this.isLoading = false; });
    },
    closePlaylistDetail() { this.tab = this.prevTab; this.playlistSongs = []; let m = { hot: '热门推荐', daily: '每日推荐', fav: '我的收藏歌单', rank: '排行榜单', history: '播放历史' }; this.viewTitle = m[this.tab] || ''; },

    // ================= 播放指令发送 (遥控器) =================
    playAllCurrentView() {
      let list = this.tab === 'playlist_detail' ? this.playlistSongs : this.songs;
      if (!list || !list.length) return;
      this.showToast('已发送完整列表至桌面播控');
      if (typeof $falcon !== 'undefined') $falcon.trigger('music_command', { action: 'play_list', list: list });
    },
    onSongClick(s) {
      this.showToast('已发送至桌面播控: ' + s.title);
      this.nowPlaying = { ...s, quality: 'loading' }; // 乐观UI：先变黄字转菊花
      if (typeof $falcon !== 'undefined') $falcon.trigger('music_command', { action: 'play_song', song: s });
      this.saveListenHistory(s);
    },
    jumpToQueue(idx) {
      if (idx < 0 || idx >= this.playQueue.length) return;
      let s = this.playQueue[idx];
      this.nowPlaying = { ...s, quality: 'loading' };
      if (typeof $falcon !== 'undefined') $falcon.trigger('music_command', { action: 'play_song', song: s });
    },

    // 发送控制指令
    togglePlayPause() { if (typeof $falcon !== 'undefined') $falcon.trigger('music_command', { action: 'toggle' }); },
    playPrev() { if (typeof $falcon !== 'undefined') $falcon.trigger('music_command', { action: 'prev' }); },
    playNext() { if (typeof $falcon !== 'undefined') $falcon.trigger('music_command', { action: 'next' }); },
    togglePlayMode() { if (typeof $falcon !== 'undefined') $falcon.trigger('music_command', { action: 'toggle_mode' }); },
    volUp() { if (typeof $falcon !== 'undefined') $falcon.trigger('music_command', { action: 'vol_up' }); },
    volDown() { if (typeof $falcon !== 'undefined') $falcon.trigger('music_command', { action: 'vol_down' }); },

    saveListenHistory(s) {
      if (!this.Dbase || !s) return;
      try {
        let key = 'qqmusic_listen_history'; let list = this.Dbase.read(key) || []; let mid = s.song_mid;
        if (mid) { let idx = list.findIndex(item => item.song_mid === mid); if (idx > -1) list.splice(idx, 1); }
        list.unshift({ song_mid: mid, media_mid: s.media_mid || mid, title: s.title, singer_text: s.singer_text, cover: s.cover, duration: s.duration, time: Date.now() });
        if (list.length > 200) list = list.slice(0, 200); this.Dbase.write(key, list);
      } catch (e) {}
    },
    loadHistory() {
      if (!this.Dbase) { this.tipText = '无记录'; return; }
      try {
        let list = this.Dbase.read('qqmusic_listen_history');
        if (!list || !list.length) { this.tipText = '无记录'; this.songs = []; return; }
        this.songs = list; this.tipText = '';
      } catch (e) { this.tipText = '读取失败'; this.songs = []; }
    }
  },

  beforeDestroy() {
    this.stopPolling();
    if (this.syncTimer) clearInterval(this.syncTimer);
    if (this.toastTimer) clearTimeout(this.toastTimer);
  }
};
</script>

<style scoped lang="less">
/* ================= 全局 & 布局 ================= */
.app { 
  width: 100%; 
  height: 100%; 
  background-color: #0B0B0E; 
  flex-direction: row; 
}

/* ================= 左栏：侧边导航 ================= */
.sidebar { 
  width: 140px; /* 收窄侧边栏 */
  background-color: #121216; 
  border-right-width: 1px; 
  border-right-color: rgba(255,255,255,0.03); 
  padding: 12px 10px; /* 减小内边距 */
}

.user-profile { 
  flex-direction: row; 
  align-items: center; 
  margin-bottom: 12px; 
  padding: 0 4px;
}
.avatar { 
  width: 24px; /* 缩小头像 */
  height: 24px; 
  border-radius: 12px; 
  background-color: #2c2c2e; 
  margin-right: 8px; 
}
.user-info-wrap { flex: 1; }
.user-name { 
  color: #EBEBF5; 
  font-size: 11px; /* 缩小字号 */
  font-weight: bold; 
  lines: 1; 
  text-overflow: ellipsis; 
}
.status-dot { 
  width: 5px; 
  height: 5px; 
  border-radius: 2.5px; 
  margin-left: 6px; 
}

/* 搜索框美化 */
.search-box { 
  flex-direction: row; 
  align-items: center; 
  background-color: #1C1C22; 
  border-radius: 14px; 
  padding: 6px 10px; /* 变得更修长 */
  margin-bottom: 12px; 
  border-width: 1px;
  border-color: rgba(255,255,255,0.02);
}
.search-icon { 
  width: 11px; 
  height: 11px; 
  margin-right: 6px; 
  opacity: 0.6;
}
.search-txt { 
  color: #8E8E93; 
  font-size: 10px; 
  flex: 1; 
  lines: 1; 
  text-overflow: ellipsis; 
}

.nav-menu { flex: 1; }
.nav-item { 
  padding: 8px 10px; /* 减小导航项高度 */
  border-radius: 6px; 
  margin-bottom: 2px; 
  justify-content: center; 
}
.nav-txt { font-size: 11px; }

/* ================= 中栏：核心列表区 ================= */
.main-content { 
  flex: 1; 
  padding: 12px 16px; 
  background-color: #0B0B0E; 
}
.main-header { 
  flex-direction: row; 
  justify-content: space-between; 
  align-items: center; 
  margin-bottom: 12px; 
}
.main-title { 
  color: #FFFFFF; 
  font-size: 15px; /* 缩小标题 */
  font-weight: bold; 
  letter-spacing: 0.5px;
}
.action-btns { flex-direction: row; }
.btn-action { 
  padding: 4px 10px; /* 缩小按钮 */
  border-radius: 12px; 
  justify-content: center; 
  align-items: center; 
  margin-left: 8px; 
}
.primary-btn { background-color: #1ECE9B; }
.default-btn { background-color: #1C1C22; }
.btn-txt-dark { color: #000000; font-size: 10px; font-weight: bold; }
.btn-txt { color: #EBEBF5; font-size: 10px; }

.scroll-area { flex: 1; }
.empty-state { align-items: center; justify-content: center; padding-top: 40px; }
.empty-txt { color: #8E8E93; font-size: 11px; }

/* 针对矮屏优化的横向卡片网格 */
.grid-row { flex-direction: row; margin-bottom: 10px; }
.grid-card-horizontal { 
  flex: 1; 
  flex-direction: row; 
  align-items: center;
  margin-right: 10px; 
  background-color: #15151A; 
  border-radius: 8px; 
  padding: 6px; /* 减小卡片内边距 */
}
.placeholder { background-color: transparent; }
.grid-img-small { 
  width: 40px; /* 缩小封面 */
  height: 40px; 
  border-radius: 4px; 
  background-color: #2c2c2e; 
}
.grid-info-right { 
  flex: 1; 
  margin-left: 8px; 
  justify-content: center;
}
.grid-title { 
  color: #FFFFFF; 
  font-size: 11px; 
  font-weight: bold;
  lines: 1; 
  text-overflow: ellipsis; 
  margin-bottom: 2px; 
}
.grid-sub { color: #8E8E93; font-size: 9px; }

/* 歌曲列表美化 */
.list-item { 
  flex-direction: row; 
  align-items: center; 
  padding: 8px 10px; /* 减小列表高度 */
  border-radius: 6px; 
  margin-bottom: 2px; 
  background-color: transparent; 
}
.list-item:active { background-color: #1C1C22; }
.item-idx { width: 24px; color: #636366; font-size: 11px; font-weight: bold; }
.item-info { flex: 1; justify-content: center; margin-right: 10px; }
.item-title { color: #EBEBF5; font-size: 12px; lines: 1; text-overflow: ellipsis; margin-bottom: 2px; }
.item-artist { color: #8E8E93; font-size: 10px; lines: 1; text-overflow: ellipsis; }
.item-time { color: #8E8E93; font-size: 10px; width: 36px; text-align: right; font-family: monospace; }

/* ================= 右栏：播放器 ================= */
.player-panel { 
  width: 240px; /* 进一步收缩宽度给列表留空间 */
  background-color: #121216; 
  border-left-width: 1px; 
  border-left-color: rgba(255,255,255,0.03); 
  padding: 12px; 
  justify-content: space-between; 
}

/* 歌曲信息 */
.now-playing-info { flex-direction: row; align-items: center; margin-bottom: 10px; }
.cover-art { 
  width: 44px; /* 缩小当前播放封面 */
  height: 44px; 
  border-radius: 8px; 
  background-color: #2c2c2e; 
  margin-right: 10px; 
}
.track-details { flex: 1; justify-content: center; }
.track-title { color: #FFFFFF; font-size: 12px; font-weight: bold; lines: 1; text-overflow: ellipsis; margin-bottom: 2px; }
.track-artist { color: #8E8E93; font-size: 10px; lines: 1; text-overflow: ellipsis; margin-bottom: 4px; }
.tags { flex-direction: row; }
.tag-txt { 
  color: #1ECE9B; 
  border-width: 1px; 
  border-color: rgba(30,206,155,0.3); 
  background-color: rgba(30,206,155,0.1);
  font-size: 8px; 
  padding: 1px 4px; 
  border-radius: 3px; 
}

/* 进度条极简设计 */
.progress-row { flex-direction: row; align-items: center; margin-bottom: 12px; }
.time-txt { color: #8E8E93; font-size: 9px; width: 30px; text-align: center; font-family: monospace; }
.progress-bar { 
  flex: 1; 
  height: 2px; /* 进度条更细致 */
  background-color: #2C2C30; 
  border-radius: 1px; 
  margin: 0 6px; 
}
.progress-current { height: 2px; background-color: #1ECE9B; border-radius: 1px; }

/* 紧凑型控制区 */
.controls-row { flex-direction: row; align-items: center; justify-content: center; margin-bottom: 10px; }
.ctrl-btn { width: 28px; height: 28px; justify-content: center; align-items: center; }
.ctrl-icon { color: #EBEBF5; font-size: 14px; font-weight: bold; }
.play-pause-btn { 
  width: 36px; /* 缩小播放按钮 */
  height: 36px; 
  background-color: #1ECE9B; 
  border-radius: 18px; 
  justify-content: center; 
  align-items: center; 
  margin: 0 16px; 
}
.play-icon { color: #000000; font-size: 12px; font-weight: bold; }

/* 底部附加操作 */
.bottom-actions { flex-direction: row; justify-content: space-between; align-items: center; padding: 0 2px; }
.action-item { width: 32px; height: 24px; justify-content: center; align-items: center; background-color: #1C1C22; border-radius: 4px; }
.action-icon { color: #8E8E93; font-size: 9px; font-weight: bold; }
.volume-ctrl { flex-direction: row; align-items: center; background-color: #1C1C22; border-radius: 4px; padding: 2px; }
.vol-btn { width: 20px; height: 20px; justify-content: center; align-items: center; }
.vol-txt { color: #8E8E93; font-size: 12px; font-weight: bold; }
.vol-val { color: #EBEBF5; font-size: 9px; width: 26px; text-align: center; font-family: monospace; }

/* ================= 浮层组件 ================= */
.modal-overlay { 
  position: absolute; top: 0; left: 0; right: 0; bottom: 0; 
  background-color: rgba(0,0,0,0.85); 
  justify-content: center; 
  align-items: center; 
}
.modal-content { 
  width: 280px; 
  background-color: #15151A; 
  border-radius: 12px; 
  padding: 16px; 
  align-items: center; 
  border-width: 1px;
  border-color: rgba(255,255,255,0.05);
}
.modal-title { color: #FFFFFF; font-size: 13px; font-weight: bold; margin-bottom: 12px; }
.modal-scroll { max-height: 130px; width: 100%; }
.modal-list-item { padding: 10px; border-bottom-width: 1px; border-bottom-color: rgba(255,255,255,0.03); align-items: center; }
.modal-list-txt { color: #EBEBF5; font-size: 11px; }
.modal-close-btn { margin-top: 12px; padding: 6px 20px; background-color: #2C2C30; border-radius: 12px; }

/* 登录弹窗 */
.qrcode-wrap { width: 120px; height: 120px; background-color: #ffffff; border-radius: 6px; margin-bottom: 10px; overflow: hidden; }
.qrcode-img { width: 120px; height: 120px; }
.login-tip { color: #8E8E93; font-size: 11px; margin-bottom: 6px; text-align: center; }

/* 播放队列 */
.queue-panel { 
  position: absolute; right: 12px; bottom: 12px; 
  width: 250px; height: 210px; 
  background-color: #15151A; 
  border-radius: 10px; 
  padding: 10px; 
  border-width: 1px;
  border-color: rgba(255,255,255,0.05);
}
.queue-header { flex-direction: row; justify-content: space-between; align-items: center; margin-bottom: 6px; border-bottom-width: 1px; border-bottom-color: rgba(255,255,255,0.05); padding-bottom: 6px; }
.queue-title { color: #FFFFFF; font-size: 11px; font-weight: bold; }
.queue-clear { color: #8E8E93; font-size: 10px; }
.queue-scroll { flex: 1; }
.queue-item { padding: 6px; border-radius: 4px; margin-bottom: 2px; }
.queue-item:active { background-color: #1C1C22; }
.queue-item-txt { color: #8E8E93; font-size: 10px; lines: 1; text-overflow: ellipsis; }

/* Toast 提示 */
.toast-wrap { 
  position: absolute; 
  bottom: 20px; 
  left: 360px; 
  background-color: #1ECE9B; 
  border-radius: 12px; 
  padding: 6px 16px;
}
.toast-txt { color: #000000; font-size: 11px; font-weight: bold; }
</style>
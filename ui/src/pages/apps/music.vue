<template>
  <div class="app">
    <div class="side-rail">
      <div class="rail-btn" @click="tab === 'playlist_detail' ? closePlaylistDetail() : goHot()">
        <text class="rail-btn-txt">返</text>
      </div>
      <div class="rail-btn rail-btn-mid" @click="goSearch">
        <text class="rail-btn-txt">搜</text>
      </div>
      <div class="rail-btn rail-btn-queue" @click="openQueueDrawer">
        <text class="rail-btn-txt">播</text>
      </div>
    </div>

    <div class="main-shell">
      <div class="top-bar">
        <div class="top-tabs">
          <div class="top-tab" :class="{ 'top-tab-active': activeTopTab === 'mine' }" @click="isLoggedIn ? goFav() : onLoginBtnClick()">
            <text class="top-tab-txt" :class="{ 'top-tab-txt-active': activeTopTab === 'mine' }">我的</text>
          </div>
          <div class="top-tab" :class="{ 'top-tab-active': activeTopTab === 'daily' }" @click="goHot">
            <text class="top-tab-txt" :class="{ 'top-tab-txt-active': activeTopTab === 'daily' }">每日推荐</text>
          </div>
          <div class="top-tab" :class="{ 'top-tab-active': activeTopTab === 'rank' }" @click="goRank">
            <text class="top-tab-txt" :class="{ 'top-tab-txt-active': activeTopTab === 'rank' }">热榜</text>
          </div>
        </div>

        <div class="top-right">
          <div v-if="activeTopTab === 'rank'" class="rank-top">
            <scroller class="rank-strip" scroll-direction="horizontal" show-scrollbar="false">
              <div class="rank-strip-inner">
                <div
                  v-for="(rk, ri) in rankList"
                  :key="'rk-chip' + ri"
                  class="rank-chip"
                  :class="{ 'rank-chip-active': selectedRank === rk.id }"
                  @click="loadRank(rk.id, rk.name)"
                >
                  <text class="rank-chip-txt" :class="{ 'rank-chip-txt-active': selectedRank === rk.id }">{{ rk.name }}</text>
                </div>
              </div>
            </scroller>
            <div v-if="displaySongs.length > 0" class="head-action rank-playall" @click="playAllCurrentView">
              <text class="head-action-txt">全部播放</text>
            </div>
          </div>
          <div v-else class="top-title-area">
            <text class="content-title">{{ viewTitle }}</text>
            <div class="head-actions">
              <div v-if="activeTopTab !== 'mine' && tab !== 'history'" class="head-action head-action-muted" @click="goHistory">
                <text class="head-action-txt">历史</text>
              </div>
              <div v-if="activeTopTab !== 'mine' && isLoggedIn && tab !== 'fav' && tab !== 'playlist_detail'" class="head-action head-action-muted" @click="goFav">
                <text class="head-action-txt">收藏</text>
              </div>
              <div v-if="displaySongs.length > 0" class="head-action" @click="playAllCurrentView">
                <text class="head-action-txt">全部播放</text>
              </div>
              <div v-if="tab === 'playlist_detail'" class="head-action head-action-muted" @click="closePlaylistDetail">
                <text class="head-action-txt">返回</text>
              </div>
            </div>
          </div>
        </div>
      </div>

      <scroller class="content-scroll">
        <div v-if="activeTopTab === 'mine'" class="mine-hero">
          <div class="mine-hero-main">
            <div class="mine-avatar">
              <text class="mine-avatar-txt">{{ isLoggedIn ? ((userInfo.nick || 'Q').slice(0, 1)) : 'Q' }}</text>
            </div>
            <div class="mine-meta">
              <text class="mine-name">{{ isLoggedIn ? (userInfo.nick || 'QQ 音乐用户') : '未登录 QQ 音乐' }}</text>
              <text class="mine-sub">{{ isLoggedIn ? ('账号 ' + (credentials && credentials.qq_number ? credentials.qq_number : '已连接')) : '登录后可同步收藏歌单' }}</text>
            </div>
            <div class="mine-login-btn" @click="onLoginBtnClick">
              <text class="mine-login-btn-txt">{{ isLoggedIn ? '退出' : '登录' }}</text>
            </div>
          </div>
          <div class="mine-shortcuts">
            <div class="mine-shortcut" :class="{ 'mine-shortcut-active': tab === 'fav' }" @click="isLoggedIn ? goFav() : onLoginBtnClick()">
              <text class="mine-shortcut-title">收藏</text>
              <text class="mine-shortcut-sub">{{ isLoggedIn ? '查看我的歌单' : '登录后查看' }}</text>
            </div>
            <div class="mine-shortcut" :class="{ 'mine-shortcut-active': tab === 'history' }" @click="goHistory">
              <text class="mine-shortcut-title">历史</text>
              <text class="mine-shortcut-sub">最近播放记录</text>
            </div>
          </div>
        </div>

        <div v-if="tab === 'fav' && !isLoggedIn" class="empty">
          <text class="empty-txt">请先登录 QQ 音乐</text>
          <text class="empty-sub">账号信息卡片可进行登录</text>
        </div>

        <div v-else-if="tab !== 'playlist_detail' && playlists.length > 0">
          <div v-for="(row, ri) in playlistRows" :key="'pl' + ri" class="content-row">
            <div
              v-for="(pl, ci) in row"
              :key="'plc' + ci"
              class="content-cell"
            >
              <div class="playlist-card" @click="onPlaylistClick(pl)">
                <image class="playlist-cover" :src="pl.cover" mode="aspectFill"></image>
                <div class="playlist-meta">
                  <text class="playlist-title">{{ pl.title }}</text>
                  <text class="playlist-sub">{{ pl.song_cnt ? pl.song_cnt + '首歌曲' : 'QQ音乐' }}</text>
                </div>
              </div>
            </div>
            <div v-if="row.length <= 2" class="content-cell content-cell-empty"></div>
            <div v-if="row.length <= 1" class="content-cell content-cell-empty"></div>
          </div>
        </div>

        <div v-else-if="displaySongs.length > 0">
          <div v-for="(row, ri) in songRows" :key="'sr' + ri" class="content-row">
            <div
              v-for="(s, ci) in row"
              :key="'sc' + ci"
              class="content-cell"
            >
              <div
                class="song-card"
                :class="{ 'song-card-active': nowPlaying.song_mid === s.song_mid }"
                @click="onSongClick(s)"
              >
                <image class="song-cover" :src="s.cover" mode="aspectFill"></image>
                <div class="song-meta">
                  <text class="song-name">{{ s.title }}</text>
                  <text class="song-sub">{{ s.singer_text || '未知歌手' }}</text>
                  <text class="song-sub song-album">{{ formatDur(s.duration) }}</text>
                </div>
              </div>
            </div>
            <div v-if="row.length <= 2" class="content-cell content-cell-empty"></div>
            <div v-if="row.length <= 1" class="content-cell content-cell-empty"></div>
          </div>
        </div>

        <div v-else-if="isLoading" class="empty">
          <text class="empty-txt">正在从QQ音乐加载...</text>
        </div>

        <div v-else class="empty">
          <text class="empty-txt">{{ tipText || '暂无数据' }}</text>
          <text v-if="tab === 'search'" class="empty-sub">使用左侧搜索按钮查找歌曲</text>
        </div>
      </scroller>

      <div class="status-dot-wrap">
        <div class="bottom-status-dot" :style="{ backgroundColor: statusColor }"></div>
      </div>
    </div>

    <div class="player-panel">
      <div class="now-playing-info">
        <image class="cover-art" :src="nowPlaying.cover || 'https://images.unsplash.com/photo-1470225620780-dba8ba36b745?w=150&auto=format&fit=crop'" mode="aspectFill"></image>
        <div class="track-details">
          <text class="track-title">{{ nowPlaying.title || '听你想听的音乐' }}</text>
          <text class="track-artist">{{ nowPlaying.singer_text || 'QQ音乐' }}</text>
          <div class="tags">
            <text class="tag-txt" :style="nowPlaying.quality === 'loading' ? { color: '#ff9f0a', borderColor: '#ff9f0a' } : {}">{{ qualityLabel }}</text>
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
        <div class="ctrl-btn" @click="playPrev">
          <image class="ctrl-icon-img" :src="require('./src/res/svg/front.png')" mode="aspectFit"></image>
        </div>
        <div class="play-pause-btn" @click="togglePlayPause">
          <image class="play-pause-icon" :src="audioPlaying ? require('./src/res/svg/zt.png') : require('./src/res/svg/bf.png')" mode="aspectFit"></image>
        </div>
        <div class="ctrl-btn" @click="playNext">
          <image class="ctrl-icon-img ctrl-icon-img-next" :src="require('./src/res/svg/front.png')" mode="aspectFit"></image>
        </div>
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
        <div class="action-item" @click="openQueueDrawer">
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
    <div v-if="showQueueModal" class="queue-modal-overlay" :class="{'queue-modal-overlay-show': drawerVisible}" @click="closeQueueDrawer">
      <div class="queue-drawer" :class="{'queue-drawer-show': drawerVisible}" @click.stop="">
        <div class="queue-header">
          <text class="queue-title">播放队列 ({{ playQueue.length }})</text>
          <div class="queue-header-actions">
            <text class="queue-clear" @click="clearQueue">清空</text>
          </div>
        </div>
        <scroller ref="queueScroller" class="queue-scroll">
          <div v-if="playQueue.length === 0" class="empty-state"><text class="empty-txt">队列为空</text></div>
          <div
            v-for="(qs, qi) in playQueue.slice(0, displayQueueLimit)"
            :key="'q' + qi"
            :ref="queueItemRef(qi)"
            class="queue-item"
            :class="{ 'queue-item-active': qi === playQueueIdx }"
            @click="jumpToQueue(qi)"
          >
            <div class="queue-item-main">
              <text class="queue-item-txt" :style="qi === playQueueIdx ? { color: '#1ece9b' } : {}">{{ qs.title || '未知歌曲' }}</text>
              <text class="queue-item-sub">{{ qs.singer_text || '未知歌手' }}</text>
            </div>
            <div class="queue-remove-btn" @click.stop="removeQueueSong(qi)">
              <text class="queue-remove-txt">移除</text>
            </div>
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
import { MUSIC_API_URL, openKeyboard } from '../../res/base.js';
import { clearDesktopActivity, markDesktopActivity } from '../../res/activity-status.js';

export default {
  onShow() {
    markDesktopActivity(this, 'apps_music');
  },
  onHide() {
    clearDesktopActivity(this, 'apps_music');
  },
  onUnload() {
    clearDesktopActivity(this, 'apps_music');
  },
  data() {
    return {
      bridge: null, Fetch: null, Dbase: null,
      baseUrl: MUSIC_API_URL,
      
      songs: [], playlists: [], playlistSongs: [], playlistDetail: {},
      isLoading: false, tipText: '...',
      tab: 'hot', prevTab: 'hot', viewTitle: '热门推荐', keyword: '',
      
      // 遥控器UI状态
      nowPlaying: { song_mid: '', title: '听你想听的音乐', singer_text: 'QQ音乐', quality: '' }, 
      audioPlaying: false, audioPaused: false,
      audioPosition: 0, audioDuration: 0, audioVolume: 1.0,
      playQueue: [], playQueueIdx: -1, playMode: 0,
      syncTimer: null, 
      displayQueueLimit: 20, drawerVisible: false, 
      
      showRankModal: false, showQueueModal: false, showLoginModal: false, showLogoutModal: false,
      selectedRank: 26,
      rankList: [ { id: 26, name: '热歌榜' }, { id: 27, name: '新歌榜' }, { id: 4, name: '流行指数' }, { id: 62, name: '飙升榜' }, { id: 57, name: '电音榜' }, { id: 28, name: '网络歌曲' } ],
      
      isLoggedIn: false, credentials: null, userInfo: {}, 
      qrcodeBase64: '', loginStatusText: '请使用手机 QQ 扫码', qrsig: '', ptqrtoken: '', pollTimer: null,
      toastMsg: '', toastTimer: null
    };
  },

  watch: {
    // 监听移除，在 closeQueueDrawer 中接管显示隐藏逻辑
  },

  computed: {
    statusColor() {
      if (!this.Fetch) return '#ff453a';
      if (this.isLoading) return '#ff9f0a';
      return '#1ece9b';
    },
    displaySongs() {
      return this.tab === 'playlist_detail' ? this.playlistSongs : this.songs;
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
    songRows() {
      let rows = [];
      for (let i = 0; i < this.displaySongs.length; i += 3) {
        let row = [this.displaySongs[i]];
        if (i + 1 < this.displaySongs.length) row.push(this.displaySongs[i + 1]);
        if (i + 2 < this.displaySongs.length) row.push(this.displaySongs[i + 2]);
        rows.push(row);
      }
      return rows;
    },
    activeTopTab() {
      if (this.showRankModal || this.tab === 'rank') return 'rank';
      if (this.tab === 'fav' || this.tab === 'history' || (this.tab === 'playlist_detail' && this.prevTab === 'fav')) return 'mine';
      return 'daily';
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
        this.goHot();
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
    async goSearch() {
      this.prevTab = this.tab;
      this.tab = 'search';
      let kw = await openKeyboard(this.keyword);
      if (kw === null) {
        this.tab = this.prevTab;
        return;
      }
      this.keyword = kw;
      if (kw && kw.trim()) {
        this.viewTitle = '搜索: ' + kw;
        this.doSearch();
      } else {
        this.tab = this.prevTab;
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
          if (Array.isArray(queue)) {
            this.playQueue = queue;
            this.playQueueIdx = this.nowPlaying.song_mid ? this.playQueue.findIndex(q => q.song_mid === this.nowPlaying.song_mid) : -1;
          } else {
            this.playQueue = [];
            this.playQueueIdx = -1;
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
                this.loginStatusText = '登录成功！正在加载...';
                this.stopPolling();
                let creds = data.data.credentials;
                if (creds && creds.music_key) {
                  this.credentials = creds;
                  this.isLoggedIn = true;
                  this.userInfo = { nick: creds.nickname || creds.qq_number };
                  if (this.Dbase) this.Dbase.write('qqmusic_credentials', creds);
                  // ⚠️ 修复重点：强制关闭登录弹窗
                  this.showLoginModal = false;
                  this.showToast('登录成功');
                  this.goHot();
                } else {
                  this.loginStatusText = '授权失败，请重试';
                }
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
    closePlaylistDetail() { this.tab = this.prevTab; this.playlistSongs = []; let m = { hot: '热门推荐', fav: '我的收藏歌单', rank: '排行榜单', history: '播放历史' }; this.viewTitle = m[this.tab] || ''; },

    // ================= 播放指令发送 (遥控器) =================
    playAllCurrentView() {
      let list = this.tab === 'playlist_detail' ? this.playlistSongs : this.songs;
      if (!list || !list.length) return;
      this.showToast('已发送完整列表至桌面播控');
      this.sendMusicCommand({ action: 'play_list', list: list });
    },
    onSongClick(s) {
      this.showToast('已发送至桌面播控: ' + s.title);
      this.nowPlaying = { ...s, quality: 'loading' }; // 乐观UI：先变黄字转菊花
      this.sendMusicCommand({ action: 'play_song', song: s });
      this.saveListenHistory(s);
    },
    jumpToQueue(idx) {
      if (idx < 0 || idx >= this.playQueue.length) return;
      let s = this.playQueue[idx];
      this.nowPlaying = { ...s, quality: 'loading' };
      this.sendMusicCommand({ action: 'play_song', song: s });
      this.showQueueModal = false;
    },
    sendMusicCommand(payload) {
      if (typeof $falcon !== 'undefined') $falcon.trigger('music_command', payload);
    },
    queueItemRef(idx) {
      return 'queueItem' + idx;
    },
    openQueueDrawer() {
      this.showQueueModal = true;
      this.displayQueueLimit = 20;
      let self = this;
      setTimeout(() => {
        self.drawerVisible = true;
        setTimeout(() => {
          self.displayQueueLimit = 9999;
          self.scrollQueueToCurrent();
        }, 350);
      }, 30);
    },
    closeQueueDrawer() {
      this.drawerVisible = false;
      let self = this;
      setTimeout(() => {
        self.showQueueModal = false;
      }, 300);
    },
    scrollQueueToCurrent() {
      if (this.playQueueIdx < 0) return;
      let self = this;
      let run = function() {
        try {
          let scroller = self.$refs.queueScroller;
          let refs = self.$refs[self.queueItemRef(self.playQueueIdx)];
          let el = Array.isArray(refs) ? refs[0] : refs;
          if (scroller && el && scroller.scrollToElement) {
            scroller.scrollToElement(el, { animated: true });
          } else if (self.$page && self.$page.$dom && self.$page.$dom.scrollToElement && el) {
            self.$page.$dom.scrollToElement(el, { offset: -60 });
          }
        } catch (e) {}
      };
      this.$nextTick(() => {
        setTimeout(run, 30);
        setTimeout(run, 90);
      });
    },
    clearQueue() {
      this.sendMusicCommand({ action: 'clear_queue' });
      this.closeQueueDrawer();
      this.showToast('播放队列已清空');
    },
    removeQueueSong(idx) {
      if (idx < 0 || idx >= this.playQueue.length) return;
      let song = this.playQueue[idx];
      this.sendMusicCommand({ action: 'remove_queue_item', index: idx });
      this.showToast('已移除: ' + (song.title || '歌曲'));
    },

    // 发送控制指令
    togglePlayPause() { this.sendMusicCommand({ action: 'toggle' }); },
    playPrev() { this.sendMusicCommand({ action: 'prev' }); },
    playNext() { this.sendMusicCommand({ action: 'next' }); },
    togglePlayMode() { this.sendMusicCommand({ action: 'toggle_mode' }); },
    volUp() { this.sendMusicCommand({ action: 'vol_up' }); },
    volDown() { this.sendMusicCommand({ action: 'vol_down' }); },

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
    clearDesktopActivity(this, 'apps_music');
    this.stopPolling();
    if (this.syncTimer) clearInterval(this.syncTimer);
    if (this.toastTimer) clearTimeout(this.toastTimer);
  }
};
</script>

<style scoped lang="less">
/* ================= 全局 & 布局 ================= */
.app {
  width: 100vw;
  height: 100vh;
  box-sizing: border-box;
  background-color: #06080d;
  background-image: linear-gradient(to bottom right, #0c1220, #000000);
  flex-direction: row;
  overflow: hidden;
}

.side-rail {
  width: 46px;
  justify-content: space-between;
  align-items: center;
  padding-top: 8px;
  padding-bottom: 8px;
}

.rail-btn {
  width: 34px;
  height: 34px;
  border-radius: 10px;
  justify-content: center;
  align-items: center;
  background-color: #151b25;
}

.rail-btn:active {
  background-color: #202938;
}

.rail-btn-queue {
  width: 38px;
  height: 44px;
  border-radius: 12px;
}

.rail-btn-mid {
  flex: 1;
  margin-top: 6px;
  margin-bottom: 6px;
  justify-content: center;
}

.rail-btn-txt {
  color: #d8e0f2;
  font-size: 12px;
  font-weight: 600;
}

.main-shell {
  flex: 1;
  background-color: rgba(8, 11, 17, 0.92);
  margin-right: 8px;
  padding-left: 10px;
  padding-right: 10px;
  padding-top: 8px;
  padding-bottom: 0px;
  overflow: hidden;
  flex-direction: column;
}

.top-bar {
  height: 34px;
  flex-direction: row;
  align-items: center;
  margin-bottom: 8px;
}

.top-tabs {
  flex-direction: row;
  align-items: center;
  margin-right: 8px;
}

.top-tab {
  height: 28px;
  padding-left: 10px;
  padding-right: 10px;
  justify-content: center;
  align-items: center;
  border-radius: 14px;
  margin-right: 4px;
  background-color: transparent;
}

.top-tab-active {
  background-color: #ffffff;
}

.top-tab-txt {
  color: #70788b;
  font-size: 12px;
  font-weight: 500;
}

.top-tab-txt-active {
  color: #000000;
  font-weight: 700;
}

.top-right {
  flex: 1;
  height: 34px;
  overflow: hidden;
}

.rank-top {
  flex: 1;
  height: 34px;
  flex-direction: row;
  align-items: center;
  justify-content: space-between;
}

.rank-strip {
  flex: 1;
  height: 34px;
}

.rank-strip-inner {
  flex-direction: row;
  align-items: center;
}

.rank-chip {
  height: 24px;
  padding-left: 10px;
  padding-right: 10px;
  border-radius: 12px;
  background-color: #151b25;
  justify-content: center;
  align-items: center;
  margin-right: 6px;
}

.rank-chip-active {
  background-color: #203759;
}

.rank-chip-txt {
  color: #7c8598;
  font-size: 10px;
}

.rank-chip-txt-active {
  color: #dce8ff;
  font-weight: 600;
}

.top-title-area {
  flex: 1;
  flex-direction: row;
  align-items: center;
  justify-content: space-between;
}

.content-title {
  color: #eef2fb;
  font-size: 14px;
  font-weight: 700;
  lines: 1;
  text-overflow: ellipsis;
  flex: 1;
}

.head-actions {
  flex-direction: row;
  align-items: center;
  margin-left: 8px;
}

.head-action {
  height: 24px;
  padding-left: 10px;
  padding-right: 10px;
  border-radius: 12px;
  background-color: #1d7df2;
  justify-content: center;
  align-items: center;
  margin-left: 8px;
}

.head-action-muted {
  background-color: #1b2431;
}

.head-action-txt {
  color: #ffffff;
  font-size: 11px;
  font-weight: 600;
}

.rank-playall {
  margin-left: 8px;
  background-color: #1d7df2;
}

.content-scroll {
  flex: 1;
}

.mine-hero {
  margin-bottom: 12px;
}

.mine-hero-main {
  flex-direction: row;
  align-items: center;
  background-color: #11161f;
  border-width: 1px;
  border-color: #1f2734;
  border-radius: 14px;
  padding: 12px;
  margin-bottom: 10px;
}

.mine-avatar {
  width: 40px;
  height: 40px;
  border-radius: 10px;
  background-color: #1d7df2;
  justify-content: center;
  align-items: center;
  margin-right: 10px;
}

.mine-avatar-txt {
  color: #ffffff;
  font-size: 16px;
  font-weight: 700;
}

.mine-meta {
  flex: 1;
  min-width: 0px;
}

.mine-name {
  color: #eef2fb;
  font-size: 13px;
  font-weight: 700;
  lines: 1;
  text-overflow: ellipsis;
  margin-bottom: 3px;
}

.mine-sub {
  color: #7b8599;
  font-size: 10px;
  lines: 1;
  text-overflow: ellipsis;
}

.mine-login-btn {
  height: 28px;
  min-width: 52px;
  padding-left: 10px;
  padding-right: 10px;
  border-radius: 14px;
  background-color: #1b2431;
  justify-content: center;
  align-items: center;
  margin-left: 8px;
}

.mine-login-btn-txt {
  color: #ffffff;
  font-size: 11px;
  font-weight: 600;
}

.mine-shortcuts {
  flex-direction: row;
}

.mine-shortcut {
  flex: 1;
  background-color: #11161f;
  border-width: 1px;
  border-color: #1f2734;
  border-radius: 14px;
  padding: 12px;
  margin-right: 10px;
}

.mine-shortcut:last-child {
  margin-right: 0;
}

.mine-shortcut-active {
  border-color: #2d8cff;
  background-color: #131c2b;
}

.mine-shortcut-title {
  color: #eef2fb;
  font-size: 12px;
  font-weight: 700;
  margin-bottom: 4px;
}

.mine-shortcut-sub {
  color: #738096;
  font-size: 10px;
}

.content-row {
  flex-direction: row;
  margin-bottom: 10px;
}

.content-cell {
  flex: 1;
  margin-right: 10px;
}

.content-cell:last-child {
  margin-right: 0;
}

.content-cell-empty {
  background-color: transparent;
}

.playlist-card,
.song-card {
  background-color: #11161f;
  border-radius: 14px;
  overflow: hidden;
}

.playlist-card {
  height: 82px;
  flex-direction: row;
  align-items: center;
}

.playlist-card:active,
.song-card:active {
  background-color: #182130;
}

.playlist-cover {
  width: 82px;
  height: 82px;
  background-color: #262d3a;
  flex-shrink: 0;
}

.playlist-meta {
  flex: 1;
  padding: 0 10px;
  justify-content: center;
  overflow: hidden;
}

.playlist-title {
  color: #ffffff;
  font-size: 13px;
  font-weight: 600;
  lines: 1;
  text-overflow: ellipsis;
  margin-bottom: 4px;
}

.playlist-sub {
  color: #70798b;
  font-size: 11px;
  lines: 1;
  text-overflow: ellipsis;
}

.song-card {
  height: 82px;
  flex-direction: row;
  align-items: center;
}

.song-card-active {
  border-color: #30d158;
}

.song-cover {
  width: 82px;
  height: 82px;
  background-color: #262d3a;
  flex-shrink: 0;
}

.song-meta {
  flex: 1;
  padding: 0 10px;
  justify-content: center;
  overflow: hidden;
}

.song-name {
  color: #ffffff;
  font-size: 13px;
  font-weight: 600;
  lines: 1;
  text-overflow: ellipsis;
  margin-bottom: 4px;
}

.song-sub {
  color: #758095;
  font-size: 11px;
  lines: 1;
  text-overflow: ellipsis;
}

.song-album {
  color: #4e5a6e;
}

.empty {
  justify-content: center;
  align-items: center;
  height: 180px;
}

.empty-txt {
  color: #8790a6;
  font-size: 14px;
  text-align: center;
}

.empty-sub {
  color: #5b6375;
  font-size: 10px;
  margin-top: 6px;
  text-align: center;
}

.player-panel {
  width: 240px;
  background-color: #121216;
  border-left-width: 1px;
  border-left-color: rgba(255,255,255,0.03);
  padding: 12px;
  justify-content: space-between;
}

.now-playing-info {
  flex-direction: row;
  align-items: center;
  margin-bottom: 10px;
}

.cover-art {
  width: 44px;
  height: 44px;
  border-radius: 8px;
  background-color: #2c2c2e;
  margin-right: 10px;
}

.track-details {
  flex: 1;
  justify-content: center;
}

.track-title {
  color: #ffffff;
  font-size: 14px;
  font-weight: bold;
  lines: 1;
  text-overflow: ellipsis;
  margin-bottom: 4px;
}

.track-artist {
  color: #8e8e93;
  font-size: 10px;
  lines: 1;
  text-overflow: ellipsis;
  margin-bottom: 4px;
}

.tags {
  flex-direction: row;
}

.tag-txt {
  color: #1ece9b;
  border-width: 1px;
  border-color: rgba(30,206,155,0.3);
  background-color: rgba(30,206,155,0.1);
  font-size: 8px;
  padding: 1px 4px;
  border-radius: 3px;
}

.progress-row {
  flex-direction: row;
  align-items: center;
  margin-bottom: 12px;
}

.time-txt {
  color: #8e8e93;
  font-size: 9px;
  width: 32px;
  text-align: center;
  font-family: monospace;
}

.progress-bar {
  flex: 1;
  height: 2px;
  background-color: #2c2c30;
  border-radius: 1px;
  margin: 0 6px;
  overflow: hidden;
}

.progress-current {
  height: 2px;
  background-color: #1ece9b;
  border-radius: 1px;
}

.controls-row {
  flex-direction: row;
  align-items: center;
  justify-content: center;
  margin-bottom: 10px;
  opacity: 0.8;
}

.ctrl-btn {
  width: 28px;
  height: 28px;
  justify-content: center;
  align-items: center;
}

.ctrl-icon-img {
  width: 25px;
  height: 25px;
}

.ctrl-icon-img-next {
  transform: rotate(180deg);
}

.play-pause-btn {
  width: 40px;
  height: 40px;
  justify-content: center;
  align-items: center;
  margin: 0 20px;
}

.play-pause-icon {
  width: 40px;
  height: 40px;
}

.bottom-actions {
  flex-direction: row;
  justify-content: space-between;
  align-items: center;
  padding: 0 2px;
}

.action-item {
  width: 32px;
  height: 24px;
  justify-content: center;
  align-items: center;
  background-color: #1c1c22;
  border-radius: 4px;
}

.action-icon {
  color: #8e8e93;
  font-size: 9px;
  font-weight: bold;
}

.volume-ctrl {
  flex-direction: row;
  align-items: center;
  background-color: #1c1c22;
  border-radius: 4px;
  padding: 2px;
}

.vol-btn {
  width: 20px;
  height: 20px;
  justify-content: center;
  align-items: center;
}

.vol-txt {
  color: #8e8e93;
  font-size: 12px;
  font-weight: bold;
}

.vol-val {
  color: #ebebf5;
  font-size: 9px;
  width: 26px;
  text-align: center;
  font-family: monospace;
}

.status-dot-wrap {
  position: absolute;
  right: 6px;
  bottom: 4px;
}

.bottom-status-dot {
  width: 7px;
  height: 7px;
  border-radius: 4px;
}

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
.queue-modal-overlay { 
  position: absolute; top: 0; left: 0; right: 0; bottom: 0; 
  background-color: rgba(0,0,0,0); 
  justify-content: center;
  align-items: center;
  transition-property: background-color;
  transition-duration: 0.3s;
}
.queue-modal-overlay-show {
  background-color: rgba(0,0,0,0.85);
}
.queue-drawer {
  position: absolute;
  top: 0;
  right: 0;
  bottom: 0;
  width: 320px;
  height: 100%;
  background-color: #12161f;
  padding: 16px 14px 12px;
  border-left-width: 1px;
  border-left-color: rgba(255,255,255,0.06);
  transform: translateX(320px);
  transition-property: transform;
  transition-duration: 0.3s;
  transition-timing-function: ease-out;
}
.queue-drawer-show {
  transform: translateX(0);
}
.queue-header { flex-direction: row; justify-content: space-between; align-items: flex-start; margin-bottom: 10px; border-bottom-width: 1px; border-bottom-color: rgba(255,255,255,0.05); padding-bottom: 10px; }
.queue-title { color: #FFFFFF; font-size: 13px; font-weight: bold; margin-top: 4px; }
.queue-header-actions { flex-direction: row; align-items: center; }
.queue-clear { color: #8E8E93; font-size: 11px; padding: 4px 8px; }
.queue-clear:active { opacity: 0.6; }
.queue-scroll { flex: 1; }
.queue-item { flex-direction: row; align-items: center; padding: 10px 10px 10px 12px; border-radius: 12px; margin-bottom: 8px; background-color: rgba(255,255,255,0.03); border-width: 1px; border-color: transparent; }
.queue-item-active { background-color: rgba(30,206,155,0.12); border-color: rgba(30,206,155,0.24); }
.queue-item:active { background-color: #1C1C22; }
.queue-item-main { flex: 1; min-width: 0px; }
.queue-item-txt { color: #d8e0f2; font-size: 12px; font-weight: 600; lines: 1; text-overflow: ellipsis; }
.queue-item-sub { color: #77839b; font-size: 10px; margin-top: 4px; lines: 1; text-overflow: ellipsis; }
.queue-remove-btn { height: 28px; min-width: 44px; padding-left: 10px; padding-right: 10px; border-radius: 14px; justify-content: center; align-items: center; background-color: rgba(255,255,255,0.06); margin-left: 10px; }
.queue-remove-txt { color: #f2f5fb; font-size: 10px; }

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

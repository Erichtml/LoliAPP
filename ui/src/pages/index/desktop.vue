<template>
  <div class="wrapper">
    <!-- 主容器 -->
    <div class="launcher-container">
      
      <!-- 左侧：信息与播控区 -->
      <div class="left-section">
        <!-- 顶部时间组件 -->
        <div class="clock-widget" @click="onTimeClick">
          <text class="time-text">{{ time }}</text>
          <text class="date-text">{{ date }}</text>
        </div>

        <!-- 底部：音乐播控中心 (点击弹出列表) -->
        <div class="media-center" @click="togglePlaylist">
          <!-- 封面图 -->
          <image class="album-art" :src="currentSong.cover || defaultAlbum" />
          
          <div class="media-info">
            <!-- 歌曲名称 -->
            <text class="song-title">{{ currentSong.name || '暂无播放' }}</text>
            
            <!-- 播控按钮组 (使用 .stop 防止点击事件冒泡到外层触发抽屉) -->
            <div class="media-controls">
              <!-- 播放/暂停 -->
              <div class="control-btn" @click.stop="togglePlay">
                <text class="btn-text">{{ isPlaying ? '[暂停]' : '[播放]' }}</text> 
              </div>
              <!-- 下一首 -->
              <div class="control-btn" @click.stop="nextTrack">
                <text class="btn-text">[下首]</text>
              </div>
            </div>
          </div>
        </div>
      </div>

      <!-- 右侧：应用网格（横向可滑动） -->
      <scroller class="apps-section" scroll-direction="horizontal" show-scrollbar="false">
        <!-- 第一列 -->
        <div class="app-column">
          <div class="app-item" @click="openApp('qq')">
            <image class="app-icon" :src="require('./src/res/desktop/qq.png')" mode="aspectFit" style="width: 27px; height: 40px;" />
            <text class="app-label">笔上QQ</text>
          </div>
          <div class="app-item" @click="openApp('claude')">
            <image class="app-icon" :src="require('./src/res/desktop/claude.png')" mode="aspectFit" style="width: 31px; height: 46px;" />
            <text class="app-label">Claude</text>
          </div>
        </div>
        <!-- 第二列 -->
        <div class="app-column">
          <div class="app-item" @click="openApp('music')">
            <image class="app-icon" :src="require('./src/res/desktop/music.png')" mode="aspectFit" style="width: 29px; height: 44px;" />
            <text class="app-label">音乐</text>
          </div>
          <div class="app-item" @click="openApp('bilibili')">
            <image class="app-icon" :src="require('./src/res/desktop/bili.png')" mode="aspectFit" />
            <text class="app-label">笔上哔哩</text>
          </div>
        </div>
        <!-- 第三列 -->
        <div class="app-column">
          <div class="app-item" @click="openApp('camera')">
            <image class="app-icon" :src="require('./src/res/desktop/ios_camera.png')" mode="aspectFit" />
            <text class="app-label">拍照</text>
          </div>
          <div class="app-item" @click="openApp('gallery')">
            <image class="app-icon" :src="require('./src/res/desktop/ios_photos.png')" mode="aspectFit" />
            <text class="app-label">相册</text>
          </div>
        </div>
        <!-- 第四列 -->
        <div class="app-column">
          <div class="app-item" @click="openApp('update')">
            <image class="app-icon" :src="require('./src/res/desktop/update.png')" mode="aspectFit" style="width: 32px; height: 48px;" />
            <text class="app-label">检查更新</text>
          </div>
          <div class="app-item" @click="openApp('settings')">
            <image class="app-icon" :src="require('./src/res/desktop/settings.png')" mode="aspectFit"/>
            <text class="app-label">系统设置</text>
          </div>
        </div>
        <!-- 第五列：文件管理 + 番茄小说（settings右边，files下面） -->
        <div class="app-column">
          <div class="app-item" @click="openApp('files')">
            <image class="app-icon" :src="require('./src/res/desktop/files.png')" mode="aspectFit" style="width: 32px; height: 48px;" />
            <text class="app-label">文件管理</text>
          </div>
          <div class="app-item" @click="openApp('fanqie')">
            <image class="app-icon" :src="require('./src/res/desktop/fanqie.png')" mode="aspectFit" />
            <text class="app-label">番茄小说</text>
          </div>
        </div>
        <!-- 第六列：退出/释放 -->
        <div class="app-column">
          <div class="app-item" @click="forceExit">
            <image class="app-icon" :src="require('./src/res/desktop/refresh.png')" mode="aspectFit" />
            <text class="app-label">释放内存</text>
          </div>
        </div>
      </scroller>
    </div>

    <!-- 播放列表遮罩层 (点击此处关闭抽屉) -->
    <div class="mask" v-if="showPlaylist" @click="togglePlaylist"></div>

    <!-- 右侧滑出：播放列表面板 -->
    <!-- 添加 @click.stop="catchClick" 彻底阻断点击事件穿透到底层遮罩，防止误触关闭 -->
    <div class="playlist-panel" :class="{ 'panel-open': showPlaylist }" @click.stop="catchClick">
      
      <!-- 播放模式控制 (去除了标题头，节省高度) -->
      <div class="play-mode-bar">
        <text class="mode-item" :class="{'mode-active': playMode === 'sequence'}" @click="changePlayMode('sequence')">顺序</text>
        <text class="mode-item" :class="{'mode-active': playMode === 'random'}" @click="changePlayMode('random')">随机</text>
        <text class="mode-item" :class="{'mode-active': playMode === 'single'}" @click="changePlayMode('single')">单曲</text>
        <text class="mode-item" :class="{'mode-active': playMode === 'loop'}" @click="changePlayMode('loop')">循环</text>
      </div>

      <!-- 列表内容 -->
      <scroller class="playlist-scroller">
        <div class="song-item" v-for="(song, index) in playlist" :key="index">
          <!-- 正在播放的状态指示器 -->
          <div class="playing-indicator">
            <text class="indicator-icon" v-if="song.id === currentSong.id">[音]</text>
          </div>
          
          <!-- 歌曲信息 -->
          <div class="song-info">
            <text class="song-name" :class="{'text-active': song.id === currentSong.id}">{{ song.name }}</text>
            <text class="song-url">{{ song.url }}</text>
          </div>

          <!-- 操作按钮 -->
          <div class="song-actions">
            <text class="action-btn next-btn" @click="setAsNext(index, song)">[下]</text>
            <text class="action-btn del-btn" @click="deleteSong(index, song)">[删]</text>
          </div>
        </div>
        <!-- 列表底部留白 -->
        <div style="height: 10px;"></div>
      </scroller>

    </div>
  </div>
</template>

<script>
export default {
  name: 'desktop',
  data() {
    return {
      time: '12:00',
      date: '10月24日 星期四',
      timer: null,
      bridge: null,
      audioTimer: null,
      Dbase: null,
      isPaused: false,
      pendingRetryCount: 0,
      pendingRetryTimer: null,
      
      // 开发者模式点击计数
      devClickCount: 0,
      devClickTimer: null,
      // --- 播控与列表相关状态 ---
      isPlaying: false,
      showPlaylist: false,           
      playMode: 'sequence',          
      defaultAlbum: 'https://img.icons8.com/color/96/music-record.png',
      
      // 当前播放歌曲对象
      currentSong: {},

      // 演示用播放列表
      playlist: []
    }
  },
  created() {
    this.updateTime();
    this.timer = setInterval(this.updateTime, 1000);
    try {
      if (typeof $falcon !== 'undefined' && $falcon && typeof $falcon.on === 'function') {
        $falcon.on('apps_music', this.onMusicEvent);
      }
    } catch (e) {}
    this.checkPendingMusic();
  },
  beforeDestroy() {
    if (this.timer) clearInterval(this.timer);
    if (this.audioTimer) clearInterval(this.audioTimer);
    if (this.bridge) { try { this.bridge.stopAudio(); } catch(e){} }
    try {
      if (typeof $falcon !== 'undefined' && $falcon && typeof $falcon.off === 'function') {
        $falcon.off('apps_music', this.onMusicEvent);
      }
    } catch (e) {}
  },
  methods: {
    // --- 原有时间与APP启动逻辑 ---
    onShow() {
      this.updateTime();
      this.checkPendingMusic();
    },
    updateTime() {
      const now = new Date();
      const hours = String(now.getHours()).padStart(2, '0');
      const minutes = String(now.getMinutes()).padStart(2, '0');
      this.time = `${hours}:${minutes}`;
      const month = now.getMonth() + 1;
      const day = now.getDate();
      const weekDays = ['周日', '周一', '周二', '周三', '周四', '周五', '周六'];
      this.date = `${month}月${day}日 ${weekDays[now.getDay()]}`;
    },
    checkPendingMusic() {
      if (!this.ensureBridge()) {
        if (this.pendingRetryCount < 8) {
          this.pendingRetryCount++;
          if (this.pendingRetryTimer) clearTimeout(this.pendingRetryTimer);
          const self = this;
          this.pendingRetryTimer = setTimeout(function(){ self.checkPendingMusic(); }, 300);
        }
        return;
      }
      if (!this.Dbase) return;
      let item = null;
      try { item = this.Dbase.read('apps_music_pending'); } catch(e){}
      if (item && item.url) {
        const song = this.normalizeIncomingSong(item);
        this.upsertPlaylist(song);
        this.currentSong = song;
        const ok = this.playCurrentSongWithResult();
        if (ok) {
          try { this.Dbase.write('apps_music_pending', null); } catch(e){}
          this.pendingRetryCount = 0;
        } else {
          if (this.pendingRetryCount < 8) {
            this.pendingRetryCount++;
            if (this.pendingRetryTimer) clearTimeout(this.pendingRetryTimer);
            const self = this;
            this.pendingRetryTimer = setTimeout(function(){ self.checkPendingMusic(); }, 500);
          }
        }
      }
    },
    onTimeClick() {
      // 连续 6 次点击时间区域进入开发者模式
      var self = this;
      self.devClickCount++;
      if (self.devClickTimer) clearTimeout(self.devClickTimer);
      if (self.devClickCount >= 6) {
        self.devClickCount = 0;
        // 进入设置页并自动开启开发者模式
        $falcon.navTo('tools_settings', { devMode: true });
        return;
      }
      // 2 秒内未凑够 6 次则重置
      self.devClickTimer = setTimeout(function() {
        self.devClickCount = 0;
      }, 2000);
    },

    openApp(type) {
      const routes = {
        'files': 'tools_files', 'qq': 'apps_qqbot', 'claude': 'apps_chats',
        'music': 'apps_music', 'bilibili': 'apps_bilis', 'fanqie': 'apps_fanqie', 'camera': 'tools_camera',
        'gallery': 'tools_gallery', 'update': 'tools_update', 'settings': 'tools_settings'
      };
      if (routes[type]) {
        $falcon.navTo(routes[type], { from: 'desktop' });
      }
    },

    forceExit() {
      this.stopPlayback();
      try {
        let m = null;
        if (typeof bridge !== 'undefined') m = bridge;
        else m = require('bridge');
        
        if (m) {
          if (m.Video && typeof m.Video.release === 'function') m.Video.release();
          if (m.Fetch && typeof m.Fetch.release === 'function') m.Fetch.release();
        }
      } catch(e) {
        console.error(e);
      }
      if (typeof $falcon !== 'undefined' && typeof $falcon.exitApp === 'function') {
        $falcon.exitApp();
      }
    },

    // --- UI交互：列表面板控制 ---
    togglePlaylist() {
      this.showPlaylist = !this.showPlaylist;
    },
    // 阻断抽屉内的点击事件穿透到底层遮罩
    catchClick() {
      // 仅用于拦截点击，无需业务逻辑
    },
    changePlayMode(mode) {
      this.playMode = mode;
      // TODO: 调用原生/JSAPI同步播放模式
    },
    deleteSong(index, song) {
      this.playlist.splice(index, 1);
      // TODO: 同步到底层播放器列表
    },
    setAsNext(index, song) {
      // 从原位置删除，并插入到当前歌曲之后 (仅演示UI逻辑)
      const target = this.playlist.splice(index, 1)[0];
      const currentIndex = this.playlist.findIndex(s => s.id === this.currentSong.id);
      this.playlist.splice(currentIndex + 1, 0, target);
      // TODO: 调用原生/JSAPI设定下一首播放
    },

    // --- 播放器原生功能预留接口 ---

    onMusicEvent(e) {
      const payload = (e && e.data) ? e.data : (e || {});
      const action = payload.action || 'play';
      if (action === 'play' && payload.song && payload.song.url) {
        const item = this.normalizeIncomingSong(payload.song);
        this.upsertPlaylist(item);
        this.currentSong = item;
        this.playCurrentSong();
        return;
      }
      if (action === 'stop') {
        this.stopPlayback();
        return;
      }
      if (action === 'queue' && Array.isArray(payload.list)) {
        const mapped = payload.list.map(this.normalizeIncomingSong);
        if (mapped.length > 0) {
          this.playlist = mapped;
          this.currentSong = mapped[0];
          this.playCurrentSong();
        }
        return;
      }
    },

    normalizeIncomingSong(s) {
      return {
        id: s.id || s.song_mid || s.mid || s.url || String(Date.now()),
        name: s.name || s.title || '',
        url: s.url || s.play_url || '',
        cover: s.cover || this.defaultAlbum
      };
    },

    upsertPlaylist(item) {
      const idx = this.playlist.findIndex(it => it.id === item.id);
      if (idx === -1) {
        this.playlist.push({ id: item.id, name: item.name, url: item.url });
      } else {
        this.playlist[idx] = { id: item.id, name: item.name, url: item.url };
      }
    },

    togglePlay() {
      if (!this.ensureBridge()) return;
      if (this.isPlaying) {
        if (typeof this.bridge.pauseAudio === 'function') {
          try { this.bridge.pauseAudio(); } catch(e){}
          this.isPlaying = false;
          this.isPaused = true;
        } else {
          try { this.bridge.stopAudio(); } catch(e){}
          this.isPlaying = false;
          this.isPaused = false;
          this.clearAudioMonitor();
        }
        return;
      }
      if (this.isPaused) {
        if (typeof this.bridge.resumeAudio === 'function') {
          try { this.bridge.resumeAudio(); } catch(e){}
          this.isPlaying = true;
          this.isPaused = false;
          this.startAudioMonitor();
          return;
        }
      }
      this.playCurrentSong();
    },

    nextTrack() {
      const idx = this.computeNextIndexForButton();
      if (idx !== -1) {
        this.currentSong = this.playlist[idx];
        this.playCurrentSong();
      }
    },

    stopPlayback() {
      if (this.ensureBridge()) {
        try { this.bridge.stopAudio(); } catch(e){}
      }
      this.isPlaying = false;
      this.isPaused = false;
      this.clearAudioMonitor();
    },

    addSong(cover, url, playNow, continuePlaying, insertNext) {
      // 供外部/原生调用的接口预留
      console.log('添加歌曲', { cover, url, playNow, continuePlaying, insertNext });
      // TODO: 调用底层JSAPI实现添加逻辑，并同步更新 this.playlist
    },

    setPlayState(autoContinue) {
      console.log('设置连播状态:', autoContinue);
      // TODO: JSAPI 设置底层连播状态
    },

    ensureBridge() {
      if (this.bridge) return true;
      let videoModule = null;
      if (typeof bridge !== 'undefined') {
        videoModule = bridge;
      } else {
        try { videoModule = require('bridge'); } catch(e){}
      }
      if (videoModule && videoModule.Video) {
        this.bridge = videoModule.Video;
        this.Dbase = videoModule.Datas || videoModule.Dbase || null;
        return true;
      }
      return false;
    },

    playCurrentSong() {
      if (!this.ensureBridge()) return;
      if (!this.currentSong || !this.currentSong.url) return;
      try { this.bridge.stopAudio(); } catch(e){}
      try { this.bridge.playAudio(this.currentSong.url); } catch(e){}
      this.isPlaying = true;
      this.isPaused = false;
      this.startAudioMonitor();
    },
    playCurrentSongWithResult() {
      if (!this.ensureBridge()) return false;
      if (!this.currentSong || !this.currentSong.url) return false;
      try { this.bridge.stopAudio(); } catch(e){}
      let ok = false;
      try { ok = !!this.bridge.playAudio(this.currentSong.url); } catch(e){}
      if (ok) {
        this.isPlaying = true;
        this.isPaused = false;
        this.startAudioMonitor();
      }
      return ok;
    },

    startAudioMonitor() {
      if (this.audioTimer) clearInterval(this.audioTimer);
      const self = this;
      this.audioTimer = setInterval(function() {
        if (!self.bridge) return;
        try {
          if (typeof self.bridge.getAudioInfo === 'function') {
            const info = self.bridge.getAudioInfo();
            if (info && typeof info.playing === 'boolean') {
              if (!info.playing && info.paused === true) {
                self.isPlaying = false;
                self.isPaused = true;
              } else if (!info.playing && info.paused === false) {
                self.handleTrackEnd();
              } else {
                self.isPlaying = true;
                self.isPaused = false;
              }
              return;
            }
          }
          if (typeof self.bridge.isAudioPlaying === 'function') {
            const playing = self.bridge.isAudioPlaying();
            if (!playing) {
              self.handleTrackEnd();
            }
          }
        } catch(e){}
      }, 500);
    },

    clearAudioMonitor() {
      if (this.audioTimer) clearInterval(this.audioTimer);
      this.audioTimer = null;
    },

    handleTrackEnd() {
      this.isPlaying = false;
      this.isPaused = false;
      const idx = this.computeNextIndexOnEnd();
      if (idx === -1) {
        this.clearAudioMonitor();
        return;
      }
      this.currentSong = this.playlist[idx];
      this.playCurrentSong();
    },

    computeCurrentIndex() {
      if (!this.currentSong) return -1;
      const idx = this.playlist.findIndex(s => s.id === this.currentSong.id);
      return idx;
    },

    computeNextIndexOnEnd() {
      if (!Array.isArray(this.playlist) || this.playlist.length === 0) return -1;
      const idx = this.computeCurrentIndex();
      if (idx === -1) return -1;
      if (this.playMode === 'single') return idx;
      if (this.playMode === 'random') {
        if (this.playlist.length === 1) return idx;
        let r = Math.floor(Math.random() * this.playlist.length);
        if (r === idx) r = (r + 1) % this.playlist.length;
        return r;
      }
      if (this.playMode === 'loop') {
        return (idx + 1) % this.playlist.length;
      }
      if (this.playMode === 'sequence') {
        if (idx + 1 < this.playlist.length) return idx + 1;
        return -1;
      }
      return -1;
    },

    computeNextIndexForButton() {
      if (!Array.isArray(this.playlist) || this.playlist.length === 0) return -1;
      const idx = this.computeCurrentIndex();
      if (idx === -1) return -1;
      if (this.playMode === 'random') {
        if (this.playlist.length === 1) return idx;
        let r = Math.floor(Math.random() * this.playlist.length);
        if (r === idx) r = (r + 1) % this.playlist.length;
        return r;
      }
      return (idx + 1) % this.playlist.length;
    }
  }
}
</script>

<style scoped>
/* 全局容器：深邃夜空 */
.wrapper {
  background-color: #0b1120;
  background-image: linear-gradient(to bottom right, #0f172a, #000000);
  width: 100vw;
  height: 100vh;
  box-sizing: border-box;
  justify-content: center; 
  align-items: center;
  position: relative; 
  overflow: hidden; /* 防止子元素撑开产生滚动条 */
}

.launcher-container {
  flex-direction: row; 
  width: 100%;
  height: 100%;
  box-sizing: border-box;
  padding: 16px;
}

/* --- 左侧区域 --- */
.left-section {
  width: 159px;
  justify-content: space-between;
  margin-right: 21px;
}
.clock-widget { padding-left: 5px; }
.time-text {
  color: #f1f5f9;
  font-size: 42px; 
  font-weight: 200; 
  margin-bottom: 5px;
}
.date-text { color: #94a3b8; font-size: 18px; }

/* 播控中心卡片 */
.media-center {
  height: 80px;
  width: 159px;
  background-color: #121823; 
  border-radius: 16px;
  flex-direction: row;
  align-items: center;
  padding: 12px;
  border-width: 1px;
  border-style: solid;
  border-color: #1e293b;
}
.media-center:active { opacity: 0.8; }

.album-art {
  width: 37px;
  height: 56px;
  border-radius: 7px;
  background-color: #334155;
  margin-right: 8px;
}
.media-info {
  flex: 1;
  flex-direction: column;
  justify-content: space-around;
  height: 56px;
}
.song-title {
  color: #f8fafc;
  font-size: 16px;
  font-weight: bold;
  lines: 1;
  text-overflow: ellipsis;
}
.media-controls { flex-direction: row; align-items: center; }
.control-btn {
  height: 28px;
  justify-content: center;
  align-items: center;
  margin-right: 8px;
  padding-top: 0;
  padding-right: 2px;
  padding-bottom: 0;
  padding-left: 2px;
}
.control-btn:active { opacity: 0.5; transform: scale(0.9); }
/* 替换Emoji后的文字按钮样式 */
.btn-text { color: #e2e8f0; font-size: 15px; font-weight: bold; }

/* --- 右侧 APP 区域 --- */
.apps-section { flex: 1; flex-direction: row; }
.app-column { width: 100px; flex-direction: column; justify-content: space-between; margin-right: 4px; }
.app-item {
  height: 100px;
  flex-direction: column; 
  justify-content: center;
  align-items: center;
  border-radius: 16px;
  background-color: transparent;
}
.empty-item { opacity: 0; }
.app-icon {
  width: 36px; height: 54px; margin-bottom: 8px; border-radius: 8px;
}
.app-label {
  color: #f8fafc; font-size: 13px; font-weight: normal;
}
.app-item:active { opacity: 0.6; transform: scale(0.92); }


/* =========================================
   右侧播放列表抽屉及遮罩样式
========================================== */
.mask {
  position: absolute;
  top: 0; left: 0; 
  width: 100%;
  height: 100%;
  background-color: #000000;
}

.playlist-panel {
  position: absolute;
  top: 0;
  right: -265px; 
  width: 265px;
  height: 100%;
  background-color: #0f172a; 
  border-left-width: 1px;
  border-left-style: solid;
  border-left-color: #1e293b;
  flex-direction: column;
  transition-property: right;
  transition-duration: 0.3s;
  transition-timing-function: ease-in-out;
}

/* 展开状态 */
.panel-open { right: 0; }

/* 播放模式栏 (取消了标题后，这里加上了适当的顶部间距) */
.play-mode-bar {
  flex-direction: row;
  padding-top: 16px;
  padding-right: 20px;
  padding-bottom: 12px;
  padding-left: 20px; 
  border-bottom-width: 1px;
  border-bottom-style: solid;
  border-bottom-color: #1e293b;
}
.mode-item {
  color: #64748b;
  font-size: 15px;
  margin-right: 18px;
}
.mode-active { color: #38bdf8; font-weight: bold; }

/* 列表滚动区 */
.playlist-scroller {
  flex: 1;
  width: 100%;
}

/* 列表单项 */
.song-item {
  flex-direction: row;
  align-items: center;
  padding-top: 12px;
  padding-right: 20px;
  padding-bottom: 12px;
  padding-left: 20px;
  border-bottom-width: 1px;
  border-bottom-style: solid;
  border-bottom-color: #111111;
}

/* 播放状态指示器 (文字版) */
.playing-indicator {
  width: 18px;
  align-items: flex-start;
  justify-content: center;
  margin-right: 4px;
}
.indicator-icon { font-size: 13px; color: #38bdf8; font-weight: bold; }

/* 歌曲信息 (名字 + 地址) */
.song-info {
  flex: 1;
  flex-direction: column;
  justify-content: center;
}
.song-name {
  color: #e2e8f0;
  font-size: 15px;
  lines: 1;
  text-overflow: ellipsis;
  margin-bottom: 4px;
}
.text-active { color: #38bdf8; font-weight: bold; } /* 正在播放的高亮颜色 */

.song-url {
  color: #64748b;
  font-size: 11px;
  lines: 1;
  text-overflow: ellipsis;
}

/* 操作按钮组 */
.song-actions {
  flex-direction: row;
  align-items: center;
  margin-left: 10px;
}
.action-btn {
  font-size: 14px;
  padding: 5px;
  margin-left: 8px;
  font-weight: bold;
}
.next-btn { color: #cbd5e1; }
.del-btn { color: #f87171; }
.action-btn:active { opacity: 0.5; }
</style>

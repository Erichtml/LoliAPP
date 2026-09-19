// music.js - 修复跳过歌曲导致封面/歌词错位
import { FANQIE_API_URL, MUSIC_API_URL } from './base.js';
import { readSystemVolume, writeSystemVolume } from './system-volume.js';
import { getSongUrlInfo as getNeteaseSongUrlInfo, getLyric as getNeteaseLyric } from '../pages/apps/wyyyy/netease.js';

export const musicMixin = {
  data() {
    return {
      baseUrl: MUSIC_API_URL,

      playQueue: [], playQueueIdx: -1, playMode: 0, audioVolume: 1.0,
      audioPlaybackRate: 1.0,
      nowPlaying: {},
      audioPlaying: false, audioPaused: false,
      audioPosition: 0, audioDuration: 0, audioInfoTimer: null,
      skipCount: 0, showQueue: false,

      parsedLyrics: [],
      currentLyricIndex: 0,
      _bridgeReady: false,
      _playSeq: 0  // ★ 新增：播放序列号，防止歌词错位
    }
  },
  computed: {
    progressPercent() {
      if (!this.audioDuration || this.audioDuration <= 0) return 0;
      return Math.min(Math.max((this.audioPosition / this.audioDuration) * 100, 0), 100);
    },
    playModeText() { return ['顺序', '单曲', '随机'][this.playMode]; },
    speedLabel() {
      var r = this.audioPlaybackRate || 1.0;
      var s = r.toFixed(2).replace(/0+$/, '').replace(/\.$/, '');
      return s + 'x';
    },
    statusText() {
      if (this.nowPlaying.quality === 'loading') return '正在解析音频...';
      if (this.nowPlaying.quality === 'error') return '播放失败，已跳过';
      if (this.audioPlaying) return '正在播放';
      if (this.audioPaused) return '已暂停';
      return '音乐播放器已就绪';
    },
    statusStyle() {
      if (this.nowPlaying.quality === 'loading') return { color: '#ff9f0a' };
      if (this.nowPlaying.quality === 'error') return { color: '#ff453a' };
      return {};
    },
    lyricTransform() {
      // 44 = .lyric-line 的行盒高度（desktop.vue）。歌词可换行到 2 行，行盒比单行时高，
      // 两处必须同步修改，否则「当前行居中」的位移会累积错位。
      var offset = -(this.currentLyricIndex * 44);
      return { transform: 'translateY(' + offset + 'px)' };
    }
  },
  beforeDestroy() {
    this.stopAudioInfoPolling();
    if (typeof $falcon !== 'undefined') {
      $falcon.off('music_command', this.handleMusicCommand);
    }
  },
  methods: {
    formatMs(ms) {
      if (!ms || ms <= 0) return '00:00';
      var sec = Math.floor(ms / 1000);
      return Math.floor(sec / 60).toString().padStart(2, '0') + ':' + Math.floor(sec % 60).toString().padStart(2, '0');
    },
    resText(r) {
      if (!r) return '';
      if (typeof r.text === 'function') return r.text();
      return r.text || r.body || r._body || r.data || '';
    },
    normalizeDurationToMs(duration) {
      var value = Number(duration || 0);
      if (!value || value <= 0) return 0;
      if (value < 3600) return value * 1000;
      return value;
    },
    getSongDurationMs(song) {
      if (!song) return 0;
      if (song.local_path || song.localPath) {
        var exactMs = Number(song.duration_ms || 0);
        return exactMs > 0 ? exactMs : 0;
      }
      return this.normalizeDurationToMs(song.duration_ms || song.duration);
    },

    // 双后端适配器：优先独立音频引擎（Audio.ffmpeg→aplay/ALSA），回退 Video bridge 音频。
    // __audioBackend 标记供 startAudioPlayback 决定是否走“先下载再播”防抖链路。
    createMusicAudioAdapter(audio, video) {
      var backend = audio || video;
      if (!backend) return null;
      return {
        __audioBackend: !!audio,
        play: function (url) {
          if (audio && typeof audio.play === 'function') return audio.play(url);
          if (video && typeof video.playAudio === 'function') return video.playAudio(url);
          return false;
        },
        playAudio: function (url, durationMs) {
          // 注意两个后端第二参含义不同：
          //   Audio.play(path, startMs)      → 起始位置（毫秒）
          //   Video.playAudio(path, duration) → 时长（毫秒）
          // 之前把 durationMs 一并喂给 Audio.play，导致每首歌都从「总时长」处起播，
          // 瞬间 EOF 触发自动下一首 —— 表现为「播放不了音乐、一直跳歌」。
          if (audio && typeof audio.play === 'function') return audio.play(url, 0);
          if (video && typeof video.playAudio === 'function') return video.playAudio(url, durationMs);
          return false;
        },
        // 从指定位置起播（被打断后继续播放用）
        playAudioAt: function (url, startMs) {
          var pos = Math.max(0, Number(startMs) || 0);
          if (audio && typeof audio.play === 'function') return audio.play(url, pos);
          if (video && typeof video.playAudio === 'function') return video.playAudio(url, 0);
          return false;
        },
        pauseAudio: function () {
          if (audio && typeof audio.pause === 'function') return audio.pause();
          if (video && typeof video.pauseAudio === 'function') return video.pauseAudio();
        },
        resumeAudio: function () {
          if (audio && typeof audio.resume === 'function') return audio.resume();
          if (video && typeof video.resumeAudio === 'function') return video.resumeAudio();
        },
        stopAudio: function () {
          if (audio && typeof audio.stop === 'function') return audio.stop();
          if (video && typeof video.stopAudio === 'function') return video.stopAudio();
        },
        seekAudio: function (ms) {
          if (audio && typeof audio.seek === 'function') return audio.seek(ms);
          if (video && typeof video.seekAudio === 'function') return video.seekAudio(ms);
        },
        getAudioInfo: function () {
          if (audio && typeof audio.getState === 'function') return audio.getState();
          if (video && typeof video.getAudioInfo === 'function') return video.getAudioInfo();
          return null;
        },
        isAudioPlaying: function () {
          if (audio && typeof audio.getState === 'function') {
            var state = audio.getState();
            return !!(state && state.playing && !state.paused);
          }
          if (video && typeof video.isAudioPlaying === 'function') return video.isAudioPlaying();
          return false;
        },
        setAudioVolume: function (vol) {
          if (audio && typeof audio.setVolume === 'function') return audio.setVolume(vol);
          if (video && typeof video.setAudioVolume === 'function') return video.setAudioVolume(vol);
        },
        setAudioOutput: function (device) {
          if (audio && typeof audio.setAudioOutput === 'function') return audio.setAudioOutput(device);
          return false;
        },
        listAudioDevices: function () {
          if (audio && typeof audio.listAudioDevices === 'function') return audio.listAudioDevices();
          return [];
        },
        setPlaybackRate: function (rate) {
          if (video && typeof video.setPlaybackRate === 'function') return video.setPlaybackRate(rate);
          return false;
        },
        pollMediaKeys: function () {
          if (video && typeof video.pollMediaKeys === 'function') return video.pollMediaKeys();
          return [];
        }
      };
    },

    // 先下载到本地再播（嵌入式设备防抖动）：Fetch.downloadToFile → 轮询 → Audio.play(本地)
    // 失败自动降级为直连远程 URL。onProgress 可选 (pct) => void
    playWithCache(url, onProgress, onDone, startMs) {
      var self = this;
      var audio = this.$videoPlayer;
      if (!audio) return false;
      var startPos = Math.max(0, Number(startMs) || 0);
      if (!this.$Fetch || typeof this.$Fetch.downloadToFile !== 'function' || typeof audio.play !== 'function') {
        return false; // 无法缓存，调用方走直连
      }
      var tmpDir = '/tmp/loli/music-tmp';
      var ext = 'mp3';
      try {
        var u = String(url).split('?')[0].split('#')[0];
        var ei = u.lastIndexOf('.');
        if (ei > 0) { var e = u.substring(ei + 1).toLowerCase(); if (e.length >= 2 && e.length <= 5) ext = e; }
      } catch (e) {}
      var tmpFile = tmpDir + '/' + (this.nowPlaying.song_mid || 'tmp') + '.' + ext;
      try {
        var shell = this.$bridge && this.$bridge.Shell;
        if (shell && typeof shell.exec === 'function') shell.exec('mkdir -p "' + tmpDir + '"');
      } catch (e) {}
      if (typeof onProgress === 'function') onProgress(0);
      var handle = this.$Fetch.downloadToFile(url, tmpFile, { timeout: 120 });
      var timer = null;
      var finished = false;
      var finish = function (ok) {
        if (finished) return;
        finished = true;
        if (timer) clearInterval(timer);
        try { handle && handle.destroy(); } catch (e) {}
        if (ok) { if (startPos > 0 && typeof audio.playAudioAt === 'function') audio.playAudioAt(tmpFile, startPos); else audio.play(tmpFile, startPos); if (typeof onDone === 'function') onDone(tmpFile); }
        else { if (startPos > 0 && typeof audio.playAudioAt === 'function') audio.playAudioAt(url, startPos); else audio.play(url, startPos); if (typeof onDone === 'function') onDone(url); }
      };
      timer = setInterval(function () {
        try {
          var events = handle.poll ? (handle.poll() || []) : [];
          for (var i = 0; i < events.length; i++) {
            var evt = events[i];
            if (evt.type === 'progress') {
              var pct = evt.total > 0 ? Math.floor(evt.downloaded / evt.total * 100) : null;
              if (typeof onProgress === 'function') onProgress(pct);
            } else if (evt.type === 'done') { finish(true); return; }
            else if (evt.type === 'error') { finish(false); return; }
          }
          if (handle.isFinished && handle.isFinished()) { finish(true); return; }
        } catch (e) { finish(false); }
      }, 500);
      return true;
    },

    initBridge(externalBridge) {
      if (typeof this.logDesktopTrace === 'function') this.logDesktopTrace('music_initBridge_begin');
      try {
        var M = externalBridge;
        if (!M) { try { M = require('bridge'); } catch (e) {} }
        if (!M && typeof bridge !== 'undefined') M = bridge;

        if (M) {
          var actualM = M.default ? M.default : M;
          this.$bridge = actualM;
          this.$Fetch = actualM.Fetch || actualM;
          this.$Dbase = actualM.Datas || actualM.Dbase || actualM;
          // 先注册原生 Audio 引擎（ffmpeg→aplay/ALSA 独立管线），Video bridge 兜底
          this.$videoPlayer = this.createMusicAudioAdapter(
            actualM.Audio || M.Audio || null,
            actualM.Video || M.Video || null
          ) || actualM.Video || actualM;
          this._bridgeReady = true;
          if (typeof this.logDesktopTrace === 'function') this.logDesktopTrace('music_initBridge_ready', 'hasDbase=' + (!!this.$Dbase));
          if (typeof this.flushDesktopTraceBuffer === 'function') this.flushDesktopTraceBuffer();
          if (typeof this.logDesktopTrace === 'function') this.logDesktopTrace('music_restoreState_begin');
          this.restoreState();
          // 读真实系统音量（否则界面会一直显示初值 100%）
          if (typeof this.refreshSystemVolume === 'function') this.refreshSystemVolume();
          if (typeof this.logDesktopTrace === 'function') this.logDesktopTrace('music_restoreState_end');
        }
      } catch (e) {}
      if (typeof this.logDesktopTrace === 'function') this.logDesktopTrace('music_initBridge_finish');
    },

    restoreState() {
      if (!this.$Dbase) return;
      try {
        var queue = this.$Dbase.read('desktop_play_queue');
        if (queue && queue.length) {
          // 队列是持久化的：历史版本把取到的直链一起存了进来，换线路/换账号后这些
          // 直链必然失效（实测残留 117.50.76.17:7930 已死）。加载时统一清掉目录曲目
          // 的旧直链，强制下次按 song_mid 重新取链，避免一直播死链跳歌。
          var scrubbed = false;
          for (var qi = 0; qi < queue.length; qi++) {
            var qs = queue[qi];
            if (qs && qs.song_mid && !/^(direct_|local_)/.test(String(qs.song_mid)) && (qs.play_url || qs.audio_url)) {
              delete qs.play_url; delete qs.audio_url; scrubbed = true;
            }
          }
          this.playQueue = queue;
          if (scrubbed) { try { this.$Dbase.write('desktop_play_queue', queue); } catch (e) {} }
        }
        var bgSong = this.$Dbase.read('system_current_song');
        if (bgSong && bgSong.id) {
          var bgDurationMs = this.getSongDurationMs(bgSong);
          var parts = (bgSong.name || ' - ').split(' - ');
          this.nowPlaying = {
            ...bgSong,
            song_mid: bgSong.id, title: parts[0] || '',
            singer_text: parts.slice(1).join(' - ') || '',
            cover: bgSong.cover, duration: bgDurationMs,
            play_url: /^(direct_|local_)/.test(String(bgSong.id || '')) ? this.normalizeMusicUrl(bgSong.url) : '',
            quality: bgSong.quality || 'HQ',
            local_path: bgSong.localPath || '',
            sourceType: bgSong.sourceType || '',
            platform: bgSong.platform || '',
            is_local: !!bgSong.localPath
          };
          this.audioDuration = bgDurationMs;
          this.playQueueIdx = this.playQueue.findIndex(function(s) { return s.song_mid === bgSong.id; });

          if (this.$videoPlayer && this.$videoPlayer.isAudioPlaying()) {
            this.audioPlaying = true; this.audioPaused = false;
            this.startAudioInfoPolling();
          }
        }
      } catch(e) {}
    },

    syncStateToDbase() {
      if (!this.$Dbase) return;
      try {
        var sysSong = this.$Dbase.read('system_current_song');
        if (sysSong && sysSong.id && String(sysSong.id) !== String(this.nowPlaying.song_mid)) {
          // 另一处更改了系统当前歌曲，我们应该同步过来，而不是覆盖它
          // 但是如果是我们正在加载新歌（quality === 'loading'），说明是我们发起的切歌，暂不还原
          if (this.nowPlaying.quality !== 'loading') {
            if (typeof this.restoreState === 'function') {
              this.restoreState();
              return; // restoreState 中如果一切正常，后续再同步。为避免循环，这里先 return
            }
          }
        }

        var durationMs = this.normalizeDurationToMs(this.audioDuration);
        var nowPlaying = this.nowPlaying ? {
          ...this.nowPlaying,
          duration: this.normalizeDurationToMs(this.nowPlaying.duration)
        } : this.nowPlaying;
        var newState = {
          playing: this.audioPlaying, paused: this.audioPaused,
          position: this.audioPosition, duration: durationMs,
          mode: this.playMode, volume: this.audioVolume, speed: this.audioPlaybackRate,
          nowPlaying: nowPlaying
        };
        // position 每 500ms 都在变，不能整体进比较键，否则播放时每 tick 都要落盘一次。
        // 但正因如此，desktop_player_state 里的 position 会长期停在旧值——music.vue 等
        // 页面读它画进度条时就会一直不动（被误判成"没在播放"）。折中：播放中位置每推进
        // ≥2s 也落一次盘（能反映 seek），其余情况仍按状态键去重。
        var newStateKey = JSON.stringify([
          newState.playing, newState.paused, newState.duration,
          newState.mode, newState.volume, newState.speed, newState.nowPlaying
        ]);
        var posMoved = Math.abs((Number(newState.position) || 0) - (Number(this._lastSavedPosition) || 0));
        var posTick = !!newState.playing && !newState.paused && posMoved >= 2000;
        if (this._lastSavedStateStr === newStateKey && !posTick) return;
        this._lastSavedStateStr = newStateKey;
        this._lastSavedPosition = Number(newState.position) || 0;
        this.$Dbase.write('desktop_player_state', newState);
      } catch(e) {}
    },

    syncQueueToDbase() {
      if (!this.$Dbase) return;
      try {
        this.$Dbase.write('desktop_play_queue', this.playQueue || []);
      } catch (e) {}
    },

    resetQueueState() {
      this.playQueue = [];
      this.playQueueIdx = -1;
      this.skipCount = 0;
      this.showQueue = false;
      this.nowPlaying = {};
      this.audioPlaying = false;
      this.audioPaused = false;
      this.audioPosition = 0;
      this.audioDuration = 0;
      this.parsedLyrics = [];
      this.currentLyricIndex = 0;
      this.stopAudioInfoPolling();
      if (this.$videoPlayer) {
        try { this.$videoPlayer.stopAudio(); } catch (e) {}
      }
      if (this.$Dbase) {
        try { this.$Dbase.write('system_current_song', null); } catch (e) {}
      }
      this.syncQueueToDbase();
      this.syncStateToDbase();
    },

    clearQueue() {
      this.resetQueueState();
    },

    removeQueueItem(index) {
      if (typeof index !== 'number' || index < 0 || index >= this.playQueue.length) return;
      var removingCurrent = index === this.playQueueIdx;
      this.playQueue.splice(index, 1);
      if (!this.playQueue.length) {
        this.resetQueueState();
        return;
      }
      if (index < this.playQueueIdx) {
        this.playQueueIdx--;
      }
      this.syncQueueToDbase();
      if (removingCurrent) {
        if (this.playQueueIdx >= this.playQueue.length) this.playQueueIdx = this.playQueue.length - 1;
        if (this.playQueueIdx < 0) this.playQueueIdx = 0;
        this.fetchUrlAndPlay(this.playQueue[this.playQueueIdx]);
      } else {
        this.syncStateToDbase();
      }
    },

    handleMusicCommand(e) {
      var payload = null;
      if (e && e.data && e.data.action) {
        payload = e.data;
      } else if (e && e.action) {
        payload = e;
      }
      if (!payload || !payload.action) return;

      if (payload.action === 'play_song') {
        var song = payload.song;
        if (!song) return;
        var idx = this.playQueue.findIndex(function(item) { return item.song_mid === song.song_mid; });
        if (idx === -1) { this.playQueue.push(song); this.playQueueIdx = this.playQueue.length - 1; }
        else { this.playQueueIdx = idx; }
        if (this.$Dbase) this.$Dbase.write('desktop_play_queue', this.playQueue);
        this.skipCount = 0;
        this.fetchUrlAndPlay(song);
      }
      else if (payload.action === 'play_list') {
        if (!payload.list || !payload.list.length) return;
        this.playQueue = payload.list; this.playQueueIdx = 0; this.skipCount = 0;
        if (this.$Dbase) this.$Dbase.write('desktop_play_queue', this.playQueue);
        this.fetchUrlAndPlay(this.playQueue[0]);
      }
      else if (payload.action === 'play_list_at') {
        if (!payload.list || !payload.list.length) return;
        var startIndex = typeof payload.index === 'number' ? payload.index : 0;
        if (startIndex < 0) startIndex = 0;
        if (startIndex >= payload.list.length) startIndex = payload.list.length - 1;
        this.playQueue = payload.list;
        this.playQueueIdx = startIndex;
        this.skipCount = 0;
        if (this.$Dbase) this.$Dbase.write('desktop_play_queue', this.playQueue);
        this.fetchUrlAndPlay(this.playQueue[this.playQueueIdx]);
      }
      else if (payload.action === 'toggle') this.togglePlayPause();
      else if (payload.action === 'next') this.playNext();
      else if (payload.action === 'prev') this.playPrev();
      else if (payload.action === 'toggle_mode') this.togglePlayMode();
      else if (payload.action === 'vol_up') this.volUp();
      else if (payload.action === 'vol_down') this.volDown();
      // 音乐页已经把音量写进系统了，这里只做状态同步（绝对值，避免重复 +10）
      else if (payload.action === 'volume_set') {
        if (typeof payload.volume === 'number' && payload.volume >= 0) {
          this.audioVolume = Math.max(0, Math.min(1, payload.volume));
          this.syncStateToDbase();
        }
      }
      else if (payload.action === 'cycle_speed') this.cycleSpeed();
      else if (payload.action === 'clear_queue') this.clearQueue();
      else if (payload.action === 'remove_queue_item') this.removeQueueItem(payload.index);
      else if (payload.action === 'play_next') this.playNextInQueue(payload.song);
      else if (payload.action === 'add_queue') this.appendToQueue(payload.song);
    },

    // 下一首播放：插到当前曲目之后；已在队列则先摘出再插（当前播放中的歌忽略）
    playNextInQueue(song) {
      if (!song || !song.song_mid) return;
      var cur = this.playQueue[this.playQueueIdx];
      if (cur && cur.song_mid === song.song_mid) return;
      var idx = this.playQueue.findIndex(function(item) { return item.song_mid === song.song_mid; });
      if (idx > -1) {
        this.playQueue.splice(idx, 1);
        if (idx < this.playQueueIdx) this.playQueueIdx--;
      }
      var insertAt = this.playQueueIdx + 1;
      if (insertAt < 0) insertAt = 0;
      this.playQueue.splice(insertAt, 0, song);
      if (this.$Dbase) this.$Dbase.write('desktop_play_queue', this.playQueue);
      this.syncStateToDbase();
    },

    // 追加到队列末尾；已在队列则忽略
    appendToQueue(song) {
      if (!song || !song.song_mid) return;
      var idx = this.playQueue.findIndex(function(item) { return item.song_mid === song.song_mid; });
      if (idx > -1) return;
      this.playQueue.push(song);
      if (this.playQueueIdx < 0) this.playQueueIdx = 0;
      if (this.$Dbase) this.$Dbase.write('desktop_play_queue', this.playQueue);
      this.syncStateToDbase();
    },

    isNeteaseSong(song) {
      return !!(song && (song.sourceType === 'netease' || song.platform === 'netease'));
    },
    isLocalSong(song) {
      return !!(song && (song.local_path || song.localPath));
    },
    isDirectAudioSong(song) {
      if (!(song && (song.play_url || song.audio_url))) return false;
      // 有 song_mid 的目录曲目（QQ/网易等）随时可以重新取链。播放队列是持久化的，
      // 里面存的旧直链在换线路/换账号后必然失效（实测残留 117.50.76.17:7930 已死），
      // 若继续当直链用就会一直播死链并触发自动下一首。因此目录曲目一律走 API 重新取链，
      // 只有真正没有 song_mid 的纯直链才走直链分支。
      if (song.song_mid && !song.local_path && !song.localPath) return false;
      return true;
    },

    /**
     * 音乐直链归一化：服务端与历史队列会把 cache 直链写成别的节点
     * （api.loliyc.com / cdn-api.loliyc.com / 旧中转 IP 等），而本机固定走当前
     * MUSIC_API_URL；这些节点在设备上 DNS/证书不稳定、且缓存常常 404。
     * 只改写 /cache/music/ 路径的主机（不动 QQ/网易/番茄等外部 CDN），路径保持不变。
     */
    normalizeMusicUrl(url) {
      var u = String(url || '');
      if (!u) return u;
      var base = String(this.baseUrl || '').replace(/\/+$/, '');
      if (!base) return u;
      if (u.indexOf(base + '/') === 0) return u;
      var m = u.match(/^https?:\/\/[^\/]+(\/.*)$/);
      if (!m) return u;
      if (m[1].indexOf('/cache/music/') !== 0) return u;
      return base + m[1];
    },
    isFanqieAudioSong(song) {
      return !!(song && (song.sourceType === 'fanqie_audio' || song.platform === 'fanqie'));
    },

    _writeSystemSong(url) {
      if (!this.$Dbase || !this.nowPlaying) return;
      try {
        this.$Dbase.write('system_current_song', {
          id: this.nowPlaying.song_mid,
          name: this.nowPlaying.title + ' - ' + this.nowPlaying.singer_text,
          cover: this.nowPlaying.cover, url: url || this.nowPlaying.play_url || '',
          duration: this.normalizeDurationToMs(this.nowPlaying.duration),
          quality: this.nowPlaying.quality,
          localPath: this.nowPlaying.local_path || '',
          sourceType: this.nowPlaying.sourceType || '',
          platform: this.nowPlaying.platform || ''
        });
      } catch(e) {}
    },

    playLocalSong(song, mySeq) {
      if (!song) return;
      if (mySeq === undefined) {
        this._playSeq = (this._playSeq || 0) + 1;
        mySeq = this._playSeq;
      }
      var localPath = song.local_path || song.localPath || '';
      if (!localPath) return;
      if (song.song_mid) {
        if (this.isNeteaseSong(song)) this.fetchNeteaseLyric(song.song_mid, mySeq);
        else this.fetchLyric(song.song_mid, mySeq);
      } else {
        this.parsedLyrics = [];
        this.currentLyricIndex = 0;
      }
      var durationMs = this.getSongDurationMs(song);
      this.nowPlaying = {
        song_mid: song.song_mid || ('local_' + Date.now()),
        media_mid: song.media_mid || song.song_mid || '',
        title: song.title || '本地音乐',
        singer_text: song.singer_text || '本地文件',
        cover: song.cover || '',
        duration: durationMs,
        quality: 'local',
        play_url: localPath,
        local_path: localPath,
        sourceType: song.sourceType || song.platform || 'local',
        platform: song.platform || song.sourceType || 'local',
        is_local: true
      };
      this.audioPosition = 0;
      this.audioDuration = durationMs;
      this.audioPlaying = false;
      this._writeSystemSong(localPath); // ★ 立即写入系统状态，防止被 syncStateToDbase 的定时器回滚
      this.syncStateToDbase();
      if (this.$videoPlayer) try { this.$videoPlayer.stopAudio(); } catch (e) {}
      this.startAudioPlayback(localPath);
    },

    playDirectAudioSong(song, mySeq) {
      if (!song) return;
      if (mySeq === undefined) {
        this._playSeq = (this._playSeq || 0) + 1;
        mySeq = this._playSeq;
      }
      var url = this.normalizeMusicUrl(song.play_url || song.audio_url || '');
      if (!url) return;
      this.parsedLyrics = [];
      this.currentLyricIndex = 0;
      var durationMs = this.getSongDurationMs(song);
      this.nowPlaying = {
        song_mid: song.song_mid || ('direct_' + Date.now()),
        media_mid: song.media_mid || song.song_mid || '',
        title: song.title || '音频播放',
        singer_text: song.singer_text || '',
        cover: song.cover || '',
        duration: durationMs,
        quality: song.quality || 'audio',
        play_url: url,
        local_path: '',
        sourceType: song.sourceType || 'direct_audio',
        platform: song.platform || song.sourceType || 'direct_audio',
        is_local: false,
        book_id: song.book_id || '',
        chapter_idx: song.chapter_idx,
        chapter_title: song.chapter_title || ''
      };
      this.audioPosition = 0;
      this.audioDuration = durationMs;
      this.audioPlaying = false;
      this._writeSystemSong(url);
      this.syncStateToDbase();
      if (this.$videoPlayer) try { this.$videoPlayer.stopAudio(); } catch (e) {}
      this.startAudioPlayback(url);
    },

    fetchFanqieAudioAndPlay(song, mySeq) {
      if (!song) return;
      if (!this.$Fetch) {
        this.initBridge();
        if (!this.$Fetch) {
          this.nowPlaying = { title: song.title || '播放失败', singer_text: '网络模块不可用', quality: 'error' };
          return;
        }
      }
      if (mySeq === undefined) {
        this._playSeq = (this._playSeq || 0) + 1;
        mySeq = this._playSeq;
      }
      this.parsedLyrics = [];
      this.currentLyricIndex = 0;
      var durationMs = this.getSongDurationMs(song);
      this.nowPlaying = {
        song_mid: song.song_mid || ('fanqie_' + Date.now()),
        media_mid: song.media_mid || song.song_mid || '',
        title: song.title || '听书加载中...',
        singer_text: song.singer_text || '番茄听书',
        cover: song.cover || '',
        duration: durationMs,
        quality: 'loading',
        play_url: '',
        local_path: '',
        sourceType: 'fanqie_audio',
        platform: 'fanqie',
        is_local: false,
        book_id: song.book_id || '',
        chapter_idx: song.chapter_idx,
        chapter_title: song.chapter_title || ''
      };
      this.audioPosition = 0;
      this.audioDuration = durationMs;
      this.audioPlaying = false;
      this._writeSystemSong();
      this.syncStateToDbase();
      if (this.$videoPlayer) try { this.$videoPlayer.stopAudio(); } catch (e) {}

      var self = this;
      var toneId = song.tone_id === undefined || song.tone_id === null ? 0 : song.tone_id;
      var itemId = song.audio_item_id || song.item_id || song.song_mid || '';
      var url = FANQIE_API_URL.replace(/\/+$/, '') + '/api/audio?item_id=' + encodeURIComponent(String(itemId)) + '&tone_id=' + encodeURIComponent(String(toneId));
      this.$Fetch.fetch(url, { method: 'GET', timeout: 20 }).then(function(res) {
        if (self._playSeq !== mySeq) return;
        if (!res.ok) return self.doSkip(song);
        var data = JSON.parse(self.resText(res));
        if ((data.code !== 200 && data.code !== 1) || !data.data || !data.data.audio_url) return self.doSkip(song);
        self.nowPlaying.quality = 'audiobook';
        self.nowPlaying.play_url = data.data.audio_url;
        self.skipCount = 0;
        self.startAudioPlayback(data.data.audio_url);
      }).catch(function() {
        if (self._playSeq !== mySeq) return;
        self.doSkip(song);
      });
    },

    fetchUrlAndPlay(song) {
      if (!song) return;
      if (this.isLocalSong(song)) {
        this.playLocalSong(song);
        return;
      }
      if (this.isDirectAudioSong(song)) {
        this.playDirectAudioSong(song);
        return;
      }
      if (this.isFanqieAudioSong(song)) {
        this.fetchFanqieAudioAndPlay(song);
        return;
      }
      if (!song.song_mid) return;
      if (this.isNeteaseSong(song)) {
        this.fetchNeteaseUrlAndPlay(song);
        return;
      }
      if (!this.$Fetch) {
        this.initBridge();
        if (!this.$Fetch) {
          this.nowPlaying = { title: song.title || '播放失败', singer_text: '网络模块不可用', quality: 'error' };
          return;
        }
      }

      // ★ 关键修复：递增序列号，标记当前这次播放
      this._playSeq = (this._playSeq || 0) + 1;
      var mySeq = this._playSeq;

      this.fetchLyric(song.song_mid, mySeq);
      var durationMs = this.getSongDurationMs(song);
      this.nowPlaying = {
        song_mid: song.song_mid, media_mid: song.media_mid || song.song_mid,
        title: song.title || '加载中...', singer_text: song.singer_text || '...',
        cover: song.cover, duration: durationMs, quality: 'loading', play_url: ''
      };
      this.audioPosition = 0; this.audioDuration = durationMs;
      this.audioPlaying = false;
      // ★ 立即清空旧歌词，防止显示上一首的歌词
      this.parsedLyrics = [];
      this.currentLyricIndex = 0;
      this._writeSystemSong(); // ★ 立即写入系统状态，防止定时器回滚
      this.syncStateToDbase();
      if (this.$videoPlayer) try { this.$videoPlayer.stopAudio(); } catch (e) {}

      var creds = null;
      if (this.$Dbase) try { creds = this.$Dbase.read('qqmusic_credentials'); } catch(e) {}
      var qualities = creds ? ["F000|flac", "M800|mp3", "M500|mp3", "C400|m4a"] : ["M800|mp3", "M500|mp3", "C400|m4a"];
      var body = { song_mid: song.song_mid, media_mid: song.media_mid || '', qualities: qualities };
      if (creds) Object.assign(body, creds);

      var self = this;
      this.$Fetch.fetch(this.baseUrl + '/music/song/url/multi', {
        method: 'POST', timeout: 12, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body)
      }).then(function(res) {
        // ★ 检查序列号：如果已经切歌了，丢弃这个过期的回调
        if (self._playSeq !== mySeq) return;
        if (!res.ok) return self.playSongFallback(song, 0, mySeq);
        var data = JSON.parse(self.resText(res));
        if (data.code !== 1 || !data.data || !data.data.urls) return self.playSongFallback(song, 0, mySeq);
        var found = data.data.urls.find(function(u) { return u.has_url && u.play_url; });
        if (found) {
          var qMap = { 'F000|flac': 'flac', 'M800|mp3': '320', 'M500|mp3': '128', 'C400|m4a': 'm4a' };
          self.nowPlaying.quality = qMap[found.quality] || '128';
          found.play_url = self.normalizeMusicUrl(found.play_url);
          self.nowPlaying.play_url = found.play_url;
          self.skipCount = 0;
          self.startAudioPlayback(found.play_url);
        } else { self.playSongFallback(song, 0, mySeq); }
      }).catch(function() {
        if (self._playSeq !== mySeq) return;
        self.playSongFallback(song, 0, mySeq);
      });
    },

    async fetchNeteaseUrlAndPlay(song, mySeq) {
      if (!song || !song.song_mid) return;
      if (!this.$Fetch) {
        this.initBridge();
        if (!this.$Fetch) {
          this.nowPlaying = { title: song.title || '播放失败', singer_text: '网络模块不可用', quality: 'error' };
          return;
        }
      }

      if (mySeq === undefined) {
        this._playSeq = (this._playSeq || 0) + 1;
        mySeq = this._playSeq;
      }

      this.fetchNeteaseLyric(song.song_mid, mySeq);
      var durationMs = this.getSongDurationMs(song);
      this.nowPlaying = {
        song_mid: song.song_mid,
        media_mid: song.media_mid || song.song_mid,
        title: song.title || '加载中...',
        singer_text: song.singer_text || '...',
        cover: song.cover,
        duration: durationMs,
        quality: 'loading',
        play_url: '',
        sourceType: 'netease',
        platform: 'netease'
      };
      this.audioPosition = 0;
      this.audioDuration = durationMs;
      this.audioPlaying = false;
      this.parsedLyrics = [];
      this.currentLyricIndex = 0;
      this._writeSystemSong(); // ★ 立即写入系统状态，防止定时器回滚
      this.syncStateToDbase();
      if (this.$videoPlayer) try { this.$videoPlayer.stopAudio(); } catch (e) {}

      try {
        var preferredQuality = 5;
        if (this.$Dbase) {
          try {
            var q = this.$Dbase.read('wyyyy_netease_quality');
            if (typeof q === 'number') preferredQuality = q;
          } catch (e) {}
        }
        var info = await getNeteaseSongUrlInfo(this.$Fetch, this.$Dbase, song.song_mid, preferredQuality);
        if (this._playSeq !== mySeq) return;
        if (info && info.url) {
          this.nowPlaying.quality = info.quality || 'lossless';
          this.nowPlaying.play_url = info.url;
          this.skipCount = 0;
          this.startAudioPlayback(info.url);
          return;
        }
      } catch (e) {}
      if (this._playSeq !== mySeq) return;
      this.doSkip(song);
    },

    playSongFallback(song, levelIdx, mySeq) {
      // ★ 检查序列号
      if (mySeq !== undefined && this._playSeq !== mySeq) return;

      var creds = null;
      if (this.$Dbase) try { creds = this.$Dbase.read('qqmusic_credentials'); } catch(e) {}
      var levels = creds ? ['flac', '320', '128', 'm4a'] : ['320', '128', 'm4a'];
      if (levelIdx >= levels.length) return this.doSkip(song);
      var q = levels[levelIdx];
      var body = { song_mid: song.song_mid, media_mid: song.media_mid || '', quality: q };
      if (creds) Object.assign(body, creds);
      var self = this;
      var currentSeq = this._playSeq;
      this.$Fetch.fetch(this.baseUrl + '/music/song/url', {
        method: 'POST', timeout: 10, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body)
      }).then(function(res) {
        if (self._playSeq !== currentSeq) return;
        if (res.ok) {
          var data = JSON.parse(self.resText(res));
          if (data.code === 1 && data.data && data.data.has_url && data.data.play_url) {
            data.data.play_url = self.normalizeMusicUrl(data.data.play_url);
            self.nowPlaying.quality = q; self.nowPlaying.play_url = data.data.play_url;
            self.skipCount = 0;
            self.startAudioPlayback(data.data.play_url); return;
          }
        }
        self.playSongFallback(song, levelIdx + 1, currentSeq);
      }).catch(function() {
        if (self._playSeq !== currentSeq) return;
        self.playSongFallback(song, levelIdx + 1, currentSeq);
      });
    },

    doSkip(song) {
      this.skipCount++;
      if (this.skipCount >= this.playQueue.length) {
        this.nowPlaying.quality = 'error'; this.skipCount = 0; this.syncStateToDbase(); return;
      }
      // ★ 不设置 nowPlaying.quality = 'error'，直接跳下一首
      // 这样 nowPlaying 的封面/标题会被下一首的 fetchUrlAndPlay 正确覆盖
      var self = this;
      setTimeout(function() { self.handleAutoNext(); }, 300);
    },

    startAudioPlayback(url, startMs) {
      if (!this.$videoPlayer) {
        if (this.$bridge && this.$bridge.Video) this.$videoPlayer = this.$bridge.Video;
        if (!this.$videoPlayer) return;
      }
      var startPos = Math.max(0, Number(startMs) || 0);
      var durationMs = this.normalizeDurationToMs(this.nowPlaying.duration);
      if (durationMs > 0) this.nowPlaying.duration = durationMs;
      var self = this;
      var markPlayed = function (playUrl) {
        self.audioPlaying = true; self.audioPaused = false;
        self.audioPosition = startPos;
        self._resumePosition = 0;
        self.audioDuration = durationMs || self.nowPlaying.duration || 0;
        if (self.$Dbase) {
          try {
            self.$Dbase.write('system_current_song', {
              id: self.nowPlaying.song_mid,
              name: self.nowPlaying.title + ' - ' + self.nowPlaying.singer_text,
              cover: self.nowPlaying.cover, url: playUrl, duration: self.normalizeDurationToMs(self.nowPlaying.duration),
              quality: self.nowPlaying.quality,
              localPath: self.nowPlaying.local_path || '',
              sourceType: self.nowPlaying.sourceType || '',
              platform: self.nowPlaying.platform || ''
            });
          } catch(e) {}
        }
        self.startAudioInfoPolling();
      };
      // 独立音频引擎 + 远程 URL：先下载到 /tmp 再播，避免 CDN 直连卡顿/爆音；失败自动降级直连
      var isRemote = /^https?:\/\//i.test(String(url || ''));
      if (isRemote && this.$videoPlayer && this.$videoPlayer.__audioBackend && this.$Fetch &&
          typeof this.$Fetch.downloadToFile === 'function') {
        var cached = this.playWithCache(url, null, markPlayed, startPos);
        if (cached) return;
      }
      var ok = startPos > 0 && typeof this.$videoPlayer.playAudioAt === 'function'
        ? this.$videoPlayer.playAudioAt(url, startPos)
        : this.$videoPlayer.playAudio(url, durationMs);
      if (ok) { markPlayed(url); }
    },

    // 引擎已经死了（输出设备断开/进程被杀）之后继续播放：
    // 用记住的位置重新起播，而不是从头开始。
    resumeFromPosition(pos) {
      var np = this.nowPlaying || {};
      var startMs = Math.max(0, Number(pos) || 0);
      var base = String(this.baseUrl || '');
      var stored = this.normalizeMusicUrl(String(np.play_url || ''));
      var isCatalog = !!np.song_mid && !/^(direct_|local_)/.test(String(np.song_mid));
      var usable = !!stored && (!isCatalog || !base || stored.indexOf(base) === 0);
      this.audioPaused = false;
      if (usable) {
        this.startAudioPlayback(stored, startMs);
        return true;
      }
      // 直链失效（换线路/换账号的旧链接）：按 song_mid 重新取链，位置会退化成从头
      this.audioPaused = false;
      this.fetchUrlAndPlay({
        song_mid: np.song_mid, media_mid: np.media_mid, title: np.title,
        singer_text: np.singer_text, cover: np.cover, duration: np.duration,
        local_path: np.local_path, sourceType: np.sourceType, platform: np.platform
      });
      return true;
    },

    startAudioInfoPolling() {
      this.stopAudioInfoPolling();
      var lastPosition = 0; var lastPlayingState = true;
      var self = this;
      this.audioInfoTimer = setInterval(function() {
        if (!self.$videoPlayer) return;

        // ── 蓝牙耳机 / 线控 媒体按键消费 ──
        try {
          var keys = self.$videoPlayer.pollMediaKeys();
          if (keys && keys.length) {
            for (var ki = 0; ki < keys.length; ki++) {
              var act = keys[ki].action;
              if (act === 'toggle') self.togglePlayPause();
              else if (act === 'next') self.playNext();
              else if (act === 'prev') self.playPrev();
            }
          }
        } catch (e) {}

        var info = null; var isPlaying = false;
        try { info = self.$videoPlayer.getAudioInfo(); isPlaying = self.$videoPlayer.isAudioPlaying(); } catch (e) { return; }
        if (info) {
          self.audioPosition = info.position || 0;
          if (info.duration && info.duration > 0) self.audioDuration = self.normalizeDurationToMs(info.duration);
          if (self.parsedLyrics.length > 0 && self.audioPosition > 0) {
            var idx = -1;
            for (var li = 0; li < self.parsedLyrics.length; li++) {
              if (self.parsedLyrics[li].time > self.audioPosition) { idx = li - 1; break; }
            }
            if (idx === -1) idx = self.parsedLyrics.length - 1;
            if (idx < 0) idx = 0;
            self.currentLyricIndex = idx;
          }
        }
        if (isPlaying) {
          self.audioPlaying = true; self.audioPaused = false;
          if (self.audioPosition > 0) lastPosition = self.audioPosition;
          lastPlayingState = true;
        } else {
          if (!self.audioPaused && (self.audioPlaying || lastPlayingState)) {
            // 引擎停了，要分清两种：
            //   · 真的播完（原生 getState().ended，或位置已经贴到结尾）→ 下一首
            //   · 中途被打断（蓝牙断开/耳机拔掉/解码失败）→ 暂停在原地，别切歌
            // 旧后端（Video）没有 ended 字段，只能沿用「位置过 10s 就当播完」的老启发式。
            var hasEndedFlag = !!(info && typeof info.ended === 'boolean');
            var shouldAutoNext = false;
            if (hasEndedFlag) {
              if (info.ended) shouldAutoNext = true;
            } else if (lastPlayingState && lastPosition > 10000) {
              shouldAutoNext = true;
            }
            if (self.audioPosition <= 500 && lastPosition > 3000) shouldAutoNext = true;
            if (self.audioDuration > 0 && self.audioPosition > 0) {
              var durationMs = self.normalizeDurationToMs(self.audioDuration);
              if (self.audioPosition >= durationMs - 2000) shouldAutoNext = true;
            }

            if (shouldAutoNext) {
              self.audioPlaying = false; lastPosition = 0; lastPlayingState = false;
              self._resumePosition = 0;
              self.stopAudioInfoPolling(); self.handleAutoNext();
            } else {
              // 被打断：保留当前歌曲与进度，转成「暂停」，等用户（或设备回来）继续
              self.audioPlaying = false; lastPlayingState = false;
              self.audioPaused = true;
              self._resumePosition = lastPosition || self.audioPosition || 0;
              self.stopAudioInfoPolling();
              self.syncStateToDbase();
              if (typeof self.showToast === 'function') self.showToast('音频输出已断开，已暂停');
            }
          }
        }
        // ── 系统音量回读（同步方向必须双向）──
        // 音量可能被状态栏 / 音量键 / 设置页改掉，桌面引擎必须定期回读，
        // 否则 this.audioVolume 会一直停在初始值，desktop_player_state.volume 也永远不更新。
        // Audio.getSystemVolume() 在原生侧只读缓存（后台线程每 3s 刷），所以这里 2s 一次很廉价；
        // 值变了本 tick 末尾的 syncStateToDbase() 会落盘。
        if ((self._volPollTick = (self._volPollTick || 0) + 1) >= 4) {
          self._volPollTick = 0;
          if (typeof self.refreshSystemVolume === 'function') self.refreshSystemVolume();
        }

        self.syncStateToDbase();
      }, 500);
    },

    stopAudioInfoPolling() {
      if (this.audioInfoTimer) { clearInterval(this.audioInfoTimer); this.audioInfoTimer = null; }
    },

    togglePlayPause() {
      if (!this.$videoPlayer) return;
      if (this.audioPaused) {
        // 暂停可能是两种情况：引擎还活着（正常暂停 → resume），
        // 或者引擎已经死了（输出设备断开等被打断 → 按记住的位置重新起播）。
        var st = null;
        try { st = this.$videoPlayer.getAudioInfo(); } catch (e) {}
        var engineAlive = !!(st && (st.playing || st.paused));
        if (engineAlive) {
          this.$videoPlayer.resumeAudio(); this.audioPaused = false; this.audioPlaying = true;
          this.startAudioInfoPolling();
          return;
        }
        var pos = this._resumePosition || (st && st.position) || 0;
        this.resumeFromPosition(pos);
        return;
      }
      if (this.audioPlaying) {
        this.$videoPlayer.pauseAudio(); this.audioPaused = true; this.audioPlaying = false;
        this.syncStateToDbase();
      } else if (this.nowPlaying.play_url || this.nowPlaying.song_mid) {
        var np = this.nowPlaying;
        var stored = String(np.play_url || '');
        var base = String(this.baseUrl || '');
        var isCatalog = !!np.song_mid && !/^(direct_|local_)/.test(String(np.song_mid));
        // 队列里的直链是持久化的历史值，换线路/换账号后可能已失效：目录曲目按 song_mid 重新取链
        if (isCatalog && base && stored.indexOf(base) !== 0) {
          this.fetchUrlAndPlay({
            song_mid: np.song_mid, media_mid: np.media_mid, title: np.title,
            singer_text: np.singer_text, cover: np.cover, duration: np.duration
          });
        } else {
          this.startAudioPlayback(this.normalizeMusicUrl(stored));
        }
      }
    },
    playPrev() {
      if (!this.playQueue.length) return; this.skipCount = 0;
      if (this.playMode === 2) this.playQueueIdx = Math.floor(Math.random() * this.playQueue.length);
      else this.playQueueIdx = (this.playQueueIdx - 1 + this.playQueue.length) % this.playQueue.length;
      this.fetchUrlAndPlay(this.playQueue[this.playQueueIdx]);
    },
    playNext() {
      if (!this.playQueue.length) return;
      if (this.playMode === 2) this.playQueueIdx = Math.floor(Math.random() * this.playQueue.length);
      else this.playQueueIdx = (this.playQueueIdx + 1) % this.playQueue.length;
      this.fetchUrlAndPlay(this.playQueue[this.playQueueIdx]);
    },
    handleAutoNext() {
      if (!this.playQueue.length) return;
      if (this.playMode === 1) this.fetchUrlAndPlay(this.playQueue[this.playQueueIdx]);
      else this.playNext();
    },
    jumpToQueue(idx) {
      this.playQueueIdx = idx; this.skipCount = 0;
      this.fetchUrlAndPlay(this.playQueue[idx]);
    },
    togglePlayMode() { this.playMode = (this.playMode + 1) % 3; this.syncStateToDbase(); },

    // ── 音量：读写真正的系统音量 ─────────────────────────────────
    // 具体实现见 res/system-volume.js：优先自家 bridge 的
    // Audio.getSystemVolume/setSystemVolume（jsapi/src_cvi/Audio/Audio.cpp，
    // 与厂商 HAL 同源：sysconfig 的 spk/ahs/dhs/bt_volume + 101 项曲线写 mixer），
    // 其次宿主 volume 模块。这样界面显示的就是真实系统音量，不再是初值恒为
    // 1.0 的假 100%。
    refreshSystemVolume() {
      var r = readSystemVolume(this.$bridge);
      if (r.ok) {
        this.audioVolume = r.volume / 100;
        if (!this._volLogged) {
          this._volLogged = true;
          console.log('[music] 系统音量 device=' + (r.device || '?') + ' source=' + r.source +
                      ' volume=' + r.volume + '%');
        }
        return true;
      }
      if (!this._volLogged) {
        this._volLogged = true;
        console.log('[music] 系统音量不可读（bridge 无 getSystemVolume，宿主无 volume 模块）');
      }
      return false;
    },
    stepSystemVolume(delta) {
      var cur = Math.round((this.audioVolume || 0) * 100);
      var next = Math.max(0, Math.min(100, cur + delta));
      var ok = writeSystemVolume(this.$bridge, next);
      if (ok) { this.audioVolume = next / 100; this.syncStateToDbase(); }
      return ok;
    },
    volUp() { this.stepSystemVolume(10); },
    volDown() { this.stepSystemVolume(-10); },
    cycleSpeed() {
      var speeds = [1.0, 1.25, 1.5, 2.0, 0.75];
      var idx = speeds.indexOf(this.audioPlaybackRate);
      var next = speeds[(idx + 1) % speeds.length];
      this.audioPlaybackRate = next;
      if (this.$videoPlayer) this.$videoPlayer.setPlaybackRate(next);
      this.syncStateToDbase();
    },

    // ★ 修复：歌词请求带序列号，回调时校验
    fetchLyric(song_mid, seq) {
      this.parsedLyrics = [];
      this.currentLyricIndex = 0;
      if (!this.$Fetch || !song_mid) return;
      var self = this;
      var mySeq = seq !== undefined ? seq : this._playSeq;
      var currentSong = this.nowPlaying || {};
      if (currentSong.sourceType === 'netease' || currentSong.platform === 'netease') {
        getNeteaseLyric(this.$Fetch, this.$Dbase, song_mid).then(function(lyric) {
          if (self._playSeq !== mySeq) return;
          if (lyric) self.parseLrc(lyric);
        }).catch(function() {});
        return;
      }
      this.$Fetch.fetch(this.baseUrl + '/music/lyric/' + song_mid, { method: 'GET', timeout: 5 })
        .then(function(res) {
          // ★ 核心：如果已经切歌了，丢弃这个过期的歌词
          if (self._playSeq !== mySeq) return;
          if (res.ok) {
            var data = JSON.parse(self.resText(res));
            if (data.code === 1 && data.data && data.data.lyric) {
              self.parseLrc(data.data.lyric);
            }
          }
        }).catch(function() {});
    },

    async fetchNeteaseLyric(song_mid, seq) {
      this.parsedLyrics = [];
      this.currentLyricIndex = 0;
      if (!song_mid) return;
      var mySeq = seq !== undefined ? seq : this._playSeq;
      try {
        var lyric = await getNeteaseLyric(this.$Fetch, this.$Dbase, song_mid);
        if (this._playSeq !== mySeq) return;
        if (lyric) {
          this.parseLrc(lyric);
        }
      } catch (e) {}
    },

    parseLrc(lrcStr) {
      try {
        if (lrcStr.indexOf('[') === -1 && lrcStr.length > 50) {
          lrcStr = decodeURIComponent(escape(atob(lrcStr)));
        }
      } catch(e) {}
      var lines = lrcStr.split('\n');
      var result = [];
      for (var i = 0; i < lines.length; i++) {
        var line = lines[i];
        if (/^\[(?:ti|ar|al|by|offset|id|hash):/i.test(line.trim())) continue;
        var regex = /\[(\d{2,}):(\d{2})(?:\.(\d{1,3}))?\]/g;
        var match;
        var times = [];
        while ((match = regex.exec(line)) !== null) {
          var m = parseInt(match[1]);
          var s = parseInt(match[2]);
          var msStr = match[3] ? match[3] : '0';
          msStr = (msStr + '000').substring(0, 3);
          times.push(m * 60000 + s * 1000 + parseInt(msStr));
        }
        var text = line.replace(/\[\d{2,}:\d{2}(?:\.\d{1,3})?\]/g, '').trim();
        if (times.length > 0) {
          for (var t = 0; t < times.length; t++) {
            result.push({ time: times[t], text: text || '♪' });
          }
        }
      }
      result.sort(function(a, b) { return a.time - b.time; });
      this.parsedLyrics = result;
    }
  }
}

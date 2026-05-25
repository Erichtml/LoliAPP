<template>
  <div class="app">
    <div class="side-rail">
      <div class="rail-btn" @click="handleBack">
        <text class="rail-btn-txt">返</text>
      </div>
      <div class="rail-btn rail-btn-mid" @click="goSearch">
        <text class="rail-btn-txt">搜</text>
      </div>
      <div class="rail-btn" @click="openPlayerEntry">
        <text class="rail-btn-txt">播</text>
      </div>
    </div>

    <div class="main-shell">
      <div class="top-bar">
        <div class="top-tabs">
          <div class="top-tab" :class="{ 'top-tab-active': activeTopTab === 'mine' }" @click="goMine">
            <text class="top-tab-txt" :class="{ 'top-tab-txt-active': activeTopTab === 'mine' }">我的</text>
          </div>
          <div class="top-tab" :class="{ 'top-tab-active': activeTopTab === 'daily' }" @click="goDaily">
            <text class="top-tab-txt" :class="{ 'top-tab-txt-active': activeTopTab === 'daily' }">每日推荐</text>
          </div>
          <div class="top-tab" :class="{ 'top-tab-active': activeTopTab === 'rank' }" @click="goRank">
            <text class="top-tab-txt" :class="{ 'top-tab-txt-active': activeTopTab === 'rank' }">热榜</text>
          </div>
        </div>

        <div class="top-right">
          <scroller v-if="activeTopTab === 'rank'" class="rank-strip" scroll-direction="horizontal" show-scrollbar="false">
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
          <div v-else class="top-title-area">
            <text class="content-title">{{ contentTitle }}</text>
            <div class="head-actions">
              <template v-if="tab === 'mine_downloads'">
                <div v-if="activeDownloadCount > 0" class="head-action head-action-muted" @click="pauseAllDownloads">
                  <text class="head-action-txt">暂停</text>
                </div>
                <div v-if="pausedDownloadCount > 0" class="head-action" @click="resumeAllDownloads">
                  <text class="head-action-txt">继续</text>
                </div>
                <div class="head-action head-action-muted" @click="openDownloadSettings">
                  <text class="head-action-txt">设置</text>
                </div>
                <div v-if="failedDownloadCount > 0" class="head-action head-action-alt" @click="retryFailedDownloadTasks">
                  <text class="head-action-txt">重试失败</text>
                </div>
                <div v-if="completedDownloadCount > 0" class="head-action head-action-muted" @click="clearCompletedDownloadTasks">
                  <text class="head-action-txt">清已完成</text>
                </div>
              </template>
              <div v-if="tab === 'playlist_detail' && playlistSongs.length > 0 && !batchSelectMode" class="head-action" @click="playAllPlaylist">
                <text class="head-action-txt">全部播放</text>
              </div>
              <div v-if="tab !== 'mine_downloads' && canBatchOperate" class="head-action head-action-muted" @click="openDownloadSettings">
                <text class="head-action-txt">设置</text>
              </div>
              <div v-if="canBatchOperate && !batchSelectMode" class="head-action head-action-alt" @click="enterBatchSelectMode">
                <text class="head-action-txt">批量</text>
              </div>
              <template v-else-if="canBatchOperate && batchSelectMode">
                <div class="head-action head-action-muted" @click="toggleSelectAllSongs">
                  <text class="head-action-txt">{{ allDisplaySongsSelected ? '清空' : '全选' }}</text>
                </div>
                <div class="head-action" @click="batchPlaySelected">
                  <text class="head-action-txt">播放{{ selectedSongCount ? '(' + selectedSongCount + ')' : '' }}</text>
                </div>
                <div class="head-action head-action-muted" @click="batchAppendSelected">
                  <text class="head-action-txt">加入列表</text>
                </div>
                <div class="head-action" @click="startBatchDownload">
                  <text class="head-action-txt">{{ batchDownloadRunning ? '下载中' : ('下载' + (selectedSongCount ? '(' + selectedSongCount + ')' : '')) }}</text>
                </div>
                <div class="head-action head-action-muted" @click="exitBatchSelectMode">
                  <text class="head-action-txt">取消</text>
                </div>
              </template>
            </div>
          </div>
        </div>
      </div>

      <scroller class="content-scroll">
        <div v-if="tab === 'mine'" class="mine-row">
          <div
            v-for="card in mineCards"
            :key="card.key"
            class="mine-card"
            @click="onMineCardClick(card.key)"
          >
            <div class="mine-card-top">
              <text class="mine-card-title">{{ card.title }}</text>
              <div class="mine-card-dot" :style="{ backgroundColor: card.color }"></div>
            </div>
            <text class="mine-card-main">{{ card.main }}</text>
            <text class="mine-card-sub">{{ card.sub }}</text>
          </div>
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
                  <text class="playlist-sub">{{ pl.creator || 'QQ音乐' }}</text>
                </div>
              </div>
            </div>
            <div v-if="row.length <= 2" class="content-cell content-cell-empty"></div>
            <div v-if="row.length <= 1" class="content-cell content-cell-empty"></div>
          </div>
        </div>

        <div v-else-if="tab === 'mine_downloads'" class="downloads-wrap">
          <div class="download-summary-card">
            <text class="download-summary-title">{{ downloadSummaryText }}</text>
            <text class="download-summary-sub">进行中 {{ activeDownloadCount }} · 失败 {{ failedDownloadCount }} · 完成 {{ completedDownloadCount }}</text>
            <div v-if="downloadTaskCount > 0" class="progress-block progress-block-summary">
              <div class="progress-track">
                <div class="progress-fill progress-fill-summary" :style="{ width: overallDownloadProgress + '%' }"></div>
              </div>
              <text class="progress-label">{{ overallDownloadProgressText }}</text>
            </div>
            <text class="download-summary-sub">自动退出多选：{{ batchAutoExit ? '开启' : '关闭' }}</text>
          </div>

          <div v-if="downloadTaskList.length === 0" class="empty empty-downloads">
            <text class="empty-txt">还没有下载任务</text>
            <text class="empty-sub">单首下载和批量下载都会出现在这里</text>
          </div>

          <template v-else>
            <div v-for="task in downloadTaskList" :key="task.id" class="download-task-card">
              <image class="download-task-cover" :src="task.cover" mode="aspectFill"></image>
              <div class="download-task-main">
                <text class="download-task-title">{{ task.title || '未命名歌曲' }}</text>
                <text class="download-task-sub">{{ task.singer_text || '未知歌手' }}{{ task.quality ? ' · ' + task.quality.toUpperCase() : '' }}</text>
                <text class="download-task-status" :style="{ color: getDownloadTaskStatusColor(task) }">{{ formatDownloadTaskStatus(task) }}</text>
                <div class="progress-block">
                  <div class="progress-track">
                    <div class="progress-fill" :class="getDownloadTaskProgressClass(task)" :style="{ width: getDownloadTaskProgress(task) + '%' }"></div>
                  </div>
                  <text class="progress-label">{{ getDownloadTaskProgressLabel(task) }}</text>
                </div>
                <text v-if="task.dest" class="download-task-path">{{ task.dest }}</text>
                <text v-else-if="task.error" class="download-task-path download-task-path-error">{{ task.error }}</text>
                <text v-else-if="task.progress_text" class="download-task-path">{{ task.progress_text }}</text>
              </div>
              <div class="download-task-actions">
                <div v-if="task.status === 'failed'" class="download-mini-btn download-mini-btn-primary" @click="retryDownloadTask(task.id)">
                  <text class="download-mini-btn-txt">重试</text>
                </div>
                <div v-if="task.status !== 'downloading'" class="download-mini-btn" @click="removeDownloadTask(task.id)">
                  <text class="download-mini-btn-txt">删除</text>
                </div>
              </div>
            </div>
          </template>
        </div>

        <div v-else-if="displaySongs.length > 0">
          <div v-if="batchSelectMode || batchDownloadRunning" class="batch-bar">
            <text class="batch-bar-title">{{ batchBarText }}</text>
            <text class="batch-bar-sub">音质 {{ batchDownloadQualityLabel }} · 逐首下载</text>
          </div>
          <div v-for="(row, ri) in songRows" :key="'sr' + ri" class="content-row">
            <div
              v-for="(s, ci) in row"
              :key="'sc' + ci"
              class="content-cell"
            >
              <div class="song-card-wrap">
                <div
                  class="song-card"
                  :class="{ 'song-card-active': nowPlaying.song_mid === s.song_mid, 'song-card-selected': isSongSelected(s.song_mid) }"
                  @click="onSongCardClick(s)"
                >
                  <image class="song-cover" :src="s.cover" mode="aspectFill"></image>
                  <div class="song-meta">
                    <text class="song-name">{{ s.title }}</text>
                    <text class="song-sub">{{ s.singer_text || '未知歌手' }}</text>
                    <text class="song-sub song-album">{{ s.album_name || '' }}</text>
                  </div>
                </div>
                <div v-if="batchSelectMode" class="song-select-badge" :class="{ 'song-select-badge-active': isSongSelected(s.song_mid) }">
                  <text class="song-select-badge-txt">{{ isSongSelected(s.song_mid) ? '已选' : '选择' }}</text>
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
          <text class="empty-txt">{{ tipText }}</text>
          <text v-if="tab === 'daily' && !isLoggedIn" class="empty-sub">账号信息卡片可进行登录</text>
          <text v-else-if="tab === 'search'" class="empty-sub">使用左侧搜索按钮查找歌曲</text>
        </div>
      </scroller>

      <div class="status-dot-wrap">
        <div class="bottom-status-dot" :style="{ backgroundColor: statusColor }"></div>
      </div>
    </div>

    <div v-if="showSongModal" class="ov ov-soft" @click="closeSongModal">
      <div class="pn pn-song" @click.stop="eatEvent">
        <div class="song-modal-grid">
          <div class="song-modal-left">
            <div class="pm-head pm-head-song">
              <image v-if="currentSong.cover" class="pm-cover pm-cover-song" :src="currentSong.cover" mode="aspectFill"></image>
              <div class="pm-info pm-info-song">
                <text class="p-title">{{ currentSong.title }}</text>
                <text class="p-meta">{{ currentSong.singer_text }}{{ currentSong.album_name ? ' · ' + currentSong.album_name : '' }}</text>
                <text class="p-meta">{{ currentSong.song_mid }} · {{ formatDur(currentSong.duration) }}</text>
              </div>
            </div>
          </div>

          <div class="song-modal-right">
            <div class="q-row q-row-song">
              <div
                v-for="(q, _ki) in qualities"
                :key="q.key"
                class="q-btn"
                :style="selectedQuality === q.key ? { backgroundColor: '#ffffff' } : {}"
                @click="selectQuality(q.key)"
              >
                <text class="q-txt" :style="selectedQuality === q.key ? { color: '#000000' } : {}">{{ q.label }}</text>
              </div>
            </div>

            <div class="p-btns p-btns-song">
              <div class="pb pb-w" @click="playSong">
                <text class="pb-t pb-dark">播放</text>
              </div>
              <div class="pb pb-g" @click="downloadSong">
                <text class="pb-t">下载</text>
              </div>
              <div class="pb pb-g" @click="playNextSong">
                <text class="pb-t">下一首</text>
              </div>
              <div class="pb pb-g" @click="addToQueue">
                <text class="pb-t">加入列表</text>
              </div>
              <div class="pb pb-g" @click="showLyric">
                <text class="pb-t">歌词</text>
              </div>
              <div class="pb pb-g" @click="closeSongModal">
                <text class="pb-t">关闭</text>
              </div>
            </div>

            <div class="dl-dir-row">
              <text class="dl-dir-label">下载目录</text>
              <text class="dl-dir-path">{{ downloadDir }}</text>
              <div class="dl-dir-btn" @click="openDownloadDirPicker">
                <text class="dl-dir-btn-txt">选择目录</text>
              </div>
            </div>

            <div v-if="songUrl || lyricText" class="p-url p-url-song">
              <text v-if="songUrl && !lyricText" class="p-url-t">{{ songUrl }}</text>
              <text v-if="lyricText" class="p-lyric-t">{{ lyricText }}</text>
            </div>
          </div>
        </div>
      </div>
    </div>

    <!-- ===== 正在播放弹窗 ===== -->
    <div v-if="showNowModal" class="ov" @click="eatEvent">
      <div class="pn pn-now">
        <div class="pm-head">
          <image v-if="nowPlaying.cover" class="pm-cover pm-cover-lg" :src="nowPlaying.cover" mode="aspectFill"></image>
          <div class="pm-info">
            <text class="p-title">{{ nowPlaying.title }}</text>
            <text class="p-meta">{{ nowPlaying.singer_text }}</text>
            <text class="p-meta">{{ nowPlaying.quality || '' }} · {{ formatDur(nowPlaying.duration) }}</text>
          </div>
        </div>
        <div class="p-btns">
          <div class="pb pb-w" @click="replayCurrent">
            <text class="pb-t pb-dark">重播</text>
          </div>
          <div v-if="playQueue.length > 1" class="pb pb-g" @click="playNext">
            <text class="pb-t">下一首</text>
          </div>
          <div class="pb pb-g" @click="showNowModal = false">
            <text class="pb-t">关闭</text>
          </div>
        </div>
        <div v-if="playQueue.length > 0" class="pq-wrap">
          <text class="pq-label">队列 ({{ playQueueIdx + 1 }}/{{ playQueue.length }})</text>
          <scroller class="pq-scroll">
            <div
              v-for="(qs, qi) in playQueue" :key="'q' + qi"
              class="pq-item"
              :style="qi === playQueueIdx ? { backgroundColor: '#2c2c2e' } : {}"
              @click="jumpToQueue(qi)"
            >
              <text class="pq-txt" :style="qi === playQueueIdx ? { color: '#30d158' } : {}">{{ qs.title }} - {{ qs.singer_text }}</text>
            </div>
          </scroller>
        </div>
      </div>
    </div>

    <!-- ===== 登录弹窗 ===== -->
    <div v-if="showLoginModal" class="ov" @click="eatEvent">
      <div class="pn pn-sm">
        <div v-if="!isLoggedIn">
          <text class="p-title">QQ音乐</text>
          <div v-if="qrLoading" class="qr-zone">
            <text class="empty-txt">生成中...</text>
          </div>
          <div v-else-if="qrBase64" class="qr-zone">
            <image class="qr-img" :src="qrBase64" mode="aspectFit"></image>
            <text class="qr-st" :style="{ color: qrStatusColor }">{{ qrStatusText }}</text>
          </div>
          <div v-else class="qr-zone">
            <text class="empty-txt">{{ qrError || '点击生成二维码' }}</text>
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
          <text class="p-title">{{ userInfo.nick || 'QQ音乐用户' }}</text>
          <text class="p-meta">QQ {{ userInfo.uin || '-' }}</text>
          <text class="p-meta">{{ userInfo.playlist_count || 0 }}个歌单 · {{ formatNum(userInfo.total_songs || 0) }}首歌曲</text>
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

    <div v-if="showDownloadSettingsModal" class="ov" @click="eatEvent">
      <div class="pn pn-sm pn-settings">
        <text class="p-title">下载设置</text>
        <scroller class="settings-scroll" show-scrollbar="false">
          <div class="dl-dir-row">
            <text class="dl-dir-label">下载目录</text>
            <text class="dl-dir-path">{{ downloadDir }}</text>
            <div class="dl-dir-btn" @click="openDownloadDirPicker">
              <text class="dl-dir-btn-txt">选择目录</text>
            </div>
          </div>

          <div class="setting-card">
            <text class="dl-dir-label">批量同时下载</text>
            <div class="stepper-row">
              <div class="stepper-btn" @click="changeBatchDownloadConcurrency(-1)">
                <text class="stepper-btn-txt">-</text>
              </div>
              <div class="stepper-value">
                <text class="stepper-value-txt">{{ batchDownloadConcurrency }}</text>
              </div>
              <div class="stepper-btn" @click="changeBatchDownloadConcurrency(1)">
                <text class="stepper-btn-txt">+</text>
              </div>
            </div>
            <text class="setting-tip">建议 1-3 首，同时过高可能导致下载失败或接口限速。</text>
          </div> 

          <div class="setting-card">
            <text class="dl-dir-label">批量下载音质</text>
            <div class="q-row q-row-song q-row-setting">
              <div
                v-for="q in qualities"
                :key="'bq-' + q.key"
                class="q-btn"
                :style="batchDownloadQuality === q.key ? { backgroundColor: '#ffffff' } : {}"
                @click="setBatchDownloadQuality(q.key)"
              >
                <text class="q-txt" :style="batchDownloadQuality === q.key ? { color: '#000000' } : {}">{{ q.label }}</text>
              </div>
            </div>
            <text class="setting-tip">批量下载会优先按这个音质排队；单首播放和单首下载仍使用歌曲详情里的音质。</text>
          </div>

          <div class="setting-card">
            <text class="dl-dir-label">下载完成后自动退出多选</text>
            <div class="toggle-row">
              <div class="toggle-pill" :class="{ 'toggle-pill-active': batchAutoExit }" @click="toggleBatchAutoExit">
                <text class="toggle-pill-txt">{{ batchAutoExit ? '已开启' : '已关闭' }}</text>
              </div>
            </div>
            <text class="setting-tip">开启后，批量下载完成会自动退出多选模式；关闭后会保留当前多选状态。</text>
          </div>

          <div v-if="batchStatusText" class="dbg settings-dbg">
            <text class="dbg-t">{{ batchStatusText }}</text>
          </div>
        </scroller>

        <div class="p-btns">
          <div class="pb pb-w" @click="closeDownloadSettings">
            <text class="pb-t pb-dark">关闭</text>
          </div>
        </div>
      </div>
    </div>

    <div v-if="toastMsg" class="toast-wrap">
      <text class="toast-txt">{{ toastMsg }}</text>
    </div>
  </div>
</template>

<script>
import { DEFAULT_API_BASE, loadApiBase } from '../../utils/api-config.js';

export default {
  data: function () {
    return {
      bridge: null, Fetch: null, Dbase: null, shell: null,
      shellReady: false, baseUrl: DEFAULT_API_BASE,

      songs: [],
      playlists: [],
      isLoading: false,
      tipText: '...',
      tab: 'hot',
      keyword: '',

      showSongModal: false,
      currentSong: {},
      songUrl: '',
      lyricText: '',
      selectedQuality: '128',
      qualities: [
        { key: '128', label: '标准' },
        { key: '320', label: 'HQ' },
        { key: 'flac', label: '无损' },
        { key: 'm4a', label: 'M4A' }
      ],

      prevTab: 'hot',
      playlistDetail: {},
      playlistSongs: [],

      showNowModal: false,
      nowPlaying: {},
      playQueue: [],
      playQueueIdx: -1,

      showRankModal: false,
      selectedRank: 26,
      rankList: [
        { id: 26, name: '热歌榜' },
        { id: 27, name: '新歌榜' },
        { id: 4, name: '流行指数榜' },
        { id: 62, name: '飙升榜' },
        { id: 57, name: '电音榜' },
        { id: 28, name: '网络歌曲榜' },
        { id: 3, name: '欧美榜' },
        { id: 16, name: '韩国榜' }
      ],

      showLoginModal: false,
      isLoggedIn: false,
      credentials: null,
      userInfo: {},
      debugInfo: '',
      qrLoading: false,
      qrBase64: '',
      qrsig: '',
      ptqrtoken: '',
      qrError: '',
      qrStatusText: '',
      qrStatusColor: '#636366',
      pollTimer: null,

      currentPage: 1,
      favPage: 1,
      downloadDir: '/userdisk/Music/loli',
      showDownloadSettingsModal: false,
      batchSelectMode: false,
      selectedSongMap: {},
      batchDownloadQuality: '320',
      batchDownloadConcurrency: 2,
      batchDownloadRunning: false,
      batchDownloadStats: {
        total: 0,
        completed: 0,
        success: 0,
        failed: 0
      },
      batchAutoExit: true,
      currentBatchRunId: '',
      downloadTasks: [],
      batchStatusText: '',
      toastMsg: '',
      _saveTasksTimer: null,
      toastTimer: null,
      _pauseDownloads: false
    };
  },

  computed: {
    statusColor: function () {
      if (!this.Fetch) return '#ff453a';
      if (this.isLoading) return '#ff9f0a';
      return '#30d158';
    },
    pausedDownloadCount: function () {
      var list = this.downloadTasks || [];
      var count = 0;
      for (var i = 0; i < list.length; i++) {
        if (list[i].status === 'paused') count++;
      }
      return count;
    },

    playlistRows: function () {
      var rows = [];
      for (var i = 0; i < this.playlists.length; i += 3) {
        var row = [this.playlists[i]];
        if (i + 1 < this.playlists.length) row.push(this.playlists[i + 1]);
        if (i + 2 < this.playlists.length) row.push(this.playlists[i + 2]);
        rows.push(row);
      }
      return rows;
    },

    displaySongs: function () {
      return this.tab === 'playlist_detail' ? this.playlistSongs : this.songs;
    },

    canBatchOperate: function () {
      return this.displaySongs && this.displaySongs.length > 0;
    },

    downloadTaskList: function () {
      var list = Array.isArray(this.downloadTasks) ? this.downloadTasks.slice() : [];
      var rank = { downloading: 0, pending: 1, paused: 2, failed: 3, success: 4 };
      list.sort(function (a, b) {
        var ar = typeof rank[a.status] === 'number' ? rank[a.status] : 9;
        var br = typeof rank[b.status] === 'number' ? rank[b.status] : 9;
        if (ar !== br) return ar - br;
        var ap = typeof a.progress_pct === 'number' ? a.progress_pct : 0;
        var bp = typeof b.progress_pct === 'number' ? b.progress_pct : 0;
        if (ap !== bp) return bp - ap;
        var ac = typeof a.created_at === 'number' ? a.created_at : 0;
        var bc = typeof b.created_at === 'number' ? b.created_at : 0;
        if (ac !== bc) return ac - bc;
        return String(a.id || '').localeCompare(String(b.id || ''));
      });
      return list;
    },

    downloadTaskCount: function () {
      return this.downloadTasks ? this.downloadTasks.length : 0;
    },

    activeDownloadCount: function () {
      var list = this.downloadTasks || [];
      var count = 0;
      for (var i = 0; i < list.length; i++) {
        if (list[i].status === 'downloading' || list[i].status === 'pending') count++;
      }
      return count;
    },

    failedDownloadCount: function () {
      var list = this.downloadTasks || [];
      var count = 0;
      for (var i = 0; i < list.length; i++) {
        if (list[i].status === 'failed') count++;
      }
      return count;
    },

    completedDownloadCount: function () {
      var list = this.downloadTasks || [];
      var count = 0;
      for (var i = 0; i < list.length; i++) {
        if (list[i].status === 'success') count++;
      }
      return count;
    },

    overallDownloadProgress: function () {
      var list = this.downloadTasks || [];
      if (!list.length) return 0;
      var units = 0;
      for (var i = 0; i < list.length; i++) {
        var task = list[i] || {};
        if (task.status === 'success' || task.status === 'failed') {
          units += 100;
          continue;
        }
        var pct = typeof task.progress_pct === 'number' ? task.progress_pct : 0;
        if (pct < 0) pct = 0;
        if (pct > 100) pct = 100;
        units += pct;
      }
      return Math.max(0, Math.min(100, Math.floor(units / list.length)));
    },

    overallDownloadProgressText: function () {
      if (!this.downloadTaskCount) return '0%';
      return this.overallDownloadProgress + '%';
    },

    batchDownloadQualityLabel: function () {
      for (var i = 0; i < this.qualities.length; i++) {
        if (this.qualities[i].key === this.batchDownloadQuality) return this.qualities[i].label;
      }
      return this.batchDownloadQuality ? this.batchDownloadQuality.toUpperCase() : 'HQ';
    },

    downloadSummaryText: function () {
      if (this.batchDownloadRunning && this.batchStatusText) return this.batchStatusText;
      if (this.activeDownloadCount > 0) return '下载队列进行中';
      if (this.failedDownloadCount > 0) return '有失败任务，支持一键重试';
      if (this.completedDownloadCount > 0) return '下载已完成';
      return '下载队列为空';
    },

    selectedSongCount: function () {
      var list = this.displaySongs || [];
      var count = 0;
      for (var i = 0; i < list.length; i++) {
        if (this.selectedSongMap && this.selectedSongMap[list[i].song_mid]) count++;
      }
      return count;
    },

    allDisplaySongsSelected: function () {
      var list = this.displaySongs || [];
      if (!list.length) return false;
      for (var i = 0; i < list.length; i++) {
        if (!this.selectedSongMap || !this.selectedSongMap[list[i].song_mid]) return false;
      }
      return true;
    },

    batchBarText: function () {
      if (this.batchDownloadRunning) {
        return this.batchStatusText || '批量下载进行中...';
      }
      if (this.batchSelectMode) {
        return this.selectedSongCount > 0
          ? ('已选择 ' + this.selectedSongCount + ' 首歌曲')
          : '点击歌曲卡片选择要下载的歌曲';
      }
      return '';
    },

    songRows: function () {
      var rows = [];
      var list = this.displaySongs;
      for (var i = 0; i < list.length; i += 3) {
        var row = [list[i]];
        if (i + 1 < list.length) row.push(list[i + 1]);
        if (i + 2 < list.length) row.push(list[i + 2]);
        rows.push(row);
      }
      return rows;
    },

    activeTopTab: function () {
      if (this.tab === 'daily') return 'daily';
      if (this.tab === 'rank') return 'rank';
      return 'mine';
    },

    currentRankName: function () {
      for (var i = 0; i < this.rankList.length; i++) {
        if (this.rankList[i].id === this.selectedRank) return this.rankList[i].name;
      }
      return '热歌榜';
    },

    contentTitle: function () {
      if (this.tab === 'mine') return '我的音乐';
      if (this.tab === 'mine_history') return '播放历史';
      if (this.tab === 'mine_playlists') return '我的歌单';
      if (this.tab === 'mine_downloads') return '下载队列';
      if (this.tab === 'playlist_detail') return this.playlistDetail.title || '歌单详情';
      if (this.tab === 'daily') return '每日推荐';
      if (this.tab === 'rank') return this.currentRankName;
      if (this.tab === 'search') return this.keyword ? ('搜索：' + this.keyword) : '搜索结果';
      return 'QQ音乐';
    },

    contentSubtitle: function () {
      if (this.tab === 'playlist_detail') {
        var parts = [];
        if (this.playlistDetail.creator) parts.push(this.playlistDetail.creator);
        if (this.playlistDetail.song_count || this.playlistSongs.length) {
          parts.push((this.playlistDetail.song_count || this.playlistSongs.length) + '首歌曲');
        }
        return parts.join(' · ');
      }
      if (this.tab === 'mine') return '四个入口卡片';
      if (this.tab === 'mine_playlists') return this.isLoggedIn ? '点击歌单查看歌曲' : '登录后同步';
      if (this.tab === 'mine_history') return '最近播放的歌曲';
      if (this.tab === 'mine_downloads') return '查看下载进度与失败重试';
      return '';
    },

    mineCards: function () {
      return [
        {
          key: 'history',
          title: '播放历史',
          main: '最近播放',
          sub: '查看最近听过的歌曲',
          color: '#30d158'
        },
        {
          key: 'playlists',
          title: '我的歌单',
          main: this.isLoggedIn ? '已登录' : '待登录',
          sub: this.isLoggedIn ? '查看QQ音乐同步歌单' : '登录后同步歌单',
          color: '#0a84ff'
        },
        {
          key: 'downloads',
          title: '我的下载',
          main: this.activeDownloadCount > 0 ? ('下载中 ' + this.activeDownloadCount + ' 首') : (this.downloadTaskCount > 0 ? ('已记录 ' + this.downloadTaskCount + ' 条') : '队列为空'),
          sub: this.failedDownloadCount > 0 ? ('失败 ' + this.failedDownloadCount + ' 首，点击查看') : '查看下载队列与下载设置',
          color: '#ff9f0a'
        },
        {
          key: 'account',
          title: '账号信息',
          main: this.isLoggedIn ? (this.userInfo.nick || '已登录') : '点击登录',
          sub: this.isLoggedIn ? ('QQ ' + (this.userInfo.uin || '-')) : '查看与管理账号状态',
          color: this.statusColor
        }
      ];
    },

    loginChar: function () {
      if (this.isLoggedIn && this.userInfo && this.userInfo.nick) {
        return this.userInfo.nick.substring(0, 1);
      }
      return '登';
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
        self.goMine();
      }, 300);
    }, 600);

    // 监听 music_command（来自文件管理器等外部页面）
    // 注意：本页面 _doPlay 只发 play_song，文件管理器只发 play_list
    if (typeof $falcon !== 'undefined' && $falcon.on) {
      this._musicCommandHandler = function (e) {
        var payload = (e && e.data) ? e.data : e;
        if (!payload || !payload.action) return;
        var song = null;
        if (payload.action === 'play_list' && payload.list && payload.list.length) {
          var idx = (typeof payload.startIdx === 'number') ? payload.startIdx : 0;
          if (idx < 0 || idx >= payload.list.length) idx = 0;
          song = payload.list[idx];
        } else {
          return; // play_song 由桌面 musicMixin 处理，本页面不重复处理
        }
        if (!song) return;
        self._handleExternalSong(song);
      };
      $falcon.on('music_command', this._musicCommandHandler);
    }
  },

  methods: {
    pauseAllDownloads: function () {
      this.downloadTasks = (this.downloadTasks || []).map(function (task) {
        if (task.status === 'pending' || task.status === 'downloading') {
          return Object.assign({}, task, { status: 'paused', progress_text: '已暂停', updated_at: Date.now() });
        }
        return task;
      });
      this.saveDownloadTasks();
    },
    resumeAllDownloads: function () {
      this.downloadTasks = (this.downloadTasks || []).map(function (task) {
        if (task.status === 'paused') {
          return Object.assign({}, task, { status: 'pending', progress_text: '等待下载', updated_at: Date.now() });
        }
        return task;
      });
      this.saveDownloadTasks();
      this.pumpDownloadQueue();
    },
    onShow: function () {
      this.applyApiBaseConfig();
    },

    applyApiBaseConfig: function () {
      this.baseUrl = loadApiBase(this.Dbase);
    },

    eatEvent: function () {},

    formatNum: function (n) {
      if (!n) return '0';
      if (n >= 100000000) return (n / 100000000).toFixed(1) + '亿';
      if (n >= 10000) return (n / 10000).toFixed(1) + '万';
      return n.toString();
    },
    formatDur: function (sec) {
      if (!sec) return '0:00';
      var m = Math.floor(sec / 60);
      var s = sec % 60;
      return m + ':' + (s < 10 ? '0' : '') + s;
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

    // ===== 导航 =====
    goMine: function () {
      this.tab = 'mine';
      this.songs = [];
      this.playlists = [];
      this.playlistSongs = [];
      this.tipText = '点击卡片进入对应功能';
    },
    goDaily: function () {
      this.tab = 'daily';
      this.songs = [];
      this.playlists = [];
      this.playlistSongs = [];
      this.getDailyRecommend();
    },
    goSearch: function () {
      this.prevTab = this.tab === 'search' ? (this.prevTab || 'mine') : this.tab;
      this.openKeyboardForSearch();
    },
    goRank: function () {
      this.playlists = [];
      this.playlistSongs = [];
      this.loadRank(this.selectedRank, this.currentRankName);
    },
    goHistory: function () {
      this.prevTab = 'mine';
      this.tab = 'mine_history';
      this.playlists = [];
      this.playlistSongs = [];
      this.loadHistory();
    },
    goFav: function () {
      this.prevTab = 'mine';
      this.tab = 'mine_playlists';
      this.songs = [];
      this.playlistSongs = [];
      this.getUserPlaylists();
    },
    goDownloads: function () {
      this.prevTab = 'mine';
      this.tab = 'mine_downloads';
      this.songs = [];
      this.playlists = [];
      this.playlistSongs = [];
      this.loadDownloadTasks();
    },
    onMineCardClick: function (key) {
      if (key === 'history') {
        this.goHistory();
        return;
      }
      if (key === 'playlists') {
        this.goFav();
        return;
      }
      if (key === 'downloads') {
        this.goDownloads();
        return;
      }
      if (key === 'account') {
        this.onLoginBtnClick();
      }
    },
    handleBack: function () {
      if (this.tab === 'playlist_detail') {
        this.closePlaylistDetail();
        return;
      }
      if (this.tab === 'mine_history' || this.tab === 'mine_playlists' || this.tab === 'mine_downloads') {
        this.goMine();
        return;
      }
      if (this.tab === 'search') {
        if (this.prevTab === 'daily') {
          this.goDaily();
        } else if (this.prevTab === 'rank') {
          this.goRank();
        } else {
          this.goMine();
        }
        return;
      }
      if (this.$page && typeof this.$page.finish === 'function') {
        this.$page.finish();
      }
    },
    openPlayerEntry: function () {
      // 回到桌面播控页
      if (this.$page && typeof this.$page.finish === 'function') {
        this.$page.finish();
      }
    },
    openDownloadSettings: function () {
      this.showDownloadSettingsModal = true;
    },
    closeDownloadSettings: function () {
      this.showDownloadSettingsModal = false;
    },
    showToast: function (msg) {
      var self = this;
      self.toastMsg = msg;
      if (self.toastTimer) clearTimeout(self.toastTimer);
      self.toastTimer = setTimeout(function () {
        self.toastMsg = '';
      }, 1800);
    },

    // ===== Bridge =====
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
              setInterval(function () { F.__update(); }, 1000);
            }
          }
          this.Dbase = M.Datas || M.Dbase || null;
          if (M.Shell) {
            this.shell = M.Shell;
            this.shellReady = true;
          }
          this.loadDownloadDir();
          this.loadBatchDownloadConfig();
          this.loadDownloadTasks();
          this.applyApiBaseConfig();
        }
        this.log('[Music][initBridge] Fetch=' + !!this.Fetch + ' Dbase=' + !!this.Dbase + ' Shell=' + this.shellReady + ' baseUrl=' + this.baseUrl);
      } catch (e) { this.log('[Music][initBridge] error=' + e); }
    },

    // ===== 凭据管理 =====
    loadCredentials: function () {
      if (!this.Dbase) { this.log('[Music][loadCredentials] Dbase not ready'); return; }
      try {
        var c = this.Dbase.read('qqmusic_credentials');
        this.log('[Music][loadCredentials] raw=' + JSON.stringify(c));
        if (c && c.music_key) {
          this.credentials = c;
          this.isLoggedIn = true;
          this.log('[Music][loadCredentials] loaded, music_key=' + c.music_key.substring(0, 8) + '...');
          this.softVerify();
        } else {
          this.log('[Music][loadCredentials] no valid credentials');
        }
      } catch (e) { this.log('[Music][loadCredentials] error=' + e); }
    },
    saveCredentials: function (c) {
      this.credentials = c;
      this.isLoggedIn = true;
      if (this.Dbase) {
        try { this.Dbase.write('qqmusic_credentials', c); } catch (e) {}
      }
    },
    loadDownloadDir: function () {
      if (!this.Dbase) return;
      try {
        var saved = this.Dbase.read('qqmusic_download_dir');
        if (saved && typeof saved === 'string') this.downloadDir = saved;
      } catch (e) {}
    },
    loadBatchDownloadConfig: function () {
      if (!this.Dbase) return;
      try {
        var saved = this.Dbase.read('qqmusic_batch_download_concurrency');
        this.batchDownloadConcurrency = this.normalizeBatchDownloadConcurrency(saved);
        var quality = this.Dbase.read('qqmusic_batch_download_quality');
        this.batchDownloadQuality = this.normalizeBatchDownloadQuality(quality);
        var autoExit = this.Dbase.read('qqmusic_batch_download_auto_exit');
        this.batchAutoExit = autoExit === false ? false : true;
      } catch (e) {}
    },
    loadDownloadTasks: function () {
      if (!this.Dbase) return;
      try {
        var saved = this.Dbase.read('qqmusic_download_tasks');
        if (!Array.isArray(saved)) {
          this.downloadTasks = [];
          return;
        }
        this.downloadTasks = saved.map(function (item) {
          var task = Object.assign({}, item || {});
          if (typeof task.created_at !== 'number') task.created_at = typeof task.updated_at === 'number' ? task.updated_at : Date.now();
          if (typeof task.progress_pct !== 'number') task.progress_pct = 0;
          if (typeof task.progress_downloaded !== 'number') task.progress_downloaded = 0;
          if (typeof task.progress_total !== 'number') task.progress_total = 0;
          if (task.status === 'downloading' && !task.progress_text) task.progress_text = '下载中...';
          return task;
        });
        this.saveDownloadTasks();
      } catch (e) {
        this.downloadTasks = [];
      }
    },
    saveDownloadTasks: function () {
      var self = this;
      if (self._saveTasksTimer) return;  // 已经在等了，跳过
      self._saveTasksTimer = setTimeout(function () {
        self._saveTasksTimer = null;
        if (!self.Dbase) return;
        try { self.Dbase.write('qqmusic_download_tasks', self.downloadTasks || []); } catch (e) {}
      }, 500);  // 最多每500ms写一次
    },
    normalizeBatchDownloadConcurrency: function (value) {
      var n = parseInt(value, 10);
      if (!n || isNaN(n)) n = 2;
      if (n < 1) n = 1;
      if (n > 5) n = 5;
      return n;
    },
    normalizeBatchDownloadQuality: function (value) {
      var q = typeof value === 'string' ? value : '';
      var allowed = ['128', '320', 'flac', 'm4a'];
      if (allowed.indexOf(q) === -1) return '320';
      return q;
    },
    saveBatchDownloadConcurrency: function (value) {
      var normalized = this.normalizeBatchDownloadConcurrency(value);
      this.batchDownloadConcurrency = normalized;
      if (this.Dbase) {
        try { this.Dbase.write('qqmusic_batch_download_concurrency', normalized); } catch (e) {}
      }
      this.pumpDownloadQueue();
    },
    setBatchDownloadQuality: function (value) {
      var normalized = this.normalizeBatchDownloadQuality(value);
      this.batchDownloadQuality = normalized;
      if (this.Dbase) {
        try { this.Dbase.write('qqmusic_batch_download_quality', normalized); } catch (e) {}
      }
    },
    toggleBatchAutoExit: function () {
      this.batchAutoExit = !this.batchAutoExit;
      if (this.Dbase) {
        try { this.Dbase.write('qqmusic_batch_download_auto_exit', this.batchAutoExit); } catch (e) {}
      }
    },
    changeBatchDownloadConcurrency: function (delta) {
      var next = this.normalizeBatchDownloadConcurrency((this.batchDownloadConcurrency || 2) + delta);
      this.saveBatchDownloadConcurrency(next);
    },
    clearCredentials: function () {
      this.credentials = null;
      this.isLoggedIn = false;
      this.userInfo = {};
      this.debugInfo = '';
      if (this.Dbase) {
        try { this.Dbase.write('qqmusic_credentials', null); } catch (e) {}
      }
    },

    // ===== 用户验证 =====
    softVerify: function () {
      if (!this.Fetch || !this.credentials) return;
      var self = this;
      self.debugInfo = '验证中...';
      var p = self.Fetch.fetch(self.baseUrl + '/music/user/info', {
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
            self.debugInfo = data.error || '凭据无效';
          }
        } catch (e) {
          self.isLoggedIn = false;
          self.debugInfo = '解析失败';
        }
      }).catch(function (err) {
        self.debugInfo = err.message || String(err);
      });
    },
    testUserInfo: function () { this.debugInfo = '验证中...'; this.softVerify(); },

    // ===== 登录弹窗 =====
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

    // ===== 二维码登录 =====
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

      var p = self.Fetch.fetch(self.baseUrl + '/music/login/qrcode/generate', {
        method: 'GET', timeout: 10
      });

      p.then(function (res) {
        self.qrLoading = false;
        if (res.ok) {
          var data = JSON.parse(self.resText(res));
          if (data.code === 1 && data.data) {
            self.qrsig = data.data.qrsig || '';
            self.ptqrtoken = data.data.ptqrtoken || '';
            self.qrBase64 = data.data.qrcode_base64 || '';
            if (!self.qrBase64) {
              self.qrError = '二维码图片为空';
            } else {
              self.qrStatusText = '请用QQ扫码';
              self.qrStatusColor = '#0a84ff';
              self.startPolling();
            }
          } else {
            self.qrError = data.error || '生成失败';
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
      if (!this.Fetch || !this.qrsig || !this.ptqrtoken) return;
      var self = this;
      var url = self.baseUrl + '/music/login/qrcode/poll'
        + '?qrsig=' + encodeURIComponent(self.qrsig)
        + '&ptqrtoken=' + encodeURIComponent(self.ptqrtoken);

      var p = self.Fetch.fetch(url, { method: 'GET', timeout: 15 });

      p.then(function (res) {
        var raw = '';
        try { raw = self.resText(res); } catch (e) { raw = ''; }

        if (!res.ok) {
          self.qrStatusText = '轮询失败 HTTP ' + (res.status || '?');
          self.qrStatusColor = '#ff453a';
          self.debugInfo = (raw || '').substring(0, 120);
          return;
        }

        var data;
        try { data = JSON.parse(raw); } catch (e) {
          self.qrStatusText = '响应解析失败';
          self.qrStatusColor = '#ff453a';
          self.debugInfo = (raw || '').substring(0, 120);
          return;
        }

        if (data.code !== 1 || !data.data) {
          self.qrStatusText = data.error || '后端返回异常';
          self.qrStatusColor = '#ff453a';
          self.debugInfo = JSON.stringify(data).substring(0, 150);
          return;
        }

        var d = data.data;

        if (d.status === 'waiting') {
          self.qrStatusText = '等待扫码';
          self.qrStatusColor = '#636366';
        } else if (d.status === 'scanned') {
          self.qrStatusText = '已扫码，请确认';
          self.qrStatusColor = '#ff9f0a';
        } else if (d.status === 'expired') {
          self.qrStatusText = '已过期';
          self.qrStatusColor = '#ff453a';
          self.stopPolling();
        } else if (d.status === 'success') {
          self.stopPolling();
          if (d.credentials && d.credentials.music_key) {
            self.saveCredentials(d.credentials);
            self.qrStatusText = '登录成功';
            self.qrStatusColor = '#30d158';
            self.debugInfo = '';
            setTimeout(function () {
              self.softVerify();
              self.showLoginModal = false;
              self.tab = 'daily';
              self.getDailyRecommend();
            }, 500);
          } else {
            self.qrStatusText = d.message || '获取凭据失败';
            self.qrStatusColor = '#ff453a';
            self.debugInfo = JSON.stringify(d).substring(0, 200);
          }
        } else {
          self.qrStatusText = d.message || ('状态: ' + d.status);
          self.qrStatusColor = '#ff9f0a';
          self.debugInfo = JSON.stringify(d).substring(0, 300);
        }
      }).catch(function (err) {
        self.qrStatusText = '网络异常';
        self.qrStatusColor = '#ff453a';
        self.debugInfo = (err && err.message) ? err.message : String(err);
      });
    },

    // ===== 公开接口 =====

    getHot: function () {
      if (!this.Fetch || this.isLoading) return;
      var self = this;
      self.isLoading = true;
      self.songs = [];
      self.keyword = '';
      self.tipText = '加载中...';

      var hotUrl = self.baseUrl + '/music/hot?limit=30';
      self.log('[Music][getHot] url=' + hotUrl + ' credentials=' + JSON.stringify(self.credentials));
      var p = self.Fetch.fetch(hotUrl, { method: 'GET', timeout: 15 });

      p.then(function (res) {
        var raw = self.resText(res);
        self.log('[Music][getHot] status=' + res.status + ' body=' + raw.substring(0, 200));
        if (res.ok) {
          var data = JSON.parse(raw);
          if (data.code === 1 && data.data) {
            self.songs = data.data.songs || [];
            if (!self.songs.length) self.tipText = '暂无热门';
          } else {
            self.tipText = data.error || '加载失败';
          }
        } else {
          self.tipText = 'HTTP ' + res.status;
        }
        self.isLoading = false;
      }).catch(function (err) {
        self.log('[Music][getHot] error=' + (err.message || String(err)));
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
        if (kw && kw.trim && kw.trim().length > 0) {
          self.tab = 'search';
          self.doSearch();
        }
      };
      $falcon.on('tools_keyboard', handler);
    },

    doSearch: function () {
      if (!this.Fetch || !this.keyword || this.isLoading) return;
      var self = this;
      self.isLoading = true;
      self.songs = [];
      self.playlists = [];
      self.tipText = '搜索中...';

      var body = { keyword: self.keyword, page: 1, page_size: 30 };
      if (self.credentials) Object.assign(body, self.credentials);
      self.log('[Music][doSearch] url=' + self.baseUrl + '/music/search' + ' body=' + JSON.stringify(body));

      var p = self.Fetch.fetch(self.baseUrl + '/music/search', {
        method: 'POST', timeout: 15,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body)
      });

      p.then(function (res) {
        var raw = self.resText(res);
        self.log('[Music][doSearch] status=' + res.status + ' body=' + raw.substring(0, 300));
        if (res.ok) {
          var data = JSON.parse(raw);
          if (data.code === 1 && data.data) {
            self.songs = data.data.songs || [];
            if (!self.songs.length) self.tipText = '未找到 "' + self.keyword + '"';
          } else {
            self.tipText = data.error || '搜索失败';
          }
        } else {
          self.tipText = 'HTTP ' + res.status;
        }
        self.isLoading = false;
      }).catch(function (err) {
        self.log('[Music][doSearch] error=' + (err.message || String(err)));
        self.tipText = err.message || String(err);
        self.isLoading = false;
      });
    },

    loadRank: function (topId, name) {
      if (!this.Fetch || this.isLoading) return;
      var self = this;
      self.selectedRank = topId;
      self.tab = 'rank';
      self.isLoading = true;
      self.songs = [];
      self.playlists = [];
      self.tipText = '加载 ' + name + '...';

      var p = self.Fetch.fetch(
        self.baseUrl + '/music/toplist?top_id=' + topId + '&num=50',
        { method: 'GET', timeout: 15 }
      );

      p.then(function (res) {
        if (res.ok) {
          var data = JSON.parse(self.resText(res));
          if (data.code === 1 && data.data) {
            self.songs = data.data.songs || [];
            if (!self.songs.length) self.tipText = '暂无数据';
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

    // ===== 需要登录的接口 =====

    getDailyRecommend: function () {
      if (!this.Fetch || this.isLoading) return;
      if (!this.isLoggedIn || !this.credentials) {
        this.tipText = '请先登录';
        this.onLoginBtnClick();
        return;
      }
      var self = this;
      self.isLoading = true;
      self.songs = [];
      self.playlists = [];
      self.tipText = '加载推荐...';

      var recBody = Object.assign({}, self.credentials);
      self.log('[Music][getDailyRecommend] body=' + JSON.stringify(recBody));
      var p = self.Fetch.fetch(self.baseUrl + '/music/recommend/songs', {
        method: 'POST', timeout: 15,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(recBody)
      });

      p.then(function (res) {
        var raw = self.resText(res);
        self.log('[Music][getDailyRecommend] status=' + res.status + ' body=' + raw.substring(0, 300));
        if (res.ok) {
          var data = JSON.parse(raw);
          if (data.code === 1 && data.data) {
            self.songs = data.data.songs || [];
            if (!self.songs.length) self.tipText = '暂无推荐';
          } else {
            self.tipText = data.error || '获取失败';
          }
        } else {
          try {
            var errData = JSON.parse(raw);
            self.tipText = errData.error || ('HTTP ' + res.status);
          } catch (e) { self.tipText = 'HTTP ' + res.status; }
        }
        self.isLoading = false;
      }).catch(function (err) {
        self.tipText = err.message || String(err);
        self.isLoading = false;
      });
    },

    /* 获取用户歌单列表 */
    getUserPlaylists: function () {
      if (!this.Fetch || this.isLoading) return;
      if (!this.isLoggedIn || !this.credentials) {
        this.tipText = '请先登录';
        this.onLoginBtnClick();
        return;
      }
      var self = this;
      self.isLoading = true;
      self.playlists = [];
      self.songs = [];
      self.tipText = '加载歌单...';

      var p = self.Fetch.fetch(self.baseUrl + '/music/user/playlists', {
        method: 'POST', timeout: 15,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(self.credentials)
      });

      p.then(function (res) {
        if (res.ok) {
          var data = JSON.parse(self.resText(res));
          if (data.code === 1 && data.data) {
            var items = data.data.playlists || [];
            var hostname = data.data.hostname || '';
            self.playlists = items.map(function (item) {
              return {
                playlist_id: item.tid,
                dir_id: item.dir_id,
                title: item.diss_name,
                cover: item.diss_cover || '',
                creator: hostname,
                song_cnt: item.song_cnt,
                play_count: item.listen_num || 0
              };
            });
            if (!self.playlists.length) self.tipText = '暂无歌单';
          } else {
            self.tipText = data.error || '获取失败';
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

    // ===== 歌曲操作 =====
    onSongClick: function (s) {
      if (this.showSongModal || this.showLoginModal) return;
      this.currentSong = s;
      this.songUrl = '';
      this.lyricText = '';
      this.showSongModal = true;
    },
    onSongCardClick: function (s) {
      if (this.batchSelectMode) {
        this.toggleSongSelection(s);
        return;
      }
      this.onSongClick(s);
    },
    closeSongModal: function () { this.showSongModal = false; this.lyricText = ''; },
    selectQuality: function (q) { this.selectedQuality = q; },
    enterBatchSelectMode: function () {
      if (!this.displaySongs || this.displaySongs.length === 0) {
        this.showToast('当前列表暂无可选择歌曲');
        return;
      }
      this.batchSelectMode = true;
      this.selectedSongMap = {};
      if (!this.batchDownloadRunning) this.batchStatusText = '';
    },
    exitBatchSelectMode: function () {
      this.batchSelectMode = false;
      this.selectedSongMap = {};
      this.batchStatusText = '';
    },
    batchPlaySelected: function () {
      var self = this;
      var songs = (this.displaySongs || []).filter(function (s) {
        return s && s.song_mid && self.selectedSongMap && self.selectedSongMap[s.song_mid];
      });
      if (songs.length === 0) { this.showToast('请先选择歌曲'); return; }
      try {
        if (typeof $falcon !== 'undefined' && $falcon.trigger) {
          $falcon.trigger('music_command', {
            action: 'play_list',
            list: songs.map(function (s) {
              return {
                song_mid: s.song_mid, media_mid: s.media_mid || '',
                title: s.title || '', singer_text: s.singer_text || '',
                cover: s.cover || '', duration: s.duration || 0,
                play_url: s.play_url || ''
              };
            }),
            startIdx: 0
          });
        }
        this.showToast('正在播放 ' + songs.length + ' 首歌曲');
        if (this.$page && typeof this.$page.finish === 'function') {
          var self2 = this;
          setTimeout(function () { self2.$page.finish(); }, 300);
        }
      } catch (e) { this.showToast('播放失败'); }
    },
    batchAppendSelected: function () {
      var self = this;
      var songs = (this.displaySongs || []).filter(function (s) {
        return s && s.song_mid && self.selectedSongMap && self.selectedSongMap[s.song_mid];
      });
      if (songs.length === 0) { this.showToast('请先选择歌曲'); return; }
      try {
        if (typeof $falcon !== 'undefined' && $falcon.trigger) {
          $falcon.trigger('music_command', {
            action: 'append_queue',
            songs: songs.map(function (s) {
              return {
                song_mid: s.song_mid, media_mid: s.media_mid || '',
                title: s.title || '', singer_text: s.singer_text || '',
                cover: s.cover || '', duration: s.duration || 0,
                play_url: s.play_url || ''
              };
            })
          });
        }
        this.showToast('已添加 ' + songs.length + ' 首到播放列表');
        this.exitBatchSelectMode();
      } catch (e) { this.showToast('添加失败'); }
    },
    isSongSelected: function (songMid) {
      return !!(songMid && this.selectedSongMap && this.selectedSongMap[songMid]);
    },
    toggleSongSelection: function (song) {
      if (!song || !song.song_mid) return;
      if (this.batchDownloadRunning) {
        this.showToast('批量下载进行中');
        return;
      }
      var nextMap = Object.assign({}, this.selectedSongMap || {});
      if (nextMap[song.song_mid]) delete nextMap[song.song_mid];
      else nextMap[song.song_mid] = true;
      this.selectedSongMap = nextMap;
    },
    toggleSelectAllSongs: function () {
      if (this.batchDownloadRunning) {
        this.showToast('批量下载进行中');
        return;
      }
      var list = this.displaySongs || [];
      if (!list.length) return;
      if (this.allDisplaySongsSelected) {
        this.selectedSongMap = {};
        return;
      }
      var nextMap = {};
      for (var i = 0; i < list.length; i++) {
        if (list[i] && list[i].song_mid) nextMap[list[i].song_mid] = true;
      }
      this.selectedSongMap = nextMap;
    },
    getSelectedSongs: function () {
      var list = this.displaySongs || [];
      var result = [];
      for (var i = 0; i < list.length; i++) {
        if (list[i] && list[i].song_mid && this.selectedSongMap && this.selectedSongMap[list[i].song_mid]) {
          result.push(list[i]);
        }
      }
      return result;
    },
    getQualityFallbacks: function (preferred) {
      var order = ['flac', '320', '128', 'm4a'];
      var first = preferred || '128';
      var result = [];
      if (order.indexOf(first) === -1) first = '128';
      result.push(first);
      for (var i = 0; i < order.length; i++) {
        if (order[i] !== first) result.push(order[i]);
      }
      return result;
    },
    fetchSongUrlWithFallbacks: function (song, preferredQuality) {
      var self = this;
      var qualities = self.getQualityFallbacks(preferredQuality);
      var creds = (self.credentials && self.credentials.music_key) ? self.credentials : null;
      var tryAt = function (idx) {
        if (idx >= qualities.length) {
          return Promise.resolve({ ok: false, quality: '', error: '无可用播放地址' });
        }
        var quality = qualities[idx];
        var body = {
          song_mid: song.song_mid,
          media_mid: song.media_mid || song.song_mid,
          quality: quality
        };
        if (creds) {
          body.music_key = creds.music_key;
          body.music_id = creds.music_id;
          body.qq_number = creds.qq_number;
          body.openid = creds.openid;
        }
        return self.Fetch.fetch(self.baseUrl + '/music/song/url', {
          method: 'POST', timeout: 15,
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(body)
        }).then(function (res) {
          if (!res.ok) return tryAt(idx + 1);
          var data = null;
          try { data = JSON.parse(self.resText(res)); } catch (e) { return tryAt(idx + 1); }
          if (data && data.code === 1 && data.data && data.data.has_url && data.data.play_url) {
            return {
              ok: true,
              quality: quality,
              play_url: data.data.play_url
            };
          }
          return tryAt(idx + 1);
        }).catch(function () {
          return tryAt(idx + 1);
        });
      };
      return tryAt(0);
    },
    openDownloadDirPicker: function () {
      var self = this;
      var eventName = 'music_folder_picker';
      var handler = function (e) {
        $falcon.off(eventName, handler);
        var path = '';
        if (e && e.data && e.data.path) path = e.data.path;
        else if (e && e.path) path = e.path;
        if (path) {
          self.saveDownloadDir(String(path));
          self.showToast('下载目录已切换');
        }
      };
      $falcon.on(eventName, handler);
      $falcon.navTo('tools_files', {
        mode: 'pick_dir',
        event: eventName,
        title: '选择音乐下载目录',
        initialPath: self.downloadDir
      });
    },

    // 外部页面（文件管理器等）发来的播放请求
    _handleExternalSong: function (song) {
      if (!song || !song.song_mid) return;
      this.currentSong = song;
      this.selectedQuality = song.quality || '128';
      this.songUrl = '';
      this.lyricText = '';
      // 外部页面发来的 play_list / play_song 已由桌面 musicMixin 接管实际播放，
      // 这里仅同步页面状态，避免重复触发一次播放导致本地首曲异常。
    },

    // 触发实际播放（远程 URL）
    // 通过 music_command 事件委托给桌面 musicMixin
    _doPlay: function (playUrl) {
      var self = this;
      self.songUrl = playUrl;

      self.nowPlaying = {
        song_mid: self.currentSong.song_mid,
        title: self.currentSong.title,
        singer_text: self.currentSong.singer_text,
        cover: self.currentSong.cover,
        duration: self.currentSong.duration,
        quality: self.selectedQuality || '128',
        play_url: playUrl
      };

      self.saveListenHistory(self.currentSong, playUrl);

      try {
        if (self.Dbase) {
          self.Dbase.write('system_current_song', {
            id: self.currentSong.song_mid || playUrl,
            name: (self.currentSong.title || '') + (self.currentSong.singer_text ? (' - ' + self.currentSong.singer_text) : ''),
            url: playUrl,
            cover: self.currentSong.cover || '',
            duration: self.currentSong.duration || 0,
            quality: self.selectedQuality || '128',
            ts: Date.now()
          });
        }

        // 发送播放命令给桌面 musicMixin
        if (typeof $falcon !== 'undefined' && $falcon.trigger) {
          $falcon.trigger('music_command', {
            action: 'play_song',
            replaceQueue: true,
            song: {
              song_mid: self.currentSong.song_mid,
              media_mid: self.currentSong.media_mid || '',
              title: self.currentSong.title || '',
              singer_text: self.currentSong.singer_text || '',
              cover: self.currentSong.cover || '',
              duration: self.currentSong.duration || 0,
              play_url: playUrl
            }
          });
        }

        if (self.$page && typeof self.$page.finish === 'function') {
          self.$page.finish();
        }
      } catch (e) {}
    },

    playSong: function () {
      if (!this.Fetch || !this.currentSong.song_mid) return;
      var self = this;
      self.songUrl = '获取播放地址...';

      self.fetchSongUrlWithFallbacks(self.currentSong, self.selectedQuality).then(function (result) {
        if (!result || !result.ok || !result.play_url) {
          self.songUrl = (self.selectedQuality === 'flac' || self.selectedQuality === '320')
            ? '当前音质不可用，且无可降级播放地址'
            : '无播放地址';
          return;
        }

        self.selectedQuality = result.quality;
        self._doPlay(result.play_url);
      }).catch(function (err) {
        self.songUrl = err.message || String(err);
      });
    },

    playNextSong: function () {
      if (!this.Fetch || !this.currentSong.song_mid) return;
      var self = this;
      self.fetchSongUrlWithFallbacks(self.currentSong, self.selectedQuality).then(function (result) {
        if (!result || !result.ok || !result.play_url) {
          self.showToast('无可用播放地址');
          return;
        }
        try {
          if (typeof $falcon !== 'undefined' && $falcon.trigger) {
            $falcon.trigger('music_command', {
              action: 'insert_next',
              song: {
                song_mid: self.currentSong.song_mid,
                media_mid: self.currentSong.media_mid || '',
                title: self.currentSong.title || '',
                singer_text: self.currentSong.singer_text || '',
                cover: self.currentSong.cover || '',
                duration: self.currentSong.duration || 0,
                play_url: result.play_url
              }
            });
          }
          self.showToast('已插入下一首');
          self.showSongModal = false;
        } catch (e) { self.showToast('操作失败'); }
      }).catch(function () { self.showToast('获取地址失败'); });
    },

    addToQueue: function () {
      if (!this.Fetch || !this.currentSong.song_mid) return;
      var self = this;
      self.fetchSongUrlWithFallbacks(self.currentSong, self.selectedQuality).then(function (result) {
        if (!result || !result.ok || !result.play_url) {
          self.showToast('无可用播放地址');
          return;
        }
        try {
          if (typeof $falcon !== 'undefined' && $falcon.trigger) {
            $falcon.trigger('music_command', {
              action: 'append_queue',
              songs: [{
                song_mid: self.currentSong.song_mid,
                media_mid: self.currentSong.media_mid || '',
                title: self.currentSong.title || '',
                singer_text: self.currentSong.singer_text || '',
                cover: self.currentSong.cover || '',
                duration: self.currentSong.duration || 0,
                play_url: result.play_url
              }]
            });
          }
          self.showToast('已加入播放列表');
          self.showSongModal = false;
        } catch (e) { self.showToast('操作失败'); }
      }).catch(function () { self.showToast('获取地址失败'); });
    },

    showLyric: function () {
      if (!this.Fetch || !this.currentSong.song_mid) return;
      var self = this;
      self.lyricText = '加载歌词...';
      self.songUrl = '';

      var p = self.Fetch.fetch(
        self.baseUrl + '/music/lyric/' + self.currentSong.song_mid,
        { method: 'GET', timeout: 10 }
      );

      p.then(function (res) {
        if (res.ok) {
          var data = JSON.parse(self.resText(res));
          if (data.code === 1 && data.data && data.data.lyric) {
            var raw = data.data.lyric;
            var lines = raw.split('\n');
            var clean = [];
            for (var i = 0; i < lines.length && clean.length < 20; i++) {
              var line = lines[i].replace(/\[\d+:\d+\.\d+\]/g, '').trim();
              if (line) clean.push(line);
            }
            self.lyricText = clean.join('\n');
          } else {
            self.lyricText = '暂无歌词';
          }
        } else {
          self.lyricText = '获取失败';
        }
      }).catch(function (err) {
        self.lyricText = err.message || String(err);
      });
    },

    // ===== 下载 =====
    asyncRunShell: function (cmd) {
      if (!this.shellReady) return Promise.resolve({ code: -1, output: 'Shell not ready' });
      try {
        var res = this.shell.exec(cmd);
        if (res && typeof res.then === 'function') {
          return res.then(function (r) {
            return { code: r.code || 0, output: typeof r === 'string' ? r : (r.output || '') };
          });
        }
        return Promise.resolve({ code: res.code || 0, output: typeof res === 'string' ? res : (res.output || '') });
      } catch (e) { return Promise.resolve({ code: -1, output: e.message || String(e) }); }
    },
    log: function (msg) {
      var line = new Date().toISOString() + ' ' + msg + '\n';
      if (this.shellReady) {
        var escaped = line.replace(/'/g, "'\\''");
        this.shell.exec("mkdir -p /userdata/applog && printf '%s' '" + escaped + "' >> /userdata/applog/loli_s6_dev.txt");
      }
      console.log(msg);
    },
    getSafeName: function (title, singer) {
      var base = (title || '') + (singer ? (' - ' + singer) : '');
      return base.replace(/[\\/:*?"<>|'&$;`]+/g, '_').replace(/\s+/g, ' ').trim().substring(0, 80) || '未命名';
    },
    getExtFromUrl: function (url) {
      try {
        var u = url.split('?')[0].split('#')[0];
        var idx = u.lastIndexOf('.');
        if (idx > 0) { var ext = u.substring(idx + 1).toLowerCase(); if (ext.length >= 2 && ext.length <= 5) return ext; }
      } catch (e) {} return 'mp3';
    },
    formatDownloadTaskStatus: function (task) {
      if (task.status === 'paused') return '已暂停';
      if (task.status === 'paused') return '#636366';
      if (!task) return '';
      if (task.status === 'downloading') return task.progress_text || '下载中...';
      if (task.status === 'pending') return task.progress_text || '等待下载';
      if (task.status === 'success') return '下载成功';
      if (task.status === 'failed') return task.progress_text || '下载失败';
      return task.status || '';
    },
    getDownloadTaskProgress: function (task) {
      if (!task) return 0;
      if (task.status === 'success') return 100;
      var pct = typeof task.progress_pct === 'number' ? task.progress_pct : 0;
      if (pct < 0) pct = 0;
      if (pct > 100) pct = 100;
      return pct;
    },
    getDownloadTaskProgressLabel: function (task) {
      if (!task) return '0%';
      if (task.status === 'pending') return '等待中';
      if (task.status === 'success') return '100%';
      if (task.status === 'failed') {
        if (typeof task.progress_pct === 'number' && task.progress_pct > 0) {
          return task.progress_pct + '%';
        }
        return '失败';
      }
      if (typeof task.progress_pct === 'number' && task.progress_pct > 0) {
        return task.progress_pct + '%';
      }
      return '--';
    },
    getDownloadTaskProgressClass: function (task) {
      if (!task) return '';
      if (task.status === 'success') return 'progress-fill-success';
      if (task.status === 'failed') return 'progress-fill-failed';
      if (task.status === 'downloading') return 'progress-fill-active';
      return 'progress-fill-pending';
    },
    getDownloadTaskStatusColor: function (task) {
      if (task.status === 'paused') return '已暂停';
      if (task.status === 'paused') return '#636366';
      if (!task) return '#7c8598';
      if (task.status === 'success') return '#30d158';
      if (task.status === 'failed') return '#ff453a';
      if (task.status === 'downloading') return '#0a84ff';
      return '#7c8598';
    },
    makeDownloadTaskId: function () {
      return 'dl_' + Date.now() + '_' + Math.floor(Math.random() * 100000);
    },
    createDownloadTask: function (song, options) {
      var opt = options || {};
      return {
        id: this.makeDownloadTaskId(),
        song_mid: song.song_mid,
        media_mid: song.media_mid || song.song_mid,
        title: song.title || '',
        singer_text: song.singer_text || '',
        album_name: song.album_name || '',
        cover: song.cover || '',
        duration: song.duration || 0,
        quality: opt.quality || this.selectedQuality,
        source: opt.source || 'single',
        status: 'pending',
        progress_text: '等待下载',
        progress_pct: 0,
        progress_downloaded: 0,
        progress_total: 0,
        error: '',
        dest: '',
        created_at: Date.now(),
        updated_at: Date.now(),
        retry_count: 0,
        priority: typeof opt.priority === 'number' ? opt.priority : 0,
        batch_run_id: opt.batchRunId || ''
      };
    },
    updateDownloadTask: function (taskId, patch, options) {
      var opt = options || {};
      var changed = false;
      this.downloadTasks = (this.downloadTasks || []).map(function (task) {
        if (task.id !== taskId) return task;
        changed = true;
        return Object.assign({}, task, patch || {}, { updated_at: Date.now() });
      });
      if (changed && opt.persist !== false) this.saveDownloadTasks();
      if (changed && opt.pump) this.pumpDownloadQueue();
    },
    removeDownloadTask: function (taskId) {
      var list = this.downloadTasks || [];
      var next = [];
      for (var i = 0; i < list.length; i++) {
        if (list[i].id !== taskId) next.push(list[i]);
      }
      this.downloadTasks = next;
      this.saveDownloadTasks();
      this.refreshBatchRunState();
    },
    clearCompletedDownloadTasks: function () {
      var list = this.downloadTasks || [];
      this.downloadTasks = list.filter(function (task) { return task.status !== 'success'; });
      this.saveDownloadTasks();
    },
    retryDownloadTask: function (taskId) {
      var list = this.downloadTasks || [];
      for (var i = 0; i < list.length; i++) {
        if (list[i].id === taskId && list[i].status === 'failed') {
          var retryCount = (list[i].retry_count || 0) + 1;
          this.updateDownloadTask(taskId, {
            status: 'pending',
            progress_text: '等待重试',
            progress_pct: 0,
            progress_downloaded: 0,
            progress_total: 0,
            error: '',
            dest: '',
            retry_count: retryCount
          });
          break;
        }
      }
      this.pumpDownloadQueue();
    },
    retryFailedDownloadTasks: function () {
      var changed = false;
      var list = this.downloadTasks || [];
      this.downloadTasks = list.map(function (task) {
        if (task.status !== 'failed') return task;
        changed = true;
        return Object.assign({}, task, {
          status: 'pending',
          progress_text: '等待重试',
          progress_pct: 0,
          progress_downloaded: 0,
          progress_total: 0,
          error: '',
          dest: '',
          retry_count: (task.retry_count || 0) + 1,
          updated_at: Date.now()
        });
      });
      if (changed) {
        this.saveDownloadTasks();
        this.pumpDownloadQueue();
      }
    },
    queueSongsForDownload: function (songs, options) {
      var list = Array.isArray(songs) ? songs : [];
      var opt = options || {};
      var created = [];
      for (var i = 0; i < list.length; i++) {
        if (!list[i] || !list[i].song_mid) continue;
        created.push(this.createDownloadTask(list[i], opt));
      }
      if (!created.length) return [];
      this.downloadTasks = (this.downloadTasks || []).concat(created);
      this.saveDownloadTasks();
      this.pumpDownloadQueue();
      return created;
    },
    getNextPendingDownloadTask: function () {
      var pending = (this.downloadTasks || []).filter(function (task) { return task.status === 'pending'; });
      pending.sort(function (a, b) {
        var ap = typeof a.priority === 'number' ? a.priority : 0;
        var bp = typeof b.priority === 'number' ? b.priority : 0;
        if (ap !== bp) return bp - ap;
        return (a.created_at || 0) - (b.created_at || 0);
      });
      return pending.length ? pending[0] : null;
    },
    pumpDownloadQueue: function () {
      var self = this;
      var limit = self.normalizeBatchDownloadConcurrency(self.batchDownloadConcurrency);
      var active = (self.downloadTasks || []).filter(function (task) { return task.status === 'downloading'; }).length;
      while (active < limit) {
        var next = self.getNextPendingDownloadTask();
        if (!next) break;
        active += 1;
        self.runDownloadTask(next.id);
      }
      self.refreshBatchRunState();
    },
    runDownloadTask: function (taskId) {
      var self = this;
      var task = null;
      var list = self.downloadTasks || [];
      for (var i = 0; i < list.length; i++) {
        if (list[i].id === taskId) {
          task = list[i];
          break;
        }
      }
      if (!task || task.status !== 'pending') return;
      self.updateDownloadTask(taskId, {
        status: 'downloading',
        progress_text: '获取地址中...',
        progress_pct: 0,
        progress_downloaded: 0,
        progress_total: 0,
        error: ''
      });
      self.downloadSongAsset(task, task.quality, function (progress) {
        var patch = {};
        if (typeof progress === 'string') {
          patch.progress_text = progress;
        } else if (progress && typeof progress === 'object') {
          if (progress.text) patch.progress_text = progress.text;
          if (typeof progress.pct === 'number') patch.progress_pct = progress.pct;
          if (typeof progress.downloaded === 'number') patch.progress_downloaded = progress.downloaded;
          if (typeof progress.total === 'number') patch.progress_total = progress.total;
        }
        self.updateDownloadTask(taskId, patch, { persist: false });
        if (self.showSongModal && self.currentSong && self.currentSong.song_mid === task.song_mid) {
          self.songUrl = patch.progress_text || self.songUrl;
        }
        }).then(function (result) {
          if (result && result.ok) {
            self.updateDownloadTask(taskId, {
              status: 'success',
              progress_text: '下载成功',
              progress_pct: 100,
              error: '',
              dest: result.dest || ''
            });
            if (self.showSongModal && self.currentSong && self.currentSong.song_mid === task.song_mid) {
              self.songUrl = '下载成功: ' + (result.dest || '');
            }
          } else {
            self.updateDownloadTask(taskId, {
              status: 'failed',
              progress_text: '下载失败',
              error: result && result.error ? result.error : '下载失败'
            });
            if (self.showSongModal && self.currentSong && self.currentSong.song_mid === task.song_mid) {
              self.songUrl = result && result.error ? result.error : '下载失败';
            }
          }
        self.pumpDownloadQueue();
        }).catch(function (err) {
          self.updateDownloadTask(taskId, {
          status: 'failed',
          progress_text: '下载失败',
          error: err && err.message ? err.message : String(err)
        });
        if (self.showSongModal && self.currentSong && self.currentSong.song_mid === task.song_mid) {
          self.songUrl = err && err.message ? err.message : String(err);
        }
        self.pumpDownloadQueue();
      }).catch(function (err) {        
      });
    },
    refreshBatchRunState: function () {
      if (!this.currentBatchRunId) return;
      var runId = this.currentBatchRunId;
      var runTasks = (this.downloadTasks || []).filter(function (task) { return task.batch_run_id === runId; });
      if (!runTasks.length) {
        this.currentBatchRunId = '';
        this.batchDownloadRunning = false;
        return;
      }
      var remaining = 0;
      var success = 0;
      var failed = 0;
      for (var i = 0; i < runTasks.length; i++) {
        if (runTasks[i].status === 'pending' || runTasks[i].status === 'downloading') remaining++;
        if (runTasks[i].status === 'success') success++;
        if (runTasks[i].status === 'failed') failed++;
      }
      var completed = runTasks.length - remaining;
      this.batchDownloadStats = {
        total: runTasks.length,
        completed: completed,
        success: success,
        failed: failed
      };
      this.batchStatusText = '批量下载 ' + completed + '/' + runTasks.length + ' · 成功 ' + success + ' · 失败 ' + failed;
      if (remaining > 0) {
        this.batchDownloadRunning = true;
        return;
      }
      this.batchDownloadRunning = false;
      this.currentBatchRunId = '';
      if (this.batchAutoExit) {
        this.batchSelectMode = false;
        this.selectedSongMap = {};
      }
      this.showToast('批量下载完成：成功 ' + success + ' 首，失败 ' + failed + ' 首');
    },
    buildSongUrlBody: function (song, quality) {
      var body = {
        song_mid: song.song_mid,
        media_mid: song.media_mid || song.song_mid,
        quality: quality || this.selectedQuality
      };
      if (this.credentials) Object.assign(body, this.credentials);
      return body;
    },
    fetchDownloadUrl: function (song, quality) {
      var self = this;
      if (!self.Fetch || !song || !song.song_mid) {
        return Promise.resolve({ ok: false, error: '网络模块不可用' });
      }
      return self.Fetch.fetch(self.baseUrl + '/music/song/url', {
        method: 'POST', timeout: 15,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(self.buildSongUrlBody(song, quality))
      }).then(function (res) {
        if (!res.ok) return { ok: false, error: 'HTTP ' + res.status };
        var data;
        try { data = JSON.parse(self.resText(res)); } catch (e) { return { ok: false, error: '响应解析失败' }; }
        if (!data || data.code !== 1 || !data.data || !data.data.play_url) {
          return { ok: false, error: data && data.error ? data.error : '无播放地址，无法下载' };
        }
        return { ok: true, url: data.data.play_url };
      }).catch(function (err) {
        return { ok: false, error: err.message || String(err) };
      });
    },
    ensureDownloadDir: function (dir) {
      if (this.shellReady) {
        return this.asyncRunShell('mkdir -p "' + dir + '"').then(function () { return true; });
      }
      return Promise.resolve(true);
    },
    downloadByShell: function (url, dest) {
      var self = this;
      if (!self.shellReady) return Promise.resolve({ ok: false, error: '下载不可用（无 Shell/downloadToFile）' });
      var dCmd = 'sh -c \'curl -L -k -s --retry 3 --connect-timeout 10 -o "' + dest + '" "' + url + '" || wget -q -t 3 -T 15 -O "' + dest + '" "' + url + '"; if [ -s "' + dest + '" ]; then echo "DL_SUCCESS"; else rm -f "' + dest + '"; echo "DL_FAILED"; fi\'';
      return self.asyncRunShell(dCmd).then(function (r) {
        var out = r.output || '';
        if (out.indexOf('DL_SUCCESS') > -1) return { ok: true };
        return { ok: false, error: '下载失败，文件不完整或网络超时' };
      });
    },
    downloadByNative: function (url, dest, onProgress) {
      var self = this;
      if (!self.Fetch || typeof self.Fetch.downloadToFile !== 'function') {
        return Promise.resolve({ ok: false, error: 'downloadToFile 不可用' });
      }
      return new Promise(function (resolve) {
        var handle = null;
        var timer = null;
        var finished = false;
        var finish = function (result) {
          if (finished) return;
          finished = true;
          if (timer) clearInterval(timer);
          try { if (handle) handle.destroy(); } catch (e) {}
          resolve(result);
        };

        try {
          handle = self.Fetch.downloadToFile(url, dest, { timeout: 300 });
        } catch (e) {
          finish({ ok: false, error: e.message || String(e) });
          return;
        }

        timer = setInterval(function () {
          try {
            var events = handle.poll();
            for (var i = 0; i < events.length; i++) {
              var evt = events[i];
              if (evt.type === 'progress') {
                if (onProgress) {
                  if (evt.total > 0) {
                    var pct = Math.floor(evt.downloaded / evt.total * 100);
                    onProgress({
                      text: '下载中(' + pct + '%)...',
                      pct: pct,
                      downloaded: evt.downloaded,
                      total: evt.total
                    });
                  } else {
                    var kb = Math.floor(evt.downloaded / 1024);
                    onProgress({
                      text: '下载中(' + kb + 'KB)...',
                      pct: 0,
                      downloaded: evt.downloaded,
                      total: 0
                    });
                  }
                }
              } else if (evt.type === 'done') {
                finish({ ok: true });
                return;
              } else if (evt.type === 'error') {
                finish({ ok: false, error: evt.error || '未知错误' });
                return;
              }
            }
            if (handle.isFinished()) finish({ ok: true });
          } catch (e) {
            finish({ ok: false, error: e.message || String(e) });
          }
        }, 500);
      });
    },
    downloadSongAsset: function (song, quality, onProgress) {
      var self = this;
      if (!song || !song.song_mid) return Promise.resolve({ ok: false, error: '歌曲信息不完整' });
      if (!self.Fetch) return Promise.resolve({ ok: false, error: '网络模块不可用' });

      var dir = self.downloadDir || '/userdisk/Music/loli';
      var fileNameBase = self.getSafeName(song.title, song.singer_text);

      return self.fetchDownloadUrl(song, quality).then(function (info) {
        if (!info.ok || !info.url) return info;
        var ext = self.getExtFromUrl(info.url);
        var dest = dir + '/' + fileNameBase + '.' + ext;
        return self.ensureDownloadDir(dir).then(function () {
          var downloader = (self.Fetch && typeof self.Fetch.downloadToFile === 'function')
            ? self.downloadByNative(info.url, dest, onProgress)
            : self.downloadByShell(info.url, dest);
          return downloader.then(function (result) {
            if (!result.ok) return result;
            self.downloadLyricForSong(song, dir, fileNameBase);
            return {
              ok: true,
              dest: dest,
              play_url: info.url
            };
          });
        });
      });
    },
    downloadSong: function () {
      if (!this.currentSong || !this.currentSong.song_mid) return;
      this.songUrl = '已加入下载队列...';
      this.queueSongsForDownload([this.currentSong], {
        quality: this.selectedQuality,
        source: 'single',
        priority: 100
      });
    },

    // 使用 Fetch.downloadToFile 原生 API 下载，通过 poll() 拉取进度，不阻塞 JS 线程
    downloadSongNative: function () {
      this.downloadSong();
    },

    downloadLyric: function (dir, fileNameBase) {
      this.downloadLyricForSong(this.currentSong, dir, fileNameBase);
    },
    downloadLyricForSong: function (song, dir, fileNameBase) {
      if (!song || !song.song_mid || !this.Fetch || !this.shellReady) return;
      var self = this;
      var lrcPath = dir + '/' + fileNameBase + '.lrc';
      self.Fetch.fetch(self.baseUrl + '/music/lyric/' + song.song_mid, { method: 'GET', timeout: 10 }).then(function(res) {
         if (res.ok) {
           var data = null;
           try { data = JSON.parse(self.resText(res)); } catch(e){}
           if (data && data.code === 1 && data.data && data.data.lyric) {
             var raw = data.data.lyric;
             var b64Chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
             var utf8 = unescape(encodeURIComponent(raw));
             var b64 = '';
             for (var i=0; i<utf8.length; i+=3) {
               var c1 = utf8.charCodeAt(i);
               var c2 = i+1<utf8.length ? utf8.charCodeAt(i+1) : NaN;
               var c3 = i+2<utf8.length ? utf8.charCodeAt(i+2) : NaN;
               var e1 = c1 >> 2;
               var e2 = ((c1 & 3) << 4) | (isNaN(c2) ? 0 : (c2 >> 4));
               var e3 = isNaN(c2) ? 64 : (((c2 & 15) << 2) | (isNaN(c3) ? 0 : (c3 >> 6)));
               var e4 = isNaN(c3) ? 64 : (c3 & 63);
               b64 += b64Chars.charAt(e1) + b64Chars.charAt(e2) + (isNaN(c2)?'=':b64Chars.charAt(e3)) + (isNaN(c3)?'=':b64Chars.charAt(e4));
             }
             self.asyncRunShell('echo "' + b64 + '" | base64 -d > "' + lrcPath + '"');
           }
         }
      });
    },
    startBatchDownload: function () {
      if (this.batchDownloadRunning) {
        this.showToast('批量下载进行中');
        return;
      }
      var selectedSongs = this.getSelectedSongs();
      if (!selectedSongs.length) {
        this.showToast('先选择要下载的歌曲');
        return;
      }
      var runId = 'batch_' + Date.now();
      this.currentBatchRunId = runId;
      this.batchDownloadRunning = true;
      this.batchDownloadStats = {
        total: selectedSongs.length,
        completed: 0,
        success: 0,
        failed: 0
      };
      this.batchStatusText = '批量下载 0/' + selectedSongs.length + ' · 成功 0 · 失败 0';
      this.queueSongsForDownload(selectedSongs, {
        quality: this.batchDownloadQuality,
        source: 'batch',
        priority: 10,
        batchRunId: runId
      });
      if (!this.batchAutoExit) {
        this.showToast('已加入下载队列，完成后保留多选');
      }
    },

    // ===== 歌单操作 =====

    /* 点击歌单：切换到内嵌分栏详情视图 */
    onPlaylistClick: function (pl) {
      if (!this.Fetch) return;
      var self = this;

      // 记录上一个 tab，返回时恢复
      self.prevTab = (self.tab === 'playlist_detail') ? self.prevTab : self.tab;
      self.tab = 'playlist_detail';
      self.isLoading = true;

      self.playlistDetail = {
        title: pl.title,
        cover: pl.cover,
        creator: pl.creator,
        song_count: pl.song_cnt || 0
      };
      self.playlistSongs = [];

      // 我喜欢走收藏接口，num=1000 加载全量
      if (pl.dir_id === 201 && self.credentials && self.credentials.music_key) {
        var body = JSON.parse(JSON.stringify(self.credentials));
        body.page = 1;
        body.num = 1000;

        self.Fetch.fetch(self.baseUrl + '/music/user/favorites', {
          method: 'POST', timeout: 20,
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(body)
        }).then(function (res) {
          self.isLoading = false;
          if (res.ok) {
            var data = JSON.parse(self.resText(res));
            if (data.code === 1 && data.data) {
              self.playlistSongs = data.data.songs || [];
              self.playlistDetail.song_count = data.data.total || self.playlistSongs.length;
            }
          }
        }).catch(function () { self.isLoading = false; });
        return;
      }

      var pid = pl.playlist_id || pl.tid;
      if (!pid) { self.isLoading = false; return; }

      self.Fetch.fetch(
        self.baseUrl + '/music/playlist/' + pid + '?num=1000',
        { method: 'GET', timeout: 15 }
      ).then(function (res) {
        self.isLoading = false;
        if (res.ok) {
          var data = JSON.parse(self.resText(res));
          if (data.code === 1 && data.data) {
            self.playlistDetail = {
              title: data.data.title || pl.title,
              cover: data.data.cover || pl.cover,
              creator: data.data.creator || pl.creator,
              song_count: data.data.song_count || 0
            };
            self.playlistSongs = data.data.songs || [];
          }
        }
      }).catch(function () { self.isLoading = false; });
    },

    closePlaylistDetail: function () {
      this.tab = this.prevTab || 'mine_playlists';
      this.playlistSongs = [];
    },

    playAllPlaylist: function () {
      if (this.playlistSongs.length === 0) return;
      this.playQueue = this.playlistSongs.slice();
      this.playQueueIdx = 0;
      this.currentSong = this.playQueue[0];
      this.songUrl = '';
      this.lyricText = '';
      this.showSongModal = false;
      try {
        if (typeof $falcon !== 'undefined' && $falcon.trigger) {
          $falcon.trigger('music_command', {
            action: 'play_list',
            list: this.playlistSongs.slice(),
            startIdx: 0
          });
        }
        if (this.$page && typeof this.$page.finish === 'function') {
          this.$page.finish();
        }
      } catch (e) {}
    },

    // ===== 正在播放 =====
    openNowPlaying: function () {
      if (!this.nowPlaying.title) return;
      this.showNowModal = true;
    },
    replayCurrent: function () {
      if (!this.nowPlaying.play_url) return;
      try {
        if (typeof $falcon !== 'undefined' && $falcon.trigger) {
          $falcon.trigger('music_command', {
            action: 'play_song',
            song: {
              song_mid: this.nowPlaying.song_mid || this.nowPlaying.play_url,
              title: this.nowPlaying.title || '',
              singer_text: this.nowPlaying.singer_text || '',
              cover: this.nowPlaying.cover || '',
              duration: this.nowPlaying.duration || 0,
              play_url: this.nowPlaying.play_url
            }
          });
        }
        if (this.$page && typeof this.$page.finish === 'function') {
          this.$page.finish();
        }
      } catch (e) {}
    },
    playNext: function () {
      if (this.playQueue.length === 0) return;
      this.playQueueIdx = (this.playQueueIdx + 1) % this.playQueue.length;
      this.currentSong = this.playQueue[this.playQueueIdx];
      this.showNowModal = false;
      this.songUrl = '';
      this.lyricText = '';
      this.showSongModal = true;
    },
    jumpToQueue: function (idx) {
      if (idx < 0 || idx >= this.playQueue.length) return;
      this.playQueueIdx = idx;
      this.currentSong = this.playQueue[idx];
      this.showNowModal = false;
      this.songUrl = '';
      this.lyricText = '';
      this.showSongModal = true;
    },

    // ===== 历史记录 =====
    saveListenHistory: function (s, url) {
      if (!this.Dbase || !s) return;
      try {
        var key = 'qqmusic_listen_history';
        var list = this.Dbase.read(key);
        if (!Array.isArray(list)) list = [];
        var mid = s.song_mid || '';
        if (mid) {
          for (var i = 0; i < list.length; i++) {
            if (list[i] && list[i].song_mid === mid) { list.splice(i, 1); break; }
          }
        }
        list.unshift({
          song_mid: mid, title: s.title || '', singer_text: s.singer_text || '',
          cover: s.cover || '', album_name: s.album_name || '',
          duration: s.duration || 0, play_url: url || '', time: Date.now()
        });
        if (list.length > 300) list = list.slice(0, 300);
        this.Dbase.write(key, list);
      } catch (e) {}
    },

    clearListenHistory: function () {
      if (!this.Dbase) return;
      try {
        this.Dbase.write('qqmusic_listen_history', []);
        this.songs = [];
        this.tipText = '历史已清空';
      } catch (e) {}
    },

    deleteHistoryItem: function (song_mid) {
      if (!this.Dbase) return;
      try {
        var list = this.Dbase.read('qqmusic_listen_history');
        if (!Array.isArray(list)) return;
        list = list.filter(function(item) { return item.song_mid !== song_mid; });
        this.Dbase.write('qqmusic_listen_history', list);
        this.songs = this.songs.filter(function(s) { return s.song_mid !== song_mid; });
      } catch (e) {}
    },

    loadHistory: function () {
      if (!this.Dbase) {
        this.tipText = '无历史记录';
        this.songs = [];
        return;
      }
      try {
        var list = this.Dbase.read('qqmusic_listen_history');
        if (!Array.isArray(list) || list.length === 0) {
          this.tipText = '无历史记录';
          this.songs = [];
          return;
        }
        this.songs = list.map(function (item) {
          return {
            song_mid: item.song_mid,
            title: item.title,
            singer_text: item.singer_text,
            cover: item.cover,
            album_name: item.album_name,
            duration: item.duration
          };
        });
        this.tipText = '';
      } catch (e) {
        this.tipText = '读取失败';
        this.songs = [];
      }
    }
  },

  beforeDestroy: function () {
    this.stopPolling();
    if (this.toastTimer) clearTimeout(this.toastTimer);
    if (this._musicCommandHandler && typeof $falcon !== 'undefined' && $falcon.off) {
      $falcon.off('music_command', this._musicCommandHandler);
    }
  }
};
</script>

<style scoped>
.app {
  width: 100vw;
  height: 100vh;
  box-sizing: border-box;
  background-color: #06080d;
  background-image: linear-gradient(to bottom right, #0c1220, #000000);
  flex-direction: row;
  padding: 6px;
  overflow: hidden;
}

.side-rail {
  width: 46px;
  border-radius: 12px;
  background-color: rgba(16, 20, 28, 0.95);
  border-width: 1px;
  border-color: #1f2734;
  justify-content: space-between;
  align-items: center;
  padding-top: 8px;
  padding-bottom: 8px;
  margin-right: 8px;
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
  border-radius: 16px;
  border-width: 1px;
  border-color: #1b2431;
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

.rank-strip {
  flex: 1;
  height: 34px;
}

.top-title-area {
  flex: 1;
  flex-direction: row;
  align-items: center;
  justify-content: space-between;
}

.head-actions {
  flex-direction: row;
  align-items: center;
  margin-left: 8px;
}

.content-title {
  color: #eef2fb;
  font-size: 14px;
  font-weight: 700;
  lines: 1;
  text-overflow: ellipsis;
  flex: 1;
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

.head-action-alt {
  background-color: #30d158;
}

.head-action-muted {
  background-color: #1b2431;
}

.head-action-txt {
  color: #ffffff;
  font-size: 11px;
  font-weight: 600;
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

.content-scroll {
  flex: 1;
}

.batch-bar {
  background-color: rgba(18, 25, 36, 0.92);
  border-width: 1px;
  border-color: #243247;
  border-radius: 12px;
  padding: 9px 10px;
  margin-bottom: 10px;
}

.batch-bar-title {
  color: #f2f6ff;
  font-size: 11px;
  font-weight: 600;
  margin-bottom: 3px;
}

.batch-bar-sub {
  color: #7c8598;
  font-size: 10px;
}

.downloads-wrap {
  padding-bottom: 6px;
}

.download-summary-card {
  background-color: #11161f;
  border-width: 1px;
  border-color: #1f2734;
  border-radius: 14px;
  padding: 10px;
  margin-bottom: 10px;
}

.download-summary-title {
  color: #ffffff;
  font-size: 13px;
  font-weight: 700;
  margin-bottom: 4px;
}

.download-summary-sub {
  color: #7c8598;
  font-size: 10px;
  margin-bottom: 2px;
}

.progress-block {
  margin-top: 4px;
  margin-bottom: 4px;
}

.progress-block-summary {
  margin-top: 6px;
  margin-bottom: 6px;
}

.progress-track {
  width: 100%;
  height: 6px;
  border-radius: 999px;
  background-color: #1b2431;
  overflow: hidden;
}

.progress-fill {
  height: 100%;
  border-radius: 999px;
  background-color: #50627f;
}

.progress-fill-summary {
  background-color: #30d158;
}

.progress-fill-active {
  background-color: #0a84ff;
}

.progress-fill-success {
  background-color: #30d158;
}

.progress-fill-failed {
  background-color: #ff453a;
}

.progress-fill-pending {
  background-color: #50627f;
}

.progress-label {
  color: #9eabc1;
  font-size: 9px;
  margin-top: 4px;
}

.empty-downloads {
  height: 120px;
}

.download-task-card {
  flex-direction: row;
  align-items: center;
  background-color: #11161f;
  border-width: 1px;
  border-color: #1f2734;
  border-radius: 14px;
  padding: 10px;
  margin-bottom: 10px;
}

.download-task-cover {
  width: 58px;
  height: 58px;
  border-radius: 10px;
  background-color: #262d3a;
  margin-right: 10px;
}

.download-task-main {
  flex: 1;
  min-width: 0px;
}

.download-task-title {
  color: #ffffff;
  font-size: 12px;
  font-weight: 700;
  lines: 1;
  text-overflow: ellipsis;
  margin-bottom: 3px;
}

.download-task-sub {
  color: #7c8598;
  font-size: 10px;
  lines: 1;
  text-overflow: ellipsis;
  margin-bottom: 3px;
}

.download-task-status {
  font-size: 10px;
  font-weight: 600;
  margin-bottom: 3px;
}

.download-task-path {
  color: #97a3b8;
  font-size: 9px;
  lines: 2;
  text-overflow: ellipsis;
}

.download-task-path-error {
  color: #ff8b84;
}

.download-task-actions {
  margin-left: 8px;
  align-items: flex-end;
}

.download-mini-btn {
  min-width: 54px;
  height: 24px;
  border-radius: 12px;
  background-color: #1b2431;
  justify-content: center;
  align-items: center;
  padding-left: 10px;
  padding-right: 10px;
  margin-bottom: 6px;
}

.download-mini-btn-primary {
  background-color: #0a84ff;
}

.download-mini-btn-txt {
  color: #ffffff;
  font-size: 10px;
  font-weight: 600;
}

.mine-row {
  flex-direction: row;
  justify-content: space-between;
  padding-top: 6px;
}

.mine-card {
  flex: 1;
  height: 120px;
  background-color: #11161f;
  border-width: 1px;
  border-color: #1f2734;
  border-radius: 14px;
  padding: 10px;
  box-sizing: border-box;
  margin-right: 8px;
}

.mine-card:last-child {
  margin-right: 0;
}

.mine-card:active {
  background-color: #182130;
}

.mine-card-top {
  flex-direction: row;
  justify-content: space-between;
  align-items: center;
  margin-bottom: 8px;
}

.mine-card-title {
  color: #f2f6ff;
  font-size: 11px;
  font-weight: 600;
}

.mine-card-dot {
  width: 7px;
  height: 7px;
  border-radius: 4px;
}

.mine-card-main {
  color: #ffffff;
  font-size: 15px;
  font-weight: 700;
  margin-bottom: 4px;
  lines: 1;
  text-overflow: ellipsis;
}

.mine-card-sub {
  color: #727b8e;
  font-size: 9px;
  lines: 2;
  text-overflow: ellipsis;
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
  border-width: 1px;
  border-color: #1f2734;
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

.song-card-wrap {
  position: relative;
}

.song-card-active {
  border-color: #30d158;
}

.song-card-selected {
  border-color: #0a84ff;
  background-color: #162233;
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

.song-select-badge {
  position: absolute;
  top: 6px;
  right: 6px;
  height: 18px;
  min-width: 32px;
  padding-left: 7px;
  padding-right: 7px;
  border-radius: 9px;
  justify-content: center;
  align-items: center;
  background-color: rgba(9, 14, 22, 0.92);
  border-width: 1px;
  border-color: #2a3547;
}

.song-select-badge-active {
  background-color: #0a84ff;
  border-color: #0a84ff;
}

.song-select-badge-txt {
  color: #ffffff;
  font-size: 9px;
  font-weight: 600;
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

/* ===== 弹窗遮罩 ===== */
.ov {
  position: absolute;
  top: 0;
  left: 0;
  right: 0;
  bottom: 0;
  width: 100%;
  height: 100%;
  background-color: rgba(0,0,0,0.85);
  z-index: 999;
  justify-content: center;
  align-items: center;
}

.ov-soft {
  background-color: rgba(0,0,0,0.72);
  width: 100%;
  height: 100%;
}

/* ===== 面板 ===== */
.pn {
  width: 280px;
  max-width: 92%;
  max-height: 88%;
  box-sizing: border-box;
  background-color: #15151A;
  border-radius: 12px;
  border-width: 1px;
  border-color: rgba(255,255,255,0.05);
  padding: 16px;
  overflow: hidden;
}
.pn-now {
  width: 300px;
}
.pn-song {
  width: 500px;
  max-width: 94%;
  max-height: 92%;
  min-height: 248px;
  padding: 14px;
  background-color: #15151A;
  border-radius: 12px;
  box-shadow: 0px 10px 28px rgba(0,0,0,0.35);
}
.song-modal-grid {
  flex-direction: row;
  align-items: stretch;
}
.song-modal-left {
  width: 190px;
  margin-right: 14px;
}
.song-modal-right {
  flex: 1;
  min-width: 0px;
  justify-content: flex-start;
}
.pn-sm {
  width: 280px;
}
.pn-settings {
  height: 72%;
  max-height: 460px;
  min-height: 260px;
}
.settings-scroll {
  flex: 1;
  width: 100%;
  min-height: 0px;
  margin-bottom: 10px;
}
.pn-lg {
  max-height: 240px;
}
.p-title {
  color: #ffffff;
  font-size: 15px;
  font-weight: 600;
  margin-bottom: 6px;
  lines: 2;
  text-overflow: ellipsis;
}
.p-meta {
  color: #7a8297;
  font-size: 11px;
  margin-bottom: 4px;
}

/* 弹窗头部 */
.pm-head {
  flex-direction: row;
  margin-bottom: 10px;
}
.pm-head-song {
  flex-direction: column;
  margin-bottom: 0;
  align-items: stretch;
}
.pm-cover {
  width: 64px;
  height: 64px;
  border-radius: 8px;
  background-color: #273141;
  margin-right: 12px;
}
.pm-cover-lg {
  width: 72px;
  height: 72px;
}
.pm-cover-song {
  width: 150px;
  height: 150px;
  margin-right: 0;
  margin-bottom: 10px;
  align-self: center;
  border-radius: 10px;
}
.pm-info {
  flex: 1;
  justify-content: center;
  min-width: 0px;
}
.pm-info-song {
  width: 100%;
  flex: 0;
  min-height: 56px;
  justify-content: flex-start;
  align-items: center;
}
.pm-info-song .p-title {
  width: 100%;
  text-align: center;
}
.pm-info-song .p-meta {
  width: 100%;
  text-align: center;
}

/* 音质选择 */
.q-row {
  flex-direction: row;
  margin-bottom: 10px;
}
.q-row-song {
  flex-wrap: wrap;
  margin-bottom: 10px;
}
.q-row-setting {
  margin-top: 4px;
  margin-bottom: 8px;
}
.q-btn {
  flex: 1;
  height: 30px;
  background-color: #1c2432;
  border-radius: 6px;
  justify-content: center;
  align-items: center;
  margin-right: 6px;
}
.q-btn:last-child {
  margin-right: 0;
}
.q-row-song .q-btn {
  min-width: 64px;
  margin-bottom: 6px;
}
.q-txt {
  color: #7c8598;
  font-size: 12px;
  font-weight: 500;
}

/* 按钮行 */
.p-btns {
  flex-direction: row;
}
.p-btns-song {
  flex-wrap: wrap;
}
.pb {
  height: 34px;
  justify-content: center;
  align-items: center;
  border-radius: 8px;
  flex: 1;
  margin-right: 6px;
}
.pb:last-child {
  margin-right: 0;
}
.p-btns-song .pb {
  min-width: 84px;
  margin-bottom: 6px;
}
.pb-w {
  background-color: #ffffff;
}
.pb-g {
  background-color: #1c2432;
}
.pb-t {
  color: #ffffff;
  font-size: 13px;
  font-weight: 500;
}
.pb-dark {
  color: #000000;
}
.dl-dir-row {
  margin-top: 6px;
  background-color: #1a2230;
  border-width: 1px;
  border-color: rgba(255,255,255,0.05);
  border-radius: 10px;
  padding: 9px 10px;
}

.setting-card {
  margin-top: 8px;
  background-color: #1a2230;
  border-width: 1px;
  border-color: rgba(255,255,255,0.05);
  border-radius: 10px;
  padding: 9px 10px;
}

.stepper-row {
  flex-direction: row;
  align-items: center;
  justify-content: center;
  margin-top: 4px;
  margin-bottom: 8px;
}

.stepper-btn {
  width: 32px;
  height: 32px;
  border-radius: 8px;
  background-color: #111824;
  justify-content: center;
  align-items: center;
}

.stepper-btn-txt {
  color: #ffffff;
  font-size: 15px;
  font-weight: 700;
}

.stepper-value {
  min-width: 48px;
  height: 32px;
  border-radius: 8px;
  margin-left: 8px;
  margin-right: 8px;
  background-color: #101722;
  justify-content: center;
  align-items: center;
}

.stepper-value-txt {
  color: #f2f6ff;
  font-size: 13px;
  font-weight: 700;
}

.setting-tip {
  color: #7c8598;
  font-size: 10px;
  line-height: 15px;
}

.toggle-row {
  flex-direction: row;
  align-items: center;
  margin-top: 4px;
  margin-bottom: 8px;
}

.toggle-pill {
  height: 30px;
  padding-left: 12px;
  padding-right: 12px;
  border-radius: 15px;
  background-color: #111824;
  justify-content: center;
  align-items: center;
}

.toggle-pill-active {
  background-color: rgba(48,209,88,0.18);
}

.toggle-pill-txt {
  color: #ffffff;
  font-size: 11px;
  font-weight: 600;
}
.dl-dir-label {
  color: #7c8598;
  font-size: 10px;
  margin-bottom: 4px;
}
.dl-dir-path {
  color: #f2f6ff;
  font-size: 11px;
  font-family: monospace;
  lines: 1;
  text-overflow: ellipsis;
  margin-bottom: 7px;
}
.dl-dir-btn {
  align-self: flex-start;
  background-color: rgba(48,209,88,0.14);
  padding: 6px 10px;
  border-radius: 8px;
}
.dl-dir-btn-txt {
  color: #30d158;
  font-size: 11px;
  font-weight: 500;
}
.p-url-song {
  margin-top: 6px;
  min-height: 64px;
  max-height: 132px;
}

/* URL / 歌词 */
.p-url {
  margin-top: 8px;
  background-color: #1a2230;
  padding: 8px;
  border-radius: 8px;
  max-height: 80px;
  width: 100%;
  box-sizing: border-box;
}
.p-url-t {
  color: #0a84ff;
  font-size: 11px;
  lines: 4;
  text-overflow: ellipsis;
}
.p-lyric-t {
  color: #aeaeb2;
  font-size: 11px;
  lines: 6;
  text-overflow: ellipsis;
  line-height: 18px;
}

/* 歌单详情 */
.pq-wrap {
  margin-top: 8px;
}
.pq-label {
  color: #697286;
  font-size: 11px;
  margin-bottom: 4px;
}
.pq-scroll {
  max-height: 60px;
}
.pq-item {
  padding: 4px 8px;
  border-radius: 4px;
  margin-bottom: 2px;
}
.pq-txt {
  color: #7a8297;
  font-size: 11px;
  lines: 1;
  text-overflow: ellipsis;
}

/* 二维码 */
.qr-zone {
  justify-content: center;
  align-items: center;
  margin-bottom: 10px;
  min-height: 110px;
  background-color: #1a2230;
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

/* 调试 */
.dbg {
  background-color: #1a2230;
  border-radius: 8px;
  padding: 6px;
  margin-bottom: 8px;
  max-height: 40px;
}
.settings-dbg {
  margin-bottom: 0;
}
.dbg-t {
  color: #697286;
  font-size: 10px;
  lines: 3;
  text-overflow: ellipsis;
}

.toast-wrap {
  position: absolute;
  left: 50%;
  bottom: 14px;
  transform: translateX(-50%);
  background-color: rgba(255, 255, 255, 0.95);
  padding-left: 12px;
  padding-right: 12px;
  padding-top: 6px;
  padding-bottom: 6px;
  border-radius: 14px;
}

.toast-txt {
  color: #000000;
  font-size: 11px;
  font-weight: 600;
}
</style>

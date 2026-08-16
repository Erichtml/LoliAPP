<template>
  <div class="app" :class="compactPortrait ? 'y07-portrait-page wyyyy-y07-portrait' : ''">
    <div class="side-rail" :class="y07Classes('side-rail')">
      <div class="rail-btn" @click="downloadCurrentSong" :class="y07Classes('rail-btn')">
        <text class="rail-btn-txt" :class="y07Classes('rail-btn-txt')">下</text>
      </div>
      <div class="rail-btn rail-btn-mid" @click="goSearch" :class="y07Classes('rail-btn rail-btn-mid')">
        <text class="rail-btn-txt" :class="y07Classes('rail-btn-txt')">搜</text>
      </div>
      <div class="rail-btn rail-btn-queue" @click="openQueueDrawer" :class="y07Classes('rail-btn rail-btn-queue')">
        <text class="rail-btn-txt" :class="y07Classes('rail-btn-txt')">播</text>
      </div>
    </div>

    <div class="main-shell" :class="y07Classes('main-shell')">
      <div class="top-bar" :class="y07Classes('top-bar')">
        <div class="top-tabs" :class="y07Classes('top-tabs')">
          <div class="top-tab" :class="{ 'top-tab-active': activeTopTab === 'local' }" @click="goLocal">
            <text class="top-tab-txt" :class="{ 'top-tab-txt-active': activeTopTab === 'local' }">本地</text>
          </div>
          <div class="top-tab" :class="{ 'top-tab-active': activeTopTab === 'mine' }" @click="goMine">
            <text class="top-tab-txt" :class="{ 'top-tab-txt-active': activeTopTab === 'mine' }">我的</text>
          </div>
          <div class="top-tab" :class="{ 'top-tab-active': activeTopTab === 'daily' }" @click="goHome">
            <text class="top-tab-txt" :class="{ 'top-tab-txt-active': activeTopTab === 'daily' }">每日推荐</text>
          </div>
          <div class="top-tab" :class="{ 'top-tab-active': activeTopTab === 'rank' }" @click="goRecommendPlaylists">
            <text class="top-tab-txt" :class="{ 'top-tab-txt-active': activeTopTab === 'rank' }">歌单</text>
          </div>
        </div>

        <div class="top-right" :class="y07Classes('top-right')">
          <div class="top-title-area" :class="y07Classes('top-title-area')">
            <text class="content-title" :class="y07Classes('content-title')">{{ viewTitle }}</text>
            <div class="head-actions" :class="y07Classes('head-actions')">
              <div v-if="activeTopTab !== 'mine' && activeTopTab !== 'local' && tab !== 'history'" class="head-action head-action-muted" @click="goHistory" :class="y07Classes('head-action head-action-muted')">
                <text class="head-action-txt" :class="y07Classes('head-action-txt')">历史</text>
              </div>
              <div v-if="tab === 'search' && searchHistory.length > 0" class="head-action head-action-muted" :class="y07Classes('head-action head-action-muted')" @click="showSearchHistoryModal = true">
                <text class="head-action-txt" :class="y07Classes('head-action-txt')">搜索记录</text>
              </div>
              <div v-if="displaySongs.length > 0" class="head-action" :class="y07Classes('head-action')" @click="playAllCurrentView">
                <text class="head-action-txt" :class="y07Classes('head-action-txt')">全部播放</text>
              </div>
              <div v-if="tab === 'playlist_detail'" class="head-action head-action-muted" @click="closePlaylistDetail" :class="y07Classes('head-action head-action-muted')">
                <text class="head-action-txt" :class="y07Classes('head-action-txt')">返回</text>
              </div>
            </div>
          </div>
        </div>
      </div>

      <scroller class="content-scroll" :class="y07Classes('content-scroll')">
        <div v-if="activeTopTab === 'mine'" class="mine-hero" :class="y07Classes('mine-hero')">
          <div class="mine-hero-main" :class="y07Classes('mine-hero-main')">
            <div class="mine-avatar" :class="y07Classes('mine-avatar')">
              <text class="mine-avatar-txt" :class="y07Classes('mine-avatar-txt')">{{ avatarLetter }}</text>
            </div>
            <div class="mine-meta" :class="y07Classes('mine-meta')">
              <text class="mine-name" :class="y07Classes('mine-name')">{{ userDisplayName }}</text>
              <text class="mine-sub" :class="y07Classes('mine-sub')">{{ userSubText }}</text>
            </div>
            <div class="mine-login-btn" @click="onLoginBtnClick" :class="y07Classes('mine-login-btn')">
              <text class="mine-login-btn-txt" :class="y07Classes('mine-login-btn-txt')">{{ isLoggedIn ? '退出' : '登录' }}</text>
            </div>
          </div>
          <div class="mine-shortcuts" :class="y07Classes('mine-shortcuts')">
            <div class="mine-shortcut" :class="{ 'mine-shortcut-active': tab === 'fav' }" @click="isLoggedIn ? goFav() : onLoginBtnClick()">
              <text class="mine-shortcut-title" :class="y07Classes('mine-shortcut-title')">我的歌单</text>
              <text class="mine-shortcut-sub" :class="y07Classes('mine-shortcut-sub')">{{ isLoggedIn ? '同步网易云歌单' : '登录后查看' }}</text>
            </div>
            <div class="mine-shortcut" :class="{ 'mine-shortcut-active': tab === 'history' }" @click="goHistory">
              <text class="mine-shortcut-title" :class="y07Classes('mine-shortcut-title')">历史</text>
              <text class="mine-shortcut-sub" :class="y07Classes('mine-shortcut-sub')">最近播放记录</text>
            </div>
          </div>
        </div>

        <div v-if="tab === 'fav' && !isLoggedIn" class="empty" :class="y07Classes('empty')">
          <text class="empty-txt" :class="y07Classes('empty-txt')">请先登录网易云音乐</text>
          <text class="empty-sub" :class="y07Classes('empty-sub')">账号信息卡片可进行登录</text>
        </div>

        <div v-else-if="displayPlaylists.length > 0">
          <div v-for="(row, ri) in playlistRows" :key="'pl' + ri" class="content-row" :class="y07Classes('content-row')">
            <div
              v-for="(pl, ci) in row"
              :key="'plc' + ci"
              class="content-cell"
             :class="y07Classes('content-cell')">
              <div class="playlist-card" @click="onPlaylistClick(pl)" :class="y07Classes('playlist-card')">
                <image class="playlist-cover" :src="pl.cover" mode="aspectFill" :class="y07Classes('playlist-cover')"></image>
                <div class="playlist-meta" :class="y07Classes('playlist-meta')">
                  <text class="playlist-title" :class="y07Classes('playlist-title')">{{ pl.title }}</text>
                  <text class="playlist-sub" :class="y07Classes('playlist-sub')">{{ pl.song_cnt ? pl.song_cnt + '首歌曲' : '网易云音乐' }}</text>
                </div>
              </div>
            </div>
            <div v-if="row.length <= 2" class="content-cell content-cell-empty" :class="y07Classes('content-cell content-cell-empty')"></div>
            <div v-if="row.length <= 1" class="content-cell content-cell-empty" :class="y07Classes('content-cell content-cell-empty')"></div>
          </div>
        </div>

        <div v-else-if="displaySongs.length > 0">
          <div v-if="totalSongPages > 1" class="pagination-wrap" :class="y07Classes('pagination-wrap')">
            <div class="page-btn" :class="{ 'page-btn-disabled': currentSongPage <= 1 }" @click="setSongPage(currentSongPage - 1)">
              <text class="page-btn-txt" :class="y07Classes('page-btn-txt')">上一页</text>
            </div>
            <div
              v-for="(item, pi) in songPageItems"
              :key="'song-page-top-' + pi"
              class="page-chip"
              :class="{ 'page-chip-active': item.type === 'page' && item.number === currentSongPage, 'page-chip-ellipsis': item.type !== 'page' }"
              @click="item.type === 'page' && setSongPage(item.number)"
            >
              <text class="page-chip-txt" :class="{ 'page-chip-txt-active': item.type === 'page' && item.number === currentSongPage }">{{ item.label }}</text>
            </div>
            <div class="page-btn" :class="{ 'page-btn-disabled': currentSongPage >= totalSongPages }" @click="setSongPage(currentSongPage + 1)">
              <text class="page-btn-txt" :class="y07Classes('page-btn-txt')">下一页</text>
            </div>
          </div>
          <div v-for="(row, ri) in songRows" :key="'sr' + ri" class="content-row" :class="y07Classes('content-row')">
            <div
              v-for="(s, ci) in row"
              :key="'sc' + ci"
              class="content-cell"
             :class="y07Classes('content-cell')">
              <div
                class="song-card"
                :class="{ 'song-card-active': nowPlaying.song_mid === s.song_mid }"
                @click="onSongClick(s)"
              >
                <image class="song-cover" :src="s.cover" mode="aspectFill" :class="y07Classes('song-cover')"></image>
                <div class="song-meta" :class="y07Classes('song-meta')">
                  <text class="song-name" :class="y07Classes('song-name')">{{ s.title }}</text>
                  <text class="song-sub" :class="y07Classes('song-sub')">{{ s.singer_text || '未知歌手' }}</text>
                  <div class="song-bottom-row" :class="y07Classes('song-bottom-row')">
                    <text class="song-sub song-album" :class="y07Classes('song-sub song-album')">{{ s.subtitle || formatMs(getSongDurationMs(s)) }}</text>
                    <div class="song-download-btn" @click.stop="downloadSong(s)" :class="y07Classes('song-download-btn')">
                      <text class="song-download-txt" :class="y07Classes('song-download-txt')">{{ isSongDownloading(s) ? '下载中' : '下载' }}</text>
                    </div>
                  </div>
                </div>
              </div>
            </div>
            <div v-if="row.length <= 2" class="content-cell content-cell-empty" :class="y07Classes('content-cell content-cell-empty')"></div>
            <div v-if="row.length <= 1" class="content-cell content-cell-empty" :class="y07Classes('content-cell content-cell-empty')"></div>
          </div>
          <div v-if="totalSongPages > 1" class="pagination-wrap pagination-wrap-bottom" :class="y07Classes('pagination-wrap pagination-wrap-bottom')">
            <div class="page-btn" :class="{ 'page-btn-disabled': currentSongPage <= 1 }" @click="setSongPage(currentSongPage - 1)">
              <text class="page-btn-txt" :class="y07Classes('page-btn-txt')">上一页</text>
            </div>
            <div
              v-for="(item, pi) in songPageItems"
              :key="'song-page-bottom-' + pi"
              class="page-chip"
              :class="{ 'page-chip-active': item.type === 'page' && item.number === currentSongPage, 'page-chip-ellipsis': item.type !== 'page' }"
              @click="item.type === 'page' && setSongPage(item.number)"
            >
              <text class="page-chip-txt" :class="{ 'page-chip-txt-active': item.type === 'page' && item.number === currentSongPage }">{{ item.label }}</text>
            </div>
            <div class="page-btn" :class="{ 'page-btn-disabled': currentSongPage >= totalSongPages }" @click="setSongPage(currentSongPage + 1)">
              <text class="page-btn-txt" :class="y07Classes('page-btn-txt')">下一页</text>
            </div>
          </div>
        </div>

        <div v-else-if="isLoading" class="empty" :class="y07Classes('empty')">
          <text class="empty-txt" :class="y07Classes('empty-txt')">正在从网易云加载...</text>
        </div>

        <div v-else class="empty" :class="y07Classes('empty')">
          <text class="empty-txt" :class="y07Classes('empty-txt')">{{ tipText || '暂无数据' }}</text>
          <text v-if="tab === 'search'" class="empty-sub" :class="y07Classes('empty-sub')">使用左侧搜索按钮查找歌曲</text>
        </div>
      </scroller>

      <div class="status-dot-wrap" :class="y07Classes('status-dot-wrap')">
        <div class="bottom-status-dot" :style="{ backgroundColor: statusColor }" :class="y07Classes('bottom-status-dot')"></div>
      </div>
    </div>

    <div class="player-panel" :class="y07Classes('player-panel')">
      <div class="now-playing-info" :class="y07Classes('now-playing-info')">
        <image class="cover-art" :src="nowPlaying.cover || 'https://images.unsplash.com/photo-1470225620780-dba8ba36b745?w=150&auto=format&fit=crop'" mode="aspectFill" :class="y07Classes('cover-art')"></image>
        <div class="track-details" :class="y07Classes('track-details')">
          <text class="track-title" :class="y07Classes('track-title')">{{ nowPlaying.title || '听你想听的音乐' }}</text>
          <text class="track-artist" :class="y07Classes('track-artist')">{{ nowPlaying.singer_text || '网易云音乐' }}</text>
          <div class="tags" :class="y07Classes('tags')">
            <text class="tag-txt" :style="nowPlaying.quality === 'loading' ? { color: '#ff9f0a', borderColor: '#ff9f0a' } : {}" :class="y07Classes('tag-txt')">{{ qualityLabel }}</text>
          </div>
        </div>
      </div>

      <div class="progress-row" :class="y07Classes('progress-row')">
        <text class="time-txt" :class="y07Classes('time-txt')">{{ formatMs(audioPosition) }}</text>
        <div class="progress-bar" :class="y07Classes('progress-bar')">
          <div class="progress-current" :style="{ width: progressPercent + '%' }" :class="y07Classes('progress-current')"></div>
        </div>
        <text class="time-txt" :class="y07Classes('time-txt')">{{ formatMs(audioDuration) }}</text>
      </div>

      <div class="controls-row" :class="y07Classes('controls-row')">
        <div class="ctrl-btn" @click="playPrev" :class="y07Classes('ctrl-btn')">
          <image class="ctrl-icon-img" :src="require('../../res/svg/front.png')" mode="aspectFit" :class="y07Classes('ctrl-icon-img')"></image>
        </div>
        <div class="play-pause-btn" @click="togglePlayPause" :class="y07Classes('play-pause-btn')">
          <image class="play-pause-icon" :src="audioPlaying ? require('../../res/svg/zt.png') : require('../../res/svg/bf.png')" mode="aspectFit" :class="y07Classes('play-pause-icon')"></image>
        </div>
        <div class="ctrl-btn" @click="playNext" :class="y07Classes('ctrl-btn')">
          <image class="ctrl-icon-img ctrl-icon-img-next" :src="require('../../res/svg/front.png')" mode="aspectFit" :class="y07Classes('ctrl-icon-img ctrl-icon-img-next')"></image>
        </div>
      </div>

      <div class="bottom-actions" :class="y07Classes('bottom-actions')">
        <div class="action-item" @click="togglePlayMode" :class="y07Classes('action-item')">
          <text class="action-icon" :class="y07Classes('action-icon')">{{ playModeText }}</text>
        </div>
        <div class="volume-ctrl" :class="y07Classes('volume-ctrl')">
          <div class="vol-btn" @click="volDown" :class="y07Classes('vol-btn')"><text class="vol-txt" :class="y07Classes('vol-txt')">-</text></div>
          <text class="vol-val" :class="y07Classes('vol-val')">{{ Math.round(audioVolume * 100) }}%</text>
          <div class="vol-btn" @click="volUp" :class="y07Classes('vol-btn')"><text class="vol-txt" :class="y07Classes('vol-txt')">+</text></div>
        </div>
        <div class="action-item" @click="openQueueDrawer" :class="y07Classes('action-item')">
          <text class="action-icon" :class="y07Classes('action-icon')">队列</text>
        </div>
      </div>
    </div>

    <div v-if="showQueueModal" class="queue-modal-overlay" :class="{ 'queue-modal-overlay-show': drawerVisible }" @click="closeQueueDrawer">
      <div class="queue-drawer" :class="{ 'queue-drawer-show': drawerVisible }" @click.stop="">
        <div class="queue-header" :class="y07Classes('queue-header')">
          <text class="queue-title" :class="y07Classes('queue-title')">播放队列 ({{ playQueue.length }})</text>
          <div class="queue-header-actions" :class="y07Classes('queue-header-actions')">
            <text class="queue-clear" @click="clearQueue" :class="y07Classes('queue-clear')">清空</text>
          </div>
        </div>
        <scroller ref="queueScroller" class="queue-scroll" :class="y07Classes('queue-scroll')">
          <div v-if="playQueue.length === 0" class="empty-state" :class="y07Classes('empty-state')"><text class="empty-txt" :class="y07Classes('empty-txt')">队列为空</text></div>
          <div
            v-for="(qs, qi) in playQueue.slice(0, displayQueueLimit)"
            :key="'q' + qi"
            :ref="queueItemRef(qi)"
            class="queue-item"
            :class="{ 'queue-item-active': qi === playQueueIdx }"
            @click="jumpToQueue(qi)"
          >
            <div class="queue-item-main" :class="y07Classes('queue-item-main')">
              <text class="queue-item-txt" :style="qi === playQueueIdx ? { color: '#1ece9b' } : {}" :class="y07Classes('queue-item-txt')">{{ qs.title || '未知歌曲' }}</text>
              <text class="queue-item-sub" :class="y07Classes('queue-item-sub')">{{ qs.singer_text || '未知歌手' }}</text>
            </div>
            <div class="queue-remove-btn" @click.stop="removeQueueSong(qi)" :class="y07Classes('queue-remove-btn')">
              <text class="queue-remove-txt" :class="y07Classes('queue-remove-txt')">移除</text>
            </div>
          </div>
        </scroller>
      </div>
    </div>

    <div v-if="showLoginModal" class="modal-overlay" @click="closeLoginModal" :class="y07Classes('modal-overlay')">
      <div class="modal-content" @click.stop="eatEvent" :class="y07Classes('modal-content')">
        <text class="modal-title" :class="y07Classes('modal-title')">网易云登录</text>
        <div v-if="qrImage" class="qrcode-wrap" :class="y07Classes('qrcode-wrap')">
          <image class="qrcode-img" :src="qrImage" :class="y07Classes('qrcode-img')"></image>
        </div>
        <div v-else class="qrcode-wrap qrcode-wrap-loading" :class="y07Classes('qrcode-wrap qrcode-wrap-loading')">
          <text class="login-tip" :class="y07Classes('login-tip')">二维码加载中...</text>
        </div>
        <text class="login-tip" :class="y07Classes('login-tip')">{{ loginStatusText }}</text>
        <div class="login-actions" :class="y07Classes('login-actions')">
          <div class="modal-close-btn modal-close-inline" @click="generateQrLogin" :class="y07Classes('modal-close-btn modal-close-inline')">
            <text class="btn-txt" :class="y07Classes('btn-txt')">刷新二维码</text>
          </div>
          <div class="modal-close-btn modal-close-inline" @click="startPhoneLogin" :class="y07Classes('modal-close-btn modal-close-inline')">
            <text class="btn-txt" :class="y07Classes('btn-txt')">手机号登录</text>
          </div>
        </div>
        <div class="login-actions" :class="y07Classes('login-actions')">
          <div class="modal-close-btn modal-close-inline" @click="enterGuestMode" :class="y07Classes('modal-close-btn modal-close-inline')">
            <text class="btn-txt" :class="y07Classes('btn-txt')">游客模式</text>
          </div>
          <div class="modal-close-btn modal-close-inline" @click="closeLoginModal" :class="y07Classes('modal-close-btn modal-close-inline')">
            <text class="btn-txt" :class="y07Classes('btn-txt')">取消</text>
          </div>
        </div>
      </div>
    </div>

    <div v-if="showLogoutModal" class="modal-overlay" @click="showLogoutModal = false" :class="y07Classes('modal-overlay')">
      <div class="modal-content" @click.stop="eatEvent" :class="y07Classes('modal-content')">
        <text class="modal-title" :class="y07Classes('modal-title')">退出登录</text>
        <text class="login-tip" style="margin-bottom: 24px;" :class="y07Classes('login-tip')">确定要退出当前网易云账号吗？</text>
        <div class="login-actions" :class="y07Classes('login-actions')">
          <div class="modal-close-btn modal-close-inline modal-danger" @click="logout" :class="y07Classes('modal-close-btn modal-close-inline modal-danger')">
            <text class="btn-txt btn-danger" :class="y07Classes('btn-txt btn-danger')">确认退出</text>
          </div>
          <div class="modal-close-btn modal-close-inline" @click="showLogoutModal = false" :class="y07Classes('modal-close-btn modal-close-inline')">
            <text class="btn-txt" :class="y07Classes('btn-txt')">取消</text>
          </div>
        </div>
      </div>
    </div>

    <div v-if="showSearchHistoryModal" class="modal-overlay" @click="showSearchHistoryModal = false" :class="y07Classes('modal-overlay')">
      <div class="modal-content" @click.stop="eatEvent" :class="y07Classes('modal-content')">
        <text class="modal-title" :class="y07Classes('modal-title')">搜索记录</text>
        <scroller class="modal-scroll" :class="y07Classes('modal-scroll')">
          <div v-if="searchHistory.length === 0" class="empty-state" :class="y07Classes('empty-state')">
            <text class="empty-txt" :class="y07Classes('empty-txt')">暂无搜索记录</text>
          </div>
          <div v-for="(item, idx) in searchHistory" :key="'sh' + idx" class="modal-list-item" @click="useSearchHistory(item)" :class="y07Classes('modal-list-item')">
            <text class="modal-list-txt" :class="y07Classes('modal-list-txt')">{{ item }}</text>
          </div>
        </scroller>
        <div class="login-actions" :class="y07Classes('login-actions')">
          <div class="modal-close-btn modal-close-inline" @click="clearSearchHistoryAction" :class="y07Classes('modal-close-btn modal-close-inline')">
            <text class="btn-txt" :class="y07Classes('btn-txt')">清空</text>
          </div>
          <div class="modal-close-btn modal-close-inline" @click="showSearchHistoryModal = false" :class="y07Classes('modal-close-btn modal-close-inline')">
            <text class="btn-txt" :class="y07Classes('btn-txt')">关闭</text>
          </div>
        </div>
      </div>
    </div>

    <div v-if="toastMsg" class="toast-wrap" :class="y07Classes('toast-wrap')">
      <text class="toast-txt" :class="y07Classes('toast-txt')">{{ toastMsg }}</text>
    </div>
  </div>
</template>

<script>
import { openKeyboard } from '../../res/base.js';
import { compactPortraitPageMixin } from '../../res/compact_portrait_page.js';
import {
  NETEASE_QUALITY_OPTIONS,
  probeNeteaseApi,
  getLoginStatus,
  loginWithCellphone,
  loginAnonymously,
  logoutNetease,
  createQrLogin,
  checkQrLogin,
  getNeteaseHomeData,
  getUserPlaylists,
  getPlaylistDetail,
  searchMusic,
  getSongUrlInfo,
  loadSearchHistory,
  saveSearchHistory,
  clearSearchHistory,
  loadListenHistory,
  saveListenHistory
} from './wyyyy/netease.js';
import { clearDesktopActivity, markDesktopActivity } from '../../res/activity-status.js';

export default {
  mixins: [compactPortraitPageMixin],
  onShow() {
    markDesktopActivity(this, 'apps_wyyyy');
    if (this.tab === 'local') this.loadLocalSongs();
  },
  onHide() {
    clearDesktopActivity(this, 'apps_wyyyy');
  },
  onUnload() {
    clearDesktopActivity(this, 'apps_wyyyy');
  },
  data() {
    return {
      bridge: null, Fetch: null, Dbase: null, Shell: null,
      baseUrl: '',

      songs: [], playlists: [], playlistSongs: [], playlistDetail: {},
      localSongs: [],
      homeSongs: [], recommendPlaylists: [], myPlaylists: [],
      isLoading: false, tipText: '...',
      tab: 'home', prevTab: 'home', viewTitle: '每日推荐', keyword: '',

      nowPlaying: { song_mid: '', title: '听你想听的音乐', singer_text: '网易云音乐', quality: '' },
      audioPlaying: false, audioPaused: false,
      audioPosition: 0, audioDuration: 0, audioVolume: 1.0,
      playQueue: [], playQueueIdx: -1, playMode: 0,
      syncTimer: null,
      displayQueueLimit: 20, drawerVisible: false,

      session: null, isLoggedIn: false, userInfo: {},
      showQueueModal: false, showLoginModal: false, showLogoutModal: false, showSearchHistoryModal: false,
      qrLoginKey: '', qrImage: '', loginStatusText: '请扫码登录网易云音乐', pollTimer: null,
      loginStep: '',

      searchHistory: [],
      toastMsg: '', toastTimer: null,
      apiAvailable: true,
      downloadingMap: {},
      localDurationRepairing: false,
      currentSongPage: 1,
      songRowsPerPage: 10,
      songColumnsPerRow: 3
    };
  },
  watch: {
    songs() {
      this.resetSongPagination();
    },
    playlistSongs() {
      this.resetSongPagination();
    },
    tab() {
      this.resetSongPagination();
    }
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
    paginatedSongs() {
      var start = (this.currentSongPage - 1) * this.songPageSize;
      return this.displaySongs.slice(start, start + this.songPageSize);
    },
    totalSongPages() {
      return this.displaySongs.length ? Math.ceil(this.displaySongs.length / this.songPageSize) : 0;
    },
    songPageSize() {
      return this.songRowsPerPage * this.songColumnsPerRow;
    },
    songPageItems() {
      var total = this.totalSongPages;
      var current = this.currentSongPage;
      var items = [];
      var i = 0;
      var start = 0;
      var end = 0;
      if (!total) return items;
      if (total <= 7) {
        for (i = 1; i <= total; i++) items.push({ type: 'page', number: i, label: String(i) });
        return items;
      }
      items.push({ type: 'page', number: 1, label: '1' });
      start = Math.max(2, current - 1);
      end = Math.min(total - 1, current + 1);
      if (current <= 3) {
        start = 2;
        end = 4;
      } else if (current >= total - 2) {
        start = total - 3;
        end = total - 1;
      }
      if (start > 2) items.push({ type: 'ellipsis', label: '...' });
      for (i = start; i <= end; i++) items.push({ type: 'page', number: i, label: String(i) });
      if (end < total - 1) items.push({ type: 'ellipsis', label: '...' });
      items.push({ type: 'page', number: total, label: String(total) });
      return items;
    },
    displayPlaylists() {
      return this.tab === 'playlist' || this.tab === 'fav';
    },
    playlistRows() {
      var rows = [];
      for (var i = 0; i < this.playlists.length; i += 3) {
        var row = [this.playlists[i]];
        if (i + 1 < this.playlists.length) row.push(this.playlists[i + 1]);
        if (i + 2 < this.playlists.length) row.push(this.playlists[i + 2]);
        rows.push(row);
      }
      return rows;
    },
    songRows() {
      var rows = [];
      for (var i = 0; i < this.paginatedSongs.length; i += 3) {
        var row = [this.paginatedSongs[i]];
        if (i + 1 < this.paginatedSongs.length) row.push(this.paginatedSongs[i + 1]);
        if (i + 2 < this.paginatedSongs.length) row.push(this.paginatedSongs[i + 2]);
        rows.push(row);
      }
      return rows;
    },
    activeTopTab() {
      if (this.tab === 'local') return 'local';
      if (this.tab === 'playlist_detail') {
        if (this.prevTab === 'fav' || this.prevTab === 'history' || this.prevTab === 'mine') return 'mine';
        if (this.prevTab === 'local') return 'local';
        if (this.prevTab === 'playlist') return 'rank';
      }
      if (this.tab === 'local') return 'local';
      if (this.tab === 'mine' || this.tab === 'fav' || this.tab === 'history') return 'mine';
      if (this.tab === 'playlist') return 'rank';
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
      var q = this.nowPlaying.quality || '';
      if (q === 'loading') return '获取解析中...';
      if (q === 'error') return '解析失败';
      var labelMap = {
        jymaster: '母带',
        sky: '沉浸声',
        hires: 'Hi-Res',
        lossless: '无损',
        exhigh: '极高',
        higher: '较高',
        standard: '标准',
        match: '兼容'
      };
      return (labelMap[q] || q || 'HQ') + ' 音质';
    },
    avatarLetter() {
      var name = this.userDisplayName || '网';
      return String(name).slice(0, 1);
    },
    userDisplayName() {
      if (this.isLoggedIn && this.userInfo && this.userInfo.nick) return this.userInfo.nick;
      if (this.session && this.session.isAnonymous) return '游客模式';
      return '未登录网易云';
    },
    userSubText() {
      if (this.isLoggedIn && this.session && this.session.profile) {
        return '账号 ' + (this.session.profile.userId || '已连接');
      }
      if (this.session && this.session.isAnonymous) {
        return '当前为游客模式';
      }
      return '登录后可同步每日推荐与个人歌单';
    }
  },
  mounted() {
    this._pageAlive = true;
    this._activeDownloadTasks = [];
    this._bridgeInitTimer = setTimeout(() => {
      this._bridgeInitTimer = null;
      if (!this._pageAlive) return;
      this.initBridge();
      this._initialLoadTimer = setTimeout(async () => {
        this._initialLoadTimer = null;
        if (!this._pageAlive) return;
        this.baseUrl = 'http://82.158.88.184:45678/';
        this.searchHistory = loadSearchHistory(this.Dbase);
        await this.restoreSession();
        if (!this._pageAlive) return;
        await this.goHome();
        if (this._pageAlive) this.startSyncDesktopState();
      }, 300);
    }, 600);
  },
  methods: {
    eatEvent() {},
    resetSongPagination() {
      this.currentSongPage = 1;
    },
    setSongPage(page) {
      if (page < 1 || page > this.totalSongPages || page === this.currentSongPage) return;
      this.currentSongPage = page;
    },
    showToast(msg, duration) {
      this.toastMsg = msg;
      if (this.toastTimer) clearTimeout(this.toastTimer);
      this.toastTimer = setTimeout(() => { this.toastMsg = ''; }, duration || 2500);
    },
    formatDur(sec) {
      if (!sec) return '00:00';
      return Math.floor(sec / 60).toString().padStart(2, '0') + ':' + Math.floor(sec % 60).toString().padStart(2, '0');
    },
    formatMs(ms) {
      if (!ms || ms <= 0) return '00:00';
      return this.formatDur(Math.floor(ms / 1000));
    },
    normalizeDurationToMs(duration) {
      var value = Number(duration || 0);
      if (!value || value <= 0) return 0;
      if (value < 3600) return value * 1000;
      return value;
    },
    getSongDurationMs(song) {
      if (!song) return 0;
      if (song.is_local || song.local_path || song.localPath) {
        return Math.max(Number(song.duration_ms || song.duration || 0), 0);
      }
      return this.normalizeDurationToMs(song.duration);
    },
    initBridge() {
      try {
        let M = null; try { M = require('bridge'); } catch (e) {}
        if (!M && typeof bridge !== 'undefined') M = bridge;
        if (M) {
          let actualM = M.default ? M.default : M;
          this.bridge = actualM;
          if (actualM.Fetch || M.Fetch) this.Fetch = actualM.Fetch || M.Fetch;
          this.Dbase = actualM.Datas || actualM.Dbase || M.Datas || M.Dbase || null;
          this.Shell = actualM.Shell || M.Shell || null;
        }
      } catch (e) {}
    },
    getLocalMusicKey() {
      return 'wyyyy_local_songs';
    },
    getLocalMusicDir() {
      return '/userdisk/loli/music/netease';
    },
    escapeShellDoubleQuoted(text) {
      return String(text === null || text === undefined ? '' : text)
        .replace(/\\/g, '\\\\')
        .replace(/"/g, '\\"')
        .replace(/\$/g, '\\$')
        .replace(/`/g, '\\`');
    },
    getShellOutput(result) {
      if (result === null || result === undefined) return '';
      if (typeof result === 'string') return result;
      if (result && typeof result.output === 'string') return result.output;
      if (result && typeof result.text === 'string') return result.text;
      return String(result || '');
    },
    async execShellText(cmd) {
      if (!this.Shell) return '';
      let result = '';
      if (typeof this.Shell.execAsync === 'function') result = await this.Shell.execAsync(cmd);
      else if (typeof this.Shell.exec === 'function') result = this.Shell.exec(cmd);
      return this.getShellOutput(result).trim();
    },
    parseDurationOutput(raw) {
      const text = String(raw || '').trim();
      if (!text) return 0;
      if (/^\d+(\.\d+)?$/.test(text)) {
        return Math.max(Math.round(parseFloat(text) * 1000), 0);
      }
      const match = text.match(/(\d{1,2}):(\d{2}):(\d{2})(?:\.(\d+))?/);
      if (!match) return 0;
      const h = parseInt(match[1], 10) || 0;
      const m = parseInt(match[2], 10) || 0;
      const s = parseInt(match[3], 10) || 0;
      const ms = match[4] ? Math.round(parseFloat('0.' + match[4]) * 1000) : 0;
      return (((h * 60) + m) * 60 + s) * 1000 + ms;
    },
    async probeLocalDurationMs(path) {
      if (!path || !this.Shell) return 0;
      try {
        const escapedPath = this.escapeShellDoubleQuoted(path);
        const raw = await this.execShellText(
          'sh -c \'if [ ! -s "' + escapedPath + '" ]; then exit 0; fi; ' +
          'if command -v ffprobe >/dev/null 2>&1; then ' +
          'ffprobe -v error -show_entries format=duration -of default=noprint_wrappers=1:nokey=1 "' + escapedPath + '" 2>/dev/null; ' +
          'else ffmpeg -i "' + escapedPath + '" 2>&1 | sed -n "s/.*Duration: \\([0-9:.]*\\).*/\\1/p" | head -n 1; fi\''
        );
        return this.parseDurationOutput(raw);
      } catch (e) {
        return 0;
      }
    },
    buildLocalSongRecord(entry) {
      const durationMs = Math.max(Number(entry && entry.duration_ms || 0), 0);
      return {
        ...(entry || {}),
        is_local: true,
        duration_ms: durationMs,
        duration: durationMs > 0 ? durationMs : 0
      };
    },
    sanitizeFileName(name) {
      return String(name || '未知歌曲')
        .replace(/[<>:"/\\|?*\x00-\x1F]/g, '_')
        .replace(/\s+/g, ' ')
        .trim()
        .slice(0, 80);
    },
    setSongDownloading(songMid, loading) {
      const next = { ...this.downloadingMap };
      if (loading) next[songMid] = true;
      else delete next[songMid];
      this.downloadingMap = next;
    },
    isSongDownloading(song) {
      return !!(song && song.song_mid && this.downloadingMap[song.song_mid]);
    },
    getCurrentDownloadSong() {
      if (!this.nowPlaying || !this.nowPlaying.song_mid) return null;
      let songMid = this.nowPlaying.song_mid;
      let sources = []
        .concat(Array.isArray(this.playQueue) ? this.playQueue : [])
        .concat(Array.isArray(this.playlistSongs) ? this.playlistSongs : [])
        .concat(Array.isArray(this.songs) ? this.songs : [])
        .concat(Array.isArray(this.localSongs) ? this.localSongs : []);
      let matched = sources.find(item => item && item.song_mid === songMid);
      return Object.assign({}, matched || {}, this.nowPlaying);
    },
    async downloadCurrentSong() {
      let song = this.getCurrentDownloadSong();
      if (!song || !song.song_mid) {
        this.showToast('当前没有可下载的歌曲');
        return;
      }
      if (this.isSongDownloading(song)) {
        this.showToast('当前歌曲正在下载');
        return;
      }
      await this.downloadSong(song);
    },
    async repairLocalSongDurations(list) {
      if (!this.Dbase || !Array.isArray(list) || !list.length || this.localDurationRepairing) return;
      this.localDurationRepairing = true;
      try {
        const next = list.slice();
        let changed = false;
        for (let i = 0; i < next.length; i++) {
          const entry = next[i];
          if (!entry) continue;
          const localPath = entry.local_path || entry.localPath || '';
          if (!localPath) continue;
          const durationMs = Math.max(Number(entry.duration_ms || 0), 0);
          if (durationMs > 0) {
            if (Number(entry.duration || 0) !== durationMs || !entry.is_local) {
              next[i] = { ...entry, is_local: true, duration_ms: durationMs, duration: durationMs };
              changed = true;
            }
            continue;
          }
          const probedDurationMs = await this.probeLocalDurationMs(localPath);
          if (probedDurationMs > 0) {
            next[i] = { ...entry, is_local: true, duration_ms: probedDurationMs, duration: probedDurationMs };
            changed = true;
          }
        }
        if (!changed) return;
        this.Dbase.write(this.getLocalMusicKey(), next);
        if (this.tab === 'local') {
          this.localSongs = next.map(item => this.buildLocalSongRecord(item));
          this.songs = this.localSongs.slice();
          this.tipText = this.songs.length ? '' : '暂无本地音乐';
        }
      } catch (e) {
      } finally {
        this.localDurationRepairing = false;
      }
    },
    loadLocalSongs() {
      if (!this.Dbase) {
        this.songs = [];
        this.tipText = '本地数据库不可用';
        return;
      }
      try {
        let list = this.Dbase.read(this.getLocalMusicKey());
        if (!Array.isArray(list)) list = [];
        this.localSongs = list.map(item => this.buildLocalSongRecord(item));
        this.songs = this.localSongs.slice();
        this.tipText = this.songs.length ? '' : '暂无本地音乐';
        this.repairLocalSongDurations(list);
      } catch (e) {
        this.localSongs = [];
        this.songs = [];
        this.tipText = '本地音乐读取失败';
      }
    },
    async saveLocalSongMeta(song, savedPath, ext) {
      if (!this.Dbase || !song || !savedPath) return;
      let key = this.getLocalMusicKey();
      let list = this.Dbase.read(key);
      if (!Array.isArray(list)) list = [];
      const durationMs = await this.probeLocalDurationMs(savedPath);
      let item = {
        song_mid: song.song_mid,
        media_mid: song.media_mid || song.song_mid || '',
        title: song.title || '未知歌曲',
        singer_text: song.singer_text || '未知歌手',
        cover: song.cover || '',
        duration: durationMs > 0 ? durationMs : 0,
        duration_ms: durationMs > 0 ? durationMs : 0,
        local_path: savedPath,
        file_ext: ext || 'mp3',
        sourceType: 'netease',
        platform: 'netease',
        is_local: true,
        downloaded_at: Date.now()
      };
      let idx = list.findIndex(entry => entry && (entry.local_path === savedPath || (entry.song_mid && entry.song_mid === item.song_mid)));
      if (idx >= 0) list.splice(idx, 1);
      list.unshift(item);
      this.Dbase.write(key, list);
      if (this.tab === 'local') this.loadLocalSongs();
    },
    waitForDownload(handle, song, savedPath, ext) {
      return new Promise((resolve, reject) => {
        const task = { timer: null, handle: handle, reject: reject, settled: false };
        if (!Array.isArray(this._activeDownloadTasks)) this._activeDownloadTasks = [];
        this._activeDownloadTasks.push(task);
        const finishTask = (error) => {
          if (task.settled) return;
          task.settled = true;
          if (task.timer) clearInterval(task.timer);
          this._activeDownloadTasks = (this._activeDownloadTasks || []).filter(item => item !== task);
          if (handle && typeof handle.destroy === 'function') {
            try { handle.destroy(); } catch (e) {}
          }
          if (error) reject(error);
          else Promise.resolve(this.saveLocalSongMeta(song, savedPath, ext)).then(resolve).catch(reject);
        };
        task.timer = setInterval(() => {
          try {
            let events = handle && typeof handle.poll === 'function' ? handle.poll() : [];
            let done = false;
            let errorMsg = '';
            for (let i = 0; i < events.length; i++) {
              let evt = events[i];
              if (!evt) continue;
              if (evt.type === 'done') done = true;
              else if (evt.type === 'error') {
                done = true;
                errorMsg = String(evt.data || evt.message || 'download error');
              }
            }
            if (!done && handle && typeof handle.isFinished === 'function' && handle.isFinished()) done = true;
            if (!done) return;
            if (errorMsg) {
              finishTask(new Error(errorMsg));
              return;
            }
            finishTask(null);
          } catch (e) {
            finishTask(e);
          }
        }, 400);
      });
    },
    cancelActiveDownloads() {
      const tasks = Array.isArray(this._activeDownloadTasks) ? this._activeDownloadTasks.slice() : [];
      this._activeDownloadTasks = [];
      tasks.forEach(task => {
        if (!task || task.settled) return;
        task.settled = true;
        if (task.timer) clearInterval(task.timer);
        if (task.handle && typeof task.handle.abort === 'function') {
          try { task.handle.abort(); } catch (e) {}
        }
        if (task.handle && typeof task.handle.destroy === 'function') {
          try { task.handle.destroy(); } catch (e) {}
        }
        if (typeof task.reject === 'function') task.reject(new Error('page closed'));
      });
    },
    async restoreSession() {
      this.session = await getLoginStatus(this.Fetch, this.Dbase);
      this.isLoggedIn = !!(this.session && !this.session.isAnonymous && this.session.profile && this.session.profile.userId);
      this.userInfo = { nick: (this.session && this.session.profile && this.session.profile.nickname) || '' };
    },
    async checkApiAvailability(showToast) {
      const result = await probeNeteaseApi(this.Fetch, this.Dbase);
      this.apiAvailable = !!result.ok;
      if (!result.ok) {
        this.tipText = '当前内置网易云接口不可用，请稍后再试';
        if (showToast) {
          this.showToast('当前内置网易云接口不可用，请稍后再试', 3200);
        }
      }
      return !!result.ok;
    },
    startSyncDesktopState() {
      if (!this.Dbase) return;
      this.syncTimer = setInterval(() => {
        try {
          let state = this.Dbase.read('desktop_player_state');
          if (state) {
            if (state.nowPlaying && state.nowPlaying.song_mid) {
              this.nowPlaying = state.nowPlaying;
            }
            this.audioPlaying = state.playing;
            this.audioPaused = state.paused;
            this.audioPosition = state.position;
            this.audioDuration = this.normalizeDurationToMs(state.duration);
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
        } catch (e) {}
      }, 500);
    },

    async goMine() {
      this.tab = 'mine';
      this.prevTab = 'mine';
      this.viewTitle = '我的音乐';
      this.songs = [];
      this.playlists = [];
      this.tipText = '';
    },
    async goLocal() {
      this.tab = 'local';
      this.prevTab = 'local';
      this.viewTitle = '本地音乐';
      this.playlists = [];
      this.loadLocalSongs();
    },
    async goHome() {
      this.tab = 'home';
      this.prevTab = 'home';
      this.viewTitle = '每日推荐';
      this.playlists = [];
      this.songs = [];
      this.isLoading = true;
      this.tipText = '加载中...';
      if (!(await this.checkApiAvailability(false))) {
        this.isLoading = false;
        return;
      }
      try {
        const data = await getNeteaseHomeData(this.Fetch, this.Dbase, 30);
        this.homeSongs = data && data.recommendSongs ? data.recommendSongs : [];
        this.recommendPlaylists = data && data.recommendPlaylists ? data.recommendPlaylists : [];
        this.myPlaylists = data && data.userPlaylists ? data.userPlaylists : [];
        this.songs = this.homeSongs.slice();
        this.playlists = [];
        if (!this.songs.length) this.tipText = '暂无推荐内容';
        await this.restoreSession();
      } catch (e) {
        this.tipText = '加载失败';
      }
      this.isLoading = false;
    },
    async goRecommendPlaylists() {
      if (!(await this.checkApiAvailability(false))) {
        this.tab = 'playlist';
        this.prevTab = 'playlist';
        this.viewTitle = '推荐歌单';
        this.songs = [];
        this.playlists = [];
        return;
      }
      this.tab = 'playlist';
      this.prevTab = 'playlist';
      this.viewTitle = '推荐歌单';
      this.songs = [];
      this.playlists = this.recommendPlaylists.slice();
      if (!this.playlists.length) {
        this.isLoading = true;
        try {
          const data = await getNeteaseHomeData(this.Fetch, this.Dbase, 30);
          this.recommendPlaylists = data && data.recommendPlaylists ? data.recommendPlaylists : [];
          this.playlists = this.recommendPlaylists.slice();
          if (!this.playlists.length) this.tipText = '暂无推荐歌单';
        } catch (e) {
          this.tipText = '歌单加载失败';
        }
        this.isLoading = false;
      }
    },
    async goFav() {
      if (!this.isLoggedIn || !this.session || !this.session.profile) {
        this.showToast('请先登录网易云');
        return;
      }
      if (!(await this.checkApiAvailability(true))) {
        return;
      }
      this.tab = 'fav';
      this.prevTab = 'fav';
      this.viewTitle = '我的歌单';
      this.songs = [];
      this.playlists = [];
      this.isLoading = true;
      this.tipText = '歌单加载中...';
      try {
        this.myPlaylists = await getUserPlaylists(this.Fetch, this.Dbase, this.session.profile.userId);
        this.playlists = this.myPlaylists.slice();
        if (!this.playlists.length) this.tipText = '暂无我的歌单';
      } catch (e) {
        this.tipText = '歌单加载失败';
      }
      this.isLoading = false;
    },
    async goHistory() {
      this.tab = 'history';
      this.prevTab = 'history';
      this.viewTitle = '播放历史';
      this.playlists = [];
      this.songs = loadListenHistory(this.Dbase);
      this.tipText = this.songs.length ? '' : '无记录';
    },
    async goSearch() {
      this.prevTab = this.tab;
      const kw = await openKeyboard(this.keyword);
      if (kw === null) return;
      this.keyword = kw;
      if (!kw || !kw.trim()) return;
      this.tab = 'search';
      this.viewTitle = '搜索: ' + kw;
      await this.doSearch();
    },
    async doSearch() {
      if (!this.keyword || !this.keyword.trim()) return;
      if (!(await this.checkApiAvailability(true))) {
        return;
      }
      this.isLoading = true;
      this.songs = [];
      this.playlists = [];
      this.tipText = '搜索中...';
      try {
        this.songs = await searchMusic(this.Fetch, this.Dbase, this.keyword.trim(), 1, 30);
        this.searchHistory = saveSearchHistory(this.Dbase, this.keyword.trim());
        if (!this.songs.length) this.tipText = '未搜索到相关歌曲';
      } catch (e) {
        this.tipText = '搜索失败';
      }
      this.isLoading = false;
    },
    useSearchHistory(keyword) {
      this.showSearchHistoryModal = false;
      this.keyword = keyword;
      this.tab = 'search';
      this.viewTitle = '搜索: ' + keyword;
      this.doSearch();
    },
    clearSearchHistoryAction() {
      clearSearchHistory(this.Dbase);
      this.searchHistory = [];
      this.showToast('已清空搜索记录');
    },
    async onPlaylistClick(pl) {
      if (!(await this.checkApiAvailability(true))) {
        return;
      }
      this.prevTab = this.tab;
      this.tab = 'playlist_detail';
      this.viewTitle = pl.title;
      this.isLoading = true;
      this.playlistDetail = pl;
      this.playlistSongs = [];
      try {
        const detail = await getPlaylistDetail(this.Fetch, this.Dbase, pl.playlist_id);
        this.playlistSongs = detail && detail.songs ? detail.songs : [];
        if (!this.playlistSongs.length) this.tipText = '歌单暂无歌曲';
      } catch (e) {
        this.tipText = '歌单加载失败';
      }
      this.isLoading = false;
    },
    closePlaylistDetail() {
      this.tab = this.prevTab;
      this.playlistSongs = [];
      const titleMap = {
        home: '每日推荐',
        local: '本地音乐',
        mine: '我的音乐',
        fav: '我的歌单',
        playlist: '推荐歌单',
        history: '播放历史',
        search: '搜索结果'
      };
      this.viewTitle = titleMap[this.tab] || '网易云音乐';
    },

    onLoginBtnClick() {
      if (this.isLoggedIn || (this.session && this.session.isAnonymous)) {
        this.showLogoutModal = true;
      } else {
        this.showLoginModal = true;
        this.generateQrLogin();
      }
    },
    async generateQrLogin() {
      if (!(await this.checkApiAvailability(true))) {
        this.loginStatusText = '当前内置网易云接口不可用';
        return;
      }
      this.loginStatusText = '正在生成二维码...';
      this.qrImage = '';
      const qrState = await createQrLogin(this.Fetch, this.Dbase);
      if (!qrState) {
        this.loginStatusText = '二维码生成失败';
        return;
      }
      this.qrLoginKey = qrState.key;
      this.qrImage = qrState.qrImage || '';
      this.loginStatusText = qrState.statusText || '等待扫码';
      this.pollLoginStatus();
    },
    pollLoginStatus() {
      this.stopPolling();
      this.pollTimer = setInterval(async () => {
        if (!this.showLoginModal || !this.qrLoginKey) {
          this.stopPolling();
          return;
        }
        const state = await checkQrLogin(this.Fetch, this.Dbase, this.qrLoginKey);
        if (!state) return;
        this.loginStatusText = state.statusText;
        if (state.statusCode === 803) {
          this.stopPolling();
          await this.restoreSession();
          this.showLoginModal = false;
          this.showToast('登录成功');
          await this.goHome();
        } else if (state.statusCode === 800) {
          this.stopPolling();
        }
      }, 2000);
    },
    stopPolling() {
      if (this.pollTimer) {
        clearInterval(this.pollTimer);
        this.pollTimer = null;
      }
    },
    closeLoginModal() {
      this.showLoginModal = false;
      this.stopPolling();
    },
    async startPhoneLogin() {
      if (!(await this.checkApiAvailability(true))) {
        return;
      }
      const phone = await openKeyboard('', { loadOptions: { placeholder: '请输入网易云手机号', inputMode: 'number' } });
      if (phone === null || !String(phone).trim()) return;
      const password = await openKeyboard('', { loadOptions: { placeholder: '请输入网易云密码', inputMode: 'password' } });
      if (password === null || !String(password).trim()) return;
      this.loginStatusText = '正在登录...';
      const session = await loginWithCellphone(this.Fetch, this.Dbase, String(phone).trim(), String(password).trim());
      if (!session) {
        this.loginStatusText = '登录失败，请检查账号密码或稍后再试';
        return;
      }
      await this.restoreSession();
      this.showLoginModal = false;
      this.showToast('登录成功');
      await this.goHome();
    },
    async enterGuestMode() {
      if (!(await this.checkApiAvailability(true))) {
        return;
      }
      const session = await loginAnonymously(this.Fetch, this.Dbase);
      if (!session) {
        this.showToast('游客模式初始化失败');
        return;
      }
      await this.restoreSession();
      this.showLoginModal = false;
      this.showToast('已进入游客模式');
      await this.goHome();
    },
    async logout() {
      await logoutNetease(this.Fetch, this.Dbase);
      this.showLogoutModal = false;
      this.session = null;
      this.isLoggedIn = false;
      this.userInfo = {};
      this.showToast('已退出登录');
      await this.goHome();
    },

    playAllCurrentView() {
      let list = this.tab === 'playlist_detail' ? this.playlistSongs : this.songs;
      if (!list || !list.length) return;
      this.showToast('已发送完整列表至桌面播控');
      this.sendMusicCommand({ action: 'play_list', list: list });
    },
    async downloadSong(song) {
      if (!song || !song.song_mid) return;
      if (this.isSongDownloading(song)) {
        this.showToast('当前歌曲正在下载');
        return;
      }
      if (!this.Fetch && !this.Shell) {
        this.showToast('下载环境不可用');
        return;
      }
      if (!(await this.checkApiAvailability(true))) {
        return;
      }
      this.setSongDownloading(song.song_mid, true);
      try {
        this.showToast('开始下载: ' + (song.title || '当前歌曲'));
        const info = await getSongUrlInfo(this.Fetch, this.Dbase, song.song_mid, 5);
        if (!info || !info.url) {
          this.showToast('无法获取下载地址');
          return;
        }
        let ext = 'mp3';
        if (String(info.quality || '').indexOf('lossless') !== -1 || String(info.type || '').indexOf('flac') !== -1) ext = 'flac';
        else if (String(info.type || '').indexOf('m4a') !== -1 || String(info.url || '').indexOf('.m4a') !== -1) ext = 'm4a';
        const dir = this.getLocalMusicDir();
        const fileName = this.sanitizeFileName((song.title || '未知歌曲') + ' - ' + (song.singer_text || '未知歌手')) + '.' + ext;
        const savedPath = dir + '/' + fileName;
        if (this.Fetch && typeof this.Fetch.downloadFile === 'function') {
          let handle = this.Fetch.downloadFile(info.url, savedPath, { timeout: 1800 });
          await this.waitForDownload(handle, song, savedPath, ext);
        } else if (this.Shell && typeof this.Shell.execAsync === 'function') {
          await this.Shell.execAsync('sh -c \'mkdir -p "' + this.escapeShellDoubleQuoted(dir) + '" && rm -f "' + this.escapeShellDoubleQuoted(savedPath) + '" && curl -k -L --connect-timeout 30 --max-time 1800 "' + this.escapeShellDoubleQuoted(info.url) + '" -o "' + this.escapeShellDoubleQuoted(savedPath) + '"\'');
          await this.saveLocalSongMeta(song, savedPath, ext);
        } else if (this.Shell && typeof this.Shell.exec === 'function') {
          this.Shell.exec('sh -c \'mkdir -p "' + this.escapeShellDoubleQuoted(dir) + '" && rm -f "' + this.escapeShellDoubleQuoted(savedPath) + '" && curl -k -L --connect-timeout 30 --max-time 1800 "' + this.escapeShellDoubleQuoted(info.url) + '" -o "' + this.escapeShellDoubleQuoted(savedPath) + '"\'');
          await this.saveLocalSongMeta(song, savedPath, ext);
        } else {
          throw new Error('download unavailable');
        }
        if (this._pageAlive) this.showToast('下载完成');
      } catch (e) {
        if (this._pageAlive) this.showToast('下载失败');
      } finally {
        if (this._pageAlive) this.setSongDownloading(song.song_mid, false);
      }
    },
    onSongClick(s) {
      this.showToast('已发送至桌面播控: ' + s.title);
      this.nowPlaying = { ...s, quality: 'loading' };
      this.sendMusicCommand({ action: 'play_song', song: { ...s, sourceType: 'netease', platform: 'netease' } });
      saveListenHistory(this.Dbase, s);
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
    togglePlayPause() { this.sendMusicCommand({ action: 'toggle' }); },
    playPrev() { this.sendMusicCommand({ action: 'prev' }); },
    playNext() { this.sendMusicCommand({ action: 'next' }); },
    togglePlayMode() { this.sendMusicCommand({ action: 'toggle_mode' }); },
    volUp() { this.sendMusicCommand({ action: 'vol_up' }); },
    volDown() { this.sendMusicCommand({ action: 'vol_down' }); }
  },
  beforeDestroy() {
    this._pageAlive = false;
    clearDesktopActivity(this, 'apps_wyyyy');
    if (this._bridgeInitTimer) clearTimeout(this._bridgeInitTimer);
    if (this._initialLoadTimer) clearTimeout(this._initialLoadTimer);
    this._bridgeInitTimer = null;
    this._initialLoadTimer = null;
    this.cancelActiveDownloads();
    this.stopPolling();
    if (this.syncTimer) clearInterval(this.syncTimer);
    if (this.toastTimer) clearTimeout(this.toastTimer);
  }
};
</script>

<style scoped lang="less">
@import "../../styles/y07-portrait.css";

.wyyyy-y07-portrait { width:936px; height:1994px; flex-direction:column; }
.y07-side-rail { position:absolute; left:0; right:0; bottom:0; width:936px; height:249px; padding:10px 42px 83px; flex-direction:row; justify-content:space-around; background-color:#1c1c1f; }
.y07-rail-btn { width:190px; height:146px; border-radius:28px; margin:0; }
.y07-rail-btn-txt { font-size:38px; }
.y07-main-shell { width:936px; height:1994px; padding-bottom:249px; }
.y07-top-bar { width:936px; height:208px; padding:83px 42px 0; }
.y07-top-tabs { height:125px; flex-direction:row; }
.y07-top-tab { min-width:190px; height:104px; border-radius:22px; }
.y07-top-tab-txt { font-size:31px; }
.y07-list-item { width:852px; min-height:146px; padding:20px 24px; border-radius:24px; }
.y07-song-title { font-size:36px; }
.y07-song-artist { font-size:28px; }
.y07-mini-player { left:42px; right:42px; bottom:249px; min-height:166px; border-radius:32px; }
.y07-player-cover { width:760px; height:760px; border-radius:32px; }
.y07-player-title { font-size:44px; }
.y07-player-artist { font-size:31px; }
.y07-lyric-line { font-size:34px; line-height:54px; }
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
.pagination-wrap {
  flex-direction: row;
  align-items: center;
  justify-content: center;
  flex-wrap: wrap;
  margin-bottom: 10px;
}
.pagination-wrap-bottom {
  margin-top: 2px;
}
.page-btn,
.page-chip {
  height: 26px;
  min-width: 26px;
  padding-left: 8px;
  padding-right: 8px;
  border-radius: 13px;
  justify-content: center;
  align-items: center;
  margin-left: 3px;
  margin-right: 3px;
  margin-bottom: 4px;
  background-color: #151b25;
}
.page-btn-disabled {
  opacity: 0.35;
}
.page-chip-active {
  background-color: #1d7df2;
}
.page-chip-ellipsis {
  background-color: transparent;
}
.page-btn-txt,
.page-chip-txt {
  color: #cfd8ea;
  font-size: 10px;
  font-weight: 600;
}
.page-chip-txt-active {
  color: #ffffff;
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
.song-bottom-row {
  flex-direction: row;
  align-items: center;
  justify-content: space-between;
  margin-top: 4px;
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
.song-download-btn {
  height: 22px;
  min-width: 40px;
  padding-left: 8px;
  padding-right: 8px;
  border-radius: 11px;
  background-color: rgba(255,255,255,0.07);
  justify-content: center;
  align-items: center;
  margin-left: 8px;
}
.song-download-txt {
  color: #d8e0f2;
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
.modal-overlay {
  position: absolute;
  top: 0;
  left: 0;
  right: 0;
  bottom: 0;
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
.modal-close-inline { margin-top: 0; }
.modal-danger { background-color: rgba(255,69,58,0.2); }
.btn-txt { color: #ffffff; font-size: 11px; }
.btn-danger { color: #ff453a; }
.qrcode-wrap { width: 120px; height: 120px; background-color: #ffffff; border-radius: 6px; margin-bottom: 10px; overflow: hidden; }
.qrcode-wrap-loading { justify-content: center; align-items: center; }
.qrcode-img { width: 120px; height: 120px; }
.login-tip { color: #8E8E93; font-size: 11px; margin-bottom: 6px; text-align: center; }
.login-actions { flex-direction: row; justify-content: space-around; width: 100%; margin-top: 10px; }
.queue-modal-overlay {
  position: absolute; top: 0; left: 0; right: 0; bottom: 0;
  background-color: rgba(0,0,0,0);
  justify-content: center;
  align-items: center;
  transition-property: background-color;
  transition-duration: 0.3s;
}
.queue-modal-overlay-show { background-color: rgba(0,0,0,0.85); }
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
.queue-drawer-show { transform: translateX(0); }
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

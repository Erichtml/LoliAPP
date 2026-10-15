<template>
  <div class="page" :style="playerPageStyle">
    <hole v-if="renderHole" class="video-hole" />

    <div class="danmaku-layer" v-if="!embedded && danmakuOn && hasDanmaku && !showEndScreen && !isDarkMode">
      <text
        v-for="dm in activeDanmakus"
        :key="dm._id"
        class="danmaku-item"
        :style="{
          top: dm._top + 'px',
          left: dm._left + 'px',
          color: dm.color || '#ffffff',
          fontSize: dm._fontSize + 'px',
          opacity: dm._opacity
        }"
      >{{ dm.text }}</text>
    </div>

    <!-- ★ 播放结束推荐画面 -->
    <div class="end-screen" v-if="showEndScreen">
      <scroller class="end-scroller" scroll-direction="horizontal" show-scrollbar="false">
        <div class="end-cols">
          <div v-for="(col, ci) in relatedCols" :key="ci" class="end-col">
            <div v-for="(rv, ri) in col" :key="ri" class="end-card" @click="onRelatedClick(rv)">
              <image class="end-cover" :src="rv.cover" resize="cover" mode="aspectFill"></image>
              <div class="end-meta">
                <text class="end-card-title">{{ rv.title }}</text>
                <text class="end-card-author">{{ rv.author }}</text>
              </div>
            </div>
          </div>
        </div>
      </scroller>
      <div class="end-bottom">
        <text class="end-txt-dim" @click="goBack">退出</text>
        <text class="end-txt-white" @click="replayVideo">重播</text>
      </div>
    </div>

    <div class="dark-overlay" v-if="!embedded && isDarkMode && !showEndScreen && !errorPopup && !showPagePicker" @click="onScreenTap"></div>

    <div class="loading-mask" v-if="loading">
      <div class="loading-content">
        <div class="loading-spinner"></div>
        <text class="loading-text">加载中...</text>
      </div>
    </div>

    <div class="error-mask" v-if="errorPopup" @click.stop="eatEvent" @tap.stop="eatEvent">
      <div class="error-content" @click.stop="eatEvent" @tap.stop="eatEvent">
        <text class="error-title">系统播放器启动失败</text>
        <scroller class="error-scroller" show-scrollbar="true">
          <text class="error-text">{{ errorPopupText }}</text>
          <div style="height: 30px;"></div>
        </scroller>
        <div class="error-actions">
          <div class="error-btn-wrap" @click.stop="copyErrorLog" @tap.stop="copyErrorLog">
            <text class="error-btn" style="pointer-events: none;">复制日志</text>
          </div>
          <div class="error-btn-wrap" @click.stop="closeErrorPopup" @tap.stop="closeErrorPopup">
            <text class="error-btn" style="pointer-events: none;">确定</text>
          </div>
        </div>
      </div>
    </div>

    <div class="page-picker-mask" v-if="!embedded && showPagePicker" @click="togglePagePicker">
      <div class="page-picker-content" @click.stop="eatEvent">
        <text class="page-picker-title">选择分P</text>
        <scroller class="page-picker-scroller" show-scrollbar="true">
          <div
            v-for="(page, idx) in videoPages"
            :key="idx"
            class="page-picker-item"
            :class="{ active: idx === currentPageIndex }"
            @click="switchToPage(idx)"
          >
            <text class="page-picker-item-text">P{{ page.page || (idx + 1) }}: {{ page.title || '未命名' }}</text>
          </div>
        </scroller>
        <div class="page-picker-close" @click="togglePagePicker">
          <text class="page-picker-close-text">关闭</text>
        </div>
      </div>
    </div>

    <!-- ★ 双指缩放/漫游手势层（v2.0.31 混合缩放）：dst=缩放矩形∩屏幕（跟手长大填满两侧
         空地、永不越屏），越屏部分 player.setCrop 裁源补足；1x 单指仍是纯 tap 切控制栏 -->
    <div class="tap-area" v-if="!embedded && !showEndScreen && !errorPopup && !showPagePicker"
         @touchstart="onPlayerTouchStart" @touchmove="onPlayerTouchMove"
         @touchend="onPlayerTouchEnd" @touchcancel="onPlayerTouchCancel"
         @click="onScreenTap"></div>

    <div class="top-bar" v-if="!embedded && showControls && !showEndScreen && !errorPopup">
      <div class="top-left" v-if="!embedded" @click="goBack">
        <div class="icon-wrapper">
          <image class="back-icon" :src="backIcon" resize="contain" />
        </div>
      </div>
      <text class="video-title" v-if="videoTitle">{{ videoTitle }}</text>
      <div class="top-right">
        <div class="jump-buttons">
          <div class="jump-btn" @click="jump(-600)"><text class="jump-text">-10m</text></div>
          <div class="jump-btn" @click="jump(-60)"><text class="jump-text">-1m</text></div>
          <div class="jump-btn" @click="jump(-10)"><text class="jump-text">-10s</text></div>
          <div class="jump-btn" @click="jump(10)"><text class="jump-text">+10s</text></div>
          <div class="jump-btn" @click="jump(60)"><text class="jump-text">+1m</text></div>
          <div class="jump-btn" @click="jump(600)"><text class="jump-text">+10m</text></div>
        </div>
        <div class="action-btn" v-if="videoPages.length > 1" @click="togglePagePicker">
          <text class="action-text" :style="{ color: showPagePicker ? '#FF6699' : '#ffffff' }">P{{ currentPageIndex + 1 }}</text>
        </div>
        <div class="action-btn" v-if="hasDanmaku" @click="toggleDanmaku">
          <text class="action-text" :style="{ color: danmakuOn ? '#FF6699' : '#ffffff' }">弹幕</text>
        </div>
        <div class="action-btn" @click="toggleLoop">
          <text class="action-text" :style="{ color: isLooping ? '#FF6699' : '#ffffff' }">循环</text>
        </div>
        <div class="action-btn" @click="toggleNightMode">
          <text class="action-text" :style="{ color: isDarkMode ? '#FF6699' : '#ffffff' }">夜间</text>
        </div>
        <div class="action-btn" @click="toggleRotation">
          <text class="action-text" :style="{ color: rotationEnabled ? '#FF6699' : '#ffffff' }">旋转</text>
        </div>
        <div class="action-btn" @click="cyclePlaybackRate">
          <text class="action-text" :style="{ color: '#ffffff' }">{{ playbackRateLabel }}</text>
        </div>
      </div>
    </div>

    <div class="danmaku-badge" v-if="!embedded && !showControls && !showEndScreen && !errorPopup && danmakuOn && hasDanmaku">
      <text class="danmaku-badge-txt">弹 {{ danmakuCount }}</text>
    </div>

    <div class="bottom-bar" v-if="!embedded && showControls && !showEndScreen && !errorPopup">
      <div class="play-btn" @click="togglePlay">
        <div class="icon-wrapper">
          <image class="play-icon-img" v-if="isPlaying" :src="playIconPlay" resize="contain" />
          <image class="play-icon-img" v-else :src="playIconPause" resize="contain" />
        </div>
      </div>
      <text class="time-current">{{ formatTime(currentDisplayTime) }}</text>
      <seekbar class="video-seekbar" :min="0" :max="totalDuration" :value="currentDisplayTime"
        active-color="#FF6699" background-color="rgba(255,255,255,0.3)"
        :track-size="4" :handle-size="18" handle-color="#ffffff"
        @changing="onSeekChanging" @change="onSeekChange" />
      <text class="time-total">{{ formatTime(totalDuration) }}</text>
    </div>
  </div>
</template>

<script>
import { isCvi } from '@/res/version.js';
import { BILI_API_URL } from '@/res/base.js';

// ★ 视频双指缩放（v2.0.31 混合版：dst=∩屏幕跟手长大+越屏部分裁源）：全部状态走非响应式
//   _vz*——视频面在 native KMS 层，缩放经 player.setRect/setCrop 直达，页面上没有任何
//   依赖缩放值的节点，零响应式写=零重渲染
const VZ_SCALE_MAX = 4;
const VZ_SCALE_MIN = 1;
const VZ_SNAP_SCALE = 1.05;  // 松手低于此值回弹 1x（与相册一致）
const VZ_APPLY_MS = 66;      // setRect+setCrop 节流：~15fps 前导+尾随冲刷（reneg 开销可控）

export default {
  // ★ 支持被 bilis 收藏页详情弹窗内嵌（tools_video 路由独立用法不带 props，行为不变）
  props: {
    loadOptions: { type: Object, default: null },  // { path, title, autoNext? } 优先于 $page.loadOptions/$route.query
    embedded: { type: [Boolean, String], default: false },  // 内嵌模式：铺满父容器、不 closeSelfPage/goBack
    // ★ 宿主页面（bilis 详情弹窗）传入的 native 视频面屏幕矩形 { top, left, width, height }（逻辑横屏坐标）
    inlineRect: { type: Object, default: null },
    // ★ X7 平台限制：弹窗/scroller 内嵌的 hole 无法穿透页面根渲染层，native KMS 视频面只通过
    //    “页面根持有的 hole”暴露。因此内嵌时由宿主页面根自持 hole，本组件不再渲染自己的 hole；
    //    独立 tools_video 全屏页保持默认渲染自己的 hole，行为不变。
    renderHole: { type: Boolean, default: true }
  },
  watch: {
    // ★ 内嵌模式换源（连播 auto_next）：新 loadOptions 到达后重新初始化播放器
    loadOptions(newVal, oldVal) {
      if (!this.embedded) return;
      if (!newVal || newVal === oldVal) return;
      this.reloadFromLoadOptions();
    }
  },
  data() {
    return {
      player: null, isPlaying: false, currentTime: 0, totalDuration: 1,
      loading: true, showControls: true, isDarkMode: false, isLooping: false,
      isDragging: false, isSeeking: false, dragTime: 0,
      videoPath: '', playVideoPath: '', videoTitle: '',
      updateTimer: null, hideTimer: null, seekResetTimer: null,
      lastCheckTime: -1, stallCount: 0,
      lastSeekAt: 0, lastSeekTarget: 0, seekResumeTimer: null,
      playIconPlay: require('./src/res/video/bf.png'),
      playIconPause: require('./src/res/video/play.png'),
      backIcon: require('./src/res/video/back.png'),
      $page: {},
      screenWidth: 936, screenHeight: 280,
      screenRotation: 0, screenXOffset: 0, screenYOffset: 0,
      videoTop: 50, videoLeft: 0, videoWidth: 936, videoHeight: 180,
      nativeVideoX: 0, nativeVideoY: 0, nativeVideoWidth: 936, nativeVideoHeight: 280,
      topBarPadding: 20, bottomBarPadding: 20,
      isP5Mode: false, useSystemVideoPlayer: false,
      systemPlayerLaunched: false, systemPlayerHiddenOnce: false,
      isBiliMode: false,
      autoNext: '',            // 连续播放模式：'' | 'seq' | 'random'
      danmakuOn: true, danmakuList: [], activeDanmakus: [],
      danmakuTimer: null, danmakuNextIdx: 0, danmakuIdCounter: 0,
      danmakuTrackCount: 6, danmakuTracks: [],
      danmakuSpeed: 1.8, danmakuFontSize: 16, danmakuCharWidth: 12,
      danmakuTrackHeight: 22, danmakuTopMargin: 6,
      danmakuAreaWidth: 936, danmakuAreaHeight: 120, danmakuGap: 40,
      relatedVideos: [], showEndScreen: false, videoEnded: false,
      seekDebounceTimer: null,
      seekInFlight: false,
      positionZeroCount: 0,
      errorPopup: false,
      errorPopupText: '',
      rotationEnabled: false,
      playbackRates: [1.0, 1.5, 2.0, 3.0, 5.0, 0.5],
      playbackRateIndex: 0,
      videoValidationGeneration: 0,
      playerPageDestroyed: false,

      // ★ 新增：播放启动检测相关
      loadingTimeoutTimer: null,    // 加载超时定时器
      initPlayerTimer: null,        // ★ initVideoPlayer 延迟定时器句柄（必须可取消：组件在半初始化窗口内被卸载时，
                                    //   若让它在 destroy 后继续触发，Video.play() 会变成无属主孤儿原生会话）
      playStartTime: 0,             // play() 调用时间戳
      hasReceivedFrame: false,      // 是否收到过有效播放数据
      errorCheckCount: 0,           // 启动阶段错误检查计数

      // ★ 新增：分P视频支持
      videoPages: [],               // 分P列表 [{cid, page, title, url}, ...]
      currentPageIndex: 0,          // 当前分P索引
      showPagePicker: false,        // 是否显示分P选择器
      // ★ 分P切换辅助
      pageSwitching: false,         // 分P地址获取中
      ctxBvid: '',                  // 所属视频 bvid（拉取分P地址用）
      danmakuCid: 0,                // 当前弹幕所属 cid（用于判断切P后是否重拉弹幕）
      ctxRetryUsed: false,          // 播放器 context 未就绪时的一次性重试标记
      danmakuFetchBvid: '',         // 弹幕兜底拉取去重标记
      danmakuFirstSpawnLogged: false, // 首条弹幕生成日志（诊断用，只打一次）
    };
  },

  computed: {
    // ★ 内嵌模式：宿主 bilis 在页面根层用 shell（zIndex 11000）把本组件整体抬到 root hole(10000)/弹窗遮罩(9999)之上；
    //    本组件 .page 铺满 shell（absolute 四角对齐），顶/底控制栏在 .page 内层叠（zIndex 10），因此可见。
    //    独立全屏页（非内嵌）返回空对象，完全沿用原 CSS，行为不变。
    playerPageStyle() {
      if (!this.embedded) return {};
      return {
        position: 'absolute',
        top: '0px', left: '0px', right: '0px', bottom: '0px',
        backgroundColor: 'transparent'
      };
    },
    currentDisplayTime() { return (this.isDragging || this.isSeeking) ? this.dragTime : this.currentTime; },
    danmakuCount() { return this.danmakuList.length; },
    hasDanmaku() { return this.danmakuList.length > 0; },
    playbackRateLabel() {
      return this.playbackRates[this.playbackRateIndex].toFixed(1) + 'x';
    },
    relatedCols() {
      var cols = [];
      for (var i = 0; i < this.relatedVideos.length; i += 2) {
        var col = [this.relatedVideos[i]];
        if (i + 1 < this.relatedVideos.length) col.push(this.relatedVideos[i + 1]);
        cols.push(col);
      }
      return cols;
    }
  },

  mounted() {
    if (isCvi && !this.embedded) {
      var opt = (this.$page && this.$page.loadOptions) ? this.$page.loadOptions : {};
      var path = opt.path || '';
      var title = opt.title || '';
      var falcon = this.$falcon || (typeof $falcon !== 'undefined' ? $falcon : null);
      if (falcon && typeof falcon.navTo === 'function') {
        try {
          falcon.navTo('tools_fmpeg', { path: path, title: title });
          if (this.$page && typeof this.$page.finish === 'function') this.$page.finish();
        } catch (e) {}
      }
      return;
    }

    this.videoPath = this.getVideoPath();
    this.playVideoPath = this.videoPath;
    this.videoTitle = this.getVideoTitle();
    this._vzScale = 1; this._vzTx = 0; this._vzTy = 0; this._vzTouches = {};  // 手势态（非响应式）
    this._vzFrameW = 0; this._vzFrameH = 0;                                   // 整帧尺寸（懒取）
    this.loadAdaptationSetting();
    this.loadPlayerContext();
    this.applyRuntimePlayerOptions();
    this.validateLocalVideoAndStart();
  },

  beforeDestroy() {
    this.playerPageDestroyed = true;
    // ★ Vue2 内部销毁标志：任何残留在事件队列里的定时器回调（300/50/80ms 窗口）
    //   触发时都会先看到此标志，不会再碰原生单例 Video
    this._isDestroyed = true;
    this.videoValidationGeneration++;
    this.cleanup();
    try { console.warn('[bili-video] player destroy, release native surface'); } catch (e) {}
    // ★ 修复 bili 关闭黑屏：原生 stop() 只释放 GStreamer pipeline，不清理 native 视频面；
    //   release() 才会清理视频面/代理/媒体键，避免 root hole 消失后 native 面残留黑屏
    if (this.player && this.player.release) {
      try { this.player.release(); } catch(e) {}
    }
    this.player = null;
  },

  methods: {
    eatEvent() {},

    toBool(val) {
      if (val === true) return true;
      if (val === false) return false;
      if (typeof val === 'number') return val === 1;
      if (typeof val !== 'string') return false;
      var v = val.trim().toLowerCase();
      return v === '1' || v === 'true' || v === 'yes' || v === 'on';
    },

    applyRuntimePlayerOptions() {
      var opt = null;
      if (this.loadOptions) opt = this.loadOptions;
      else if (this.$page && this.$page.loadOptions) opt = this.$page.loadOptions;
      else if (this.$route && this.$route.query) opt = this.$route.query;
      if (!opt) return;
      var forceInternal = this.toBool(opt.internal || opt.forceInternal || opt.force_internal);
      var forceSystem = this.toBool(opt.system || opt.useSystem || opt.useSystemPlayer || opt.forceSystem || opt.force_system);
      if (forceInternal) this.useSystemVideoPlayer = false;
      else if (forceSystem) this.useSystemVideoPlayer = true;
      if (opt.autoNext === 'seq' || opt.autoNext === 'random') this.autoNext = opt.autoNext;
      else this.autoNext = '';
      // ★ 内嵌模式强制走内部播放器（系统播放器会离开本容器，不可用）
      if (this.embedded) this.useSystemVideoPlayer = false;
    },

    // ★ 内嵌模式换源：清理旧播放器后按新 loadOptions 重新初始化
    reloadFromLoadOptions() {
      this.playerPageDestroyed = false;
      this.videoValidationGeneration++;
      this.cleanup();
      this.loading = true;
      this.isPlaying = false;
      this.currentTime = 0;
      this.totalDuration = 1;
      this.showEndScreen = false;
      this.videoEnded = false;
      this.showControls = true;
      this.errorPopup = false;
      this.errorPopupText = '';
      this.showPagePicker = false;
      this.pageSwitching = false;
      this.videoPages = [];
      this.currentPageIndex = 0;
      this.ctxBvid = '';
      this.danmakuCid = 0;
      this.ctxRetryUsed = false;
      this.danmakuFetchBvid = '';
      this.positionZeroCount = 0;
      this.lastCheckTime = -1;
      this.stallCount = 0;
      this.hasReceivedFrame = false;
      this.errorCheckCount = 0;
      this.autoNext = '';
      this.videoPath = this.getVideoPath();
      this.playVideoPath = this.videoPath;
      this.videoTitle = this.getVideoTitle();
      this.isBiliMode = false;
      this.relatedVideos = [];
      this.danmakuList = [];
      this.resetDanmakuState();
      this.applyRuntimePlayerOptions();
      this.loadPlayerContext();
      this.validateLocalVideoAndStart();
    },

    loadAdaptationSetting() {
      try {
        var M = null;
        try { M = require('bridge'); } catch(e) {}
        if (!M && typeof bridge !== 'undefined') M = bridge;
        if (M) {
          var Dbase = M.Datas || M.Dbase;
          if (Dbase && typeof Dbase.read === 'function') {
            var configs = Dbase.read('sys_adaptation_configs');
            if (configs && typeof configs === 'object') {
              this.isP5Mode = !!configs.p5VideoCoords;
              this.useSystemVideoPlayer = !!configs.useSystemVideoPlayer;
            } else { var val = Dbase.read('sys_p5_video'); this.isP5Mode = !!val; }
          }
        }
      } catch(e) {}
    },

    loadPlayerContext() {
      try {
        var M = null;
        try { M = require('bridge'); } catch(e) {}
        if (!M && typeof bridge !== 'undefined') M = bridge;
        if (!M) return;
        var Dbase = M.Datas || M.Dbase;
        if (!Dbase || typeof Dbase.read !== 'function') return;
        var ctx = Dbase.read('bili_player_context');
        if (!ctx || typeof ctx !== 'object') {
          // ★ 宿主写入与内嵌组件挂载可能存在时序差：context 未就绪时延迟重试一次
          if (!this.ctxRetryUsed) {
            this.ctxRetryUsed = true;
            var selfCtx = this;
            setTimeout(function () { selfCtx.loadPlayerContext(); }, 300);
          } else {
            this.ctxRetryUsed = false;
            this.isBiliMode = false;
            try { console.warn('[bili-dm] context missing after retry'); } catch (e) {}
          }
          return;
        }
        try { Dbase.write('bili_player_context', null); } catch(e) {}
        this.ctxRetryUsed = false;
        this.isBiliMode = true;
        this.ctxBvid = ctx.bvid || '';
        if (Array.isArray(ctx.danmakus) && ctx.danmakus.length > 0) {
          var sorted = [];
          for (var i = 0; i < ctx.danmakus.length; i++) {
            var dm = ctx.danmakus[i];
            if (dm && dm.text) {
              var txt = String(dm.text); if (txt.length > 40) txt = txt.substring(0, 40);
              sorted.push({ text: txt, time: parseFloat(dm.time) || 0, color: dm.color || '#ffffff', mode: parseInt(dm.mode) || 1 });
            }
          }
          sorted.sort(function(a, b) { return a.time - b.time; });
          this.danmakuList = sorted;
        }
        if (Array.isArray(ctx.related) && ctx.related.length > 0) this.relatedVideos = ctx.related;

        // ★ 新增：读取分P视频列表
        if (Array.isArray(ctx.pages) && ctx.pages.length > 1) {
          this.videoPages = ctx.pages;
          this.currentPageIndex = parseInt(ctx.currentPageIndex) || 0;
          if (this.currentPageIndex < 0 || this.currentPageIndex >= this.videoPages.length) {
            this.currentPageIndex = 0;
          }
        }
        // 指定分P开播：从该P开播（url 由 bilis 端随 context 带入），并拉取该P弹幕
        if (this.videoPages.length > 0) {
          var cp = this.currentPageIndex;
          var curPg = this.videoPages[cp] || this.videoPages[0];
          this.danmakuCid = parseInt(curPg.cid) || 0;
          if (cp > 0 && curPg && curPg.url) {
            this.videoPath = curPg.url;
            this.playVideoPath = curPg.url;
            this.fetchPageDanmaku(this.danmakuCid);
          }
        }
        // ★ 弹幕兜底：context 未带弹幕时按 bvid 自行拉取，避免宿主偶发为空导致全程无弹幕
        if (this.danmakuList.length === 0 && this.ctxBvid) {
          try { console.warn('[bili-dm] context danmaku empty, fallback fetch bvid=' + this.ctxBvid); } catch (e) {}
          this.fetchContextDanmaku(this.ctxBvid);
        } else {
          try { console.warn('[bili-dm] context danmaku loaded, count=' + this.danmakuList.length); } catch (e) {}
        }
      } catch(e) {}
    },

    // ★ 按 bvid 从后端拉取弹幕（context 弹幕为空时的兜底）
    fetchContextDanmaku(bvid) {
      var self = this;
      if (!bvid || this.danmakuFetchBvid === bvid) return;
      this.danmakuFetchBvid = bvid;
      var M = this.getBridgeModule();
      var Fetch = (M && M.Fetch && typeof M.Fetch.fetch === 'function') ? M.Fetch : null;
      if (!Fetch) return;
      Fetch.fetch(this.getBiliApiBase() + '/bili/video/danmaku/' + bvid, { method: 'GET', timeout: 8 })
        .then(function (res) {
          var text = '';
          try { text = self.bridgeFetchText(res); } catch (e) {}
          var list = [];
          try {
            var d = JSON.parse(text);
            if (d && d.code === 1 && d.data && Array.isArray(d.data.danmakus)) list = d.data.danmakus;
          } catch (e) {}
          if (self.danmakuList.length > 0) return;
          var sorted = [];
          for (var i = 0; i < list.length; i++) {
            var dm = list[i];
            if (dm && dm.text) {
              var txt = String(dm.text); if (txt.length > 40) txt = txt.substring(0, 40);
              sorted.push({ text: txt, time: parseFloat(dm.time) || 0, color: dm.color || '#ffffff', mode: parseInt(dm.mode) || 1 });
            }
          }
          sorted.sort(function (a, b) { return a.time - b.time; });
          self.danmakuList = sorted;
          self.resetDanmakuState();
          if (self.hasDanmaku) self.startDanmakuEngine();
          try { console.warn('[bili-dm] fallback fetched, count=' + sorted.length); } catch (e) {}
        }).catch(function () {
          try { console.warn('[bili-dm] fallback fetch failed'); } catch (e) {}
        });
    },

    isLocalVideoPath(path) {
      if (!path || typeof path !== 'string') return true;
      var p = path.trim(); if (!p) return true;
      var m = p.match(/^([a-zA-Z][a-zA-Z0-9+.-]*):/); if (!m) return true;
      var scheme = (m[1] || '').toLowerCase();
      if (scheme === 'file') return true;
      if (scheme === 'http' || scheme === 'https' || scheme === 'rtsp' || scheme === 'rtmp' || scheme === 'mms') return false;
      return true;
    },

    startSelectedVideoPlayer() {
      this.preparePlaybackPath();
      if (this.useSystemVideoPlayer) {
        this.loading = false;
        this.showControls = false;
        var self = this;
        setTimeout(function() { self.openSystemVideoPlayer(); }, 50);
        return;
      }
      this.getScreenSize();
      this.scheduleInitVideoPlayer(300);
    },

    // ★ 统一调度 initVideoPlayer：句柄留存 + 触发时销毁守卫。
    //   重复调用会先清掉上一个未触发的定时器（换源/重载不会产生两个原生 play()）。
    scheduleInitVideoPlayer(delayMs) {
      var self = this;
      if (this.initPlayerTimer) { clearTimeout(this.initPlayerTimer); this.initPlayerTimer = null; }
      this.initPlayerTimer = setTimeout(function() {
        self.initPlayerTimer = null;
        // ★ 双重销毁守卫：组件标志位 + 组件实例已销毁（宿主弹窗卸载本组件后，
        //   残留定时器仍会触发，绝不能在此时创建原生会话）
        if (self.playerPageDestroyed || self._isDestroyed) return;
        self.initVideoPlayer();
      }, delayMs);
    },

    validateLocalVideoAndStart() {
      var generation = ++this.videoValidationGeneration;
      var expectedPath = this.videoPath;
      if (!this.isLocalVideoPath(expectedPath)) {
        this.startSelectedVideoPlayer();
        return;
      }
      var path = String(expectedPath || '').replace(/^file:\/\//i, '');
      var shell = null;
      try {
        if (typeof bridge !== 'undefined' && bridge.Shell) shell = bridge.Shell;
        else { var bm = require('bridge'); if (bm && bm.Shell) shell = bm.Shell; }
      } catch (e) {}
      if (!shell || typeof shell.getFileSizeAsync !== 'function') {
        this.startSelectedVideoPlayer();
        return;
      }
      var self = this;
      Promise.resolve(shell.getFileSizeAsync(path)).then(function(sizeValue) {
        if (self.playerPageDestroyed || generation !== self.videoValidationGeneration || self.videoPath !== expectedPath) return;
        var size = Number(sizeValue);
        if (size > 0) {
          self.startSelectedVideoPlayer();
          return;
        }
        self.loading = false;
        self.errorPopupText = (size === 0 ? '视频文件为空，可能下载失败或尚未完成。' : '视频文件不存在。') +
          '\n\n文件路径: ' + expectedPath + '\n\n请返回本地视频列表删除后重新下载。';
        self.errorPopup = true;
      }).catch(function() {
        if (self.playerPageDestroyed || generation !== self.videoValidationGeneration || self.videoPath !== expectedPath) return;
        self.startSelectedVideoPlayer();
      });
    },

    closeSelfPage() {
      // ★ 内嵌模式：不关页面（由 bilis 详情弹窗负责关闭/换源）
      if (this.embedded) return;
      if (this.$page && typeof this.$page.finish === 'function') this.$page.finish();
      else if (this.$router && typeof this.$router.back === 'function') this.$router.back();
    },

    openSystemVideoPlayer() {
      if (this.isLocalVideoPath(this.videoPath)) {
        try {
          var shell = null;
          if (typeof bridge !== 'undefined' && bridge.Shell) shell = bridge.Shell;
          else { try { var bm = require('bridge'); if (bm && bm.Shell) shell = bm.Shell; } catch(e) {} }
          if (shell && typeof shell.openSystemVideo === 'function') {
            var ok = false; var detail = ''; var targetUrl = '';
            try {
              var r = shell.openSystemVideo(this.videoPath, this.videoTitle || '');
              if (r && typeof r === 'object' && typeof r.ok !== 'undefined') ok = !!r.ok; else ok = !!r;
              if (r && typeof r === 'object') { if (r.url) detail += 'URL: ' + String(r.url) + '\n'; if (r.error) detail += 'ERROR: ' + String(r.error) + '\n'; if (r.url) targetUrl = String(r.url); }
              else if (typeof r !== 'undefined') detail = String(r);
            } catch(e2) { ok = false; }
            if (ok) {
              var falcon = this.$falcon || (typeof $falcon !== 'undefined' ? $falcon : null);
              if (!falcon || typeof falcon.navTo !== 'function') { this.errorPopupText = '无法打开官方播放器：falcon.navTo 不可用'; this.errorPopup = true; }
              else {
                this.systemPlayerLaunched = true;
                try { falcon.navTo('falcon://8001661999525016/index', { url: targetUrl || this.videoPath, title: this.videoTitle || '' }); var self = this; setTimeout(function () { self.closeSelfPage(); }, 200); return; }
                catch(e3) { this.errorPopupText = '打开官方播放器异常：' + String(e3 && e3.message ? e3.message : e3); this.errorPopup = true; }
              }
            }
            if (!ok) { this.errorPopupText = (detail && detail.trim && detail.trim()) ? detail : '启动系统播放器失败'; if (this.errorPopupText.length > 10000) this.errorPopupText = this.errorPopupText.substring(0, 10000); this.errorPopup = true; }
          }
        } catch(e) {}
        this.useSystemVideoPlayer = false; this.showControls = true; this.loading = true;
        this.getScreenSize(); var self = this;
        self.scheduleInitVideoPlayer(50); return;
      }
      var falcon = this.$falcon || (typeof $falcon !== 'undefined' ? $falcon : null);
      if (!falcon || typeof falcon.navTo !== 'function') { this.closeSelfPage(); return; }
      this.systemPlayerLaunched = true;
      try { falcon.navTo('falcon://8001661999525016/index', { url: this.playVideoPath || this.videoPath, title: this.videoTitle || '' }); this.closeSelfPage(); } catch(e) { this.closeSelfPage(); }
    },

    closeErrorPopup() {
      this.errorPopup = false;
      this.errorPopupText = '';
      // ★ 关闭错误弹窗后返回上一页
      this.goBack();
    },

    copyErrorLog() {
      try {
        var M = this.getBridgeModule();
        if (!M) return;
        var Dbase = M.Datas || M.Dbase;
        if (Dbase && typeof Dbase.read === 'function' && typeof Dbase.write === 'function') {
          var text = String(this.errorPopupText || '');
          if (!text) return;
          var arr = Dbase.read('tools_clipboard_history');
          if (!Array.isArray(arr)) arr = [];
          var idx = arr.indexOf(text);
          if (idx >= 0) arr.splice(idx, 1);
          arr.unshift(text);
          if (arr.length > 50) arr = arr.slice(0, 50);
          Dbase.write('tools_clipboard_history', arr);
          
          var modal = null;
          try { modal = weex.requireModule('modal'); } catch(e) {}
          if (modal && modal.toast) {
            modal.toast({ message: '日志已复制到剪贴板历史', duration: 2 });
          }
        }
      } catch(e) {}
    },

    getScreenSize() {
      try {
        var shell = null;
        if (typeof bridge !== 'undefined' && bridge.Shell) shell = bridge.Shell;
        else { try { var bm = require('bridge'); if (bm && bm.Shell) shell = bm.Shell; } catch(e) {} }
        if (shell && shell.getScreenSize) {
          var size = shell.getScreenSize();
          if (size && size.width && size.height) {
            var w = Number(size.width) || 0; var h = Number(size.height) || 0;
            this.screenWidth = Math.max(w, h); this.screenHeight = Math.min(w, h);
            var rotation = Number(size.rotation);
            this.screenRotation = (rotation === 90 || rotation === 180 || rotation === 270) ? rotation : 0;
            var xo = Number(size.xoffset);
            var yo = Number(size.yoffset);
            this.screenXOffset = (isFinite(xo) && xo >= 0 && xo < 10000) ? Math.floor(xo) : 0;
            this.screenYOffset = (isFinite(yo) && yo >= 0 && yo < 10000) ? Math.floor(yo) : 0;
          }
        }
      } catch(e) {}
      this.calculateLayout();
    },

    calculateLayout() {
      // ★ 内嵌模式：native 视频面 = 宿主 root hole 的屏幕矩形（详情弹窗左半屏），由 bilis 传入 inlineRect
      //    保证视频面与 root hole 严格对齐（避免各自按 44% 推算产生错位）。
      if (this.embedded) {
        var ew = Number(this.screenWidth) || 0;
        var eh = Number(this.screenHeight) || 0;
        if (!ew) ew = 936; if (!eh) eh = 280;
        var r = this.inlineRect || {};
        var rTop = Number(r.top), rLeft = Number(r.left), rW = Number(r.width), rH = Number(r.height);
        this.videoTop = (isFinite(rTop) && rTop >= 0) ? Math.floor(rTop) : 0;
        this.videoLeft = (isFinite(rLeft) && rLeft >= 0) ? Math.floor(rLeft) : 0;
        this.videoWidth = (isFinite(rW) && rW > 0) ? Math.floor(rW) : Math.max(1, Math.floor(ew - 280));
        this.videoHeight = (isFinite(rH) && rH > 0) ? Math.floor(rH) : eh;
        this.topBarPadding = Math.floor(this.videoWidth * 0.02);
        this.bottomBarPadding = this.topBarPadding;
        this.danmakuAreaWidth = this.videoWidth;
        this.danmakuAreaHeight = Math.floor(this.videoHeight * 0.45);
        this.danmakuTrackCount = Math.max(Math.floor((this.danmakuAreaHeight - this.danmakuTopMargin) / this.danmakuTrackHeight), 3);
        // 内嵌必须经过旋转/偏移映射，否则视频面画到错误的物理位置（如屏幕角落）
        this.calculateNativeVideoRect();
        return;
      }
      if (this.isP5Mode) { this.videoTop = 0; this.videoLeft = 20; this.videoWidth = 800; this.videoHeight = 248; }
      else {
        var is960 = (Math.abs(this.screenWidth - 960) < 10 && Math.abs(this.screenHeight - 266) < 10);
        if (is960) { this.videoTop = 108; this.videoLeft = 244; this.videoHeight = 266; this.videoWidth = 472; }
        else { this.videoTop = 0; this.videoLeft = 0; this.videoWidth = this.screenWidth; this.videoHeight = this.screenHeight; }
      }
      this.topBarPadding = Math.floor(this.videoWidth * 0.02);
      this.bottomBarPadding = this.topBarPadding;
      this.danmakuAreaWidth = this.videoWidth;
      this.danmakuAreaHeight = Math.floor(this.videoHeight * 0.45);
      this.danmakuTrackCount = Math.max(Math.floor((this.danmakuAreaHeight - this.danmakuTopMargin) / this.danmakuTrackHeight), 3);
      // ★ 独立全屏页：native 坐标与 videoTop/videoLeft/videoHeight/videoWidth 保持一致（行为不变）
      this.nativeVideoX = this.videoTop;
      this.nativeVideoY = this.videoLeft;
      this.nativeVideoWidth = this.videoHeight;
      this.nativeVideoHeight = this.videoWidth;
    },

    // ★ 内嵌模式：逻辑横屏坐标 → native 视频面物理坐标（含 270° 硬件旋转与 cfg 偏移）
    calculateNativeVideoRect() {
      var top = Number(this.videoTop) || 0;
      var left = Number(this.videoLeft) || 0;
      var width = Math.max(1, Number(this.videoWidth) || 1);
      var height = Math.max(1, Number(this.videoHeight) || 1);
      var rotation = Number(this.screenRotation) || 0;
      var xoffset = Number(this.screenXOffset) || 0;
      var yoffset = Number(this.screenYOffset) || 0;
      if (rotation === 270) {
        this.nativeVideoX = yoffset + top;
        this.nativeVideoY = xoffset + Math.max(0, this.screenWidth - left - width);
        this.nativeVideoWidth = height;
        this.nativeVideoHeight = width;
      } else if (rotation === 90) {
        this.nativeVideoX = yoffset + Math.max(0, this.screenHeight - top - height);
        this.nativeVideoY = xoffset + left;
        this.nativeVideoWidth = height;
        this.nativeVideoHeight = width;
      } else if (rotation === 180) {
        this.nativeVideoX = xoffset + Math.max(0, this.screenWidth - left - width);
        this.nativeVideoY = yoffset + Math.max(0, this.screenHeight - top - height);
        this.nativeVideoWidth = width;
        this.nativeVideoHeight = height;
      } else {
        this.nativeVideoX = xoffset + left;
        this.nativeVideoY = yoffset + top;
        this.nativeVideoWidth = width;
        this.nativeVideoHeight = height;
      }
    },

    getVideoPath() {
      if (this.loadOptions && this.loadOptions.path) return this.loadOptions.path;
      if (this.$page && this.$page.loadOptions && this.$page.loadOptions.path) return this.$page.loadOptions.path;
      if (this.$route && this.$route.query && this.$route.query.path) return decodeURIComponent(this.$route.query.path);
      return '/userdisk/My/a.mp4';
    },

    getVideoTitle() {
      if (this.loadOptions && this.loadOptions.title) return decodeURIComponent(this.loadOptions.title);
      if (this.$page && this.$page.loadOptions && this.$page.loadOptions.title) return decodeURIComponent(this.$page.loadOptions.title);
      if (this.$route && this.$route.query && this.$route.query.title) return decodeURIComponent(this.$route.query.title);
      var path = this.videoPath || '';
      if (path) { var parts = path.split('/'); var fn = parts[parts.length - 1] || ''; var di = fn.lastIndexOf('.'); if (di > 0) fn = fn.substring(0, di); if (fn) return fn; }
      return '';
    },

    getBridgeModule() {
      if (typeof bridge !== 'undefined') return bridge;
      try { return require('bridge'); } catch (e) {}
      return null;
    },

    isProxyPath(path) {
      if (!path || typeof path !== 'string') return false;
      return path.indexOf('/__video_proxy__/') >= 0 && path.indexOf('127.0.0.1:') >= 0;
    },

    isBiliVideoUrl(path) {
      if (!path || typeof path !== 'string') return false;
      var url = path.toLowerCase();
      return url.indexOf('bilibili.com') >= 0
        || url.indexOf('bilivideo.com') >= 0
        || url.indexOf('akamaized.net') >= 0
        || url.indexOf('mountaintoys.cn') >= 0
        || url.indexOf('hdslb.com') >= 0
        || url.indexOf('os=mcdn') >= 0
        || url.indexOf('bvc=vod') >= 0;
    },

    shouldUseLocalProxy() {
      return !this.isLocalVideoPath(this.videoPath) && !this.isProxyPath(this.videoPath);
    },

    buildLocalProxyPath(path) {
      if (!path || typeof path !== 'string') return path;
      try {
        var M = this.getBridgeModule();
        if (!M || !M.Video || typeof M.Video.getProxyUrl !== 'function') return path;
        var isBiliVideo = this.isBiliVideoUrl(path);
        if (isBiliVideo) {
          return M.Video.getProxyUrl(
            path,
            'https://www.bilibili.com',
            'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/138.0.0.0 Safari/537.36',
            'https://www.bilibili.com'
          );
        }
        return M.Video.getProxyUrl(path);
      } catch (e) {}
      return path;
    },

    preparePlaybackPath() {
      this.playVideoPath = this.videoPath;
      if (!this.shouldUseLocalProxy()) return;
      this.playVideoPath = this.buildLocalProxyPath(this.videoPath);
},

    getRotateFlag() {
      if (this.isP5Mode) return false;
      return !this.rotationEnabled;
    },

    applyPlaybackRate() {
      if (!this.player || typeof this.player.setPlaybackRate !== 'function') return;
      try { this.player.setPlaybackRate(this.playbackRates[this.playbackRateIndex]); } catch (e) {}
    },

    cyclePlaybackRate() {
      this.playbackRateIndex++;
      if (this.playbackRateIndex >= this.playbackRates.length) this.playbackRateIndex = 0;
      this.applyPlaybackRate();
      this.scheduleHideControls();
      this.emitControlState();
    },

    restartPlayerWithState(targetMs, shouldResume) {
      var self = this;
      if (this.updateTimer) { clearInterval(this.updateTimer); this.updateTimer = null; }
      if (this.loadingTimeoutTimer) { clearTimeout(this.loadingTimeoutTimer); this.loadingTimeoutTimer = null; }
      if (this.player) {
        try { this.player.stop(); } catch (e) {}
        this.player = null;
      }
      this.loading = true;
      this.showEndScreen = false;
      this.videoEnded = false;
      this.positionZeroCount = 0;
      this.lastCheckTime = -1;
      this.stallCount = 0;
      this.hasReceivedFrame = false;
      this.errorCheckCount = 0;
      if (typeof targetMs === 'number' && targetMs > 0) this.seekDanmakuTo(targetMs);

      // ★ 拆成两个平级定时器（原嵌套：80ms 后 init、再 250ms 后 seek/暂停，总时序保持 80/330ms 不变）；
      //   init 走可取消调度（rotation 连点/快速关闭时不会产生孤儿 play()），seek 段补销毁守卫。
      self.scheduleInitVideoPlayer(80);
      setTimeout(function () {
        if (self.playerPageDestroyed) return;
        if (!self.player) return;
        if (typeof targetMs === 'number' && targetMs > 0) {
          try { self.player.seek(targetMs); } catch (e) {}
          self.currentTime = targetMs;
        }
        if (!shouldResume) {
          try { self.player.pause(); } catch (e) {}
          self.isPlaying = false;
        }
      }, 330);
    },

    toggleRotation() {
      var targetMs = this.currentDisplayTime;
      var shouldResume = this.isPlaying;
      this.rotationEnabled = !this.rotationEnabled;
      this.scheduleHideControls();
      if (!this.player) return;
      this.restartPlayerWithState(targetMs, shouldResume);
    },

    // ★ 内嵌模式：供宿主页面（bilis.vue）轮询/事件同步的控制栏状态快照
    getControlState() {
      return {
        isPlaying: this.isPlaying,
        currentTime: this.currentTime,
        totalDuration: this.totalDuration,
        currentDisplayTime: this.currentDisplayTime,
        isLooping: this.isLooping,
        danmakuOn: this.danmakuOn,
        hasDanmaku: this.hasDanmaku,
        danmakuCount: this.danmakuList.length,
        isDarkMode: this.isDarkMode,
        rotationEnabled: this.rotationEnabled,
        playbackRateLabel: this.playbackRateLabel,
        videoTitle: this.videoTitle,
        videoPages: this.videoPages,
        currentPageIndex: this.currentPageIndex,
        loading: this.loading,
        errorPopup: this.errorPopup,
        showEndScreen: this.showEndScreen
      };
    },

    // ★ 内嵌模式：向宿主页面广播控制栏状态（供 bilis.vue 刷新控制栏）
    emitControlState() {
      if (!this.embedded) return;
      try { this.$emit('video-state', this.getControlState()); } catch (e) {}
    },

    // ★ 显示播放错误弹窗
    showPlayError(msg) {
      this.loading = false;
      this.isPlaying = false;
      this.errorPopupText = msg || '视频播放失败';
      this.errorPopup = true;
      // 停止所有定时器
      if (this.updateTimer) { clearInterval(this.updateTimer); this.updateTimer = null; }
      if (this.loadingTimeoutTimer) { clearTimeout(this.loadingTimeoutTimer); this.loadingTimeoutTimer = null; }
    },

    // ★ 通过 C++ getState 接口检查管线错误
    checkPipelineState() {
      if (!this.player) return null;
      try {
        if (typeof this.player.getState === 'function') {
          return this.player.getState();
        }
      } catch(e) {}
      return null;
    },

    initVideoPlayer() {
      // ★ 销毁守卫：组件已卸载（或宿主弹窗已关闭）时绝不再碰原生单例 Video，
      //   防止孤儿原生会话持有 KMS 视频面（设备重启/卡死根因）
      if (this.playerPageDestroyed || this._isDestroyed) return;
      var vm = null;
      vm = this.getBridgeModule();

      if (!vm || !vm.Video) {
        // ★ 播放器模块不存在
        this.showPlayError('播放器模块未加载，无法播放视频');
        return;
      }

      this.player = vm.Video;
      this._vzFrameW = 0; this._vzFrameH = 0;  // 新源整帧尺寸未知，下次手势懒取（caps 未协商时重试）
      this.vzResetZoom(false);  // 新管线按基础矩形 play：缩放态必须归零（换源/旋转重启共用本入口）
      this.playStartTime = Date.now();
      this.hasReceivedFrame = false;
      this.errorCheckCount = 0;
var ok;
      // ★ 内嵌模式：nativeVideo* 已经 calculateNativeVideoRect 完成 270° 旋转/偏移映射；
      //    独立全屏页：nativeVideo* 与 videoTop/videoLeft/videoHeight/videoWidth 一致，行为不变
      if (this.isP5Mode)
        ok = this.player.play(this.playVideoPath, this.nativeVideoX, this.nativeVideoY, this.nativeVideoWidth, this.nativeVideoHeight, false);
      else
        ok = this.player.play(this.playVideoPath, this.nativeVideoX, this.nativeVideoY, this.nativeVideoWidth, this.nativeVideoHeight, this.getRotateFlag());
      try { console.warn('[bili-video] play ok=' + !!ok + ' rect=' + this.nativeVideoX + ',' + this.nativeVideoY + ',' + this.nativeVideoWidth + ',' + this.nativeVideoHeight + ' rotate=' + this.getRotateFlag()); } catch (e) {}
if (!ok) {
// ★ play() 直接返回 false，立即弹窗
        this.showPlayError('视频启动失败\n\n文件路径: ' + this.videoPath + '\n\n可能原因:\n• 文件不存在或路径错误\n• 视频格式不支持\n• 系统解码器未就绪');
        return;
      }

      this.isPlaying = true;
      this.loading = true;  // ★ 保持 loading 状态，等确认播放正常后再关闭
      this.applyPlaybackRate();
      this.startUpdateTimer();
      this.scheduleHideControls();
      if (this.hasDanmaku) this.startDanmakuEngine();

      // ★ 启动加载超时检测
      this.startLoadingTimeout();
    },

    // ★ 加载超时检测：网络视频 20 秒，本地视频 10 秒
    startLoadingTimeout() {
      if (this.loadingTimeoutTimer) clearTimeout(this.loadingTimeoutTimer);

      var isNetwork = !this.isLocalVideoPath(this.videoPath);
      var timeoutMs = isNetwork ? 20000 : 10000;

      var self = this;
      this.loadingTimeoutTimer = setTimeout(function() {
        self.loadingTimeoutTimer = null;

        // 如果此时仍在 loading 且从未收到有效帧
        if (self.loading && !self.hasReceivedFrame) {
          // 再查一次管线状态
          var stateInfo = self.checkPipelineState();
var detail = '';
          if (stateInfo && stateInfo.hasError) {
            detail = stateInfo.error || '管线错误';
          }

          var msg = '视频加载超时（' + Math.round(timeoutMs / 1000) + '秒无响应）\n\n文件: ' + self.videoPath;
          if (detail) msg += '\n\n错误信息: ' + detail;
          else msg += '\n\n可能原因:\n• 视频编码格式不支持\n• 文件已损坏\n• 网络连接异常';

          self.showPlayError(msg);
          // 清理管线
          try { self.player.stop(); } catch(e) {}
        }
      }, timeoutMs);
    },

    startUpdateTimer() {
      var self = this;
      if (this.updateTimer) clearInterval(this.updateTimer);
      this.updateTimer = setInterval(function() {
        if (self.isDragging || self.isSeeking || !self.player) return;
        if (self.seekInFlight) return;

        try {
          // ★ 每隔一段时间检查管线错误状态
          self.errorCheckCount++;
          if (self.errorCheckCount % 4 === 0) {  // 每 2 秒检查一次
            var stateInfo = self.checkPipelineState();
            if (stateInfo && stateInfo.hasError) {
              var errMsg = stateInfo.error || '未知播放错误';
              self.showPlayError('视频播放出错\n\n' + errMsg + '\n\n文件: ' + self.videoPath);
              try { self.player.stop(); } catch(e) {}
              return;
            }
          }

          var info = self.player.getInfo();
          if (!info) return;

          // ★ 收到有效播放数据后，关闭 loading 并取消超时
          if (!self.hasReceivedFrame) {
            // position > 0 或 duration > 0 表示管线已经开始工作
            if ((info.position && info.position > 0) || (info.duration && info.duration > 0)) {
              self.hasReceivedFrame = true;
              self.loading = false;
if (self.loadingTimeoutTimer) {
                clearTimeout(self.loadingTimeoutTimer);
                self.loadingTimeoutTimer = null;
              }
            } else {
              // ★ 仍在等待中，检查管线是否已经出错
              // 如果 play 已经超过 3 秒但 getState 显示 null/error，提前报错
              var elapsed = Date.now() - self.playStartTime;
              if (elapsed > 3000 && self.errorCheckCount % 2 === 0) {
                var earlyState = self.checkPipelineState();
                if (earlyState && earlyState.hasError) {
var earlyErr = earlyState.error || '管线启动失败';
                  self.showPlayError('视频无法播放\n\n' + earlyErr + '\n\n文件: ' + self.videoPath);
                  try { self.player.stop(); } catch(e) {}
                  return;
                }
                // ★ 如果管线状态是 null（已崩溃），也报错
                if (earlyState && earlyState.state === 'null') {
self.showPlayError('视频播放管线已停止\n\n文件: ' + self.videoPath + '\n\n可能原因: 视频格式不支持或文件损坏');
                  try { self.player.stop(); } catch(e) {}
                  return;
                }
              }
              return;  // 还在等 loading，不更新进度条
            }
          }

          // ★ position=0 保护
          if (info.position === 0 && self.currentTime > 5000) {
            self.positionZeroCount++;
            if (self.positionZeroCount < 8) return;
          } else {
            self.positionZeroCount = 0;
          }

          if (typeof info.position === 'number') {
            // ★ 播放结束检测
            if (info.duration > 0 && info.position > 0
                && info.position === self.lastCheckTime) {
              if (info.position >= info.duration - 2000) {
                self.stallCount++;
                if (self.stallCount >= 4) {
                  if (self.isLooping) {
                    self.player.seek(0);
                    self.player.resume();
                    self.currentTime = 0;
                    self.stallCount = 0;
                    self.resetDanmakuState();
                  } else {
                    self.isPlaying = false;
                    self.stallCount = 0;
                    self.videoEnded = true;
                    self.onVideoEnd();
                  }
                }
              }
            } else {
              self.stallCount = 0;
            }

            self.lastCheckTime = info.position;
            self.currentTime = info.position;
          }
          if (typeof info.duration === 'number' && info.duration > 0) {
            self.totalDuration = info.duration;
          }
        } catch(e) {}
        // ★ 内嵌模式：每 tick 向宿主广播控制栏状态（进度实时刷新）
        if (self.embedded) { try { self.$emit('video-state', self.getControlState()); } catch (e) {} }
      }, 500);
    },

    onVideoEnd() {
      // ★ 连续播放：自然播完后自动退出本页并通知 bilis 跳下一个视频
      if (this.autoNext === 'seq' || this.autoNext === 'random') {
        this.triggerAutoNext();
        return;
      }
      if (this.isBiliMode && this.relatedVideos.length > 0) { this.showEndScreen = true; this.showControls = false; }
      this.emitControlState();
    },

    // ★ 连续播放：emit auto_next → 清理播放器 → 关闭本页（bilis 端 consumeAutoNext 负责取下一个）
    triggerAutoNext() {
      var mode = this.autoNext;
      this.autoNext = '';  // 防重复触发
      this.videoEnded = true;
      var falcon = this.$falcon || (typeof $falcon !== 'undefined' ? $falcon : null);
      if (falcon && typeof falcon.emit === 'function') {
        try { falcon.emit('tools_video', { action: 'auto_next', mode: mode }); } catch (e) {}
      }
      this.cleanup();
      var self = this;
      setTimeout(function () { self.closeSelfPage(); }, 30);
    },

    onRelatedClick(rv) {
      if (!rv || !rv.bvid) return; this.showEndScreen = false;
      try {
        var M = null;
        try { M = require('bridge'); } catch(e) {}
        if (!M && typeof bridge !== 'undefined') M = bridge;
        if (M) {
          var Dbase = M.Datas || M.Dbase;
          if (Dbase && typeof Dbase.write === 'function') {
            Dbase.write('bili_pending_related', { bvid: rv.bvid, title: rv.title || '', author: rv.author || '', cover: rv.cover || '', play: rv.play || 0 });
          }
        }
      } catch(e) {}
      var falcon = this.$falcon || (typeof $falcon !== 'undefined' ? $falcon : null);
      if (falcon && typeof falcon.emit === 'function') {
        falcon.emit('tools_video', { action: 'play_related', bvid: rv.bvid, title: rv.title || '', author: rv.author || '', cover: rv.cover || '', play: rv.play || 0 });
      }
      this.cleanup();
      var self = this;
      setTimeout(function () { self.closeSelfPage(); }, 30);
    },

    replayVideo() {
      this.showEndScreen = false; this.videoEnded = false;
      if (this.player) { this.player.seek(0); this.player.resume(); this.isPlaying = true; this.currentTime = 0; this.resetDanmakuState(); this.scheduleHideControls(); }
    },

    scheduleHideControls() {
      var self = this; if (this.hideTimer) clearTimeout(this.hideTimer);
      this.hideTimer = setTimeout(function() { if (!self.isDragging) self.showControls = false; }, 4000);
    },

    onScreenTap() {
      if (this.showEndScreen) return;
      if (this._vzHasMoved) { this._vzHasMoved = false; return; }  // 手势后的残留 click 不切控制栏
      if (this._vzSuppressUntil && Date.now() < this._vzSuppressUntil) return;
      this.showControls = !this.showControls;
      if (this.showControls) this.scheduleHideControls();
    },

    // ===== 视频双指缩放/漫游手势引擎（v2.0.26，移植相册 v2.0.25 真机定案形态） =====
    // 事件读取铁律同 extractKeyboardTouchPoint：列表挂 event 本体、changedTouches 优先
    // （e.touches 常 undefined）、坐标 pageX→screenX→clientX；跨帧触点池 _vzTouches
    // （identifier=内核 TRACKING_ID）。放大态(>1.001)单指漫游+边界钳制（缩放矩形恒罩住
    // 基础视口）；松手 <1.05 回弹 1x；2→1 指无缝 rebase；手势后 600ms 压 onScreenTap。

    vzReadPoint(t) {
      const x = Number(t.pageX !== undefined ? t.pageX : (t.screenX !== undefined ? t.screenX : (t.clientX !== undefined ? t.clientX : t.x)));
      const y = Number(t.pageY !== undefined ? t.pageY : (t.screenY !== undefined ? t.screenY : (t.clientY !== undefined ? t.clientY : t.y)));
      return { x: Number.isFinite(x) ? x : 0, y: Number.isFinite(y) ? y : 0 };
    },

    vzEventList(event, preferChanged) {
      const src = event || {};
      const primary = preferChanged ? 'changedTouches' : 'touches';
      const secondary = preferChanged ? 'touches' : 'changedTouches';
      const sources = [src, src.data, src.detail, src.detail && src.detail.data];
      for (let i = 0; i < sources.length; i++) {
        const s = sources[i];
        if (!s) continue;
        const list = s[primary] || s[secondary];
        if (list && list.length) return list;
      }
      return null;
    },

    vzTouchId(t, i) {
      if (t.identifier != null) return t.identifier;
      if (t.id != null) return t.id;
      return i;
    },

    vzPoolUpdate(event) {
      if (!this._vzTouches) this._vzTouches = {};
      const list = this.vzEventList(event, false) || [];
      for (let i = 0; i < list.length; i++) {
        this._vzTouches[this.vzTouchId(list[i], i)] = this.vzReadPoint(list[i]);
      }
    },

    vzPoolRemove(event) {
      if (!this._vzTouches) this._vzTouches = {};
      const src = event || {};
      const sources = [src, src.data, src.detail, src.detail && src.detail.data];
      let changed = null;
      let touches = null;
      for (let i = 0; i < sources.length; i++) {
        const s = sources[i];
        if (!s) continue;
        if (!changed && s.changedTouches && s.changedTouches.length) changed = s.changedTouches;
        if (!touches && s.touches && s.touches.length) touches = s.touches;
        if (changed && touches) break;
      }
      if (changed) {
        for (let i = 0; i < changed.length; i++) {
          delete this._vzTouches[this.vzTouchId(changed[i], i)];
        }
      } else if (touches) {
        // 只带 touches 的 end = 仍按住的手指：整池替换防僵尸触点
        const pool = {};
        for (let i = 0; i < touches.length; i++) {
          pool[this.vzTouchId(touches[i], i)] = this.vzReadPoint(touches[i]);
        }
        this._vzTouches = pool;
      }
    },

    vzPoolPoints() {
      const pool = this._vzTouches || {};
      return Object.keys(pool).map(k => pool[k]);
    },

    vzDist(a, b) {
      const dx = a.x - b.x;
      const dy = a.y - b.y;
      return Math.sqrt(dx * dx + dy * dy);
    },

    // 逻辑横屏矩形 → native 物理矩形（与 calculateLayout/calculateNativeVideoRect 同一套映射，
    // 但不做 max(0,·) 收敛——v2.0.31 起越屏部分由 vzApplyRect 交屏幕求交集+裁源，不靠 KMS）
    vzLogicalToNative(top, left, width, height) {
      if (this.embedded) {
        const rotation = Number(this.screenRotation) || 0;
        const xoffset = Number(this.screenXOffset) || 0;
        const yoffset = Number(this.screenYOffset) || 0;
        if (rotation === 270) return { x: yoffset + top, y: xoffset + this.screenWidth - left - width, w: height, h: width };
        if (rotation === 90) return { x: yoffset + this.screenHeight - top - height, y: xoffset + left, w: height, h: width };
        if (rotation === 180) return { x: xoffset + this.screenWidth - left - width, y: yoffset + this.screenHeight - top - height, w: width, h: height };
        return { x: xoffset + left, y: yoffset + top, w: width, h: height };
      }
      // 独立全屏页：native 面在 480x960 raw portrait 空间，逻辑→物理=转置+x 镜面
      // （同 calculateNativeVideoRect 的 270° 分支）。v2.0.28 真机反馈：纯转置下漫游
      // x 与手指反向——基础矩形水平居中，镜面被对称性隐藏，非对称漫游才暴露。
      return { x: top, y: this.screenWidth - left - width, w: height, h: width };
    },

    vzClampXY(tx, ty) {
      const s = this._vzScale;
      if (s <= 1.001) return { x: 0, y: 0 };
      const mx = Math.max(0, (this.videoWidth * (s - 1)) / 2);
      const my = Math.max(0, (this.videoHeight * (s - 1)) / 2);
      return {
        x: Math.max(-mx, Math.min(mx, tx)),
        y: Math.max(-my, Math.min(my, ty)),
      };
    },

    // 面板空间屏幕边界（render-rectangle 坐标系）。独立页=CRTC 480x960（pen 探针
    // /sys/class/drm/card0-DSI-1/modes 定案；is960 布局的 108/244/266/472 实为面板
    // 空间数字——108+266=374>266 逻辑屏高，只在 480 宽 CRTC 下自洽）；内嵌=按
    // 旋转/偏移映射出的可达范围。
    vzScreenBoundsNative() {
      if (this.embedded) {
        const rotation = Number(this.screenRotation) || 0;
        const xoffset = Number(this.screenXOffset) || 0;
        const yoffset = Number(this.screenYOffset) || 0;
        if (rotation === 90 || rotation === 270)
          return { x: yoffset, y: xoffset, w: Number(this.screenHeight) || 0, h: Number(this.screenWidth) || 0 };
        return { x: xoffset, y: yoffset, w: Number(this.screenWidth) || 0, h: Number(this.screenHeight) || 0 };
      }
      return { x: 0, y: 0, w: 480, h: 960 };
    },

    // 把当前缩放态下发到 native（v2.0.31 混合缩放）：dst = 缩放矩形 ∩ 屏幕——跟手
    // 长大、填满基础矩形两侧空地，但永不越屏（越屏 dst 被驱动收窄压扁，探针实锤）；
    // 越出屏幕的缩放量由 setCrop 裁源补足。s=1 时 dst=基础矩形、零裁剪。
    // 旧 .so 无 setCrop 静默禁用；setRect 缺失时退化为纯裁剪（dst 恒定）。
    // ★ v2.0.28 教训存档：kmssink render-rectangle 是 GstValueArray of gint，vararg
    //   裸写=marshal 错配→VOP 死机；native 侧必须走类型化 overlay 接口。
    vzApplyRect(force) {
      if (this.playerPageDestroyed || !this.player) return;
      if (typeof this.player.setCrop !== 'function') return;
      if (!this._vzFrameW) {
        // 整帧尺寸未取到（caps 未协商/新换源）：懒取一次，失败等下次手势再试
        try {
          if (typeof this.player.getFrameSize !== 'function') return;
          const fs = this.player.getFrameSize();
          if (fs && fs.w > 0 && fs.h > 0) { this._vzFrameW = fs.w; this._vzFrameH = fs.h; }
          else return;
        } catch (e) { return; }
      }
      const now = Date.now();
      if (!force && this._vzAppliedAt && now - this._vzAppliedAt < VZ_APPLY_MS) {
        this.vzScheduleApply();
        return;
      }
      this._vzAppliedAt = now;
      if (this._vzApplyTimer) { clearTimeout(this._vzApplyTimer); this._vzApplyTimer = null; }
      const bw = Math.max(1, Number(this.videoWidth) || 1);
      const bh = Math.max(1, Number(this.videoHeight) || 1);
      const s = this._vzScale;
      const w = Math.max(1, Math.round(bw * s));
      const h = Math.max(1, Math.round(bh * s));
      const left = Math.round((Number(this.videoLeft) || 0) + (bw - w) / 2 + this._vzTx);
      const top = Math.round((Number(this.videoTop) || 0) + (bh - h) / 2 + this._vzTy);
      const r = this.vzLogicalToNative(top, left, w, h);   // 缩放大矩形（面板空间，含镜面）
      const sb = this.vzScreenBoundsNative();
      const fw = this._vzFrameW, fh = this._vzFrameH;
      if (!sb || sb.w <= 0 || sb.h <= 0 || r.w <= 0 || r.h <= 0) return;
      // dst = 缩放矩形 ∩ 屏幕（漫游钳制保证基础视口恒在矩形内，交集非空）
      const vx = Math.max(sb.x, r.x);
      const vy = Math.max(sb.y, r.y);
      const vx2 = Math.min(sb.x + sb.w, r.x + r.w);
      const vy2 = Math.min(sb.y + sb.h, r.y + r.h);
      if (vx2 - vx < 1 || vy2 - vy < 1) return;
      // 裁剪窗口 = 屏上可见部分相对缩放矩形的位置 × 整帧（s=1 且基础矩形在屏内 →
      // 零裁剪；镜面已编码在 r 的映射里，漫游方向自动正确）
      const cx = (vx - r.x) / r.w * fw;
      const cy = (vy - r.y) / r.h * fh;
      const cw = (vx2 - vx) / r.w * fw;
      const ch = (vy2 - vy) / r.h * fh;
      // 取整后窗口可能±1px越帧界，钳回帧内（保证 L+窗口+R==fw 不扩帧）
      const L = Math.max(0, Math.min(fw - 1, Math.round(cx)));
      const T = Math.max(0, Math.min(fh - 1, Math.round(cy)));
      const R = Math.max(0, Math.min(fw - 1, Math.round(fw - cx - cw)));
      const B = Math.max(0, Math.min(fh - 1, Math.round(fh - cy - ch)));
      try {
        if (typeof this.player.setRect === 'function') this.player.setRect(vx, vy, vx2 - vx, vy2 - vy);
        this.player.setCrop(L, T, R, B);
      } catch (e) {}
    },

    vzScheduleApply() {
      if (this._vzApplyTimer) return;
      const self = this;
      this._vzApplyTimer = setTimeout(function () {
        self._vzApplyTimer = null;
        self.vzApplyRect(true);
      }, VZ_APPLY_MS);
    },

    vzResetZoom(forceApply) {
      this._vzScale = 1;
      this._vzTx = 0;
      this._vzTy = 0;
      this._vzTouches = {};
      this._vzPinch = null;
      this._vzSingle = null;
      this._vzHasMoved = false;
      if (forceApply) this.vzApplyRect(true);
    },

    onPlayerTouchStart(event) {
      this.vzPoolUpdate(event);
      const pts = this.vzPoolPoints();
      if (pts.length >= 2) {
        this._vzPinch = { dist: Math.max(this.vzDist(pts[0], pts[1]), 10), scale: this._vzScale || 1 };
        this._vzSingle = null;
        this._vzHasMoved = true;  // 双指落下即手势，抬起后补发的 click 不切控制栏
      } else if (pts.length === 1) {
        this._vzSingle = { x: pts[0].x, y: pts[0].y };
        this._vzStartTx = this._vzTx || 0;
        this._vzStartTy = this._vzTy || 0;
        this._vzHasMoved = false;
      }
    },

    onPlayerTouchMove(event) {
      this.vzPoolUpdate(event);
      const pts = this.vzPoolPoints();
      if (this._vzPinch) {
        if (pts.length < 2) return;
        const dist = this.vzDist(pts[0], pts[1]);
        let scale = (this._vzPinch.scale * dist) / this._vzPinch.dist;
        scale = Math.max(VZ_SCALE_MIN, Math.min(scale, VZ_SCALE_MAX));
        this._vzScale = Math.round(scale * 100) / 100;
        const c = this.vzClampXY(this._vzTx || 0, this._vzTy || 0);
        this._vzTx = c.x;
        this._vzTy = c.y;
        this._vzHasMoved = true;
        this.vzApplyRect(false);
      } else if (pts.length === 1 && this._vzSingle) {
        const dx = pts[0].x - this._vzSingle.x;
        const dy = pts[0].y - this._vzSingle.y;
        if (Math.abs(dx) > 6 || Math.abs(dy) > 6) this._vzHasMoved = true;
        if ((this._vzScale || 1) > 1.001) {
          const c = this.vzClampXY(this._vzStartTx + dx, this._vzStartTy + dy);
          this._vzTx = c.x;
          this._vzTy = c.y;
          this.vzApplyRect(false);
        }
      }
    },

    onPlayerTouchEnd(event) {
      const wasMoved = !!this._vzHasMoved;  // 回弹路径 vzResetZoom 会先清 _vzHasMoved，先存住
      this.vzPoolRemove(event);
      const pts = this.vzPoolPoints();
      if (pts.length === 0) {
        if (this._vzPinch) {
          this._vzPinch = null;
          if ((this._vzScale || 1) < VZ_SNAP_SCALE) {
            this.vzResetZoom(true);  // 捏回接近原大：回弹 1x 并下发基础矩形
          } else {
            const c = this.vzClampXY(this._vzTx || 0, this._vzTy || 0);
            this._vzTx = c.x;
            this._vzTy = c.y;
            this.vzApplyRect(true);
          }
        } else if ((this._vzScale || 1) > 1.001) {
          const c = this.vzClampXY(this._vzTx || 0, this._vzTy || 0);
          this._vzTx = c.x;
          this._vzTy = c.y;
          this.vzApplyRect(true);
        }
        this._vzSingle = null;
        if (wasMoved || this._vzHasMoved) this._vzSuppressUntil = Date.now() + 600;
      } else if (pts.length === 1 && this._vzPinch) {
        // 双指抬剩一根：无缝接续单指漫游（重定基准防跳变）
        this._vzPinch = null;
        this._vzSingle = { x: pts[0].x, y: pts[0].y };
        this._vzStartTx = this._vzTx || 0;
        this._vzStartTy = this._vzTy || 0;
      }
    },

    onPlayerTouchCancel() {
      this._vzTouches = {};
      this._vzPinch = null;
      this._vzSingle = null;
      this._vzHasMoved = true;
      this._vzSuppressUntil = Date.now() + 600;
      if ((this._vzScale || 1) > 1.001) {
        const c = this.vzClampXY(this._vzTx || 0, this._vzTy || 0);
        this._vzTx = c.x;
        this._vzTy = c.y;
        this.vzApplyRect(true);
      }
    },

    goBack() {
      // ★ 内嵌模式：返回键不动作（详情弹窗自带关闭按钮）
      if (this.embedded) return;
      this.cleanup();
      if (this.$page && this.$page.finish) this.$page.finish();
      else if (this.$router) this.$router.back();
    },

    toggleNightMode() { this.isDarkMode = !this.isDarkMode; this.emitControlState(); },
    toggleLoop() { this.isLooping = !this.isLooping; this.emitControlState(); },
    toggleDanmaku() { this.danmakuOn = !this.danmakuOn; if (!this.danmakuOn) this.activeDanmakus = []; this.emitControlState(); },

    togglePagePicker() {
      this.showPagePicker = !this.showPagePicker;
      if (this.showPagePicker) this.scheduleHideControls();
      this.emitControlState();
    },

    switchToPage(idx) {
      if (idx === this.currentPageIndex) { this.showPagePicker = false; return; }
      if (idx < 0 || idx >= this.videoPages.length) return;

      var targetPage = this.videoPages[idx];
      if (!targetPage) { this.showPagePicker = false; return; }
      this.showPagePicker = false;
      this.emitControlState();

      if (targetPage.url) {
        this.applyPageSwitch(idx, targetPage);
      } else {
        this.fetchPageVideoUrl(idx, targetPage);
      }
    },

    // ★ 实际应用分P切换（地址已就绪）
    applyPageSwitch(idx, targetPage) {
      this.currentPageIndex = idx;
      this.videoPath = targetPage.url;
      this.playVideoPath = targetPage.url;

      // 更新标题
      if (targetPage.title) {
        var baseTitle = this.videoTitle.split(' - ')[0];
        this.videoTitle = baseTitle + ' - ' + targetPage.title;
      }

      // 重置播放状态
      this.currentTime = 0;
      this.totalDuration = 1;
      this.videoEnded = false;
      this.resetDanmakuState();

      // 重新准备播放路径
      this.preparePlaybackPath();

      // 重启播放器
      this.restartPlayerWithState(0, true);

      // 弹幕：目标P的 cid 与当前弹幕不一致时，按 cid 重新拉取该P弹幕
      var cid = parseInt(targetPage.cid) || 0;
      if (cid && cid !== this.danmakuCid) {
        this.danmakuCid = cid;
        this.fetchPageDanmaku(cid);
      }
    },

    // ★ 分P地址不存在时，向后端按 page_index 拉取播放地址
    fetchPageVideoUrl(idx, targetPage) {
      var self = this;
      var M = this.getBridgeModule();
      var Fetch = (M && M.Fetch && typeof M.Fetch.fetch === 'function') ? M.Fetch : null;
      if (!Fetch || !this.ctxBvid) { this.notifyPageSwitchError(); return; }
      if (this.pageSwitching) return;
      this.pageSwitching = true;
      var body = { bvid: this.ctxBvid, page_index: idx, force_quality: 16 };
      Fetch.fetch(this.getBiliApiBase() + '/bili/video/url', {
        method: 'POST',
        timeout: 15,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body)
      }).then(function (res) {
        self.pageSwitching = false;
        var url = '';
        try {
          var d = JSON.parse(self.bridgeFetchText(res));
          if (d && d.code === 1 && d.data && d.data.play_url) url = d.data.play_url;
        } catch (e) {}
        if (!url) { self.notifyPageSwitchError(); return; }
        targetPage.url = url;
        self.applyPageSwitch(idx, targetPage);
      }).catch(function () {
        self.pageSwitching = false;
        self.notifyPageSwitchError();
      });
    },

    // ★ 按 cid 直连拉取该分P弹幕（xml 接口，匿名可用）
    fetchPageDanmaku(cid) {
      var self = this;
      var M = this.getBridgeModule();
      var Fetch = (M && M.Fetch && typeof M.Fetch.fetch === 'function') ? M.Fetch : null;
      this.danmakuList = [];
      this.resetDanmakuState();
      if (!Fetch || !cid) return;
      Fetch.fetch('https://comment.bilibili.com/' + cid + '.xml', { method: 'GET', timeout: 8 })
        .then(function (res) {
          var xml = '';
          try { xml = self.bridgeFetchText(res); } catch (e) {}
          var list = self.parseDanmakuXml(xml);
          if (list.length > 0) {
            list.sort(function (a, b) { return a.time - b.time; });
            self.danmakuList = list;
          }
          self.resetDanmakuState();
        }).catch(function () {
          self.resetDanmakuState();
        });
    },

    // ★ 解析 comment.bilibili.com 弹幕 xml
    parseDanmakuXml(xml) {
      var list = [];
      if (!xml || typeof xml !== 'string') return list;
      var re = /<d\s+p="([^"]*)"\s*>([\s\S]*?)<\/d>/g;
      var m;
      while ((m = re.exec(xml)) !== null) {
        try {
          var attr = (m[1] || '').split(',');
          var text = String(m[2] || '')
            .replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>')
            .replace(/&quot;/g, '"').replace(/&#39;/g, "'").trim();
          if (!text) continue;
          var time = parseFloat(attr[0]) || 0;
          var mode = parseInt(attr[1]) || 1;
          var colorDec = parseInt(attr[3]) || 16777215;
          var color = '#' + ('000000' + (colorDec & 0xFFFFFF).toString(16)).slice(-6);
          if (text.length > 40) text = text.substring(0, 40);
          list.push({ text: text, time: time, color: color, mode: mode });
        } catch (e) {}
      }
      return list;
    },

    getBiliApiBase() {
      if (BILI_API_URL) return BILI_API_URL;
      return 'https://api.loliyc.com';
    },

    bridgeFetchText(r) {
      if (!r) return '';
      if (typeof r.data === 'object' && r.data !== null) return JSON.stringify(r.data);
      if (typeof r.text === 'function') return r.text();
      return r.text || r.body || r._body || r.data || '';
    },

    notifyPageSwitchError() {
      try {
        var modal = weex.requireModule('modal');
        if (modal && modal.toast) modal.toast({ message: '分P地址获取失败，请重试', duration: 2 });
      } catch (e) {}
    },

    togglePlay() {
      if (!this.player) return;
      if (this.showEndScreen) { this.replayVideo(); return; }
      if (this.isPlaying) { this.player.pause(); }
      else {
        if (this.videoEnded || this.currentTime >= this.totalDuration - 1000) { this.player.seek(0); this.resetDanmakuState(); this.videoEnded = false; }
        this.player.resume();
      }
      this.isPlaying = !this.isPlaying; this.scheduleHideControls();
      this.emitControlState();
    },

    jump(sec) {
      if (!this.player) return;
      if (this.showEndScreen) { this.replayVideo(); return; }
      var base = (this.isSeeking || this.isDragging) ? this.dragTime : this.currentTime;
      var target = base + sec * 1000;
      if (target < 0) target = 0; if (target > this.totalDuration) target = this.totalDuration;
      this.performSeek(target);
      this.emitControlState();
    },

    getEventValue(e) {
      if (typeof e === 'number') return e;
      if (e && typeof e.value === 'number') return e.value;
      if (e && e.detail && typeof e.detail.value === 'number') return e.detail.value;
      return -1;
    },

    onSeekChanging(e) {
      var val = this.getEventValue(e); if (val < 0) return;
      this.isDragging = true; this.isSeeking = true;
      if (this.hideTimer) clearTimeout(this.hideTimer); this.dragTime = val;
    },

    onSeekChange(e) {
      var val = this.getEventValue(e);
      if (val < 0) { this.isDragging = false; this.isSeeking = false; return; }
      this.performSeek(val);
    },

    performSeek(targetMs) {
      if (targetMs < 0) targetMs = 0;
      if (targetMs > this.totalDuration) targetMs = this.totalDuration;

      this.dragTime = targetMs;
      this.isDragging = false;
      this.isSeeking = true;
      this.currentTime = targetMs;
      this.videoEnded = false;
      this.showEndScreen = false;
      this.stallCount = 0;
      this.lastCheckTime = -1;
      this.positionZeroCount = 0;
      this.lastSeekAt = Date.now();
      this.lastSeekTarget = targetMs;
      this.seekDanmakuTo(targetMs);
      this.scheduleHideControls();
      this.emitControlState();

      if (this.seekDebounceTimer) clearTimeout(this.seekDebounceTimer);
      if (this.seekResumeTimer) clearTimeout(this.seekResumeTimer);
      if (this.seekResetTimer) clearTimeout(this.seekResetTimer);

      var capturedTarget = targetMs;
      var self = this;

      this.seekDebounceTimer = setTimeout(function() {
        if (!self.player) return;
        self.seekInFlight = true;
        try { self.player.seek(capturedTarget); } catch(e) {}
        self.seekResumeTimer = setTimeout(function() {
          if (!self.player) return;
          try { self.player.resume(); } catch(e) {}
          self.isPlaying = true;
          self.seekInFlight = false;
        }, 200);
      }, 80);

      this.seekResetTimer = setTimeout(function() {
        self.isSeeking = false;
      }, 3000);
    },

    formatTime(ms) {
      var s = Math.floor((ms || 0) / 1000); var m = Math.floor(s / 60); s = s % 60;
      return (m < 10 ? '0' + m : m) + ':' + (s < 10 ? '0' + s : s);
    },

    // ========== 弹幕引擎 ==========
    startDanmakuEngine() {
      if (this.danmakuList.length === 0) return; this.resetDanmakuState();
      try { console.warn('[bili-dm] engine start, count=' + this.danmakuList.length); } catch (e) {}
      var self = this; if (this.danmakuTimer) clearInterval(this.danmakuTimer);
      // 50ms（20fps）：低功耗设备上 30fps 的整层重渲染会拖垮主线程，20fps 观感足够且省 CPU
      this.danmakuTimer = setInterval(function() { self.tickDanmaku(); }, 50);
    },
    resetDanmakuState() { this.danmakuNextIdx = 0; this.activeDanmakus = []; this.initTracks(); },
    initTracks() { this.danmakuTracks = []; for (var i = 0; i < this.danmakuTrackCount; i++) this.danmakuTracks.push({ lastRight: -9999, lastSpeed: 0 }); },
    seekDanmakuTo(timeMs) {
      this.activeDanmakus = []; this.initTracks();
      var timeSec = timeMs / 1000; var lo = 0, hi = this.danmakuList.length;
      while (lo < hi) { var mid = (lo + hi) >> 1; if (this.danmakuList[mid].time < timeSec) lo = mid + 1; else hi = mid; }
      this.danmakuNextIdx = lo;
    },
    measureText(text) { var w = 0; for (var i = 0; i < text.length; i++) w += (text.charCodeAt(i) > 0x7F) ? this.danmakuCharWidth : (this.danmakuCharWidth * 0.55); return Math.ceil(w); },
    findScrollTrack(tw, sp) { var aW = this.danmakuAreaWidth; for (var i = 0; i < this.danmakuTrackCount; i++) { if (this.danmakuTracks[i].lastRight <= aW - this.danmakuGap) return i; } return -1; },
    findFixedTrack(fromTop) {
      var used = {}; for (var i = 0; i < this.activeDanmakus.length; i++) { var d = this.activeDanmakus[i]; if (d._mode === 4 || d._mode === 5) used[d._trackIdx] = true; }
      for (var j = 0; j < this.danmakuTrackCount; j++) { var idx = fromTop ? j : (this.danmakuTrackCount - 1 - j); if (!used[idx]) return idx; } return -1;
    },
    tickDanmaku() {
      if (!this.danmakuOn || !this.isPlaying || this.showEndScreen) return;
      var timeSec = this.currentTime / 1000; var spawned = 0;
      while (this.danmakuNextIdx < this.danmakuList.length && spawned < 4) {
        var dm = this.danmakuList[this.danmakuNextIdx];
        if (dm.time > timeSec + 0.3) break; if (dm.time < timeSec - 0.8) { this.danmakuNextIdx++; continue; }
        if (!this.danmakuFirstSpawnLogged) {
          this.danmakuFirstSpawnLogged = true;
          try { console.warn('[bili-dm] first spawn at ' + Math.round(timeSec * 1000) + 'ms, t=' + dm.time); } catch (e) {}
        }
        this.spawnDanmaku(dm); this.danmakuNextIdx++; spawned++;
      }
      // 原地更新（splice/push 保持数组引用不变）：
      // 1) 避免每 tick 重建数组导致弹幕层全量 v-for 重排；
      // 2) bilis.vue 内嵌弹幕直接共享本数组引用，位置变化经响应式自动同步，无需定时拷贝。
      for (var i = this.activeDanmakus.length - 1; i >= 0; i--) {
        var d = this.activeDanmakus[i];
        if (d._mode === 1 || d._mode === 6) { d._left -= d._speed; if (d._left < -(d._textWidth + 10)) { this.activeDanmakus.splice(i, 1); continue; } }
        else { d._lifeMs += 50; if (d._lifeMs > 4000) { this.activeDanmakus.splice(i, 1); continue; } if (d._lifeMs > 3200) d._opacity = Math.max(0, 1.0 - (d._lifeMs - 3200) / 800); }
      }
      this.updateTrackPositions();
    },
    updateTrackPositions() {
      for (var i = 0; i < this.danmakuTrackCount; i++) { this.danmakuTracks[i].lastRight = -9999; this.danmakuTracks[i].lastSpeed = 0; }
      for (var j = 0; j < this.activeDanmakus.length; j++) {
        var d = this.activeDanmakus[j]; if (d._mode !== 1 && d._mode !== 6) continue;
        var ti = d._trackIdx; if (ti < 0 || ti >= this.danmakuTrackCount) continue;
        var right = d._left + d._textWidth;
        if (right > this.danmakuTracks[ti].lastRight) { this.danmakuTracks[ti].lastRight = right; this.danmakuTracks[ti].lastSpeed = d._speed; }
      }
    },
    spawnDanmaku(dm) {
      var mode = dm.mode || 1; var text = dm.text; var tw = this.measureText(text);
      // tick 50ms：速度按 50/33 补偿，保持与原 33ms 引擎相同的像素/秒
      var aW = this.danmakuAreaWidth; var sp = (this.danmakuSpeed + (tw > 200 ? 0.3 : 0)) * (50 / 33); var ti = -1;
      if (mode === 4 || mode === 5) ti = this.findFixedTrack(mode === 5); else ti = this.findScrollTrack(tw, sp);
      if (ti < 0) return; this.danmakuIdCounter++;
      var entry = { _id: this.danmakuIdCounter, text: text, color: dm.color || '#ffffff', _fontSize: this.danmakuFontSize, _mode: mode, _speed: sp, _textWidth: tw, _trackIdx: ti, _top: this.danmakuTopMargin + ti * this.danmakuTrackHeight, _left: (mode === 4 || mode === 5) ? Math.max(0, Math.floor((aW - tw) / 2)) : aW + 5, _opacity: 1, _lifeMs: 0 };
      if (mode === 1 || mode === 6) { this.danmakuTracks[ti].lastRight = aW + 5 + tw; this.danmakuTracks[ti].lastSpeed = sp; }
      this.activeDanmakus.push(entry);
    },

    cleanup() {
      if (this.initPlayerTimer) { clearTimeout(this.initPlayerTimer); this.initPlayerTimer = null; }  // ★ 取消未触发的原生初始化
      if (this._vzApplyTimer) { clearTimeout(this._vzApplyTimer); this._vzApplyTimer = null; }  // ★ 手势尾随冲刷不再触碰已停管线
      if (this.updateTimer) clearInterval(this.updateTimer);
      if (this.hideTimer) clearTimeout(this.hideTimer);
      if (this.seekResetTimer) clearTimeout(this.seekResetTimer);
      if (this.seekResumeTimer) clearTimeout(this.seekResumeTimer);
      if (this.seekDebounceTimer) clearTimeout(this.seekDebounceTimer);
      if (this.loadingTimeoutTimer) clearTimeout(this.loadingTimeoutTimer);  // ★ 新增
      if (this.danmakuTimer) clearInterval(this.danmakuTimer);
      if (this.player) { try { this.player.stop(); } catch(e) {} }
    }
  },

  onShow() { if (this.useSystemVideoPlayer && this.systemPlayerLaunched && this.systemPlayerHiddenOnce) this.goBack(); },
  onHide() { if (this.useSystemVideoPlayer && this.systemPlayerLaunched) this.systemPlayerHiddenOnce = true; }
};
</script>

<style scoped>
.page { position: absolute; top: 0; left: 0; right: 0; bottom: 0; background-color: #000000; }
.video-hole { position: absolute; top: 0; left: 0; right: 0; bottom: 0; z-index: 1; }

.danmaku-layer { position: absolute; top: 0; left: 0; right: 0; bottom: 0; z-index: 4; overflow: hidden; }
.danmaku-item { position: absolute; font-weight: bold; lines: 1; text-overflow: clip; }
.danmaku-badge { position: absolute; top: 8px; right: 12px; background-color: rgba(0,0,0,0.5); border-radius: 10px; padding: 2px 8px; z-index: 8; }
.danmaku-badge-txt { color: #FF6699; font-size: 10px; }

/* ★ 结束画面 */
.end-screen {
  position: absolute;
  top: 0; left: 0; right: 0; bottom: 0;
  background-color: rgba(15, 15, 15, 0.9);
  z-index: 20;
}

/* ★ 单个横向 scroller 占 80% */
.end-scroller {
  flex: 4;
  padding-left: 16px;
  padding-top: 6px;
  height: 90%;
}

/* ★ 横向排列的列 */
.end-cols {
  flex-direction: row;
}

/* ★ 每列纵向堆叠2张卡片，间距紧凑 */
.end-col {
  flex-direction: column;
  margin-right: 10px;
}

/* ★ 横版卡片 */
.end-card {
  flex-direction: row;
  align-items: center;
  margin-bottom: 10px;
  height: 45%; /* 防止10px间距导致超过显示区域 */
}
.end-cover {
  width: 150px;
  height: 100%;
  border-radius: 4px;
  background-color: rgba(255,255,255,0.06);
  flex-shrink: 0;
}
.end-meta {
  width: 180px;
  padding-left: 12px;
  justify-content: center;
}
.end-card-title {
  color: #ffffff;
  font-size: 14px;
  font-weight: 500;
  lines: 2;
  text-overflow: ellipsis;
  margin-bottom: 2px;
}
.end-card-author {
  color: rgba(255,255,255,0.4);
  font-size: 12px;
  lines: 1;
  text-overflow: ellipsis;
}

/* ★ 底部 20%，靠左排列 */
.end-bottom {
  flex: 1;
  flex-direction: row;
  justify-content: flex-start;
  align-items: center;
  padding-left: 20px;
}
.end-txt-dim {
  color: rgba(255,255,255,0.4);
  font-size: 14px;
  margin-right: 28px;
}
.end-txt-white {
  color: #ffffff;
  font-size: 14px;
  font-weight: 600;
}

.dark-overlay { position: absolute; top: 0; left: 0; right: 0; bottom: 0; background-color: rgba(0,0,0,0.5); z-index: 5; }
.loading-mask { position: absolute; top: 0; left: 0; right: 0; bottom: 0; justify-content: center; align-items: center; z-index: 100; }
.loading-content { width: 120px; height: 90px; background-color: rgba(0,0,0,0.8); border-radius: 10px; justify-content: center; align-items: center; }
@keyframes spin {
  from { transform: rotate(0deg); }
  to { transform: rotate(360deg); }
}
.loading-spinner { width: 24px; height: 24px; border-width: 3px; border-style: solid; border-color: #ffffff; border-top-color: transparent; border-radius: 12px; animation: spin 0.8s linear infinite; }
.loading-text { color: #ffffff; font-size: 14px; margin-top: 10px; }
.error-mask { position: absolute; top: 0; left: 0; right: 0; bottom: 0; justify-content: center; align-items: center; background-color: rgba(0,0,0,0.55); z-index: 120; padding-left: 18px; padding-right: 18px; }
.error-content { width: 100%; height: 75%; background-color: rgba(0,0,0,0.92); border-radius: 12px; padding: 14px; }
.error-title { color: #ffffff; font-size: 15px; font-weight: 600; margin-bottom: 10px; }
.error-scroller { flex: 1; width: 100%; }
.error-text { color: rgba(255,255,255,0.85); font-size: 11px; line-height: 16px; lines: 0; font-family: monospace; }
.error-actions { height: 44px; flex-direction: row; justify-content: flex-end; align-items: center; margin-top: 10px; }
.error-btn-wrap { min-width: 84px; height: 36px; justify-content: center; align-items: center; padding-left: 10px; padding-right: 10px; margin-left: 8px; border-radius: 8px; background-color: rgba(255,255,255,0.06); pointer-events: auto; }
.error-btn { color: #FF6699; font-size: 14px; padding-left: 14px; padding-right: 14px; pointer-events: none; }

.page-picker-mask { position: absolute; top: 0; left: 0; right: 0; bottom: 0; justify-content: center; align-items: center; background-color: rgba(0,0,0,0.6); z-index: 115; padding-left: 20px; padding-right: 20px; }
.page-picker-content { width: 100%; max-height: 70%; background-color: rgba(0,0,0,0.95); border-radius: 12px; padding: 16px; }
.page-picker-title { color: #ffffff; font-size: 16px; font-weight: 600; margin-bottom: 12px; text-align: center; }
.page-picker-scroller { flex: 1; width: 100%; max-height: 400px; }
.page-picker-item { width: 100%; padding: 12px; margin-bottom: 8px; background-color: rgba(255,255,255,0.1); border-radius: 8px; }
.page-picker-item.active { background-color: rgba(255,102,153,0.3); }
.page-picker-item-text { color: #ffffff; font-size: 14px; lines: 1; text-overflow: ellipsis; }
.page-picker-close { width: 100%; height: 44px; justify-content: center; align-items: center; margin-top: 12px; }
.page-picker-close-text { color: #FF6699; font-size: 15px; font-weight: 500; }
.tap-area { position: absolute; top: 60px; bottom: 60px; left: 0; right: 0; z-index: 6; }
.top-bar { position: absolute; top: 0; left: 0; right: 0; height: 60px; background-image: linear-gradient(to bottom, rgba(0,0,0,0.8), rgba(0,0,0,0)); flex-direction: row; align-items: center; justify-content: space-between; padding-top: 5px; z-index: 10; }
.top-left { width: 40px; height: 60px; flex-direction: row; justify-content: flex-start; align-items: center; padding-left: 14px; flex-shrink: 0; }
.icon-wrapper { width: 30px; height: 30px; justify-content: center; align-items: center; }
.back-icon { width: 18px; height: 18px; }
.video-title { color: #ffffff; font-size: 15px; flex: 1; text-align: left; lines: 1; text-overflow: ellipsis; margin-left: 8px; margin-right: 10px; }
.top-right { flex-direction: row; align-items: center; height: 60px; padding-right: 18px; flex-shrink: 0; }
.jump-buttons { flex-direction: row; align-items: center; height: 60px; margin-right: 10px; }
.jump-btn { height: 60px; justify-content: center; align-items: center; background-color: transparent; margin-left: 3px; padding-left: 8px; padding-right: 8px; }
.jump-text { color: #ffffff; font-size: 12px; }
.action-btn { height: 60px; padding-left: 12px; padding-right: 12px; justify-content: center; align-items: center; }
.action-text { font-size: 14px; }
.bottom-bar { position: absolute; bottom: 0; left: 0; right: 0; height: 60px; background-image: linear-gradient(to top, rgba(0,0,0,0.8), rgba(0,0,0,0)); flex-direction: row; align-items: center; z-index: 10; padding-bottom: 10px; }
.play-btn { width: 55px; height: 50px; flex-direction: row; justify-content: flex-start; align-items: center; padding-left: 18px; margin-right: 0; }
.play-icon-img { width: 24px; height: 24px; }
.time-current { width: 42px; color: #dddddd; font-size: 12px; text-align: center; margin-left: 4px; margin-right: 6px; }
.time-total { width: 68px; color: #dddddd; font-size: 12px; text-align: center; margin-left: 5px; padding-right: 18px; }
.video-seekbar { flex: 1; height: 40px; }
</style>

<template>
  <div class="page" :class="{ 'page-embedded': embeddedMode, 'page-embedded-full': embeddedMode && isFullscreen }" :style="playerPageStyle">
    <!-- 视频区域挖空：洞既是原生视频窗口，也承担单击/双击手势（不另铺透明遮罩元素） -->
    <hole v-if="renderHole" class="video-hole" @click="onOwnedScreenGesture('click')" @tap="onOwnedScreenGesture('tap')" />
    <canvas v-if="useCanvasPlayer && caps.canvasExperiment" ref="videoCanvas" class="video-canvas" :width="canvasWidth" :height="canvasHeight" :style="canvasStyle" />

    <div class="danmaku-layer" :style="danmakuLayerStyle" v-if="danmakuBackend !== 'drm_overlay' && danmakuOn && hasDanmaku && !isDarkMode && !showEndScreen">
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
    <div class="end-screen" v-if="showEndScreen && (!embeddedMode || isFullscreen)">
      <scroller class="end-scroller" scroll-direction="horizontal" show-scrollbar="false">
        <div class="end-cols">
          <div v-for="(col, ci) in relatedCols" :key="ci" class="end-col">
            <div v-for="(rv, ri) in col" :key="ri" class="end-card" @click="onRelatedClick(rv)">
              <image v-if="getRelatedCoverUrl(rv)" class="end-cover" :src="getRelatedCoverUrl(rv)" mode="aspectFill" @error="onRelatedCoverError(rv)"></image>
              <div v-else class="end-cover end-cover-placeholder"><text class="end-cover-placeholder-txt">暂无封面</text></div>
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

    <div class="inline-end-screen" v-if="showEndScreen && embeddedMode && !isFullscreen" @click.stop="replayVideo">
      <image class="inline-replay-icon" :src="playIconPause" resize="contain" />
      <text class="inline-replay-text">重新播放</text>
    </div>

    <div class="dark-overlay" :style="darkOverlayStyle" v-if="isDarkMode && !showEndScreen && !errorPopup && !showPagePicker" @click="onOwnedScreenGesture('click')" @tap="onOwnedScreenGesture('tap')"></div>

    <div class="loading-mask" v-if="loading && !embeddedMode">
      <div class="loading-content">
        <div class="loading-spinner"></div>
        <text class="loading-text">加载中...</text>
      </div>
    </div>

    <div class="error-mask" v-if="errorPopup" @click.stop="eatEvent">
      <div class="error-content" @click.stop="eatEvent">
        <text class="error-title">系统播放器启动失败</text>
        <scroller class="error-scroller" show-scrollbar="true">
          <text class="error-text">{{ errorPopupText }}</text>
          <div style="height: 30px;"></div>
        </scroller>
        <div class="error-actions">
          <div class="error-btn-wrap" @click.stop="copyErrorLog">
            <text class="error-btn">复制日志</text>
          </div>
          <div class="error-btn-wrap" @click.stop="closeErrorPopup">
            <text class="error-btn">确定</text>
          </div>
        </div>
      </div>
    </div>

    <div class="page-picker-mask" v-if="showPagePicker" @click="togglePagePicker">
      <div class="page-picker-content" @click.stop="eatEvent">
        <text class="page-picker-title">选择分P</text>
        <scroller class="page-picker-scroller" show-scrollbar="true">
          <div
            v-for="(page, idx) in videoPages"
            :key="idx"
            :class="idx === currentPageIndex ? 'page-picker-item-active' : 'page-picker-item'"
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

    <div class="v-leftbar" :style="leftBarStyle" v-if="!embeddedMode && showControls && !showEndScreen && !errorPopup" @click.stop="eatEvent">
      <div class="v-left-btn" :style="leftButtonStyle" @click="openTimeJumpDialog">
        <text class="v-btn-txt">跳转</text>
      </div>
      <div class="v-left-btn" :style="leftButtonStyle" @click="togglePlay">
        <image class="v-btn-icon" :src="isPlaying ? playIconPlay : playIconPause" resize="contain" />
      </div>
      <div class="v-left-btn" :style="leftButtonStyle" @click="goBack">
        <text class="v-btn-txt">退出</text>
      </div>
    </div>

    <div class="v-rightbar" v-if="!embeddedMode && showControls && !showEndScreen && !errorPopup" @click.stop="eatEvent">
      <div class="v-right-btn" @click="requestSound">
        <text class="v-btn-txt">开声</text>
      </div>
      <div class="v-right-btn" @click="goBackToComments">
        <text class="v-btn-txt">评论</text>
      </div>
      <div class="v-right-btn" @click="cyclePlaybackRate">
        <text class="v-btn-txt">{{ playbackRateLabel }}</text>
      </div>
      <div class="v-right-btn" @click="toggleDanmaku">
        <text class="v-btn-txt">{{ danmakuToggleLabel }}</text>
      </div>
    </div>

    <!-- 时间跳转弹窗 -->
    <div v-if="showTimeJumpDialog" class="v-dialog-layer" @click="cancelTimeJump">
      <div class="v-dialog-box" @click.stop="eatEvent">
        <text class="v-dialog-title">跳转到指定时间</text>
        <div class="v-time-row">
          <div class="v-time-picker" @click="cycleTimeUnit('h')"><text class="v-time-val">{{ pad2(timeJumpH) }}</text><text class="v-time-unit">时</text></div>
          <text class="v-time-sep">:</text>
          <div class="v-time-picker" @click="cycleTimeUnit('m')"><text class="v-time-val">{{ pad2(timeJumpM) }}</text><text class="v-time-unit">分</text></div>
          <text class="v-time-sep">:</text>
          <div class="v-time-picker" @click="cycleTimeUnit('s')"><text class="v-time-val">{{ pad2(timeJumpS) }}</text><text class="v-time-unit">秒</text></div>
        </div>
        <text class="v-dialog-hint">点击数字循环调整</text>
        <div class="v-dialog-btns">
          <div class="v-dialog-btn v-dialog-btn-cancel" @click="cancelTimeJump"><text class="v-dialog-btn-txt">取消</text></div>
          <div class="v-dialog-btn v-dialog-btn-ok" @click="confirmTimeJump"><text class="v-dialog-btn-txt">跳转</text></div>
        </div>
      </div>
    </div>

    <!-- 开声二次确认弹窗 -->
    <div v-if="showSoundConfirm" class="v-dialog-layer" @click="cancelSound">
      <div class="v-dialog-box" @click.stop="eatEvent">
        <text class="v-dialog-title">开启声音</text>
        <text class="v-dialog-desc">播放将暂停，确认开启声音吗？</text>
        <div class="v-dialog-btns">
          <div class="v-dialog-btn v-dialog-btn-cancel" @click="cancelSound"><text class="v-dialog-btn-txt">取消</text></div>
          <div class="v-dialog-btn v-dialog-btn-ok" @click="confirmSound"><text class="v-dialog-btn-txt">确认开声</text></div>
        </div>
      </div>
    </div>

    <div class="danmaku-badge" v-if="!embeddedMode && !showControls && !showEndScreen && !errorPopup && danmakuOn && hasDanmaku">
      <text class="danmaku-badge-txt">弹 {{ danmakuCount }}</text>
    </div>
  </div>
</template>

<script>
import { BILI_API_URL } from '@/res/base.js';
import { buildVideoGeometry } from '@/res/video_geometry.js';
import { getDevice, resolveCanvasPlayerPref } from '@/res/platform.js';
import { DESIGN_W, physicalToDesign } from '@/res/screen.js';
import { installAutoTest } from '@/res/autotest.js';

// 平台能力表（构建期决定）。用模块级常量而不是 this.caps：本文件不少分支在
// setInterval/回调里，那些位置的 this 不是组件。
const CAPS = getDevice().caps;

export default {
  props: {
    embeddedSession: { type: Object, default: null },
    inlineRect: { type: Object, default: null },
    uiViewportWidth: { type: Number, default: 0 },
    uiViewportHeight: { type: Number, default: 0 },
    danmakuMode: { type: String, default: 'off' },
    // A hole nested below a scroller/modal does not punch through the page's
    // root render layer on X7.  Embedded hosts can therefore own the hole at
    // their page root while this component keeps the default for standalone
    // tools_video usage.
    renderHole: { type: Boolean, default: true }
  },
  data() {
    return {
      caps: CAPS,
      startTimer: null, canvasTimer: null,
      // canvasWidth/Height 是**物理像素**的 native 渲染缓冲尺寸，必须始终等于视频区
      // （见 calculateLayout/applyCanvasSurfaceSize）。初始值只是占位，布局算完会纠偏。
      canvasWidth: Math.max(1, Math.round(Number(this.inlineRect && this.inlineRect.width) || 960)),
      canvasHeight: Math.max(1, Math.round(Number(this.inlineRect && this.inlineRect.height) || 166)),
      // 注意：这里刻意**不用** :key 重建 canvas 元素（key 变化会让 $refs 永久消失）
      canvasKey: 0,
      audioTrackUrl: '',
      player: null, isPlaying: false, currentTime: 0, totalDuration: 1,
      loading: true, showControls: true, isDarkMode: false, isLooping: false,
      isDragging: false, isSeeking: false, dragTime: 0,
      videoPath: '', playVideoPath: '', videoTitle: '',
      updateTimer: null, hideTimer: null, seekResetTimer: null,
      lastCheckTime: -1, stallCount: 0,
      lastSeekAt: 0, lastSeekTarget: 0, seekResumeTimer: null,
      seekResumeAfterDrag: null,
      playIconPlay: require('./src/res/video/bf.png'),
      playIconPause: require('./src/res/video/play.png'),
      backIcon: require('./src/res/video/back.png'),
      $page: {},
      screenWidth: 960, screenHeight: 266,
      screenRotation: 0, screenXOffset: 0, screenYOffset: 0,
      touchRotation: 0, touchOffsetX: 0, touchOffsetY: 0, touchDevice: '',
      videoTop: 50, videoLeft: 0, videoWidth: 960, videoHeight: 166,
      // Canvas 当前仅 RKA native 可用；CVI 待 native 接入后再开放。
      useCanvasPlayer: resolveCanvasPlayerPref(null), cacheBeforePlay: false,
      avSyncDelayMs: 0,
      showTimeJumpDialog: false, timeJumpH: 0, timeJumpM: 0, timeJumpS: 0,
      showSoundConfirm: false, soundConfirmResume: false,
      imageData: null, canvasContext: null, lastFrameCount: -1,
      nativeVideoX: 0, nativeVideoY: 0, nativeVideoWidth: 266, nativeVideoHeight: 960,
      renderGeometry: null, renderGeometryGeneration: 0, renderGeometryKey: '',
      danmakuOffsetLeft: 0, danmakuOffsetTop: 0,
      topBarPadding: 20, bottomBarPadding: 20,
      isP5Mode: false, useSystemVideoPlayer: false,
      systemPlayerLaunched: false, systemPlayerHiddenOnce: false,
      isBiliMode: false,
      danmakuOn: false, danmakuList: [], activeDanmakus: [],
      danmakuTimer: null, danmakuNextIdx: 0, danmakuIdCounter: 0,
      danmakuTrackCount: 6, danmakuTracks: [],
      danmakuSpeed: 1.8, danmakuFontSize: 16, danmakuCharWidth: 12,
      danmakuTrackHeight: 22, danmakuTopMargin: 6,
      danmakuAreaWidth: 960, danmakuAreaHeight: 120, danmakuGap: 40,
      danmakuViewport: null,
      activeDanmakuMode: 'off',
      danmakuLogKey: '', danmakuBackend: 'dom', danmakuBackendError: '',
      danmakuBackendGeneration: -1, danmakuLastFrameAt: 0, danmakuDroppedFrames: 0,
      relatedVideos: [], showEndScreen: false, videoEnded: false,
      relatedCoverFailures: {},
      seekDebounceTimer: null,
      seekInFlight: false,
      positionZeroCount: 0,
      errorPopup: false,
      errorPopupText: '',
      // 弹窗模式：默认关闭（关闭时中间视频区挖空、无任何 UI 元素）；
      // 开启后跳转官方浮窗播放器，本页面随即退出。
      // （保留 togglePopupMode/openSystemVideoPlayer 方法，按钮改挂弹幕开关）
      popupMode: false,
      rotationEnabled: false,
      rotationGeneration: 0,
      rotationTransition: false,
      rotationRollbackAttempted: false,
      rotationPreviousEnabled: false,
      rotationTargetMs: 0,
      rotationResumeAfterRestart: true,
      playbackRates: [1.0, 1.5, 2.0, 2.5],
      playbackRateIndex: 0,
      videoValidationGeneration: 0,
      playerPageDestroyed: false,
      embeddedMode: false,
      isFullscreen: false,
      gestureTimer: null,
      lastGestureAt: 0,
      lastGestureEventAt: 0,
      gesturePrimaryEventType: '',
      lastEmittedState: '',

      // ★ 新增：播放启动检测相关
      loadingTimeoutTimer: null,    // 加载超时定时器
      nativeHoleTouchTimer: null,
      videoDbase: null,
      playerRestartGeneration: 0,
      renderRectRetryTimer: null,
      renderRectRetryCount: 0,
      embeddedScrollActive: false,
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
    };
  },

  computed: {
    uiScreenWidth() { return Math.max(1, Number(this.uiViewportWidth) || Number(this.screenWidth) || 960); },
    uiScreenHeight() { return Math.max(1, Number(this.uiViewportHeight) || Number(this.screenHeight) || 266); },
    currentDisplayTime() { return (this.isDragging || this.isSeeking) ? this.dragTime : this.currentTime; },
    danmakuCount() { return this.danmakuList.length; },
    hasDanmaku() { return this.danmakuList.length > 0; },
    danmakuToggleLabel() {
      if (this.activeDanmakuMode === 'off' || !this.danmakuOn) return '弹幕关';
      if (this.activeDanmakuMode === 'half') return '弹幕半';
      return '弹幕全';
    },
    playbackRateLabel() {
      return this.playbackRates[this.playbackRateIndex].toFixed(1) + 'x';
    },
    danmakuLayerStyle() {
      return {
        position: 'absolute',
        left: (Number(this.danmakuOffsetLeft) || 0) + 'px',
        top: (Number(this.danmakuOffsetTop) || 0) + 'px',
        width: Math.max(1, Number(this.danmakuAreaWidth) || 1) + 'px',
        height: Math.max(1, Number(this.danmakuAreaHeight) || 1) + 'px'
      };
    },
    canvasStyle() {
      var scale = Math.min(this.videoWidth / this.canvasWidth, this.videoHeight / this.canvasHeight);
      var width = this.canvasWidth * scale, height = this.canvasHeight * scale;
      // 独立页的 canvas 直接挂在整页 .page 下（playerPageStyle 为空），
      // 必须自己补上视频区原点，否则缓冲会被画到页面左上角而不是居中区域。
      var originLeft = this.embeddedMode ? 0 : (Number(this.videoLeft) || 0);
      var originTop = this.embeddedMode ? 0 : (Number(this.videoTop) || 0);
      return {
        left: originLeft + Math.max(0, (this.videoWidth - width) / 2) + 'px',
        top: originTop + Math.max(0, (this.videoHeight - height) / 2) + 'px',
        width: width + 'px', height: height + 'px'
      };
    },
    // The standalone page is scaled from the physical screen width to the
    // 640px design viewport. Keep the three left controls inside the visible
    // design height on short displays such as A7.
    leftControlMetrics() {
      var physicalWidth = Math.max(1, Number(this.screenWidth) || 960);
      var physicalHeight = Math.max(1, Number(this.screenHeight) || 266);
      var designHeight = this.embeddedMode
        ? Math.max(1, Number(this.uiScreenHeight) || 1)
        : physicalHeight * DESIGN_W / physicalWidth;
      var perButton = designHeight / 3;
      var margin = Math.max(4, Math.min(12, Math.floor((perButton - 52) / 2)));
      var height = Math.min(52, Math.floor(perButton - margin * 2));
      if (height < 28) {
        margin = 2;
        height = Math.max(1, Math.floor(perButton - margin * 2));
      }
      return { height: height, margin: margin };
    },
    leftBarStyle() {
      return { width: '52px' };
    },
    leftButtonStyle() {
      var metrics = this.leftControlMetrics;
      return {
        width: '52px',
        height: metrics.height + 'px',
        marginTop: metrics.margin + 'px',
        marginBottom: metrics.margin + 'px'
      };
    },
    playerPageStyle() {
      if (!this.embeddedMode) return {};
      var width = this.isFullscreen ? this.uiScreenWidth : (Number(this.videoWidth) || 300);
      var height = this.isFullscreen ? this.uiScreenHeight : (Number(this.videoHeight) || 169);
      return {
        position: 'fixed',
        top: (this.isFullscreen ? 0 : (Number(this.videoTop) || 0)) + 'px',
        left: (this.isFullscreen ? 0 : (Number(this.videoLeft) || 0)) + 'px',
        width: width + 'px', height: height + 'px',
        zIndex: this.isFullscreen ? 30000 : 10015,
        backgroundColor: this.renderHole ? '#000000' : 'transparent'
      };
    },
    bottomBarStyle() {
      var width = Number(this.videoWidth) || Number(this.uiScreenWidth) || 960;
      return {
        position: 'absolute', left: '0px', bottom: '0px', width: width + 'px', height: '60px',
        flexDirection: 'row', alignItems: 'center', zIndex: 10,
        paddingBottom: '10px', backgroundColor: 'rgba(0,0,0,0.68)'
      };
    },
    topBarStyle() {
      var width = Number(this.videoWidth) || Number(this.uiScreenWidth) || 960;
      return {
        position: 'absolute', left: '0px', top: '0px', width: width + 'px', height: '60px',
        flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
        zIndex: 10, paddingTop: '5px', backgroundColor: 'rgba(0,0,0,0.68)'
      };
    },
    darkOverlayStyle() {
      if (!this.embeddedMode || !this.isFullscreen) return {};
      if (this.renderGeometry && this.renderGeometry.logicalVisibleLocal) {
        var visible = this.renderGeometry.logicalVisibleLocal;
        return {
          left: (Number(visible.left) || 0) + 'px',
          top: (Number(visible.top) || 0) + 'px',
          width: Math.max(1, Number(visible.width) || 1) + 'px',
          height: Math.max(1, Number(visible.height) || 1) + 'px'
        };
      }
      var sourceWidth = Math.max(1, Number(this.inlineRect && this.inlineRect.width) || 300);
      var sourceHeight = Math.max(1, Number(this.inlineRect && this.inlineRect.height) || 169);
      var width = Number(this.uiScreenWidth) || 960;
      var height = Math.round(width * sourceHeight / sourceWidth);
      var targetHeight = Number(this.uiScreenHeight) || 266;
      if (height > targetHeight) {
        height = targetHeight;
        width = Math.round(height * sourceWidth / sourceHeight);
      }
      return {
        left: Math.max(0, Math.floor(((Number(this.uiScreenWidth) || 960) - width) / 2)) + 'px',
        top: Math.max(0, Math.floor((targetHeight - height) / 2)) + 'px',
        width: width + 'px', height: height + 'px'
      };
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

  watch: {
    inlineRect: {
      deep: true,
      handler() { if (this.embeddedMode && !this.playerPageDestroyed) this.applyEmbeddedRenderRect(); }
    },
    danmakuMode(value) {
      var mode = this.normalizeDanmakuMode(value);
      if (mode !== this.activeDanmakuMode) this.setDanmakuMode(mode);
    }
  },

  mounted() {
    this.loadAdaptationSetting();
    if (CAPS.defaultPlayer === 'fmpeg' && !this.useCanvasPlayer) {
      var options = Object.assign({}, (this.$page && this.$page.loadOptions) || {});
      options.path = this.embeddedSession ? this.embeddedSession.path : this.getVideoPath();
      options.title = this.embeddedSession ? this.embeddedSession.title : this.getVideoTitle();
      var falcon = this.$falcon || (typeof $falcon !== 'undefined' ? $falcon : null);
      if (falcon && typeof falcon.navTo === 'function') {
        falcon.navTo('tools_fmpeg', options);
        if (this.$page && typeof this.$page.finish === 'function') this.$page.finish();
      }
      return;
    }
    this.activeDanmakuMode = this.normalizeDanmakuMode(this.danmakuMode);
    this.danmakuOn = this.activeDanmakuMode !== 'off';
    // 自检驱动（默认关闭，只有 Dbase 里有 debug_autotest 才生效）
    // bridge 必须从页面作用域传入：import 进来的模块里没有 require/bridge。
    try {
      var atBridge = null;
      try { atBridge = require('bridge'); } catch (e) {}
      if (!atBridge && typeof bridge !== 'undefined') atBridge = bridge;
      installAutoTest(this, 'video', atBridge);
    } catch (e) {}
    if (this.embeddedSession && this.embeddedSession.path) {
      this.embeddedMode = true;
      this.videoPath = String(this.embeddedSession.path || '');
      this.playVideoPath = this.videoPath;
      this.videoTitle = String(this.embeddedSession.title || '');
      this.totalDuration = Math.max(1, Number(this.embeddedSession.durationMs) || 0);
      this.loadPlayerContext();
      this.useSystemVideoPlayer = false;
      this.validateLocalVideoAndStart();
      return;
    }

    this.videoPath = this.getVideoPath();
    this.playVideoPath = this.videoPath;
    this.videoTitle = this.getVideoTitle();
    this.loadPlayerContext();
    this.applyRuntimePlayerOptions();
    this.validateLocalVideoAndStart();
  },

  beforeDestroy() {
    this.playerPageDestroyed = true;
    this.videoValidationGeneration++;
    this.cleanup();
  },

  methods: {
    eatEvent() {},

    normalizeDanmakuMode(value) {
      return value === 'off' || value === 'half' || value === 'full' ? value : 'off';
    },

    normalizeRemoteImageUrl(value) {
      if (typeof value !== 'string') return '';
      var url = value.trim();
      if (!url) return '';
      if (url.indexOf('//') === 0) url = 'https:' + url;
      else if (/^http:\/\//i.test(url)) url = url.replace(/^http:\/\//i, 'https://');
      return /^https:\/\//i.test(url) ? url : '';
    },

    relatedCoverKey(item) {
      var v = item || {};
      return String(v.bvid || v.cover || '');
    },

    getRelatedCoverUrl(item) {
      var v = item || {};
      var url = this.normalizeRemoteImageUrl(v.cover || '');
      if (!url) return '';
      var failed = this.relatedCoverFailures[this.relatedCoverKey(v)];
      return failed && failed.url === url ? '' : url;
    },

    onRelatedCoverError(item) {
      var v = item || {};
      var url = this.normalizeRemoteImageUrl(v.cover || '');
      if (!url) return;
      var next = {};
      var old = this.relatedCoverFailures || {};
      for (var key in old) if (Object.prototype.hasOwnProperty.call(old, key)) next[key] = old[key];
      var failureKey = this.relatedCoverKey(v);
      next[failureKey] = { url: url, at: Date.now() };
      this.relatedCoverFailures = next;
      var self = this;
      setTimeout(function () {
        var current = self.relatedCoverFailures && self.relatedCoverFailures[failureKey];
        if (!current || current.url !== url) return;
        var refreshed = {};
        var failures = self.relatedCoverFailures || {};
        for (var key in failures) {
          if (Object.prototype.hasOwnProperty.call(failures, key) && key !== failureKey) refreshed[key] = failures[key];
        }
        self.relatedCoverFailures = refreshed;
      }, 10000);
    },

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
      if (this.$page && this.$page.loadOptions) opt = this.$page.loadOptions;
      else if (this.$route && this.$route.query) opt = this.$route.query;
      if (!opt) return;
      var forceInternal = this.toBool(opt.internal || opt.forceInternal || opt.force_internal);
      var forceSystem = this.toBool(opt.system || opt.useSystem || opt.useSystemPlayer || opt.forceSystem || opt.force_system);
      if (forceInternal) this.useSystemVideoPlayer = false;
      else if (forceSystem) this.useSystemVideoPlayer = true;
    },

    loadAdaptationSetting() {
      try {
        var M = null;
        try { M = require('bridge'); } catch(e) {}
        if (!M && typeof bridge !== 'undefined') M = bridge;
        if (M) {
          var Dbase = M.Datas || M.Dbase;
          this.videoDbase = Dbase || this.videoDbase;
          if (Dbase && typeof Dbase.read === 'function') {
            var configs = Dbase.read('sys_adaptation_configs');
            if (configs && typeof configs === 'object') {
              this.isP5Mode = !!configs.p5VideoCoords;
              this.useSystemVideoPlayer = !!configs.useSystemVideoPlayer;
              // Canvas 开关统一由 platform.resolveCanvasPlayerPref 解析：
              // rka 默认启用；cvi/rk 暂时关闭（native 尚无 Canvas API）
              this.useCanvasPlayer = resolveCanvasPlayerPref(configs);
              if (configs.cacheBeforePlay !== undefined) this.cacheBeforePlay = !!configs.cacheBeforePlay;
              this.avSyncDelayMs = parseInt(configs.avSyncDelayMs, 10);
              if (isNaN(this.avSyncDelayMs)) this.avSyncDelayMs = null;   // 未设置过 → 按输出设备取默认
            } else { var val = Dbase.read('sys_p5_video'); this.isP5Mode = !!val; }
          }
        }
      } catch(e) {}
    },

    loadPlayerContext() {
      if (this.embeddedMode && this.embeddedSession && this.embeddedSession.context) {
        this.applyBiliPlayerContext(this.embeddedSession.context);
        return;
      }
      try {
        var M = null;
        try { M = require('bridge'); } catch(e) {}
        if (!M && typeof bridge !== 'undefined') M = bridge;
        if (!M) return;
        var Dbase = M.Datas || M.Dbase;
        if (!Dbase || typeof Dbase.read !== 'function') return;
        var ctx = Dbase.read('bili_player_context');
        try { Dbase.write('bili_player_context', null); } catch(e) {}
        if (!ctx || typeof ctx !== 'object') { this.isBiliMode = false; return; }
        this.applyBiliPlayerContext(ctx);
      } catch(e) {}
    },

    applyBiliPlayerContext(ctx) {
      try {
        if (!ctx || typeof ctx !== 'object') { this.isBiliMode = false; return; }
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
        this.recordDanmakuState('context', this.danmakuList.length > 0 ? 'loaded' : 'empty');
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
      } catch(e) {}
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
        this.startTimer = setTimeout(function() { if (!self.playerPageDestroyed) self.openSystemVideoPlayer(); }, 50);
        return;
      }
      this.getScreenSize();
      var self = this;
      this.startTimer = setTimeout(function() { if (!self.playerPageDestroyed) self.initVideoPlayer(); }, 300);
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
        this.useSystemVideoPlayer = false; this.popupMode = false; this.showControls = true; this.loading = true;
        this.getScreenSize(); var self = this;
        setTimeout(function() { self.initVideoPlayer(); }, 50); return;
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
            var xoffset = Number(size.xoffset);
            var yoffset = Number(size.yoffset);
            this.screenXOffset = isFinite(xoffset) && xoffset >= 0 && xoffset < 10000 ? Math.floor(xoffset) : 0;
            this.screenYOffset = isFinite(yoffset) && yoffset >= 0 && yoffset < 10000 ? Math.floor(yoffset) : 0;
            var touchRotation = Number(size.touchRotation);
            this.touchRotation = (touchRotation === 90 || touchRotation === 180 || touchRotation === 270) ? touchRotation : this.screenRotation;
            var touchOffsetX = Number(size.touchOffsetX);
            var touchOffsetY = Number(size.touchOffsetY);
            this.touchOffsetX = isFinite(touchOffsetX) && touchOffsetX >= 0 ? Math.floor(touchOffsetX) : 0;
            this.touchOffsetY = isFinite(touchOffsetY) && touchOffsetY >= 0 ? Math.floor(touchOffsetY) : 0;
            this.touchDevice = typeof size.touchDevice === 'string' ? size.touchDevice : '';
          }
        }
      } catch(e) {}
      this.calculateLayout();
    },

    calculateLayout() {
      var previousDanmakuWidth = Number(this.danmakuAreaWidth) || 0;
      var previousTrackCount = Number(this.danmakuTrackCount) || 0;
      if (this.embeddedMode) {
        var r = this.isFullscreen ? { top: 0, left: 0, width: this.uiScreenWidth, height: this.uiScreenHeight } : (this.inlineRect || {});
        this.videoTop = Number(r.top) || 0;
        this.videoLeft = Number(r.left) || 0;
        this.videoWidth = Math.max(1, Math.round(Number(r.width) || 300));
        this.videoHeight = Math.max(1, Math.round(Number(r.height) || 169));
      } else if (this.isP5Mode) { this.videoTop = 0; this.videoLeft = 20; this.videoWidth = 800; this.videoHeight = 248; }
      else {
        // 视频居中播放，四周留边避免边缘渲染闪烁
        var cw = Math.max(1, Number(this.screenWidth) || 960);
        var ch = Math.max(1, Number(this.screenHeight) || 266);
        var vw = Math.round(cw * 0.84);
        var vh = Math.round(ch * 0.94);
        var top = Math.round((ch - vh) / 2);
        var left = Math.round((cw - vw) / 2);
        if (CAPS.canvasExperiment) {
          // Weex styles use the app's 640px design viewport, while the native
          // Canvas buffer below uses physical pixels. Keep the two spaces
          // separate to avoid the framework scaling physical values twice.
          this.videoTop = physicalToDesign(top, { width: cw, height: ch });
          this.videoLeft = physicalToDesign(left, { width: cw, height: ch });
          this.videoWidth = Math.max(1, physicalToDesign(vw, { width: cw, height: ch }));
          this.videoHeight = Math.max(1, physicalToDesign(vh, { width: cw, height: ch }));
        } else {
          this.videoTop = top;
          this.videoLeft = left;
          this.videoWidth = vw;
          this.videoHeight = vh;
        }
      }
      // Canvas 缓冲尺寸必须**始终等于视频区**，而且单位是**设计像素**（不是物理像素！）。
      //
      // 框架里 <canvas> 的 width/height 是设计空间尺寸，渲染时框架自己按
      // designScale = 物理宽/DESIGN_W（A7: 1020/640 = 1.594）把整块表面等比放大到物理像素。
      // 之前这里给的是物理尺寸（857x226），框架又放大一次 → 屏幕上 x 被放大 1.594、
      // y 只放大 1.0（高度取的是样式值），实测满幅 16:9 彩条被拉成 639x226（AR 2.83，正确是 1.778）。
      // 给设计尺寸（538x142）后 x/y 放大倍数一致 = 1.594，比例恢复正常；
      // 视频自身的黑边（左右留白）由 native 滤镜的 force_original_aspect_ratio=decrease + pad 负责。
      // browser.vue 用 getComponentRect（返回的也是设计单位）来定 canvas 尺寸，同一个道理。
      if (CAPS.canvasExperiment) {
        var wantCanvasW = Math.max(1, Math.round(Number(this.videoWidth) || 1));
        var wantCanvasH = Math.max(1, Math.round(Number(this.videoHeight) || 1));
        // 兜底：全屏内嵌时 uiScreenWidth 可能直接取到物理宽（1020），超过设计视口宽就整体换算回设计单位
        if (wantCanvasW > DESIGN_W) {
          var backToDesign = DESIGN_W / wantCanvasW;
          wantCanvasW = DESIGN_W;
          wantCanvasH = Math.max(1, Math.round(wantCanvasH * backToDesign));
        }
        this.applyCanvasSurfaceSize(wantCanvasW, wantCanvasH);
      }
      if (CAPS.danmakuScale === 's') {
        this.danmakuFontSize = this.isFullscreen ? 14 : 12;
        this.danmakuCharWidth = this.isFullscreen ? 10 : 8.5;
        this.danmakuTrackHeight = this.isFullscreen ? 20 : 18;
        this.danmakuTopMargin = 4;
        this.danmakuGap = this.isFullscreen ? 36 : 28;
      }
      this.calculateNativeVideoRect();
      this.topBarPadding = Math.floor(this.videoWidth * 0.02);
      this.bottomBarPadding = this.topBarPadding;
      this.updateRenderGeometry(null, previousDanmakuWidth, previousTrackCount);
      this.recordVideoPipeline('layout', 'ready', 0);
    },

    /**
     * 把 canvas 缓冲尺寸对齐到 w x h（物理像素）。尺寸没变时什么都不做。
     * 变了就重建 canvas surface + 重新注册 native 渲染缓冲；若正在播放，
     * 还要让 native 按新的帧长重启链路，否则会按旧 stride 写坏画面。
     */
    /**
     * 把 canvas 缓冲尺寸对齐到 w x h（物理像素）。尺寸没变时什么都不做。
     *
     * ⚠️ 不要用 `:key` 强制重建 canvas 元素：这套框架下 key 变化后
     * `$refs.videoCanvas` 会消失且不再回来，随后 initVideoPlayer 走到
     * 「视频画布未就绪」直接弹窗 → 视频彻底播不了（实测回归）。
     * 这里只改尺寸（模板 :width/:height 绑定 + 下面显式赋值），再原地重建
     * context/ImageData 并重新注册给 native。首次绑定的正确尺寸来自
     * startSelectedVideoPlayer → getScreenSize → calculateLayout。
     */
    applyCanvasSurfaceSize(w, h) {
      w = Math.max(1, Math.round(Number(w) || 0));
      h = Math.max(1, Math.round(Number(h) || 0));
      if (!w || !h) return false;
      if (w === this.canvasWidth && h === this.canvasHeight) return false;
      var wasPlaying = !!this.isPlaying;
      var oldW = this.canvasWidth, oldH = this.canvasHeight;
      var wasBound = !!this.imageData;
      this.canvasWidth = w;
      this.canvasHeight = h;
      console.warn('[video-canvas] buffer resize ' + oldW + 'x' + oldH + ' → ' + w + 'x' + h +
                   (wasPlaying ? ' (播放中，重启链路)' : ''));
      // 只有已经绑定过 surface 才需要重建（首次绑定由 initVideoPlayer 负责）
      if (!wasBound) return true;
      this.imageData = null;
      this.canvasContext = null;
      var self = this;
      this.$nextTick(function () {
        self.$nextTick(function () {
          self.bindCanvasSurface();
          if (wasPlaying) self.restartForCanvasResize();
        });
      });
      return true;
    },

    /**
     * 创建/重建 canvas 上下文与 ImageData，并把缓冲注册给 native。
     * 注意 `.buffer` 兜底：这套框架的 ImageData 有可能既没有 `.buffer` 也没有
     * `.data.buffer`（browser.vue 就为此加了 probeBuffer）。没有兜底时
     * setRenderBuffer 不会被调用 → canvasModeActive() 为假 → native 悄悄回落
     * 到 fb0 直画，而页面上那块 canvas 只有一次黑填充 → 黑屏/花屏。
     */
    bindCanvasSurface() {
      var canvas = this.$refs.videoCanvas;
      if (!canvas) return false;
      var w = Math.max(1, Math.round(Number(this.canvasWidth) || 1));
      var h = Math.max(1, Math.round(Number(this.canvasHeight) || 1));
      try {
        var ctx = typeof createCanvasContext === 'function'
          ? createCanvasContext(canvas)
          : canvas.getContext('2d');
        if (!ctx) { console.warn('[video-canvas] 无 2d context'); return false; }
        canvas.width = w;
        canvas.height = h;
        ctx.fillStyle = '#000000';
        ctx.fillRect(0, 0, w, h);
        var imageData = ctx.getImageData(0, 0, w, h);
        var probeBuffer = null;
        var buffer = imageData && (imageData.buffer || (imageData.data && imageData.data.buffer));
        if (!buffer) {
          probeBuffer = new ArrayBuffer(w * h * 4);
          buffer = probeBuffer;
        }
        this.canvasContext = ctx;
        this.imageData = imageData;
        this.lastFrameCount = -1;
        if (typeof this.player.setRenderBuffer === 'function') {
          this.player.setRenderBuffer(buffer, w, h);
        }
        console.warn('[video-canvas] surface ' + w + 'x' + h +
                     ' imageData=' + (imageData ? 1 : 0) +
                     ' src=' + (probeBuffer ? 'probeBuffer' : 'imageData') +
                     ' bytes=' + (w * h * 4));
        return true;
      } catch (e) {
        console.error('[video-canvas] surface 初始化失败: ' + String(e));
        return false;
      }
    },

    /**
     * canvas 缓冲尺寸在播放中变化：native 的 ffmpeg 输出尺寸/帧长不会自己跟着变，
     * 用 setRenderRect 重设一次渲染矩形即可让它按当前位置重启播放链。
     */
    restartForCanvasResize() {
      if (!this.player) return false;
      try {
        if (this.embeddedMode) {
          var rect = this.cviNativeLogicalRect({ left: this.videoLeft, top: this.videoTop, width: this.videoWidth, height: this.videoHeight });
          if (rect && typeof this.player.setRenderRect === 'function') {
            this.player.setRenderRect(rect.x, rect.y, rect.width, rect.height);
            return true;
          }
        }
        if (typeof this.player.setRenderRect === 'function' &&
            Number(this.nativeVideoWidth) > 0 && Number(this.nativeVideoHeight) > 0) {
          this.player.setRenderRect(this.nativeVideoX, this.nativeVideoY, this.nativeVideoWidth, this.nativeVideoHeight);
          return true;
        }
      } catch (e) {
        console.warn('[video-canvas] 重启链路失败: ' + String(e));
      }
      return false;
    },

    cviUiScaleX() {
      if (CAPS.danmakuScale !== 's') return 1;
      return Math.max(0.01, Number(this.screenWidth) || 640) / Math.max(1, Number(this.uiScreenWidth) || Number(this.screenWidth) || 640);
    },

    cviUiScaleY() {
      if (CAPS.danmakuScale !== 's') return 1;
      return Math.max(0.01, Number(this.screenHeight) || 260) / Math.max(1, Number(this.uiScreenHeight) || Number(this.screenHeight) || 260);
    },

    cviNativeLogicalRect(rect) {
      return this.uiToScreenLogicalRect(rect, true);
    },

    uiToScreenLogicalRect(rect, alignEven) {
      var source = rect || {};
      var sx = Math.max(0.01, Number(this.screenWidth) || 960) / Math.max(1, Number(this.uiScreenWidth) || Number(this.screenWidth) || 960);
      var sy = Math.max(0.01, Number(this.screenHeight) || 266) / Math.max(1, Number(this.uiScreenHeight) || Number(this.screenHeight) || 266);
      var x = Math.round((Number(source.left !== undefined ? source.left : source.x) || 0) * sx);
      var y = Math.round((Number(source.top !== undefined ? source.top : source.y) || 0) * sy);
      var rawWidth = Math.max(1, Math.round((Number(source.width) || 1) * sx));
      var rawHeight = Math.max(1, Math.round((Number(source.height) || 1) * sy));
      if (!alignEven) return { x: x, y: y, width: rawWidth, height: rawHeight };
      var evenSize = function (value) {
        var size = Math.max(2, Math.round(Number(value) || 0));
        return size % 2 === 0 ? size : size - 1;
      };
      // S6 ships an older ffmpeg whose scale+pad path rejects odd output
      // dimensions. Align both logical sides so the rotated physical frame
      // also remains even; the visible difference is at most one pixel.
      var width = evenSize(rawWidth);
      var height = evenSize(rawHeight);
      return { x: x, y: y, width: width, height: height };
    },

    cviNativePointToUi(x, y) {
      return this.screenLogicalPointToUi(x, y);
    },

    screenLogicalPointToUi(x, y) {
      var sx = Math.max(0.01, Number(this.screenWidth) || 960) / Math.max(1, Number(this.uiScreenWidth) || Number(this.screenWidth) || 960);
      var sy = Math.max(0.01, Number(this.screenHeight) || 266) / Math.max(1, Number(this.uiScreenHeight) || Number(this.screenHeight) || 266);
      return { x: Number(x) / sx, y: Number(y) / sy };
    },

    screenLogicalRectToUi(rect) {
      var source = rect || {};
      var topLeft = this.screenLogicalPointToUi(Number(source.left !== undefined ? source.left : source.x) || 0, Number(source.top !== undefined ? source.top : source.y) || 0);
      var bottomRight = this.screenLogicalPointToUi((Number(source.left !== undefined ? source.left : source.x) || 0) + (Number(source.width) || 0), (Number(source.top !== undefined ? source.top : source.y) || 0) + (Number(source.height) || 0));
      return { left: topLeft.x, top: topLeft.y, width: Math.max(1, bottomRight.x - topLeft.x), height: Math.max(1, bottomRight.y - topLeft.y) };
    },

    calculateNativeVideoRect() {
      var top = Number(this.videoTop) || 0;
      var left = Number(this.videoLeft) || 0;
      var width = Math.max(1, Number(this.videoWidth) || 1);
      var height = Math.max(1, Number(this.videoHeight) || 1);
      if (this.isP5Mode) {
        // Preserve the established P5 argument mapping.
        this.nativeVideoX = top;
        this.nativeVideoY = left;
        this.nativeVideoWidth = height;
        this.nativeVideoHeight = width;
        return;
      }

      if (this.embeddedMode) {
        var screenRect = this.uiToScreenLogicalRect({ left: left, top: top, width: width, height: height }, false);
        left = screenRect.x; top = screenRect.y; width = screenRect.width; height = screenRect.height;
      }

      var rotation = Number(this.screenRotation) || 0;
      var xoffset = Number(this.screenXOffset) || 0;
      var yoffset = Number(this.screenYOffset) || 0;
      if (rotation === 270) {
        // cfg.json offsets are expressed before the 270 degree framebuffer transform.
        // X7: logical 0,0,960,266 + yoffset 107 -> native 107,0,266,960.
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

    updateRenderGeometry(nativeGeometry, previousDanmakuWidth, previousTrackCount) {
      var target = { left: this.videoLeft, top: this.videoTop, width: this.videoWidth, height: this.videoHeight };
      var physicalTarget = this.embeddedMode ? this.uiToScreenLogicalRect(target, false) : { x: target.left, y: target.top, width: target.width, height: target.height };
      var screen = {
        width: this.screenWidth, height: this.screenHeight, rotation: this.screenRotation,
        xoffset: this.screenXOffset, yoffset: this.screenYOffset
      };
      var fallbackWidth = Number(this.inlineRect && this.inlineRect.width) || this.videoWidth;
      var fallbackHeight = Number(this.inlineRect && this.inlineRect.height) || this.videoHeight;
      var geometry = buildVideoGeometry({
        logicalTarget: { left: physicalTarget.x, top: physicalTarget.y, width: physicalTarget.width, height: physicalTarget.height },
        screen: screen,
        nativeGeometry: nativeGeometry || {},
        fallbackWidth: fallbackWidth,
        fallbackHeight: fallbackHeight,
        preferReferenceAspect: this.embeddedMode
      });
      if (this.embeddedMode) {
        geometry.logicalTarget = this.screenLogicalRectToUi(geometry.logicalTarget);
        geometry.logicalVisible = this.screenLogicalRectToUi(geometry.logicalVisible);
        geometry.logicalVisibleLocal = {
          left: geometry.logicalVisible.left - geometry.logicalTarget.left,
          top: geometry.logicalVisible.top - geometry.logicalTarget.top,
          width: geometry.logicalVisible.width,
          height: geometry.logicalVisible.height
        };
      }
      var signature = [
        geometry.valid ? 1 : 0,
        geometry.logicalTarget.left, geometry.logicalTarget.top, geometry.logicalTarget.width, geometry.logicalTarget.height,
        geometry.logicalVisible.left, geometry.logicalVisible.top, geometry.logicalVisible.width, geometry.logicalVisible.height,
        geometry.nativeVisible.x, geometry.nativeVisible.y, geometry.nativeVisible.width, geometry.nativeVisible.height,
        geometry.revision
      ].join(':');
      if (signature !== this.renderGeometryKey) {
        this.renderGeometryKey = signature;
        this.renderGeometryGeneration++;
      }
      geometry.geometryGeneration = this.renderGeometryGeneration;
      geometry.sessionGeneration = Number(this.embeddedSession && this.embeddedSession.generation) || 0;
      this.renderGeometry = geometry;
      var viewport = this.calculateDanmakuViewport(geometry);
      this.danmakuViewport = viewport;
      this.danmakuOffsetLeft = viewport.local.left;
      this.danmakuOffsetTop = viewport.local.top;
      var oldWidth = previousDanmakuWidth === undefined ? Number(this.danmakuAreaWidth) || 0 : previousDanmakuWidth;
      var oldCount = previousTrackCount === undefined ? Number(this.danmakuTrackCount) || 0 : previousTrackCount;
      this.danmakuAreaWidth = viewport.global.width;
      this.danmakuAreaHeight = viewport.global.height;
      var minimumTracks = CAPS.danmakuScale === 's' ? 2 : 3;
      var maximumTracks = CAPS.danmakuScale === 's' ? (this.isFullscreen ? 8 : 3) : 32;
      this.danmakuTrackCount = Math.max(minimumTracks, Math.min(maximumTracks, Math.floor((this.danmakuAreaHeight - this.danmakuTopMargin) / this.danmakuTrackHeight)));
      if (oldWidth !== this.danmakuAreaWidth || oldCount !== this.danmakuTrackCount || this.danmakuTracks.length !== this.danmakuTrackCount) {
        this.seekDanmakuTo(Number(this.currentDisplayTime) || Number(this.currentTime) || 0);
        this.recordDanmakuState('geometry', 'rebuilt');
      }
      if (this.embeddedMode) this.$emit('render-geometry', geometry);
      if (this.embeddedMode && this.player && this.hasReceivedFrame) this.configureNativeDanmaku(geometry);
      return geometry;
    },

    calculateDanmakuViewport(geometry) {
      var g = geometry || this.renderGeometry || {};
      var globalRect = g.logicalVisible || { left: this.videoLeft, top: this.videoTop, width: this.videoWidth, height: this.videoHeight };
      var localRect = g.logicalVisibleLocal || { left: 0, top: 0, width: globalRect.width, height: globalRect.height };
      if (this.embeddedMode && this.isFullscreen && this.activeDanmakuMode !== 'off') {
        var screenWidth = Math.max(1, Number(this.uiScreenWidth) || 960);
        var screenHeight = Math.max(1, Number(this.uiScreenHeight) || 266);
        var height = this.activeDanmakuMode === 'half' ? Math.max(1, Math.floor(screenHeight / 2)) : screenHeight;
        return {
          global: { left: 0, top: 0, width: screenWidth, height: height },
          local: { left: 0, top: 0, width: screenWidth, height: height }
        };
      }
      var windowHeight = Math.max(1, Math.floor((Number(globalRect.height) || 1) * 0.45));
      return {
        global: { left: Number(globalRect.left) || 0, top: Number(globalRect.top) || 0, width: Math.max(1, Number(globalRect.width) || 1), height: windowHeight },
        local: { left: Number(localRect.left) || 0, top: Number(localRect.top) || 0, width: Math.max(1, Number(localRect.width) || 1), height: windowHeight }
      };
    },

    refreshRenderGeometry() {
      if (!this.player || typeof this.player.getRenderGeometry !== 'function') return this.renderGeometry;
      var nativeGeometry = null;
      try { nativeGeometry = this.player.getRenderGeometry(); } catch (e) { nativeGeometry = null; }
      if (!nativeGeometry || typeof nativeGeometry !== 'object') return this.renderGeometry;
      var previousKey = this.renderGeometryKey;
      var geometry = this.updateRenderGeometry(nativeGeometry);
      if (previousKey !== this.renderGeometryKey) this.startNativeHoleTouchObserver();
      return geometry;
    },

    getVideoPath() {
      if (this.embeddedMode && this.embeddedSession) return String(this.embeddedSession.path || '');
      if (this.$page && this.$page.loadOptions && this.$page.loadOptions.path) return this.$page.loadOptions.path;
      if (this.$route && this.$route.query && this.$route.query.path) return decodeURIComponent(this.$route.query.path);
      return '/userdisk/My/a.mp4';
    },

    getVideoTitle() {
      if (this.embeddedMode && this.embeddedSession) return String(this.embeddedSession.title || '');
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
      this.audioTrackUrl = '';
      if (CAPS.audioTrackSplit) {
        var separator = this.videoPath.indexOf('|||');
        if (separator >= 0) {
          this.audioTrackUrl = this.videoPath.slice(separator + 3);
          this.videoPath = this.videoPath.slice(0, separator);
        }
      }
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
    },

    pad2(n) {
      return String(Math.max(0, Math.floor(Number(n) || 0))).padStart(2, '0');
    },
    openTimeJumpDialog() {
      if (this.player && typeof this.player.pause === 'function') { try { this.player.pause(); } catch (e) {} }
      this.isPlaying = false;
      var pos = Math.max(0, Number(this.currentDisplayTime) || 0);
      this.timeJumpH = Math.floor(pos / 3600000);
      this.timeJumpM = Math.floor((pos % 3600000) / 60000);
      this.timeJumpS = Math.floor((pos % 60000) / 1000);
      this.showTimeJumpDialog = true;
      this.showControls = true;
    },
    cycleTimeUnit(unit) {
      if (unit === 'h') this.timeJumpH = (this.timeJumpH + 1) % 24;
      else if (unit === 'm') this.timeJumpM = (this.timeJumpM + 1) % 60;
      else if (unit === 's') this.timeJumpS = (this.timeJumpS + 1) % 60;
    },
    cancelTimeJump() {
      this.showTimeJumpDialog = false;
    },
    confirmTimeJump() {
      var targetMs = ((this.timeJumpH * 3600) + (this.timeJumpM * 60) + this.timeJumpS) * 1000;
      this.showTimeJumpDialog = false;
      if (this.player && typeof this.player.seek === 'function') {
        try { this.player.seek(targetMs); } catch (e) {}
      }
      this.currentTime = targetMs;
      if (this.player && typeof this.player.resume === 'function') {
        try { this.player.resume(); } catch (e) {}
      }
      this.isPlaying = true;
      this.scheduleHideControls();
    },
    requestSound() {
      var wasPlaying = this.isPlaying;
      if (this.player && typeof this.player.pause === 'function') { try { this.player.pause(); } catch (e) {} }
      this.isPlaying = false;
      this.soundConfirmResume = wasPlaying;
      this.showSoundConfirm = true;
    },
    cancelSound() {
      this.showSoundConfirm = false;
      if (this.soundConfirmResume) this.togglePlay();
      this.soundConfirmResume = false;
    },
    confirmSound() {
      this.showSoundConfirm = false;
      // Native video starts muted; the confirmation action must explicitly
      // release that software mute before resuming playback.
      if (this.player && typeof this.player.setMuted === 'function') {
        try { this.player.setMuted(0); } catch (e) {}
      }
      try {
        var volumeMod = null;
        try { volumeMod = require('volume'); } catch (e) {}
        if (volumeMod) {
          var mgr = volumeMod.Volume || volumeMod.volume || volumeMod;
          if (mgr && typeof mgr.setVolume === 'function') mgr.setVolume(80);
        }
      } catch (e) {}
      if (this.soundConfirmResume) this.togglePlay();
      this.soundConfirmResume = false;
      this.scheduleHideControls();
    },
    goBackToComments() {
      this.goBack();
    },

    restartPlayerWithState(targetMs, shouldResume) {
      var self = this;
      var restartGeneration = ++this.playerRestartGeneration;
      if (this.canvasTimer) { clearInterval(this.canvasTimer); this.canvasTimer = null; }
      if (this.updateTimer) { clearInterval(this.updateTimer); this.updateTimer = null; }
      if (this.loadingTimeoutTimer) { clearTimeout(this.loadingTimeoutTimer); this.loadingTimeoutTimer = null; }
      this.stopNativeHoleTouchObserver();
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

      setTimeout(function () {
        if (restartGeneration !== self.playerRestartGeneration || self.playerPageDestroyed) return;
        self.initVideoPlayer();
        setTimeout(function () {
          if (restartGeneration !== self.playerRestartGeneration || self.playerPageDestroyed) return;
          if (!self.player) return;
          if (typeof targetMs === 'number' && targetMs > 0) {
            try { self.player.seek(targetMs); } catch (e) {}
            self.currentTime = targetMs;
          }
          if (!shouldResume) {
            try { self.player.pause(); } catch (e) {}
            self.isPlaying = false;
          }
        }, 250);
      }, 80);
    },

    toggleRotation(requestGeneration) {
      if (this.rotationTransition) return;
      var targetMs = this.currentDisplayTime;
      var shouldResume = this.isPlaying;
      this.rotationGeneration = Math.max(this.rotationGeneration + 1, Number(requestGeneration) || 0);
      this.rotationTransition = true;
      this.rotationRollbackAttempted = false;
      this.rotationPreviousEnabled = this.rotationEnabled;
      this.rotationTargetMs = targetMs;
      this.rotationResumeAfterRestart = shouldResume;
      this.rotationEnabled = !this.rotationEnabled;
      this.scheduleHideControls();
      this.lastEmittedState = '';
      this.emitPlayerState('loading');
      if (!this.player) { this.rotationTransition = false; return; }
      this.restartPlayerWithState(targetMs, shouldResume);
    },

    // ★ 显示播放错误弹窗
    showPlayError(msg) {
      if (this.rotationTransition && !this.rotationRollbackAttempted) {
        this.rotationRollbackAttempted = true;
        this.rotationEnabled = this.rotationPreviousEnabled;
        this.recordVideoPipeline('rotation', 'rollback', this.playStartTime || 0);
        this.restartPlayerWithState(this.rotationTargetMs, this.rotationResumeAfterRestart);
        return;
      }
      this.rotationTransition = false;
      this.loading = false;
      this.isPlaying = false;
      this.errorPopupText = msg || '视频播放失败';
      this.errorPopup = true;
      this.recordVideoPipeline('pipeline', 'error', this.playStartTime || 0);
      this.emitPlayerState('error', msg || '视频播放失败');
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
      if (this.playerPageDestroyed) return;
      var vm = null;
      vm = this.getBridgeModule();

      if (!vm || !vm.Video) {
        // ★ 播放器模块不存在
        this.showPlayError('播放器模块未加载，无法播放视频');
        return;
      }

      this.player = vm.Video;
      this.playStartTime = Date.now();
      this.recordVideoPipeline('pipeline', 'starting', 0);
      this.hasReceivedFrame = false;
      this.errorCheckCount = 0;

      // 通用播放设置：canvas / fb0 模式 + 低性能先缓冲
      if (typeof this.player.setUseCanvasPlayer === 'function') {
        this.player.setUseCanvasPlayer(!!this.useCanvasPlayer);
      }
      // Video bridge is shared with tools_fmpeg; reset its persistent scale
      // mode so this page always preserves the source aspect ratio.
      if (typeof this.player.setScaleMode === 'function') {
        this.player.setScaleMode(true);
      }
      if (typeof this.player.setCacheBeforePlay === 'function') {
        this.player.setCacheBeforePlay(!!this.cacheBeforePlay);
      }
      // A/V 同步补偿：>0 延迟画面（声音慢/蓝牙），<0 延迟声音
      if (typeof this.player.setAvSyncDelayMs === 'function') {
        var avMs = this.avSyncDelayMs;
        if (avMs === null || avMs === undefined) {
          // 默认 = FIFO(32KB≈170ms) + aplay ALSA 缓冲(≈120ms)；A2DP 本身几乎不额外延迟
          avMs = 300;
        }
        this.player.setAvSyncDelayMs(avMs);
      }

      // Canvas 渲染：获取 ImageData buffer 传给 native
      var canvas = this.$refs.videoCanvas;
      if (CAPS.coordSpace === 'logical' && this.useCanvasPlayer && !canvas) {
        this.showPlayError('视频画布未就绪，请关闭后重新播放');
        return;
      }
      if (canvas) {
        // 尺寸先跟视频区对齐（内嵌时 inlineRect 可能刚拿到），再绑定 surface
        this.bindCanvasSurface();
      }
      if (CAPS.audioTrackSplit && this.player.setAudioTrack) this.player.setAudioTrack(this.audioTrackUrl);
      var ok;
      var cviPlayRect = (this.embeddedMode && CAPS.coordSpace === 'logical') ? this.cviNativeLogicalRect({ left: this.videoLeft, top: this.videoTop, width: this.videoWidth, height: this.videoHeight }) : null;
      var playX = cviPlayRect ? cviPlayRect.x : this.nativeVideoX;
      var playY = cviPlayRect ? cviPlayRect.y : this.nativeVideoY;
      var playW = cviPlayRect ? cviPlayRect.width : this.nativeVideoWidth;
      var playH = cviPlayRect ? cviPlayRect.height : this.nativeVideoHeight;
      ok = this.player.play(
        this.playVideoPath,
        playX, playY, playW, playH,
        this.isP5Mode ? false : this.getRotateFlag()
      );
if (!ok) {
// ★ play() 直接返回 false，立即弹窗
        this.showPlayError('视频启动失败\n\n文件路径: ' + this.videoPath + '\n\n可能原因:\n• 文件不存在或路径错误\n• 视频格式不支持\n• 系统解码器未就绪');
        return;
      }

      // 声音：native 的 videoMuted_ 默认 true（历史遗留：内嵌信息流自动播放不该突然出声）。
      // 但独立播放页是用户**主动点开一个视频**，默认静音等于「视频没声音」，
      // 所以这里显式开声；内嵌（bilis）保持原样，仍由声音按钮/确认框控制。
      // 音量由硬件 DAC LINEOUT 决定，这里只解锁软件静音，不动系统音量。
      if (!this.embeddedMode && this.player && typeof this.player.setMuted === 'function') {
        try { this.player.setMuted(0); } catch (e) {}
      }

      this.isPlaying = true;
      this.loading = true;  // ★ 保持 loading 状态，等确认播放正常后再关闭
      this.emitPlayerState('loading');
      this.applyPlaybackRate();
      this.startUpdateTimer();
      this.startCanvasTimer();
      this.startNativeHoleTouchObserver();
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
        if (!self.player) return;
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
          self.refreshRenderGeometry();
          if (self.isDragging || self.isSeeking) return;

          // ★ 收到有效播放数据后，关闭 loading 并取消超时
          if (!self.hasReceivedFrame) {
            // CVI 使用真实帧计数；RK 至少要求播放位置已前进。
            if (CAPS.frameCounter && self.player.getFrameCounter ? Number(self.player.getFrameCounter()) > 0 : info.position > 0) {
              self.hasReceivedFrame = true;
              self.loading = false;
              if (self.rotationTransition) {
                self.rotationTransition = false;
                self.rotationRollbackAttempted = false;
                self.applyPlaybackRate();
                if (!self.rotationResumeAfterRestart) {
                  try { self.player.pause(); } catch (e) {}
                  self.isPlaying = false;
                }
              }
              self.emitPlayerState(self.isPlaying ? 'playing' : 'paused');
              self.recordVideoPipeline('pipeline', 'playing', self.playStartTime || 0);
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
            if (self.isPlaying && self.totalDuration > 1 && info.position > 0
                && info.position === self.lastCheckTime) {
              if (info.position >= self.totalDuration - 2000) {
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

          self.emitPlayerState(self.videoEnded ? 'ended' : (self.isPlaying ? 'playing' : 'paused'));
        } catch(e) {}
      }, 500);
    },

    startNativeHoleTouchObserver() {
      if (!this.player || typeof this.player.startHoleTouch !== 'function' || typeof this.player.pollHoleTouches !== 'function') return;
      var geometry = this.renderGeometry || this.updateRenderGeometry(null);
      var started = false;
      if (geometry && geometry.logicalTarget && geometry.logicalVisible) {
        try {
          var nativeTarget = this.uiToScreenLogicalRect(geometry.logicalTarget, CAPS.coordSpace === 'logical');
          var nativeVisible = this.uiToScreenLogicalRect(geometry.logicalVisible, CAPS.coordSpace === 'logical');
          var touchTarget = { left: nativeTarget.x, top: nativeTarget.y, width: nativeTarget.width, height: nativeTarget.height };
          var touchVisible = { left: nativeVisible.x, top: nativeVisible.y, width: nativeVisible.width, height: nativeVisible.height };
          started = !!this.player.startHoleTouch({
            generation: Number(geometry.geometryGeneration) || 0,
            logicalRect: touchTarget,
            visibleRect: touchVisible,
            screenWidth: Number(this.screenWidth) || 960,
            screenHeight: Number(this.screenHeight) || 266,
            touchRotation: Number(this.touchRotation) || 0,
            touchOffsetX: Number(this.touchOffsetX) || 0,
            touchOffsetY: Number(this.touchOffsetY) || 0,
            touchDevice: String(this.touchDevice || '')
          });
        } catch (e) { started = false; }
      }
      if (!started) {
        var cviTouchRect = CAPS.coordSpace === 'logical' ? this.cviNativeLogicalRect({ left: this.videoLeft, top: this.videoTop, width: this.videoWidth, height: this.videoHeight }) : null;
        var x = cviTouchRect ? cviTouchRect.x : this.nativeVideoX;
        var y = cviTouchRect ? cviTouchRect.y : this.nativeVideoY;
        var w = cviTouchRect ? cviTouchRect.width : this.nativeVideoWidth;
        var h = cviTouchRect ? cviTouchRect.height : this.nativeVideoHeight;
        try { started = !!this.player.startHoleTouch(x, y, w, h); } catch (e2) { started = false; }
      }
      if (!started || this.nativeHoleTouchTimer) return;
      var self = this;
      this.nativeHoleTouchTimer = setInterval(function () { self.pollNativeHoleTouches(); }, 20);
    },

    // 弹窗按钮：开启 → 跳官方浮窗播放器；关闭（默认）维持内嵌播放
    togglePopupMode() {
      if (this.popupMode) return;
      this.popupMode = true;
      this.openSystemVideoPlayer();
    },

    stopNativeHoleTouchObserver() {
      if (this.nativeHoleTouchTimer) clearInterval(this.nativeHoleTouchTimer);
      this.nativeHoleTouchTimer = null;
      if (this.player && typeof this.player.stopHoleTouch === 'function') {
        try { this.player.stopHoleTouch(); } catch (e) {}
      }
    },

    pollNativeHoleTouches() {
      if (!this.player || typeof this.player.pollHoleTouches !== 'function') return;
      var events = [];
      try { events = this.player.pollHoleTouches() || []; } catch (e) { events = []; }
      if (!Array.isArray(events)) return;
      for (var i = 0; i < events.length && i < 64; i++) {
        var event = events[i] || {};
        if (Number(event.version) === 2 && event.phase) {
          var eventX = Number(event.x);
          var eventY = Number(event.y);
          var uiPoint = this.screenLogicalPointToUi(eventX, eventY);
          eventX = uiPoint.x;
          eventY = uiPoint.y;
          // 独立播放页：DOM 洞手势为主，原生洞触摸兜底（避免与 DOM 双击重复触发）
          if (!this.embeddedMode && String(event.phase) === 'end') {
            var domLag = Date.now() - (this._lastDomGestureAt || 0);
            if (domLag > 400 && typeof this.onOwnedScreenGesture === 'function') {
              this.onOwnedScreenGesture('click');
            }
          }
          this.$emit('native-hole-touch', {
            version: 2,
            phase: String(event.phase),
            pointerId: Number(event.pointerId) || 0,
            x: eventX,
            y: eventY,
            timestamp: Number(event.timestamp) || Date.now(),
            generation: Number(event.generation) || 0,
            insideVisible: event.insideVisible === true
          });
          continue;
        }
        var rawX = Number(event.x);
        var rawY = Number(event.y);
        var maxX = Number(event.maxX) || 480;
        var maxY = Number(event.maxY) || 960;
        if (!isFinite(rawX) || !isFinite(rawY) || maxX <= 0 || maxY <= 0) continue;
        var logicalX = rawX;
        var logicalY = rawY;
        if (Number(this.screenRotation) === 270) {
          var physicalWidth = Number(this.screenHeight) + 2 * Number(this.screenYOffset || 0);
          if (!(physicalWidth > 0)) physicalWidth = maxX;
          var physicalX = rawX * physicalWidth / maxX;
          var physicalY = rawY * Number(this.screenWidth || maxY) / maxY;
          logicalX = Number(this.screenWidth || maxY) - physicalY;
          logicalY = physicalX - Number(this.screenYOffset || 0);
        } else {
          logicalX = rawX * Number(this.screenWidth || maxX) / maxX;
          logicalY = rawY * Number(this.screenHeight || maxY) / maxY;
        }
        var legacyUiPoint = this.screenLogicalPointToUi(logicalX, logicalY);
        logicalX = legacyUiPoint.x;
        logicalY = legacyUiPoint.y;
        this.$emit('native-hole-touch', {
          x: logicalX,
          y: logicalY,
          timestamp: Number(event.timestamp) || Date.now()
        });
      }
    },

    recordVideoPipeline(stage, state, startedAt) {
      var Dbase = this.videoDbase;
      if (!Dbase || typeof Dbase.write !== 'function') return;
      try {
        var records = Dbase.read('video_pipeline');
        if (!Array.isArray(records)) records = [];
        records.push({
          stage: String(stage || '').slice(0, 20),
          state: String(state || '').slice(0, 20),
          screen: [Number(this.screenWidth) || 0, Number(this.screenHeight) || 0],
          logical: [Number(this.videoTop) || 0, Number(this.videoLeft) || 0, Number(this.videoWidth) || 0, Number(this.videoHeight) || 0],
          native: [Number(this.nativeVideoX) || 0, Number(this.nativeVideoY) || 0, Number(this.nativeVideoWidth) || 0, Number(this.nativeVideoHeight) || 0],
          rotation: this.getRotateFlag() ? 270 : 0,
          elapsed: startedAt ? Math.max(0, Date.now() - Number(startedAt)) : 0
        });
        Dbase.write('video_pipeline', records.slice(-60));
      } catch(e) {}
    },

    recordDanmakuState(stage, result) {
      var Dbase = this.videoDbase;
      if (!Dbase || typeof Dbase.appendLog !== 'function') return;
      var key = [stage, result, this.isFullscreen ? 1 : 0, this.activeDanmakuMode,
        this.danmakuList.length, this.danmakuTrackCount, this.renderGeometryGeneration, this.danmakuBackend].join(':');
      if (key === this.danmakuLogKey) return;
      this.danmakuLogKey = key;
      try {
        Dbase.appendLog('video_danmaku', JSON.stringify({
          stage: String(stage || '').slice(0, 16), result: String(result || '').slice(0, 16),
          mode: this.isFullscreen ? 'fullscreen' : 'inline', enabled: !!this.danmakuOn, scope: this.activeDanmakuMode,
          backend: String(this.danmakuBackend || 'dom').slice(0, 16),
          count: Math.max(0, Number(this.danmakuList.length) || 0),
          active: Math.max(0, Number(this.activeDanmakus.length) || 0),
          tracks: Math.max(0, Number(this.danmakuTrackCount) || 0),
          visible: [Math.max(0, Number(this.danmakuAreaWidth) || 0), Math.max(0, Number(this.danmakuAreaHeight) || 0)],
          geometry: this.renderGeometry && this.renderGeometry.source === 'frame_reference' ? 'frame_reference' : 'native',
          generation: Math.max(0, Number(this.renderGeometryGeneration) || 0),
          dropped: Math.max(0, Number(this.danmakuDroppedFrames) || 0),
          error: String(this.danmakuBackendError || '').slice(0, 32)
        }));
      } catch (e) {}
    },

    onVideoEnd() {
      if (this.embeddedMode || (this.isBiliMode && this.relatedVideos.length > 0)) { this.showEndScreen = true; this.showControls = false; }
      this.emitPlayerState('ended');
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
      if (this.player) { this.player.seek(0); this.player.resume(); this.isPlaying = true; this.currentTime = 0; this.resetDanmakuState(); this.scheduleHideControls(); this.emitPlayerState('playing'); }
    },

    scheduleHideControls() {
      var self = this; if (this.hideTimer) clearTimeout(this.hideTimer);
      this.hideTimer = setTimeout(function() { if (!self.isDragging) self.showControls = false; }, 4000);
    },

    emitPlayerState(state, message) {
      if (!this.embeddedMode || this.playerPageDestroyed) return;
      var snapshot = {
        generation: Number(this.embeddedSession && this.embeddedSession.generation) || 0,
        state: state, message: message || '', fullscreen: this.isFullscreen,
        position: this.currentTime, duration: this.totalDuration,
        currentTime: this.currentTime, currentDisplayTime: this.currentDisplayTime,
        totalDuration: this.totalDuration, isPlaying: this.isPlaying,
        isLooping: this.isLooping, isDarkMode: this.isDarkMode,
        hasFrame: this.hasReceivedFrame, loading: this.loading,
        errorPopup: this.errorPopup, showEndScreen: this.showEndScreen,
        videoTitle: this.videoTitle, videoPages: this.videoPages, currentPageIndex: this.currentPageIndex,
        danmakuOn: this.danmakuOn, danmakuEnabled: this.danmakuOn,
        hasDanmaku: this.hasDanmaku, danmakuCount: this.danmakuCount,
        danmakuMode: this.activeDanmakuMode, danmakuBackend: this.danmakuBackend,
        danmakuError: this.danmakuBackendError,
        rotationEnabled: this.rotationEnabled, rotationGeneration: this.rotationGeneration,
        rotationTransition: this.rotationTransition, playbackRateLabel: this.playbackRateLabel
      };
      var marker = JSON.stringify(snapshot);
      if (marker === this.lastEmittedState) return;
      this.lastEmittedState = marker;
      this.$emit('player-state', snapshot);
    },

    startCanvasTimer() {
      if (this.canvasTimer) clearInterval(this.canvasTimer);
      if (CAPS.coordSpace !== 'logical' || !this.useCanvasPlayer || !this.canvasContext || !this.imageData) return;
      var self = this;
      // Frame bookkeeping must not invalidate the reactive component every frame.
      var lastFrameCount = -1;
      this.canvasTimer = setInterval(function () {
        if (!self.player || self.playerPageDestroyed || !self.player.getFrameCounter) return;
        try {
          var count = Number(self.player.getFrameCounter());
          if (count > 0 && count !== lastFrameCount) {
            if (lastFrameCount < 0) console.warn('[video-canvas] first frame ' + count + ' size=' + self.videoWidth + 'x' + self.videoHeight);
            lastFrameCount = count;
            self.canvasContext.putImageData(self.imageData, 0, 0);
          }
        } catch (e) {
          console.error('[video-canvas] draw failed: ' + String(e));
          clearInterval(self.canvasTimer); self.canvasTimer = null;
          self.showPlayError('视频画面绘制失败');
        }
      }, 33);
    },

    onScreenGesture(eventType) {
      if (this.showEndScreen) return;
      var source = String(eventType || 'tap');
      this.recordVideoPipeline('gesture', 'input_' + source, 0);
      if (!this.gesturePrimaryEventType) this.gesturePrimaryEventType = source;
      if (source !== this.gesturePrimaryEventType) return;
      var now = Date.now();
      if (now - this.lastGestureEventAt < 80) return;
      this.lastGestureEventAt = now;
      if (this.lastGestureAt && now - this.lastGestureAt <= 300) {
        this.lastGestureAt = 0;
        if (this.gestureTimer) { clearTimeout(this.gestureTimer); this.gestureTimer = null; }
        this.togglePlay();
        return;
      }
      this.lastGestureAt = now;
      var self = this;
      if (this.gestureTimer) clearTimeout(this.gestureTimer);
      this.gestureTimer = setTimeout(function () {
        self.gestureTimer = null;
        self.lastGestureAt = 0;
        self.showControls = !self.showControls;
        if (self.showControls) self.scheduleHideControls();
      }, 280);
    },

    onOwnedScreenGesture(eventType) {
      if (this.embeddedMode) return;
      this._lastDomGestureAt = Date.now();
      this.onScreenGesture(eventType);
    },

    beginEmbeddedScroll() {
      if (!this.embeddedMode || this.isFullscreen || this.isPlaying) return;
      this.embeddedScrollActive = true;
      this.stopNativeHoleTouchObserver();
      this.clearNativeDanmaku();
    },

    applyEmbeddedViewport(options) {
      options = options || {};
      if (!this.embeddedMode || this.isFullscreen || !this.player) return false;
      var expectedGeneration = Number(this.embeddedSession && this.embeddedSession.generation) || 0;
      if (options.generation && Number(options.generation) !== expectedGeneration) return false;
      var r = this.inlineRect || {};
      this.videoTop = Number(r.top) || 0;
      this.videoLeft = Number(r.left) || 0;
      this.videoWidth = Math.max(1, Math.round(Number(r.width) || 300));
      this.videoHeight = Math.max(1, Math.round(Number(r.height) || 169));
      this.calculateNativeVideoRect();
      var visible = this.videoTop + this.videoHeight > 0 && this.videoTop < this.uiScreenHeight && this.videoLeft + this.videoWidth > 0 && this.videoLeft < this.uiScreenWidth;
      var target = CAPS.coordSpace === 'logical'
        ? this.cviNativeLogicalRect({ left: this.videoLeft, top: this.videoTop, width: this.videoWidth, height: this.videoHeight })
        : { x: this.nativeVideoX, y: this.nativeVideoY, width: this.nativeVideoWidth, height: this.nativeVideoHeight };
      var nativeScreenWidth = CAPS.coordSpace === 'logical' ? this.screenWidth : (this.screenRotation === 90 || this.screenRotation === 270 ? this.screenHeight + this.screenYOffset * 2 : this.screenWidth + this.screenXOffset * 2);
      var nativeScreenHeight = CAPS.coordSpace === 'logical' ? this.screenHeight : (this.screenRotation === 90 || this.screenRotation === 270 ? this.screenWidth + this.screenXOffset * 2 : this.screenHeight + this.screenYOffset * 2);
      var clipLeft = Math.max(0, target.x);
      var clipTop = Math.max(0, target.y);
      var clipRight = Math.min(nativeScreenWidth, target.x + target.width);
      var clipBottom = Math.min(nativeScreenHeight, target.y + target.height);
      var clip = { x: clipLeft, y: clipTop, width: Math.max(0, clipRight - clipLeft), height: Math.max(0, clipBottom - clipTop) };
      visible = visible && clip.width > 0 && clip.height > 0;
      var ok = false;
      try {
        if (typeof this.player.setRenderViewport === 'function') {
          ok = !!this.player.setRenderViewport({ generation: expectedGeneration, targetRect: target, clipRect: clip, visible: visible });
        } else if (visible && typeof this.player.setRenderRect === 'function') {
          ok = !!this.player.setRenderRect(target.x, target.y, target.width, target.height);
        }
      } catch (e) { ok = false; }
      if (options.final) {
        this.embeddedScrollActive = false;
        if (ok) {
          this.updateRenderGeometry(null);
          this.refreshRenderGeometry();
          if (visible) {
            this.startNativeHoleTouchObserver();
            if (this.danmakuOn) this.configureNativeDanmaku(this.renderGeometry, true);
          }
        } else {
          this.applyEmbeddedRenderRect();
        }
      }
      return ok;
    },

    applyEmbeddedRenderRect() {
      if (!this.embeddedMode || !this.player) return;
      this.calculateLayout();
      var cviRenderRect = CAPS.coordSpace === 'logical' ? this.cviNativeLogicalRect({ left: this.videoLeft, top: this.videoTop, width: this.videoWidth, height: this.videoHeight }) : null;
      var x = cviRenderRect ? cviRenderRect.x : this.nativeVideoX;
      var y = cviRenderRect ? cviRenderRect.y : this.nativeVideoY;
      var w = cviRenderRect ? cviRenderRect.width : this.nativeVideoWidth;
      var h = cviRenderRect ? cviRenderRect.height : this.nativeVideoHeight;
      var ok = false;
      try { if (typeof this.player.setRenderRect === 'function') ok = !!this.player.setRenderRect(x, y, w, h); } catch (e) {}
      if (ok) {
        if (this.renderRectRetryTimer) clearTimeout(this.renderRectRetryTimer);
        this.renderRectRetryTimer = null;
        this.renderRectRetryCount = 0;
        this.refreshRenderGeometry();
        this.startNativeHoleTouchObserver();
        // A successful GstVideoOverlay rectangle update does not restart the
        // pipeline.  Never resurrect a stale loading layer after first frame.
        if (this.hasReceivedFrame) {
          this.loading = false;
          if (this.loadingTimeoutTimer) clearTimeout(this.loadingTimeoutTimer);
          this.loadingTimeoutTimer = null;
        }
      }
      if (ok) {
        this.recordVideoPipeline('layout', this.isFullscreen ? 'fullscreen' : 'inline', 0);
      } else if (this.renderRectRetryCount < 3) {
        this.renderRectRetryCount++;
        this.recordVideoPipeline('layout', 'rect_retry', 0);
        if (this.renderRectRetryTimer) clearTimeout(this.renderRectRetryTimer);
        var self = this;
        var retryGeneration = this.playerRestartGeneration;
        this.renderRectRetryTimer = setTimeout(function () {
          self.renderRectRetryTimer = null;
          if (!self.player || self.playerPageDestroyed || retryGeneration !== self.playerRestartGeneration) return;
          self.applyEmbeddedRenderRect();
        }, 40 * this.renderRectRetryCount);
      } else {
        this.renderRectRetryCount = 0;
        this.recordVideoPipeline('layout', 'rect_fallback', 0);
        this.restartPlayerWithState(this.currentDisplayTime, this.isPlaying);
      }
      this.emitPlayerState(this.isPlaying ? 'playing' : 'paused');
    },

    enterFullscreen() {
      if (!this.embeddedMode || this.isFullscreen) return;
      this.isFullscreen = true;
      this.showControls = true;
      var self = this;
      this.$nextTick(function () { self.applyEmbeddedRenderRect(); self.scheduleHideControls(); });
    },

    exitFullscreen() {
      if (!this.embeddedMode || !this.isFullscreen) return;
      this.isFullscreen = false;
      this.showControls = true;
      var self = this;
      this.$nextTick(function () { self.applyEmbeddedRenderRect(); self.scheduleHideControls(); });
    },

    goBack() {
      if (this.embeddedMode && this.isFullscreen) { this.exitFullscreen(); return; }
      if (this.embeddedMode) { this.$emit('embedded-close'); return; }
      this.cleanup();
      if (this.$page && this.$page.finish) this.$page.finish();
      else if (this.$router) this.$router.back();
    },

    toggleNightMode() { this.isDarkMode = !this.isDarkMode; },
    toggleLoop() { this.isLooping = !this.isLooping; },
    setDanmakuMode(mode) {
      var normalized = this.normalizeDanmakuMode(mode);
      if (this.danmakuBackend === 'unsupported' && normalized !== 'off') return;
      this.activeDanmakuMode = normalized;
      this.danmakuOn = normalized !== 'off';
      var oldWidth = Number(this.danmakuAreaWidth) || 0;
      var oldTracks = Number(this.danmakuTrackCount) || 0;
      if (!this.danmakuOn) {
        this.activeDanmakus = [];
        this.clearNativeDanmaku();
      } else {
        this.updateRenderGeometry(null, oldWidth, oldTracks);
        this.seekDanmakuTo(Number(this.currentDisplayTime) || Number(this.currentTime) || 0);
        this.configureNativeDanmaku(this.renderGeometry, true);
      }
      this.recordDanmakuState('toggle', normalized);
      this.lastEmittedState = '';
      this.emitPlayerState(this.isPlaying ? 'playing' : 'paused');
    },
    toggleDanmaku() {
      var next = this.activeDanmakuMode === 'off' ? 'half' : (this.activeDanmakuMode === 'half' ? 'full' : 'off');
      this.setDanmakuMode(next);
    },

    togglePagePicker() {
      this.showPagePicker = !this.showPagePicker;
      if (this.showPagePicker) this.scheduleHideControls();
    },

    switchToPage(idx) {
      if (idx === this.currentPageIndex) { this.showPagePicker = false; return; }
      if (idx < 0 || idx >= this.videoPages.length) return;

      var targetPage = this.videoPages[idx];
      if (!targetPage) { this.showPagePicker = false; return; }
      this.showPagePicker = false;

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
      this.totalDuration = Math.max(1, (Number(targetPage.duration) || 0) * 1000);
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
        if (self.playerPageDestroyed) return;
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
          if (self.playerPageDestroyed || self.danmakuCid !== cid) return;
          var xml = '';
          try { xml = self.bridgeFetchText(res); } catch (e) {}
          var list = self.parseDanmakuXml(xml);
          if (list.length > 0) {
            list.sort(function (a, b) { return a.time - b.time; });
            self.danmakuList = list;
          }
          self.resetDanmakuState();
          self.recordDanmakuState('page_fetch', list.length > 0 ? 'loaded' : 'empty');
        }).catch(function () {
          self.resetDanmakuState();
          self.recordDanmakuState('page_fetch', 'network_error');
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
      this.emitPlayerState(this.isPlaying ? 'playing' : 'paused');
    },

    pauseForGesture() {
      if (!this.player || !this.isPlaying) return false;
      try { this.player.pause(); } catch (e) { return false; }
      this.isPlaying = false;
      this.emitPlayerState('paused');
      return true;
    },

    resumeAfterGesture() {
      if (!this.player || this.isPlaying) return false;
      try { this.player.resume(); } catch (e) { return false; }
      this.isPlaying = true;
      this.emitPlayerState('playing');
      return true;
    },

    jump(sec) {
      if (!this.player) return;
      if (this.showEndScreen) { this.replayVideo(); return; }
      var base = (this.isSeeking || this.isDragging) ? this.dragTime : this.currentTime;
      var target = base + sec * 1000;
      if (target < 0) target = 0; if (target > this.totalDuration) target = this.totalDuration;
      this.performSeek(target);
    },

    getEventValue(e) {
      if (typeof e === 'number') return e;
      if (e && typeof e.value === 'number') return e.value;
      if (e && e.detail && typeof e.detail.value === 'number') return e.detail.value;
      return -1;
    },

    onSeekChanging(e) {
      var val = this.getEventValue(e); if (val < 0) return;
      if (!this.isDragging) this.seekResumeAfterDrag = !!this.isPlaying;
      this.isDragging = true; this.isSeeking = true;
      if (this.hideTimer) clearTimeout(this.hideTimer); this.dragTime = val;
    },

    onSeekChange(e) {
      var val = this.getEventValue(e);
      if (val < 0) { this.isDragging = false; this.isSeeking = false; this.seekResumeAfterDrag = null; return; }
      var resumeAfterSeek = this.seekResumeAfterDrag === null ? !!this.isPlaying : !!this.seekResumeAfterDrag;
      this.seekResumeAfterDrag = null;
      this.performSeek(val, { resumeAfterSeek: resumeAfterSeek });
    },

    performSeek(targetMs, options) {
      if (targetMs < 0) targetMs = 0;
      if (targetMs > this.totalDuration) targetMs = this.totalDuration;
      var resumeAfterSeek = options && typeof options.resumeAfterSeek !== 'undefined'
        ? !!options.resumeAfterSeek : !!this.isPlaying;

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

      if (this.seekDebounceTimer) clearTimeout(this.seekDebounceTimer);
      if (this.seekResumeTimer) clearTimeout(this.seekResumeTimer);
      if (this.seekResetTimer) clearTimeout(this.seekResetTimer);

      var capturedTarget = targetMs;
      var self = this;

      this.seekDebounceTimer = setTimeout(function() {
        if (!self.player) return;
        self.seekInFlight = true;
        var seekOk = false;
        try { seekOk = self.player.seek(capturedTarget) !== false; } catch(e) { seekOk = false; }
        if (!seekOk) {
          try {
            var actualInfo = self.player.getInfo && self.player.getInfo();
            if (actualInfo && Number(actualInfo.position) >= 0) {
              self.currentTime = Number(actualInfo.position);
              self.dragTime = self.currentTime;
            }
            if (resumeAfterSeek) self.player.resume();
            else self.player.pause();
          } catch (e2) {}
          self.isPlaying = resumeAfterSeek;
          self.seekInFlight = false;
          self.isSeeking = false;
          self.emitPlayerState(self.isPlaying ? 'playing' : 'paused');
          self.$emit('seek-result', { ok: false, target: capturedTarget, resumed: resumeAfterSeek });
          return;
        }
        self.seekResumeTimer = setTimeout(function() {
          if (!self.player) return;
          try {
            if (resumeAfterSeek) self.player.resume();
            else self.player.pause();
          } catch(e) {}
          self.isPlaying = resumeAfterSeek;
          self.seekInFlight = false;
          self.isSeeking = false;
          self.emitPlayerState(self.isPlaying ? 'playing' : 'paused');
          self.$emit('seek-result', { ok: true, target: capturedTarget, resumed: resumeAfterSeek });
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
    configureNativeDanmaku(geometry, force) {
      if (!this.embeddedMode || !this.player || typeof this.player.configureDanmakuOverlay !== 'function') { this.danmakuBackend = 'dom'; return false; }
      var g = geometry || this.renderGeometry;
      if (!g || !g.logicalVisible || !this.danmakuOn || this.activeDanmakuMode === 'off') return false;
      var viewport = this.danmakuViewport || this.calculateDanmakuViewport(g);
      var generation = Number(g.geometryGeneration) || 0;
      if (!force && this.danmakuBackend === 'drm_overlay' && this.danmakuBackendGeneration === generation) return true;
      var result = null;
      try {
        var nativeVisible = this.uiToScreenLogicalRect(g.logicalVisible, false);
        var nativeViewport = this.uiToScreenLogicalRect(viewport.global, false);
        result = this.player.configureDanmakuOverlay({ generation: generation, enabled: true, screenWidth: Number(this.screenWidth) || 960, screenHeight: Number(this.screenHeight) || 266, rotation: Number(this.screenRotation) || 0, logicalVisible: { left: nativeVisible.x, top: nativeVisible.y, width: nativeVisible.width, height: nativeVisible.height }, logicalViewport: { left: nativeViewport.x, top: nativeViewport.y, width: nativeViewport.width, height: nativeViewport.height } });
      } catch (e) { result = null; }
      if (result && result.ok && result.backend === 'drm_overlay') {
        this.danmakuBackend = 'drm_overlay'; this.danmakuBackendError = ''; this.danmakuBackendGeneration = generation;
        this.recordDanmakuState('backend', 'ready'); return true;
      }
      // S6 has no spare DRM overlay plane, but its framebuffer video path can
      // still use the Falcon DOM layer once UI and framebuffer coordinates are
      // scaled consistently.  Keep "unsupported" only for non-CVI backends
      // where neither overlay nor the S6 DOM compatibility path is available.
      this.danmakuBackend = result && result.backend === 'unsupported' && CAPS.coordSpace !== 'logical' ? 'unsupported' : 'dom';
      this.danmakuBackendError = result && result.error ? String(result.error).slice(0, 32) : 'overlay_init';
      this.danmakuBackendGeneration = generation; this.recordDanmakuState('backend', 'fallback'); return false;
    },
    nativeDanmakuColor(value) {
      var text = String(value || '#ffffff').replace('#', '');
      if (text.length === 3) text = text.charAt(0)+text.charAt(0)+text.charAt(1)+text.charAt(1)+text.charAt(2)+text.charAt(2);
      var rgb = parseInt(text, 16); if (!isFinite(rgb)) rgb = 0xffffff;
      return 0xff000000 + (rgb & 0xffffff);
    },
    renderNativeDanmaku(force) {
      if (this.danmakuBackend !== 'drm_overlay' || !this.player || typeof this.player.renderDanmakuFrame !== 'function') return;
      var now = Date.now(); if (!force && now - this.danmakuLastFrameAt < 32) { this.danmakuDroppedFrames++; return; }
      this.danmakuLastFrameAt = now;
      var geometry = this.renderGeometry; if (!geometry || !geometry.logicalVisible) return;
      var viewport = this.danmakuViewport || this.calculateDanmakuViewport(geometry);
      var ox = Number(viewport.global.left) || 0, oy = Number(viewport.global.top) || 0;
      var sx = Math.max(0.01, Number(this.screenWidth) || 960) / Math.max(1, Number(this.uiScreenWidth) || Number(this.screenWidth) || 960);
      var sy = Math.max(0.01, Number(this.screenHeight) || 266) / Math.max(1, Number(this.uiScreenHeight) || Number(this.screenHeight) || 266);
      var fontScale = Math.max(0.5, Math.min(2, (sx + sy) / 2));
      var items = [];
      for (var i = 0; i < this.activeDanmakus.length && items.length < 48; i++) {
        var dm = this.activeDanmakus[i]; if (!dm || !dm.text) continue;
        items.push({ id: Number(dm._id) || 0, text: String(dm.text).slice(0, 160), color: this.nativeDanmakuColor(dm.color), fontSize: Math.max(9, Math.round((Number(dm._fontSize) || 16) * fontScale)), opacity: Number(dm._opacity), left: (ox + Number(dm._left || 0)) * sx, top: (oy + Number(dm._top || 0)) * sy });
      }
      try { if (!this.player.renderDanmakuFrame({ generation: this.danmakuBackendGeneration, items: items })) this.danmakuDroppedFrames++; } catch (e) { this.danmakuDroppedFrames++; }
    },
    clearNativeDanmaku() {
      if (this.player && typeof this.player.clearDanmakuOverlay === 'function') { try { this.player.clearDanmakuOverlay(); } catch (e) {} }
    },
    startDanmakuEngine() {
      if (this.danmakuList.length === 0) return; this.resetDanmakuState();
      var self = this; if (this.danmakuTimer) clearInterval(this.danmakuTimer);
      this.danmakuTimer = setInterval(function() { self.tickDanmaku(); }, 33);
    },
    resetDanmakuState() { this.danmakuNextIdx = 0; this.activeDanmakus = []; this.initTracks(); },
    ensureDanmakuTracks() {
      var count = Math.max(1, Math.floor(Number(this.danmakuTrackCount) || 1));
      this.danmakuTrackCount = count;
      if (!Array.isArray(this.danmakuTracks)) this.danmakuTracks = [];
      while (this.danmakuTracks.length < count) this.danmakuTracks.push({ lastRight: -9999, lastSpeed: 0 });
      if (this.danmakuTracks.length > count) this.danmakuTracks = this.danmakuTracks.slice(0, count);
      var safe = [];
      for (var i = 0; i < this.activeDanmakus.length; i++) {
        var dm = this.activeDanmakus[i];
        var trackIndex = Number(dm && dm._trackIdx);
        if (!dm || trackIndex !== Math.floor(trackIndex) || trackIndex < 0 || trackIndex >= count) continue;
        dm._trackIdx = trackIndex;
        dm._top = this.danmakuTopMargin + trackIndex * this.danmakuTrackHeight;
        safe.push(dm);
      }
      this.activeDanmakus = safe;
      return this.danmakuTracks;
    },
    initTracks() { this.danmakuTracks = []; this.ensureDanmakuTracks(); },
    seekDanmakuTo(timeMs) {
      this.activeDanmakus = []; this.initTracks();
      var timeSec = timeMs / 1000; var lo = 0, hi = this.danmakuList.length;
      while (lo < hi) { var mid = (lo + hi) >> 1; if (this.danmakuList[mid].time < timeSec) lo = mid + 1; else hi = mid; }
      this.danmakuNextIdx = lo;
    },
    measureText(text) { var w = 0; for (var i = 0; i < text.length; i++) w += (text.charCodeAt(i) > 0x7F) ? this.danmakuCharWidth : (this.danmakuCharWidth * 0.55); return Math.ceil(w); },
    findScrollTrack(tw, sp) { var tracks = this.ensureDanmakuTracks(); var aW = this.danmakuAreaWidth; for (var i = 0; i < this.danmakuTrackCount; i++) { if (tracks[i] && tracks[i].lastRight <= aW - this.danmakuGap) return i; } return -1; },
    findFixedTrack(fromTop) {
      this.ensureDanmakuTracks();
      var used = {}; for (var i = 0; i < this.activeDanmakus.length; i++) { var d = this.activeDanmakus[i]; if (d._mode === 4 || d._mode === 5) used[d._trackIdx] = true; }
      for (var j = 0; j < this.danmakuTrackCount; j++) { var idx = fromTop ? j : (this.danmakuTrackCount - 1 - j); if (!used[idx]) return idx; } return -1;
    },
    tickDanmaku() {
      if (!this.danmakuOn || !this.isPlaying || this.showEndScreen) return;
      var timeSec = this.currentTime / 1000; var spawned = 0;
      var spawnLimit = CAPS.coordSpace === 'logical' ? 2 : 4;
      while (this.danmakuNextIdx < this.danmakuList.length && spawned < spawnLimit) {
        var dm = this.danmakuList[this.danmakuNextIdx];
        if (dm.time > timeSec + 0.3) break; if (dm.time < timeSec - 0.8) { this.danmakuNextIdx++; continue; }
        this.spawnDanmaku(dm); this.danmakuNextIdx++; spawned++;
      }
      var alive = [];
      for (var i = 0; i < this.activeDanmakus.length; i++) {
        var d = this.activeDanmakus[i];
        if (d._mode === 1 || d._mode === 6) { d._left -= d._speed; if (d._left < -(d._textWidth + 10)) continue; }
        else { d._lifeMs += 33; if (d._lifeMs > 4000) continue; if (d._lifeMs > 3200) d._opacity = Math.max(0, 1.0 - (d._lifeMs - 3200) / 800); }
        alive.push(d);
      }
      this.activeDanmakus = alive; this.updateTrackPositions();
      this.renderNativeDanmaku(false);
    },
    updateTrackPositions() {
      var tracks = this.ensureDanmakuTracks();
      for (var i = 0; i < this.danmakuTrackCount; i++) { tracks[i].lastRight = -9999; tracks[i].lastSpeed = 0; }
      for (var j = 0; j < this.activeDanmakus.length; j++) {
        var d = this.activeDanmakus[j]; if (d._mode !== 1 && d._mode !== 6) continue;
        var ti = d._trackIdx; if (ti < 0 || ti >= this.danmakuTrackCount) continue;
        var right = d._left + d._textWidth;
        if (tracks[ti] && right > tracks[ti].lastRight) { tracks[ti].lastRight = right; tracks[ti].lastSpeed = d._speed; }
      }
    },
    spawnDanmaku(dm) {
      var activeLimit = Math.max(2, Number(this.danmakuTrackCount) + (this.isFullscreen ? 2 : 0));
      if (CAPS.coordSpace === 'logical' && this.danmakuBackend === 'dom' && this.activeDanmakus.length >= activeLimit) return;
      var tracks = this.ensureDanmakuTracks();
      var mode = dm.mode || 1; var text = dm.text; var tw = this.measureText(text);
      var aW = this.danmakuAreaWidth; var sp = this.danmakuSpeed + (tw > 200 ? 0.3 : 0); var ti = -1;
      if (mode === 4 || mode === 5) ti = this.findFixedTrack(mode === 5); else ti = this.findScrollTrack(tw, sp);
      if (ti < 0) return; this.danmakuIdCounter++;
      var entry = { _id: this.danmakuIdCounter, text: text, color: dm.color || '#ffffff', _fontSize: this.danmakuFontSize, _mode: mode, _speed: sp, _textWidth: tw, _trackIdx: ti, _top: this.danmakuTopMargin + ti * this.danmakuTrackHeight, _left: (mode === 4 || mode === 5) ? Math.max(0, Math.floor((aW - tw) / 2)) : aW + 5, _opacity: 1, _lifeMs: 0 };
      if (mode === 1 || mode === 6) {
        if (!tracks[ti]) return;
        tracks[ti].lastRight = aW + 5 + tw; tracks[ti].lastSpeed = sp;
      }
      this.activeDanmakus.push(entry);
      if (this.activeDanmakus.length === 1) this.recordDanmakuState('render', 'first_spawn');
    },

    cleanup() {
      this.playerPageDestroyed = true;
      this.playerRestartGeneration++;
      this.videoValidationGeneration++;
      if (this.startTimer) clearTimeout(this.startTimer);
      if (this.canvasTimer) clearInterval(this.canvasTimer);
      this.clearNativeDanmaku();
      this.stopNativeHoleTouchObserver();
      if (this.updateTimer) clearInterval(this.updateTimer);
      if (this.hideTimer) clearTimeout(this.hideTimer);
      if (this.seekResetTimer) clearTimeout(this.seekResetTimer);
      if (this.seekResumeTimer) clearTimeout(this.seekResumeTimer);
      if (this.seekDebounceTimer) clearTimeout(this.seekDebounceTimer);
      if (this.loadingTimeoutTimer) clearTimeout(this.loadingTimeoutTimer);  // ★ 新增
      if (this.renderRectRetryTimer) clearTimeout(this.renderRectRetryTimer);
      if (this.gestureTimer) clearTimeout(this.gestureTimer);
      if (this.danmakuTimer) clearInterval(this.danmakuTimer);
      if (this.player) { try { this.player.stop(); } catch(e) {} }
      this.player = null;
      this.canvasContext = null;
      this.imageData = null;
    }
  },

  onShow() { if (this.useSystemVideoPlayer && this.systemPlayerLaunched && this.systemPlayerHiddenOnce) this.goBack(); },
  onHide() { if (this.useSystemVideoPlayer && this.systemPlayerLaunched) this.systemPlayerHiddenOnce = true; }
};
</script>

<style scoped>
.page { position: absolute; top: 0; left: 0; right: 0; bottom: 0; background-color: #000000; }
.page-embedded { position: fixed; top: 0; left: 0; z-index: 10015; }
.page-embedded-full { position: fixed; top: 0; left: 0; right: auto; bottom: auto; z-index: 30000; background-color: #000000; }
.video-hole { position: absolute; top: 0; left: 0; right: 0; bottom: 0; z-index: 1; }
.video-canvas { position: absolute; top: 0; left: 0; z-index: 5; background-color: #000000; }

.danmaku-layer { position: absolute; top: 0; left: 0; right: 0; bottom: 0; z-index: 4; overflow: hidden; }
.danmaku-item { position: absolute; font-weight: bold; lines: 1; text-overflow: clip; }
.danmaku-badge { position: absolute; top: 8px; right: 12px; background-color: rgba(0,0,0,0.5); border-radius: 8px; padding: 2px 8px; z-index: 8; }
.danmaku-badge-txt { color: #FF6699; font-size: 11px; }
.inline-fullscreen-btn { width: 44px; height: 30px; border-radius: 8px; background-color: rgba(0,0,0,0.55); justify-content: center; align-items: center; margin-left: 4px; }
.inline-fullscreen-icon { position: relative; width: 19px; height: 15px; }
.inline-fullscreen-corner { position: absolute; width: 7px; height: 6px; border-color: #ffffff; }
.inline-fullscreen-tl { top: 0; left: 0; border-top-width: 2px; border-left-width: 2px; }
.inline-fullscreen-tr { top: 0; right: 0; border-top-width: 2px; border-right-width: 2px; }
.inline-fullscreen-bl { bottom: 0; left: 0; border-bottom-width: 2px; border-left-width: 2px; }
.inline-fullscreen-br { bottom: 0; right: 0; border-bottom-width: 2px; border-right-width: 2px; }
.inline-end-screen { position: absolute; top: 0; left: 0; right: 0; bottom: 0; z-index: 21; background-color: rgba(0,0,0,0.62); justify-content: center; align-items: center; }
.inline-replay-icon { width: 34px; height: 34px; margin-bottom: 4px; }
.inline-replay-text { color: #ffffff; font-size: 12px; }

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
  margin-right: 8px;
}

/* ★ 横版卡片 */
.end-card {
  flex-direction: row;
  align-items: center;
  margin-bottom: 8px;
  height: 45%; /* 防止10px间距导致超过显示区域 */
}
.end-cover {
  width: 150px;
  height: 100%;
  border-radius: 4px;
  background-color: rgba(255,255,255,0.06);
  flex-shrink: 0;
}
.end-cover-placeholder { justify-content: center; align-items: center; }
.end-cover-placeholder-txt { color: rgba(255,255,255,0.35); font-size: 12px; }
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

.dark-overlay { position: absolute; top: 0; left: 0; width: 100%; height: 100%; background-color: rgba(0,0,0,0.5); z-index: 5; }
.loading-mask { position: absolute; top: 0; left: 0; right: 0; bottom: 0; justify-content: center; align-items: center; z-index: 100; }
.loading-content { width: 120px; height: 90px; background-color: rgba(0,0,0,0.8); border-radius: 8px; justify-content: center; align-items: center; }
@keyframes spin {
  from { transform: rotate(0deg); }
  to { transform: rotate(360deg); }
}
.loading-spinner { width: 24px; height: 24px; border-width: 3px; border-style: solid; border-color: #ffffff; border-top-color: transparent; border-radius: 12px; animation: spin 0.8s linear infinite; }
.loading-text { color: #ffffff; font-size: 14px; margin-top: 8px; }
.error-mask { position: absolute; top: 0; left: 0; right: 0; bottom: 0; justify-content: center; align-items: center; background-color: rgba(0,0,0,0.55); z-index: 120; padding-left: 18px; padding-right: 18px; }
.error-content { width: 100%; height: 75%; background-color: rgba(0,0,0,0.92); border-radius: 12px; padding: 14px; }
.error-title { color: #ffffff; font-size: 15px; font-weight: 600; margin-bottom: 8px; }
.error-scroller { flex: 1; width: 100%; }
.error-text { color: rgba(255,255,255,0.85); font-size: 11px; line-height: 16px; lines: 0; font-family: monospace; }
.error-actions { height: 44px; flex-direction: row; justify-content: flex-end; align-items: center; margin-top: 8px; }
.error-btn-wrap { min-width: 84px; height: 36px; justify-content: center; align-items: center; padding-left: 10px; padding-right: 10px; margin-left: 8px; border-radius: 8px; background-color: rgba(255,255,255,0.06); }
.error-btn { color: #FF6699; font-size: 14px; padding-left: 14px; padding-right: 14px; }

.page-picker-mask { position: absolute; top: 0; left: 0; right: 0; bottom: 0; justify-content: center; align-items: center; background-color: rgba(0,0,0,0.6); z-index: 115; padding-left: 20px; padding-right: 20px; }
.page-picker-content { width: 100%; max-height: 70%; background-color: rgba(0,0,0,0.95); border-radius: 12px; padding: 16px; }
.page-picker-title { color: #ffffff; font-size: 16px; font-weight: 600; margin-bottom: 12px; text-align: center; }
.page-picker-scroller { flex: 1; width: 100%; max-height: 400px; }
.page-picker-item { width: 100%; padding: 12px; margin-bottom: 8px; background-color: rgba(255,255,255,0.1); border-radius: 8px; }
.page-picker-item-active { width: 100%; padding: 12px; margin-bottom: 8px; background-color: rgba(255,102,153,0.3); border-radius: 8px; }
.page-picker-item-text { color: #ffffff; font-size: 14px; lines: 1; text-overflow: ellipsis; }
.page-picker-close { width: 100%; height: 44px; justify-content: center; align-items: center; margin-top: 12px; }
.page-picker-close-text { color: #FF6699; font-size: 15px; font-weight: 500; }

.top-bar { position: absolute; top: 0; left: 0; right: 0; height: 60px; background-image: linear-gradient(to bottom, rgba(0,0,0,0.8), rgba(0,0,0,0)); flex-direction: row; align-items: center; justify-content: space-between; padding-top: 5px; z-index: 10; }
.top-left { width: 40px; height: 60px; flex-direction: row; justify-content: flex-start; align-items: center; padding-left: 14px; flex-shrink: 0; }
.icon-wrapper { width: 30px; height: 30px; justify-content: center; align-items: center; }
.back-icon { width: 18px; height: 18px; }
.video-title { color: #ffffff; font-size: 15px; flex: 1; text-align: left; lines: 1; text-overflow: ellipsis; margin-left: 8px; margin-right: 8px; }
.top-right { flex-direction: row; align-items: center; height: 60px; padding-right: 18px; flex-shrink: 0; }
.jump-buttons { flex-direction: row; align-items: center; height: 60px; margin-right: 8px; }
.jump-btn { height: 60px; justify-content: center; align-items: center; background-color: transparent; margin-left: 4px; padding-left: 8px; padding-right: 8px; }
.jump-text { color: #ffffff; font-size: 12px; }
.action-btn { height: 60px; padding-left: 12px; padding-right: 12px; justify-content: center; align-items: center; }
.action-text { font-size: 14px; }
.bottom-bar { position: absolute; bottom: 0; left: 0; right: 0; height: 60px; background-image: linear-gradient(to top, rgba(0,0,0,0.8), rgba(0,0,0,0)); flex-direction: row; align-items: center; z-index: 10; padding-bottom: 10px; }
.play-btn { width: 55px; height: 50px; flex-direction: row; justify-content: flex-start; align-items: center; padding-left: 18px; margin-right: 0; }
.play-icon-img { width: 24px; height: 24px; }
.time-current { width: 42px; color: #dddddd; font-size: 12px; text-align: center; margin-left: 4px; margin-right: 8px; }
.time-total { width: 68px; color: #dddddd; font-size: 12px; text-align: center; margin-left: 4px; padding-right: 18px; }
.video-seekbar { flex: 1; height: 40px; }

/* ===== 左右控制栏（独立播放页） ===== */
.v-leftbar { position: absolute; left: 0; top: 0; bottom: 0; width: 52px; z-index: 20; flex-direction: column; justify-content: center; background-color: rgba(0,0,0,0.42); }
.v-left-btn { width: 52px; height: 52px; justify-content: center; align-items: center; margin-top: 12px; margin-bottom: 12px; }
.v-left-btn:active { background-color: rgba(255,255,255,0.16); border-radius: 8px; }
.v-rightbar { position: absolute; right: 0; top: 0; bottom: 0; width: 52px; z-index: 20; flex-direction: column; justify-content: center; background-color: rgba(0,0,0,0.42); }
.v-right-btn { width: 52px; height: 52px; justify-content: center; align-items: center; margin-top: 12px; margin-bottom: 12px; }
.v-right-btn:active { background-color: rgba(255,255,255,0.16); border-radius: 8px; }
.v-btn-txt { color: #ffffff; font-size: 12px; font-weight: 600; }
.v-btn-icon { width: 22px; height: 22px; }

/* ===== 播放器弹窗（时间跳转 / 开声确认） ===== */
.v-dialog-layer { position: fixed; top: 0; left: 0; right: 0; bottom: 0; z-index: 100; justify-content: center; align-items: center; background-color: rgba(0,0,0,0.55); }
.v-dialog-box { width: 300px; background-color: #1e2026; border-radius: 12px; padding: 18px 16px 16px 16px; align-items: center; border-width: 1px; border-color: rgba(255,255,255,0.08); }
.v-dialog-title { color: #ffffff; font-size: 15px; font-weight: 600; margin-bottom: 12px; }
.v-dialog-desc { color: #b9bbc2; font-size: 13px; margin-bottom: 12px; }
.v-dialog-hint { color: #777a83; font-size: 11px; margin-top: 8px; }
.v-time-row { flex-direction: row; align-items: center; }
.v-time-picker { width: 56px; height: 52px; border-radius: 8px; background-color: #2a2d34; justify-content: center; align-items: center; }
.v-time-picker:active { background-color: #363a44; }
.v-time-val { color: #ffffff; font-size: 20px; font-weight: 600; line-height: 24px; }
.v-time-unit { color: #8a8d96; font-size: 11px; margin-top: 2px; }
.v-time-sep { color: #8a8d96; font-size: 18px; margin-left: 8px; margin-right: 8px; }
.v-dialog-btns { flex-direction: row; margin-top: 16px; }
.v-dialog-btn { flex: 1; height: 38px; border-radius: 8px; justify-content: center; align-items: center; }
.v-dialog-btn-cancel { background-color: #33363e; margin-right: 8px; }
.v-dialog-btn-cancel:active { background-color: #3d414a; }
.v-dialog-btn-ok { background-color: #FF6699; margin-left: 8px; }
.v-dialog-btn-ok:active { background-color: #e0558a; }
.v-dialog-btn-txt { color: #ffffff; font-size: 13px; font-weight: 600; }

/* auto-added press states */
.end-card:active { opacity: 0.65; }
.end-txt-dim:active { opacity: 0.65; }
.end-txt-white:active { opacity: 0.65; }
.inline-end-screen:active { opacity: 0.65; }
.dark-overlay:active { opacity: 0.65; }
.error-mask:active { opacity: 0.65; }
.error-content:active { opacity: 0.65; }
.error-btn-wrap:active { opacity: 0.65; }
.page-picker-mask:active { opacity: 0.65; }
.page-picker-content:active { opacity: 0.65; }
.page-picker-close:active { opacity: 0.65; }
.v-leftbar:active { opacity: 0.65; }
.v-rightbar:active { opacity: 0.65; }
.v-dialog-layer:active { opacity: 0.65; }
.v-dialog-box:active { opacity: 0.65; }
.v-dialog-btn:active { opacity: 0.65; }
</style>

<template>
  <div class="page" :class="{ 'page-embedded': embeddedMode, 'page-embedded-full': embeddedMode && isFullscreen }" :style="playerPageStyle">
    <FalconVideoCanvasHost
      v-if="falconInternalHostVisible"
      :key="falconInternalHostToken"
      :generation="surfaceGeneration()"
      :host-token="falconInternalHostToken"
      :width="falconHostWidth"
      :height="falconHostHeight"
      :visible="true"
      @ready="onFalconHostReady"
      @first-frame="onFalconFirstFrame"
      @error="onFalconHostError"
      @surface-click="onFalconInternalClick"
      @surface-touch="onFalconInternalTouch"
    ></FalconVideoCanvasHost>
    <hole v-if="falconFallbackFullscreen && isFullscreen" class="video-hole"></hole>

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

    <div class="dark-overlay" :style="darkOverlayStyle" v-if="isDarkMode && (!embeddedMode || isFullscreen) && !showEndScreen && !errorPopup && !showPagePicker" @click="onOwnedScreenGesture('click')" @tap="onOwnedScreenGesture('tap')"></div>

    <div class="loading-mask" v-if="loading && !embeddedMode">
      <div class="loading-content">
        <div class="loading-spinner"></div>
        <text class="loading-text">加载中...</text>
      </div>
    </div>

    <div class="error-mask" v-if="errorPopup">
      <div class="error-content">
        <text class="error-title">系统播放器启动失败</text>
        <scroller class="error-scroller" show-scrollbar="true">
          <text class="error-text">{{ errorPopupText }}</text>
          <div style="height: 30px;"></div>
        </scroller>
        <div class="error-actions">
          <div class="error-btn-wrap" @click="copyErrorLog">
            <text class="error-btn">复制日志</text>
          </div>
          <div class="error-btn-wrap" @click="closeErrorPopup">
            <text class="error-btn">确定</text>
          </div>
        </div>
      </div>
    </div>

    <div class="page-picker-mask" v-if="showPagePicker" @click="togglePagePicker">
      <div class="page-picker-content">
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

    <div class="tap-area" :style="tapAreaStyle" v-if="!embeddedMode && falconSurfaceReady && surfaceInputBackend !== 'native' && !showEndScreen && !errorPopup && !showPagePicker" @click="onOwnedScreenGesture('click')" @tap="onOwnedScreenGesture('tap')" @touchstart="onFallbackSurfaceTouch('down', $event)" @touchmove="onFallbackSurfaceTouch('move', $event)" @touchend="onFallbackSurfaceTouch('up', $event)" @touchcancel="onFallbackSurfaceTouch('cancel', $event)"></div>

    <div class="top-bar" :style="topBarStyle" v-if="!embeddedMode && falconSurfaceReady && showControls && !showEndScreen && !errorPopup">
      <div class="top-left" @click="goBack">
        <div class="icon-wrapper">
          <image class="back-icon" :src="backIcon" resize="contain" />
        </div>
      </div>
      <text class="video-title" v-if="videoTitle && (!embeddedMode || isFullscreen)">{{ videoTitle }}</text>
      <div class="top-right" v-if="!embeddedMode || isFullscreen">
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

    <div class="danmaku-badge" v-if="!embeddedMode && !showControls && !showEndScreen && !errorPopup && danmakuOn && hasDanmaku">
      <text class="danmaku-badge-txt">弹 {{ danmakuCount }}</text>
    </div>

    <div class="bottom-bar" :style="bottomBarStyle" v-if="!embeddedMode && falconSurfaceReady && showControls && !showEndScreen && !errorPopup && !surfaceSuspended">
      <div class="play-btn" @click="togglePlay">
        <div class="icon-wrapper">
          <image class="play-icon-img" v-if="isPlaying" :src="playIconPlay" resize="contain" />
          <image class="play-icon-img" v-else :src="playIconPause" resize="contain" />
        </div>
      </div>
      <text class="time-current">{{ formatTime(currentDisplayTime) }}</text>
      <div v-if="isCviDevice" class="cvi-seekbar-shell" :style="videoSeekbarStyle">
        <div class="cvi-seekbar-track">
          <div class="cvi-seekbar-active" :style="cviSeekbarActiveStyle"></div>
          <div class="cvi-seekbar-handle" :style="cviSeekbarHandleStyle"></div>
        </div>
        <seekbar class="cvi-seekbar-input" :style="videoSeekbarInputStyle" :min="0" :max="totalDuration" :value="currentDisplayTime"
          active-color="rgba(255,255,255,0)" background-color="rgba(255,255,255,0)"
          :track-size="18" :handle-size="22" handle-color="rgba(255,255,255,0)"
          @changing="onSeekChanging" @change="onSeekChange" />
      </div>
      <seekbar v-else class="video-seekbar" :style="videoSeekbarStyle" :min="0" :max="totalDuration" :value="currentDisplayTime"
        active-color="#FF6699" background-color="rgba(255,255,255,0.3)"
        :track-size="4" :handle-size="18" handle-color="#ffffff"
        @changing="onSeekChanging" @change="onSeekChange" />
      <text class="time-total">{{ formatTime(totalDuration) }}</text>
    </div>
  </div>
</template>

<script>
import { isCvi, nativeTarget } from '@/res/version.js';
import { BILI_API_URL } from '@/res/base.js';
import { buildVideoGeometry, calculateSwipeSeek, swipeActivationThreshold } from '@/res/video_geometry.js';
import { createVideoSurfaceController } from '@/res/video_surface_controller.js';
import FalconVideoCanvasHost from './FalconVideoCanvasHost.vue';
import brightnessNative from 'brightness';
import * as volumeNative from 'volume';

function surfaceNativeManager(moduleValue, names) {
  var values = [moduleValue, moduleValue && moduleValue.default];
  for (var i = 0; i < names.length; i++) values.push(moduleValue && moduleValue[names[i]]);
  for (var j = 0; j < values.length; j++) {
    var value = values[j];
    if (!value) continue;
    if (typeof value === 'function') { try { return new value(); } catch (e) { try { return value(); } catch (e2) {} } }
    if (typeof value === 'object') return value;
  }
  return null;
}

function surfaceVolumePercent(value) {
  if (value === null || value === undefined || value === '') return null;
  if (typeof value === 'object') {
    var keys = ['volume', 'volumeValue', 'percent', 'value'];
    for (var i = 0; i < keys.length; i++) {
      if (value[keys[i]] !== undefined) return surfaceVolumePercent(value[keys[i]]);
    }
    return null;
  }
  var number = Math.round(Number(value));
  return isFinite(number) ? Math.max(0, Math.min(100, number)) : null;
}

export default {
  name: 'VideoSurface',
  components: { FalconVideoCanvasHost: FalconVideoCanvasHost },
  props: {
    session: { type: Object, default: null },
    mode: { type: String, default: 'inline' },
    rect: { type: Object, default: null },
    viewport: { type: Object, default: null },
    cover: { type: String, default: '' },
    danmaku: { type: Object, default: null },
    pages: { type: Array, default: function () { return []; } },
    related: { type: Array, default: function () { return []; } },
    extensionActions: { type: Array, default: function () { return []; } },
    embeddedSession: { type: Object, default: null },
    inlineRect: { type: Object, default: null },
    uiViewportWidth: { type: Number, default: 0 },
    uiViewportHeight: { type: Number, default: 0 },
    danmakuMode: { type: String, default: 'full' },
    // A hole nested below a scroller/modal does not punch through the page's
    // root render layer on X7.  Embedded hosts can therefore own the hole at
    // their page root while this component keeps the default for standalone
    // tools_video usage.
    renderHole: { type: Boolean, default: true }
  },
  data() {
    return {
      player: null, isPlaying: false, currentTime: 0, totalDuration: 1,
      surfaceController: null, surfaceCapabilities: {}, surfaceInputBackend: 'dom',
      surfaceOpened: false, surfaceSuspended: false, surfaceSnapshot: null,
      falconInternalHostVisible: false,
      falconSurfaceReady: false,
      falconFirstFrame: false,
      falconPlaybackStarted: false,
      falconSurfaceError: '',
      falconHostNonce: 1,
      falconExternalHostToken: '',
      falconFallbackFullscreen: false,
      falconHostTransition: false,
      falconHandoffTimer: null,
      s6ConfiguredHostToken: '',
      s6RestartAwaitingPipeline: false,
      surfacePointer: null, surfaceBrightnessManager: null, surfaceVolumeManager: null,
      surfaceVolumeSignal: null, surfaceVolumeSignalHandler: null,
      surfaceBrightnessValue: 50, surfaceVolumeValue: 50,
      loading: true, showControls: true, isDarkMode: false, isLooping: false,
      isDragging: false, isSeeking: false, dragTime: 0,
      videoPath: '', playVideoPath: '', videoTitle: '',
      updateTimer: null, hideTimer: null, seekResetTimer: null,
      lastCheckTime: -1, stallCount: 0,
      lastSeekAt: 0, lastSeekTarget: 0, seekResumeTimer: null,
      seekResumeAfterDrag: null,
      playIconPlay: require('../../res/svg/zt.png'),
      playIconPause: require('../../res/svg/bf.png'),
      backIcon: require('../../res/svg/back.png'),
      $page: {},
      screenWidth: 960, screenHeight: 266,
      screenRotation: 0, screenVideoRotation: 0,
      screenPhysicalWidth: 480, screenPhysicalHeight: 960, screenPlatform: 'unknown',
      screenXOffset: 0, screenYOffset: 0,
      touchRotation: 0, touchOffsetX: 0, touchOffsetY: 0, touchDevice: '',
      videoTop: 50, videoLeft: 0, videoWidth: 960, videoHeight: 166,
      nativeVideoX: 0, nativeVideoY: 0, nativeVideoWidth: 266, nativeVideoHeight: 960,
      renderGeometry: null, renderGeometryGeneration: 0, renderGeometryKey: '',
      danmakuOffsetLeft: 0, danmakuOffsetTop: 0,
      topBarPadding: 20, bottomBarPadding: 20,
      isP5Mode: false, useSystemVideoPlayer: false,
      systemPlayerLaunched: false, systemPlayerHiddenOnce: false,
      isBiliMode: false,
      danmakuOn: true, danmakuList: [], activeDanmakus: [],
      danmakuTimer: null, danmakuNextIdx: 0, danmakuIdCounter: 0,
      danmakuTrackCount: 6, danmakuTracks: [],
      danmakuSpeed: 1.8, danmakuFontSize: 16, danmakuCharWidth: 12,
      danmakuTrackHeight: 22, danmakuTopMargin: 6,
      danmakuAreaWidth: 960, danmakuAreaHeight: 120, danmakuGap: 40,
      danmakuViewport: null,
      activeDanmakuMode: 'full',
      danmakuLogKey: '', danmakuBackend: 'dom', danmakuBackendError: '',
      danmakuBackendGeneration: -1, danmakuLastFrameAt: 0, danmakuDroppedFrames: 0,
      relatedVideos: [], showEndScreen: false, videoEnded: false,
      relatedCoverFailures: {},
      seekDebounceTimer: null,
      seekInFlight: false,
      positionZeroCount: 0,
      errorPopup: false,
      errorPopupText: '',
      rotationEnabled: false,
      rotationGeneration: 0,
      rotationTransition: false,
      rotationRollbackAttempted: false,
      rotationPreviousEnabled: false,
      rotationTargetMs: 0,
      rotationResumeAfterRestart: true,
      playbackRates: [1.0, 1.5, 2.0, 3.0, 5.0, 0.5],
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
      falconNativeTouchActive: false,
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
    isCviDevice() { return !!isCvi; },
    isY07Device() { return nativeTarget === 'y07' || this.screenPlatform === 'rk3562-y07'; },
    uiScreenWidth() { return Math.max(1, Number(this.uiViewportWidth) || Number(this.screenWidth) || 960); },
    uiScreenHeight() { return Math.max(1, Number(this.uiViewportHeight) || Number(this.screenHeight) || 266); },
    surfaceScreenWidth() {
      return this.isY07Device && (this.isFullscreen || !this.embeddedMode)
        ? Math.max(this.uiScreenWidth, this.uiScreenHeight) : this.uiScreenWidth;
    },
    surfaceScreenHeight() {
      return this.isY07Device && (this.isFullscreen || !this.embeddedMode)
        ? Math.min(this.uiScreenWidth, this.uiScreenHeight) : this.uiScreenHeight;
    },
    currentDisplayTime() { return (this.isDragging || this.isSeeking) ? this.dragTime : this.currentTime; },
    danmakuCount() { return this.danmakuList.length; },
    hasDanmaku() { return this.danmakuList.length > 0; },
    playbackRateLabel() {
      return this.playbackRates[this.playbackRateIndex].toFixed(1) + 'x';
    },
    falconInternalHostToken() {
      var mode = this.embeddedMode ? (this.isFullscreen ? 'fullscreen' : 'inline') : 'standalone';
      return 'video-' + mode + '-' + this.surfaceGeneration() + '-' + this.falconHostNonce;
    },
    falconHostWidth() {
      return Math.max(2, Math.floor(this.isFullscreen || !this.embeddedMode ? this.surfaceScreenWidth : (Number(this.videoWidth) || 300)));
    },
    falconHostHeight() {
      return Math.max(2, Math.floor(this.isFullscreen || !this.embeddedMode ? this.surfaceScreenHeight : (Number(this.videoHeight) || 169)));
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
    playerPageStyle() {
      if (!this.embeddedMode && !this.isY07Device) return {};
      if (this.surfaceSuspended && !this.isFullscreen) {
        return { position: 'fixed', top: '-10000px', left: '-10000px', width: '1px', height: '1px', zIndex: 1, backgroundColor: 'transparent' };
      }
      var fullscreenLike = this.isFullscreen || !this.embeddedMode;
      var width = fullscreenLike ? this.surfaceScreenWidth : (Number(this.videoWidth) || 300);
      var height = fullscreenLike ? this.surfaceScreenHeight : (Number(this.videoHeight) || 169);
      var style = {
        position: 'fixed',
        top: (fullscreenLike ? 0 : (Number(this.videoTop) || 0)) + 'px',
        left: (fullscreenLike ? 0 : (Number(this.videoLeft) || 0)) + 'px',
        width: width + 'px', height: height + 'px',
        zIndex: fullscreenLike ? 30000 : 10015,
        backgroundColor: this.renderHole ? '#000000' : 'transparent'
      };
      if (this.isY07Device && fullscreenLike) {
        style.transformOrigin = '0px 0px';
        style.transform = 'translateX(' + height + 'px) rotate(90deg)';
      }
      return style;
    },
    bottomBarStyle() {
      var width = Number(this.videoWidth) || Number(this.uiScreenWidth) || 960;
      var inline = this.embeddedMode && !this.isFullscreen;
      return {
        position: 'absolute', left: '0px', bottom: '0px', width: width + 'px', height: inline ? '50px' : '60px',
        flexDirection: 'row', alignItems: 'center', zIndex: 10,
        paddingBottom: inline ? '4px' : '10px', backgroundColor: inline ? 'transparent' : 'rgba(0,0,0,0.68)'
      };
    },
    videoSeekbarStyle() {
      // Falcon's older flex implementation can report a zero/overflowing
      // width for native seekbar inside the scaled S6 fullscreen row. Reserve
      // the fixed play/time controls explicitly and give seekbar a concrete
      // width in the same design coordinate space.
      var width = Number(this.videoWidth) || Number(this.uiScreenWidth) || 960;
      return { width: Math.max(80, Math.floor(width - 198)) + 'px', flex: 0, flexShrink: 0 };
    },
    videoSeekbarInputStyle() {
      var width = Math.max(80, Math.floor((Number(this.videoWidth) || Number(this.uiScreenWidth) || 960) - 198));
      return { position: 'absolute', left: '0px', top: '0px', width: width + 'px', height: '40px', opacity: 0 };
    },
    cviSeekbarRatio() {
      var duration = Math.max(0, Number(this.totalDuration) || 0);
      if (!duration) return 0;
      return Math.max(0, Math.min(1, (Number(this.currentDisplayTime) || 0) / duration));
    },
    cviSeekbarActiveStyle() {
      var width = Math.max(80, Math.floor((Number(this.videoWidth) || Number(this.uiScreenWidth) || 960) - 198));
      return { width: Math.max(0, Math.floor(width * this.cviSeekbarRatio)) + 'px' };
    },
    cviSeekbarHandleStyle() {
      var width = Math.max(80, Math.floor((Number(this.videoWidth) || Number(this.uiScreenWidth) || 960) - 198));
      var left = Math.max(0, Math.min(width - 14, Math.floor(width * this.cviSeekbarRatio) - 7));
      return { left: left + 'px' };
    },
    topBarStyle() {
      var width = Number(this.videoWidth) || Number(this.uiScreenWidth) || 960;
      var inline = this.embeddedMode && !this.isFullscreen;
      return {
        position: 'absolute', left: '0px', top: '0px', width: width + 'px', height: '60px',
        flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
        zIndex: 10, paddingTop: '5px', backgroundColor: inline ? 'transparent' : 'rgba(0,0,0,0.68)'
      };
    },
    tapAreaStyle() {
      var width = Number(this.videoWidth) || Number(this.uiScreenWidth) || 960;
      var height = Math.max(1, (Number(this.videoHeight) || Number(this.uiScreenHeight) || 266) - 120);
      return {
        position: 'absolute', top: '60px', left: '0px', width: width + 'px', height: height + 'px',
        zIndex: 6, backgroundColor: 'rgba(0,0,0,0.01)'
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
    showControls: function () {
      var self = this;
      this.$nextTick(function () { self.syncSurfaceControlRects(); });
    },
    danmakuMode(value) {
      var mode = this.normalizeDanmakuMode(value);
      if (mode !== this.activeDanmakuMode) this.setDanmakuMode(mode);
    },
    inlineRect: {
      deep: true,
      handler: function (value) {
        if (!this.embeddedMode || this.isFullscreen || !value) return;
        this.videoTop = Number(value.top) || 0; this.videoLeft = Number(value.left) || 0;
        this.videoWidth = Math.max(1, Number(value.width) || 300); this.videoHeight = Math.max(1, Number(value.height) || 169);
      }
    }
  },

  mounted() {
    this.surfaceBrightnessManager = surfaceNativeManager(brightnessNative, ['Brightness', 'brightness']);
    this.surfaceVolumeManager = surfaceNativeManager(volumeNative, ['Volume', 'volume']);
    this.initSurfaceVolumeBridge();
    this.activeDanmakuMode = this.normalizeDanmakuMode(this.danmakuMode);
    this.danmakuOn = this.activeDanmakuMode !== 'off';
    var suppliedSession = this.session && this.session.source ? Object.assign({}, this.session, { path: this.session.source }) : this.embeddedSession;
    if (suppliedSession && suppliedSession.path) {
      this.embeddedMode = this.mode !== 'standalone';
      this.videoPath = String(suppliedSession.path || '');
      this.playVideoPath = this.videoPath;
      this.videoTitle = String(suppliedSession.title || '');
      if (Number(suppliedSession.duration) > 0) {
        this.totalDuration = Math.max(1, Number(suppliedSession.duration));
      }
      this.loadAdaptationSetting();
      this.loadPlayerContext();
      this.applyRuntimePlayerOptions();
      var self = this;
      this.$nextTick(function () {
        self.prepareFalconSurfaceHost();
      });
      return;
    }
    this.videoPath = this.getVideoPath();
    this.playVideoPath = this.videoPath;
    this.videoTitle = this.getVideoTitle();
    this.loadAdaptationSetting();
    this.loadPlayerContext();
    this.applyRuntimePlayerOptions();
    this.prepareFalconSurfaceHost();
  },

  beforeDestroy() {
    this.playerPageDestroyed = true;
    this.videoValidationGeneration++;
    this.cleanupSurfaceVolumeBridge();
    this.cleanup();
  },

  methods: {
    prepareFalconSurfaceHost: function () {
      var moduleValue = this.getBridgeModule();
      this.player = moduleValue && moduleValue.Video;
      if (!this.player || typeof this.player.attachFalconSurface !== 'function') {
        this.onFalconHostError({ generation: this.surfaceGeneration(), category: 'surface_api_missing' });
        return false;
      }
      this.syncPlayerSoftwareVolume(this.surfaceVolumeValue);
      this.getScreenSize();
      this.calculateLayout();
      this.falconSurfaceReady = false;
      this.falconFirstFrame = false;
      this.falconSurfaceError = '';
      this.surfaceInputBackend = 'dom';
      if (this.embeddedMode && !this.isFullscreen) {
        this.falconExternalHostToken = 'bili-inline-' + this.surfaceGeneration() + '-' + this.falconHostNonce;
        this.$emit('falcon-inline-request', {
          generation: this.surfaceGeneration(),
          hostToken: this.falconExternalHostToken,
          width: Math.max(2, Math.floor(Number(this.videoWidth) || 300)),
          height: Math.max(2, Math.floor(Number(this.videoHeight) || 169))
        });
      } else {
        this.falconInternalHostVisible = true;
      }
      return true;
    },

    onFalconHostReady: function (payload) {
      if (!payload || Number(payload.generation) !== this.surfaceGeneration()) return;
      if (!this.isCurrentFalconHostPayload(payload)) return;
      this.falconSurfaceReady = true;
      this.falconSurfaceError = '';
      this.falconHostTransition = false;
      this.surfaceInputBackend = 'dom';
      if (this.embeddedMode && this.isFullscreen) {
        // Falcon native views are painted in construction order rather than
        // web z-index order. Tell the Bili page to mount its control views
        // only after the fullscreen CanvasView has been captured, so the
        // subsequently-created controls stay above every video frame.
        this.$emit('fullscreen-surface-ready', {
          generation: this.surfaceGeneration(),
          hostToken: this.currentFalconHostToken()
        });
      }
      if (!this.falconPlaybackStarted) {
        if (this.isCviDevice) this.s6ConfiguredHostToken = this.currentFalconHostToken();
        this.falconPlaybackStarted = true;
        this.validateLocalVideoAndStart();
      } else {
        if (this.isCviDevice && this.falconFallbackFullscreen && !this.isFullscreen && this.player &&
            typeof this.player.switchSurfaceMode === 'function') {
          var inlineResult = null;
          try {
            inlineResult = this.player.switchSurfaceMode({
              generation: this.surfaceGeneration(), mode: 'inline-rgb',
              targetRect: this.surfaceTarget(), paused: !this.isPlaying
            });
          } catch (switchError) { inlineResult = null; }
          if (inlineResult && inlineResult.ok) {
            this.falconFallbackFullscreen = false;
            this.s6ConfiguredHostToken = this.currentFalconHostToken();
            this.s6RestartAwaitingPipeline = true;
            this.loading = true;
            this.showControls = true;
            this.startNativeHoleTouchObserver();
            this.emitPlayerState(this.isPlaying ? 'playing' : 'paused');
            return;
          }
        }
        // S6's software FFmpeg path writes directly at the active Falcon
        // Canvas backing size. A host hand-off (inline <-> fullscreen) must
        // therefore restart only the video output once, preserving position
        // and pause state, instead of scaling every old-size frame in the
        // Falcon host. X7 keeps its single MPP pipeline and never enters this
        // bounded S6-only restart path.
        var currentToken = this.currentFalconHostToken();
        if (this.isCviDevice && currentToken && currentToken !== this.s6ConfiguredHostToken) {
          this.s6ConfiguredHostToken = currentToken;
          // The new fullscreen Canvas is initially painted with the handoff
          // frame from the inline host.  That frame keeps the transition
          // visually stable, but it is not proof that the restarted S6
          // FFmpeg output is producing frames at the new size yet.
          this.s6RestartAwaitingPipeline = true;
          this.restartPlayerWithState(Number(this.currentDisplayTime) || 0, !!this.isPlaying);
          return;
        }
        this.startNativeHoleTouchObserver();
        this.loading = !this.hasReceivedFrame;
        this.emitPlayerState(this.isPlaying ? 'playing' : 'paused');
      }
    },

    onFalconFirstFrame: function (payload) {
      if (!payload || Number(payload.generation) !== this.surfaceGeneration()) return;
      if (!this.isCurrentFalconHostPayload(payload)) return;
      this.falconFirstFrame = true;
      if (this.isCviDevice && this.s6RestartAwaitingPipeline) {
        // A same-generation host handoff is a placeholder only.  The regular
        // getInfo() loop clears this state after the restarted pipeline has a
        // real duration/position, then starts the control auto-hide timer.
        this.loading = true;
        this.showControls = true;
        return;
      }
      this.hasReceivedFrame = true;
      this.loading = false;
      // S6 starts its FFmpeg render worker asynchronously after play().  The
      // input-only observer intentionally refuses to open before that worker
      // is live, so retry exactly at the first confirmed video frame.
      this.startNativeHoleTouchObserver();
      if (this.loadingTimeoutTimer) clearTimeout(this.loadingTimeoutTimer);
      this.loadingTimeoutTimer = null;
      this.emitPlayerState(this.isPlaying ? 'playing' : 'paused');
      this.recordVideoPipeline('falcon_surface', 'first_frame', this.playStartTime || 0);
      this.scheduleHideControls();
    },

    onFalconInternalClick: function (payload) {
      if (!this.embeddedMode || !this.isFullscreen) return;
      this.onFallbackSurfaceTouch('up', payload && payload.event);
    },

    onFalconInternalTouch: function (payload) {
      if (!this.embeddedMode || !this.isFullscreen) return;
      this.onFallbackSurfaceTouch(String(payload && payload.phase || ''), payload && payload.event,
        payload && payload.scaleX, payload && payload.scaleY);
    },

    onFalconHostError: function (payload) {
      if (payload && Number(payload.generation) && Number(payload.generation) !== this.surfaceGeneration()) return;
      if (payload && !this.isCurrentFalconHostPayload(payload)) return;
      this.falconHostTransition = false;
      this.falconSurfaceReady = false;
      this.falconSurfaceError = String(payload && payload.category || 'surface_error').slice(0, 48);
      this.loading = false;
      this.recordVideoPipeline('falcon_surface', this.falconSurfaceError, this.playStartTime || 0);
      if (this.embeddedMode) {
        // A failed inline Canvas must not leave a decoder/converter running
        // behind the cover. Fullscreen fallback starts a fresh bounded native
        // session only when the user explicitly enters fullscreen.
        try { if (this.player && typeof this.player.stop === 'function') this.player.stop(); } catch (ignore) {}
        this.player = null;
        this.falconPlaybackStarted = false;
        this.isPlaying = false;
        this.showControls = true;
        this.emitPlayerState('paused', '当前固件不支持窗口播放，可进入全屏播放');
        this.$emit('error', { category: this.falconSurfaceError, fullscreenFallback: true, generation: this.surfaceGeneration() });
      } else {
        this.errorPopupText = 'Falcon 视频画布初始化失败：' + this.falconSurfaceError;
        this.errorPopup = true;
        this.emitPlayerState('error', this.errorPopupText);
      }
    },

    currentFalconHostToken: function () {
      if (this.embeddedMode && !this.isFullscreen) return String(this.falconExternalHostToken || '');
      return String(this.falconInternalHostToken || '');
    },

    isCurrentFalconHostPayload: function (payload) {
      if (!payload) return false;
      var expected = this.currentFalconHostToken();
      return !expected || String(payload.hostToken || '') === expected;
    },

    eatEvent() {},

    surfaceGeneration: function () {
      var raw = Number(this.embeddedSession && this.embeddedSession.generation) || Number(this.session && this.session.generation) || Number(this.playerRestartGeneration) || 1;
      raw = Math.floor(Math.abs(raw));
      return ((Math.max(1, raw) - 1) % 2147483646) + 1;
    },

    surfaceTarget: function () {
      var cviRect = isCvi ? this.cviNativeLogicalRect({ left: this.videoLeft, top: this.videoTop, width: this.videoWidth, height: this.videoHeight }) : null;
      return cviRect || { x: this.nativeVideoX, y: this.nativeVideoY, width: this.nativeVideoWidth, height: this.nativeVideoHeight };
    },

    surfaceTouch: function () {
      var geometry = this.renderGeometry || this.updateRenderGeometry(null);
      var target = geometry && geometry.logicalTarget ? geometry.logicalTarget : { left: this.videoLeft, top: this.videoTop, width: this.videoWidth, height: this.videoHeight };
      var visible = geometry && geometry.logicalVisible ? geometry.logicalVisible : target;
      return {
        logicalRect: target, visibleRect: visible, rotation: Number(this.touchRotation) || 0,
        offsetX: Number(this.touchOffsetX) || 0, offsetY: Number(this.touchOffsetY) || 0,
        device: String(this.touchDevice || ''),
        screenWidth: Number(this.screenWidth) || 960,
        screenHeight: Number(this.screenHeight) || 266
      };
    },

    surfaceExcludedRects: function () {
      if (!this.showControls) return [];
      var left = this.isFullscreen ? 0 : Number(this.videoLeft) || 0;
      var top = this.isFullscreen ? 0 : Number(this.videoTop) || 0;
      var width = this.isFullscreen ? Number(this.uiScreenWidth) || 960 : Number(this.videoWidth) || 300;
      var height = this.isFullscreen ? Number(this.uiScreenHeight) || 266 : Number(this.videoHeight) || 169;
      if (this.isFullscreen || !this.embeddedMode) return [
        { x: left, y: top, width: width, height: 56 },
        { x: left, y: top + Math.max(0, height - 58), width: width, height: 58 }
      ];
      return [
        { x: left, y: top, width: 48, height: 48 },
        { x: left, y: top + Math.max(0, height - 50), width: 50, height: 50 },
        { x: left + 50, y: top + Math.max(0, height - 48), width: Math.max(1, width - 100), height: 48 },
        { x: left + Math.max(0, width - 50), y: top + Math.max(0, height - 50), width: 50, height: 50 }
      ];
    },

    syncSurfaceControlRects: function () {
      if (!this.surfaceController || !this.surfaceOpened || this.surfaceSuspended) return false;
      try {
        return !!this.surfaceController.update({
          generation: this.surfaceGeneration(), targetRect: this.surfaceTarget(),
          visible: true, touch: this.surfaceTouch(), excludedRects: this.surfaceExcludedRects()
        });
      } catch (e) { return false; }
    },

    openNativeSurface: function () {
      if (!this.player) return false;
      this.surfaceController = createVideoSurfaceController(this.player);
      this.surfaceCapabilities = this.surfaceController.capabilities();
      var result = this.surfaceController.open({
        generation: this.surfaceGeneration(), path: this.playVideoPath,
        targetRect: this.surfaceTarget(), rotation: Number(this.screenVideoRotation) || 0,
        screen: { width: Number(this.screenWidth) || 960, height: Number(this.screenHeight) || 266 },
        touch: this.surfaceTouch(), excludedRects: this.surfaceExcludedRects()
      });
      this.surfaceOpened = !!(result && result.ok);
      this.surfaceInputBackend = result && result.inputBackend === 'native' ? 'native' : 'dom';
      return this.surfaceOpened;
    },

    suspendInlineSurface: function () {
      if (!this.embeddedMode || this.isFullscreen || !this.surfaceController || this.surfaceSuspended) return false;
      var result = this.surfaceController.suspend({ generation: this.surfaceGeneration(), captureFrame: true, position: this.currentTime });
      if (!result || !result.ok) return false;
      this.surfaceSuspended = true;
      this.surfaceSnapshot = result.snapshot && result.snapshot.available ? result.snapshot : null;
      if (Number(result.position) >= 0) this.currentTime = Number(result.position);
      this.stopNativeHoleTouchObserver();
      this.$emit('placeholder-state', { sessionGeneration: this.surfaceGeneration(), suspended: true, snapshot: this.surfaceSnapshot, position: this.currentTime });
      return true;
    },

    resumeInlineSurface: function (paused) {
      if (!this.surfaceController || !this.surfaceSuspended) return false;
      var ok = this.surfaceController.resume({ generation: this.surfaceGeneration(), targetRect: this.surfaceTarget(), paused: !!paused });
      if (!ok) return false;
      this.surfaceSuspended = false; this.surfaceSnapshot = null;
      this.surfaceInputBackend = this.surfaceCapabilities.continuousTouch ? 'native' : 'dom';
      this.$emit('placeholder-state', { sessionGeneration: this.surfaceGeneration(), suspended: false, snapshot: null, position: this.currentTime });
      if (this.surfaceInputBackend === 'native') this.startNativeHoleTouchObserver();
      return true;
    },

    setControlsVisible: function (visible) {
      this.showControls = !!visible;
      if (this.showControls) this.scheduleHideControls();
      else if (this.hideTimer) { clearTimeout(this.hideTimer); this.hideTimer = null; }
    },

    onFallbackSurfaceTouch: function (phase, event, scaleX, scaleY) {
      if (this.surfaceInputBackend === 'native' || this.surfaceSuspended) return;
      var source = event && event.changedTouches && event.changedTouches[0] ? event.changedTouches[0] : (event && event.touches && event.touches[0] ? event.touches[0] : event || {});
      var x = Number(source.pageX !== undefined ? source.pageX : source.clientX);
      var y = Number(source.pageY !== undefined ? source.pageY : source.clientY);
      if (!isFinite(x) || !isFinite(y)) return;
      scaleX = Number(scaleX);
      scaleY = Number(scaleY);
      if (isFinite(scaleX) && scaleX > 0.25 && scaleX < 4) x *= scaleX;
      if (isFinite(scaleY) && scaleY > 0.25 && scaleY < 4) y *= scaleY;
      var geometry = this.renderGeometry || this.updateRenderGeometry(null);
      var visible = geometry && geometry.logicalVisible ? geometry.logicalVisible : { left: this.videoLeft, top: this.videoTop, width: this.videoWidth, height: this.videoHeight };
      var inside = x >= Number(visible.left) && y >= Number(visible.top) && x < Number(visible.left) + Number(visible.width) && y < Number(visible.top) + Number(visible.height);
      var payload = { version: 2, phase: phase, pointerId: 1, x: x, y: y, timestamp: Date.now(), generation: this.surfaceGeneration(), insideVisible: inside };
      if (this.embeddedMode) this.$emit('native-hole-touch', payload);
      else this.handleStandaloneSurfacePointer(payload);
    },

    setStandaloneSystemValue: function (kind, value) {
      var normalized = Math.max(0, Math.min(100, Math.round(Number(value) || 0)));
      var manager = kind === 'brightness' ? this.surfaceBrightnessManager : this.surfaceVolumeManager;
      var method = kind === 'brightness' ? 'setBrightness' : 'setVolume';
      if (!manager || typeof manager[method] !== 'function') return false;
      try {
        manager[method](normalized);
        if (kind === 'brightness') this.surfaceBrightnessValue = normalized;
        else { this.surfaceVolumeValue = normalized; this.syncPlayerSoftwareVolume(normalized); }
        return true;
      } catch (e) { return false; }
    },

    syncPlayerSoftwareVolume: function (value) {
      var normalized = surfaceVolumePercent(value);
      if (normalized === null || !this.player || typeof this.player.setAudioVolume !== 'function') return false;
      try { this.player.setAudioVolume(normalized / 100); return true; } catch (e) { return false; }
    },

    initSurfaceVolumeBridge: function () {
      var initial = null;
      try {
        var custom = this.$falcon && this.$falcon.env && this.$falcon.env.custom;
        initial = surfaceVolumePercent(custom && custom.volumeValue);
      } catch (e) {}
      if (initial !== null) this.surfaceVolumeValue = initial;
      var manager = this.surfaceVolumeManager;
      var signal = manager && (manager.callBackVolumeValue || manager.volumeChanged);
      if (signal && typeof signal.on === 'function') {
        var self = this;
        this.surfaceVolumeSignal = signal;
        this.surfaceVolumeSignalHandler = function (payload) {
          var next = surfaceVolumePercent(payload);
          if (next === null) return;
          self.surfaceVolumeValue = next;
          self.syncPlayerSoftwareVolume(next);
        };
        try { signal.on(this.surfaceVolumeSignalHandler); } catch (e) {}
      }
      try { if (manager && typeof manager.getVolume === 'function') manager.getVolume(); } catch (e) {}
    },

    cleanupSurfaceVolumeBridge: function () {
      if (this.surfaceVolumeSignal && this.surfaceVolumeSignalHandler && typeof this.surfaceVolumeSignal.off === 'function') {
        try { this.surfaceVolumeSignal.off(this.surfaceVolumeSignalHandler); } catch (e) {}
      }
      this.surfaceVolumeSignal = null;
      this.surfaceVolumeSignalHandler = null;
    },

    handleStandaloneSurfacePointer: function (payload) {
      var phase = String(payload && payload.phase || ''); var x = Number(payload && payload.x); var y = Number(payload && payload.y); var now = Number(payload && payload.timestamp) || Date.now();
      if (!isFinite(x) || !isFinite(y)) return;
      if (phase === 'down') {
        this.surfacePointer = { phase: 'pending', startX: x, startY: y, lastX: x, lastY: y, startedAt: now, startPosition: this.currentTime, wasPlaying: this.isPlaying, insideVisible: payload.insideVisible === true, target: this.currentTime };
        return;
      }
      var state = this.surfacePointer; if (!state) return;
      if (phase === 'cancel') { if (state.wasPlaying && state.pausedForGesture) this.resumeAfterGesture(); this.surfacePointer = null; return; }
      var dx = x - state.startX; var dy = y - state.startY;
      if (phase === 'move' && state.phase === 'pending') {
        var threshold = swipeActivationThreshold(Math.max(1, Number(this.videoWidth) || this.uiScreenWidth));
        if (Math.abs(dx) >= threshold && Math.abs(dx) >= Math.abs(dy) * 1.25 && state.insideVisible && this.totalDuration > 1) {
          state.phase = 'seek'; state.pausedForGesture = state.wasPlaying ? this.pauseForGesture() : false;
        } else if (Math.abs(dy) >= 12 && Math.abs(dy) >= Math.abs(dx) * 1.25) {
          state.phase = 'system'; state.kind = state.startX < (Number(this.videoLeft) + Number(this.videoWidth) / 2) ? 'brightness' : 'volume';
          state.startValue = state.kind === 'brightness' ? this.surfaceBrightnessValue : this.surfaceVolumeValue;
        }
      }
      if (phase === 'move' && state.phase === 'seek') {
        var seek = calculateSwipeSeek({ duration: this.totalDuration, width: Math.max(1, Number(this.videoWidth) || this.uiScreenWidth), start: state.startPosition, dx: dx, elapsedMs: Math.max(1, now - state.startedAt), velocityDx: dx, velocityElapsedMs: Math.max(1, now - state.startedAt) });
        state.target = seek.target; this.dragTime = seek.target; this.isDragging = true;
      } else if (phase === 'move' && state.phase === 'system') {
        this.setStandaloneSystemValue(state.kind, state.startValue - dy * 100 / Math.max(80, Number(this.videoHeight) || this.uiScreenHeight));
      }
      state.lastX = x; state.lastY = y; this.surfacePointer = state;
      if (phase !== 'up') return;
      this.surfacePointer = null;
      if (state.phase === 'seek') { this.isDragging = false; this.performSeek(state.target, { resumeAfterSeek: state.wasPlaying }); }
      else if (state.phase === 'pending' && state.insideVisible) this.onScreenGesture('native');
    },

    normalizeDanmakuMode(value) {
      return value === 'off' || value === 'half' || value === 'full' ? value : 'full';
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
        setTimeout(function() { self.openSystemVideoPlayer(); }, 50);
        return;
      }
      this.getScreenSize();
      var self = this;
      setTimeout(function() { self.initVideoPlayer(); }, 300);
    },

    validateLocalVideoAndStart() {
      this.videoValidationGeneration++;
      if (!String(this.videoPath || '')) {
        this.showPlayError('视频路径为空');
        return;
      }
      // File-size probing is diagnostic only.  Promise callbacks from native
      // async methods can be lost during a Falcon route transition on S6,
      // which previously left the player at 00:00 forever.  Video.play() is
      // the authoritative bounded validation and already reports a clear
      // error for missing, empty or unsupported files.
      this.startSelectedVideoPlayer();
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
        this.useSystemVideoPlayer = false; this.showControls = true; this.loading = true;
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
            this.screenPlatform = typeof size.platform === 'string' ? size.platform : 'unknown';
            if (this.screenPlatform === 'rk3562-y07') {
              this.screenWidth = w;
              this.screenHeight = h;
            } else {
              this.screenWidth = Math.max(w, h);
              this.screenHeight = Math.min(w, h);
            }
            var rotation = Number(size.rotation);
            this.screenRotation = (rotation === 90 || rotation === 180 || rotation === 270) ? rotation : 0;
            var videoRotation = Number(size.videoRotation);
            this.screenVideoRotation = (videoRotation === 90 || videoRotation === 180 || videoRotation === 270) ? videoRotation :
              (videoRotation === 0 ? 0 : this.screenRotation);
            var physicalWidth = Number(size.physicalWidth);
            var physicalHeight = Number(size.physicalHeight);
            this.screenPhysicalWidth = isFinite(physicalWidth) && physicalWidth > 0 ? Math.floor(physicalWidth) : Math.min(w, h);
            this.screenPhysicalHeight = isFinite(physicalHeight) && physicalHeight > 0 ? Math.floor(physicalHeight) : Math.max(w, h);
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
        var r = this.isFullscreen ? { top: 0, left: 0, width: this.surfaceScreenWidth, height: this.surfaceScreenHeight } : (this.inlineRect || {});
        this.videoTop = Number(r.top) || 0;
        this.videoLeft = Number(r.left) || 0;
        this.videoWidth = Math.max(1, Number(r.width) || 300);
        this.videoHeight = Math.max(1, Number(r.height) || 169);
      } else if (this.isP5Mode) { this.videoTop = 0; this.videoLeft = 20; this.videoWidth = 800; this.videoHeight = 248; }
      else {
        this.videoTop = 0;
        this.videoLeft = 0;
        this.videoWidth = this.isY07Device ? this.surfaceScreenWidth : this.screenWidth;
        this.videoHeight = this.isY07Device ? this.surfaceScreenHeight : this.screenHeight;
      }
      if (isCvi) {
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

    cviUiScaleX() {
      if (!isCvi) return 1;
      return Math.max(0.01, Number(this.screenWidth) || 640) / Math.max(1, Number(this.uiScreenWidth) || Number(this.screenWidth) || 640);
    },

    cviUiScaleY() {
      if (!isCvi) return 1;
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

      // Y07's Falcon UI and physical DRM target are both portrait.  Its
      // video_direction describes video content orientation, not a request to
      // swap the destination rectangle into a landscape framebuffer.
      if (this.screenPlatform === 'rk3562-y07') {
        this.nativeVideoX = Math.max(0, Math.round(left));
        this.nativeVideoY = Math.max(0, Math.round(top));
        this.nativeVideoWidth = Math.max(1, Math.min(Math.round(width), Math.max(1, this.screenPhysicalWidth - this.nativeVideoX)));
        this.nativeVideoHeight = Math.max(1, Math.min(Math.round(height), Math.max(1, this.screenPhysicalHeight - this.nativeVideoY)));
        return;
      }

      // Falcon UI, video scan-out and touch may use three independent
      // rotations (Y07 is display=180, video=90, touch=180).
      var rotation = Number(this.screenVideoRotation) || 0;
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
        width: this.screenWidth, height: this.screenHeight, rotation: this.screenVideoRotation,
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
      var minimumTracks = isCvi ? 2 : 3;
      var maximumTracks = isCvi ? (this.isFullscreen ? 8 : 3) : 32;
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

    restartPlayerWithState(targetMs, shouldResume) {
      var self = this;
      var restartGeneration = ++this.playerRestartGeneration;
      if (this.updateTimer) { clearInterval(this.updateTimer); this.updateTimer = null; }
      if (this.loadingTimeoutTimer) { clearTimeout(this.loadingTimeoutTimer); this.loadingTimeoutTimer = null; }
      if (this.hideTimer) { clearTimeout(this.hideTimer); this.hideTimer = null; }
      this.showControls = true;
      this.stopNativeHoleTouchObserver();
      if (this.surfaceController && this.surfaceController.isOpen()) {
        try { this.surfaceController.close(this.surfaceGeneration()); } catch (e) {}
      }
      this.surfaceController = null; this.surfaceOpened = false; this.surfaceSuspended = false;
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
      if (!this.falconSurfaceReady && !this.falconFallbackFullscreen) {
        this.falconPlaybackStarted = false;
        return;
      }
      var vm = null;
      vm = this.getBridgeModule();

      if (!vm || !vm.Video) {
        // ★ 播放器模块不存在
        this.showPlayError('播放器模块未加载，无法播放视频');
        return;
      }

      this.player = vm.Video;
      if (typeof this.player.setSourceInfo === 'function') {
        var sourceInfo = this.embeddedMode && this.embeddedSession ? this.embeddedSession.sourceInfo :
          (this.session && this.session.sourceInfo ? this.session.sourceInfo : null);
        try { this.player.setSourceInfo(sourceInfo || {}); } catch (sourceInfoError) {}
      }
      this.playStartTime = Date.now();
      this.recordVideoPipeline('pipeline', 'starting', 0);
      this.hasReceivedFrame = false;
      this.errorCheckCount = 0;
      var ok;
      var playX = 0;
      var playY = 0;
      var playW = Math.max(2, Number(this.falconHostWidth) || Number(this.videoWidth) || 300);
      var playH = Math.max(2, Number(this.falconHostHeight) || Number(this.videoHeight) || 169);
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

      this.isPlaying = true;
      this.loading = true;  // ★ 保持 loading 状态，等确认播放正常后再关闭
      this.emitPlayerState('loading');
      this.surfaceController = null;
      this.surfaceOpened = false;
      this.surfaceInputBackend = 'dom';
      this.applyPlaybackRate();
      // Some Falcon firmware stops dispatching Canvas DOM touch events once
      // native postFrame() presentation begins. Observe evdev without
      // EVIOCGRAB so video controls remain usable while the parent scroller
      // continues receiving the same physical gesture normally.
      this.startNativeHoleTouchObserver();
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
            if (stateInfo && stateInfo.state === 'ended' && self.hasReceivedFrame && !self.videoEnded) {
              self.isPlaying = false;
              self.videoEnded = true;
              self.onVideoEnd();
              return;
            }
          }

          var info = self.player.getInfo();
          if (!info) return;
          self.refreshRenderGeometry();
          if (self.isDragging || self.isSeeking) return;

          // ★ 收到有效播放数据后，关闭 loading 并取消超时
          if (!self.hasReceivedFrame) {
            // position > 0 或 duration > 0 表示管线已经开始工作
            if ((info.position && info.position > 0) || (info.duration && info.duration > 0)) {
              self.hasReceivedFrame = true;
              self.loading = false;
              self.s6RestartAwaitingPipeline = false;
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
              self.scheduleHideControls();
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
      }, 500);
    },

    startNativeHoleTouchObserver() {
      // S6's normal Falcon Canvas path already receives correctly calibrated
      // DOM touch coordinates from CanvasView.  Its raw evdev observer uses a
      // different panel transform on this firmware (a centre tap can be
      // reported at the screen corner), which makes visible controls miss
      // their hit boxes.  Keep the raw observer only for native fullscreen
      // fallback; the composed Falcon path must have exactly one input owner.
      if ((this.isCviDevice || this.isY07Device) && this.falconSurfaceReady && !this.falconFallbackFullscreen) {
        this.stopNativeHoleTouchObserver();
        this.surfaceInputBackend = 'dom';
        return;
      }
      if (this.nativeHoleTouchTimer) {
        if (this.falconNativeTouchActive) this.configureFalconNativeTouch();
        return;
      }
      if (this.falconSurfaceReady && this.player && typeof this.player.startHoleTouch === 'function'
          && typeof this.player.pollHoleTouches === 'function') {
        if (!this.configureFalconNativeTouch()) return;
        this.falconNativeTouchActive = true;
        this.surfaceInputBackend = 'native';
      } else if (!this.surfaceController || this.surfaceInputBackend !== 'native') {
        return;
      }
      var self = this;
      this.nativeHoleTouchTimer = setInterval(function () { self.pollNativeHoleTouches(); }, 20);
    },

    configureFalconNativeTouch() {
      if (!this.player || typeof this.player.startHoleTouch !== 'function') return false;
      var geometry = this.renderGeometry || this.updateRenderGeometry(null);
      var target = geometry && geometry.logicalTarget ? geometry.logicalTarget
        : { left: this.videoLeft, top: this.videoTop, width: this.videoWidth, height: this.videoHeight };
      var visible = geometry && geometry.logicalVisible ? geometry.logicalVisible : target;
      var screenWidth = Math.max(1, Number(this.screenWidth) || 960);
      var screenHeight = Math.max(1, Number(this.screenHeight) || 266);
      try {
        return this.player.startHoleTouch({
          generation: this.surfaceGeneration(),
          // Observe the whole screen, then let the shared JS hit-test use the
          // current Canvas geometry. This avoids reopening evdev while an
          // inline Canvas scrolls and tolerates firmware touch offsets near
          // the physical display edges without consuming those touches.
          logicalRect: { left: 0, top: 0, width: screenWidth, height: screenHeight },
          visibleRect: visible,
          screenWidth: screenWidth,
          screenHeight: screenHeight,
          touchRotation: Number(this.touchRotation) || 0,
          touchOffsetX: Math.max(0, Number(this.touchOffsetX) || 0),
          touchOffsetY: Math.max(0, Number(this.touchOffsetY) || 0),
          touchDevice: String(this.touchDevice || '')
        }) === true;
      } catch (e) { return false; }
    },

    stopNativeHoleTouchObserver() {
      if (this.nativeHoleTouchTimer) clearInterval(this.nativeHoleTouchTimer);
      this.nativeHoleTouchTimer = null;
      if (this.falconNativeTouchActive && this.player && typeof this.player.stopHoleTouch === 'function') {
        try { this.player.stopHoleTouch(); } catch (e) {}
      }
      this.falconNativeTouchActive = false;
    },

    pollNativeHoleTouches() {
      if (this.surfaceInputBackend !== 'native') return;
      var events = [];
      try {
        if (this.falconNativeTouchActive && this.player && typeof this.player.pollHoleTouches === 'function') {
          events = this.player.pollHoleTouches() || [];
        } else if (this.surfaceController) {
          events = this.surfaceController.poll() || [];
        }
      } catch (e) { events = []; }
      if (!Array.isArray(events)) return;
      for (var i = 0; i < events.length && i < 64; i++) {
        var event = events[i] || {};
        if (Number(event.version) === 2 && event.phase) {
          var eventX = Number(event.x);
          var eventY = Number(event.y);
          var uiPoint = this.screenLogicalPointToUi(eventX, eventY);
          eventX = uiPoint.x;
          eventY = uiPoint.y;
          var surfacePayload = {
            version: 2,
            phase: String(event.phase),
            pointerId: Number(event.pointerId) || 0,
            x: eventX,
            y: eventY,
            timestamp: Number(event.timestamp) || Date.now(),
            generation: Number(event.generation) || 0,
            insideVisible: event.insideVisible === true,
            excluded: event.excluded === true
          };
          if (this.embeddedMode) this.$emit('native-hole-touch', surfacePayload);
          else this.handleStandaloneSurfacePointer(surfacePayload);
          continue;
        }
        var rawX = Number(event.x);
        var rawY = Number(event.y);
        var maxX = Number(event.maxX) || 480;
        var maxY = Number(event.maxY) || 960;
        if (!isFinite(rawX) || !isFinite(rawY) || maxX <= 0 || maxY <= 0) continue;
        var logicalX = rawX;
        var logicalY = rawY;
        if (Number(this.touchRotation) === 270) {
          var physicalWidth = Number(this.screenHeight) + 2 * Number(this.screenYOffset || 0);
          if (!(physicalWidth > 0)) physicalWidth = maxX;
          var physicalX = rawX * physicalWidth / maxX;
          var physicalY = rawY * Number(this.screenWidth || maxY) / maxY;
          logicalX = Number(this.screenWidth || maxY) - physicalY;
          logicalY = physicalX - Number(this.screenYOffset || 0);
        } else {
          var normalizedX = rawX * Number(this.screenWidth || maxX) / maxX;
          var normalizedY = rawY * Number(this.screenHeight || maxY) / maxY;
          if (Number(this.touchRotation) === 180) {
            logicalX = Number(this.screenWidth || maxX) - normalizedX;
            logicalY = Number(this.screenHeight || maxY) - normalizedY;
          } else if (Number(this.touchRotation) === 90) {
            logicalX = normalizedY;
            logicalY = Number(this.screenHeight || maxY) - normalizedX;
          } else {
            logicalX = normalizedX;
            logicalY = normalizedY;
          }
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
          rotation: Number(this.screenVideoRotation) || 0,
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
      if (!this.embeddedMode) return;
      var marker = String(state || '') + ':' + String(message || '') + ':' + (this.isFullscreen ? 'full' : 'inline') + ':' + this.activeDanmakuMode + ':' + this.danmakuBackend + ':' + this.rotationGeneration + ':' + this.rotationTransition;
      if (marker === this.lastEmittedState) return;
      this.lastEmittedState = marker;
      this.$emit('player-state', { sessionGeneration: Number(this.embeddedSession && this.embeddedSession.generation) || 0, state: state, message: message || '', position: this.currentTime, duration: this.totalDuration, fullscreen: this.isFullscreen, hasFrame: !!this.hasReceivedFrame, danmakuEnabled: !!this.danmakuOn, danmakuMode: this.activeDanmakuMode, danmakuBackend: this.danmakuBackend, danmakuError: this.danmakuBackendError, rotationGeneration: this.rotationGeneration, rotationTransition: this.rotationTransition });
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
      this.onScreenGesture(eventType);
    },

    beginEmbeddedScroll() {
      if (!this.embeddedMode || this.isFullscreen || !this.surfaceController || this.embeddedScrollActive) return false;
      this.embeddedScrollActive = true;
      this.stopNativeHoleTouchObserver();
      this.clearNativeDanmaku();
      try {
        return !!this.surfaceController.update({
          generation: this.surfaceGeneration(), targetRect: this.surfaceTarget(),
          visible: false, touch: this.surfaceTouch(), excludedRects: []
        });
      } catch (e) { return false; }
    },

    applyEmbeddedViewport(options) {
      options = options || {};
      if (!this.embeddedMode || this.isFullscreen || !this.player) return false;
      var expectedGeneration = Number(this.embeddedSession && this.embeddedSession.generation) || 0;
      if (options.generation && Number(options.generation) !== expectedGeneration) return false;
      var r = this.inlineRect || {};
      this.videoTop = Number(r.top) || 0;
      this.videoLeft = Number(r.left) || 0;
      this.videoWidth = Math.max(1, Number(r.width) || 300);
      this.videoHeight = Math.max(1, Number(r.height) || 169);
      this.calculateNativeVideoRect();
      var visible = this.videoTop + this.videoHeight > 0 && this.videoTop < this.uiScreenHeight && this.videoLeft + this.videoWidth > 0 && this.videoLeft < this.uiScreenWidth;
      var target = isCvi
        ? this.cviNativeLogicalRect({ left: this.videoLeft, top: this.videoTop, width: this.videoWidth, height: this.videoHeight })
        : { x: this.nativeVideoX, y: this.nativeVideoY, width: this.nativeVideoWidth, height: this.nativeVideoHeight };
      var nativeScreenWidth = isCvi ? this.screenWidth : Math.max(1, Number(this.screenPhysicalWidth) ||
        (this.screenVideoRotation === 90 || this.screenVideoRotation === 270 ? this.screenHeight + this.screenYOffset * 2 : this.screenWidth + this.screenXOffset * 2));
      var nativeScreenHeight = isCvi ? this.screenHeight : Math.max(1, Number(this.screenPhysicalHeight) ||
        (this.screenVideoRotation === 90 || this.screenVideoRotation === 270 ? this.screenWidth + this.screenXOffset * 2 : this.screenHeight + this.screenYOffset * 2));
      var clipLeft = Math.max(0, target.x);
      var clipTop = Math.max(0, target.y);
      var clipRight = Math.min(nativeScreenWidth, target.x + target.width);
      var clipBottom = Math.min(nativeScreenHeight, target.y + target.height);
      var clip = { x: clipLeft, y: clipTop, width: Math.max(0, clipRight - clipLeft), height: Math.max(0, clipBottom - clipTop) };
      visible = visible && clip.width > 0 && clip.height > 0;
      var ok = false;
      try {
        if (this.surfaceController) ok = !!this.surfaceController.update({ generation: expectedGeneration, targetRect: target, clipRect: clip, visible: visible, touch: this.surfaceTouch(), excludedRects: this.surfaceExcludedRects() });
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
      var cviRenderRect = isCvi ? this.cviNativeLogicalRect({ left: this.videoLeft, top: this.videoTop, width: this.videoWidth, height: this.videoHeight }) : null;
      var x = cviRenderRect ? cviRenderRect.x : this.nativeVideoX;
      var y = cviRenderRect ? cviRenderRect.y : this.nativeVideoY;
      var w = cviRenderRect ? cviRenderRect.width : this.nativeVideoWidth;
      var h = cviRenderRect ? cviRenderRect.height : this.nativeVideoHeight;
      var ok = false;
      try { if (this.surfaceController) ok = !!this.surfaceController.update({ generation: this.surfaceGeneration(), targetRect: { x: x, y: y, width: w, height: h }, visible: true, touch: this.surfaceTouch(), excludedRects: this.surfaceExcludedRects() }); } catch (e) {}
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
      if (!this.embeddedMode || this.isFullscreen || this.falconHostTransition) return;
      if (this.isCviDevice && this.player && this.falconPlaybackStarted &&
          typeof this.player.switchSurfaceMode === 'function') {
        this.falconHostTransition = true;
        this.showControls = true;
        this.calculateLayout();
        var fullTarget = this.cviNativeLogicalRect({
          left: 0, top: 0, width: this.uiScreenWidth, height: this.uiScreenHeight
        });
        var nativeResult = null;
        try {
          nativeResult = this.player.switchSurfaceMode({
            generation: this.surfaceGeneration(), mode: 'fullscreen-native',
            targetRect: fullTarget, paused: !this.isPlaying
          });
        } catch (nativeError) { nativeResult = null; }
        if (nativeResult && nativeResult.ok) {
          this.falconFallbackFullscreen = true;
          this.falconSurfaceReady = true;
          this.falconInternalHostVisible = false;
          this.isFullscreen = true;
          this.falconHostNonce++;
          this.surfaceInputBackend = 'dom';
          this.falconHostTransition = false;
          this.loading = false;
          this.hasReceivedFrame = true;
          this.$emit('fullscreen-change', { generation: this.surfaceGeneration(), fullscreen: true });
          var cviSelf = this;
          this.$nextTick(function () {
            if (!cviSelf.isFullscreen || cviSelf.playerPageDestroyed) return;
            cviSelf.calculateLayout();
            cviSelf.startNativeHoleTouchObserver();
            cviSelf.$emit('fullscreen-surface-ready', {
              generation: cviSelf.surfaceGeneration(), hostToken: 's6-native-vo'
            });
            cviSelf.scheduleHideControls();
            cviSelf.emitPlayerState(cviSelf.isPlaying ? 'playing' : 'paused');
          });
          return;
        }
        this.falconHostTransition = false;
        this.recordVideoPipeline('s6_native_vo', 'switch_failed', this.playStartTime || 0);
      }
      this.falconHostTransition = true;
      this.falconSurfaceReady = false;
      this.falconHostNonce++;
      this.isFullscreen = true;
      this.showControls = true;
      this.$emit('fullscreen-change', { generation: this.surfaceGeneration(), fullscreen: true });
      var self = this;
      this.$nextTick(function () {
        self.calculateLayout();
        if (self.falconHandoffTimer) clearTimeout(self.falconHandoffTimer);
        // The parent-owned inline Canvas must finish beforeDestroy/detach
        // before the process-wide constructor hook is armed for fullscreen.
        // Falcon destroys native views after Vue's render turn, so leave one
        // short, bounded hand-off window instead of racing both CanvasViews.
        self.falconHandoffTimer = setTimeout(function () {
          self.falconHandoffTimer = null;
          if (self.playerPageDestroyed || !self.isFullscreen) return;
          if (self.falconSurfaceError) {
            // Window Canvas failures are never hidden behind a legacy window
            // renderer. Fullscreen remains usable through the established X7
            // KMS / S6 framebuffer path.
            self.falconFallbackFullscreen = true;
            // Native KMS/framebuffer fallback is a fully interactive
            // fullscreen backend. Do not gate its Vue controls and tap layer
            // on Falcon Canvas readiness, otherwise the video plays while
            // return/play/seek controls can never be shown.
            self.falconSurfaceReady = true;
            self.falconHostTransition = false;
            self.showControls = true;
            self.falconInternalHostVisible = false;
            if (!self.falconPlaybackStarted) {
              self.falconPlaybackStarted = true;
              self.validateLocalVideoAndStart();
            } else if (self.player) {
              var keepPosition = Number(self.currentDisplayTime) || 0;
              var keepPlaying = !!self.isPlaying;
              try { self.player.stop(); } catch (e) {}
              self.player = null;
              self.initVideoPlayer();
              if (keepPosition > 0 && self.player) {
                try { self.player.seek(keepPosition); } catch (e2) {}
              }
              if (!keepPlaying && self.player) {
                try { self.player.pause(); } catch (e3) {}
                self.isPlaying = false;
              }
            }
          } else {
            self.falconInternalHostVisible = true;
          }
          self.surfaceInputBackend = 'dom';
          self.scheduleHideControls();
          self.emitPlayerState(self.isPlaying ? 'playing' : 'paused');
        }, 64);
      });
    },

    exitFullscreen() {
      if (!this.embeddedMode || !this.isFullscreen || this.falconHostTransition) return;
      this.falconHostTransition = true;
      this.falconSurfaceReady = false;
      this.falconInternalHostVisible = false;
      this.showControls = true;
      var self = this;
      this.$nextTick(function () {
        if (self.falconHandoffTimer) clearTimeout(self.falconHandoffTimer);
        self.falconHandoffTimer = setTimeout(function () {
          self.falconHandoffTimer = null;
          if (self.playerPageDestroyed || !self.isFullscreen) return;
          self.isFullscreen = false;
          self.falconHostNonce++;
          self.calculateLayout();
          self.falconExternalHostToken = 'bili-inline-' + self.surfaceGeneration() + '-' + self.falconHostNonce;
          self.$emit('fullscreen-change', { generation: self.surfaceGeneration(), fullscreen: false });
          self.$emit('falcon-inline-request', {
            generation: self.surfaceGeneration(), hostToken: self.falconExternalHostToken,
            width: Math.max(2, Math.floor(Number(self.videoWidth) || 300)),
            height: Math.max(2, Math.floor(Number(self.videoHeight) || 169))
          });
          self.surfaceInputBackend = 'dom';
          self.scheduleHideControls();
          self.emitPlayerState(self.isPlaying ? 'playing' : 'paused');
        }, 64);
      });
    },

    goBack() {
      if (this.embeddedMode && this.isFullscreen) { this.exitFullscreen(); return; }
      if (this.embeddedMode) { this.$emit('embedded-close'); return; }
      this.cleanup();
      this.$emit('close');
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
      // Ignore stale cover/control input while play() is still waiting for a
      // first presentable frame. On Falcon the synchronous native startup can
      // delay a trailing event until the pause control has already mounted.
      if (this.isPlaying && (!this.hasReceivedFrame || this.loading)) return;
      if (this.isPlaying) {
        this.player.pause();
        this.isPlaying = false;
      }
      else {
        if (this.videoEnded || this.currentTime >= this.totalDuration - 1000) { this.player.seek(0); this.resetDanmakuState(); this.videoEnded = false; }
        this.player.resume();
        this.isPlaying = true;
      }
      this.scheduleHideControls();
      this.emitPlayerState(this.isPlaying ? 'playing' : 'paused');
    },

    pauseForGesture() {
      if (!this.player || !this.isPlaying || !this.hasReceivedFrame || this.loading) return false;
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
          self.$emit('seek-result', { sessionGeneration: Number(self.embeddedSession && self.embeddedSession.generation) || 0, ok: false, target: capturedTarget, resumed: resumeAfterSeek });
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
          self.$emit('seek-result', { sessionGeneration: Number(self.embeddedSession && self.embeddedSession.generation) || 0, ok: true, target: capturedTarget, resumed: resumeAfterSeek });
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
      if (!this.falconFallbackFullscreen) {
        this.danmakuBackend = 'dom';
        this.danmakuBackendError = '';
        return false;
      }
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
        result = this.player.configureDanmakuOverlay({ generation: generation, enabled: true, screenWidth: Number(this.screenWidth) || 960, screenHeight: Number(this.screenHeight) || 266, rotation: Number(this.screenVideoRotation) || 0, logicalVisible: { left: nativeVisible.x, top: nativeVisible.y, width: nativeVisible.width, height: nativeVisible.height }, logicalViewport: { left: nativeViewport.x, top: nativeViewport.y, width: nativeViewport.width, height: nativeViewport.height } });
      } catch (e) { result = null; }
      if (result && result.ok && result.backend === 'drm_overlay') {
        this.danmakuBackend = 'drm_overlay'; this.danmakuBackendError = ''; this.danmakuBackendGeneration = generation;
        this.recordDanmakuState('backend', 'ready'); return true;
      }
      // S6 has no spare DRM overlay plane, but its framebuffer video path can
      // still use the Falcon DOM layer once UI and framebuffer coordinates are
      // scaled consistently.  Keep "unsupported" only for non-CVI backends
      // where neither overlay nor the S6 DOM compatibility path is available.
      this.danmakuBackend = result && result.backend === 'unsupported' && !isCvi ? 'unsupported' : 'dom';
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
      var spawnLimit = isCvi ? 2 : 4;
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
      if (isCvi && this.danmakuBackend === 'dom' && this.activeDanmakus.length >= activeLimit) return;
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
      if (this.falconHandoffTimer) clearTimeout(this.falconHandoffTimer);
      if (this.danmakuTimer) clearInterval(this.danmakuTimer);
      if (this.surfaceController && this.surfaceController.isOpen()) {
        try { this.surfaceController.close(this.surfaceGeneration()); } catch (e) {}
      } else if (this.player) { try { this.player.stop(); } catch(e) {} }
      this.surfaceController = null; this.surfaceOpened = false; this.surfaceSuspended = false; this.surfaceSnapshot = null;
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
.top-bar-inline { background-color: transparent; background-image: none; }
.bottom-bar-inline { background-color: transparent; background-image: none; height: 50px; padding-bottom: 4px; }
.play-btn-inline { width: 42px; height: 36px; margin-left: 6px; padding-left: 9px; border-radius: 18px; background-color: rgba(0,0,0,0.58); }
.time-inline { background-color: rgba(0,0,0,0.42); border-radius: 6px; }

.danmaku-layer { position: absolute; top: 0; left: 0; right: 0; bottom: 0; z-index: 4; overflow: hidden; }
.danmaku-item { position: absolute; font-weight: bold; lines: 1; text-overflow: clip; }
.danmaku-badge { position: absolute; top: 8px; right: 12px; background-color: rgba(0,0,0,0.5); border-radius: 10px; padding: 2px 8px; z-index: 8; }
.danmaku-badge-txt { color: #FF6699; font-size: 10px; }
.inline-fullscreen-btn { width: 44px; height: 30px; border-radius: 6px; background-color: rgba(0,0,0,0.55); justify-content: center; align-items: center; margin-left: 4px; }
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
.tap-area { position: absolute; top: 60px; bottom: 60px; left: 0; right: 0; z-index: 6; background-color: rgba(0,0,0,0.01); }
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
.video-seekbar { height: 40px; flex-shrink: 0; }
.cvi-seekbar-shell { position: relative; height: 40px; flex-shrink: 0; justify-content: center; }
.cvi-seekbar-track { position: relative; width: 100%; height: 4px; border-radius: 2px; background-color: rgba(255,255,255,0.30); overflow: visible; }
.cvi-seekbar-active { position: absolute; left: 0; top: 0; height: 4px; border-radius: 2px; background-color: #FF6699; }
.cvi-seekbar-handle { position: absolute; top: -5px; width: 14px; height: 14px; border-radius: 7px; background-color: #ffffff; }
.cvi-seekbar-input { position: absolute; left: 0; top: 0; height: 40px; opacity: 0; }
</style>

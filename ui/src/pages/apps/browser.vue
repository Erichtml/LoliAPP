<template>
  <div class="browser-shell">
    <div class="toolbar">
      <text class="nav-button" @click="goBack">&lt;</text>
      <text class="nav-button" @click="goForward">&gt;</text>
      <text class="url-field" @click="openUrlKeyboard">{{ displayUrl }}</text>
      <text class="nav-button profile-button" @click="toggleViewportProfile">{{ profileLabel }}</text>
      <text class="nav-button" @click="reload">R</text>
      <text class="nav-button" @click="stopLoading">X</text>
    </div>

    <canvas
      ref="browserCanvas"
      :key="canvasKey"
      class="browser-canvas"
      :width="frameWidth"
      :height="frameHeight"
      :style="canvasStyle"
      @click="handleCanvasClick"
      @touchstart="handleCanvasTouchStart"
      @touchmove="handleCanvasTouchMove"
      @touchend="handleCanvasTouchEnd"
      @touchcancel="handleCanvasTouchCancel"
      @longpress="handleCanvasLongPress"
    />

    <div class="status-strip">
      <text class="status-text">{{ statusText }}</text>
    </div>
  </div>
</template>

<script>
import { openKeyboard } from '../../res/base.js'

let browserPlayer = null

const TOOLBAR_HEIGHT = 40
const STATUS_HEIGHT = 0
const DRAG_THRESHOLD = 8
const DEFAULT_PROFILE = 'mobile'
const DRAW_FALLBACK_MS = 16
const STATIC_FORCE_DRAW_MS = 500
const SCROLL_FLUSH_MS = 24
const FLING_INTERVAL_MS = 16
const FLING_DECAY = 0.88
const RESUME_REBIND_DELAYS = [160, 700]
const HIDE_SHUTDOWN_DELAY_MS = 1200
const ENABLE_FLING = false
const USE_NATIVE_TOUCH_SCROLL = true
const START_HTML = `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><style>html,body{margin: 0;width:100%;height:100%;font-family:sans-serif;background:#f3f6f7;color:#17202a}.page{box-sizing:border-box;height:100%;padding: 48px 28px 18px;display:flex;align-items:flex-start;gap:18px}.mark{width:8px;height:70px;background:#ff683d;flex:0 0 auto}.title{font-size:20px;font-weight:700;white-space:nowrap}.sub{margin-top: 8px;font-size:13px;color:#66717c}.dot{width:10px;height:10px;background:#2b6f6a;margin-top:12px}</style></head><body><div class="page"><div class="mark"></div><div><div class="title">WPE Browser</div><div class="sub">Ready</div><div class="dot"></div></div></div></body></html>`
const START_URL = 'https://m.baidu.com/'

function normalizeUrl(url) {
  const value = `${url || ''}`.trim()
  if (!value || value === 'about:start') return START_URL
  const lowerValue = value.toLowerCase()
  if (lowerValue === 'baidu') return START_URL
  if (lowerValue === 'bing') return 'https://www.bing.com/'
  if (value.indexOf('://') >= 0 || value.indexOf('about:') === 0 ||
      value.indexOf('file:') === 0 || value.indexOf('data:') === 0) {
    return value
  }
  if (/\s/.test(value) || value.indexOf('.') < 0) {
    return `https://m.baidu.com/s?word=${encodeURIComponent(value)}`
  }
  const firstToken = value.split(/[/?#]/)[0]
  const host = firstToken.split(':')[0]
  const hostParts = host.split('.').filter(Boolean)
  const isIPv4 = /^\d+\.\d+\.\d+\.\d+$/.test(host)
  if (host === 'baidu.com' || host === 'www.baidu.com') {
    return `https://m.baidu.com/${value.substring(firstToken.length).replace(/^\//, '')}`
  }
  if (hostParts.length === 2 && host !== 'localhost' && !isIPv4) {
    return `https://www.${value}`
  }
  return `https://${value}`
}

function readEventPoint(event, fallbackX, fallbackY) {
  const data = (event && event.data) || event || {}
  const touches = data.changedTouches || data.touches || event.changedTouches || event.touches
  const touch = touches && touches.length ? touches[0] : null
  const source = touch || data
  const x = Number(source.x == null ? source.pageX : source.x)
  const y = Number(source.y == null ? source.pageY : source.y)
  return {
    x: Number.isFinite(x) ? x : fallbackX,
    y: Number.isFinite(y) ? y : fallbackY,
  }
}

function displayUrlFor(url) {
  if (`${url || ''}`.indexOf('data:text/html') === 0) return 'about:start'
  return url || 'about:blank'
}

function isDisplayableUrl(url) {
  const value = `${url || ''}`.trim()
  const colon = value.indexOf(':')
  if (colon < 0) return true
  const scheme = value.substring(0, colon).toLowerCase()
  return ['http', 'https', 'about', 'data', 'file', 'blob', 'javascript'].indexOf(scheme) >= 0
}

function fallbackCanvasSize() {
  const deviceWidth = Number($falcon.env.deviceWidth)
  const deviceHeight = Number($falcon.env.deviceHeight)
  const theme = $falcon.env.custom && $falcon.env.custom.theme
  const rotated = typeof theme === 'string' && (theme.indexOf('90') >= 0 || theme.indexOf('270') >= 0)
  if (rotated && deviceWidth < deviceHeight) {
    return {
      width: deviceHeight || 1210,
      height: Math.max(1, (deviceWidth || 568) - TOOLBAR_HEIGHT - STATUS_HEIGHT),
    }
  }
  return {
    width: deviceWidth || 1210,
    height: Math.max(1, (deviceHeight || 568) - TOOLBAR_HEIGHT - STATUS_HEIGHT),
  }
}

export default {
  name: 'index',
  data() {
    const initialCanvasSize = fallbackCanvasSize()
    return {
      url: START_URL,
      frameWidth: initialCanvasSize.width,
      frameHeight: initialCanvasSize.height,
      canvasKey: 0,
      imageData: null,
      canvasContext: null,
      initialized: false,
      initializing: false,
      initToken: 0,
      surfaceRebinding: false,
      needsSurfaceRebind: false,
      resumeRebindTimers: [],
      statusText: 'Initializing',
      viewportProfile: DEFAULT_PROFILE,
      nativeUrl: START_URL,
      pageTitle: '',
      loadProgress: 0,
      drawHandler: null,
      drawTimer: null,
      statePollTimer: null,
      lastStatePayload: '',
      stateHandler: null,
      errorHandler: null,
      appShowHandler: null,
      appHideHandler: null,
      hideShutdownTimer: null,
      suppressHideShutdown: false,
      pendingOverlayRecovery: false,
      pendingOverlayAction: null,
      lastOpenToken: '',
      latestLaunchOptions: null,
      lastEditableKeyboardAt: 0,
      touchStart: null,
      lastTouch: null,
      nativeTouchActive: false,
      nativeTouchPoint: null,
      draggingCanvas: false,
      suppressNextClick: false,
      scrollDeltaY: 0,
      scrollPoint: null,
      scrollFlushTimer: null,
      lastScrollFlushAt: 0,
      scrollMode: 'native',
      scrollProbeTimer: null,
      scrollProbeFrame: -1,
      scrollProbeDelta: 0,
      touchSamples: [],
      flingTimer: null,
      flingVelocity: 0,
      flingPoint: null,
      bridgeModule: null,
      shuttingDown: false,
    }
  },
  computed: {
    displayUrl() {
      return displayUrlFor(this.nativeUrl || this.url)
    },

    profileLabel() {
      return this.viewportProfile === 'desktopFit' ? 'D' : 'M'
    },

    canvasStyle() {
      return {
        width: `${this.frameWidth}px`,
        height: `${this.frameHeight}px`,
      }
    },
  },
  mounted() {
    this.shuttingDown = false
    this.latestLaunchOptions = (this.$page && (this.$page.newOptions || this.$page.loadOptions)) || null
    const launchRequest = this.readLaunchRequest()
    const initialUrl = launchRequest.url
    if (initialUrl) {
      this.url = initialUrl
    }
    this.nativeUrl = this.url
    this.lastOpenToken = launchRequest.openToken
    this.initBridgePlayer()
    // The native webuiPlayer is a process-level singleton; if a previous
    // browser page left a webView alive (e.g. the user backed out without
    // unload firing) we would otherwise see its last frame on cold mount.
    // Forcibly tear it down before reinitializing.
    try {
      if (browserPlayer && browserPlayer.shutdown) {
        browserPlayer.shutdown()
      }
    } catch (e) {
      console.error(`browser mounted shutdown failed ${e}`)
    }
    this.bindAppLifecycleEvents()
    this.startBrowserInit()
  },
  beforeDestroy() {
    this.cancelHideShutdown()
    this.unbindAppLifecycleEvents()
    this.releaseBrowser()
    try {
      if (browserPlayer && browserPlayer.terminateChildren) {
        browserPlayer.terminateChildren()
      }
    } catch (e) {
      console.error(`browser beforeDestroy terminateChildren failed ${e}`)
    }
  },
  methods: {
    initBridgePlayer() {
      try {
        let M = null
        try { M = require('bridge') } catch (e) {}
        if (!M && typeof bridge !== 'undefined') M = bridge
        this.bridgeModule = M
        const actual = M && M.default ? M.default : M
        const player = (actual && actual.webuiPlayer) || (M && M.webuiPlayer) || null
        if (player) {
          browserPlayer = player
          return true
        }
      } catch (err) {
        console.error(`browser bridge init failed ${err}`)
      }
      browserPlayer = null
      return false
    },

    ensureBrowserPlayer(notify = true) {
      this.statusText = 'DBG ensure player'
      if (browserPlayer) return true
      if (this.initBridgePlayer()) return true
      this.statusText = 'webuiPlayer unavailable'
      if (notify && typeof $falcon !== 'undefined' && $falcon && typeof $falcon.toast === 'function') {
        try { $falcon.toast('webuiPlayer unavailable') } catch (e) {}
      }
      console.error('browser bridge missing webuiPlayer export')
      return false
    },

    bindAppLifecycleEvents() {
      if (!this.$page || !this.$page.on || this.appShowHandler) return
      this.appShowHandler = () => this.onShow()
      this.appHideHandler = () => this.onHide()
      try {
        this.$page.on('browser_app_show', this.appShowHandler)
        this.$page.on('browser_app_hide', this.appHideHandler)
      } catch (err) {
        console.error(`browser app lifecycle bind failed ${err}`)
      }
    },

    unbindAppLifecycleEvents() {
      if (!this.$page || !this.$page.off) return
      try {
        if (this.appShowHandler) {
          this.$page.off('browser_app_show', this.appShowHandler)
        }
        if (this.appHideHandler) {
          this.$page.off('browser_app_hide', this.appHideHandler)
        }
      } catch (err) {
        console.error(`browser app lifecycle unbind failed ${err}`)
      }
      this.appShowHandler = null
      this.appHideHandler = null
    },

    readLaunchRequest() {
      const page = this.$page || {}
      const app = typeof $falcon !== 'undefined' && $falcon.$app
      const candidates = [
        this.latestLaunchOptions,
        page.loadOptions,
        page.newOptions,
        app && app.launchOptions,
      ]
      let url = ''
      let openToken = ''
      for (let i = 0; i < candidates.length; i += 1) {
        const options = candidates[i] || {}
        if (!openToken && options.openToken != null) {
          openToken = String(options.openToken)
        }
        const raw = options.url || options.href || options.u
        if (!url && raw) {
          try {
            url = normalizeUrl(decodeURIComponent(`${raw}`))
          } catch (err) {
            url = normalizeUrl(raw)
          }
        }
      }
      return {
        url: url,
        openToken: openToken,
      }
    },

    applyFreshLaunchRequest(launchRequest, source) {
      if (!launchRequest.openToken || launchRequest.openToken === this.lastOpenToken) return false
      const currentToken = String(launchRequest.openToken).slice(-6)
      const lastToken = this.lastOpenToken ? String(this.lastOpenToken).slice(-6) : '-'
      this.statusText = `DBG ${source} ${currentToken}/${lastToken}`
      this.lastOpenToken = launchRequest.openToken
      if (launchRequest.url) {
        this.url = launchRequest.url
        this.nativeUrl = launchRequest.url
      }
      this.pendingOverlayRecovery = false
      this.pendingOverlayAction = null
      this.releaseBrowser()
      this.startBrowserInit(true)
      return true
    },

    startBrowserInit(force = false) {
      this.statusText = `DBG startInit f=${force ? 1 : 0}`
      this.shuttingDown = false
      if (!this.ensureBrowserPlayer(false)) return
      if (this.initializing || (this.initialized && !force)) return
      const token = this.initToken + 1
      this.initToken = token
      this.initializing = true
      this.initBrowser(token).then(() => {
        if (this.initToken === token) this.initializing = false
      }).catch((err) => {
        if (this.initToken === token) this.initializing = false
        this.statusText = `Init failed: ${err && err.message ? err.message : err}`
        console.error(`browser init failed ${err}`)
      })
    },

    async initBrowser(token) {
      try {
        this.statusText = `DBG init enter t=${token}`
        const size = await this.resolveCanvasSize()
        this.statusText = `DBG size ${size.width}x${size.height}`
        if (token && token !== this.initToken) return
        if (size.width !== this.frameWidth || size.height !== this.frameHeight) {
          this.frameWidth = size.width
          this.frameHeight = size.height
          this.canvasKey += 1
        }
        await this.nextTick()
        await this.nextTick()
        this.statusText = 'DBG nextTick ok'
        if (token && token !== this.initToken) return

        const probeBuffer = new ArrayBuffer(this.frameWidth * this.frameHeight * 4)
        const canvas = this.$refs.browserCanvas
        if (canvas) {
          canvas.width = this.frameWidth
          canvas.height = this.frameHeight
        }
        let ctx = null
        let imageData = null
        let buffer = probeBuffer
        try {
          ctx = typeof createCanvasContext === 'function'
            ? createCanvasContext(canvas)
            : canvas.getContext('2d')
          ctx.fillStyle = '#ffffff'
          ctx.fillRect(0, 0, this.frameWidth, this.frameHeight)
          imageData = ctx.getImageData(0, 0, this.frameWidth, this.frameHeight)
          buffer = imageData.buffer || imageData.data.buffer || probeBuffer
        } catch (canvasErr) {
          console.error(`browser canvas buffer unavailable ${canvasErr}`)
          this.statusText = 'DBG canvas error'
        }
        this.statusText = `DBG canvas ${ctx ? 'ctx' : 'noctx'} ${imageData ? 'img' : 'noimg'}`

        this.canvasContext = ctx
        this.imageData = imageData
        this.nativeUrl = this.url
        this.lastDrawFrame = -1
        this.lastEventDrawAt = 0
        this.lastStaticForceDrawAt = 0
        this.drawHandler = () => {
          this.drawFrameFromEvent()
        }
        this.stateHandler = (payload) => {
          this.handleNativeState(payload)
        }
        this.errorHandler = (message) => {
          this.handleError(message)
        }

        if (browserPlayer.setViewportProfile) {
          browserPlayer.setViewportProfile(this.viewportProfile)
        }
        this.statusText = 'DBG native setup'
        browserPlayer.setVideoInfo(this.frameWidth, this.frameHeight)
        browserPlayer.setImageDataBuffer(buffer)
        browserPlayer.setFrameInterval(16)
        browserPlayer.loadUrl(this.url)

        this.initialized = true
        try {
          if (browserPlayer.onDrawFrame && browserPlayer.onDrawFrame.on) {
            browserPlayer.onDrawFrame.on(this.drawHandler)
          }
          if (browserPlayer.onStateChanged && browserPlayer.onStateChanged.on) {
            browserPlayer.onStateChanged.on(this.stateHandler)
          }
          if (browserPlayer.onError && browserPlayer.onError.on) {
            browserPlayer.onError.on(this.errorHandler)
          }
        } catch (eventErr) {
          console.error(`browser event bind failed ${eventErr}`)
        }
        this.statusText = 'DBG start native'
        this.startDrawPump()
        this.startStatePoller()
        const started = browserPlayer.start()
        if (!started) {
          this.statusText = 'WPE blocked'
        } else if (this.$page && this.$page.setTimeout) {
          this.$page.setTimeout(() => {
            if (this.statusText === 'Starting WPE') {
              this.statusText = 'Running'
            }
          }, 800)
        }
      } catch (err) {
        this.statusText = `Init failed: ${err && err.message ? err.message : err}`
        console.error(`browser init failed ${err}`)
      } finally {
        if (token && token === this.initToken) {
          this.initializing = false
        }
      }
    },

    async rebindCanvasSurface() {
      if (this.surfaceRebinding) return
      this.surfaceRebinding = true
      try {
        const size = await this.resolveCanvasSize()
        const sizeChanged = size.width !== this.frameWidth || size.height !== this.frameHeight
        if (sizeChanged) {
          this.frameWidth = size.width
          this.frameHeight = size.height
          await this.nextTick()
        }

        const probeBuffer = new ArrayBuffer(this.frameWidth * this.frameHeight * 4)
        const canvas = this.$refs.browserCanvas
        if (!canvas) return
        if (sizeChanged) {
          canvas.width = this.frameWidth
          canvas.height = this.frameHeight
        }
        let ctx = this.canvasContext
        let imageData = null
        let buffer = probeBuffer
        try {
          if (!ctx) {
            ctx = typeof createCanvasContext === 'function'
              ? createCanvasContext(canvas)
              : canvas.getContext('2d')
          }
          // Preserve existing pixels — do NOT fillRect white. The canvas
          // still holds the previous frame and we want the user to keep
          // seeing it while WPE produces the next one.
          imageData = ctx.getImageData(0, 0, this.frameWidth, this.frameHeight)
          buffer = imageData.buffer || imageData.data.buffer || probeBuffer
        } catch (canvasErr) {
          console.error(`browser canvas rebind failed ${canvasErr}`)
        }
        if (!ctx || !imageData) return

        this.canvasContext = ctx
        this.imageData = imageData
        this.lastDrawFrame = -1
        this.lastEventDrawAt = 0
        this.lastStaticForceDrawAt = 0
        if (sizeChanged) {
          browserPlayer.setVideoInfo(this.frameWidth, this.frameHeight)
        }
        browserPlayer.setImageDataBuffer(buffer)
        browserPlayer.setFrameInterval(16)
        if (browserPlayer.start) browserPlayer.start()
        this.startDrawPump()
        this.startStatePoller()
        this.drawFrameIfNeeded(true)
        this.needsSurfaceRebind = false
      } catch (err) {
        console.error(`browser surface rebind error ${err}`)
      } finally {
        this.surfaceRebinding = false
      }
    },

    scheduleResumeRecovery() {
      this.cancelResumeRecovery()
      this.rebindCanvasSurface()
      RESUME_REBIND_DELAYS.forEach((delay) => {
        const timer = this.scheduleTimeout(() => {
          this.resumeRebindTimers = this.resumeRebindTimers.filter((item) => item !== timer)
          if (!this.initialized) return
          this.ensureBrowserRunning()
          this.rebindCanvasSurface()
        }, delay)
        this.resumeRebindTimers.push(timer)
      })
    },

    cancelResumeRecovery() {
      if (!this.resumeRebindTimers.length) return
      this.resumeRebindTimers.forEach((timer) => this.clearScheduledTimeout(timer))
      this.resumeRebindTimers = []
    },

    nextTick() {
      return new Promise((resolve) => setTimeout(resolve, 0))
    },

    async resolveCanvasSize() {
      let rectResult = null
      try {
        rectResult = this.$page.$dom.getComponentRect(this.$refs.browserCanvas)
        if (rectResult && rectResult.then) {
          rectResult = await Promise.race([
            rectResult,
            new Promise((resolve) => setTimeout(() => resolve(null), 300)),
          ])
        }
      } catch (err) {
        console.error(`getComponentRect failed ${err}`)
      }

      const size = rectResult && (rectResult.size || rectResult)
      const width = Math.round(Number(size && size.width))
      const height = Math.round(Number(size && size.height))
      if (width > 0 && height > 0) {
        return { width, height }
      }

      return fallbackCanvasSize()
    },

    releaseBrowser() {
      this.cancelHideShutdown()
      this.shuttingDown = true
      this.initToken += 1
      this.initializing = false
      this.cancelScrollTimers()
      this.clearScrollProbeTimer()
      this.cancelFling()
      this.cancelResumeRecovery()
      this.stopDrawPump()
      this.stopStatePoller()
      // The MiniApp runtime can destroy/recreate page JS while the native
      // module singleton remains visible. Stopping WPE here leaves a blank
      // canvas after that transient lifecycle path.
      const player = browserPlayer
      if (!player) {
        this.initialized = false
        this.canvasContext = null
        this.imageData = null
        this.needsSurfaceRebind = false
        this.surfaceRebinding = false
        return
      }
      if (this.drawHandler && player.onDrawFrame && player.onDrawFrame.off) {
        player.onDrawFrame.off(this.drawHandler)
        this.drawHandler = null
      }
      if (this.stateHandler && player.onStateChanged && player.onStateChanged.off) {
        player.onStateChanged.off(this.stateHandler)
        this.stateHandler = null
      }
      if (this.errorHandler && player.onError && player.onError.off) {
        player.onError.off(this.errorHandler)
        this.errorHandler = null
      }
      try {
        if (player.shutdown) {
          player.shutdown()
        } else if (player.stop) {
          player.stop()
        }
      } catch (err) {
      }
      this.initialized = false
      this.canvasContext = null
      this.imageData = null
      this.needsSurfaceRebind = false
      this.surfaceRebinding = false
    },

    drawFrameIfNeeded(force) {
      if (!this.canvasContext || !this.imageData) return
      let frame = this.lastDrawFrame + 1
      if (browserPlayer.getFrameCounter) {
        try {
          const nativeFrame = Number(browserPlayer.getFrameCounter())
          frame = Number.isFinite(nativeFrame) ? nativeFrame : this.lastDrawFrame + 1
        } catch (err) {
          frame = this.lastDrawFrame + 1
        }
      }
      if (!force && frame === this.lastDrawFrame) return
      this.lastDrawFrame = frame
      this.lastStaticForceDrawAt = Date.now()
      this.canvasContext.putImageData(this.imageData, 0, 0)
    },

    drawFrameFromEvent() {
      if (!this.canvasContext || !this.imageData) return
      const now = Date.now()
      if (now - this.lastEventDrawAt < 8) return
      this.lastEventDrawAt = now
      this.drawFrameIfNeeded(now - this.lastStaticForceDrawAt >= STATIC_FORCE_DRAW_MS)
    },

    startDrawPump() {
      if (this.drawTimer || !this.drawHandler) return
      const createTimer = this.$page && this.$page.setInterval
        ? (fn, ms) => this.$page.setInterval(fn, ms)
        : (fn, ms) => setInterval(fn, ms)
      this.drawTimer = createTimer(() => {
        if (this.initialized && this.drawHandler) {
          this.drawHandler()
        }
      }, DRAW_FALLBACK_MS)
    },

    startStatePoller() {
      if (this.statePollTimer) return
      const createTimer = this.$page && this.$page.setInterval
        ? (fn, ms) => this.$page.setInterval(fn, ms)
        : (fn, ms) => setInterval(fn, ms)
      this.statePollTimer = createTimer(() => {
        if (!this.initialized || !browserPlayer.getState) return
        try {
          this.handleNativeState(browserPlayer.getState())
        } catch (err) {
          console.error(`browser state poll failed ${err}`)
        }
      }, 500)
    },

    stopStatePoller() {
      if (!this.statePollTimer) return
      if (this.$page && this.$page.clearInterval) {
        this.$page.clearInterval(this.statePollTimer)
      } else {
        clearInterval(this.statePollTimer)
      }
      this.statePollTimer = null
    },

    stopDrawPump() {
      if (!this.drawTimer) return
      if (this.$page && this.$page.clearInterval) {
        this.$page.clearInterval(this.drawTimer)
      } else {
        clearInterval(this.drawTimer)
      }
      this.drawTimer = null
    },

    ensureBrowserRunning() {
      if (!this.ensureBrowserPlayer(false)) return
      if (!this.initialized) return
      this.startDrawPump()
      this.startStatePoller()
      try {
        if (!browserPlayer.isRunning || !browserPlayer.isRunning()) {
          const started = browserPlayer.start()
          if (started) {
            this.statusText = 'Running'
            this.drawFrameIfNeeded(true)
          }
        }
      } catch (err) {
        console.error(`browser resume failed ${err}`)
      }
    },

    onShow() {
      const launchRequest = this.readLaunchRequest()
      this.cancelHideShutdown()
      this.shuttingDown = false
      if (this.applyFreshLaunchRequest(launchRequest, 'cold')) {
        return
      }
      if (this.pendingOverlayRecovery) {
        this.finishPendingOverlayRecovery()
        return
      }
      if (this.initialized) {
        this.ensureBrowserRunning()
        this.scheduleResumeRecovery()
      } else {
        this.startBrowserInit()
      }
    },

    onNewOptions(options) {
      this.latestLaunchOptions = options || null
      const launchRequest = this.readLaunchRequest()
      this.applyFreshLaunchRequest(launchRequest, 'newopt')
    },

    onHide() {
      if (this.initialized) {
        this.cancelScrollTimers()
        this.clearScrollProbeTimer()
        this.cancelFling()
        this.cancelResumeRecovery()
        this.needsSurfaceRebind = true
        if (!this.suppressHideShutdown) {
          this.scheduleHideShutdown()
        }
        // MiniApp can emit hide for transient overlays/focus changes while the
        // page remains visible, so shutdown is delayed and cancellable on show.
      }
    },

    onUnload() {
      this.shuttingDown = true
      this.releaseBrowser()
      // The native webuiPlayer is a process-level singleton — the renderer
      // thread and webView stay alive after release. WPEWebProcess /
      // WPENetworkProcess would otherwise remain running and the device locks
      // up if the user hits the power button. Tell native to kill them; WebKit
      // will respawn them automatically on the next mount.
      try {
        if (browserPlayer && browserPlayer.terminateChildren) {
          browserPlayer.terminateChildren()
        }
      } catch (e) {
        console.error(`browser terminateChildren failed ${e}`)
      }
    },

    scheduleHideShutdown() {
      this.cancelHideShutdown()
      this.hideShutdownTimer = this.scheduleTimeout(() => {
        this.hideShutdownTimer = null
        if (!this.initialized && !this.initializing) return
        this.shuttingDown = true
        this.releaseBrowser()
        try {
          if (browserPlayer && browserPlayer.terminateChildren) {
            browserPlayer.terminateChildren()
          }
        } catch (e) {
          console.error(`browser hideShutdown terminateChildren failed ${e}`)
        }
      }, HIDE_SHUTDOWN_DELAY_MS)
    },

    cancelHideShutdown() {
      if (!this.hideShutdownTimer) return
      this.clearScheduledTimeout(this.hideShutdownTimer)
      this.hideShutdownTimer = null
    },

    recoverAfterExternalOverlay() {
      this.cancelHideShutdown()
      if (this.initialized) {
        this.ensureBrowserRunning()
        this.scheduleResumeRecovery()
      } else {
        this.startBrowserInit(true)
      }
    },

    finishPendingOverlayRecovery() {
      const action = this.pendingOverlayAction
      this.pendingOverlayRecovery = false
      this.pendingOverlayAction = null
      this.recoverAfterExternalOverlay()
      if (!action) return
      this.applyPendingOverlayAction(action)
    },

    applyPendingOverlayAction(action, attempt = 0) {
      if (!action) return
      const ready = !!browserPlayer && !!this.initialized
      if (!ready) {
        if (attempt >= 8) return
        this.scheduleTimeout(() => this.applyPendingOverlayAction(action, attempt + 1), 120)
        return
      }
      try {
        this.ensureBrowserRunning()
        if (action.type === 'loadUrl') {
          const url = action.value
          this.url = url
          this.nativeUrl = url
          this.scrollMode = 'native'
          browserPlayer.loadUrl(url)
          this.statusText = `Loading ${url}`
          return
        }
        if (action.type === 'insertText') {
          browserPlayer.insertText(action.value)
          this.statusText = 'Text inserted'
        }
      } catch (err) {
        if (attempt < 8) {
          this.scheduleTimeout(() => this.applyPendingOverlayAction(action, attempt + 1), 120)
          return
        }
        if (action.type === 'loadUrl') {
          this.statusText = `Load failed: ${err}`
        } else if (action.type === 'insertText') {
          this.statusText = `Text failed: ${err}`
        }
      }
    },

    async openUrlKeyboard() {
      if (!this.ensureBrowserPlayer()) return
      this.ensureBrowserRunning()
      const currentUrl = this.nativeUrl || this.url
      this.suppressHideShutdown = true
      this.cancelHideShutdown()
      this.pendingOverlayRecovery = true
      this.pendingOverlayAction = null
      let text = null
      try {
        text = await openKeyboard(
          currentUrl === 'about:blank' || `${currentUrl}`.indexOf('data:text/html') === 0
            ? ''
            : displayUrlFor(currentUrl)
        )
      } finally {
        this.suppressHideShutdown = false
      }
      if (text == null) {
        this.statusText = 'Keyboard cancelled'
        this.pendingOverlayAction = null
        this.pendingOverlayRecovery = false
        return
      }

      const url = normalizeUrl(text)
      if (url === this.url) {
        this.pendingOverlayAction = null
        this.pendingOverlayRecovery = false
        return
      }
      const action = { type: 'loadUrl', value: url }
      this.applyPendingOverlayAction(action)
      this.pendingOverlayAction = null
    },

    handleCanvasClick(event) {
      if (this.suppressNextClick) {
        this.suppressNextClick = false
        return
      }
      this.ensureBrowserRunning()
      const point = readEventPoint(event, this.frameWidth / 2, this.frameHeight / 2)
      browserPlayer.dispatchClick(point.x, point.y)
    },

    handleCanvasTouchStart(event) {
      this.ensureBrowserRunning()
      this.flushPendingScroll()
      this.cancelFling()
      const point = this.clampCanvasPoint(readEventPoint(event, this.frameWidth / 2, this.frameHeight / 2))
      this.touchStart = point
      this.lastTouch = point
      this.nativeTouchActive = false
      this.touchSamples = [{ x: point.x, y: point.y, t: Date.now() }]
      this.draggingCanvas = false
    },

    handleCanvasTouchMove(event) {
      if (!this.lastTouch) return
      const point = this.clampCanvasPoint(readEventPoint(event, this.lastTouch.x, this.lastTouch.y))
      const totalY = this.touchStart ? Math.abs(point.y - this.touchStart.y) : 0
      const totalX = this.touchStart ? Math.abs(point.x - this.touchStart.x) : 0
      const deltaY = this.lastTouch.y - point.y
      const shouldDrag = totalY > DRAG_THRESHOLD || totalX > DRAG_THRESHOLD
      if (USE_NATIVE_TOUCH_SCROLL && shouldDrag && this.hasNativeTouch()) {
        if (!this.nativeTouchActive) {
          const start = this.touchStart || this.lastTouch || point
          browserPlayer.dispatchTouchStart(start.x, start.y)
          this.nativeTouchActive = true
        }
        this.queueNativeTouchMove(point, totalY > DRAG_THRESHOLD ? deltaY : 0)
      } else if (shouldDrag && Math.abs(deltaY) >= 2 && browserPlayer.dispatchScroll) {
        this.queueScroll(point, deltaY)
      }
      if (shouldDrag) {
        this.draggingCanvas = true
        this.suppressNextClick = true
      }
      this.lastTouch = point
      this.recordTouchSample(point)
    },

    handleCanvasTouchEnd(event) {
      const point = this.clampCanvasPoint(readEventPoint(event, this.frameWidth / 2, this.frameHeight / 2))
      this.flushPendingScroll()
      if (this.nativeTouchActive) {
        browserPlayer.dispatchTouchEnd(point.x, point.y)
        if (this.draggingCanvas) {
          this.startFling(point)
        } else {
          this.sendScrollEnd(point)
        }
        this.suppressNextClick = true
      } else if (!this.draggingCanvas) {
        if (USE_NATIVE_TOUCH_SCROLL && this.hasNativeTouch()) {
          browserPlayer.dispatchTouchStart(point.x, point.y)
          browserPlayer.dispatchTouchEnd(point.x, point.y)
        }
        browserPlayer.dispatchClick(point.x, point.y)
        this.suppressNextClick = true
      } else {
        this.startFling(point)
      }
      this.touchStart = null
      this.lastTouch = null
      this.nativeTouchActive = false
      this.draggingCanvas = false
    },

    handleCanvasTouchCancel() {
      if (this.nativeTouchActive && this.lastTouch) {
        browserPlayer.dispatchTouchEnd(this.lastTouch.x, this.lastTouch.y)
        this.sendScrollEnd(this.lastTouch)
      }
      this.cancelScrollTimers()
      this.cancelFling()
      this.touchStart = null
      this.lastTouch = null
      this.nativeTouchActive = false
      this.draggingCanvas = false
    },

    handleCanvasLongPress(event) {
      this.handleCanvasClick(event)
    },

    scheduleTimeout(fn, ms) {
      return this.$page && this.$page.setTimeout
        ? this.$page.setTimeout(fn, ms)
        : setTimeout(fn, ms)
    },

    clearScheduledTimeout(id) {
      if (!id) return
      if (this.$page && this.$page.clearTimeout) {
        this.$page.clearTimeout(id)
      } else {
        clearTimeout(id)
      }
    },

    hasNativeTouch() {
      return Boolean(
        browserPlayer.dispatchTouchStart &&
        browserPlayer.dispatchTouchMove &&
        browserPlayer.dispatchTouchEnd
      )
    },

    clampCanvasPoint(point) {
      const maxX = Math.max(0, this.frameWidth - 1)
      const maxY = Math.max(0, this.frameHeight - 1)
      const x = Math.max(0, Math.min(maxX, Math.round(Number(point && point.x) || 0)))
      const y = Math.max(0, Math.min(maxY, Math.round(Number(point && point.y) || 0)))
      return { x, y }
    },

    queueNativeTouchMove(point, deltaY) {
      this.nativeTouchPoint = point
      // Native touch_move events already produce scroll inside WebKit. Do not
      // also queue a pointer-axis scroll for the same gesture — it caused
      // double-stepping ("scroll convulsions") because both code paths drove
      // the same scroll container.
      this.scrollPoint = null
      this.scrollDeltaY = 0
      const now = Date.now()
      if (now - this.lastScrollFlushAt >= SCROLL_FLUSH_MS) {
        this.flushPendingScroll()
        return
      }
      if (this.scrollFlushTimer) return
      this.scrollFlushTimer = this.scheduleTimeout(() => {
        this.flushPendingScroll()
      }, SCROLL_FLUSH_MS)
    },

    queueScroll(point, deltaY) {
      this.scrollPoint = point
      this.scrollDeltaY += deltaY
      const now = Date.now()
      if (now - this.lastScrollFlushAt >= SCROLL_FLUSH_MS) {
        this.flushPendingScroll()
        return
      }
      if (this.scrollFlushTimer) return
      this.scrollFlushTimer = this.scheduleTimeout(() => {
        this.flushPendingScroll()
      }, SCROLL_FLUSH_MS)
    },

    flushPendingScroll() {
      if (this.scrollFlushTimer) {
        this.clearScheduledTimeout(this.scrollFlushTimer)
        this.scrollFlushTimer = null
      }
      this.lastScrollFlushAt = Date.now()
      const point = this.scrollPoint
      const deltaY = this.scrollDeltaY
      const nativePoint = this.nativeTouchPoint
      this.scrollPoint = null
      this.scrollDeltaY = 0
      this.nativeTouchPoint = null
      if (nativePoint && this.nativeTouchActive && browserPlayer.dispatchTouchMove) {
        browserPlayer.dispatchTouchMove(nativePoint.x, nativePoint.y)
      }
      if (!point || Math.abs(deltaY) < 1) return
      this.sendScrollDelta(point, Math.round(deltaY))
    },

    cancelScrollTimers() {
      if (this.scrollFlushTimer) {
        this.clearScheduledTimeout(this.scrollFlushTimer)
        this.scrollFlushTimer = null
      }
      this.scrollPoint = null
      this.scrollDeltaY = 0
      this.nativeTouchPoint = null
      this.lastScrollFlushAt = 0
    },

    readFrameCounter() {
      if (!browserPlayer.getFrameCounter) return -1
      try {
        const frame = Number(browserPlayer.getFrameCounter())
        return Number.isFinite(frame) ? frame : -1
      } catch (err) {
        return -1
      }
    },

    clearScrollProbeTimer() {
      if (this.scrollProbeTimer) {
        this.clearScheduledTimeout(this.scrollProbeTimer)
        this.scrollProbeTimer = null
      }
      this.scrollProbeFrame = -1
      this.scrollProbeDelta = 0
    },

    armNativeScrollProbe(deltaY) {
      if (this.scrollMode !== 'native' || !browserPlayer.dispatchDomScroll || !browserPlayer.dispatchScroll) return
      this.scrollProbeDelta += Math.abs(deltaY)
      if (this.scrollProbeFrame < 0) {
        this.scrollProbeFrame = this.readFrameCounter()
      }
      if (this.scrollProbeTimer) return
      this.scrollProbeTimer = this.scheduleTimeout(() => {
        this.scrollProbeTimer = null
        const before = this.scrollProbeFrame
        const movedEnough = this.scrollProbeDelta >= 32
        this.scrollProbeFrame = -1
        this.scrollProbeDelta = 0
        if (!movedEnough || before < 0) return
        const after = this.readFrameCounter()
        if (after <= before) {
          this.scrollMode = 'dom'
          this.statusText = 'Scroll fallback'
        }
      }, 260)
    },

    recordTouchSample(point) {
      const now = Date.now()
      this.touchSamples.push({ x: point.x, y: point.y, t: now })
      const cutoff = now - 180
      this.touchSamples = this.touchSamples.filter((sample) => sample.t >= cutoff).slice(-8)
    },

    startFling(point) {
      if (!ENABLE_FLING) {
        this.sendScrollEnd(point)
        return
      }
      if ((!browserPlayer.dispatchDomScroll && !browserPlayer.dispatchScroll) || this.touchSamples.length < 2) return
      const last = this.touchSamples[this.touchSamples.length - 1]
      let first = this.touchSamples[0]
      for (let i = this.touchSamples.length - 2; i >= 0; i -= 1) {
        if (last.t - this.touchSamples[i].t >= 35) {
          first = this.touchSamples[i]
          break
        }
      }
      const elapsed = Math.max(1, last.t - first.t)
      const velocity = (first.y - last.y) / elapsed
      if (Math.abs(velocity) < 0.08) {
        this.sendScrollEnd(point)
        return
      }

      this.flingPoint = point || last
      this.flingVelocity = Math.max(-5, Math.min(5, velocity))
      const tick = () => {
        const deltaY = this.flingVelocity * FLING_INTERVAL_MS
        if (!this.flingPoint || Math.abs(deltaY) < 1.2) {
          const endPoint = this.flingPoint
          this.cancelFling(false)
          this.sendScrollEnd(endPoint)
          return
        }
        this.sendScrollDelta(this.flingPoint, Math.max(-80, Math.min(80, Math.round(deltaY))))
        this.flingVelocity *= FLING_DECAY
        this.flingTimer = this.scheduleTimeout(tick, FLING_INTERVAL_MS)
      }
      this.flingTimer = this.scheduleTimeout(tick, FLING_INTERVAL_MS)
    },

    sendScrollEnd(point) {
      if (!point) return
      if (browserPlayer.dispatchScrollEnd) {
        browserPlayer.dispatchScrollEnd(point.x, point.y)
      } else if (browserPlayer.dispatchScroll) {
        browserPlayer.dispatchScroll(point.x, point.y, 0)
      }
    },

    sendScrollDelta(point, deltaY) {
      if (!point || !deltaY) return
      if (this.scrollMode === 'dom' && browserPlayer.dispatchDomScroll) {
        browserPlayer.dispatchDomScroll(point.x, point.y, deltaY)
      } else if (browserPlayer.dispatchScroll) {
        browserPlayer.dispatchScroll(point.x, point.y, deltaY)
        this.armNativeScrollProbe(deltaY)
      } else if (browserPlayer.dispatchDomScroll) {
        browserPlayer.dispatchDomScroll(point.x, point.y, deltaY)
      }
    },

    cancelFling(sendEnd = true) {
      const point = this.flingPoint
      if (this.flingTimer) {
        this.clearScheduledTimeout(this.flingTimer)
        this.flingTimer = null
      }
      if (sendEnd && point) {
        this.sendScrollEnd(point)
      }
      this.flingVelocity = 0
      this.flingPoint = null
    },

    async openPageTextKeyboard() {
      const now = Date.now()
      if (now - this.lastEditableKeyboardAt < 800) return
      this.lastEditableKeyboardAt = now
      this.statusText = 'DBG editable keyboard open'
      this.suppressHideShutdown = true
      this.cancelHideShutdown()
      this.pendingOverlayRecovery = true
      this.pendingOverlayAction = null
      let text = null
      try {
        text = await openKeyboard('')
      } finally {
        this.suppressHideShutdown = false
      }
      if (text == null) {
        this.statusText = 'Keyboard cancelled'
        this.pendingOverlayAction = null
        this.pendingOverlayRecovery = false
        return
      }
      if (!text) {
        this.pendingOverlayAction = null
        this.pendingOverlayRecovery = false
        return
      }
      const action = { type: 'insertText', value: text }
      // Always apply directly — don't wait for onShow/finishPendingOverlayRecovery.
      // insertText posts to the WebKit main loop and needs the webView (which is
      // still alive), not the canvas. finishPendingOverlayRecovery still handles
      // surface rebind when/if onShow fires.
      this.applyPendingOverlayAction(action)
      this.pendingOverlayAction = null
    },

    goBack() {
      if (!this.ensureBrowserPlayer()) return
      this.ensureBrowserRunning()
      browserPlayer.goBack()
    },

    goForward() {
      if (!this.ensureBrowserPlayer()) return
      this.ensureBrowserRunning()
      browserPlayer.goForward()
    },

    applyViewportProfile(profile) {
      this.viewportProfile = profile === 'desktopFit' ? 'desktopFit' : 'mobile'
      if (!browserPlayer.setViewportProfile) return
      try {
        browserPlayer.setViewportProfile(this.viewportProfile)
        this.statusText = `Profile ${this.profileLabel}`
      } catch (err) {
        this.statusText = `Profile failed: ${err}`
      }
    },

    toggleViewportProfile() {
      this.ensureBrowserRunning()
      const nextProfile = this.viewportProfile === 'desktopFit' ? 'mobile' : 'desktopFit'
      this.applyViewportProfile(nextProfile)
      this.scrollMode = 'native'
      try {
        browserPlayer.reload()
      } catch (err) {
        this.statusText = `Reload failed: ${err}`
      }
    },

    reload() {
      if (!this.ensureBrowserPlayer()) return
      this.ensureBrowserRunning()
      this.scrollMode = 'native'
      browserPlayer.reload()
    },

    stopLoading() {
      if (!this.ensureBrowserPlayer()) return
      this.ensureBrowserRunning()
      browserPlayer.stopLoading()
    },

    handleNativeState(payload) {
      if (!payload || payload === this.lastStatePayload) return
      this.lastStatePayload = payload
      this.handleState(payload)
    },

    handleState(payload) {
      try {
        const state = JSON.parse(payload)
        const detail = state.detail || ''
        const stateUrl = state.url || (
          state.state === 'load_committed' || state.state === 'load_finished' ||
          state.state === 'load_started' ||
          state.state === 'load_redirected' ? detail : ''
        )
        const isSyntheticStartBlank = stateUrl === 'about:blank' &&
          (this.url === START_URL || this.nativeUrl === START_URL)
        const effectiveUrl = isSyntheticStartBlank ? START_URL : stateUrl
        if (effectiveUrl && isDisplayableUrl(effectiveUrl)) {
          this.url = effectiveUrl
          this.nativeUrl = effectiveUrl
        }
        if (state.title != null) {
          this.pageTitle = `${state.title || ''}`
        }
        if (state.progress != null) {
          const progress = Number(state.progress)
          this.loadProgress = Number.isFinite(progress) ? progress : this.loadProgress
        }
        if (state.profile) {
          this.viewportProfile = state.profile === 'desktopFit' ? 'desktopFit' : 'mobile'
        }
        const displaySource = effectiveUrl && isDisplayableUrl(effectiveUrl)
          ? effectiveUrl
          : (isDisplayableUrl(detail) ? detail : '')
        const displayDetail = displayUrlFor(displaySource)

        if (state.state === 'error' || state.state === 'renderer_failed') {
          this.statusText = `${state.state}: ${detail}`
          this.stopDrawPump()
          this.stopStatePoller()
        } else if (state.state === 'load_failed') {
          this.statusText = `${state.state}: ${detail}`
        } else {
          this.statusText = state.state ? `${state.state} ${displayDetail}` : displayDetail || payload
        }
        if (state.state === 'stopped' && !this.shuttingDown) {
          this.ensureBrowserRunning()
        }
        if (state.state === 'editable_hit') {
          this.openPageTextKeyboard()
        }
      } catch (err) {
        this.statusText = `${payload || ''}`
      }
    },

    handleError(message) {
      this.statusText = `${message || 'Native error'}`
      this.stopDrawPump()
      this.stopStatePoller()
    },
  },
}
</script>

<style lang="less" scoped>
.browser-shell {
  position: relative;
  flex-direction: column;
  width: 100vw;
  height: 100vh;
  background-color: #101214;
}

.browser-canvas {
  flex: 1;
  width: 100vw;
  background-color: #f5f7fa;
}

.toolbar {
  width: 100vw;
  height: 40px;
  flex-direction: row;
  align-items: center;
  background-color: #1f252b;
  padding-left: 8px;
  padding-right: 8px;
}

.nav-button {
  width: 34px;
  height: 30px;
  line-height: 30px;
  text-align: center;
  color: #ffffff;
  font-size: 22px;
}

.profile-button {
  font-size: 18px;
}

.url-field {
  flex: 1;
  height: 30px;
  line-height: 30px;
  margin-left: 4px;
  margin-right: 4px;
  padding-left: 12px;
  padding-right: 12px;
  color: #17202a;
  background-color: #ffffff;
  border-radius: 4px;
  font-size: 18px;
}

.status-strip {
  position: absolute;
  left: 0;
  bottom: 0;
  width: 100vw;
  min-height: 26px;
  background-color: rgba(0, 0, 0, 0.55);
  padding-left: 8px;
  padding-right: 8px;
  justify-content: center;
}

.status-text {
  color: #ffffff;
  font-size: 14px;
  line-height: 22px;
}

/* auto-added press states */
.nav-button:active { opacity: 0.65; }
.url-field:active { opacity: 0.65; }
.profile-button:active { opacity: 0.65; }
</style>

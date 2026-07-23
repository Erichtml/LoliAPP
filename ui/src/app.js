import { BasePage } from './base-page.js'

function getBridgeModule() {
  let bridge = null
  try { bridge = require('bridge') } catch (err) {}
  return bridge
}

function setPageIdentity(pageKey) {
  const bridge = getBridgeModule()
  const context = bridge && bridge.__pageContext
  if (!context || typeof context.setPageId !== 'function' || !pageKey) return
  try { context.setPageId(String(pageKey)) } catch (err) {}
}

function notifyCalculatorVisibility(state) {
  const bridge = getBridgeModule()
  const manager = bridge && (bridge.SystemManager || (bridge.default && bridge.default.SystemManager))
  if (!manager || typeof manager.notifyCalculatorVisibility !== 'function') return
  try {
    const result = manager.notifyCalculatorVisibility(state)
    if (result && typeof result.catch === 'function') result.catch(function () {})
  } catch (err) {}
}

function releaseNativeBridgeResources() {
  const bridge = getBridgeModule()
  if (!bridge) return
  try {
    if (bridge.Fetch && typeof bridge.Fetch.release === 'function') bridge.Fetch.release()
  } catch (err) {}
  try {
    if (bridge.Video && typeof bridge.Video.release === 'function') bridge.Video.release()
  } catch (err) {}
  try {
    if (bridge.Shell && typeof bridge.Shell.stopLocalHttpServer === 'function') bridge.Shell.stopLocalHttpServer()
  } catch (err) {}
}

class App extends $falcon.App {
  /**
   * 构造函数,应用生命周期内只构造一次
   */
  constructor() {
    super()
  }

  /**
   * 应用生命周期:应用启动. 初始化完成时回调,全局只触发一次.
   * @param {Object} options 启动参数
   */
  onLaunch(options) {
    super.onLaunch(options)

    // 屏幕分辨率适配机制:
    // 按 960px 设计稿宽度作为基准, 让现有 px 布局随设备宽度等比缩放.
    this.setViewPort(936)
    // 当 viewPort 设置750时, 所有元素尺寸可按照设计稿为 750px 宽度标准编写,
    // 最后系统会动态计算屏幕实际尺寸并显示.
    // this.setViewPort(750)

    // 设置页面基类,应用全局的$falcon.Page将被替换成此处指定的BasePage.
    // 继承自$falcon.Page的页面将继承自改基类.
    // 如页面未指定js,直接指向.vue文件,页面创建时会默认创建该类的实例
    $falcon.useDefaultBasePageClass(BasePage)

    const originalNavTo = $falcon.navTo.bind($falcon)
    $falcon.navTo = function (pageKey, navOptions) {
      const nextOptions = navOptions || {}
      nextOptions._pageKey = String(pageKey)
      return originalNavTo(pageKey, nextOptions)
    }

    const initialPageKey = options && (options._pageKey || options.pageKey)
    setPageIdentity(initialPageKey || 'index')
  }

  /**
   * 应用生命周期,应用启动或应用从后台切换到前台时触发
   */
  onShow() {
    notifyCalculatorVisibility('foreground')
    super.onShow()
  }

  /**
   * 应用生命周期:应用退出前或者应用从前台切换到后台时触发
   */
  onHide() {
    notifyCalculatorVisibility('background')
    super.onHide()
  }

  /**
   * 应用生命周期:应用销毁前触发
   */
  onDestroy() {
    releaseNativeBridgeResources()
    super.onDestroy()
  }
}

try {
  globalThis['window'] = {
    requestAnimationFrame,
    cancelAnimationFrame
  }
} catch (err) {
}

try {
  globalThis['process'] = {
    env: {
      NODE_ENV: 'production'
    }
  }
} catch (err) {
}

export default App

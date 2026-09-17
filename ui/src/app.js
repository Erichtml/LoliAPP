// 竖屏设备横屏适配: 实际入口在 BasePage 生命周期内, 此处仅用于状态查询
import { getState } from './landscape.js'
import { BasePage } from './base-page.js'

function releaseNativeBridgeResources() {
  let bridge = null
  try { bridge = require('bridge') } catch (err) {}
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

    // 旋转在 BasePage 生命周期内按页应用, 此处仅打印一次最终状态
    try {
      var ls = getState()
      console.warn('[landscape] app 启动时状态: active=' + ls.active +
        ' angle=' + ls.angle + ' scale=' + ls.scale)
    } catch (e) {}

    // 设置页面基类,应用全局的$falcon.Page将被替换成此处指定的BasePage.
    // 继承自$falcon.Page的页面将继承自改基类.
    // 如页面未指定js,直接指向.vue文件,页面创建时会默认创建该类的实例
    $falcon.useDefaultBasePageClass(BasePage)
  }

  /**
   * 应用生命周期,应用启动或应用从后台切换到前台时触发
   */
  onShow() {
    super.onShow()
  }

  /**
   * 应用生命周期:应用退出前或者应用从前台切换到后台时触发
   */
  onHide() {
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

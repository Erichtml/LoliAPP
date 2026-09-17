/**
 * 竖屏设备横屏适配
 * ============================================================
 * 目标: SpaceOne 等竖屏词典笔上, 让按横屏设计的页面整体旋转显示,
 *       无需逐个改动 27 个页面。
 *
 * 与 loli_dev_kit 方案的差异 —— 该 kit 依赖的 API 在本固件全部缺失:
 *   __loadModuleDefault / getSystemInfoSync / getViewPortSync / __AppClazz
 * 实测 $falcon 仅提供 (见 lsprobe 输出):
 *   falcon:      App Page jsapi navTo env _pageMap _modules ...
 *   falconProto: __loadPage loadPage useDefaultBasePageClass
 *                forceUpdatePage tryForceUpdateAllPage ...
 *   AppProto:    setViewPort
 *   PageProto:   setRootComponent setRootComponentOptions
 *   jsapi:       仅 http / storage (无 screen/device 接口)
 *
 * 因此改为:
 *   由 BasePage 在页面生命周期内调用 applyToPage() —— 那里 require /
 *   globalThis.bridge 均已就绪, 且 useDefaultBasePageClass(BasePage)
 *   使 27 个页面全部覆盖。在 vnode 层套一层 rotate 容器实现旋转。
 *   曾尝试钩 $falcon.__loadPage, 但真机上该方法由 native 侧调用,
 *   JS 侧替换属性不会被触发(装上后从未收到回调), 已废弃。
 *   屏幕尺寸优先取 $falcon.env, 再退 native Shell.getScreenSize。
 *
 * QuickJS 20200705, 无 DOM —— 不可使用 document / style 注入。
 */

// ============================================================
// 0. 设备参数表
// ============================================================
// sku 取自 /userdata/cfg/sys_config.conf 的 sku= 字段
// angle 90: 经真机验证的方向。配合 transformOrigin (lw/2, lw/2),
// 旋转后包围盒精确铺满外层; -90 会偏到 y 负方向且只覆盖一半。
var SKU_TABLE = [
  { match: 'Y03WG', angle: 90, scale: 1.0, remap: 1, desc: 'Space One (竖屏 568x1210)' }
]

// 明确无需旋转的设备(原生横屏), 避免误判
var SKIP_TABLE = ['P51', 'Y01', 'Y02', 'S61', 'S62', 'X51', 'X62', 'Y08', 'Y09']

function autoScaleFor(shortSide) {
  // 本方案内层按逻辑尺寸铺满, 页面 px 已由 viewPort 统一缩放,
  // 无需再做密度补偿 —— 额外乘倍数会让元素过大溢出。
  // 保留此函数以便真机确认后按需调整。
  return 1.0
}

// ============================================================
// 1. 设备识别
// ============================================================
// 屏幕尺寸优先取 $falcon.env(框架自带, 无需 native);
// sku 需要读文件, 只能走 native bridge, 且必须在页面运行时
// 作用域内获取 —— import 阶段既无 require 也无 globalThis.bridge。

var cachedShell = null
var logOnce = {}
function warnOnce(tag, msg) {
  if (logOnce[tag]) return
  logOnce[tag] = true
  console.warn(msg)
}

function pickShell(M) {
  if (!M) return null
  // 取法对齐 base-page.js:119 与 settings.vue:969
  return M.Shell || (M.default && M.default.Shell) || (M.exec ? M : null)
}

function readShell(page) {
  if (cachedShell) return cachedShell

  var tries = []

  // 1) 页面注入的模块 —— 框架把 native 模块挂成 page.$bridge
  if (page) {
    tries.push(function () { return page.$bridge })
  }
  // 2) globalThis.bridge —— base-page.js:117 用的兜底
  tries.push(function () {
    return typeof globalThis !== 'undefined' ? globalThis.bridge : null
  })
  // 3) require —— 页面运行时通常已注入
  tries.push(function () {
    return typeof require === 'function' ? require('bridge') : null
  })
  // 4) weex.requireModule
  tries.push(function () {
    var wx = typeof weex !== 'undefined' ? weex
      : (typeof globalThis !== 'undefined' ? globalThis.weex : null)
    return wx && typeof wx.requireModule === 'function' ? wx.requireModule('bridge') : null
  })

  for (var i = 0; i < tries.length; i++) {
    try {
      var s = pickShell(tries[i]())
      if (s) {
        cachedShell = s
        warnOnce('shellok', '[landscape] bridge 就绪(途径 ' + (i + 1) + ')')
        return s
      }
    } catch (err) {}
  }

  warnOnce('shellfail', '[landscape] bridge 四种途径均失败')
  return null
}

// 框架自带的屏幕尺寸, 不依赖 native
function readEnvScreen() {
  try {
    var env = falcon && falcon.env
    if (env && env.deviceWidth > 0 && env.deviceHeight > 0) {
      return { width: env.deviceWidth, height: env.deviceHeight, from: 'env' }
    }
  } catch (err) {}
  return null
}

function readSku(shell) {
  if (!shell) return ''
  if (typeof shell.exec !== 'function') {
    warnOnce('exec', '[landscape] shell.exec 不可用, type=' + typeof shell.exec)
    return ''
  }
  try {
    var out = shell.exec('cat /userdata/cfg/sys_config.conf 2>/dev/null')
    // exec 可能返回字符串, 也可能返回 {stdout}/{output}/{data} 包装
    var text = ''
    if (typeof out === 'string') {
      text = out
    } else if (out && typeof out === 'object') {
      text = out.stdout || out.output || out.data || out.result || ''
      if (typeof text !== 'string') text = String(text)
    }
    if (!text) {
      warnOnce('cfgempty', '[landscape] sys_config 读取为空, out type=' + typeof out)
      return ''
    }
    var m = text.match(/sku=([A-Za-z0-9_\-]+)/)
    if (!m) {
      warnOnce('nosku', '[landscape] 未匹配 sku=, 内容前 60 字: ' + text.slice(0, 60))
      return ''
    }
    return m[1]
  } catch (err) {
    warnOnce('skuerr', '[landscape] readSku 异常: ' + err)
    return ''
  }
}

function readScreen(shell) {
  // native 方法名为 getScreenSize (Shell.cpp:1875), 返回字段见 Shell.cpp:784
  // { width, height, rotation, xoffset, yoffset, touchRotation, ... }
  if (!shell) return null
  if (typeof shell.getScreenSize !== 'function') {
    warnOnce('nogss', '[landscape] getScreenSize 不可用, type=' + typeof shell.getScreenSize)
    return null
  }
  try {
    var info = shell.getScreenSize()
    if (info && info.width > 0 && info.height > 0) {
      console.warn('[landscape] getScreenSize -> ' + info.width + 'x' + info.height +
        ' rotation=' + info.rotation + ' touchRotation=' + info.touchRotation)
      return info
    }
    console.warn('[landscape] getScreenSize 返回异常: ' + JSON.stringify(info))
  } catch (err) {
    console.warn('[landscape] getScreenSize 异常: ' + err)
  }
  return null
}

function detectParams(page) {
  // 屏幕尺寸: 先用框架 env, 再退 native
  var screen = readEnvScreen()
  var shell = readShell(page)
  var sku = shell ? readSku(shell) : ''

  if (!screen) screen = readScreen(shell)

  // getScreenSize 不可用时, 退回直接读系统配置
  if (!screen && shell && typeof shell.exec === 'function') {
    try {
      var raw = shell.exec('cat /etc/miniapp/resources/cfg.json 2>/dev/null')
      var text = typeof raw === 'string' ? raw
        : (raw && (raw.stdout || raw.output || raw.data)) || ''
      if (text) {
        var mw = text.match(/"width"\s*:\s*(\d+)/)
        var mh = text.match(/"height"\s*:\s*(\d+)/)
        if (mw && mh) {
          screen = { width: parseInt(mw[1], 10), height: parseInt(mh[1], 10) }
          console.warn('[landscape] cfg.json 兜底 -> ' + screen.width + 'x' + screen.height)
        }
      }
    } catch (err) {}
  }

  var w = screen ? screen.width : 0
  var h = screen ? screen.height : 0

  var result = {
    angle: 0, scale: 1.0, remap: 0, sku: sku, w: w, h: h,
    from: (screen && screen.from) || (screen ? 'native' : 'none'), desc: ''
  }

  // 明确的横屏机型, 直接跳过
  for (var s = 0; s < SKIP_TABLE.length; s++) {
    if (sku.indexOf(SKIP_TABLE[s]) >= 0) {
      result.desc = 'landscape device ' + SKIP_TABLE[s] + ' (skip)'
      return result
    }
  }

  // 查表
  for (var i = 0; i < SKU_TABLE.length; i++) {
    var d = SKU_TABLE[i]
    if (sku.indexOf(d.match) >= 0) {
      result.angle = d.angle
      result.scale = d.scale
      result.remap = d.remap
      result.desc = d.desc
      return result
    }
  }

  // 未知设备: 仅当确认为竖屏时才介入
  if (w > 0 && h > w) {
    result.angle = 90
    result.scale = autoScaleFor(w)
    result.remap = 1
    result.desc = 'unknown portrait ' + w + 'x' + h + ' -> scale=' + result.scale
    return result
  }

  result.desc = sku
    ? 'no rule for sku=' + sku + (w ? ' (' + w + 'x' + h + ')' : ' (screen unknown)')
    : 'sku unavailable'
  return result
}

// ============================================================
// 2. 初始化
// ============================================================

var falcon = typeof $falcon !== 'undefined'
  ? $falcon
  : (typeof global !== 'undefined' ? global.$falcon : null)

var ANGLE = 0
var SCALE = 1.0
var REMAP = 0
var SCREEN_W = 0
var SCREEN_H = 0
// 逻辑像素尺寸: CSS 用的坐标系, 由物理尺寸按 viewPort 比例换算
var LOGICAL_W = 0
var LOGICAL_H = 0
var active = false

// 该固件的日志只收录 warn/error 级别, log 不落盘
console.warn('[landscape] 模块就绪, 等待页面调用 (falcon=' + (!!falcon) + ')')

// 设备探测推迟到页面生命周期: import 阶段既没有 require,
// 也拿不到 globalThis.bridge
// ============================================================
// 3. 样式缩放: 纯 px x SCALE, vh/vw/% 不动
// ============================================================

// 判定与替换用两个正则: 带 /g 的实例 lastIndex 有状态,
// 复用同一个做 test 会隔次误判, 导致部分 px 漏缩放
var PX_TEST = /-?[0-9]*\.?[0-9]+px/
var PX_REPLACE = /(-?[0-9]*\.?[0-9]+)px/g

function scaleNum(num) {
  var v = parseFloat(num) * SCALE
  return (v % 1 === 0 ? v : Math.round(v * 100) / 100) + 'px'
}

function scalePxString(val) {
  return val.replace(PX_REPLACE, function (m, num) { return scaleNum(num) })
}

function fixStyleObj(obj) {
  if (!obj || typeof obj !== 'object') return obj
  if (Array.isArray(obj)) {
    for (var i = 0; i < obj.length; i++) fixStyleObj(obj[i])
    return obj
  }
  for (var key in obj) {
    if (!obj.hasOwnProperty(key)) continue
    var val = obj[key]
    if (typeof val === 'string') {
      if (PX_TEST.test(val)) obj[key] = scalePxString(val)
    } else if (val && typeof val === 'object') {
      fixStyleObj(val)
    }
  }
  return obj
}

// 静态渲染函数把 px 写死在函数体里, 只能改写源码后重建
function scaleStaticFn(fn) {
  if (typeof fn !== 'function') return fn
  var src
  try { src = fn.toString() } catch (err) { return fn }
  if (src.indexOf('px') < 0) return fn
  var patched = src.replace(PX_REPLACE, function (m, num) { return scaleNum(num) })
  if (patched === src) return fn
  try {
    return new Function('return ' + patched)()
  } catch (err) {
    return fn
  }
}

// ============================================================
// 4. 组件补丁(幂等)
// ============================================================

// 模块缓存会重复交还同一组件对象, 缺少标记会导致每次进页面
// px 再乘一次 SCALE, 表现为"退出重进字越来越大"
var SCALED = '__landscapeScaled'
var WRAPPED = '__landscapeWrapped'

function mark(obj, flag) {
  try {
    Object.defineProperty(obj, flag, {
      value: true, enumerable: false, writable: true, configurable: true
    })
  } catch (err) {
    obj[flag] = true
  }
}

function patchComp(comp, depth) {
  if (!comp || typeof comp !== 'object' || comp[SCALED]) return comp
  if (depth > 10) return comp
  mark(comp, SCALED)

  if (SCALE !== 1.0) {
    if (comp.staticRenderFns && Array.isArray(comp.staticRenderFns)) {
      for (var i = 0; i < comp.staticRenderFns.length; i++) {
        comp.staticRenderFns[i] = scaleStaticFn(comp.staticRenderFns[i])
      }
    }
    if (comp.style) fixStyleObj(comp.style)
    if (comp.themes) fixStyleObj(comp.themes)
  }

  if (comp.components) {
    for (var name in comp.components) {
      if (comp.components.hasOwnProperty(name)) {
        patchComp(comp.components[name], depth + 1)
      }
    }
  }

  return comp
}

// ============================================================
// 5. 根组件包装: vnode 层施加 CSS 旋转
// ============================================================
// 旋转 90 度后宽高互换。外层保持页面原始视口尺寸,
// 内层用交换后的尺寸再旋转, 避免内容被裁到中间一条。

function wrapRender(origRender) {
  return function (createElement) {
    var inner = origRender.call(this, createElement)
    if (!inner) return inner

    // CSS 里的 px 是逻辑像素, 不是物理像素。
    // setViewPort(936) 令 936 逻辑 = 568 物理(比例约 1.648),
    // 直接写物理值会让 box 只有应有尺寸的 60%, 内容被裁。
    var lw = LOGICAL_W || 0
    var lh = LOGICAL_H || 0

    var innerStyle = {
      position: 'absolute',
      transform: 'rotate(' + ANGLE + 'deg)',
      transformOrigin: 'center center'
    }

    if (lw > 0 && lh > 0) {
      // 内层为横向(长边作宽), 旋转 90 度后覆盖竖屏区域。
      //
      // 关键: 不能用 left/top 负偏移把布局盒推出外层 ——
      // overflow:hidden 按**未旋转的布局盒**裁剪, 负偏移部分
      // 会先被裁掉再旋转, 实测只剩约一半内容。
      // 改为布局盒左上角对齐外层原点(0,0), 再用 transformOrigin
      // 指定旋转中心为 (lw/2, lw/2) —— 该点旋转后仍落在
      // 外层内部, 使旋转结果正好铺满可见区域。
      innerStyle.width = lh + 'px'
      innerStyle.height = lw + 'px'
      innerStyle.left = '0px'
      innerStyle.top = '0px'
      innerStyle.transformOrigin = (lw / 2) + 'px ' + (lw / 2) + 'px'
    } else {
      innerStyle.width = '100%'
      innerStyle.height = '100%'
    }

    return createElement('div', {
      staticClass: 'landscape-outer',
      style: { width: '100%', height: '100%', position: 'relative', overflow: 'hidden' }
    }, [
      createElement('div', { staticClass: 'landscape-inner', style: innerStyle }, [inner])
    ])
  }
}

function wrapComponent(comp) {
  if (!comp || typeof comp !== 'object' || comp[WRAPPED]) return comp
  if (typeof comp.render !== 'function') return comp
  mark(comp, WRAPPED)
  comp.render = wrapRender(comp.render)
  return comp
}

// ============================================================
// 6. 触摸坐标反算
// ============================================================
// 视觉旋转后手指位置与元素位置不再对应, 需按角度反变换

function mapPoint(pt) {
  if (!pt) return pt
  var x = pt.clientX !== undefined ? pt.clientX : pt.pageX
  var y = pt.clientY !== undefined ? pt.clientY : pt.pageY
  if (x === undefined || y === undefined) return pt

  // 触摸事件坐标同样是逻辑像素, 必须与 wrapRender 用同一坐标系。
  // 内层绕 (vw/2, vw/2) 旋转 ANGLE, 故屏幕点需做逆旋转才能得到
  // 内层坐标。以 origin=(o,o)、o=vw/2 代入旋转矩阵化简:
  //   +90:  ix = sy,        iy = vw - sx
  //   -90:  ix = vh - sy,   iy = sx      (当前不使用, 保留对称性)
  var vw = LOGICAL_W || 0
  var vh = LOGICAL_H || 0
  var rx, ry
  if (ANGLE === 90) {
    rx = y
    ry = vw - x
  } else {
    rx = vh - y
    ry = x
  }

  var out = {}
  for (var k in pt) {
    if (pt.hasOwnProperty(k)) out[k] = pt[k]
  }
  out.clientX = rx
  out.clientY = ry
  if (out.pageX !== undefined) out.pageX = rx
  if (out.pageY !== undefined) out.pageY = ry
  return out
}

function mapEvent(ev) {
  if (!ev || !REMAP) return ev
  if (ev.touches) {
    for (var i = 0; i < ev.touches.length; i++) ev.touches[i] = mapPoint(ev.touches[i])
  }
  if (ev.changedTouches) {
    for (var j = 0; j < ev.changedTouches.length; j++) {
      ev.changedTouches[j] = mapPoint(ev.changedTouches[j])
    }
  }
  return ev
}

var REMAPPED = '__landscapeRemapped'

function remapHandlers(comp) {
  if (!comp || !comp.methods || comp[REMAPPED] || !REMAP) return
  mark(comp, REMAPPED)
  for (var name in comp.methods) {
    if (!comp.methods.hasOwnProperty(name)) continue
    if (name.indexOf('on') !== 0 && name.indexOf('handle') !== 0) continue
    if (typeof comp.methods[name] !== 'function') continue
    comp.methods[name] = (function (orig) {
      return function (e) {
        if (e && (e.touches || e.changedTouches)) e = mapEvent(e)
        return orig.apply(this, arguments)
      }
    })(comp.methods[name])
  }
}

// ============================================================
// 7. 页面入口
// ============================================================
// 不再钩 $falcon.__loadPage —— 实测该方法在真机上由 native 侧调用,
// JS 侧替换属性不会被触发(装上钩子后从未收到回调)。
// 改由 BasePage 在页面生命周期内主动调用: 那里 require/globalThis.bridge
// 均已就绪, 且 useDefaultBasePageClass(BasePage) 使 27 个页面全部覆盖。

var detected = false

function ensureDetected(page) {
  if (detected) return active
  var p = detectParams(page)
  // 尺寸和 sku 都拿不到时不置 detected, 留给下个页面重试
  if (!p.sku && !p.w) {
    warnOnce('notready', '[landscape] 探测未就绪: ' + p.desc)
    return false
  }
  detected = true
  ANGLE = p.angle
  SCALE = p.scale
  REMAP = p.remap
  SCREEN_W = p.w
  SCREEN_H = p.h
  active = ANGLE !== 0

  // 物理 -> 逻辑换算: CSS 的 px 是逻辑像素。
  // viewPort 定义了逻辑宽度, 故 scale = viewPort / 物理短边。
  var viewPort = 0
  try {
    if (page && page.$app && page.$app.viewPort > 0) viewPort = page.$app.viewPort
  } catch (err) {}
  if (viewPort > 0 && SCREEN_W > 0) {
    var k = viewPort / SCREEN_W
    LOGICAL_W = Math.round(SCREEN_W * k)   // == viewPort
    LOGICAL_H = Math.round(SCREEN_H * k)
  } else {
    // 拿不到 viewPort 时退回物理值(可能偏小, 但不至于完全错位)
    LOGICAL_W = SCREEN_W
    LOGICAL_H = SCREEN_H
  }

  console.warn('[landscape] sku=' + (p.sku || '?') +
    ' screen=' + p.w + 'x' + p.h + '(' + (p.from || '?') + ')' +
    ' viewPort=' + viewPort +
    ' logical=' + LOGICAL_W + 'x' + LOGICAL_H +
    ' angle=' + ANGLE + ' scale=' + SCALE + ' remap=' + REMAP +
    ' active=' + active + ' (' + p.desc + ')')
  return active
}

var appliedCount = 0

/**
 * 由 BasePage.onLoad 调用, 对当前页面的根组件施加旋转与缩放。
 * @param {Object} page BasePage 实例
 */
export function applyToPage(page) {
  if (!ensureDetected(page)) return false
  if (!page) return false

  try {
    var comp = page._component
    if (comp && typeof comp === 'object') {
      patchComp(comp, 0)
      remapHandlers(comp)
      wrapComponent(comp)
    }

    // 页面已 new Vue 时改 options 无效, 直接改根实例并强制重渲染
    var root = page.$root
    if (root && root.$options && typeof root.$options.render === 'function' &&
        !root.$options[WRAPPED]) {
      root.$options.render = wrapRender(root.$options.render)
      mark(root.$options, WRAPPED)
      if (typeof root.$forceUpdate === 'function') root.$forceUpdate()
    }

    appliedCount++
    console.warn('[landscape] 已应用于 ' + (page.$pageName || '?') +
      ' (#' + appliedCount + ' comp=' + (comp ? 'y' : 'n') +
      ' root=' + (root ? 'y' : 'n') + ')')
    return true
  } catch (err) {
    console.warn('[landscape] 应用失败 ' + (page && page.$pageName) + ': ' + err)
    return false
  }
}

export function getState() {
  return {
    active: active,
    angle: ANGLE,
    scale: SCALE,
    remap: REMAP,
    screenWidth: SCREEN_W,
    screenHeight: SCREEN_H,
    applied: appliedCount
  }
}

export default { applyToPage: applyToPage, getState: getState }

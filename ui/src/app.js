import { BasePage } from './base-page.js'

// ---- 拼音词库自动更新 ----
// 启动后从服务器拉取最新词库到 /userdisk 持久分区，安装包不内嵌大词库。
// 流程：延迟 3s（避开首屏流量）→ 下载到 .tmp → 校验大小 → 与现有文件比对
// → 有变化则原子替换并热重载 Spell 引擎；无变化/失败则清理 .tmp 静默退出。
const SPELL_DICT_URL = 'https://sq.loliyc.com/a/posc/spell_dict.txt'
const SPELL_DICT_PATH = '/userdisk/loli/spell_dict.txt'
const SPELL_DICT_TMP = SPELL_DICT_PATH + '.tmp'
const SPELL_DICT_MIN_BYTES = 1024

function pickBridgeModule(name) {
  let bridge = null
  try { bridge = require('bridge') } catch (err) {}
  if (!bridge) return null
  return bridge[name] || (bridge.default && bridge.default[name]) || null
}

// 执行瞬时 shell 命令（wc/cmp/mv/rm），优先异步避免阻塞 JS 线程
function shellExec(Shell, cmd) {
  if (Shell && typeof Shell.execAsync === 'function') {
    return Shell.execAsync(cmd).then((r) => (typeof r === 'object' ? r.output : r) || '')
  }
  return new Promise((resolve) => {
    let out = ''
    try {
      const r = Shell.exec(cmd)
      out = (typeof r === 'object' ? r.output : r) || ''
    } catch (err) {}
    resolve(out)
  })
}

function installSpellDict(Shell, Spell) {
  const exec = (cmd) => shellExec(Shell, cmd)
  const cleanup = () => exec('rm -f "' + SPELL_DICT_TMP + '"').catch(() => {})
  return exec('wc -c < "' + SPELL_DICT_TMP + '"')
    .then((out) => {
      const size = parseInt(String(out).trim(), 10)
      if (!size || size < SPELL_DICT_MIN_BYTES) return cleanup()
      // 内容未变化则跳过安装（避免无谓的热重载）
      return exec('cmp -s "' + SPELL_DICT_TMP + '" "' + SPELL_DICT_PATH + '" && echo SAME')
        .then((same) => {
          if (String(same).indexOf('SAME') !== -1) return cleanup()
          return exec('mkdir -p /userdisk/loli')
            .then(() => exec('mv -f "' + SPELL_DICT_TMP + '" "' + SPELL_DICT_PATH + '"'))
            .then(() => {
              // 引擎可能已用内嵌词库初始化（用户先打开了键盘），换库后热重载
              try { if (Spell && typeof Spell.reload === 'function') Spell.reload() } catch (err) {}
            })
        })
    })
    .catch(() => cleanup())
}

function downloadSpellDictViaFetch(Fetch, Shell, Spell) {
  let handle = null
  try { handle = Fetch.downloadFile(SPELL_DICT_URL, SPELL_DICT_TMP, { timeout: 120, verifySSL: false }) } catch (err) { return }
  if (!handle || typeof handle.poll !== 'function') return
  let ticks = 0
  const timer = setInterval(() => {
    ticks++
    let events = []
    try { events = handle.poll() || [] } catch (err) { events = [{ type: 'error' }] }
    let done = false
    let hasErr = false
    for (let i = 0; i < events.length; i++) {
      const ev = events[i] || {}
      if (ev.type === 'done') done = true
      else if (ev.type === 'error') { done = true; hasErr = true }
    }
    if (!done && ticks < 240) return // 500ms * 240 = 120s 兜底
    clearInterval(timer)
    if (hasErr) { shellExec(Shell, 'rm -f "' + SPELL_DICT_TMP + '"').catch(() => {}); return }
    installSpellDict(Shell, Spell)
  }, 500)
}

// 无 downloadFile 时用 curl 兜底（与 update.vue 的下载方式一致）
function downloadSpellDictViaCurl(Shell, Spell) {
  shellExec(Shell, 'curl -k -L --max-time 110 -o "' + SPELL_DICT_TMP + '" "' + SPELL_DICT_URL + '"')
    .then(() => installSpellDict(Shell, Spell))
    .catch(() => {})
}

function startSpellDictAutoUpdate() {
  const Fetch = pickBridgeModule('Fetch')
  const Shell = pickBridgeModule('Shell')
  const Spell = pickBridgeModule('Spell')
  const launch = () => {
    try {
      if (Fetch && typeof Fetch.downloadFile === 'function') downloadSpellDictViaFetch(Fetch, Shell, Spell)
      else if (Shell) downloadSpellDictViaCurl(Shell, Spell)
    } catch (err) {}
  }
  if (typeof setTimeout === 'function') setTimeout(launch, 3000)
  else launch()
}

// ---- Rime 万象词库自动下载 ----
// 安装包只带小清单，30MB+ 词库由启动后从服务器独立拉取到 /userdisk 持久分区，
// C++ 侧校验 size/sha256 后解压到 /userdisk/loliapp/rime/resources。
const RIME_DICT_URL = 'https://sq.loliyo.cc/a/posc/wanxiang-pure-17.2.5+loli.1.zip'
const RIME_DICT_PATH = '/userdisk/loliapp/rime/packages/wanxiang-pure-17.2.5+loli.1.zip'
const RIME_DICT_TMP = RIME_DICT_PATH + '.tmp'
const RIME_DICT_MIN_BYTES = 30 * 1024 * 1024

function installRimeDict(Shell) {
  const exec = (cmd) => shellExec(Shell, cmd)
  const cleanup = () => exec('rm -f "' + RIME_DICT_TMP + '"').catch(() => {})
  return exec('wc -c < "' + RIME_DICT_TMP + '"')
    .then((out) => {
      const size = parseInt(String(out).trim(), 10)
      if (!size || size < RIME_DICT_MIN_BYTES) return cleanup()
      // 内容未变化则跳过（解压由 Rime 引擎启动时按清单校验，无需热重载）
      return exec('cmp -s "' + RIME_DICT_TMP + '" "' + RIME_DICT_PATH + '" && echo SAME')
        .then((same) => {
          if (String(same).indexOf('SAME') !== -1) return cleanup()
          return exec('mkdir -p /userdisk/loliapp/rime/packages')
            .then(() => exec('mv -f "' + RIME_DICT_TMP + '" "' + RIME_DICT_PATH + '"'))
        })
    })
    .catch(() => cleanup())
}

function downloadRimeDictViaFetch(Fetch, Shell) {
  let handle = null
  try { handle = Fetch.downloadFile(RIME_DICT_URL, RIME_DICT_TMP, { timeout: 600, verifySSL: false }) } catch (err) { return }
  if (!handle || typeof handle.poll !== 'function') return
  let ticks = 0
  const timer = setInterval(() => {
    ticks++
    let events = []
    try { events = handle.poll() || [] } catch (err) { events = [{ type: 'error' }] }
    let done = false
    let hasErr = false
    for (let i = 0; i < events.length; i++) {
      const ev = events[i] || {}
      if (ev.type === 'done') done = true
      else if (ev.type === 'error') { done = true; hasErr = true }
    }
    if (!done && ticks < 1200) return // 500ms * 1200 = 600s 兜底（30MB+ 词库）
    clearInterval(timer)
    if (hasErr) { shellExec(Shell, 'rm -f "' + RIME_DICT_TMP + '"').catch(() => {}); return }
    installRimeDict(Shell)
  }, 500)
}

// 无 downloadFile 时用 curl 兜底
function downloadRimeDictViaCurl(Shell) {
  shellExec(Shell, 'curl -k -L --max-time 570 -o "' + RIME_DICT_TMP + '" "' + RIME_DICT_URL + '"')
    .then(() => installRimeDict(Shell))
    .catch(() => {})
}

function startRimeDictAutoUpdate() {
  const Fetch = pickBridgeModule('Fetch')
  const Shell = pickBridgeModule('Shell')
  const launch = () => {
    // 已存在有效词库则跳过（避免每次启动重下 30MB+）；同时确保下载目录存在
    shellExec(Shell, 'mkdir -p /userdisk/loliapp/rime/packages; wc -c < "' + RIME_DICT_PATH + '" 2>/dev/null')
      .then((out) => {
        const size = parseInt(String(out).trim(), 10)
        if (size >= RIME_DICT_MIN_BYTES) return
        try {
          if (Fetch && typeof Fetch.downloadFile === 'function') downloadRimeDictViaFetch(Fetch, Shell)
          else if (Shell) downloadRimeDictViaCurl(Shell)
        } catch (err) {}
      })
      .catch(() => {})
  }
  if (typeof setTimeout === 'function') setTimeout(launch, 3000)
  else launch()
}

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

    // 设置页面基类,应用全局的$falcon.Page将被替换成此处指定的BasePage.
    // 继承自$falcon.Page的页面将继承自改基类.
    // 如页面未指定js,直接指向.vue文件,页面创建时会默认创建该类的实例
    $falcon.useDefaultBasePageClass(BasePage)

    // 后台静默更新本地拼音词库（fire-and-forget，不阻塞启动）
    startSpellDictAutoUpdate()
    // 后台静默下载 Rime 万象词库（独立于安装包，避免 amr 体积膨胀）
    startRimeDictAutoUpdate()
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

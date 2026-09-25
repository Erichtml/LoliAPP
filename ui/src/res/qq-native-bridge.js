// 笔上 QQ：把 **app 级作用域**能拿到的原生 bridge 暴露给所有页面。
//
// 真机取证（2026-09-24 深夜，1.14.118 ~ 1.14.126 共 9 次装机，逐条否证）：
//   · 入口/登录页里 `typeof require !== 'function'`（诊断 `via=no-require`）；
//   · 全局 `bridge` 不存在；
//   · `weex` 也是 `undefined`（`weexType:"undefined"`，连 `weex.requireModule` 都无从调用）；
//   · 于是 Shell 读不到、原生 Dbase/Datas 拿不到，身份只能落在 Falcon 存储里。
// 但**本 app 的 app.js 自己一直在用 `require('bridge')`**（`pickBridgeModule` + 词库更新），
// 说明模块系统只存在于 app 级作用域。所以这里在 `onLaunch` 里：
//   ① 把 `require('bridge')` 的结果挂到 `globalThis.__bixiaNativeBridge`，供页面取用；
//   ② 落一份“这一层到底能拿到什么”的探针，写到两个 adb 可读的位置，便于真机排查。
//
// 挂上去之后：入口页能拿到 `Shell`（可读 /var/lib/dbus/machine-id、/proc/cpuinfo 等硬件串号，
// 从而得到稳定设备 ID）与原生 `Datas`（Falcon 存储被清空也不丢的身份/令牌备份）。

const PROBE_FILE = '/userdisk/loli/app-scope-probe.txt'
const PROBE_KEY = 'ob_app_scope_probe'

export const NATIVE_BRIDGE_GLOBAL_KEY = '__bixiaNativeBridge'

function typeOf(value) {
  return typeof value === 'undefined' ? 'none' : typeof value
}

// 归一化：部分固件把 bridge 挂在 `default` 上。
function unwrapBridge(value) {
  if (!value) return null
  return value.default ? value.default : value
}

function readNativeBridge() {
  try {
    if (typeof require === 'function') return unwrapBridge(require('bridge'))
  } catch (err) { /* 没有模块系统时静默 */ }
  try {
    if (typeof globalThis !== 'undefined' && globalThis.bridge) return unwrapBridge(globalThis.bridge)
  } catch (err) {}
  return null
}

// 把能力摘要拼成一行（真机排查用，不含任何凭据）。
export function describeNativeBridge(nativeBridge) {
  const bridge = unwrapBridge(nativeBridge)
  if (!bridge) return 'nativeBridge=none'
  let keys = ''
  try { keys = Object.keys(bridge).slice(0, 40).join(',') } catch (err) { keys = '(keys-unavailable)' }
  const shell = bridge.Shell
  const datas = bridge.Datas || bridge.Dbase
  return [
    'keys=' + keys,
    'Shell=' + typeOf(shell),
    'Shell.exec=' + typeOf(shell && shell.exec),
    'Shell.execAsync=' + typeOf(shell && shell.execAsync),
    'Datas=' + typeOf(bridge.Datas),
    'Datas.read=' + typeOf(bridge.Datas && bridge.Datas.read),
    'Dbase=' + typeOf(bridge.Dbase),
    'Dbase.read=' + typeOf(bridge.Dbase && bridge.Dbase.read),
    'Fetch=' + typeOf(bridge.Fetch),
    'requireType=' + typeOf(typeof require === 'function' ? require : undefined),
  ].join(' | ')
}

// 探针：① Shell 可用就写文件；② 原生 Dbase 可用就写键。两条通道都失败也不抛。
export function writeNativeBridgeProbe(nativeBridge) {
  const report = describeNativeBridge(nativeBridge)
  const bridge = unwrapBridge(nativeBridge)
  try {
    const shell = bridge && bridge.Shell
    if (shell && typeof shell.exec === 'function') {
      shell.exec('mkdir -p /userdisk/loli && echo ' + JSON.stringify(report) + ' > ' + PROBE_FILE)
    }
  } catch (err) {}
  try {
    const db = bridge && (bridge.Datas || bridge.Dbase)
    if (db && typeof db.write === 'function') db.write(PROBE_KEY, report)
  } catch (err) {}
  return report
}

// 在 app 的 onLaunch 里调用（合并脚本会在 `super.onLaunch(options)` 之后插入一行调用）。
export function exposeNativeBridgeToPages() {
  const nativeBridge = readNativeBridge()
  try {
    if (nativeBridge && typeof globalThis !== 'undefined') globalThis[NATIVE_BRIDGE_GLOBAL_KEY] = nativeBridge
  } catch (err) {}
  // 探针失败绝不影响启动
  try { writeNativeBridgeProbe(nativeBridge) } catch (err) {}
  return nativeBridge
}

// 供页面（resource 模块作用域里没有 require）读取；页面侧 pageBridge() 会优先用它。
export function readExposedNativeBridge() {
  try {
    if (typeof globalThis !== 'undefined' && globalThis[NATIVE_BRIDGE_GLOBAL_KEY]) return globalThis[NATIVE_BRIDGE_GLOBAL_KEY]
  } catch (err) {}
  return null
}

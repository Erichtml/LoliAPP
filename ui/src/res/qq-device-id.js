// 设备 ID（2026-09-25 设备主键改造 · 客户端）
//
// 背景：计算器「设置 → 设备信息」页显示的"设备ID"读的是
//   sh -c "cat /etc/machine-id || cat /proc/sys/kernel/random/uuid"
// 而真机上 **/etc/machine-id 不存在**、根文件系统是只读（写不进去），于是它每次都退回
// `/proc/sys/kernel/random/uuid` —— 那个文件**每读一次都是新 UUID**，所以页面上的设备 ID
// 每次打开都不一样，不能当身份用。
//
// 主人要求：**不改设置页**，但笔上QQ 要用同一条"稳定的设备 ID"作为身份主键。本模块就是那条链：
//   /var/lib/dbus/machine-id（真机稳定 ✅） → /proc/cpuinfo 的 Serial（硬件固定 ✅）
//   → wlan0 MAC（原生 API / sysfs / ip link 三种读法） → 交调用方的本地持久化文件兜底
// 明确**不包含** /proc/sys/kernel/random/uuid —— 随机值不能进身份链。

export const DEVICE_ID_SOURCES = Object.freeze([
  'dbus-machine-id',
  'cpu-serial',
  'native-wlan0',
  'sys-wlan0',
  'ip-link',
]);

// 归一化：去掉空白/连字符等，保留十六进制主体（machine-id、CPU Serial、MAC 都是十六进制）
export function normalizeDeviceId(value) {
  const raw = String(value == null ? '' : value).trim();
  if (!raw) return '';
  const hex = raw.replace(/[^0-9a-fA-F]/g, '');
  if (hex.length >= 8) return hex.slice(0, 128).toLowerCase();
  return raw.replace(/\s+/g, '').slice(0, 128);
}

// /proc/cpuinfo 里形如：Serial		: 9463828916c5e6e5
export function parseCpuSerial(text) {
  const m = /^Serial\s*:\s*([0-9a-fA-F]{6,})\s*$/m.exec(String(text == null ? '' : text));
  return m ? m[1] : '';
}

// ip link show wlan0 里形如：link/ether 60:7d:09:cb:42:8f brd ff:ff:ff:ff:ff:ff
export function parseIpLinkMac(text) {
  const m = /link\/ether\s+([0-9a-fA-F]{2}(?::[0-9a-fA-F]{2}){5})/.exec(String(text == null ? '' : text));
  return m ? m[1] : '';
}

// 依次尝试各来源，返回 { id, source }；全失败返回 { id:'', source:'none' }。
// run(cmd) 返回命令输出（读不到给空串）；nativeWlan0() 是宿主的原生读法（可缺省）。
export function resolveDeviceId({ run, nativeWlan0 } = {}) {
  const exec = typeof run === 'function' ? run : () => '';
  const attempts = [
    ['dbus-machine-id', () => exec('cat /var/lib/dbus/machine-id 2>/dev/null')],
    ['cpu-serial', () => parseCpuSerial(exec('cat /proc/cpuinfo 2>/dev/null'))],
    ['native-wlan0', () => (typeof nativeWlan0 === 'function' ? nativeWlan0() : '')],
    ['sys-wlan0', () => exec('cat /sys/class/net/wlan0/address 2>/dev/null')],
    ['ip-link', () => parseIpLinkMac(exec('ip link show wlan0 2>/dev/null'))],
  ];
  for (const [source, read] of attempts) {
    let value = '';
    try { value = normalizeDeviceId(read()); } catch (_) { value = ''; }
    if (value) return { id: value, source };
  }
  return { id: '', source: 'none' };
}

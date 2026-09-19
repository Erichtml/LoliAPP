/**
 * system-volume.js — 读写「真正的系统音量」
 *
 * 为什么要这么绕：
 *   页面底部那个 `- 100% +` 以前读的是 App 自己存在 dbase 里的副本（初值恒为 1.0），
 *   所以每次进页面都显示 100%，跟设备实际音量毫无关系；± 按钮也只调宿主 volume 模块，
 *   那个模块并不一定存在。
 *
 * 现在的取值顺序：
 *   1) 自家 bridge 的 Audio.getSystemVolume / setSystemVolume
 *      （cvi/rka：jsapi/src_cvi|src_rka/Audio/Audio.cpp；
 *        rk  ：jsapi/src_rk/Audio/SysVolume.hpp —— 按本机 HAL profile 用 card0/numid3（扬声器）
 *              与 card0/numid5（模拟耳机），曲线与 libydhal_devices.so 一致）
 *        值来自 sysconfig 的 spk_volume/ahs_volume/dhs_volume/bt_volume，
 *        与状态栏/设置页同源；写入时按 HAL 的 101 项曲线写 mixer 并落盘）
 *   2) 宿主提供的 volume 模块（系统级 JSAPI，部分机型才有）
 *   3) 都没有 → 返回失败，调用方不要把显示值改成猜测值
 */

export function getBridgeModule() {
  try {
    if (typeof require === 'function') {
      var m = require('bridge');
      if (m) return m.default ? m.default : m;
    }
  } catch (e) {}
  try {
    if (typeof bridge !== 'undefined' && bridge) return bridge;
  } catch (e) {}
  return null;
}

export function getBridgeAudio(bridge) {
  try {
    var b = bridge || getBridgeModule();
    var A = b && (b.Audio || (b.default && b.default.Audio));
    if (A && typeof A.getSystemVolume === 'function' && typeof A.setSystemVolume === 'function') return A;
  } catch (e) {}
  return null;
}

export function getHostVolumeManager() {
  try {
    if (typeof require === 'function') {
      var m = require('volume');
      var mgr = m && (m.Volume || m.volume || m.default || m);
      if (mgr && typeof mgr.setVolume === 'function') return mgr;
    }
  } catch (e) {}
  try {
    if (typeof getVolumeManager === 'function') {
      var g = getVolumeManager();
      if (g && typeof g.setVolume === 'function') return g;
    }
  } catch (e) {}
  return null;
}

function clampPercent(v) {
  var n = Math.round(Number(v));
  if (!isFinite(n)) return 0;
  return Math.max(0, Math.min(100, n));
}

/**
 * 读当前输出设备的系统音量。
 * @returns {{ok:boolean, volume:number, device:string, source:string}}
 */
export function readSystemVolume(bridge) {
  var A = getBridgeAudio(bridge);
  if (A) {
    try {
      var st = A.getSystemVolume();
      if (st && typeof st.volume === 'number' && st.volume >= 0) {
        return {
          ok: true,
          volume: clampPercent(st.volume),
          device: st.device || '',
          source: 'bridge:' + (st.source || '') + '/raw=' + (st.raw === undefined ? '?' : st.raw)
        };
      }
    } catch (e) {}
  }
  var mgr = getHostVolumeManager();
  if (mgr && typeof mgr.getVolume === 'function') {
    try {
      var v = Number(mgr.getVolume());
      if (isFinite(v) && v >= 0) return { ok: true, volume: clampPercent(v), device: '', source: 'host-volume' };
    } catch (e) {}
  }
  return { ok: false, volume: -1, device: '', source: 'none' };
}

/**
 * 写系统音量（0~100）。
 * @returns {boolean} 是否成功（硬件或落盘任一成功即算成功）
 */
export function writeSystemVolume(bridge, percent) {
  var p = clampPercent(percent);
  var A = getBridgeAudio(bridge);
  if (A) {
    try {
      return A.setSystemVolume(p) !== false;
    } catch (e) {}
  }
  var mgr = getHostVolumeManager();
  if (mgr && typeof mgr.setVolume === 'function') {
    try {
      return mgr.setVolume(p) !== false;
    } catch (e) {}
  }
  return false;
}

export default { readSystemVolume: readSystemVolume, writeSystemVolume: writeSystemVolume };

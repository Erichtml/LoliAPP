/**
 * platform.js — 平台判定（唯一来源：构建期注入的 version.js）
 *
 * 原则（2026-09-11 定）：**前后端行为只读构建期注入的平台变量，不再从设备上探测**。
 * 理由：一个安装包里只有一份 native 与一份前端 bundle，前端行为（坐标语义、默认播放器、
 * canvas 能力、更新通道）必须与包内那份 native 一致；用设备探测驱动行为，一旦不一致就会
 * 出现实测错位（CVI 设备按 RK 语义传坐标 → 画面被夹成 254x90 一条）。
 *
 * 三条路径（由 build.sh 从 -p 推导并注入 version.js）：
 *   rk  = RK 通用（GStreamer kmssink）        —— 未指定平台时的默认
 *   cvi = CVITEK，X5 / S6 / S7p（glibc）
 *   rka = Rockchip A 系列，A6 / A7（uclibc）  —— 旧名 cvia
 *
 * 允许的设备查询只剩“物理事实”：屏幕分辨率/旋转（res/screen.js、Shell.getScreenSize）、
 * 外设状态（声卡/耳机/蓝牙）。它们不是平台身份，也不参与平台分支。
 */

import { isCvi, isRkA, clib } from './version.js';

/** 纯字符串匹配：文件名/标记是否属于该平台（精确段匹配，防 cvi 误匹配 cvia） */
export function platformMatches(name, platform) {
  if (!name || !platform) return false;
  const text = String(name).toLowerCase();
  const re = new RegExp('(^|[^a-z0-9])' + String(platform).toLowerCase() + '([^a-z0-9]|$)');
  return re.test(text);
}

/** 平台来源：构建期注入（唯一来源）。rk（默认）/ cvi（X5、S6、S7p）/ rka（A6、A7） */
export function platformFromBuildConstants() {
  if (isCvi) return 'cvi';
  if (isRkA || clib === 'uclibc') return 'rka';
  return 'rk';
}

/** 异步取平台（保留旧接口；恒等于构建目标，不再探测设备） */
export function resolveDevicePlatform() {
  return Promise.resolve(getDevice().platform);
}

/** 同步取平台（保留旧接口名，调用方无需改动）；值来自构建期注入 */
export function getDevicePlatformSync() {
  return getDevice().platform;
}

/** 平台显示名 */
export function platformLabel(platform) {
  if (platform === 'cvi') return 'cvi (CVITEK，X5/S6/S7p)';
  if (platform === 'rka') return 'rka (Rockchip A 系列，A6/A7；旧名 cvia)';
  if (platform === 'rk') return 'rk (Rockchip 通用)';
  return platform || 'unknown';
}

// ============================================================
//  统一平台开关（前端唯一判据）
// ============================================================
/**
 * 这份前端 bundle 是为哪个平台构建的：'rk' | 'cvi' | 'rka'。
 *
 * 前端所有平台分支只读 getDevice()（其值 = 构建期注入 === 包内 native 的实现），
 * 不要再直接读 isCvi 常量、更不要探测设备；新增分支请在 caps 里加派生能力，
 * 而不是在页面里写平台名。设备端只允许查询物理事实（分辨率/旋转、外设状态）。
 */
// 注意：这里刻意只导出函数——测试 harness 只重写 `export function`，
// 用 `export const` 会让平台模块在 vm 里直接语法错误。
const BUILD_TARGET = isCvi ? 'cvi' : ((isRkA || clib === 'uclibc') ? 'rka' : 'rk');
export function buildTarget() { return BUILD_TARGET; }

let deviceCache = null;
export function getDevice() {
  if (deviceCache) return deviceCache;
  const isRk = BUILD_TARGET === 'rk';
  const isCviTarget = BUILD_TARGET === 'cvi';
  const isRkATarget = BUILD_TARGET === 'rka';
  // 芯片家族 ≠ 代码路径：A6/A7 芯片是 RK，但它们随包发布的是 src_cvia 那份
  // 实现（fb0 + canvas + ffmpeg-alsa），所以行为 caps 必须跟"native 实现"走，
  // 只有身份判定（更新通道等）才看 chipFamily。
  deviceCache = {
    platform: BUILD_TARGET,          // ← 前端唯一开关：'rk' | 'cvi' | 'rka'
    buildTarget: BUILD_TARGET,
    chipFamily: isCviTarget ? 'cvitek' : 'rk',   // cvi=CVITEK；rk/rka=Rockchip
    isRk,
    isCvi: isCviTarget,
    isRkA: isRkATarget,
    // 由"包内 native 实现"派生的行为/能力（页面只读这些，不写平台名）
    caps: {
      coordSpace: isRk ? 'native' : 'logical',      // play(path,lx,ly,lw,lh) 传哪套坐标
      defaultPlayer: isRk ? 'video' : 'fmpeg',      // 独立打开视频时的默认播放器
      canvasExperiment: !isRk,                      // canvas 是否可用（native 有 Canvas API）
      canvasDefault: isRkATarget,                   // rka（A6/A7）默认就用 canvas 播放
      danmakuScale: isRk ? 'l' : 's',               // 弹幕字号/轨数档位
      nativeAudioEgress: isRk ? 'gst' : (isRkATarget ? 'alsa-ffmpeg' : 'aplay'),
      audioTrackSplit: !isRk,   // native 支持 ||| 分轨 + setAudioTrack
      frameCounter: !isRk,      // native 有 getFrameCounter，用它判定首帧
      nativeHole: isRk,         // 画面靠页面根 <hole> 承载（RK/GStreamer 路径）
    },
  };
  return deviceCache;
}

/**
 * 统一解析“Canvas 播放”开关（视频页渲染模式）。
 *
 * - rka（A6/A7）：**默认启用**（可用 rkaCanvasPlayer === false 显式关闭）；
 * - cvi（X5/S6/S7p）：只认显式实验开关 experimentalCanvasPlayer === true（canvas 是 opt-in）；
 * - rk：恒为 false（native 走 GStreamer kmssink + hole，没有 Canvas API）。
 *
 * @param {object|null} configs sys_adaptation_configs（Dbase.read 结果，可为空）
 * @returns {boolean}
 */
export function resolveCanvasPlayerPref(configs) {
  const caps = getDevice().caps;
  if (caps.canvasDefault) {
    // rka（A6/A7）：默认就用 canvas 播放；只有显式 rkaCanvasPlayer === false 才关掉。
    // 刻意不复用 experimentalCanvasPlayer：那个键在别处（如 CVI 族）语义是"实验性 opt-in"，
    // 而设备上它通常已被写成 false，会让默认值永远起不来。
    return !(configs && typeof configs === 'object' && configs.rkaCanvasPlayer === false);
  }
  if (!caps.canvasExperiment) return false;   // rk：native 无 Canvas API（GStreamer kmssink + hole）
  if (!configs || typeof configs !== 'object') return false;
  return configs.experimentalCanvasPlayer === true;   // cvi：显式实验开关
}

/**
 * 统一解析“B 站内嵌播放”开关（与 canvas 渲染默认值解耦）。
 * CVI 族内嵌仍是显式实验开关 opt-in（默认走全屏回调入口），rk 无 canvas/内嵌能力。
 */
export function resolveEmbedPlayerPref(configs) {
  const caps = getDevice().caps;
  if (!caps.canvasExperiment) return false;
  if (!configs || typeof configs !== 'object') return false;
  return configs.experimentalCanvasPlayer === true;
}

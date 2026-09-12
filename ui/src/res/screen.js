/**
 * 屏幕与坐标系唯一出口（多设备适配地基）。
 *
 * 三层坐标空间，任何布局/绘制代码必须先声明自己在哪一层：
 *
 *   设计空间（design）  样式与布局 px。app.js 通过 setViewPort(DESIGN_W) 声明基准，
 *                       框架按 物理宽/DESIGN_W 把设计 px 等比缩放到实际屏宽。
 *                       横向在任何设备上都恰好铺满，不要自己再做宽度换算。
 *   物理空间（physical） getScreenSize()/framebuffer/canvas 像素缓冲/原生层
 *                       （视频 punch 矩形、弹幕 overlay、触控原始坐标）。
 *   触控空间（touch）    事件坐标，词典笔上与物理空间差旋转/偏移，
 *                       由 video/keyboard 页各自的映射逻辑处理，本模块不碰。
 *
 * 纵向预算：等比缩放只锚定宽度，纵向可见的设计 px 随设备变化——
 *   S6 640x260  → designHeight()=260
 *   X5 800x254  → designHeight()=203
 *   936x280 族  → designHeight()=191
 * 页面纵向内容不得超过 designHeight()；头尾固定 + 内容 flex:1 吸收差值。
 */

// 与 app.js 的 setViewPort 保持一致，全项目只允许这里出现这一个基准值。
export const DESIGN_W = 640;
// 设计稿参考高度（S6）。仅作为兜底值与文档基准，纵向自适应规则见 designHeight()。
export const DESIGN_H_REF = 260;

let cachedScreen = null;

function readRawScreen() {
    try {
        if (typeof require === 'function') {
            var bridge = require('bridge');
            var shell = bridge && (bridge.Shell || (bridge.default && bridge.default.Shell));
            if (shell && typeof shell.getScreenSize === 'function') {
                return shell.getScreenSize() || null;
            }
        }
    } catch (e) {
        // bridge 未就绪或不存在（如单测环境）：返回 null，走兜底
    }
    return null;
}

/**
 * 归一化为横屏物理尺寸。
 * 词典笔的 cfg.json 常以竖屏上报（如 X5：254x800 + rotation 270），
 * 在 rotation 90/270 且 w<h 时交换宽高，保证调用方拿到的一律是横屏物理值。
 */
export function normalizeScreen(raw) {
    var s = raw || {};
    var w = Math.max(0, Math.round(Number(s.width) || 0));
    var h = Math.max(0, Math.round(Number(s.height) || 0));
    var rotationNum = Number(s.rotation);
    var rotation = (rotationNum === 90 || rotationNum === 180 || rotationNum === 270) ? rotationNum : 0;
    if (!w || !h) {
        return {
            width: DESIGN_W, height: DESIGN_H_REF, rotation: rotation,
            xoffset: 0, yoffset: 0, fallback: true
        };
    }
    if ((rotation === 90 || rotation === 270) && w < h) {
        var t = w; w = h; h = t;
    }
    return {
        width: w, height: h, rotation: rotation,
        xoffset: Math.max(0, Math.floor(Number(s.xoffset) || 0)),
        yoffset: Math.max(0, Math.floor(Number(s.yoffset) || 0)),
        touchRotation: Number(s.touchRotation) || rotation,
        touchOffsetX: Math.max(0, Math.floor(Number(s.touchOffsetX) || 0)),
        touchOffsetY: Math.max(0, Math.floor(Number(s.touchOffsetY) || 0)),
        fallback: false
    };
}

/**
 * 横屏物理屏幕信息（带缓存）。读取失败不缓存，下次调用重试；
 * 始终成功返回（兜底 640x260），调用方无需判空。
 */
export function getScreen(force) {
    if (!cachedScreen || force) {
        var raw = readRawScreen();
        if (raw) cachedScreen = normalizeScreen(raw);
    }
    return cachedScreen || normalizeScreen(null);
}

/** 框架对设计 px 的放大倍数 = 物理宽 / DESIGN_W。S6=1.0、X5=1.25、936 族≈1.46。 */
export function designScale(screen) {
    var s = screen || getScreen();
    return Math.max(1, s.width) / DESIGN_W;
}

/**
 * 纵向可见设计预算：物理高 ÷ designScale()。
 * 页面纵向固定内容（不含 flex:1 吸收区）的总和不得超过该值。
 */
export function designHeight(screen) {
    var s = screen || getScreen();
    return Math.round(Math.max(1, s.height) / designScale(s));
}

/** 设计 px → 物理 px（横向纵向同倍数）。用于 canvas 缓冲、原生层矩形换算。 */
export function designToPhysical(value, screen) {
    return Math.round((Number(value) || 0) * designScale(screen));
}

/** 物理 px → 设计 px。用于把 getScreenSize/触控等物理量换回样式坐标。 */
export function physicalToDesign(value, screen) {
    return Math.round((Number(value) || 0) / designScale(screen));
}

/** 批量换算矩形 {left,top,width,height}，方向见 designToPhysical/physicalToDesign。 */
export function convertRect(rect, toPhysical, screen) {
    var r = rect || {};
    var fn = toPhysical ? designToPhysical : physicalToDesign;
    return {
        left: fn(r.left !== undefined ? r.left : r.x, screen),
        top: fn(r.top !== undefined ? r.top : r.y, screen),
        width: fn(r.width !== undefined ? r.width : r.w, screen),
        height: fn(r.height !== undefined ? r.height : r.h, screen)
    };
}

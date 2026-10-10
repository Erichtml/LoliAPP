// qq-message-window.js - 计算器聊天消息的有界渲染窗口（纯逻辑）

function keyOf(message, index) {
  if (message && message.key != null) return String(message.key);
  if (message && message.msgId != null) return String(message.msgId);
  return `index:${index}`;
}

export function createMessageWindow(options) {
  const opts = options || {};
  let messages = Array.isArray(opts.messages) ? opts.messages.slice() : [];
  const before = Math.max(0, Math.floor(Number(opts.overscanBefore) || 20));
  const after = Math.max(0, Math.floor(Number(opts.overscanAfter) || 20));
  const maxRendered = Math.max(1, Math.floor(Number(opts.maxRendered) || 80));
  const estimated = Math.max(1, Math.floor(Number(opts.estimatedRowHeight) || 40));
  const heights = new Map();
  let scrollOffset = 0;
  let viewportHeight = estimated * Math.min(maxRendered, 10);
  let atBottom = true;
  let anchor = null;
  let shouldFollowBottom = false;

  function heightAt(index) {
    const key = keyOf(messages[index], index);
    return heights.get(key) || estimated;
  }

  function indexForOffset(offset) {
    let total = 0;
    for (let i = 0; i < messages.length; i += 1) {
      const h = heightAt(i);
      if (total + h > offset) return i;
      total += h;
    }
    return Math.max(0, messages.length - 1);
  }

  function snapshot() {
    const logicalCount = messages.length;
    if (!logicalCount) return { startIndex: 0, endIndex: -1, visibleMessages: [], topSpacerHeight: 0, bottomSpacerHeight: 0, logicalCount: 0, renderedCount: 0, shouldFollowBottom };
    // 首屏已经限制到 30～80 行，直接交给原生布局，图片/语音高度不能用固定值猜。
    if (opts.renderSmallWindow === true && logicalCount <= maxRendered) {
      return { startIndex: 0, endIndex: logicalCount - 1, visibleMessages: messages.slice(),
        topSpacerHeight: 0, bottomSpacerHeight: 0, logicalCount, renderedCount: logicalCount, shouldFollowBottom };
    }
    const center = indexForOffset(Math.max(0, scrollOffset));
    let startIndex = Math.max(0, center - before);
    let endIndex = Math.min(logicalCount - 1, center + after);
    if (endIndex - startIndex + 1 > maxRendered) endIndex = Math.min(logicalCount - 1, startIndex + maxRendered - 1);
    const visibleMessages = messages.slice(startIndex, endIndex + 1);
    let topSpacerHeight = 0;
    for (let i = 0; i < startIndex; i += 1) topSpacerHeight += heightAt(i);
    let renderedHeight = 0;
    for (let i = startIndex; i <= endIndex; i += 1) renderedHeight += heightAt(i);
    let totalHeight = topSpacerHeight + renderedHeight;
    for (let i = endIndex + 1; i < logicalCount; i += 1) totalHeight += heightAt(i);
    return { startIndex, endIndex, visibleMessages, topSpacerHeight, bottomSpacerHeight: Math.max(0, totalHeight - topSpacerHeight - renderedHeight), logicalCount, renderedCount: visibleMessages.length, shouldFollowBottom };
  }

  return {
    getSnapshot: snapshot,
    onScroll(offset, viewport) {
      scrollOffset = Math.max(0, Number(offset) || 0);
      if (Number(viewport) > 0) viewportHeight = Number(viewport);
      const current = snapshot();
      const total = current.topSpacerHeight + current.visibleMessages.reduce((sum, _, i) => sum + heightAt(current.startIndex + i), 0) + current.bottomSpacerHeight;
      atBottom = scrollOffset + viewportHeight >= total - estimated;
      shouldFollowBottom = false;
      return snapshot();
    },
    setAtBottom(value) { atBottom = value === true; },
    setAnchor(key, offset) { anchor = { key: String(key), offset: Number(offset) || 0 }; },
    prepend(newMessages) {
      const list = Array.isArray(newMessages) ? newMessages : [];
      const addedHeight = list.reduce((sum, _, index) => sum + (heights.get(keyOf(list[index], index)) || estimated), 0);
      messages = list.concat(messages);
      scrollOffset += addedHeight;
      return { anchorKey: anchor ? anchor.key : null, offsetDelta: addedHeight };
    },
    append(newMessages) {
      const list = Array.isArray(newMessages) ? newMessages : [];
      messages = messages.concat(list);
      shouldFollowBottom = atBottom && list.length > 0;
    },
    updateRowHeight(key, height) {
      const target = String(key);
      const value = Math.max(1, Math.floor(Number(height) || estimated));
      const oldValue = heights.get(target) || estimated;
      if (value !== oldValue) {
        const before = snapshot();
        let targetIndex = -1;
        for (let i = 0; i < messages.length; i += 1) {
          if (keyOf(messages[i], i) === target) { targetIndex = i; break; }
        }
        heights.set(target, value);
        if (targetIndex >= 0 && targetIndex < before.startIndex) scrollOffset += value - oldValue;
      } else {
        heights.set(target, value);
      }
      return snapshot();
    },
    scrollToKey(key) {
      const target = String(key);
      let offset = 0;
      for (let i = 0; i < messages.length; i += 1) {
        if (keyOf(messages[i], i) === target) return offset;
        offset += heightAt(i);
      }
      return -1;
    },
    destroy() { messages = []; heights.clear(); anchor = null; shouldFollowBottom = false; },
  };
}

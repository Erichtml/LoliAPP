'use strict';

function rect(value) {
  var source = value || {};
  return {
    x: Number(source.x !== undefined ? source.x : source.left) || 0,
    y: Number(source.y !== undefined ? source.y : source.top) || 0,
    width: Math.max(1, Number(source.width) || 1),
    height: Math.max(1, Number(source.height) || 1)
  };
}

export function createVideoSurfaceController(player) {
  var generation = 0;
  var opened = false;
  var suspended = false;
  var capabilities = {
    continuousTouch: false, snapshot: false, hotRect: false,
    viewportCrop: false, danmakuOverlay: false
  };

  function accepts(value) {
    return opened && Number(value) === generation;
  }

  return {
    capabilities: function () {
      if (player && typeof player.getSurfaceCapabilities === 'function') {
        try { capabilities = Object.assign({}, capabilities, player.getSurfaceCapabilities() || {}); } catch (e) {}
      }
      return Object.assign({}, capabilities);
    },
    open: function (options) {
      options = options || {};
      generation = Math.max(1, Number(options.generation) || 1);
      var result = { ok: true, inputBackend: 'dom', snapshotBackend: 'none' };
      if (player && typeof player.openSurface === 'function') {
        try { result = player.openSurface(Object.assign({}, options, { generation: generation, targetRect: rect(options.targetRect) })) || result; }
        catch (e) { result = { ok: false, inputBackend: 'dom', snapshotBackend: 'none' }; }
      }
      opened = result.ok !== false;
      suspended = false;
      return result;
    },
    update: function (options) {
      options = options || {};
      if (!accepts(options.generation)) return false;
      if (player && typeof player.updateSurface === 'function') {
        try { return !!player.updateSurface(Object.assign({}, options, { targetRect: rect(options.targetRect) })); } catch (e) { return false; }
      }
      if (player && typeof player.setRenderRect === 'function' && options.visible !== false) {
        var target = rect(options.targetRect);
        try { return !!player.setRenderRect(target.x, target.y, target.width, target.height); } catch (e2) { return false; }
      }
      return false;
    },
    suspend: function (options) {
      options = options || {};
      if (!accepts(options.generation)) return { ok: false, position: 0, snapshot: { available: false } };
      var result = null;
      if (player && typeof player.suspendSurface === 'function') {
        try { result = player.suspendSurface({ generation: generation, captureFrame: options.captureFrame !== false }); } catch (e) {}
      }
      if (!result) {
        try { if (player && typeof player.pause === 'function') player.pause(); } catch (e2) {}
        result = { ok: true, position: Number(options.position) || 0, snapshot: { available: false } };
      }
      suspended = result.ok === true;
      return result;
    },
    resume: function (options) {
      options = options || {};
      if (!accepts(options.generation)) return false;
      var ok = false;
      if (player && typeof player.resumeSurface === 'function') {
        try { ok = !!player.resumeSurface({ generation: generation, targetRect: rect(options.targetRect), paused: !!options.paused }); } catch (e) {}
      } else if (player) {
        try { if (options.paused) player.pause(); else player.resume(); ok = true; } catch (e2) {}
      }
      if (ok) suspended = false;
      return ok;
    },
    poll: function () {
      if (!opened || suspended || !player || typeof player.pollSurfaceEvents !== 'function') return [];
      try {
        return player.pollSurfaceEvents() || [];
      } catch (e) { return []; }
    },
    close: function (requestedGeneration) {
      if (!accepts(requestedGeneration)) return false;
      var ok = false;
      if (player && typeof player.closeSurface === 'function') {
        try { ok = !!player.closeSurface({ generation: generation }); } catch (e) {}
      } else if (player && typeof player.stop === 'function') {
        try { player.stop(); ok = true; } catch (e2) {}
      }
      opened = false; suspended = false; generation = 0;
      return ok;
    },
    isOpen: function () { return opened; },
    isSuspended: function () { return suspended; },
    generation: function () { return generation; }
  };
}

export default createVideoSurfaceController;

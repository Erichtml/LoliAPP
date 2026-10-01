// 笔上 QQ 启动时间线：只记录白名单阶段和非敏感耗时。
export const STARTUP_STAGES = Object.freeze([
  'page_mounted', 'bridge_ready', 'minimal_store_ready', 'cached_identity_ready',
  'ws_create', 'ws_open', 'device_ready', 'login_info', 'self_id_ready',
  'avatar_source_ready', 'avatar_loaded', 'background_hydrate_start', 'background_hydrate_finish'
]);

let seed = 0;

function safeNumber(value) {
  const n = Number(value);
  return Number.isFinite(n) ? n : 0;
}

export function startupEligibility(options = {}) {
  if (options.backgroundActive) return { eligible: false, reason: 'background_owned' };
  if (options.coldPath) return { eligible: false, reason: 'cold_path' };
  if (!options.hasCachedConnection) return { eligible: false, reason: 'missing_connection' };
  if (!options.hasCachedIdentity) return { eligible: false, reason: 'missing_identity' };
  if (!options.transportReady) return { eligible: false, reason: 'transport_unready' };
  return { eligible: true, reason: '' };
}

export function createStartupTimeline(clock = Date.now) {
  const bootId = String(safeNumber(clock())) + '-' + String(++seed);
  let firstAt = null;
  let lastStage = '';
  const stages = {};
  return {
    bootId,
    mark(stage) {
      if (STARTUP_STAGES.indexOf(stage) < 0) return null;
      const at = safeNumber(clock());
      if (firstAt === null) firstAt = at;
      const event = { stage, elapsed: Math.max(0, at - firstAt) };
      stages[stage] = event;
      lastStage = stage;
      return { ...event };
    },
    elapsed(stage) {
      return stages[stage] ? stages[stage].elapsed : null;
    },
    snapshot() {
      return { bootId, stages: { ...stages }, eligible: false, failureReason: '', lastStage };
    },
    finish() { return this.snapshot(); }
  };
}

export function resolveQQConnectionOwner(options = {}) {
  if (options.backgroundEnabled && options.backgroundConnected) return 'background';
  if (options.foregroundVisible) return 'foreground';
  return 'none';
}

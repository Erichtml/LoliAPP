// One host timer per JS runtime. All page/mixin jobs share this queue, including
// one-shot retries; separate recursive timeout chains still cost host timers.
export function createTimerScheduler(options) {
  options = options || {};
  var nativeSet = options.setTimeout || setTimeout;
  var nativeClear = options.clearTimeout || clearTimeout;
  var now = options.now || Date.now;
  var report = options.onError || function (error) {
    if (typeof console !== 'undefined' && console.error) console.error('[runtime-timers]', error);
  };
  var jobs = {};
  var sequence = 0;
  var timer = null;
  var wakeAt = 0;
  var ticking = false;

  function earliest() {
    var next = null;
    for (var id in jobs) {
      var job = jobs[id];
      if (!next || job.at < next.at || (job.at === next.at && job.id < next.id)) next = job;
    }
    return next;
  }
  function arm() {
    if (ticking) return;
    var job = earliest();
    if (!job) {
      if (timer !== null) nativeClear(timer);
      timer = null;
      return;
    }
    // Yield between jobs: never drain a burst of network/DB callbacks in one turn.
    var at = Math.max(now() + 4, job.at);
    if (timer !== null && wakeAt <= at) return;
    if (timer !== null) nativeClear(timer);
    wakeAt = at;
    timer = nativeSet(tick, Math.max(4, at - now()));
  }
  function tick() {
    timer = null;
    ticking = true;
    var job = earliest();
    if (job && job.at <= now()) {
      if (job.repeat) job.at = now() + job.delay; // no catch-up storm after a slow callback
      else delete jobs[job.id];
      try { job.fn.apply(null, job.args); } catch (error) {
        try { report(error); } catch (ignored) {}
      }
    }
    ticking = false;
    arm();
  }
  function add(fn, delay, repeat, args) {
    if (typeof fn !== 'function') throw new TypeError('Timer callback must be a function');
    delay = Math.max(4, Number(delay) || 0);
    if (!isFinite(delay)) delay = 2147483647;
    var id = ++sequence;
    jobs[id] = { id: id, fn: fn, delay: delay, at: now() + delay, repeat: repeat, args: args };
    arm();
    return id;
  }
  function cancel(id) {
    delete jobs[id];
    arm();
  }
  return {
    setTimeout: function (fn, delay) { return add(fn, delay, false, Array.prototype.slice.call(arguments, 2)); },
    setInterval: function (fn, delay) { return add(fn, delay, true, Array.prototype.slice.call(arguments, 2)); },
    clearTimeout: cancel,
    clearInterval: cancel
  };
}

var shared = createTimerScheduler();
var scheduleTimeout = shared.setTimeout;
var scheduleInterval = shared.setInterval;
var cancelTimeout = shared.clearTimeout;
var cancelInterval = shared.clearInterval;
export { scheduleTimeout as setTimeout, scheduleInterval as setInterval,
  cancelTimeout as clearTimeout, cancelInterval as clearInterval };

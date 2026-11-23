export const BACKGROUND_API_VERSION = 1;

export function validateBackground(spec) {
  if (spec?.version !== BACKGROUND_API_VERSION || typeof spec.start !== 'function') {
    throw new TypeError('Unsupported background app protocol');
  }
  return Object.freeze({version: spec.version, start: spec.start});
}

export class BackgroundApps {
  constructor(notify, onError = () => {}) {
    this.notify = notify;
    this.onError = onError;
    this.apps = new Map();
    this.active = false;
    this.dead = false;
  }

  register(id, spec) {
    if (this.dead || this.apps.has(id)) throw new Error('Background app already registered or runtime closed: ' + id);
    this.apps.set(id, {spec: validateBackground(spec), run: null});
  }

  resume() {
    if (this.dead || this.active) return;
    this.active = true;
    for (const [id, app] of this.apps) {
      if (!this.active) break;
      const run = {cleanups: []};
      app.run = run;
      const isActive = () => app.run === run;
      const onStop = cleanup => {
        if (typeof cleanup !== 'function') throw new TypeError('Expected a background cleanup function');
        if (isActive()) run.cleanups.push(cleanup);
        else cleanup();
      };
      try {
        app.spec.start(Object.freeze({
          isActive,
          onStop,
          notify: event => isActive() && this.notify({...event, route: id})
        }));
      } catch (error) {
        if (isActive()) this.stop(id, app);
        this.onError(id, error);
      }
    }
  }

  stop(id, app) {
    const run = app.run;
    if (!run) return;
    app.run = null;
    for (const cleanup of run.cleanups.reverse()) {
      try { cleanup(); } catch (error) { this.onError(id, error); }
    }
  }

  suspend() {
    this.active = false;
    for (const [id, app] of this.apps) this.stop(id, app);
  }

  destroy() {
    this.dead = true;
    this.suspend();
    this.apps.clear();
  }
}

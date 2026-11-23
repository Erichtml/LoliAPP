// Host tool UI stays in the main app's system modal; only results cross HTTP.
export const floatingToolsMixin = {
  data() {
    return { floatingToolVisible: false, floatingToolKind: '', floatingToolOptions: {} };
  },
  methods: {
    expireFloatingTools() {
      const tasks = this._standaloneToolTasks || {};
      const now = Date.now();
      Object.keys(tasks).forEach(req => {
        if (now - tasks[req].at <= 10 * 60 * 1000) return;
        if (this.floatingToolOptions.hostReq === req) this.cancelFloatingTool();
        delete tasks[req];
      });
    },
    openFloatingTool(data) {
      if (!/^(8001687764241359|8001687764241360|8001687764241361)_[a-z0-9_]+$/.test(data.req || '') ||
          !/^falcon:\/\/80016877642413(?:59|60|61)\/index$/.test(data.caller || '') ||
          data.caller !== 'falcon://' + data.req.split('_')[0] + '/index' ||
          ['camera', 'files'].indexOf(data.kind) < 0) {
        return { status: 400, body: { error: 'invalid_request' } };
      }
      const tasks = this._standaloneToolTasks || (this._standaloneToolTasks = {});
      const old = tasks[data.req];
      // A retry after a lost HTTP response must not remount or erase a result.
      if (old) {
        if (old.kind !== data.kind || old.caller !== data.caller) return { status: 400, body: { error: 'request_mismatch' } };
        return { status: 200, body: { ok: 1 } };
      }
      if (this.floatingGalleryVisible || Object.keys(tasks).some(req => !tasks[req].done)) {
        return { status: 409, body: { error: 'busy' } };
      }
      tasks[data.req] = { at: Date.now(), kind: data.kind, caller: data.caller, done: false };
      this.floatingToolKind = data.kind;
      this.floatingToolOptions = { hostReq: data.req, hostCaller: data.caller, from: 'standalone',
        pickNonce: data.req, pickT: Date.now(), camReq: data.req };
      this.floatingToolVisible = true;
      return { status: 200, body: { ok: 1 } };
    },
    finishFloatingTool(req, value) {
      const task = (this._standaloneToolTasks || {})[req];
      if (!task) return false;
      if (!task.done) {
        task.value = typeof value === 'string' && value ? value : null;
        task.cancelled = !task.value;
        task.done = true;
      }
      if (this.floatingToolOptions.hostReq === req) {
        this.floatingToolVisible = false;
        this.floatingToolOptions = {};
        this.floatingToolKind = '';
      }
      return true;
    },
    onFloatingToolDone(result) {
      if (!result || result.req !== this.floatingToolOptions.hostReq) return;
      this.finishFloatingTool(result.req, result.cancelled ? null : result.value);
    },
    cancelFloatingTool() {
      const req = this.floatingToolOptions.hostReq;
      if (req) this.finishFloatingTool(req, null);
    }
  }
};

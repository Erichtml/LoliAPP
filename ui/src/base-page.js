const DEBUG = false
function _collectFalconEventIds(name, callback)
{
  const evtList = $falcon.eventMap[name]
  if (evtList) {
    if (callback) {
      const index = evtList.findIndex(item => item.callback === callback || item.id === callback);
      if (index !== -1) {
        return [evtList[index].id]
      }
    } else {
      return evtList.map((item) => item.id)
    }
  }
  return []
}

import { Fetch } from 'bridge';
import { AUTH_LOGIN_URL } from './res/base.js';

const fetchUpdateEntries = []

function normalizeFetchUpdateMs(ms) {
  var n = parseInt(ms, 10)
  if (isNaN(n) || n < 16) return 32
  return n
}

function findFetchUpdateEntry(fetchModule) {
  for (var i = 0; i < fetchUpdateEntries.length; i++) {
    if (fetchUpdateEntries[i].fetchModule === fetchModule) {
      return fetchUpdateEntries[i]
    }
  }
  return null
}

function startFetchUpdateTimer(entry) {
  if (!entry || !entry.fetchModule || typeof entry.fetchModule.__update !== 'function') return
  if (entry.timer) clearInterval(entry.timer)
  entry.timer = setInterval(function () {
    try {
      entry.fetchModule.__update()
    } catch (err) {
      DEBUG && console.log('[FetchUpdater]', err)
    }
  }, entry.intervalMs)
}

export function acquireFetchUpdater(fetchModule, intervalMs) {
  if (!fetchModule || typeof fetchModule.__update !== 'function') return null

  var nextMs = normalizeFetchUpdateMs(intervalMs)
  var entry = findFetchUpdateEntry(fetchModule)
  if (!entry) {
    entry = {
      fetchModule: fetchModule,
      intervalMs: nextMs,
      callerIntervals: [],
      refCount: 0,
      timer: null
    }
    fetchUpdateEntries.push(entry)
  } else if (nextMs < entry.intervalMs) {
    entry.intervalMs = nextMs
    if (entry.timer) startFetchUpdateTimer(entry)
  }

  entry.refCount += 1
  entry.callerIntervals.push(nextMs)
  if (!entry.timer) startFetchUpdateTimer(entry)

  return { fetchModule: fetchModule, intervalMs: nextMs }
}

export function releaseFetchUpdater(token) {
  if (!token || !token.fetchModule) return

  for (var i = 0; i < fetchUpdateEntries.length; i++) {
    var entry = fetchUpdateEntries[i]
    if (entry.fetchModule !== token.fetchModule) continue

    entry.refCount -= 1
    var idx = entry.callerIntervals.indexOf(token.intervalMs)
    if (idx !== -1) entry.callerIntervals.splice(idx, 1)

    if (entry.refCount <= 0) {
      if (entry.timer) clearInterval(entry.timer)
      fetchUpdateEntries.splice(i, 1)
    } else if (entry.callerIntervals.length > 0) {
      var newMin = Math.min.apply(null, entry.callerIntervals)
      if (newMin > entry.intervalMs) {
        entry.intervalMs = newMin
        startFetchUpdateTimer(entry)
      }
    }
    return
  }
}

class PageRes extends $falcon.Page {
  constructor() {
    super()
    this.falconOnTokens = []  // [[token, name], ...]
    this.timeoutTokens = new Set()  // [token, ...]
    this.intervalTokens = new Set()  // [token, ...]

    this._fetchUpdateToken = acquireFetchUpdater(Fetch, 64)
  }

  on(name, callback) {
    const token = $falcon.on(name, callback)
    this.falconOnTokens.push([token, name])
    return token
  }

  off(name, callback) {
    const falconOnTokens2 = []
    let idsWillRemoved = _collectFalconEventIds(name, callback)
    DEBUG && console.log(`idsWillRemoved ${JSON.stringify(idsWillRemoved)}`)
    idsWillRemoved = new Set(idsWillRemoved)
    for (let [token, name] of this.falconOnTokens) {
      if (idsWillRemoved.has(token)) {
        continue
      }
      falconOnTokens2.push([token, name])
    }
    this.falconOnTokens = falconOnTokens2

    $falcon.off(name, callback)
  }
  trigger(name, options) {
    $falcon.trigger(name, options)
  }
  setTimeout(func, ms) {
    const token = setTimeout(() => {
      this.timeoutTokens.delete(token)
      func()
    }, ms)
    this.timeoutTokens.add(token)
    return token
  }
  setInterval(func, ms) {
    const token = setInterval(func, ms)
    this.intervalTokens.add(token)
    return token
  }
  clearTimeout(token) {
    this.timeoutTokens.delete(token)
    clearTimeout(token)
  }
  clearInterval(token) {
    this.intervalTokens.delete(token)
    clearInterval(token)
  }
  release() {
    if (this._fetchUpdateToken) {
      releaseFetchUpdater(this._fetchUpdateToken)
      this._fetchUpdateToken = null
    }
    for (let [token, name] of this.falconOnTokens) {
      DEBUG && console.log(`release $falcon.on token ${token}`)
      $falcon.off(name, token)
    }
    this.falconOnTokens.length = 0
    for (let token of this.timeoutTokens) {
      DEBUG && console.log(`release setTimeout token ${token}`)
      clearTimeout(token)
    }
    this.timeoutTokens.clear()
    for (let token of this.intervalTokens) {
      DEBUG && console.log(`release setInterval token ${token}`)
      clearInterval(token)
    }
    this.intervalTokens.clear()
  }
}

export class BasePage extends PageRes {
  /**
   * 构造函数,页面生命周期内只执行一次
   */
  constructor() {
    super()
    this.pageKey = ''
  }

  updatePageIdentity(options) {
    const nextPageKey = options && (options._pageKey || options.pageKey)
    if (nextPageKey) this.pageKey = String(nextPageKey)
    if (!this.pageKey) return
    try {
      const bridge = require('bridge')
      if (bridge.__pageContext && typeof bridge.__pageContext.setPageId === 'function') {
        bridge.__pageContext.setPageId(this.pageKey)
      }
    } catch (err) {}
  }

  // some Util
  async sleep(ms) {
    return new Promise((resolve) => {
      this.setTimeout(() => {
        resolve()
      }, ms)
    })
  }

  /**
   * 自动重连逻辑：使用保存的账号密码重新登录一次
   * @returns {Promise<string|null>} 返回新的 cookie 或 null
   */
  async doAutoLogin() {
    try {
      let bridge = null;
      try { bridge = require('bridge'); } catch (e) {}
      if (!bridge && typeof globalThis.bridge !== 'undefined') bridge = globalThis.bridge;
      
      const Dbase = bridge ? (bridge.Datas || bridge.Dbase || (bridge.default && (bridge.default.Datas || bridge.default.Dbase))) : null;
      const FetchModule = bridge ? (bridge.Fetch || (bridge.default && bridge.default.Fetch)) : null;
      
      if (!Dbase || !FetchModule) return null;
      
      const session = Dbase.read('sys_login_session');
      if (!session || !session.id || !session.pw) return null;
      
      // 提取 QQ 号
      const account = String(session.id).replace('@qq.com', '').trim();
      const password = session.pw;
      
      const res = await FetchModule.fetch(AUTH_LOGIN_URL, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id: account, pw: password }),
        timeout: 15,
        verifySSL: false
      });
      
      let data = null;
      try { data = res.json(); } catch(e) {
        try { data = JSON.parse(res.text()); } catch(e2) {}
      }
      
      if (data && data.code === 1 && data.cookie) {
        session.cookie = data.cookie;
        Dbase.write('sys_login_session', session);
        return data.cookie;
      }
    } catch (e) {
      console.log('[BasePage] Auto-login error:', e);
    }
    return null;
  }

  /**
   * 页面生命周期:首次启动
   * @param Object options 页面启动参数
   */
  onLoad(options) {
    super.onLoad(options)
    this.options = options
    this.updatePageIdentity(options)
  }

  /**
   * 页面生命周期:页面重新进入
   * 其他应用或者系统通过$falcon.navTo()方法重新启动页面.可以通过这个回调拿到新启动的参数
   * @param Object options 重新启动参数
   */
  onNewOptions(options) {
    super.onNewOptions(options)
    this.options = options
    this.updatePageIdentity(options)
    if (this.$root && this.$root.onNewOptions) {
      this.$root.onNewOptions(options)
    }
  }

  /**
   * 页面生命周期:页面进入前台
   */
  onShow() {
    super.onShow()
    this.updatePageIdentity(this.options)

    //onshow以后组件才创建,可以调用组件的方法
    if (this.$root.onShow) {
      this.$root.onShow()
    }
  }

  /**
   * 页面生命周期:页面进入后台
   */
  onHide() {
    super.onHide()
    if (this.$root.onHide) {
      this.$root.onHide()
    }
  }

  /**
   * 页面生命周期:页面卸载
   */
  onUnload() {
    try {
      super.onUnload()
      if (this.$root.onUnload) {
        this.$root.onUnload()
      }
    } finally {
      if (this.release) {
        // to call PageRes release method
        this.release()
      }
    }
  }

  beforeVueInstantiate(Vue) {
    try {
      Vue.prototype.$workspace = globalThis.$workspace
      Vue.prototype.$appid = globalThis.$appid
    } catch (err) {
      DEBUG && console.log(err)
    }
  }
}

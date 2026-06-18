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
      refCount: 0,
      timer: null
    }
    fetchUpdateEntries.push(entry)
  } else if (nextMs < entry.intervalMs) {
    entry.intervalMs = nextMs
    if (entry.timer) startFetchUpdateTimer(entry)
  }

  entry.refCount += 1
  if (!entry.timer) startFetchUpdateTimer(entry)

  return { fetchModule: fetchModule }
}

export function releaseFetchUpdater(token) {
  if (!token || !token.fetchModule) return

  for (var i = 0; i < fetchUpdateEntries.length; i++) {
    var entry = fetchUpdateEntries[i]
    if (entry.fetchModule !== token.fetchModule) continue

    entry.refCount -= 1
    if (entry.refCount <= 0) {
      if (entry.timer) clearInterval(entry.timer)
      fetchUpdateEntries.splice(i, 1)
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

    this._fetchUpdateToken = acquireFetchUpdater(Fetch, 32)
  }

  on(name, callback) {
    const token = $falcon.on(name, callback)
    this.falconOnTokens.push([token, name])
    return token
  }

  off(name, callback) {
    const falconOnTokens2 = []
    let idsWillRemoved = _collectFalconEventIds(name, callback)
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
      $falcon.off(name, token)
    }
    this.falconOnTokens.length = 0
    for (let token of this.timeoutTokens) {
      clearTimeout(token)
    }
    this.timeoutTokens.clear()
    for (let token of this.intervalTokens) {
      clearInterval(token)
    }
    this.intervalTokens.clear()
  }
}

export class BasePage extends PageRes {
  /**
   * 鏋勯€犲嚱鏁?椤甸潰鐢熷懡鍛ㄦ湡鍐呭彧鎵ц涓€娆?   */
  constructor() {
    super()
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
   * 鑷姩閲嶈繛閫昏緫锛氫娇鐢ㄤ繚瀛樼殑璐﹀彿瀵嗙爜閲嶆柊鐧诲綍涓€娆?   * @returns {Promise<string|null>} 杩斿洖鏂扮殑 cookie 鎴?null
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
      
      // 鎻愬彇 QQ 鍙?      const account = String(session.id).replace('@qq.com', '').trim();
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
    }
    return null;
  }

  /**
   * 椤甸潰鐢熷懡鍛ㄦ湡:棣栨鍚姩
   * @param Object options 椤甸潰鍚姩鍙傛暟
   */
  onLoad(options) {
    super.onLoad(options)
    this.options = options
  }

  /**
   * 椤甸潰鐢熷懡鍛ㄦ湡:椤甸潰閲嶆柊杩涘叆
   * 鍏朵粬搴旂敤鎴栬€呯郴缁熼€氳繃$falcon.navTo()鏂规硶閲嶆柊鍚姩椤甸潰.鍙互閫氳繃杩欎釜鍥炶皟鎷垮埌鏂板惎鍔ㄧ殑鍙傛暟
   * @param Object options 閲嶆柊鍚姩鍙傛暟
   */
  onNewOptions(options) {
    super.onNewOptions(options)
    this.options = options
    if (this.$root && this.$root.onNewOptions) {
      this.$root.onNewOptions(options)
    }
  }

  /**
   * 椤甸潰鐢熷懡鍛ㄦ湡:椤甸潰杩涘叆鍓嶅彴
   */
  onShow() {
    super.onShow()

    // Child components are ready after onShow.
    if (this.$root.onShow) {
      this.$root.onShow()
    }
  }

  /**
   * 椤甸潰鐢熷懡鍛ㄦ湡:椤甸潰杩涘叆鍚庡彴
   */
  onHide() {
    super.onHide()
    if (this.$root.onHide) {
      this.$root.onHide()
    }
  }

  /**
   * 椤甸潰鐢熷懡鍛ㄦ湡:椤甸潰鍗歌浇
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
    }
  }
}

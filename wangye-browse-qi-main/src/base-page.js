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

class PageRes extends $falcon.Page {
  constructor() {
    super()
    this.falconOnTokens = []  // [[token, name], ...]
    this.timeoutTokens = new Set()  // [token, ...]
    this.intervalTokens = new Set()  // [token, ...]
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

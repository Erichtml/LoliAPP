import { BasePage } from './base-page.js'
class App extends $falcon.App {
  /**
   * 鏋勯€犲嚱鏁?搴旂敤鐢熷懡鍛ㄦ湡鍐呭彧鏋勯€犱竴娆?   */
  constructor() {
    super()
  }

  /**
   * 搴旂敤鐢熷懡鍛ㄦ湡:搴旂敤鍚姩. 鍒濆鍖栧畬鎴愭椂鍥炶皟,鍏ㄥ眬鍙Е鍙戜竴娆?
   * @param {Object} options 鍚姩鍙傛暟
   */
  onLaunch(options) {
    super.onLaunch(options)
    // 灞忓箷鍒嗚鲸鐜囬€傞厤鏈哄埗:
    // 褰?viewPort 璁剧疆750鏃? 鎵€鏈夊厓绱犲昂瀵稿彲鎸夌収璁捐绋夸负 750px 瀹藉害鏍囧噯缂栧啓,
    // 鏈€鍚庣郴缁熶細鍔ㄦ€佽绠楀睆骞曞疄闄呭昂瀵稿苟鏄剧ず.
    // this.setViewPort(750)

    // 璁剧疆椤甸潰鍩虹被,搴旂敤鍏ㄥ眬鐨?falcon.Page灏嗚鏇挎崲鎴愭澶勬寚瀹氱殑BasePage.
    // 缁ф壙鑷?falcon.Page鐨勯〉闈㈠皢缁ф壙鑷敼鍩虹被.
    // 濡傞〉闈㈡湭鎸囧畾js,鐩存帴鎸囧悜.vue鏂囦欢,椤甸潰鍒涘缓鏃朵細榛樿鍒涘缓璇ョ被鐨勫疄渚?    $falcon.useDefaultBasePageClass(BasePage)
  }

  /**
   * 搴旂敤鐢熷懡鍛ㄦ湡,搴旂敤鍚姩鎴栧簲鐢ㄤ粠鍚庡彴鍒囨崲鍒板墠鍙版椂瑙﹀彂
   */
  onShow() {
    super.onShow()
    try {
      $falcon.trigger('browser_app_show', {})
    } catch (err) {
    }
  }

  /**
   * 搴旂敤鐢熷懡鍛ㄦ湡:搴旂敤閫€鍑哄墠鎴栬€呭簲鐢ㄤ粠鍓嶅彴鍒囨崲鍒板悗鍙版椂瑙﹀彂
   */
  onHide() {
    super.onHide()
    try {
      $falcon.trigger('browser_app_hide', {})
    } catch (err) {
    }
  }

  /**
   * 搴旂敤鐢熷懡鍛ㄦ湡:搴旂敤閿€姣佸墠瑙﹀彂
   */
  onDestroy() {
    super.onDestroy()
  }
}

try {
  globalThis['window'] = {
    requestAnimationFrame,
    cancelAnimationFrame
  }
} catch (err) {
}

try {
  globalThis['process'] = {
    env: {
      NODE_ENV: 'production'
    }
  }
} catch (err) {
}

export default App

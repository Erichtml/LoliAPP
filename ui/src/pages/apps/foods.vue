<template>
  <div class="page">
    <!-- 左侧图标栏（doge 风格） -->
    <div class="rail">
      <div class="rail-btn-on" v-if="view === 'shops'" @click="switchView('shops')" @tap="switchView('shops')"><image class="rail-icon" :src="require('./foods/pin.png')"></image></div>
      <div class="rail-btn" v-else @click="switchView('shops')" @tap="switchView('shops')"><image class="rail-icon" :src="require('./foods/pin.png')"></image></div>
      <div class="rail-btn" @click="refreshCurrent" @tap="refreshCurrent"><image class="rail-icon" :src="require('./foods/refresh.png')"></image></div>
      <div class="rail-btn" @click="openCartSheet" @tap="openCartSheet">
        <image class="rail-icon" :src="require('./foods/cart.png')"></image>
        <div v-if="cartCount > 0" class="rail-badge"><text class="rail-badge-txt">{{ cartCount }}</text></div>
      </div>
      <div class="rail-btn-on" v-if="view === 'settings'" @click="switchView('settings')" @tap="switchView('settings')"><image class="rail-icon" :src="require('./foods/gear.png')"></image></div>
      <div class="rail-btn" v-else @click="switchView('settings')" @tap="switchView('settings')"><image class="rail-icon" :src="require('./foods/gear.png')"></image></div>
    </div>

    <!-- 附近店铺 -->
    <div v-if="view === 'shops'" class="main">
      <div class="hdr">
        <text class="hdr-title">附近店铺</text>
        <text class="hdr-loc">{{ locLabel }} · {{ shops.length }}家</text>
        <div class="hdr-chip" @click="switchView('search')" @tap="switchView('search')"><text class="hdr-chip-txt">搜索</text></div>
      </div>
      <scroller class="list">
        <div v-for="(s, i) in shops" :key="i" class="shop-card" @click="openMenu(s)" @tap="openMenu(s)">
          <image class="shop-pic" :src="s.pic"></image>
          <div class="shop-info">
            <text class="shop-name">{{ s.name }}</text>
            <div class="shop-row">
              <text class="shop-score">{{ s.score > 0 ? s.score + '分' : '新店' }}</text>
              <text class="shop-dim">{{ s.month_sales_tip }}</text>
              <text class="shop-dim">{{ s.distance }}</text>
            </div>
            <div class="shop-row">
              <text class="shop-tag">{{ s.min_price }}</text>
              <text class="shop-tag">{{ s.shipping_fee }}</text>
              <text class="shop-time">{{ s.delivery_time }}</text>
            </div>
          </div>
        </div>
        <div class="list-tip"><text class="tip-txt">{{ shopsTip }}</text></div>
      </scroller>
    </div>

    <!-- 搜索 -->
    <div v-else-if="view === 'search'" class="main">
      <div class="hdr">
        <div class="search-box" @click="inputKeyword" @tap="inputKeyword"><text v-if="keyword" class="search-txt">{{ keyword }}</text><text v-else class="search-ph">点击输入店名/菜品</text></div>
        <div class="hdr-chip-pink" @click="doSearch" @tap="doSearch"><text class="hdr-chip-txt-dark">搜索</text></div>
      </div>
      <scroller class="list">
        <div v-if="suggests.length">
          <text class="sec-label">搜索联想</text>
          <div v-for="(g, i) in suggests" :key="'g' + i" class="sg-row" @click="pickSuggest(g)" @tap="pickSuggest(g)"><text class="sg-txt">{{ g }}</text></div>
        </div>
        <div v-if="searchResults.length">
          <text class="sec-label">结果</text>
          <div v-for="(s, i) in searchResults" :key="'r' + i" class="shop-card" @click="openMenu(s)" @tap="openMenu(s)">
            <image class="shop-pic" :src="s.pic"></image>
            <div class="shop-info">
              <text class="shop-name">{{ s.name }}</text>
              <div class="shop-row">
                <text class="shop-score">{{ s.score > 0 ? s.score + '分' : '新店' }}</text>
                <text class="shop-dim">{{ s.month_sales_tip }}</text>
                <text class="shop-dim">{{ s.distance }}</text>
              </div>
              <div class="shop-row">
                <text class="shop-tag">{{ s.min_price }}</text>
                <text class="shop-time">{{ s.delivery_time }}</text>
              </div>
            </div>
          </div>
        </div>
        <div class="list-tip"><text class="tip-txt">{{ searchTip }}</text></div>
      </scroller>
    </div>

    <!-- 菜单 -->
    <div v-else-if="view === 'menu'" class="main">
      <div class="hdr">
        <text class="hdr-title">{{ curShop ? curShop.name : '菜单' }}</text>
        <text class="hdr-loc" v-if="poiInfo">{{ poiInfo.min_price }}元起送 · 配送约¥{{ poiInfo.shipping_fee }} · {{ curShop.delivery_time }}</text>
        <div class="hdr-chip" @click="switchView('shops')" @tap="switchView('shops')"><text class="hdr-chip-txt">换一家</text></div>
      </div>
      <div class="menu-body">
        <scroller class="cat-col">
          <div v-for="(t, i) in menuTags" :key="i">
            <div class="cat-row-on" v-if="activeTag === t.tag" @click="pickTag(t)" @tap="pickTag(t)"><text class="cat-txt-act">{{ t.name }}</text></div>
            <div class="cat-row" v-else @click="pickTag(t)" @tap="pickTag(t)"><text class="cat-txt">{{ t.name }}</text></div>
          </div>
        </scroller>
        <scroller class="prod-col">
          <div v-for="(p, i) in menuProducts" :key="i" class="prod-row">
            <image class="prod-pic" :src="p.picture"></image>
            <div class="prod-info">
              <text class="prod-name">{{ p.name }}</text>
              <text class="prod-dim">{{ (p.month_saled_content || ('月售' + (p.month_saled || 0))) + ' ' + (p.praise_content || '') }}</text>
              <div class="prod-bottom">
                <div class="prod-price-box">
                  <text class="prod-price">¥{{ p.min_price }}</text>
                  <text v-if="p.hasOrigin" class="prod-origin">¥{{ p.originPrice }}</text>
                </div>
                <div class="add-btn" @click="tapAdd(p)" @tap="tapAdd(p)"><text class="add-txt">+</text></div>
              </div>
            </div>
          </div>
          <div class="list-tip"><text class="tip-txt">{{ menuTip }}</text></div>
        </scroller>
      </div>
      <div class="cart-bar">
        <div class="cart-left" @click="openCartSheet" @tap="openCartSheet">
          <text class="cart-count">购物车 {{ cartCount }}</text>
          <text class="cart-total">¥{{ cartTotalText }}</text>
        </div>
        <div class="cart-go" v-if="cartCount > 0 && !calcLoading" @click="doCalc()" @tap="doCalc()"><text class="cart-go-txt">去算价</text></div>
        <div class="cart-go-off" v-else><text class="cart-go-txt-dim">{{ calcLoading ? '算价中…' : '去算价' }}</text></div>
      </div>
    </div>

    <!-- 设置 -->
    <div v-else-if="view === 'settings'" class="main">
      <div class="hdr"><text class="hdr-title">设置</text></div>
      <scroller class="list pad">
        <text class="sec-label">美团 Cookie（算价/预览/地址需要；仅存本机）</text>
        <div class="cookie-box" @click="inputCookie" @tap="inputCookie"><text v-if="cookie" class="search-txt">{{ cookie.length > 90 ? cookie.slice(0, 90) + '…' : cookie }}</text><text v-else class="search-ph">点击输入完整 cookie 串</text></div>
        <div class="set-row-btns">
          <div class="set-btn-pink" @click="saveCookie" @tap="saveCookie"><text class="set-btn-txt-dark">保存</text></div>
          <div class="set-btn" @click="clearCookie" @tap="clearCookie"><text class="set-btn-txt">清除</text></div>
          <div class="set-btn" @click="loadAddresses" @tap="loadAddresses"><text class="set-btn-txt">拉取地址</text></div>
        </div>
        <text class="sec-label mt16">收货地址{{ cookie ? '' : '（需 cookie）' }}</text>
        <div v-for="(a, i) in addresses" :key="'a' + i">
          <div class="addr-card-act" v-if="chosenAddrId === a.addressId" @click="chooseAddr(a)" @tap="chooseAddr(a)">
            <text class="addr-name">{{ a.name }} {{ a.phone }}{{ a.isDefault ? ' · 默认' : '' }}</text>
            <text class="addr-txt">{{ a.poi }} {{ a.address }}</text>
          </div>
          <div class="addr-card" v-else @click="chooseAddr(a)" @tap="chooseAddr(a)">
            <text class="addr-name">{{ a.name }} {{ a.phone }}{{ a.isDefault ? ' · 默认' : '' }}</text>
            <text class="addr-txt">{{ a.poi }} {{ a.address }}</text>
          </div>
        </div>
        <div class="list-tip"><text class="tip-txt">{{ addrTip }}</text></div>
        <text class="sec-label mt16">接口</text>
        <text class="kv">{{ API_BASE }}</text>
        <text class="kv-dim">免 cookie 可逛店看菜单；算价/预览建议填 cookie。无下单功能。每 IP 限 30 次/分。</text>
      </scroller>
    </div>

    <!-- 规格选择弹层 -->
    <div v-if="showSpec && specSpu" class="overlay" @click="eatEvent" @tap="eatEvent">
      <div class="sheet" @click="eatEvent" @tap="eatEvent">
        <text class="sheet-title">{{ specSpu.name }}</text>
        <div v-for="(g, gi) in specSpu.attrs" :key="gi" class="spec-group">
          <text class="spec-gname">{{ g.name }}</text>
          <div class="spec-vals">
            <div v-for="(v, vi) in g.values" :key="vi">
              <div class="spec-val-on" v-if="specChosen[gi] === v.id" @click="pickSpec(gi, v.id)" @tap="pickSpec(gi, v.id)"><text class="spec-val-txt-dark">{{ v.value }}</text></div>
              <div class="spec-val" v-else @click="pickSpec(gi, v.id)" @tap="pickSpec(gi, v.id)"><text class="spec-val-txt">{{ v.value }}</text></div>
            </div>
          </div>
        </div>
        <div class="sheet-foot">
          <text class="sheet-price">¥{{ specPrice }}</text>
          <div class="foot-btns">
            <div class="mini-btn mgr" @click="closeSpec" @tap="closeSpec"><text class="mini-btn-txt">关闭</text></div>
            <div class="cart-go" @click="confirmSpec" @tap="confirmSpec"><text class="cart-go-txt">加入购物车</text></div>
          </div>
        </div>
      </div>
    </div>

    <!-- 购物车抽屉 -->
    <div v-if="showCart" class="overlay" @click="eatEvent" @tap="eatEvent">
      <div class="sheet-tall" @click="eatEvent" @tap="eatEvent">
        <div class="sheet-head">
          <text class="sheet-title">购物车（{{ cartCount }}）</text>
          <div class="mini-btn mgr" @click="clearCart" @tap="clearCart"><text class="mini-btn-txt">清空</text></div>
          <div class="mini-btn" @click="closeCartSheet" @tap="closeCartSheet"><text class="mini-btn-txt">关闭</text></div>
        </div>
        <scroller class="cart-scroll">
          <div v-for="(c, i) in cart" :key="'c' + i" class="cart-row">
            <div class="cart-mid">
              <text class="cart-name">{{ c.name }}{{ c.specName ? ' · ' + c.specName : '' }}</text>
              <text class="cart-price">¥{{ c.price }}</text>
            </div>
            <div class="stepper">
              <div class="step-btn" @click="decCart(i)" @tap="decCart(i)"><text class="step-txt">−</text></div>
              <text class="step-num">{{ c.count }}</text>
              <div class="step-btn" @click="incCart(i)" @tap="incCart(i)"><text class="step-txt">+</text></div>
            </div>
          </div>
        </scroller>
        <div class="sheet-foot">
          <text class="sheet-price">合计 ¥{{ cartTotalText }}</text>
          <div class="cart-go" v-if="cartCount > 0 && !calcLoading" @click="doCalc(true)" @tap="doCalc(true)"><text class="cart-go-txt">去算价</text></div>
          <div class="cart-go-off" v-else><text class="cart-go-txt-dim">{{ calcLoading ? '算价中…' : '去算价' }}</text></div>
        </div>
      </div>
    </div>

    <!-- 算价/预览结果 -->
    <div v-if="showCalc" class="overlay" @click="eatEvent" @tap="eatEvent">
      <div class="sheet-tall" @click="eatEvent" @tap="eatEvent">
        <div class="sheet-head"><text class="sheet-title">结算预览</text><div class="mini-btn" @click="closeCalc" @tap="closeCalc"><text class="mini-btn-txt">关闭</text></div></div>
        <scroller class="cart-scroll">
          <text v-if="calcError" class="calc-err">{{ calcError }}</text>
          <div v-if="calcResult">
            <div class="calc-line-big"><text class="calc-k">应付</text><text class="calc-v-pink">¥{{ calcResult.total_price }}</text></div>
            <div class="calc-line"><text class="calc-k">原价</text><text class="calc-v">¥{{ calcResult.origin_total_price }}</text></div>
            <div class="calc-line" v-if="calcResult.discount_price > 0"><text class="calc-k">已优惠</text><text class="calc-v">-¥{{ calcResult.discount_price }}</text></div>
            <div class="calc-line"><text class="calc-k">配送费</text><text class="calc-v">{{ calcResult.shipping_fee_tip }}</text></div>
            <div class="calc-line" v-if="calcTip"><text class="calc-k">提示</text><text class="calc-v-dim">{{ calcTip }}</text></div>
            <text class="sec-label mt16">明细</text>
            <div v-for="(box, bi) in calcCartList" :key="'b' + bi">
              <div v-for="(it, ii) in box.product_list" :key="'i' + ii" class="calc-line"><text class="calc-k">{{ it.name }}</text><text class="calc-v">x{{ it.count }} ¥{{ it.total_price }}</text></div>
            </div>
            <text class="kv dim mt16">预览仅展示金额，不构成下单。</text>
          </div>
        </scroller>
      </div>
    </div>

    <!-- 底部 toast -->
    <div v-if="toastText" class="toast"><text class="toast-txt">{{ toastText }}</text></div>
  </div>
</template>

<script>
import { openKeyboard } from '../../res/base.js'
import { nearbyShops } from '../../res/mtwaimai.js'

export default {
  name: 'foods',
  data () {
    return {
      view: 'shops',
      API_BASE: 'http://loli.tesbin.top:64',
      locLabel: '定位中…',
      locLoading: false,
      shops: [],
      shopsTip: '附近店铺',
      keyword: '',
      suggests: [],
      searchResults: [],
      searchTip: '搜索',
      curShop: null,
      poiInfo: null,
      activeTag: null,
      menuTags: [],
      menuProducts: [],
      menuLoading: false,
      menuTip: '菜单',
      cookie: '',
      addresses: [],
      chosenAddrId: null,
      addrTip: '地址',
      cart: [],
      showSpec: false,
      specSpu: null,
      specChosen: [],
      specPrice: '0',
      showCart: false,
      showCalc: false,
      calcLoading: false,
      calcError: '',
      calcResult: null,
      calcCartList: [],
      calcCbInfo: '',
      toastText: '',
      toastTimer: null,
      lastCalcAt: 0,
      calcTip: '',
      calcItems: [],
      Bridge: null,
      Fetch: null,
      Dbase: null
    }
  },
  computed: {
    cartCount () {
      return this.cart.reduce((s, c) => s + (c.count || 0), 0)
    },
    cartTotalText () {
      return this.cart.reduce((s, c) => s + ((c.price || 0) * (c.count || 0)), 0).toFixed(2)
    }
  },
  mounted () {
    this.initBridge()
    this.loadCookie()
    this.loadShops()
  },
  methods: {
    initBridge () {
      if (this.Fetch && this.Dbase) return
      let M = null
      try { M = require('bridge') } catch (e) {}
      if (!M && typeof bridge !== 'undefined') M = bridge
      if (M) {
        const actualM = M.default ? M.default : M
        this.Bridge = actualM
        this.Fetch = actualM.Fetch || M.Fetch || null
        this.Dbase = actualM.Datas || actualM.Dbase || M.Datas || M.Dbase || null
      }
    },
    eatEvent () {},
    parseOrRaw (t) {
      if (typeof t !== 'string') return null
      try { return JSON.parse(t) } catch (e) { return { raw: t } }
    },
    plainTip (v) {
      let s = ''
      if (typeof v === 'string') s = v
      else if (v && typeof v === 'object') { try { s = JSON.stringify(v) } catch (e) { s = '' } }
      if (typeof s === 'string' && s.indexOf('{') === 0) {
        try {
          const o = JSON.parse(s)
          const cand = (o && (o.tip || o.content || o.text || (o.header_v2 && (o.header_v2.tip_text || o.header_v2.tip)))) || ''
          if (typeof cand === 'string' && cand) s = cand
        } catch (e) {}
      }
      s = String(s).replace(/\s+/g, ' ').trim()
      return s.length > 80 ? s.slice(0, 80) + '…' : s
    },
    toast (txt) {
      this.toastText = txt
      if (this.toastTimer) clearTimeout(this.toastTimer)
      this.toastTimer = setTimeout(() => { this.toastText = '' }, 1800)
    },
    readCookie () {
      if (!this.Dbase) return ''
      try {
        const v = this.Dbase.read('foods_cookie')
        if (typeof v === 'string') return v
        if (v && typeof v === 'object') return String(v.value || v.text || '')
        return ''
      } catch (e) { return '' }
    },
    loadCookie () {
      let v = ''
      try { v = this.readCookie() || '' } catch (e) { v = '' }
      if (typeof v !== 'string') v = ''
      this.cookie = v
    },
    async inputCookie () {
      try {
        const v = await openKeyboard(this.cookie || '')
        if (v === null) return
        this.cookie = v
      } catch (e) { this.toast('输入取消') }
    },
    saveCookie () {
      if (!this.Dbase) { this.toast('本机暂不可存'); return }
      try { this.Dbase.write('foods_cookie', this.cookie); this.toast('已保存') } catch (e) { this.toast('保存失败') }
    },
    clearCookie () {
      this.cookie = ''
      if (this.Dbase) { try { this.Dbase.write('foods_cookie', '') } catch (e) {} }
      this.toast('已清除')
    },
    headers (noCookie) {
      const h = {}
      if (!noCookie && this.cookie) h['X-MT-Cookie'] = this.cookie
      return h
    },
    async fetch (path, opts = {}, noCookie) {
      const url = this.API_BASE + path
      if (!this.Fetch) this.initBridge()
      if (!this.Fetch) { this.toast('网络模块未就绪'); return null }
      try {
        const res = await this.Fetch.fetch(url, {
          method: opts.method || 'GET',
          headers: Object.assign({ 'Accept': 'application/json' }, this.headers(!!noCookie), opts.headers || {}),
          body: opts.body || '',
          timeout: opts.timeout || 30
        })
        return await this.resText(res)
      } catch (e) { this.toast('请求失败'); return null }
    },
    resText (res) {
      return new Promise((resolve) => {
        if (!res) { resolve(null); return }
        if (res.data && typeof res.data === 'object') { resolve(this.parseOrRaw(JSON.stringify(res.data))); return }
        if (typeof res.text === 'function') {
          res.text().then(t => resolve(this.parseOrRaw(t))).catch(() => resolve(null))
          return
        }
        const text = res.text || res.body || res._body || ''
        resolve(this.parseOrRaw(text))
      })
    },
    // 直连适配：bridge Fetch → 原始响应文本（供 mtwaimai.js 直连美团用）
    async mtFetchText (url, opts) {
      if (!this.Fetch) this.initBridge()
      if (!this.Fetch) throw new Error('网络模块未就绪')
      const res = await this.Fetch.fetch(url, {
        method: (opts && opts.method) || 'GET',
        headers: (opts && opts.headers) || {},
        body: (opts && opts.body) || '',
        timeout: (opts && opts.timeout) || 30
      })
      if (!res) return ''
      if (typeof res.text === 'function') return await res.text()
      if (typeof res.text === 'string') return res.text
      if (typeof res.body === 'string') return res.body
      if (res.data && typeof res.data === 'object') return JSON.stringify(res.data)
      return String(res.data || '')
    },
    async loadShops () {
      // 直连优先：设备端 H5guard 签名直调美团（不走中转）；失败自动回退中转
      try {
        const list = await nearbyShops(this.mtFetchText.bind(this), 39.923889, 116.5275, 20)
        if (list && list.length) {
          this.shops = list
          this.locLabel = '北京'
          this.shopsTip = '共 ' + this.shops.length + ' 家（直连）'
          return
        }
      } catch (e) {}
      await this.loadShopsRelay()
    },
    async loadShopsRelay () {
      const data = await this.fetch('/api/shops?lat=39.923889&lng=116.5275&page=1', {}, true)
      let list = (data && String(data.code) === '0') ? data.data : null
      if (list && !Array.isArray(list) && Array.isArray(list.shops)) list = list.shops
      if (Array.isArray(list)) {
        this.shops = list.map(s => ({
          name: s.name || '未命名',
          pic: s.pic || '',
          score: typeof s.score === 'number' ? s.score : 0,
          month_sales_tip: s.month_sales_tip || (s.month_sales || ''),
          distance: s.distance || '',
          min_price: s.min_price || '',
          shipping_fee: s.shipping_fee || '',
          delivery_time: s.delivery_time || '',
          poi_id_str: s.poi_id_str || s.poiId || ''
        }))
        this.locLabel = '北京'
        this.shopsTip = '共 ' + this.shops.length + ' 家'
      } else {
        this.shopsTip = '店铺加载失败' + ((data && data.msg) ? (': ' + String(data.msg).slice(0, 40)) : '')
      }
    },
    openMenu (s) {
      this.curShop = s
      this.view = 'menu'
      this.poiInfo = null
      this.menuProducts = []
      this.menuTags = []
      this.cart = []
      this.loadMenu(s.poi_id_str)
    },
    async loadMenu (poiId) {
      if (!poiId) { this.menuTip = '无店铺ID'; return }
      this.menuLoading = true
      this.menuTip = '菜单加载中…'
      const data = await this.fetch('/api/menu?poi_id_str=' + encodeURIComponent(poiId))
      this.menuLoading = false
      if (data && String(data.code) === '0') {
        this.poiInfo = data.data || {}
        const tags = (data.data && data.data.food_spu_tags) || []
        this.menuTags = tags.map(t => ({ name: t.name || t.tag || '分类', tag: t.tag || '' }))
        if (this.menuTags.length) {
          this.activeTag = this.menuTags[0].tag
          this.loadMenuProducts(poiId, this.activeTag)
        }
      } else {
        this.menuTip = '菜单加载失败'
      }
    },
    async loadMenuProducts (poiId, tag) {
      this.menuTip = '商品加载中…'
      const data = await this.fetch('/api/menu_products?poi_id_str=' + encodeURIComponent(poiId) + '&tag=' + encodeURIComponent(tag || ''))
      if (data && String(data.code) === '0') {
        let plist = data.data
        if (plist && !Array.isArray(plist)) plist = plist.spu_list || plist.list || []
        const list = Array.isArray(plist) ? plist : []
        this.menuProducts = list.map(p => {
          const sku = (p.skus && p.skus[0]) || {}
          return {
            name: p.name || '未命名',
            picture: p.picture || '',
            min_price: typeof sku.price === 'number' ? sku.price : (p.min_price || ''),
            hasOrigin: !!(sku && typeof sku.origin_price === 'number' && typeof sku.price === 'number' && sku.origin_price > sku.price),
            originPrice: (sku && typeof sku.origin_price === 'number') ? sku.origin_price : '',
            skus: p.skus || [],
            attrs: p.attrs || [],
            month_saled: p.month_saled || 0,
            month_saled_content: p.month_saled_content || '',
            praise_content: p.praise_content || ''
          }
        })
        this.menuTip = '共 ' + this.menuProducts.length + ' 个商品'
      } else {
        this.menuTip = '商品加载失败' + ((data && data.msg) ? (': ' + String(data.msg).slice(0, 40)) : '')
      }
    },
    pickTag (t) {
      this.activeTag = t.tag
      this.loadMenuProducts(this.curShop && this.curShop.poi_id_str, t.tag)
    },
    tapAdd (p) {
      if (!p || !p.attrs || !p.attrs.length) {
        this.cart.push({
          name: p.name,
          price: typeof p.min_price === 'number' ? p.min_price : 0,
          count: 1,
          specName: '',
          skuId: (p.skus && p.skus[0] && p.skus[0].sku_id) || (p.skus && p.skus[0] && p.skus[0].id) || '',
          attr_ids: []
        })
        this.toast('已加入')
        return
      }
      this.specSpu = p
      this.specChosen = []
      for (let i = 0; i < p.attrs.length; i++) this.specChosen.push('')
      this.specPrice = typeof p.min_price === 'number' ? p.min_price.toFixed(2) : '0.00'
      this.showSpec = true
    },
    pickSpec (gi, id) {
      this.specChosen.splice(gi, 1, id)
      this.specPrice = this.estimateSpecPrice()
    },
    estimateSpecPrice () {
      const p = this.specSpu
      if (!p || !p.skus || !p.skus.length) return '0.00'
      if (p.skus.length === 1) return typeof p.skus[0].price === 'number' ? p.skus[0].price.toFixed(2) : '0.00'
      const ids = this.specChosen.filter(Boolean)
      if (!ids.length) return typeof p.min_price === 'number' ? p.min_price.toFixed(2) : '0.00'
      const hit = p.skus.find(s => {
        const a = Array.isArray(s.attr_ids) ? s.attr_ids : []
        return ids.every(x => a.includes(x))
      })
      return hit && typeof hit.price === 'number' ? hit.price.toFixed(2) : (typeof p.min_price === 'number' ? p.min_price.toFixed(2) : '0.00')
    },
    confirmSpec () {
      const p = this.specSpu
      const sku = p && p.skus && p.skus[0] ? p.skus[0] : {}
      let chosenSku = sku
      if (p && p.skus && p.skus.length > 1) {
        const ids = this.specChosen.filter(Boolean)
        const hit = p.skus.find(s => ids.every(x => (s.attr_ids || []).includes(x)))
        if (hit) chosenSku = hit
      }
      const specName = (this.specChosen || []).map((id, idx) => {
        const g = (p.attrs || [])[idx]
        const v = g && g.values ? g.values.find(x => x.id === id) : null
        return v ? v.value : ''
      }).filter(Boolean).join(' ')
      this.cart.push({
        name: p.name,
        price: typeof (chosenSku.price || p.min_price) === 'number' ? (chosenSku.price || p.min_price) : 0,
        count: 1,
        specName: specName,
        skuId: chosenSku.sku_id || chosenSku.id || '',
        attr_ids: chosenSku.attr_ids || (this.specChosen || [])
      })
      this.showSpec = false
      this.specSpu = null
      this.toast('已加入')
    },
    closeSpec () {
      this.showSpec = false
      this.specSpu = null
    },
    decCart (i) {
      const c = this.cart[i]
      if (!c) return
      c.count = Math.max(0, (c.count || 1) - 1)
      if (c.count === 0) this.cart.splice(i, 1)
    },
    incCart (i) {
      const c = this.cart[i]
      if (c) c.count = (c.count || 1) + 1
    },
    clearCart () {
      this.cart = []
      this.showCart = false
    },
    openCartSheet () {
      if (this.view !== 'menu') { this.toast('先进入店铺菜单'); return }
      this.showCart = true
    },
    closeCartSheet () {
      this.showCart = false
    },
    async doCalc (open) {
      if (!this.cart.length) { this.toast('购物车为空'); return }
      if (!this.curShop || !this.curShop.poi_id_str) { this.toast('缺少店铺'); return }
      if (!this.chosenAddrId) { this.toast('请先选地址'); return }
      this.showCart = false
      this.calcLoading = true
      this.calcError = ''
      this.calcResult = null
      this.calcCartList = []
      const addr = this.addresses.find(a => a.addressId === this.chosenAddrId) || {}
      const shipping_fee = (this.poiInfo && this.poiInfo.shipping_fee !== undefined && this.poiInfo.shipping_fee !== null) ? Number(this.poiInfo.shipping_fee) || 0 : 0
      const min_price = (this.poiInfo && this.poiInfo.min_price !== undefined && this.poiInfo.min_price !== null) ? Number(this.poiInfo.min_price) || 0 : 0
      const products = this.cart.map(c => ({
        skuId: c.skuId || '',
        id: c.skuId || '',
        count: Math.max(1, c.count || 1),
        attr_ids: Array.isArray(c.attr_ids) ? c.attr_ids : []
      }))
      const body = {
        poi_id_str: String(this.curShop.poi_id_str),
        shipping_fee,
        min_price,
        products
      }
      const r1 = await this.fetch('/api/calc', { method: 'POST', body: JSON.stringify(body), timeout: 60 })
      let cb = ''
      if (r1 && String(r1.code) === '0') {
        cb = (r1.data && r1.data.activity_callback_Info) || ''
      } else {
        this.calcError = '算价失败' + ((r1 && r1.msg) ? (': ' + r1.msg) : '')
      }
      const foodlist = products.map(p => ({
        skuId: p.skuId,
        id: p.id,
        count: p.count,
        attr_ids: p.attr_ids
      }))
      const r2 = await this.fetch('/api/preview', { method: 'POST', body: JSON.stringify({ poi_id_str: String(this.curShop.poi_id_str), foodlist, callback_info: cb, address_id: String(this.chosenAddrId), lat: addr.lat || '', lng: addr.lng || '' }), timeout: 60 })
      if (r2 && String(r2.code) === '0') {
        this.calcResult = r2.data || {}
        this.calcCartList = this.calcResult.product_list ? [this.calcResult] : []
        this.calcItems = Array.isArray(this.calcResult.product_list) ? this.calcResult.product_list : []
        let tt = ''
        const ti = this.calcResult.tip_info
        if (ti && typeof ti === 'object') tt = this.plainTip(ti.tip_text || ti)
        this.calcTip = tt
      } else {
        this.calcError = '预览失败' + ((r2 && r2.msg) ? (': ' + r2.msg) : '')
      }
      this.calcLoading = false
      if (open) this.showCalc = true
    },
    closeCalc () {
      this.showCalc = false
    },
    async loadAddresses () {
      if (!this.cookie) { this.toast('需先填 cookie'); return }
      const data = await this.fetch('/api/addresses', {}, false)
      if (data && String(data.code) === '0') {
        this.addresses = (data.data || []).map(a => ({
          addressId: String(a.addressId || a.id || ''),
          name: a.name || '',
          phone: a.phone || '',
          poi: a.poi || '',
          address: a.address || '',
          lat: typeof a.lat === 'number' ? a.lat : '',
          lng: typeof a.lng === 'number' ? a.lng : '',
          isDefault: !!a.isDefault
        }))
        const def = this.addresses.find(a => a.isDefault)
        this.chosenAddrId = def ? def.addressId : (this.addresses[0] && this.addresses[0].addressId) || ''
        this.addrTip = '共 ' + this.addresses.length + ' 个地址'
      } else {
        this.addrTip = '地址加载失败' + ((data && data.msg) ? (': ' + data.msg) : '')
      }
    },
    chooseAddr (a) {
      this.chosenAddrId = a.addressId
    },
    async inputKeyword () {
      try {
        const v = await openKeyboard(this.keyword || '')
        if (v === null) return
        this.keyword = v
        await this.doSearch()
      } catch (e) { this.toast('输入取消') }
    },
    async doSearch () {
      if (!this.keyword) { this.toast('请输入'); return }
      this.searchTip = '搜索中…'
      const r1 = await this.fetch('/api/suggest?keyword=' + encodeURIComponent(this.keyword), {}, true)
      if (r1 && String(r1.code) === '0') {
        let sd = r1.data
        if (sd && !Array.isArray(sd) && (sd.words || sd.terms)) sd = sd.words || sd.terms
        this.suggests = Array.isArray(sd) ? sd.map(g => typeof g === 'string' ? g : ((g && (g.word || g.keyword || g.name)) || '')).filter(Boolean) : []
      }
      const r2 = await this.fetch('/api/search?keyword=' + encodeURIComponent(this.keyword) + '&lat=39.923889&lng=116.5275', {}, true)
      if (r2 && String(r2.code) === '0') {
        let rd = r2.data
        let lst = Array.isArray(rd) ? rd : ((rd && (rd.poi_list || rd.shops)) || [])
        this.searchResults = (Array.isArray(lst) ? lst : []).map(s => ({
          name: s.name || '未命名',
          pic: s.pic || '',
          score: typeof s.score === 'number' ? s.score : 0,
          month_sales_tip: s.month_sales_tip || (s.month_sales || ''),
          distance: s.distance || '',
          min_price: s.min_price || '',
          shipping_fee: s.shipping_fee || '',
          delivery_time: s.delivery_time || '',
          poi_id_str: s.poi_id_str || s.poiId || ''
        }))
        this.searchTip = '共 ' + this.searchResults.length + ' 个结果'
      } else {
        this.searchTip = '搜索失败' + ((r2 && r2.msg) ? (': ' + String(r2.msg).slice(0, 40)) : '')
      }
    },
    pickSuggest (g) {
      this.keyword = g
      this.doSearch()
    },
    switchView (v) {
      this.view = v
      if (v === 'search') { this.keyword = ''; this.suggests = []; this.searchResults = []; this.searchTip = '搜索' }
      if (v === 'shops') { this.shopsTip = '共 ' + this.shops.length + ' 家' }
      if (v === 'settings') { this.addrTip = '地址' }
    },
    refreshCurrent () {
      if (this.view === 'shops') { this.loadShops() }
      if (this.view === 'menu' && this.curShop) { this.loadMenu(this.curShop.poi_id_str) }
      this.toast('刷新')
    }
  }
}
</script>

<style>
.page { width: 960px; height: 540px; background-color: #080a0c; flex-direction: row; }
.rail { width: 86px; background-color: #0f1113; border-right-width: 1px; border-right-color: #1c1d20; align-items: center; padding-top: 12px; padding-bottom: 12px; }
.rail-btn { width: 64px; height: 64px; justify-content: center; align-items: center; margin-bottom: 14px; border-radius: 18px; background-color: transparent; }
.rail-btn-on { width: 64px; height: 64px; justify-content: center; align-items: center; margin-bottom: 14px; border-radius: 18px; background-color: rgba(255, 143, 158, 0.16); }
.rail-btn-on:active { opacity: 0.78; }
.rail-btn:active { opacity: 0.78; }
.rail-icon { width: 30px; height: 30px; }
.rail-badge { position: absolute; top: 6px; right: 6px; min-width: 20px; height: 20px; border-radius: 10px; background-color: #ff8f9e; justify-content: center; align-items: center; padding-left: 6px; padding-right: 6px; }
.rail-badge-txt { color: #000000; font-size: 12px; font-weight: 700; }
.main { flex: 1; min-width: 0; padding: 18px 22px; }
.hdr { flex-direction: row; align-items: center; margin-bottom: 12px; }
.hdr-title { color: #ffffff; font-size: 22px; font-weight: 700; margin-right: 10px; }
.hdr-loc { color: #8e8e93; font-size: 12px; margin-right: 10px; }
.hdr-chip { height: 32px; padding-left: 14px; padding-right: 14px; border-radius: 16px; background-color: #1c1d20; justify-content: center; align-items: center; margin-left: auto; }
.hdr-chip-pink { height: 32px; padding-left: 14px; padding-right: 14px; border-radius: 16px; background-color: #ff8f9e; justify-content: center; align-items: center; margin-left: auto; }
.hdr-chip-txt { color: #ffffff; font-size: 13px; font-weight: 600; }
.hdr-chip-txt-dark { color: #000000; }
.list { flex: 1; }
.shop-card { flex-direction: row; background-color: #0f1113; border-radius: 14px; padding: 10px; margin-bottom: 10px; }
.shop-pic { width: 110px; height: 82px; border-radius: 10px; background-color: #1c1d20; margin-right: 12px; }
.shop-info { flex: 1; min-width: 0; }
.shop-name { color: #ffffff; font-size: 15px; font-weight: 600; margin-bottom: 6px; }
.shop-row { flex-direction: row; align-items: center; margin-bottom: 4px; }
.shop-score { color: #ff8f9e; font-size: 12px; font-weight: 700; margin-right: 8px; }
.shop-dim { color: #8e8e93; font-size: 11px; margin-right: 8px; }
.shop-tag { color: #8e8e93; font-size: 11px; margin-right: 8px; }
.shop-time { color: #8e8e93; font-size: 11px; margin-left: auto; }
.list-tip { padding: 10px 4px; align-items: center; }
.tip-txt { color: #6e6e73; font-size: 12px; }
.sec-label { color: #8e8e93; font-size: 12px; font-weight: 600; margin-bottom: 8px; }
.mt16 { margin-top: 16px; }
.kv { color: #b0b0b5; font-size: 12px; margin-bottom: 4px; }
.kv-dim { color: #6e6e73; font-size: 12px; margin-bottom: 4px; }
.sg-row { height: 44px; padding-left: 12px; padding-right: 12px; border-radius: 10px; background-color: #0f1113; margin-bottom: 6px; justify-content: center; align-items: center; }
.sg-txt { color: #ffffff; font-size: 14px; }
.search-box { flex: 1; height: 44px; padding-left: 14px; padding-right: 14px; border-radius: 12px; background-color: #0f1113; justify-content: center; margin-right: 10px; }
.search-txt { color: #ffffff; font-size: 14px; }
.search-ph { color: #6e6e73; font-size: 14px; }
.menu-body { flex: 1; flex-direction: row; min-height: 0; }
.cat-col { width: 130px; background-color: #0b0c0e; border-radius: 12px; margin-right: 10px; padding-top: 6px; padding-bottom: 6px; }
.cat-row { height: 54px; padding-left: 10px; padding-right: 10px; justify-content: center; align-items: center; border-left-width: 3px; border-left-color: transparent; }
.cat-row-on { height: 54px; padding-left: 10px; padding-right: 10px; justify-content: center; align-items: center; border-left-width: 3px; border-left-color: #ff8f9e; background-color: rgba(255, 143, 158, 0.08); }
.cat-txt { color: #8e8e93; font-size: 13px; font-weight: 500; text-align: center; }
.cat-txt-act { color: #ffffff; font-weight: 700; }
.prod-col { flex: 1; }
.prod-row { flex-direction: row; background-color: #0f1113; border-radius: 12px; padding: 10px; margin-bottom: 10px; }
.prod-pic { width: 96px; height: 72px; border-radius: 10px; background-color: #1c1d20; margin-right: 10px; }
.prod-info { flex: 1; min-width: 0; }
.prod-name { color: #ffffff; font-size: 14px; font-weight: 600; margin-bottom: 4px; }
.prod-dim { color: #8e8e93; font-size: 11px; margin-bottom: 8px; }
.prod-bottom { flex-direction: row; align-items: center; justify-content: space-between; }
.prod-price-box { flex-direction: row; align-items: center; }
.prod-price { color: #ff8f9e; font-size: 16px; font-weight: 700; margin-right: 8px; }
.prod-origin { color: #6e6e73; font-size: 12px; text-decoration: line-through; }
.add-btn { width: 32px; height: 32px; border-radius: 16px; background-color: #ff8f9e; justify-content: center; align-items: center; }
.add-txt { color: #000000; font-size: 18px; font-weight: 700; }
.cart-bar { position: absolute; left: 0; right: 0; bottom: 0; height: 64px; background-color: #0b0c0e; border-top-width: 1px; border-top-color: #1c1d20; flex-direction: row; align-items: center; padding-left: 16px; padding-right: 16px; }
.cart-left { flex: 1; }
.cart-count { color: #ffffff; font-size: 13px; font-weight: 600; margin-right: 10px; }
.cart-total { color: #ff8f9e; font-size: 18px; font-weight: 700; }
.cart-go { height: 44px; padding-left: 18px; padding-right: 18px; border-radius: 22px; background-color: #ff8f9e; justify-content: center; align-items: center; }
.cart-go-off { height: 44px; padding-left: 18px; padding-right: 18px; border-radius: 22px; background-color: #2c2d30; justify-content: center; align-items: center; }
.cart-go-txt { color: #000000; font-size: 14px; font-weight: 700; }
.cart-go-txt-dim { color: #6e6e73; font-size: 14px; font-weight: 700; }
.sheet { width: 560px; max-height: 70%; background-color: #0f1113; border-radius: 14px; padding: 14px; }
.sheet-tall { width: 560px; max-height: 75%; background-color: #0f1113; border-radius: 14px; padding: 14px; }
.sheet-head { flex-direction: row; align-items: center; margin-bottom: 10px; }
.sheet-title { color: #ffffff; font-size: 16px; font-weight: 700; flex: 1; }
.mini-btn { height: 32px; padding-left: 12px; padding-right: 12px; border-radius: 16px; background-color: #1c1d20; justify-content: center; align-items: center; }
.mini-btn-txt { color: #ffffff; font-size: 12px; font-weight: 600; }
.overlay { position: absolute; top: 0; left: 0; right: 0; bottom: 0; background-color: rgba(0, 0, 0, 0.88); justify-content: center; align-items: center; z-index: 1000; }
.spec-group { margin-bottom: 10px; }
.spec-gname { color: #8e8e93; font-size: 12px; font-weight: 600; margin-bottom: 6px; }
.spec-vals { flex-direction: row; flex-wrap: wrap; }
.spec-val { height: 34px; padding-left: 12px; padding-right: 12px; border-radius: 17px; background-color: #1c1d20; justify-content: center; align-items: center; margin-right: 8px; margin-bottom: 8px; }
.spec-val-on { height: 34px; padding-left: 12px; padding-right: 12px; border-radius: 17px; background-color: #ff8f9e; justify-content: center; align-items: center; margin-right: 8px; margin-bottom: 8px; }
.spec-val-txt { color: #ffffff; font-size: 13px; }
.spec-val-txt-dark { color: #000000; font-size: 13px; font-weight: 700; }
.sheet-foot { flex-direction: row; align-items: center; justify-content: space-between; margin-top: 10px; }
.sheet-price { color: #ff8f9e; font-size: 18px; font-weight: 700; }
.cart-scroll { flex: 1; max-height: 400px; }
.cart-row { flex-direction: row; align-items: center; background-color: #0b0c0e; border-radius: 10px; padding: 10px; margin-bottom: 8px; }
.cart-mid { flex: 1; min-width: 0; }
.cart-name { color: #ffffff; font-size: 13px; font-weight: 600; margin-bottom: 4px; }
.cart-price { color: #ff8f9e; font-size: 14px; font-weight: 700; }
.stepper { flex-direction: row; align-items: center; }
.step-btn { width: 34px; height: 34px; border-radius: 17px; background-color: #1c1d20; justify-content: center; align-items: center; }
.step-txt { color: #ffffff; font-size: 18px; font-weight: 700; }
.step-num { color: #ffffff; font-size: 14px; font-weight: 700; width: 40px; text-align: center; }
.calc-err { color: #ff453a; font-size: 13px; margin-bottom: 8px; }
.calc-line { flex-direction: row; align-items: center; justify-content: space-between; padding: 8px 4px; border-bottom-width: 1px; border-bottom-color: #1c1d20; }
.calc-line-big { flex-direction: row; align-items: center; justify-content: space-between; padding: 10px 4px; border-bottom-width: 1px; border-bottom-color: #1c1d20; }
.calc-k { color: #8e8e93; font-size: 13px; flex: 1; }
.calc-v { color: #ffffff; font-size: 13px; font-weight: 600; margin-left: 10px; }
.calc-v-pink { color: #ff8f9e; font-size: 18px; font-weight: 700; }
.calc-v-dim { color: #6e6e73; font-size: 13px; font-weight: 500; }
.cookie-box { height: 90px; padding: 10px; border-radius: 12px; background-color: #0b0c0e; border-width: 1px; border-color: #1c1d20; justify-content: center; margin-bottom: 10px; }
.set-row-btns { flex-direction: row; margin-bottom: 10px; }
.set-btn { height: 44px; padding-left: 14px; padding-right: 14px; border-radius: 22px; background-color: #1c1d20; justify-content: center; align-items: center; margin-right: 10px; }
.set-btn-pink { height: 44px; padding-left: 14px; padding-right: 14px; border-radius: 22px; background-color: #ff8f9e; justify-content: center; align-items: center; margin-right: 10px; }
.set-btn-txt { color: #ffffff; font-size: 13px; font-weight: 700; }
.set-btn-txt-dark { color: #000000; font-size: 13px; font-weight: 700; }
.addr-card { background-color: #0b0c0e; border-radius: 10px; padding: 10px; margin-bottom: 8px; border-width: 1px; border-color: #1c1d20; }
.addr-card-act { background-color: #0b0c0e; border-radius: 10px; padding: 10px; margin-bottom: 8px; border-width: 1px; border-color: #ff8f9e; }
.addr-name { color: #ffffff; font-size: 13px; font-weight: 600; margin-bottom: 4px; }
.addr-txt { color: #8e8e93; font-size: 12px; }
.toast { position: absolute; left: 86px; right: 0; bottom: 84px; height: 44px; padding-left: 16px; padding-right: 16px; border-radius: 22px; background-color: rgba(255, 143, 158, 0.92); justify-content: center; align-items: center; }
.toast-txt { color: #000000; font-size: 14px; font-weight: 700; }
.mgr { margin-right: 8px; }
.foot-btns { flex-direction: row; align-items: center; }
</style>

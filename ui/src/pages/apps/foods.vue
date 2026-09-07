<script>
import { openKeyboard } from '../../res/base.js'

let Bridge = null
try { Bridge = require('bridge') } catch (e) {}
const Fetch = Bridge ? Bridge.Fetch : null
const Dbase = Bridge ? Bridge.Dbase : null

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
      lastCalcAt: 0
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
    this.loadCookie()
    this.loadShops()
  },
  methods: {
    toast (txt) {
      this.toastText = txt
      if (this.toastTimer) clearTimeout(this.toastTimer)
      this.toastTimer = setTimeout(() => { this.toastText = '' }, 1800)
    },
    readCookie () {
      if (!Dbase) return ''
      try { return Dbase.getItem && Dbase.getItem('foods_cookie') } catch (e) { return '' }
    },
    loadCookie () {
      this.cookie = this.readCookie || ''
    },
    async inputCookie () {
      try {
        const v = await openKeyboard(this.cookie || '')
        if (v === null) return
        this.cookie = v
      } catch (e) { this.toast('输入取消') }
    },
    saveCookie () {
      if (!Dbase || !Dbase.setItem) { this.toast('本机暂不可存') }
      try { Dbase.setItem('foods_cookie', this.cookie) } catch (e) { this.toast('保存失败') }
      this.toast('已保存')
    },
    clearCookie () {
      this.cookie = ''
      if (Dbase && Dbase.setItem) {
        try { Dbase.setItem('foods_cookie', '') } catch (e) {}
      }
      this.toast('已清除')
    },
    headers (noCookie) {
      const h = {}
      if (!noCookie && this.cookie) h['X-MT-Cookie'] = this.cookie
      return h
    },
    async fetch (path, opts = {}, noCookie) {
      const url = this.API_BASE + path
      if (!Fetch) { this.toast('无 Fetch') }
      try {
        const res = await Fetch.fetch(url, {
          method: opts.method || 'GET',
          headers: Object.assign({ 'Accept': 'application/json' }, this.headers(!!noCookie), opts.headers || {}),
          body: opts.body || '',
          timeout: opts.timeout || 45000
        })
        return await this.resText(res)
      } catch (e) { this.toast('请求失败') }
    },
    resText (res) {
      return new Promise((resolve, reject) => {
        if (!res || !res.text) { reject(new Error('bad res')) }
        res.text().then(t => {
          let obj
          try { obj = JSON.parse(t) } catch (e) { obj = { raw: t } }
          resolve(obj)
        }).catch(reject)
      })
    },
    async loadShops () {
      const data = await this.fetch('/api/shops?lat=39.923889&lng=116.5275&page=1', {}, true)
      if (data && data.code === '0' && Array.isArray(data.data)) {
        this.shops = data.data.map(s => ({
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
        this.shopsTip = '共 ' + this.shops.length + ' 家'
      } else {
        this.shopsTip = '店铺加载失败'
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
      if (data && data.code === '0') {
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
      if (data && data.code === '0') {
        const list = Array.isArray(data.data) ? data.data : []
        this.menuProducts = list.map(p => {
          const sku = (p.skus && p.skus[0]) || {}
          return {
            name: p.name || '未命名',
            picture: p.picture || '',
            min_price: typeof sku.price === 'number' ? sku.price : (p.min_price || ''),
            skus: p.skus || [],
            attrs: p.attrs || [],
            month_saled: p.month_saled || 0,
            month_saled_content: p.month_saled_content || '',
            praise_content: p.praise_content || ''
          }
        })
        this.menuTip = '共 ' + this.menuProducts.length + ' 个商品'
      } else {
        this.menuTip = '商品加载失败'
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
      this.specChosen = new Array(p.attrs.length).fill('')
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
      this.showCart = true
    },
    closeCartSheet () {
      this.showCart = false
    },
    async doCalc (open) {
      if (!this.cart.length) { this.toast('购物车为空'); return }
      if (!this.curShop || !this.curShop.poi_id_str) { this.toast('缺少店铺'); return }
      if (!this.chosenAddrId) { this.toast('请先选地址'); return }
      this.calcLoading = true
      this.calcError = ''
      this.calcResult = null
      this.calcCartList = []
      const addr = this.addresses.find(a => a.addressId === this.chosenAddrId) || {}
      const shipping_fee = typeof this.poiInfo && this.poiInfo.shipping_fee ? Number(this.poiInfo.shipping_fee) : 0
      const min_price = typeof this.poiInfo && this.poiInfo.min_price ? Number(this.poiInfo.min_price) : 0
      const products = this.cart.map(c => ({
        skuId: c.skuId || c.attr_ids && c.attr_ids[0] || '',
        id: c.skuId || c.attr_ids && c.attr_ids[0] || '',
        count: Math.max(1, c.count || 1),
        attr_ids: c.attr_ids || []
      }))
      const body = {
        poi_id_str: String(this.curShop.poi_id_str),
        shipping_fee,
        min_price,
        products
      }
      const r1 = await this.fetch('/api/calc', { method: 'POST', body: JSON.stringify(body), timeout: 60000 })
      let cb = ''
      if (r1 && r1.code === '0') {
        cb = (r1.data && r1.data.activity_callback_Info) || ''
      } else {
        this.calcError = '算价失败'
      }
      const foodlist = products.map(p => ({
        skuId: p.skuId,
        id: p.id,
        count: p.count,
        attr_ids: p.attr_ids
      }))
      const r2 = await this.fetch('/api/preview', { method: 'POST', body: JSON.stringify({ poi_id_str: String(this.curShop.poi_id_str), foodlist, callback_info: cb, address_id: String(this.chosenAddrId), lat: addr.lat || '', lng: addr.lng || '' }), timeout: 60000 })
      if (r2 && r2.code === '0') {
        this.calcResult = r2.data || {}
        this.calcCartList = (this.calcResult && this.calcResult.product_list) ? [this.calcResult] : []
      } else {
        this.calcError = '预览失败'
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
      if (data && data.code === '0') {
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
        this.addrTip = '地址加载失败'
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
      if (r1 && r1.code === '0') {
        this.suggests = Array.isArray(r1.data) ? r1.data : []
      }
      const r2 = await this.fetch('/api/search?keyword=' + encodeURIComponent(this.keyword) + '&lat=39.923889&lng=116.5275', {}, true)
      if (r2 && r2.code === '0') {
        this.searchResults = (r2.data || []).map(s => ({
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
        this.searchTip = '搜索失败'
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
    },
    goBack () {
      if (this.view === 'menu' || this.view === 'search') { this.view = 'shops'; return }
      this.$falcon && this.$falcon.navTo('desktop', { from: 'apps_foods' })
    }
  }
}
</script>

<style>
.page { width: 960px; height: 540px; background-color: #080a0c; flex-direction: row; }
.rail { width: 86px; background-color: #0f1113; border-right-width: 1px; border-right-color: #1c1d20; align-items: center; padding-top: 12px; padding-bottom: 12px; }
.rail-btn { width: 64px; height: 64px; justify-content: center; align-items: center; margin-bottom: 14px; border-radius: 18px; background-color: transparent; }
.rail-btn.on { background-color: rgba(255, 143, 158, 0.16); }
.rail-btn:active { opacity: 0.78; }
.rail-icon { width: 30px; height: 30px; }
.rail-badge { position: absolute; top: 6px; right: 6px; min-width: 20px; height: 20px; border-radius: 10px; background-color: #ff8f9e; justify-content: center; align-items: center; padding-left: 6px; padding-right: 6px; }
.rail-badge-txt { color: #000000; font-size: 12px; font-weight: 700; }
.main { flex: 1; min-width: 0; padding: 18px 22px; }
.hdr { flex-direction: row; align-items: center; margin-bottom: 12px; }
.hdr-title { color: #ffffff; font-size: 22px; font-weight: 700; margin-right: 10px; }
.hdr-loc { color: #8e8e93; font-size: 12px; margin-right: 10px; }
.hdr-chip { height: 32px; padding-left: 14px; padding-right: 14px; border-radius: 16px; background-color: #1c1d20; justify-content: center; align-items: center; margin-left: auto; }
.hdr-chip.pink { background-color: #ff8f9e; }
.hdr-chip-txt { color: #ffffff; font-size: 13px; font-weight: 600; }
.hdr-chip-txt.dark { color: #000000; }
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
.kv.dim { color: #6e6e73; }
.sg-row { height: 44px; padding-left: 12px; padding-right: 12px; border-radius: 10px; background-color: #0f1113; margin-bottom: 6px; justify-content: center; align-items: center; }
.sg-txt { color: #ffffff; font-size: 14px; }
.search-box { flex: 1; height: 44px; padding-left: 14px; padding-right: 14px; border-radius: 12px; background-color: #0f1113; justify-content: center; margin-right: 10px; }
.search-txt { color: #ffffff; font-size: 14px; }
.search-ph { color: #6e6e73; font-size: 14px; }
.menu-body { flex: 1; flex-direction: row; min-height: 0; }
.cat-col { width: 130px; background-color: #0b0c0e; border-radius: 12px; margin-right: 10px; padding-top: 6px; padding-bottom: 6px; }
.cat-row { height: 54px; padding-left: 10px; padding-right: 10px; justify-content: center; align-items: center; border-left-width: 3px; border-left-color: transparent; }
.cat-row.act { border-left-color: #ff8f9e; background-color: rgba(255, 143, 158, 0.08); }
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
.cart-bar { position: absolute; left: 86px; right: 0; bottom: 0; height: 64px; background-color: #0b0c0e; border-top-width: 1px; border-top-color: #1c1d20; flex-direction: row; align-items: center; padding-left: 16px; padding-right: 16px; }
.cart-left { flex: 1; }
.cart-count { color: #ffffff; font-size: 13px; font-weight: 600; margin-right: 10px; }
.cart-total { color: #ff8f9e; font-size: 18px; font-weight: 700; }
.cart-go { height: 44px; padding-left: 18px; padding-right: 18px; border-radius: 22px; background-color: #ff8f9e; justify-content: center; align-items: center; }
.cart-go.off { background-color: #2c2d30; }
.cart-go-txt { color: #000000; font-size: 14px; font-weight: 700; }
.cart-go.off .cart-go-txt { color: #6e6e73; }
.sheet { width: 560px; max-height: 70%; background-color: #0f1113; border-radius: 14px; padding: 14px; }
.sheet.tall { max-height: 75%; }
.sheet-head { flex-direction: row; align-items: center; margin-bottom: 10px; }
.sheet-title { color: #ffffff; font-size: 16px; font-weight: 700; flex: 1; }
.mini-btn { height: 32px; padding-left: 12px; padding-right: 12px; border-radius: 16px; background-color: #1c1d20; justify-content: center; align-items: center; }
.mini-btn-txt { color: #ffffff; font-size: 12px; font-weight: 600; }
.overlay { position: absolute; top: 0; left: 0; right: 0; bottom: 0; background-color: rgba(0, 0, 0, 0.88); justify-content: center; align-items: center; z-index: 1000; }
.spec-group { margin-bottom: 10px; }
.spec-gname { color: #8e8e93; font-size: 12px; font-weight: 600; margin-bottom: 6px; }
.spec-vals { flex-direction: row; flex-wrap: wrap; }
.spec-val { height: 34px; padding-left: 12px; padding-right: 12px; border-radius: 17px; background-color: #1c1d20; justify-content: center; align-items: center; margin-right: 8px; margin-bottom: 8px; }
.spec-val.on { background-color: #ff8f9e; }
.spec-val-txt { color: #ffffff; font-size: 13px; }
.spec-val-txt.dark { color: #000000; font-weight: 700; }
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
.calc-line.big { padding: 10px 4px; }
.calc-k { color: #8e8e93; font-size: 13px; flex: 1; }
.calc-k.flex { flex: 1; }
.calc-v { color: #ffffff; font-size: 13px; font-weight: 600; margin-left: 10px; }
.calc-v.pink { color: #ff8f9e; font-size: 18px; font-weight: 700; }
.calc-v.dim { color: #6e6e73; font-weight: 500; }
.cookie-box { height: 90px; padding: 10px; border-radius: 12px; background-color: #0b0c0e; border-width: 1px; border-color: #1c1d20; justify-content: center; margin-bottom: 10px; }
.set-row-btns { flex-direction: row; margin-bottom: 10px; }
.set-btn { height: 44px; padding-left: 14px; padding-right: 14px; border-radius: 22px; background-color: #1c1d20; justify-content: center; align-items: center; margin-right: 10px; }
.set-btn.pink { background-color: #ff8f9e; }
.set-btn-txt { color: #ffffff; font-size: 13px; font-weight: 700; }
.set-btn-txt.dark { color: #000000; }
.addr-card { background-color: #0b0c0e; border-radius: 10px; padding: 10px; margin-bottom: 8px; border-width: 1px; border-color: #1c1d20; }
.addr-card.act { border-color: #ff8f9e; }
.addr-name { color: #ffffff; font-size: 13px; font-weight: 600; margin-bottom: 4px; }
.addr-txt { color: #8e8e93; font-size: 12px; }
.toast { position: absolute; left: 86px; right: 0; bottom: 84px; height: 44px; padding-left: 16px; padding-right: 16px; border-radius: 22px; background-color: rgba(255, 143, 158, 0.92); justify-content: center; align-items: center; }
.toast-txt { color: #000000; font-size: 14px; font-weight: 700; }
</style>

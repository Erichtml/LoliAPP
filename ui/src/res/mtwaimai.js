// 美团外卖直连客户端（设备端，不走中转）。
// 用法：fetchText 由页面注入（bridge Fetch → text），其余全在设备 JS 内完成。
//   import { nearbyShops, mafSearchPois } from '../../res/mtwaimai.js'
//   const shops = await nearbyShops(this.mtFetchText.bind(this), 39.923889, 116.5275)
//
// 能力矩阵（2026-09-09 实测）：
//   shopList：mtgsig（H5guard，本模块内签名）→ 匿名 200 code=0 ✅
//   maf 搜索：公开 key GET，无签名 ✅
//   菜单/下单：WAF 层强制 _token（rohr.min.js 无 DOM 跑不起来）→ 不在本模块，继续走中转
import './mtshim.js';
import { H5GUARD_MODULE } from './h5guard.js';
import { MT_GLOBAL as G, MT_UA } from './mtshim.js';

var MAP_KEY = 'be9427ec-bca4-4bfa-b981-9314f6a1adc7'; // 美团前端 JS 内置公开客户端 key（非机密）
var API_SHOP_LIST = 'https://i.waimai.meituan.com/tsp/open/openh5/home/shopList?set_name=&region_id=';
var REFERER = 'https://h5.waimai.meituan.com/';

var _uuid = '';
function mtUuid () {
  if (_uuid) return _uuid;
  var s = '';
  var hex = '0123456789ABCDEF';
  for (var i = 0; i < 64; i++) s += hex[Math.floor(Math.random() * 16)];
  _uuid = s;
  return _uuid;
}

function ser (o) {
  return Object.keys(o).map(function (k) { return encodeURIComponent(k) + '=' + encodeURIComponent(o[k]); }).join('&');
}

// H5guard 签名：返回 { body, headers }（headers 含 mtgsig）
export async function mtSign (url, data) {
  if (!H5GUARD_MODULE || !G.H5guard || typeof G.H5guard.sign !== 'function') throw new Error('H5guard 未就绪');
  var body = ser(data);
  var signed = await G.H5guard.sign({ method: 'POST', type: 'POST', url: url, data: body });
  return { body: body, headers: (signed && signed.headers) || {} };
}

function toE6 (deg) { return Math.round(Number(deg) * 1e6); }

// 附近店铺列表（匿名直连）。lat/lng 为十进制度。返回与 foods.vue 现有结构一致的店铺数组。
export async function nearbyShops (fetchText, lat, lng, pageSize) {
  var uuid = mtUuid();
  var data = {
    uuid: uuid, openh5_uuid: uuid,
    wmUuidDeregistration: 0, wmUserIdDeregistration: 0,
    optimus_code: 10, optimus_risk_level: 71,
    pageSize: pageSize || 20, page_index: 0, offset: 0,
    content_personalized_switch: 0, sort_type: '',
    slider_select_data: '', activity_filter_codes: '',
    wm_latitude: toE6(lat), wm_longitude: toE6(lng)
  };
  var sig = await mtSign(API_SHOP_LIST, data);
  var headers = { 'Content-Type': 'application/x-www-form-urlencoded', 'Referer': REFERER, 'User-Agent': MT_UA };
  Object.keys(sig.headers).forEach(function (k) { headers[k] = sig.headers[k]; });
  var text = await fetchText(API_SHOP_LIST, { method: 'POST', headers: headers, body: sig.body, timeout: 30 });
  var outer = JSON.parse(text);
  if (String(outer.code) !== '0') throw new Error('shopList code=' + outer.code + ' ' + String(outer.msg || '').slice(0, 60));
  var inner = typeof outer.data === 'string' ? JSON.parse(outer.data) : outer.data;
  var shops = [];
  var mods = (inner && inner.module_list) || [];
  for (var i = 0; i < mods.length; i++) {
    var subs = mods[i].module_list || [];
    for (var j = 0; j < subs.length; j++) {
      var sd = subs[j].string_data;
      if (!sd) continue;
      var s = null;
      try { s = JSON.parse(sd); } catch (e) { continue; }
      if (s && s.poi_name) {
        shops.push({
          name: s.poi_name,
          pic: s.poi_pic || '',
          score: typeof s.wm_poi_score === 'number' ? s.wm_poi_score : 0,
          month_sales_tip: s.month_sales_tip || '',
          distance: s.distance || '',
          min_price: s.min_price_tip || '',
          shipping_fee: s.shipping_fee_tip || '',
          delivery_time: s.delivery_time_tip || '',
          poi_id_str: s.poi_id_str || ''
        });
      }
    }
  }
  return shops;
}

// maf 地址关键字 → POI 列表（匿名 GET，无签名）。
export async function mafSearchPois (fetchText, keyword, city, pageSize) {
  var params = {
    key: MAP_KEY, scenario: 'WAIMAI', keyword: keyword,
    region: city ? 'CITY' : 'NEARBY', orderby: 'weight', radius: 50000,
    pageSize: pageSize || 20, page: 1
  };
  if (city) params.city = city;
  var url = 'https://maf.meituan.com/search?' + ser(params);
  var text = await fetchText(url, { method: 'GET', headers: { 'Referer': REFERER, 'User-Agent': MT_UA }, timeout: 15 });
  var outer = JSON.parse(text);
  var pois = ((outer && outer.result) || {}).pois || [];
  return pois.map(function (p) {
    var lng = 0, lat = 0;
    try { var xy = String(p.location || '').split(','); lng = parseFloat(xy[0]); lat = parseFloat(xy[1]); } catch (e) {}
    return { name: p.name || '', address: p.address || '', lng: lng, lat: lat, id: p.id || '', type: p.type || '' };
  }).filter(function (p) { return p.lng && p.lat; });
}

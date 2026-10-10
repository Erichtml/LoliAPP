// <!-- GENERATED FILE: DO NOT EDIT MANUALLY -->
import {fail} from './error.mjs';
export const PROVIDER_NAMES = Object.freeze({netease:'网易云',qqmusic:'QQ 音乐',novel:'番茄小说',bilibili:'哔哩哔哩',chaty:'Chaty','account-auth':'第三方账号认证',comic:'漫画（未接入）'});
export function defaultProviders() { return {
  netease:{enabled:true,upstreams:{http:'http://103.236.75.12:45678/'}},
  qqmusic:{enabled:true,upstreams:{http:'http://183.66.27.21:10024/'}},
  novel:{enabled:true,upstreams:{http:'http://183.66.27.21:10024/'}},
  bilibili:{enabled:true,upstreams:{http:'http://183.66.27.21:10024/',api:'https://api.bilibili.com/',passport:'https://passport.bilibili.com/',comments:'https://comment.bilibili.com/'}},
  chaty:{enabled:true,upstreams:{http:'http://183.66.27.21:10024/',ws:'ws://loli.tesbin.top:66/'}},
  'account-auth':{enabled:true,upstreams:{http:'https://auth.loliyo.cc/'}},
  comic:{enabled:false,upstreams:{http:''}}
}; }
const rules = {
  netease:{http:{methods:['GET','POST'],pattern:/^\/(?:login\/(?:cellphone|status|qr\/(?:key|create|check))|register\/anonimous|logout|user\/playlist|recommend\/(?:resource|songs)|personalized(?:\/newsong)?|personal_fm|cloudsearch|search|playlist\/(?:detail|track\/all)|song\/url(?:\/v1|\/match)?|lyric)$/}},
  qqmusic:{http:{methods:['GET','POST'],pattern:/^\/music\/(?:hot|search|lyric|song\/(?:url(?:\/multi)?|detail)|login\/qrcode\/(?:generate|poll)|cookie\/refresh|playlist(?:\/[^/]+)?|toplist|user\/(?:favorites|playlists))$/}},
  novel:{http:{methods:['GET','POST'],pattern:/^\/novel\/(?:search|rank|detail\/[^/]+|book\/[^/]+|directory\/[^/]+|chapter\/[^/]+|content|audio(?:-tts|-catalog)?)$/}},
  bilibili:{http:{methods:['GET','POST'],pattern:/^\/bili\/(?:search|hot|recommend|up\/videos|bangumi\/(?:detail|url)|video\/(?:collection|url|danmaku|related)(?:\/[^/]+)?)$/},api:{methods:['GET','POST'],pattern:/^(?:\/x\/[a-zA-Z0-9_/-]+|\/bapis\/bilibili\.api\.ticket\.v1\.Ticket\/GenWebTicket)$/},passport:{methods:['GET','POST'],pattern:/^\/x\/(?:passport-login|passport)[a-zA-Z0-9_/-]*$/},comments:{methods:['GET'],pattern:/^\/(?:[0-9]+\.xml|[0-9]+\.so)$/}},
  chaty:{http:{methods:['GET','POST'],pattern:/^\/(?:avatar|chaty\/[a-zA-Z0-9_/-]+)$/},ws:{methods:['GET'],pattern:/^\/$/}},
  'account-auth':{http:{methods:['POST'],pattern:/^\/api\/(?:login|get)$/}},
  comic:{http:{methods:['GET'],pattern:/^\/jmcomic\/(?:search|album\/[^/]+|chapter\/[^/]+|cover\/[^/]+|image)$/}}
};
export function resolveProviderRoute(provider,channel,method,rawPath,search) {
  if (!Object.hasOwn(rules,provider) || !Object.hasOwn(rules[provider],channel)) fail('GATEWAY_ROUTE_NOT_FOUND','转发接口不存在',404);
  let route; try { route=decodeURIComponent(rawPath); } catch { fail('GATEWAY_PATH_INVALID','接口路径无效'); }
  if (!route.startsWith('/') || route.includes('//') || /[%\\\0?#]/.test(route) || route.split('/').some(s=>s==='.'||s==='..')) fail('GATEWAY_PATH_INVALID','接口路径无效');
  const query = new URLSearchParams(search); query.delete('_loli_version');
  if (provider === 'novel') {
    if (route === '/api/search') route='/novel/search';
    if (route === '/novel/recommend') {route='/novel/rank';query.delete('count');query.delete('wts');}
    if (route === '/api/catalog') {const id=query.get('book_id');if(!id||!/^[0-9]+$/.test(id))fail('NOVEL_ID_INVALID','书籍编号无效');route='/novel/directory/'+id;query.delete('book_id');query.delete('source');}
    if (route === '/api/content') {const id=query.get('item_id');if(!id||!/^[0-9]+$/.test(id))fail('NOVEL_ID_INVALID','章节编号无效');route='/novel/chapter/'+id;query.delete('item_id');}
  }
  const rule=rules[provider][channel];
  if(!rule.methods.includes(method.toUpperCase()) || !rule.pattern.test(route))fail('GATEWAY_ROUTE_NOT_ALLOWED','该业务路径或方法不允许转发',404);
  return {path:route,search:query.toString()};
}

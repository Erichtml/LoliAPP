// <!-- GENERATED FILE: DO NOT EDIT MANUALLY -->
import dns from 'node:dns/promises';
import net from 'node:net';
import {fail} from './error.mjs';
function ipv4Number(value) { return value.split('.').reduce((n, part) => (n << 8n) + BigInt(part), 0n); }
function in4(value, base, bits) { const shift = BigInt(32 - bits); return value >> shift === ipv4Number(base) >> shift; }
export function isPublicIp(value) {
  const ip = String(value).replace(/^\[|\]$/g, '');
  const family = net.isIP(ip);
  if (family === 4) {
    const n = ipv4Number(ip);
    return ![['0.0.0.0',8],['10.0.0.0',8],['100.64.0.0',10],['127.0.0.0',8],['169.254.0.0',16],['172.16.0.0',12],['192.0.0.0',24],['192.0.2.0',24],['192.168.0.0',16],['198.18.0.0',15],['198.51.100.0',24],['203.0.113.0',24],['224.0.0.0',4],['240.0.0.0',4]].some(([base,bits]) => in4(n,base,bits));
  }
  if (family !== 6 || ip.includes('.')) return false;
  const halves = ip.toLowerCase().split('::');
  const left = halves[0] ? halves[0].split(':') : [], right = halves[1] ? halves[1].split(':') : [];
  const parts = halves.length === 1 ? left : [...left,...Array(8-left.length-right.length).fill('0'),...right];
  const first = parseInt(parts[0],16), second = parseInt(parts[1],16);
  return first >= 0x2000 && first <= 0x3fff && first !== 0x2002 && !(first === 0x2001 && (second < 0x200 || second === 0xdb8));
}
export function validateUpstreamUrl(value, {websocket = false} = {}) {
  if (typeof value !== 'string' || value.length > 2048 || /[\s\\\0]/.test(value)) fail('UPSTREAM_INVALID','上游地址格式无效');
  let url; try { url = new URL(value); } catch { fail('UPSTREAM_INVALID','上游地址格式无效'); }
  const protocols = websocket ? ['ws:','wss:'] : ['http:','https:'];
  if (!protocols.includes(url.protocol) || url.username || url.password || url.search || url.hash) fail('UPSTREAM_INVALID','上游必须是无凭据、查询和片段的 HTTP(S)/WS(S) 地址');
  const host = url.hostname.replace(/^\[|\]$/g,'');
  if (!host || host.toLowerCase() === 'localhost' || host.toLowerCase().endsWith('.localhost') || (net.isIP(host) && !isPublicIp(host))) fail('UPSTREAM_FORBIDDEN','上游不能是本机、内网或保留地址',403);
  if (/%|\/\/.+|(?:^|\/)\.\.(?:\/|$)/.test(url.pathname)) fail('UPSTREAM_INVALID','上游路径无效');
  return url;
}
export async function resolveDestination(value, {lookup = dns.lookup, websocket = false, request = false} = {}) {
  let candidate; try { candidate = new URL(value); } catch { fail('UPSTREAM_INVALID','上游地址格式无效'); }
  const query = candidate.search;
  if (request) candidate.search = '';
  const url = validateUpstreamUrl(candidate.href,{websocket});
  if (request) url.search = query;
  const hostname = url.hostname.replace(/^\[|\]$/g,'');
  let records;
  if (net.isIP(hostname)) records = [{address:hostname,family:net.isIP(hostname)}];
  else {
    const lookupFamily=async family=>{
      let timer;
      try { const values=await Promise.race([lookup(hostname,{all:true,verbatim:true,family}),new Promise((_,reject)=>{timer=setTimeout(()=>reject(new Error('DNS timeout')),3000);})]);
        if(!values?.length){const error=new Error('no records');error.code='ENODATA';throw error;}return values;
      } finally {clearTimeout(timer);}
    };
    // IPv4 first: a broken AAAA (::1) must never be connected to. Every address
    // in the selected family is still checked, and transport gets one pinned IP.
    try {try {records=await lookupFamily(4);}catch(error){if(!['ENOTFOUND','ENODATA','EAI_NONAME'].includes(error.code))throw error;records=await lookupFamily(6);}}
    catch { fail('UPSTREAM_DNS_FAILED','上游域名解析失败',502); }
  }
  if (!records?.length || records.some(r => !isPublicIp(r.address))) fail('UPSTREAM_FORBIDDEN','上游解析到内网或保留地址',403);
  const pinned = records[0];
  return {url,pinned,lookup:(_host,options,callback)=>{
    if (typeof options === 'function') { callback=options; options={}; }
    if (options?.all) callback(null,[{address:pinned.address,family:pinned.family}]);
    else callback(null,pinned.address,pinned.family);
  }};
}

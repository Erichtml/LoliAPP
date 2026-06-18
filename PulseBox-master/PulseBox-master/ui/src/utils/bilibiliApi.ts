import sixi from 'sixi';
import { bilibiliConfig } from './bilibiliConfig';

const shellInstance = (sixi as any).Shell;
const bilibiliUserProfileCache = new Map<string, any>();
let wbiMixinKeyCache = '';
let wbiMixinKeyCacheDay = '';

const LOG_DIR = '/userdisk/Favorite/logs';
const LOG_FILE = `${LOG_DIR}/bilibili-api.log`;
const PLAY_LOG_FILE = `${LOG_DIR}/bilibili-play.log`;
let logReady = false;
let _logEnabled = true;

export function setBilibiliLogEnabled(enabled: boolean) { _logEnabled = enabled; }
export function getBilibiliLogEnabled(): boolean { return _logEnabled; }

async function ensureLogDir(): Promise<void> {
    if (logReady || !shellInstance) return;
    try {
        await shellInstance.makeDirs(LOG_DIR);
        logReady = true;
    } catch (_e) { /* ignore */ }
}

function truncate(text: string, max: number): string {
    if (!text || text.length <= max) return text || '';
    return text.substring(0, max) + `...(${text.length} chars)`;
}

async function appendLog(filePath: string, line: string): Promise<void> {
    const safe = line.replace(/'/g, "'\''");
    await shellInstance.exec(`echo '${safe}' >> '${filePath}'`);
}

async function logApi(tag: string, data: string): Promise<void> {
    if (!_logEnabled) return;
    try {
        await ensureLogDir();
        const ts = new Date().toISOString();
        await appendLog(LOG_FILE, `[${ts}] ${tag} ${data}`);
    } catch (_e) { /* never block on log failure */ }
}

export async function logBilibiliPlayAttempt(data: { bvid?: string; aid?: number | string; title?: string; streamUrl?: string; qualityLabel?: string; playInfo?: any }): Promise<void> {
    if (!_logEnabled) return;
    try {
        await ensureLogDir();
        const ts = new Date().toISOString();
        const line = JSON.stringify({
            ts,
            bvid: data.bvid || '',
            aid: data.aid || '',
            title: data.title || '',
            streamUrl: data.streamUrl || '',
            qualityLabel: data.qualityLabel || '',
            playInfo: data.playInfo || null
        });
        await appendLog(PLAY_LOG_FILE, line);
    } catch (_e) { /* never block on log failure */ }
}

export interface BilibiliNavProfile {
    mid: number;
    uname: string;
    face: string;
    level: number;
    coins: number;
    vipType: number;
    vipLabel: string;
    isLogin: boolean;
}

export interface BilibiliUserSpaceInfo {
    mid: number;
    name: string;
    sign: string;
    face: string;
    officialVerifyText: string;
    fans: number;
    following: number;
    archiveCount: number;
    isFollowed: boolean;
}

export interface BilibiliVideoPage {
    cid: number;
    page: number;
    part: string;
    duration: number;
    aid?: number;
    bvid?: string;
    cover?: string;
    epId?: number;
}

export interface BilibiliVideoItem {
    aid: number;
    bvid: string;
    cid?: number;
    title: string;
    cover: string;
    author: string;
    mid: number;
    duration: string;
    description: string;
    play: number;
    danmaku: number;
    reply: number;
    like: number;
    favorite: number;
    coin: number;
    pubdate: number;
    pages?: BilibiliVideoPage[];
    epId?: number;
    seasonId?: number;
    mediaType?: 'ugc' | 'bangumi';
}

export interface BilibiliCommentReplyItem {
    id: number;
    rootId: number;
    parentId: number;
    userName: string;
    userAvatar: string;
    userMid: number;
    message: string;
    like: number;
    ctime: number;
}

export interface BilibiliCommentItem {
    id: number;
    rootId: number;
    parentId: number;
    userName: string;
    userAvatar: string;
    userMid: number;
    message: string;
    like: number;
    replyCount: number;
    ctime: number;
    pictures?: string[];
    replies?: BilibiliCommentReplyItem[];
}

export interface BilibiliFavoriteFolder {
    id: number;
    title: string;
    mediaCount: number;
    favState: number;
}

export interface BilibiliFavoriteDetail {
    id: number;
    title: string;
    intro: string;
    cover: string;
    mediaCount: number;
    play: number;
    collect: number;
    upperName: string;
    medias: BilibiliVideoItem[];
    hasMore: boolean;
}

export interface BilibiliRecommendedAccount {
    mid: number;
    uname: string;
    face: string;
    sign: string;
    fans: number;
    videos: number;
    officialVerifyText: string;
    recReason: string;
}

export interface BilibiliVideoDetail extends BilibiliVideoItem {
    ownerFace: string;
    ownerSign: string;
    ownerFans: number;
    ownerLevel: number;
    liked: boolean;
    favoured: boolean;
    coinCount: number;
    relatedVideos: BilibiliVideoItem[];
    comments: BilibiliCommentItem[];
    streamUrl: string;
    qualityLabel: string;
}

export interface BilibiliHistoryItem {
    aid: number;
    bvid: string;
    title: string;
    cover: string;
    author: string;
    mid: number;
    duration: string;
    progress: number;
    viewAt: number;
    badge: string;
    showTitle: string;
}

export interface BilibiliHistoryCursor {
    max: number;
    viewAt: number;
    business: string;
    ps: number;
}

export interface BilibiliQrLoginState {
    qrcodeKey: string;
    qrUrl: string;
    qrImage: string;
    statusCode: number;
    statusText: string;
}

function normalizeImageUrl(url: string): string {
    if (!url) {
        return '';
    }
    if (url.startsWith('//')) {
        return `https:${url}`;
    }
    return url;
}

function decodeHtml(text: string): string {
    return String(text || '')
        .replace(/<em class=\"keyword\">/g, '')
        .replace(/<\/em>/g, '')
        .replace(/&quot;/g, '"')
        .replace(/&#39;/g, "'")
        .replace(/&amp;/g, '&')
        .replace(/&lt;/g, '<')
        .replace(/&gt;/g, '>');
}

function formatDurationText(value: string | number): string {
    if (typeof value === 'string' && value.includes(':')) {
        const parts = value.split(':');
        if (parts.length === 2) {
            return `${parts[0]}:${parts[1].padStart(2, '0')}`;
        }
        return value;
    }
    const seconds = Number(value || 0);
    const mins = Math.floor(seconds / 60);
    const secs = seconds % 60;
    return `${mins}:${String(secs).padStart(2, '0')}`;
}

function formatCount(value: number): string {
    if (value >= 100000000) {
        return `${(value / 100000000).toFixed(1)}浜`;
    }
    if (value >= 10000) {
        return `${(value / 10000).toFixed(1)}涓`;
    }
    return String(value || 0);
}

function xorLargeInt(a: number, b: number): number {
    let left = Math.floor(a);
    let right = Math.floor(b);
    let result = 0;
    let base = 1;
    while (left > 0 || right > 0) {
        const bit = (left % 2 + right % 2) % 2;
        if (bit) {
            result += base;
        }
        left = Math.floor(left / 2);
        right = Math.floor(right / 2);
        base *= 2;
    }
    return result;
}

function bv2av(bvid: string): number {
    const XOR_CODE = 23442827791579;
    const MASK_CODE = 2251799813685247;
    const BASE = 58;
    const data = 'FcwAPNKTMug3GV5Lj7EJnHpWsx4tb8haYeviqBz6rkCy12mUSDQX9RdoZf';
    const invData: Record<string, number> = {};
    data.split('').forEach((ch, index) => {
        invData[ch] = index;
    });
    const chars = String(bvid || '').slice(3).split('');
    if (chars.length !== 9) {
        return 0;
    }
    const tmp0 = chars[0];
    chars[0] = chars[6];
    chars[6] = tmp0;
    const tmp1 = chars[1];
    chars[1] = chars[4];
    chars[4] = tmp1;
    let tmp = 0;
    chars.forEach((ch) => {
        tmp = tmp * BASE + (invData[ch] || 0);
    });
    return xorLargeInt(tmp % (MASK_CODE + 1), XOR_CODE);
}

function parseCookieValue(cookie: string, key: string): string {
    const match = cookie.match(new RegExp(`(?:^|;\\s*)${key}=([^;]+)`));
    return match ? match[1] : '';
}

function rotateLeft(value: number, shift: number): number {
    return (value << shift) | (value >>> (32 - shift));
}

function addUnsigned(left: number, right: number): number {
    return (left + right) >>> 0;
}

function md5(text: string): string {
    const input: number[] = [];
    for (let index = 0; index < text.length; index += 1) {
        const code = text.charCodeAt(index);
        if (code < 0x80) {
            input.push(code);
        } else if (code < 0x800) {
            input.push(0xc0 | (code >> 6), 0x80 | (code & 0x3f));
        } else if (code < 0xd800 || code >= 0xe000) {
            input.push(0xe0 | (code >> 12), 0x80 | ((code >> 6) & 0x3f), 0x80 | (code & 0x3f));
        } else {
            index += 1;
            const pair = 0x10000 + (((code & 0x3ff) << 10) | (text.charCodeAt(index) & 0x3ff));
            input.push(0xf0 | (pair >> 18), 0x80 | ((pair >> 12) & 0x3f), 0x80 | ((pair >> 6) & 0x3f), 0x80 | (pair & 0x3f));
        }
    }
    const bitLength = input.length * 8;
    input.push(0x80);
    while (input.length % 64 !== 56) {
        input.push(0);
    }
    for (let index = 0; index < 8; index += 1) {
        input.push((bitLength >>> (index * 8)) & 0xff);
    }
    const shifts = [7, 12, 17, 22, 5, 9, 14, 20, 4, 11, 16, 23, 6, 10, 15, 21];
    const constants: number[] = [];
    for (let index = 0; index < 64; index += 1) {
        constants[index] = Math.floor(Math.abs(Math.sin(index + 1)) * 0x100000000) >>> 0;
    }
    let a0 = 0x67452301;
    let b0 = 0xefcdab89;
    let c0 = 0x98badcfe;
    let d0 = 0x10325476;
    for (let offset = 0; offset < input.length; offset += 64) {
        const words: number[] = [];
        for (let index = 0; index < 16; index += 1) {
            const wordOffset = offset + index * 4;
            words[index] = (input[wordOffset] | (input[wordOffset + 1] << 8) | (input[wordOffset + 2] << 16) | (input[wordOffset + 3] << 24)) >>> 0;
        }
        let a = a0;
        let b = b0;
        let c = c0;
        let d = d0;
        for (let index = 0; index < 64; index += 1) {
            let f = 0;
            let g = 0;
            if (index < 16) {
                f = (b & c) | ((~b) & d);
                g = index;
            } else if (index < 32) {
                f = (d & b) | ((~d) & c);
                g = (5 * index + 1) % 16;
            } else if (index < 48) {
                f = b ^ c ^ d;
                g = (3 * index + 5) % 16;
            } else {
                f = c ^ (b | (~d));
                g = (7 * index) % 16;
            }
            const temp = d;
            d = c;
            c = b;
            const shift = shifts[Math.floor(index / 16) * 4 + (index % 4)];
            b = addUnsigned(b, rotateLeft(addUnsigned(addUnsigned(a, f >>> 0), addUnsigned(constants[index], words[g])), shift));
            a = temp;
        }
        a0 = addUnsigned(a0, a);
        b0 = addUnsigned(b0, b);
        c0 = addUnsigned(c0, c);
        d0 = addUnsigned(d0, d);
    }
    return [a0, b0, c0, d0].map((word) => {
        let output = '';
        for (let index = 0; index < 4; index += 1) {
            output += ((word >>> (index * 8)) & 0xff).toString(16).padStart(2, '0');
        }
        return output;
    }).join('');
}

function getFileNameWithoutExt(url: string): string {
    const fileName = String(url || '').split('/').pop() || '';
    return fileName.split('.')[0] || '';
}

async function getWbiMixinKey(cookie: string): Promise<string> {
    const today = new Date().toDateString();
    if (wbiMixinKeyCache && wbiMixinKeyCacheDay === today) {
        return wbiMixinKeyCache;
    }
    const raw = await requestRaw('/x/web-interface/nav', { cookie, useWbi: false, timeout: 10 });
    const imgUrl = raw?.json?.data?.wbi_img?.img_url || '';
    const subUrl = raw?.json?.data?.wbi_img?.sub_url || '';
    const original = getFileNameWithoutExt(imgUrl) + getFileNameWithoutExt(subUrl);
    logApi('WBI', `nav img_url=${imgUrl} sub_url=${subUrl} orig=${original} len=${original.length}`);
    const mixinTable = [46, 47, 18, 2, 53, 8, 23, 32, 15, 50, 10, 31, 32, 58, 3, 45, 35, 27, 43, 5, 49, 33, 9, 42, 19, 29, 28, 14, 39, 12, 38, 41, 13];
    if (original.length < 64) {
        logApi('WBI', `mixin key failed: original too short (${original.length})`);
        return '';
    }
    wbiMixinKeyCache = mixinTable.map((index) => original[index]).join('');
    wbiMixinKeyCacheDay = today;
    logApi('WBI', `mixin key computed: ${wbiMixinKeyCache.substring(0, 8)}...`);
    return wbiMixinKeyCache;
}

async function signWbiParams(params: Record<string, string | number | boolean | undefined>, cookie: string): Promise<Record<string, string | number | boolean | undefined>> {
    const mixinKey = await getWbiMixinKey(cookie);
    if (!mixinKey) {
        return params;
    }
    const signed: Record<string, string | number | boolean | undefined> = { ...params, wts: Math.floor(Date.now() / 1000) };
    const query = Object.keys(signed)
        .filter((key) => signed[key] !== undefined)
        .sort()
        .map((key) => `${encodeURIComponent(key)}=${encodeURIComponent(String(signed[key]).replace(/[!'()*]/g, ''))}`)
        .join('&');
    signed.w_rid = md5(query + mixinKey);
    return signed;
}

function stringifyParams(params: Record<string, string | number | boolean | undefined>): Record<string, string> {
    const result: Record<string, string> = {};
    Object.keys(params).forEach((key) => {
        const value = params[key];
        if (value !== undefined) {
            result[key] = String(value);
        }
    });
    return result;
}

function signAppParams(params: Record<string, string | number | boolean | undefined>, appKey: string = '1d8b6e7d45233436', appSec: string = '560c52ccd288fed045859ed18bffd973'): Record<string, string | number | boolean | undefined> {
    const signed: Record<string, string | number | boolean | undefined> = {
        ...params,
        appkey: appKey,
        ts: Math.floor(Date.now() / 1000)
    };
    const query = Object.keys(signed)
        .filter((key) => signed[key] !== undefined)
        .sort()
        .map((key) => `${encodeURIComponent(key)}=${encodeURIComponent(String(signed[key]))}`)
        .join('&');
    signed.sign = md5(query + appSec);
    return signed;
}

function randomBase64String(length: number): string {
    const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/=';
    let result = '';
    for (let index = 0; index < length; index += 1) {
        result += chars[Math.floor(Math.random() * chars.length)];
    }
    return result;
}

async function buildApiUrl(path: string): Promise<string> {
    if (path.startsWith('http://') || path.startsWith('https://')) {
        return path;
    }
    const config = await bilibiliConfig.load();
    const base = (config.apiBase || 'https://api.bilibili.com').replace(/\/$/, '');
    return `${base}${path.startsWith('/') ? path : `/${path}`}`;
}

function encodeForm(data: Record<string, string | number | boolean | undefined>): string {
    return Object.keys(data)
        .filter((key) => data[key] !== undefined)
        .map((key) => `${encodeURIComponent(key)}=${encodeURIComponent(String(data[key]))}`)
        .join('&');
}

async function requestRaw(
    path: string,
    options: {
        method?: 'GET' | 'POST';
        params?: Record<string, string | number | boolean | undefined>;
        body?: Record<string, string | number | boolean | undefined>;
        cookie?: string;
        headers?: Record<string, string>;
        timeout?: number;
        useWbi?: boolean;
        includeResponseHeaders?: boolean;
    } = {}
): Promise<{ json: any; response: any } | null> {
    try {
        if (!shellInstance || !shellInstance.httpRequest) {
            return null;
        }
        const config = await bilibiliConfig.load();
        const cookie = options.cookie !== undefined ? options.cookie : (config.cookie || '');
        const url = await buildApiUrl(path);
        const method = options.method || 'GET';
        const signedParams = options.useWbi ? await signWbiParams(options.params || {}, cookie) : (options.params || {});
        const params = stringifyParams(signedParams);
        logApi('REQ', `${method} ${url} params=${JSON.stringify(params)}`);
        const headers: Record<string, string> = {
            'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36',
            'Referer': 'https://www.bilibili.com/',
            'Origin': 'https://www.bilibili.com',
            ...(options.headers || {})
        };
        if (cookie) {
            headers.Cookie = cookie;
        }
        if (method === 'POST') {
            headers['Content-Type'] = 'application/x-www-form-urlencoded; charset=UTF-8';
        }
        const queryUrl = Object.keys(params).length
            ? `${url}${url.includes('?') ? '&' : '?'}${encodeForm(params)}`
            : url;
        const response = await shellInstance.httpRequest({
            method,
            url: queryUrl,
            body: options.body ? encodeForm(options.body) : '',
            headers,
            includeResponseHeaders: !!options.includeResponseHeaders,
            timeout: options.timeout || 20,
            connectTimeout: 10,
            followLocation: true
        } as any);
        const status = response?.status || 0;
        const body = String(response?.body || '');
        const bodyPreview = truncate(body, 500);
        logApi('RES', `${method} ${url} status=${status} body=${bodyPreview}`);
        if (!body) {
            logApi('WARN', `Empty body for ${url}`);
            return null;
        }
        const firstChar = body.trim().charAt(0);
        if (firstChar !== '{' && firstChar !== '[') {
            logApi('WARN', `Non JSON body for ${url}: ${bodyPreview}`);
            return null;
        }
        return { json: JSON.parse(body), response };
    } catch (error) {
        logApi('ERR', `${path} ${String(error)}`);
        return null;
    }
}

async function requestJson(
    path: string,
    options: {
        method?: 'GET' | 'POST';
        params?: Record<string, string | number | boolean | undefined>;
        body?: Record<string, string | number | boolean | undefined>;
        cookie?: string;
        headers?: Record<string, string>;
        timeout?: number;
        useWbi?: boolean;
        includeResponseHeaders?: boolean;
    } = {}
): Promise<any> {
    const raw = await requestRaw(path, options);
    return raw?.json || null;
}

function normalizeVideo(item: any): BilibiliVideoItem {
    const stat = item?.stat || item?.cnt_info || {};
    const owner = item?.owner || item?.upper || {};
    const pages = Array.isArray(item?.pages)
        ? item.pages.map((page: any, index: number) => ({
            cid: Number(page?.cid || 0),
            page: Number(page?.page || index + 1),
            part: page?.part || page?.title || `P${index + 1}`,
            duration: Number(page?.duration || 0),
            aid: Number(page?.aid || item?.aid || 0),
            bvid: page?.bvid || item?.bvid || '',
            cover: normalizeImageUrl(page?.cover || item?.cover || item?.pic || ''),
            epId: Number(page?.ep_id || page?.id || 0)
        }))
        : undefined;
    const args = item?.args || {};
    return {
        aid: Number(item?.aid || item?.id || item?.param || args?.aid || 0),
        bvid: item?.bvid || item?.bv_id || args?.bvid || '',
        cid: Number(item?.cid || pages?.[0]?.cid || 0),
        title: decodeHtml(item?.title || item?.name || item?.long_title || '鏈懡鍚嶈棰?'),
        cover: normalizeImageUrl(item?.pic || item?.cover || ''),
        author: owner?.name || item?.author || args?.up_name || '鏈煡UP涓?',
        mid: Number(owner?.mid || item?.mid || args?.up_id || 0),
        duration: formatDurationText(item?.duration || item?.cover_right_text || 0),
        description: decodeHtml(item?.desc || item?.description || item?.intro || ''),
        play: Number(stat?.view || stat?.play || item?.play || 0),
        danmaku: Number(stat?.danmaku || item?.video_review || 0),
        reply: Number(stat?.reply || stat?.review || item?.comment || 0),
        like: Number(stat?.like || stat?.thumb_up || 0),
        favorite: Number(stat?.favorite || stat?.collect || 0),
        coin: Number(stat?.coin || 0),
        pubdate: Number(item?.pubdate || item?.ctime || item?.pubtime || item?.created || 0),
        pages,
        epId: Number(item?.ep_id || item?.episode_id || 0),
        seasonId: Number(item?.season_id || 0),
        mediaType: item?.episode_id || item?.ep_id || item?.season_id ? 'bangumi' : 'ugc'
    };
}

function normalizeCommentReply(item: any): BilibiliCommentReplyItem {
    return {
        id: Number(item?.rpid || 0),
        rootId: Number(item?.root || item?.rpid || 0),
        parentId: Number(item?.parent || item?.root || item?.rpid || 0),
        userName: item?.member?.uname || '鍖垮悕鐢ㄦ埛',
        userAvatar: normalizeImageUrl(item?.member?.avatar || ''),
        userMid: Number(item?.member?.mid || 0),
        message: item?.content?.message || '',
        like: Number(item?.like || 0),
        ctime: Number(item?.ctime || 0)
    };
}

function normalizeComment(item: any): BilibiliCommentItem {
    const replies = Array.isArray(item?.replies) ? item.replies.map(normalizeCommentReply) : [];
    const content = item?.content || {};
    const pictures: string[] = Array.isArray(content?.pictures)
        ? content.pictures.map((p: any) => normalizeImageUrl(p?.img_src || p?.url || '')).filter(Boolean)
        : [];
    return {
        id: Number(item?.rpid || 0),
        rootId: Number(item?.root || item?.rpid || 0),
        parentId: Number(item?.parent || item?.rpid || 0),
        userName: item?.member?.uname || '鍖垮悕鐢ㄦ埛',
        userAvatar: normalizeImageUrl(item?.member?.avatar || ''),
        userMid: Number(item?.member?.mid || 0),
        message: content?.message || item?.content?.message || item?.message || '',
        like: Number(item?.like || 0),
        replyCount: Number(item?.rcount || 0),
        ctime: Number(item?.ctime || 0),
        pictures,
        replies
    };
}

function normalizeFavoriteFolder(item: any): BilibiliFavoriteFolder {
    return {
        id: Number(item?.id || 0),
        title: item?.title || '鏈懡鍚嶆敹钘忓す',
        mediaCount: Number(item?.media_count || 0),
        favState: Number(item?.fav_state || 0)
    };
}

function pickStreamUrl(result: any): { qualityLabel: string; url: string } | null {
    const data = result?.data || result?.result || result;
    const videoInfo = data?.result?.video_info || data?.video_info || data;
    const acceptDescriptions = Array.isArray(videoInfo?.accept_description) ? videoInfo.accept_description
        : Array.isArray(data?.accept_description) ? data.accept_description : [];
    const durls = Array.isArray(videoInfo?.durl) ? videoInfo.durl
        : Array.isArray(data?.durl) ? data.durl : [];
    if (durls.length) {
        return {
            qualityLabel: acceptDescriptions[0] || '榛樿娓呮櫚搴?',
            url: durls[0]?.url || ''
        };
    }
    const acceptQualities = Array.isArray(videoInfo?.accept_quality) ? videoInfo.accept_quality
        : Array.isArray(data?.accept_quality) ? data.accept_quality : [];
    const dashVideos = Array.isArray(videoInfo?.dash?.video) ? videoInfo.dash.video
        : Array.isArray(data?.dash?.video) ? data.dash.video : [];
    if (dashVideos.length) {
        const video = dashVideos[0];
        const qualityIndex = acceptQualities.indexOf(Number(video?.id || 0));
        return {
            qualityLabel: acceptDescriptions[qualityIndex] || `娓呮櫚搴?{video?.id || ''}`,
            url: video?.baseUrl || video?.base_url || ''
        };
    }
    return null;
}

export async function getBilibiliNavProfile(): Promise<BilibiliNavProfile | null> {
    const result = await requestJson('/x/web-interface/nav');
    const data = result?.data;
    if (!data) {
        return null;
    }
    return {
        mid: Number(data?.mid || 0),
        uname: data?.uname || '鏈櫥褰?',
        face: normalizeImageUrl(data?.face || ''),
        level: Number(data?.level_info?.current_level || 0),
        coins: Number(data?.money || 0),
        vipType: Number(data?.vipType || 0),
        vipLabel: data?.vip_label?.text || '',
        isLogin: !!data?.isLogin
    };
}

export async function searchBilibiliVideos(keyword: string, page: number = 1): Promise<BilibiliVideoItem[]> {
    const result = await requestJson('/x/web-interface/wbi/search/type', {
        params: {
            search_type: 'video',
            keyword,
            page,
            page_size: 20,
            order: 'totalrank',
            platform: 'pc',
            web_location: 1430654
        },
        headers: {
            Referer: `https://search.bilibili.com/video?keyword=${encodeURIComponent(keyword)}`,
            Origin: 'https://search.bilibili.com'
        },
        useWbi: true
    });
    const list = Array.isArray(result?.data?.result) ? result.data.result : [];
    return list.map(normalizeVideo);
}

export interface BilibiliSearchUser {
    mid: number;
    uname: string;
    face: string;
    sign: string;
    fans: number;
    videos: number;
    officialVerifyText: string;
}

export interface BilibiliSearchBangumi {
    seasonId: number;
    title: string;
    cover: string;
    desc: string;
    rating: string;
    episodes: number;
    areas: string;
    typeName: string;
}

export async function searchBilibiliUsers(keyword: string, page: number = 1): Promise<BilibiliSearchUser[]> {
    const result = await requestJson('/x/web-interface/wbi/search/type', {
        params: { search_type: 'bili_user', keyword, page, page_size: 20, order: 'totalrank', platform: 'pc', web_location: 1430654 },
        headers: { Referer: `https://search.bilibili.com/upuser?keyword=${encodeURIComponent(keyword)}`, Origin: 'https://search.bilibili.com' },
        useWbi: true
    });
    const list = Array.isArray(result?.data?.result) ? result.data.result : [];
    return list.map((item: any) => ({
        mid: Number(item?.mid || 0),
        uname: item?.uname || item?.uname || '鏈煡鐢ㄦ埛',
        face: normalizeImageUrl(item?.upic || item?.face || ''),
        sign: item?.usign || item?.sign || '',
        fans: Number(item?.fans || 0),
        videos: Number(item?.videos || 0),
        officialVerifyText: item?.official_verify?.desc || ''
    }));
}

export async function searchBilibiliBangumi(keyword: string, page: number = 1): Promise<BilibiliSearchBangumi[]> {
    const result = await requestJson('/x/web-interface/wbi/search/type', {
        params: { search_type: 'media_bangumi', keyword, page, page_size: 20, order: 'totalrank', platform: 'pc', web_location: 1430654 },
        headers: { Referer: `https://search.bilibili.com/bangumi?keyword=${encodeURIComponent(keyword)}`, Origin: 'https://search.bilibili.com' },
        useWbi: true
    });
    const list = Array.isArray(result?.data?.result) ? result.data.result : [];
    return list.map((item: any) => ({
        seasonId: Number(item?.season_id || 0),
        title: decodeHtml(item?.title || item?.org_title || '鏈懡鍚?'),
        cover: normalizeImageUrl(item?.cover || item?.img || ''),
        desc: item?.desc || '',
        rating: item?.vote_average || item?.media_score?.score || '',
        episodes: Number(item?.ep_size || item?.eps_size || 0),
        areas: item?.areas || '',
        typeName: item?.type_name || item?.season_type_name || ''
    }));
}

export async function searchBilibiliMovies(keyword: string, page: number = 1): Promise<BilibiliSearchBangumi[]> {
    const result = await requestJson('/x/web-interface/wbi/search/type', {
        params: { search_type: 'media_ft', keyword, page, page_size: 20, order: 'totalrank', platform: 'pc', web_location: 1430654 },
        headers: { Referer: `https://search.bilibili.com/pgc?keyword=${encodeURIComponent(keyword)}`, Origin: 'https://search.bilibili.com' },
        useWbi: true
    });
    const list = Array.isArray(result?.data?.result) ? result.data.result : [];
    return list.map((item: any) => ({
        seasonId: Number(item?.season_id || 0),
        title: decodeHtml(item?.title || item?.org_title || '鏈懡鍚?'),
        cover: normalizeImageUrl(item?.cover || item?.img || ''),
        desc: item?.desc || '',
        rating: item?.vote_average || item?.media_score?.score || '',
        episodes: Number(item?.ep_size || item?.eps_size || 0),
        areas: item?.areas || '',
        typeName: item?.type_name || item?.season_type_name || ''
    }));
}

export async function getBilibiliPopularVideos(page: number = 1): Promise<BilibiliVideoItem[]> {
    const result = await requestJson('/x/web-interface/popular', {
        params: { pn: page, ps: 20 }
    });
    const list = Array.isArray(result?.data?.list) ? result.data.list : [];
    return list.map(normalizeVideo);
}

export async function getBilibiliRecommendedVideos(page: number = 1): Promise<BilibiliVideoItem[]> {
    const pageValue = Math.max(0, page - 1);
    const result = await requestJson('/x/web-interface/wbi/index/top/feed/rcmd', {
        params: {
            fresh_idx: pageValue,
            fresh_idx_1h: pageValue,
            feed_version: 'V8',
            homepage_ver: 1,
            ps: 20,
            y_num: 5,
            fresh_type: 4,
            brush: pageValue,
            web_location: 1430650
        },
        useWbi: true,
        headers: {
            Referer: 'https://www.bilibili.com/',
            Origin: 'https://www.bilibili.com'
        }
    });
    const items = Array.isArray(result?.data?.item) ? result.data.item : [];
    return items
        .filter((item: any) => String(item?.goto || item?.card_goto || '') === 'av')
        .map(normalizeVideo)
        .filter((item: BilibiliVideoItem) => !!item.aid && !!item.bvid);
}

export async function getBilibiliUserProfile(mid: number | string): Promise<any | null> {
    const cacheKey = String(mid || '');
    if (cacheKey && bilibiliUserProfileCache.has(cacheKey)) {
        return bilibiliUserProfileCache.get(cacheKey) || null;
    }
    const cardResult = await requestJson('/x/web-interface/card', {
        params: { mid, photo: false },
        headers: {
            Referer: `https://space.bilibili.com/${mid}`,
            Origin: 'https://space.bilibili.com',
            'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36'
        }
    });
    if (cardResult?.code === 0 && cardResult?.data?.card) {
        const profile = {
            name: cardResult.data.card.name || '',
            face: normalizeImageUrl(cardResult.data.card.face || ''),
            sign: cardResult.data.card.sign || '',
            official_verify: cardResult.data.card.official_verify || null,
            is_followed: !!cardResult.data.card.following,
            following: !!cardResult.data.card.following
        };
        if (cacheKey) {
            bilibiliUserProfileCache.set(cacheKey, profile);
        }
        return profile;
    }
    const spaceResult = await requestJson('/x/space/wbi/acc/info', {
        params: {
            mid,
            token: '',
            platform: 'web',
            web_location: 1550101
        },
        useWbi: true,
        headers: {
            Referer: `https://space.bilibili.com/${mid}`,
            Origin: 'https://space.bilibili.com',
            'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36'
        }
    });
    if (spaceResult?.code === 0 && spaceResult?.data) {
        const profile = {
            name: spaceResult.data.name || '',
            face: normalizeImageUrl(spaceResult.data.face || ''),
            sign: spaceResult.data.sign || '',
            official: spaceResult.data.official || null,
            official_verify: spaceResult.data.official || null,
            is_followed: !!spaceResult.data.is_followed,
            following: !!spaceResult.data.is_followed
        };
        if (cacheKey) {
            bilibiliUserProfileCache.set(cacheKey, profile);
        }
        return profile;
    }
    return null;
}
export async function getBilibiliUserSpaceInfo(mid: number | string): Promise<BilibiliUserSpaceInfo | null> {
    const profile = await getBilibiliUserProfile(mid);
    if (profile) {
        return {
            mid: Number(mid || 0),
            name: profile.name || '',
            sign: profile.sign || '',
            face: profile.face || '',
            officialVerifyText: profile.official?.desc || profile.official?.title || profile.official_verify?.desc || '',
            fans: 0, // Fallback, will be filled by stat
            following: 0,
            archiveCount: 0, // Fallback, no longer reliable from card
            isFollowed: !!profile.is_followed
        };
    }
    return null;
}

export async function getBilibiliUserVideos(mid: number | string, page: number = 1): Promise<BilibiliVideoItem[]> {
    const midText = String(mid || '');
    const config = await bilibiliConfig.load();
    const accessKey = parseCookieValue(config.cookie || '', 'access_key');
    const headers = {
        Referer: `https://space.bilibili.com/${midText}`,
        Origin: 'https://space.bilibili.com',
        'User-Agent': 'Mozilla/5.0 BiliDroid/8.43.0 (bbcallen@gmail.com) os/android model/android mobi_app/android build/8430300 channel/master innerVer/8430300 osVer/15 network/2'
    };
    
    let result: any = null;
    let list: any[] = [];
    if (accessKey) {
        result = await requestJson('https://app.bilibili.com/x/v2/space/archive/cursor', {
            params: signAppParams({
                build: 8430300,
                version: '8.43.0',
                c_locale: 'zh_CN',
                channel: 'master',
                mobi_app: 'android',
                platform: 'android',
                s_locale: 'zh_CN',
                ps: 30,
                qn: 80,
                order: 'pubdate',
                include_cursor: 'false',
                statistics: '{"appId":1,"platform":3,"version":"8.43.0","abtest":""}',
                vmid: midText,
                access_key: accessKey
            }, 'dfca71928277209b', 'b5475a8825547a4fc26c7d518eaaa02e'),
            headers: {
                ...headers,
                'app-key': 'android64',
                'x-bili-mid': parseCookieValue(config.cookie || '', 'DedeUserID') || '',
                'x-bili-aurora-zone': 'sh001',
                'x-bili-aurora-eid': 'UFMHQlgBB1UBXg',
                'bili-http-engine': 'cronet',
                'env': 'prod'
            }
        });
        list = Array.isArray(result?.data?.item) ? result.data.item : [];
    }
    if (!list.length && Array.isArray(result?.data?.items)) {
        list = result.data.items;
    }
    if (!list.length && Array.isArray(result?.data?.archives)) {
        list = result.data.archives;
    }
    
    if (!list.length) {
        result = await requestJson('https://api.bilibili.com/x/space/wbi/arc/search', {
            params: {
                mid: midText,
                pn: page,
                ps: 30,
                tid: 0,
                keyword: '',
                order: 'pubdate',
                platform: 'web',
                web_location: 1550101,
                order_avoided: true,
                dm_img_list: '[]',
                dm_img_str: '',
                dm_cover_img_str: '',
                dm_img_inter: '{"ds":[],"wh":[0,0,0],"of":[0,0,0]}'
            },
            useWbi: true,
            headers: {
                Referer: `https://space.bilibili.com/${midText}/video`,
                Origin: 'https://space.bilibili.com',
                'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36'
            }
        });
        list = Array.isArray(result?.data?.list?.vlist) ? result.data.list.vlist : [];
    }
    
    if (!list.length) {
        result = await requestJson('https://api.bilibili.com/x/space/arc/search', {
            params: {
                mid: midText,
                pn: page,
                ps: 30,
                tid: 0,
                keyword: '',
                order: 'pubdate',
                jsonp: 'jsonp'
            },
            headers: {
                Referer: `https://space.bilibili.com/${midText}/video`,
                Origin: 'https://space.bilibili.com',
                'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36'
            }
        });
        list = Array.isArray(result?.data?.list?.vlist) ? result.data.list.vlist : [];
    }
    
    if (!list.length) {
        const topResult = await requestJson('https://api.bilibili.com/x/space/top/arc', {
            params: { vmid: midText },
            headers: {
                Referer: `https://space.bilibili.com/${midText}`,
                Origin: 'https://space.bilibili.com',
                'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36'
            }
        });
        list = topResult?.code === 0 && topResult?.data ? [topResult.data] : [];
    }
    
    return list.map(normalizeVideo).filter((item: BilibiliVideoItem) => !!item.aid);
}

export async function getBilibiliFavoriteFolders(mid: number | string, aid?: number): Promise<BilibiliFavoriteFolder[]> {
    let targetMid = String(mid || '');
    if (!targetMid) {
        const profile = await getBilibiliNavProfile();
        targetMid = profile?.mid ? String(profile.mid) : '';
    }
    if (!targetMid) {
        return [];
    }
    const result = await requestJson('/x/v3/fav/folder/created/list-all', {
        params: {
            up_mid: targetMid,
            type: 2,
            rid: aid ? String(aid) : undefined
        }
    });
    const list = Array.isArray(result?.data?.list) ? result.data.list : [];
    return list.map(normalizeFavoriteFolder);
}

export async function getBilibiliFavoriteDetail(mediaId: number | string, page: number = 1): Promise<BilibiliFavoriteDetail | null> {
    const result = await requestJson('/x/v3/fav/resource/list', {
        params: {
            media_id: mediaId,
            pn: page,
            ps: 20,
            platform: 'web'
        }
    });
    const data = result?.data;
    if (!data?.info) {
        return null;
    }
    const medias = Array.isArray(data?.medias) ? data.medias.map(normalizeVideo) : [];
    return {
        id: Number(data.info.id || 0),
        title: data.info.title || '鏀惰棌澶?',
        intro: data.info.intro || '',
        cover: normalizeImageUrl(data.info.cover || ''),
        mediaCount: Number(data.info.media_count || 0),
        play: Number(data.info.cnt_info?.play || 0),
        collect: Number(data.info.cnt_info?.collect || 0),
        upperName: data.info.upper?.name || '',
        medias,
        hasMore: !!data?.has_more
    };
}

export async function getBilibiliVideoDetail(aidOrBvid: string | number): Promise<BilibiliVideoDetail | null> {
    const idText = String(aidOrBvid || '');
    let detail = await requestJson('/x/web-interface/view', {
        params: typeof aidOrBvid === 'number' || /^\d+$/.test(idText)
            ? { aid: aidOrBvid }
            : { bvid: aidOrBvid }
    });
    let data = detail?.data;
    let baseVideo: BilibiliVideoItem | null = data ? normalizeVideo(data) : null;
    let bangumiSeason: any = null;
    if (!data && /^ep\d+$/i.test(idText)) {
        const epNum = idText.replace(/\D/g, '');
        const seasonResult = await requestJson('/pgc/view/web/season', {
            params: { ep_id: epNum },
            headers: { Referer: `https://www.bilibili.com/bangumi/play/${idText}` }
        });
        bangumiSeason = seasonResult?.result || null;
        const ep = Array.isArray(bangumiSeason?.episodes)
            ? (bangumiSeason.episodes.find((item: any) => String(item?.id || item?.ep_id || '') === epNum) || bangumiSeason.episodes[0])
            : null;
        if (ep) {
            data = {
                aid: ep.aid,
                bvid: ep.bvid,
                cid: ep.cid,
                title: `${bangumiSeason.title || bangumiSeason.season_title || '鐣墽'} ${ep.title || ''} ${ep.long_title || ''}`.trim(),
                pic: ep.cover || bangumiSeason.cover,
                desc: bangumiSeason.evaluate || '',
                duration: Math.floor(Number(ep.duration || 0) / 1000),
                owner: bangumiSeason.up_info || {},
                stat: bangumiSeason.stat || {},
                pubdate: Number(ep.pub_time || 0),
                ep_id: Number(ep.id || ep.ep_id || 0),
                season_id: Number(bangumiSeason.season_id || 0),
                pages: bangumiSeason.episodes.map((item: any, index: number) => ({
                    cid: Number(item?.cid || 0),
                    page: index + 1,
                    part: `${item?.title || index + 1} ${item?.long_title || ''}`.trim(),
                    duration: Math.floor(Number(item?.duration || 0) / 1000),
                    aid: Number(item?.aid || 0),
                    bvid: item?.bvid || '',
                    cover: normalizeImageUrl(item?.cover || bangumiSeason.cover || ''),
                    ep_id: Number(item?.id || item?.ep_id || 0)
                }))
            };
            baseVideo = normalizeVideo(data);
        }
    }
    if (!data && /^ss\d+$/i.test(idText)) {
        const ssNum = idText.replace(/\D/g, '');
        const seasonResult = await requestJson('/pgc/view/web/season', {
            params: { season_id: ssNum },
            headers: { Referer: `https://www.bilibili.com/bangumi/play/${idText}` }
        });
        bangumiSeason = seasonResult?.result || null;
        if (bangumiSeason && Array.isArray(bangumiSeason.episodes) && bangumiSeason.episodes.length) {
            const ep = bangumiSeason.episodes[0];
            data = {
                aid: ep.aid,
                bvid: ep.bvid,
                cid: ep.cid,
                title: `${bangumiSeason.title || bangumiSeason.season_title || '鐣墽'} ${ep.title || ''} ${ep.long_title || ''}`.trim(),
                pic: ep.cover || bangumiSeason.cover,
                desc: bangumiSeason.evaluate || '',
                duration: Math.floor(Number(ep.duration || 0) / 1000),
                owner: bangumiSeason.up_info || {},
                stat: bangumiSeason.stat || {},
                pubdate: Number(ep.pub_time || 0),
                ep_id: Number(ep.id || ep.ep_id || 0),
                season_id: Number(bangumiSeason.season_id || 0),
                pages: bangumiSeason.episodes.map((item: any, index: number) => ({
                    cid: Number(item?.cid || 0),
                    page: index + 1,
                    part: `${item?.title || index + 1} ${item?.long_title || ''}`.trim(),
                    duration: Math.floor(Number(item?.duration || 0) / 1000),
                    aid: Number(item?.aid || 0),
                    bvid: item?.bvid || '',
                    cover: normalizeImageUrl(item?.cover || bangumiSeason.cover || ''),
                    ep_id: Number(item?.id || item?.ep_id || 0)
                }))
            };
            baseVideo = normalizeVideo(data);
        }
    }
    if (!data || !baseVideo) {
        return null;
    }
    const aid = baseVideo.aid;
    const firstCid = Number(data?.cid || baseVideo.cid || data?.pages?.[0]?.cid || 0);
    const epId = Number(baseVideo.epId || data?.ep_id || 0);
    const streamPromise = epId
        ? requestJson('/pgc/player/web/v2/playurl', {
            params: { avid: String(aid), bvid: baseVideo.bvid, cid: String(firstCid), ep_id: epId, season_id: Number(data?.season_id || 0), qn: 80, fnval: 4048, fnver: 0, fourk: 1, voice_balance: 1, gaia_source: 'pre-load', isGaiaAvoided: true, web_location: 1315873, try_look: 1 },
            headers: { Referer: `https://www.bilibili.com/bangumi/play/ep${epId}`, Origin: 'https://www.bilibili.com' }
        })
        : requestJson('/x/player/wbi/playurl', {
            params: {
                avid: String(aid),
                bvid: baseVideo.bvid,
                cid: String(firstCid),
                qn: 80,
                fnval: 4048,
                fourk: 1,
                fnver: 0,
                voice_balance: 1,
                gaia_source: 'pre-load',
                isGaiaAvoided: true,
                web_location: 1315873,
                try_look: 1
            },
            headers: {
                Referer: `https://www.bilibili.com/video/${baseVideo.bvid}`,
                Origin: 'https://www.bilibili.com'
            },
            useWbi: true
        });
    const [ownerInfo, likedResult, favouredResult, commentsResult, relatedResult, streamResult, coinResult] = await Promise.all([
        data?.owner?.mid ? getBilibiliUserProfile(data.owner.mid) : Promise.resolve(null),
        aid ? requestJson('/x/web-interface/archive/has/like', { params: { aid, bvid: baseVideo.bvid } }) : Promise.resolve(null),
        aid ? requestJson('/x/v2/fav/video/favoured', { params: { aid } }) : Promise.resolve(null),
        aid ? getBilibiliReplyList(baseVideo.bvid ? bv2av(baseVideo.bvid) : aid, 1, 2) : Promise.resolve([]),
        aid ? requestJson('/x/web-interface/archive/related', { params: { aid, bvid: baseVideo.bvid || data?.bvid || '' } }) : Promise.resolve(null),
        streamPromise,
        aid ? requestJson('/x/web-interface/archive/coins', { params: { aid } }) : Promise.resolve(null)
    ]);
    const comments = Array.isArray(commentsResult) ? commentsResult : [];
    const relatedVideos = Array.isArray(relatedResult?.data) ? relatedResult.data.map(normalizeVideo) : [];
    const collectionVideos = Array.isArray(baseVideo.pages) && baseVideo.pages.length > 1
        ? baseVideo.pages.map((page: BilibiliVideoPage) => ({
            ...baseVideo,
            aid: Number(page.aid || baseVideo?.aid || 0),
            bvid: page.bvid || baseVideo?.bvid || '',
            cid: page.cid,
            title: page.part || baseVideo?.title || '',
            cover: page.cover || baseVideo?.cover || '',
            duration: formatDurationText(page.duration || 0),
            epId: Number(page.epId || 0),
            mediaType: Number(page.epId || 0) ? 'bangumi' as const : baseVideo?.mediaType
        }))
        : [];
    const stream = pickStreamUrl(streamResult);
    return {
        ...baseVideo,
        ownerFace: ownerInfo?.face || normalizeImageUrl(data?.owner?.face || ''),
        ownerSign: ownerInfo?.sign || '',
        ownerFans: Number(ownerInfo?.fans || 0),
        ownerLevel: Number(ownerInfo?.level || 0),
        liked: Number(likedResult?.data || 0) === 1,
        favoured: !!favouredResult?.data?.favoured,
        coinCount: Number(coinResult?.data?.multiply || 0),
        relatedVideos: collectionVideos.length ? collectionVideos : relatedVideos,
        comments,
        streamUrl: stream?.url || '',
        qualityLabel: stream?.qualityLabel || '',
        pages: baseVideo.pages || []
    };
}

export async function toggleBilibiliLike(aid: number, like: boolean): Promise<boolean> {
    const config = await bilibiliConfig.load();
    const csrf = parseCookieValue(config.cookie || '', 'bili_jct');
    if (!csrf) {
        return false;
    }
    const result = await requestJson('/x/web-interface/archive/like', {
        method: 'POST',
        body: {
            aid,
            like: like ? 1 : 2,
            csrf
        }
    });
    return result?.code === 0 || (like && result?.code === 65006);
}

export async function sendBilibiliCoin(aid: number, multiply: number = 1, andLike: boolean = false): Promise<boolean> {
    const config = await bilibiliConfig.load();
    const csrf = parseCookieValue(config.cookie || '', 'bili_jct');
    if (!csrf) {
        return false;
    }
    const result = await requestJson('/x/web-interface/coin/add', {
        method: 'POST',
        body: {
            aid,
            multiply: Math.max(1, Math.min(2, multiply)),
            select_like: andLike ? 1 : 0,
            csrf
        }
    });
    return result?.code === 0;
}

export async function updateBilibiliFavorite(aid: number, addMediaIds: number[], delMediaIds: number[] = []): Promise<boolean> {
    const config = await bilibiliConfig.load();
    const csrf = parseCookieValue(config.cookie || '', 'bili_jct');
    if (!csrf) {
        return false;
    }
    const result = await requestJson('/x/v3/fav/resource/batch-deal', {
        method: 'POST',
        body: {
            resources: `${aid}:2`,
            add_media_ids: addMediaIds.join(','),
            del_media_ids: delMediaIds.join(','),
            csrf
        }
    });
    return result?.code === 0;
}

export function formatBilibiliCount(value: number): string {
    return formatCount(Number(value || 0));
}

export function formatBilibiliDate(timestamp: number): string {
    if (!timestamp) {
        return '';
    }
    const date = new Date(timestamp * 1000);
    const year = date.getFullYear();
    const month = `${date.getMonth() + 1}`.padStart(2, '0');
    const day = `${date.getDate()}`.padStart(2, '0');
    return `${year}-${month}-${day}`;
}

function extractCookieFromHeaders(headers: Record<string, string> = {}): string {
    const cookies: string[] = [];
    Object.keys(headers).forEach((key) => {
        if (key.toLowerCase().startsWith('set-cookie')) {
            const cookie = String(headers[key] || '').split(';')[0];
            if (cookie && cookie.includes('=')) {
                cookies.push(cookie);
            }
        }
    });
    return cookies.join('; ');
}

export async function createBilibiliQrLogin(): Promise<BilibiliQrLoginState | null> {
    const result = await requestJson('https://passport.bilibili.com/x/passport-login/web/qrcode/generate', {
        headers: { Referer: 'https://passport.bilibili.com/' }
    });
    const qrcodeKey = result?.data?.qrcode_key || '';
    const qrUrl = result?.data?.url || '';
    if (!qrcodeKey || !qrUrl) {
        return null;
    }
    return {
        qrcodeKey,
        qrUrl,
        qrImage: `https://api.qrserver.com/v1/create-qr-code/?size=196x196&data=${encodeURIComponent(qrUrl)}`,
        statusCode: 86101,
        statusText: '绛夊緟鎵爜'
    };
}

export async function pollBilibiliQrLogin(qrcodeKey: string): Promise<BilibiliQrLoginState | null> {
    const raw = await requestRaw('https://passport.bilibili.com/x/passport-login/web/qrcode/poll', {
        params: { qrcode_key: qrcodeKey },
        headers: { Referer: 'https://passport.bilibili.com/' },
        includeResponseHeaders: true
    });
    if (!raw?.json) {
        return null;
    }
    const data = raw.json.data || {};
    const code = Number(data.code || 0);
    const statusMap: Record<number, string> = {
        0: '鐧诲綍鎴愬姛',
        86038: '浜岀淮鐮佸凡澶辨晥',
        86090: '宸叉壂鐮侊紝璇峰湪鎵嬫満纭',
        86101: '绛夊緟鎵爜'
    };
    if (code === 0) {
        const cookie = extractCookieFromHeaders(raw.response?.headers || {});
        if (cookie) {
            await bilibiliConfig.save({ cookie });
        }
    }
    return {
        qrcodeKey,
        qrUrl: data.url || '',
        qrImage: '',
        statusCode: code,
        statusText: statusMap[code] || data.message || '鐘舵€佹湭鐭?',
    };
}

export async function logoutBilibili(): Promise<void> {
    await bilibiliConfig.save({ cookie: '' });
}

export async function getBilibiliVideoRelation(bvid: string): Promise<any | null> {
    const result = await requestJson('/x/web-interface/archive/relation', {
        params: { aid: bv2av(bvid), bvid }
    });
    return result?.data || null;
}

export async function getBilibiliPlayInfo(aid: number | string, bvid: string, cid: number): Promise<any | null> {
    const realAid = bvid ? bv2av(bvid) : Number(aid || 0);
    const result = await requestJson('/x/player/wbi/v2', {
        params: { aid: String(realAid), bvid, cid: String(cid) },
        headers: {
            Referer: `https://www.bilibili.com/video/${bvid}`
        },
        useWbi: true
    });
    return result?.data || null;
}

export async function reportBilibiliPlaybackStart(aid: number | string, bvid: string, cid: number | string): Promise<boolean> {
    const config = await bilibiliConfig.load();
    const csrf = parseCookieValue(config.cookie || '', 'bili_jct');
    if (!csrf) {
        return false;
    }
    const result = await requestJson('/x/click-interface/web/heartbeat', {
        method: 'POST',
        body: {
            aid: String(aid || 0),
            bvid,
            cid: String(cid || 0),
            type: 3,
            dt: 2,
            played_time: 1,
            real_played_time: 1,
            realtime: 1,
            play_type: 1,
            csrf,
            spmid: '333.788.0.0'
        },
        headers: {
            Referer: `https://www.bilibili.com/video/${bvid}`,
            Origin: 'https://www.bilibili.com'
        }
    });
    return result?.code === 0;
}

export async function getBilibiliReplyList(oid: number | string, page: number = 1, sort: number = 1): Promise<BilibiliCommentItem[]> {
    const oidValue = String(oid || '0');
    let result = await requestJson('/x/v2/reply', {
        params: { oid: oidValue, type: 1, sort, pn: page, ps: 20 }
    });
    let list = Array.isArray(result?.data?.replies) ? result.data.replies : [];
    if (!list.length && (!result || result.code !== 0)) {
        result = await requestJson('/x/v2/reply/main', {
            params: {
                oid: oidValue,
                type: 1,
                pagination_str: '{"offset":""}',
                mode: 3,
                plat: 1,
                seek_rpid: 0
            },
            headers: { Cookie: '' }
        });
        list = Array.isArray(result?.data?.replies) ? result.data.replies : [];
        if (!list.length) {
            result = await requestJson('/x/v2/reply/main', {
                params: {
                    oid: oidValue,
                    type: 1,
                    pagination_str: '{"offset":""}',
                    mode: 2,
                    plat: 1,
                    seek_rpid: 0
                },
                headers: { Cookie: '' }
            });
            list = Array.isArray(result?.data?.replies) ? result.data.replies : [];
        }
    }
    return list.map(normalizeComment);
}

export async function getBilibiliCommentReplies(oid: number | string, root: number | string, page: number = 1): Promise<BilibiliCommentReplyItem[]> {
    const result = await requestJson('/x/v2/reply/reply', {
        params: {
            oid: String(oid || '0'),
            type: 1,
            root: String(root || '0'),
            pn: page,
            ps: 20
        }
    });
    const list = Array.isArray(result?.data?.replies) ? result.data.replies : [];
    return list.map(normalizeCommentReply);
}

export async function getBilibiliHistory(cursor?: { max?: number; viewAt?: number; business?: string; ps?: number }): Promise<{ items: BilibiliHistoryItem[]; cursor: BilibiliHistoryCursor | null }> {
    const result = await requestJson('/x/web-interface/history/cursor', {
        params: {
            max: cursor?.max || 0,
            view_at: cursor?.viewAt || 0,
            business: cursor?.business || '',
            ps: cursor?.ps || 20,
            type: 'archive'
        },
        headers: {
            Referer: 'https://www.bilibili.com/',
            Origin: 'https://www.bilibili.com'
        }
    });
    const data = result?.data;
    const list = Array.isArray(data?.list) ? data.list : [];
    const items = list
        .filter((item: any) => item?.history?.business === 'archive' && (item?.history?.bvid || item?.history?.oid))
        .map((item: any) => ({
            aid: Number(item?.history?.oid || item?.kid || 0),
            bvid: item?.history?.bvid || '',
            title: decodeHtml(item?.title || '鏈懡鍚嶈棰?'),
            cover: normalizeImageUrl(item?.cover || item?.covers?.[0] || ''),
            author: item?.author_name || '鏈煡UP涓?',
            mid: Number(item?.author_mid || 0),
            duration: formatDurationText(item?.duration || 0),
            progress: Number(item?.progress || 0),
            viewAt: Number(item?.view_at || 0),
            badge: item?.badge || '',
            showTitle: item?.show_title || item?.history?.part || ''
        }));
    const nextCursor = data?.cursor ? {
        max: Number(data.cursor.max || 0),
        viewAt: Number(data.cursor.view_at || 0),
        business: data.cursor.business || '',
        ps: Number(data.cursor.ps || 20)
    } : null;
    return { items, cursor: nextCursor };
}

export async function followBilibiliUser(mid: number | string, action: 1 | 2 = 1): Promise<boolean> {
    const config = await bilibiliConfig.load();
    const csrf = parseCookieValue(config.cookie || '', 'bili_jct');
    if (!csrf) return false;
    const result = await requestJson('/x/relation/modify', {
        method: 'POST',
        body: {
            fid: String(mid || 0),
            act: action,
            re_src: 11,
            csrf
        },
        headers: {
            Referer: `https://space.bilibili.com/${mid}`,
            Origin: 'https://space.bilibili.com'
        }
    });
    return result?.code === 0;
}

export async function likeBilibiliReply(oid: number, rpid: number, action: 0 | 1): Promise<boolean> {
    const config = await bilibiliConfig.load();
    const csrf = parseCookieValue(config.cookie || '', 'bili_jct');
    if (!csrf) return false;
    const result = await requestJson('/x/v2/reply/action', {
        method: 'POST',
        body: { type: 1, oid, rpid, action, csrf }
    });
    return result?.code === 0;
}

export async function addBilibiliReply(oid: number, message: string, root?: number, parent?: number): Promise<boolean> {
    const config = await bilibiliConfig.load();
    const csrf = parseCookieValue(config.cookie || '', 'bili_jct');
    if (!csrf) return false;
    const result = await requestJson('/x/v2/reply/add', {
        method: 'POST',
        body: { type: 1, oid, message, root, parent, plat: 1, csrf }
    });
    return result?.code === 0;
}

export async function tripleBilibiliVideo(aid: number, bvid: string): Promise<boolean> {
    const config = await bilibiliConfig.load();
    const csrf = parseCookieValue(config.cookie || '', 'bili_jct');
    if (!csrf) return false;
    const result = await requestJson('/x/web-interface/archive/like/triple', {
        method: 'POST',
        body: {
            aid,
            eab_x: 2,
            ramval: 0,
            source: 'web_normal',
            ga: 1,
            csrf,
            spmid: '333.788.0.0',
            statistics: '{"appId":100,"platform":5}'
        },
        headers: { Referer: `https://www.bilibili.com/video/${bvid}` }
    });
    return result?.code === 0;
}

export async function getBilibiliFavoriteFolderInfo(mediaId: number | string): Promise<any | null> {
    const result = await requestJson('/x/v3/fav/folder/info', {
        params: { media_id: mediaId }
    });
    return result?.data || null;
}

export async function createBilibiliFavoriteFolder(title: string, intro: string = '', privacy: number = 0): Promise<boolean> {
    const config = await bilibiliConfig.load();
    const csrf = parseCookieValue(config.cookie || '', 'bili_jct');
    if (!csrf) return false;
    const result = await requestJson('/x/v3/fav/folder/add', {
        method: 'POST',
        body: { title, intro, privacy, cover: '', csrf }
    });
    return result?.code === 0;
}

export async function deleteBilibiliFavoriteFolders(mediaIds: string): Promise<boolean> {
    const config = await bilibiliConfig.load();
    const csrf = parseCookieValue(config.cookie || '', 'bili_jct');
    if (!csrf) return false;
    const result = await requestJson('/x/v3/fav/folder/del', {
        method: 'POST',
        body: { media_ids: mediaIds, platform: 'web', csrf }
    });
    return result?.code === 0;
}

export async function searchBilibiliAll(keyword: string, page: number = 1): Promise<any | null> {
    const result = await requestJson('/x/web-interface/wbi/search/all/v2', {
        params: { keyword, page },
        useWbi: true,
        headers: { Referer: `https://search.bilibili.com/all?keyword=${encodeURIComponent(keyword)}` }
    });
    return result?.data || null;
}

export async function searchBilibiliSuggest(term: string): Promise<any | null> {
    const result = await requestJson('https://s.search.bilibili.com/main/suggest', {
        params: { term, main_ver: 'v1', highlight: term }
    });
    return result?.result || null;
}

export async function getBilibiliUserStat(mid: number | string): Promise<any | null> {
    const result = await requestJson('/x/relation/stat', {
        params: { vmid: mid }
    });
    return result?.data || null;
}

export async function getBilibiliUserCard(mid: number | string): Promise<any | null> {
    const result = await requestJson('/x/web-interface/card', {
        params: { mid, photo: false }
    });
    return result?.data || null;
}

// --- DM (绉佷俊) API ---

const DM_API_BASE = 'https://api.vc.bilibili.com';

export interface BilibiliDmSession {
    talkerId: number;
    talkerName: string;
    talkerFace: string;
    lastMsg: string;
    lastMsgTime: number;
    unreadCount: number;
    sessionId: number;
}

export interface BilibiliDmMessage {
    msgId: number;
    senderUid: number;
    receiverId: number;
    msgType: number;
    content: string;
    timestamp: number;
    isSelf: boolean;
    seqno: number;
}

export async function getBilibiliDmSessions(offset?: string): Promise<{ sessions: BilibiliDmSession[]; hasMore: boolean; offset: string }> {
    const config = await bilibiliConfig.load();
    const cookie = config.cookie || '';
    const csrf = parseCookieValue(cookie, 'bili_jct');
    const params: Record<string, string | number | boolean | undefined> = {
        session_type: 1,
        group_fold: 1,
        unfollow_fold: 0,
        sort_rule: 2,
        build: 0,
        mobi_app: 'web',
        csrf_token: csrf,
        csrf: csrf
    };
    if (offset) {
        params.end_ts = Number(offset);
    }
    const signedParams = await signWbiParams(params, cookie);
    const query = encodeForm(signedParams);
    const raw = await requestRaw(`${DM_API_BASE}/session_svr/v1/session_svr/get_sessions?${query}`, {
        cookie,
        headers: {
            Referer: 'https://message.bilibili.com/',
            Origin: 'https://message.bilibili.com'
        }
    });
    if (!raw?.json || raw.json.code !== 0) {
        return { sessions: [], hasMore: false, offset: '' };
    }
    const data = raw.json.data || {};
    const sessionList = data.session_list || [];
    const sessions: BilibiliDmSession[] = sessionList.map((s: any) => ({
        talkerId: Number(s.talker_id || 0),
        talkerName: String(s.account_info?.name || s.talker_id || ''),
        talkerFace: String(s.account_info?.face || ''),
        lastMsg: String(s.last_msg?.content || s.show_msg || ''),
        lastMsgTime: Number(s.last_msg?.timestamp || s.session_ts || 0) * 1000,
        unreadCount: Number(s.unread_count || 0),
        sessionId: Number(s.session_id || 0)
    }));
    // Fetch user info for sessions missing name/face
    const missingIds = sessions.filter(s => !s.talkerName || s.talkerName === String(s.talkerId)).map(s => s.talkerId);
    if (missingIds.length) {
        const unique = [...new Set(missingIds)];
        const results = await Promise.allSettled(unique.map(id => getBilibiliUserCard(id)));
        const infoMap = new Map<number, { name: string; face: string }>();
        results.forEach((r, i) => {
            if (r.status === 'fulfilled' && r.value?.card) {
                infoMap.set(unique[i], { name: r.value.card.name || '', face: r.value.card.face || '' });
            }
        });
        for (const s of sessions) {
            const info = infoMap.get(s.talkerId);
            if (info) {
                if (!s.talkerName || s.talkerName === String(s.talkerId)) s.talkerName = info.name;
                if (!s.talkerFace) s.talkerFace = info.face;
            }
        }
    }
    const hasMore = sessions.length >= 20;
    const nextOffset = hasMore && sessionList.length ? String(sessionList[sessionList.length - 1]?.session_ts || '') : '';
    return { sessions, hasMore, offset: nextOffset };
}

export async function getBilibiliDmMessages(talkerId: number | string, endSeqno: number = 0): Promise<{ messages: BilibiliDmMessage[]; hasMore: boolean }> {
    const config = await bilibiliConfig.load();
    const cookie = config.cookie || '';
    const selfMid = Number(parseCookieValue(cookie, 'DedeUserID') || 0);
    const params: Record<string, string | number | boolean | undefined> = {
        talker_id: Number(talkerId),
        session_type: 1,
        size: 20,
        sender_device_id: 1,
        build: 0,
        mobi_app: 'web'
    };
    if (endSeqno > 0) {
        params.end_seqno = endSeqno;
    }
    const signedParams = await signWbiParams(params, cookie);
    const query = encodeForm(signedParams);
    const raw = await requestRaw(`${DM_API_BASE}/svr_sync/v1/svr_sync/fetch_session_msgs?${query}`, {
        cookie,
        headers: {
            Referer: 'https://message.bilibili.com/',
            Origin: 'https://message.bilibili.com'
        }
    });
    if (!raw?.json || raw.json.code !== 0) {
        return { messages: [], hasMore: false };
    }
    const msgList = raw.json.data?.messages || [];
    const messages: BilibiliDmMessage[] = msgList.map((m: any) => ({
        msgId: Number(m.msg_key || 0),
        senderUid: Number(m.sender_uid || 0),
        receiverId: Number(m.receiver_id || 0),
        msgType: Number(m.msg_type || 0),
        content: parseDmContent(m.msg_type, m.content),
        timestamp: Number(m.timestamp || 0) * 1000,
        isSelf: Number(m.sender_uid || 0) === selfMid,
        seqno: Number(m.msg_seqno || 0)
    }));
    messages.sort((a, b) => a.timestamp - b.timestamp);
    const hasMore = messages.length >= 20;
    return { messages, hasMore };
}

function parseDmContent(msgType: number, raw: string): string {
    if (msgType === 1) {
        try {
            const obj = JSON.parse(raw);
            return String(obj.content || raw);
        } catch (_) {
            return String(raw || '');
        }
    }
    if (msgType === 2) {
        return '[鍥剧墖]';
    }
    if (msgType === 5) {
        return '[鎾ゅ洖浜嗕竴鏉℃秷鎭痌';
    }
    return `[娑堟伅绫诲瀷${msgType}]`;
}

export async function sendBilibiliDmMessage(receiverId: number | string, text: string): Promise<boolean> {
    const config = await bilibiliConfig.load();
    const cookie = config.cookie || '';
    const selfMid = parseCookieValue(cookie, 'DedeUserID');
    const csrf = parseCookieValue(cookie, 'bili_jct');
    if (!selfMid || !csrf) {
        return false;
    }
    const devId = `${Date.now()}-${Math.random().toString(36).substring(2, 10)}`;
    const timestamp = Math.floor(Date.now() / 1000);
    const msgContent = JSON.stringify({ content: text });
    const queryParams: Record<string, string | number | boolean | undefined> = {
        w_sender_uid: Number(selfMid),
        w_receiver_id: Number(receiverId),
        w_dev_id: devId,
        csrf_token: csrf,
        csrf: csrf
    };
    const signedQuery = await signWbiParams(queryParams, cookie);
    const query = encodeForm(signedQuery);
    const body: Record<string, string | number | boolean | undefined> = {
        'msg[sender_uid]': Number(selfMid),
        'msg[receiver_id]': Number(receiverId),
        'msg[receiver_type]': 1,
        'msg[msg_type]': 1,
        'msg[content]': msgContent,
        'msg[timestamp]': timestamp,
        'msg[dev_id]': devId,
        'msg[new_face_version]': 1,
        'msg[msg_status]': 0,
        from_firework: 0,
        build: 0,
        mobi_app: 'web',
        csrf_token: csrf,
        csrf: csrf
    };
    const raw = await requestRaw(`${DM_API_BASE}/web_im/v1/web_im/send_msg?${query}`, {
        method: 'POST',
        body,
        cookie,
        headers: {
            Referer: 'https://message.bilibili.com/',
            Origin: 'https://message.bilibili.com'
        }
    });
    return raw?.json?.code === 0;
}

export async function markBilibiliDmRead(talkerId: number | string, ackSeqno: number): Promise<boolean> {
    const config = await bilibiliConfig.load();
    const cookie = config.cookie || '';
    const csrf = parseCookieValue(cookie, 'bili_jct');
    const params: Record<string, string | number | boolean | undefined> = {
        talker_id: Number(talkerId),
        session_type: 1,
        ack_seqno: ackSeqno,
        build: 0,
        mobi_app: 'web',
        csrf_token: csrf,
        csrf: csrf
    };
    const signedParams = await signWbiParams(params, cookie);
    const query = encodeForm(signedParams);
    const raw = await requestRaw(`${DM_API_BASE}/session_svr/v1/session_svr/update_ack?${query}`, {
        cookie,
        headers: {
            Referer: 'https://message.bilibili.com/',
            Origin: 'https://message.bilibili.com'
        }
    });
    return raw?.json?.code === 0;
}

export async function getBilibiliUnreadCount(): Promise<number> {
    const config = await bilibiliConfig.load();
    const cookie = config.cookie || '';
    const params: Record<string, string | number | boolean | undefined> = {
        build: 0,
        mobi_app: 'web',
        unread_type: 0,
        web_location: 333.1365
    };
    const signedParams = await signWbiParams(params, cookie);
    const query = encodeForm(signedParams);
    const raw = await requestRaw(`${DM_API_BASE}/session_svr/v1/session_svr/single_unread?${query}`, {
        cookie,
        headers: {
            Referer: 'https://message.bilibili.com/',
            Origin: 'https://message.bilibili.com'
        }
    });
    if (!raw?.json || raw.json.code !== 0) return 0;
    return Number(raw.json.data?.unread_msg || 0);
}

// --- Bilibili video stream proxy (server-side) ---

const BILIBILI_PROXY_BASE = 'http://example.com/api/bilibili/stream';

export function getBilibiliStreamProxyURL(bvid: string, cid: number | string, quality?: number | string): string {
    const params = new URLSearchParams({ bvid, cid: String(cid) });
    if (quality) params.set('quality', String(quality));
    return `${BILIBILI_PROXY_BASE}?${params.toString()}`;
}

export async function getBilibiliStreamProxyURLWithCookie(bvid: string, cid: number | string, quality?: number | string): Promise<string> {
    const config = await bilibiliConfig.load();
    const cookie = config.cookie || '';
    const params = new URLSearchParams({ bvid, cid: String(cid) });
    if (quality) params.set('quality', String(quality));
    if (cookie) params.set('cookie', cookie);
    return `${BILIBILI_PROXY_BASE}?${params.toString()}`;
}

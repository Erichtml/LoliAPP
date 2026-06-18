import sixi from 'sixi';
import * as db from './db';
import { musicConfig } from './musicConfig';

const NETEASE_SESSION_KEY = 'netease_session';

export interface Song {
    mid: string;
    name: string;
    singer: string;
    album: string;
    albumImg: string;
    duration: number;
    fee?: number;
    subtitle?: string;
    source?: 'netease';
}

export interface SongUrlInfo {
    url: string;
    quality: string;
    size: string;
    format: string;
    songName: string;
    singerName: string;
}

export interface NeteaseProfile {
    userId: number;
    nickname: string;
    avatarUrl: string;
    vipType?: number;
}

export interface NeteaseSession {
    cookie: string;
    profile: NeteaseProfile | null;
    isAnonymous?: boolean;
}

export interface PlaylistSummary {
    id: string;
    name: string;
    coverImgUrl: string;
    playCount: number;
    trackCount: number;
    description?: string;
    creator?: string;
}

export interface PlaylistDetail extends PlaylistSummary {
    tracks: Song[];
}

export interface SongComment {
    id: string;
    userName: string;
    userAvatar: string;
    content: string;
    likedCount: number;
    timeText: string;
}

export interface SongCommentPage {
    comments: SongComment[];
    total: number;
    hasMore: boolean;
}

export interface SongDetail extends Song {
    commentCount?: number;
    shareCount?: number;
    likedCount?: number;
    vipLabel?: string;
    maxQuality?: string;
    publishTime?: string;
    alias?: string[];
    liked?: boolean;
}

export interface QrLoginState {
    key: string;
    qrUrl: string;
    qrImage?: string;
    statusCode: number;
    statusText: string;
}

export interface NeteaseHomeData {
    recommendSongs: Song[];
    recommendPlaylists: PlaylistSummary[];
    userPlaylists: PlaylistSummary[];
    isLoggedIn: boolean;
}

export const QQ_QUALITY_OPTIONS = [
    { code: 14, name: '鑷诲搧姣嶅甫', size: '~150MB' },
    { code: 11, name: 'Hi-Res', size: '~50MB' },
    { code: 8, name: '鏃犳崯FLAC', size: '~30MB' },
    { code: 5, name: '楂樺搧璐?20K', size: '~10MB' },
    { code: 3, name: '鏍囧噯128K', size: '~4MB' },
    { code: 0, name: '璇曞惉', size: '~1MB' }
];

export const NETEASE_QUALITY_OPTIONS = [
    { code: 9, name: '瓒呮竻姣嶅甫', size: '~200MB', level: 'jymaster' },
    { code: 8, name: '娌夋蹈澹?', size: '~150MB', level: 'sky' },
    { code: 7, name: '鑷诲搧姣嶅甫', size: '~100MB', level: 'jymaster' },
    { code: 6, name: 'Hi-Res', size: '~50MB', level: 'hires' },
    { code: 5, name: '鏃犳崯', size: '~30MB', level: 'lossless' },
    { code: 4, name: '鏋侀珮', size: '~10MB', level: 'exhigh' },
    { code: 3, name: '杈冮珮', size: '~8MB', level: 'higher' },
    { code: 2, name: '鏍囧噯', size: '~5MB', level: 'standard' },
    { code: 1, name: '璇曞惉', size: '~3MB', level: 'standard' }
];

const shellInstance = (sixi as any).Shell;

async function buildUrl(path: string): Promise<string> {
    if (path.startsWith('http://') || path.startsWith('https://')) {
        return path;
    }
    const config = await musicConfig.load();
    const base = config.neteaseApiBase || 'https://example.com';
    return `${base}${path.startsWith('/') ? path : `/${path}`}`;
}

function appendQuery(url: string, params: Record<string, string | number | boolean | undefined>): string {
    const query = Object.entries(params)
        .filter(([, value]) => value !== undefined && value !== null && value !== '')
        .map(([key, value]) => `${encodeURIComponent(key)}=${encodeURIComponent(String(value))}`)
        .join('&');
    if (!query) {
        return url;
    }
    return `${url}${url.includes('?') ? '&' : '?'}${query}`;
}

async function requestJson(
    path: string,
    options: {
        method?: 'GET' | 'POST';
        params?: Record<string, string | number | boolean | undefined>;
        body?: Record<string, string | number | boolean | undefined>;
        timeout?: number;
    } = {}
): Promise<any> {
    try {
        if (!shellInstance) {
            return null;
        }

        const session = await getNeteaseSession();
        const method = options.method || 'GET';
        const params: Record<string, string | number | boolean | undefined> = { ...(options.params || {}) };
        if (session?.cookie && !params.cookie) {
            params.cookie = session.cookie;
        }

        const baseUrl = await buildUrl(path);
        const url = appendQuery(baseUrl, method === 'GET' ? params : {});
        const bodyParams = method === 'POST' ? { ...(options.body || {}), ...params } : undefined;
        const body = bodyParams
            ? Object.entries(bodyParams)
                .filter(([, value]) => value !== undefined && value !== null && value !== '')
                .map(([key, value]) => `${encodeURIComponent(key)}=${encodeURIComponent(String(value))}`)
                .join('&')
            : undefined;

        const response = await shellInstance.httpRequest({
            method,
            url,
            body,
            headers: body ? { 'Content-Type': 'application/x-www-form-urlencoded' } : undefined,
            timeout: options.timeout || 20,
            connectTimeout: 10,
            followLocation: true
        });

        if (!response || !response.body) {
            return null;
        }
        return JSON.parse(response.body);
    } catch (error) {
        return null;
    }
}

function normalizeSong(item: any): Song {
    const artists = Array.isArray(item?.ar)
        ? item.ar.map((artist: any) => artist?.name).filter(Boolean)
        : [];
    const singer = item?.singer
        || item?.artist
        || artists.join('/')
        || (Array.isArray(item?.artists) ? item.artists.map((artist: any) => artist?.name).filter(Boolean).join('/') : '')
        || '鏈煡姝屾墜';
    const albumName = item?.album || item?.al?.name || item?.album?.name || '';
    const albumImg = item?.cover || item?.albumImg || item?.picUrl || item?.al?.picUrl || item?.album?.picUrl || '';
    const duration = Math.floor(Number(item?.dt || item?.duration || 0) / 1000);
    return {
        mid: String(item?.id || item?.mid || ''),
        name: item?.name || item?.song || item?.title || '鏈煡姝屾洸',
        singer,
        album: albumName,
        albumImg,
        duration,
        fee: Number(item?.fee || item?.privilege?.fee || 0),
        subtitle: item?.alia?.[0] || item?.reason || '',
        source: 'netease'
    };
}

function normalizePlaylist(item: any): PlaylistSummary {
    return {
        id: String(item?.id || ''),
        name: item?.name || '鏈懡鍚嶆瓕鍗?',
        coverImgUrl: item?.coverImgUrl || item?.picUrl || '',
        playCount: Number(item?.playcount || item?.playCount || 0),
        trackCount: Number(item?.trackCount || 0),
        description: item?.description || item?.copywriter || '',
        creator: item?.creator?.nickname || ''
    };
}

function normalizeComment(item: any): SongComment {
    return {
        id: String(item?.commentId || item?.commentIdStr || item?.id || ''),
        userName: item?.user?.nickname || '鍖垮悕鐢ㄦ埛',
        userAvatar: item?.user?.avatarUrl || '',
        content: item?.content || '',
        likedCount: Number(item?.likedCount || 0),
        timeText: normalizeTimestamp(Number(item?.time || 0))
    };
}

function normalizeTimestamp(timestamp: number): string {
    if (!timestamp) {
        return '';
    }
    const date = new Date(timestamp);
    const year = date.getFullYear();
    const month = `${date.getMonth() + 1}`.padStart(2, '0');
    const day = `${date.getDate()}`.padStart(2, '0');
    return `${year}-${month}-${day}`;
}

function getVipLabel(fee: number): string {
    if (fee === 1) {
        return 'VIP';
    }
    if (fee === 8) {
        return '浼氬憳鍙珮闊宠川';
    }
    if (fee === 4) {
        return '涓撹緫璐拱';
    }
    return '鍏嶈垂';
}

function getSongMaxQuality(item: any): string {
    if (item?.hr) return 'Hi-Res';
    if (item?.sq) return '鏃犳崯';
    if (item?.h) return '楂樺搧璐?';
    if (item?.m) return '鏍囧噯';
    if (item?.l) return '浣庡搧璐?';
    return '';
}

function parseSongUrl(data: any): SongUrlInfo | null {
    const rawUrl = data?.url || data?.data?.url || data?.data?.[0]?.url || data?.urlData || '';
    if (!rawUrl) {
        return null;
    }
    const size = Number(data?.size || data?.data?.size || data?.data?.[0]?.size || 0);
    const type = String(data?.type || data?.data?.type || data?.data?.[0]?.type || '').toLowerCase();
    const format = type || getExtensionFromUrl(rawUrl);
    return {
        url: rawUrl,
        quality: data?.level || data?.quality || data?.br || '',
        size: size > 0 ? formatFileSize(size) : '',
        format,
        songName: data?.song || data?.name || '',
        singerName: data?.singer || data?.artist || ''
    };
}

function splitLyricLine(line: string): { tags: string; text: string } {
    const matches = line.match(/^(\[[^\]]+\])+/);
    if (!matches) {
        return { tags: '', text: line.trim() };
    }
    return {
        tags: matches[0],
        text: line.substring(matches[0].length).trim()
    };
}

function firstLyricTime(line: string): string {
    const match = line.match(/\[(\d{2}:\d{2}(?:\.\d{1,3})?)\]/);
    return match ? match[1] : '';
}

function mergeLyrics(lrc: string, translated: string): string {
    if (!lrc || !translated) {
        return lrc || translated || '';
    }
    const translatedMap = new Map<string, string>();
    translated.split('\n').forEach((line) => {
        const time = firstLyricTime(line);
        if (!time) return;
        const parsed = splitLyricLine(line);
        if (parsed.text) {
            translatedMap.set(time, parsed.text);
        }
    });
    const merged: string[] = [];
    lrc.split('\n').forEach((line) => {
        if (!line.trim()) return;
        merged.push(line);
        const time = firstLyricTime(line);
        const translation = time ? translatedMap.get(time) : '';
        if (translation) {
            const parsed = splitLyricLine(line);
            merged.push(`${parsed.tags}${translation}`);
        }
    });
    return merged.join('\n');
}

function getQualityLevel(quality: number): string {
    return NETEASE_QUALITY_OPTIONS.find((item) => item.code === quality)?.level || 'lossless';
}

function getQualityFallbacks(quality: number): string[] {
    const levels = [getQualityLevel(quality), 'jymaster', 'sky', 'hires', 'lossless', 'exhigh', 'higher', 'standard'];
    return levels.filter((level, index) => levels.indexOf(level) === index);
}

async function saveSession(session: NeteaseSession | null): Promise<void> {
    if (!session) {
        await db.remove(NETEASE_SESSION_KEY);
        return;
    }
    await db.set(NETEASE_SESSION_KEY, session);
}

export async function getNeteaseSession(): Promise<NeteaseSession | null> {
    return await db.get<NeteaseSession>(NETEASE_SESSION_KEY);
}

export async function clearNeteaseSession(): Promise<void> {
    await saveSession(null);
}

export async function loginWithCellphone(phone: string, password: string): Promise<NeteaseSession | null> {
    const result = await requestJson('/login/cellphone', {
        method: 'POST',
        body: {
            phone,
            password
        }
    });
    if (!result || result.code !== 200 || !result.cookie) {
        return null;
    }
    const session: NeteaseSession = {
        cookie: result.cookie,
        profile: result.profile ? {
            userId: Number(result.profile.userId || 0),
            nickname: result.profile.nickname || '',
            avatarUrl: result.profile.avatarUrl || '',
            vipType: Number(result.profile.vipType || 0)
        } : null,
        isAnonymous: false
    };
    await saveSession(session);
    return session;
}

export async function loginAnonymously(): Promise<NeteaseSession | null> {
    const result = await requestJson('/register/anonimous');
    if (!result || result.code !== 200 || !result.cookie) {
        return null;
    }
    const session: NeteaseSession = {
        cookie: result.cookie,
        profile: {
            userId: 0,
            nickname: '娓稿',
            avatarUrl: '',
            vipType: 0
        },
        isAnonymous: true
    };
    await saveSession(session);
    return session;
}

export async function refreshLogin(): Promise<boolean> {
    const result = await requestJson('/login/refresh');
    return !!result && result.code === 200;
}

export async function logoutNetease(): Promise<boolean> {
    const result = await requestJson('/logout');
    await clearNeteaseSession();
    return !!result && result.code === 200;
}

export async function getLoginStatus(): Promise<NeteaseSession | null> {
    const localSession = await getNeteaseSession();
    if (!localSession?.cookie) {
        return null;
    }
    const result = await requestJson('/login/status');
    const profile = result?.data?.profile;
    if (!result || !profile) {
        return null;
    }
    const session: NeteaseSession = {
        cookie: localSession.cookie,
        profile: {
            userId: Number(profile.userId || 0),
            nickname: profile.nickname || '',
            avatarUrl: profile.avatarUrl || '',
            vipType: Number(profile.vipType || 0)
        },
        isAnonymous: !!localSession.isAnonymous
    };
    await saveSession(session);
    return session;
}

export async function getUserPlaylists(uid: number | string): Promise<PlaylistSummary[]> {
    const playlists: PlaylistSummary[] = [];
    let offset = 0;
    let hasMore = true;
    while (hasMore) {
        const result = await requestJson('/user/playlist', {
            params: { uid, limit: 100, offset }
        });
        const list = Array.isArray(result?.playlist) ? result.playlist : [];
        playlists.push(...list.map(normalizePlaylist));
        hasMore = !!result?.more && list.length > 0;
        offset += list.length;
        if (!list.length) {
            break;
        }
    }
    return playlists;
}

export async function getRecommendPlaylists(limit: number = 10): Promise<PlaylistSummary[]> {
    const result = await requestJson('/recommend/resource');
    const list = Array.isArray(result?.recommend) ? result.recommend : [];
    return list.slice(0, limit).map(normalizePlaylist);
}

export async function getFallbackPlaylists(limit: number = 10): Promise<PlaylistSummary[]> {
    const result = await requestJson('/personalized', {
        params: { limit }
    });
    const list = Array.isArray(result?.result) ? result.result : [];
    return list.map(normalizePlaylist);
}

function dedupeSongs(songs: Song[]): Song[] {
    const seen = new Set<string>();
    const result: Song[] = [];
    for (const song of songs) {
        if (!song.mid || seen.has(song.mid)) {
            continue;
        }
        seen.add(song.mid);
        result.push(song);
    }
    return result;
}

export async function getPersonalFmSongs(limit: number = 12): Promise<Song[]> {
    const songs: Song[] = [];
    const rounds = Math.max(1, Math.ceil(limit / 3));
    for (let index = 0; index < rounds; index += 1) {
        const result = await requestJson('/personal_fm');
        const list = Array.isArray(result?.data) ? result.data : [];
        songs.push(...list.map(normalizeSong));
        if (!list.length) {
            break;
        }
    }
    return dedupeSongs(songs).slice(0, limit);
}

export async function getRecommendSongs(limit: number = 30): Promise<Song[]> {
    const result = await requestJson('/recommend/songs');
    const list = Array.isArray(result?.data?.dailySongs) ? result.data.dailySongs : [];
    const dailySongs = list.map(normalizeSong);
    if (dailySongs.length >= limit) {
        return dailySongs.slice(0, limit);
    }
    const fmSongs = await getPersonalFmSongs(limit - dailySongs.length);
    return dedupeSongs([...dailySongs, ...fmSongs]).slice(0, limit);
}

export async function getFallbackSongs(limit: number = 30): Promise<Song[]> {
    const result = await requestJson('/personalized/newsong', {
        params: { limit }
    });
    const list = Array.isArray(result?.result) ? result.result : [];
    const songs = list.map((item: any) => normalizeSong(item?.song || item));
    if (songs.length >= limit) {
        return songs.slice(0, limit);
    }
    const fmSongs = await getPersonalFmSongs(limit - songs.length);
    return dedupeSongs([...songs, ...fmSongs]).slice(0, limit);
}

export async function getPlaylistDetail(id: string | number): Promise<PlaylistDetail | null> {
    const detailResult = await requestJson('/playlist/detail', {
        params: { id, n: 100000 }
    });
    const playlist = detailResult?.playlist;
    if (!playlist) {
        return null;
    }

    const songs: any[] = [];
    let offset = 0;
    let keepLoading = true;
    while (keepLoading) {
        const trackResult = await requestJson('/playlist/track/all', {
            params: { id, limit: 200, offset }
        });
        const batch = Array.isArray(trackResult?.songs) ? trackResult.songs : [];
        songs.push(...batch);
        if (batch.length < 200) {
            keepLoading = false;
        } else {
            offset += batch.length;
        }
        if (!batch.length) {
            break;
        }
    }

    const fallbackTracks = Array.isArray(playlist.tracks) ? playlist.tracks : [];
    const tracks = (songs.length ? songs : fallbackTracks).map(normalizeSong);
    return {
        ...normalizePlaylist(playlist),
        tracks
    };
}

export async function searchMusic(keyword: string, page: number = 1, num: number = 10, source: 'tencent' | 'netease' = 'netease'): Promise<Song[]> {
    if (source !== 'netease') {
        return [];
    }
    const offset = Math.max(0, page - 1) * num;
    const result = await requestJson('/cloudsearch', {
        params: {
            keywords: keyword,
            limit: num,
            offset,
            type: 1
        }
    });
    const list = Array.isArray(result?.result?.songs) ? result.result.songs : [];
    return list.map(normalizeSong);
}

export async function getSongUrlInfo(mid: string, quality: number = 5, source: 'tencent' | 'netease' = 'netease'): Promise<SongUrlInfo | null> {
    if (source !== 'netease') {
        return null;
    }

    for (const level of getQualityFallbacks(quality)) {
        const result = await requestJson('/song/url/v1', {
            params: {
                id: mid,
                level
            }
        });
        const first = Array.isArray(result?.data) ? result.data[0] : null;
        const parsed = parseSongUrl({ ...(first || {}), level });
        if (parsed?.url) {
            parsed.quality = level;
            return parsed;
        }
    }

    const matchResult = await requestJson('/song/url/match', {
        params: { id: mid }
    });
    const parsedMatch = parseSongUrl(matchResult?.data || matchResult);
    if (parsedMatch?.url) {
        parsedMatch.quality = parsedMatch.quality || 'match';
        return parsedMatch;
    }

    return null;
}

export async function getSongUrl(mid: string, quality: number = 5): Promise<string> {
    const info = await getSongUrlInfo(mid, quality, 'netease');
    return info?.url || '';
}

export async function getLyric(mid: string, source: 'tencent' | 'netease' = 'netease'): Promise<string> {
    if (source !== 'netease') {
        return '';
    }
    const result = await requestJson('/lyric', {
        params: { id: mid }
    });
    return mergeLyrics(result?.lrc?.lyric || result?.yrc?.lyric || '', result?.tlyric?.lyric || '');
}

export async function getSongComments(mid: string, limit: number = 20, offset: number = 0): Promise<SongCommentPage> {
    const result = await requestJson('/comment/music', {
        params: { id: mid, limit, offset }
    });
    const hotComments = offset === 0 && Array.isArray(result?.hotComments) ? result.hotComments : [];
    const comments = Array.isArray(result?.comments) ? result.comments : [];
    const normalized = [...hotComments, ...comments].map(normalizeComment).filter((item: SongComment) => !!item.content);
    return {
        comments: normalized,
        total: Number(result?.total || normalized.length || 0),
        hasMore: !!result?.more || normalized.length >= limit
    };
}

export async function getNeteaseHomeData(limit: number = 30): Promise<NeteaseHomeData> {
    const session = await getLoginStatus();
    if (!session?.profile?.userId || session.isAnonymous) {
        const [recommendSongs, recommendPlaylists] = await Promise.all([
            getFallbackSongs(limit),
            getFallbackPlaylists(limit)
        ]);
        return {
            recommendSongs,
            recommendPlaylists,
            userPlaylists: [],
            isLoggedIn: false
        };
    }
    const [recommendSongs, recommendPlaylists, userPlaylists] = await Promise.all([
        getRecommendSongs(limit),
        getRecommendPlaylists(limit),
        getUserPlaylists(session.profile.userId)
    ]);
    return {
        recommendSongs,
        recommendPlaylists,
        userPlaylists,
        isLoggedIn: true
    };
}

export async function createQrLogin(): Promise<QrLoginState | null> {
    const keyResult = await requestJson('/login/qr/key', {
        params: { timestamp: Date.now() }
    });
    const key = keyResult?.data?.unikey || '';
    if (!key) {
        return null;
    }
    const createResult = await requestJson('/login/qr/create', {
        params: {
            key,
            qrimg: true,
            timestamp: Date.now()
        }
    });
    return {
        key,
        qrUrl: createResult?.data?.qrurl || '',
        qrImage: createResult?.data?.qrimg || '',
        statusCode: 801,
        statusText: '绛夊緟鎵爜'
    };
}

export async function checkQrLogin(key: string): Promise<QrLoginState | null> {
    const result = await requestJson('/login/qr/check', {
        params: {
            key,
            timestamp: Date.now(),
            noCookie: true
        }
    });
    if (!result) {
        return null;
    }
    if (result.code === 803 && result.cookie) {
        const session: NeteaseSession = {
            cookie: result.cookie,
            profile: null,
            isAnonymous: false
        };
        await saveSession(session);
    }
    const statusMap: Record<number, string> = {
        800: '浜岀淮鐮佸凡杩囨湡',
        801: '绛夊緟鎵爜',
        802: '绛夊緟纭',
        803: '鐧诲綍鎴愬姛'
    };
    return {
        key,
        qrUrl: '',
        qrImage: '',
        statusCode: Number(result.code || 0),
        statusText: statusMap[Number(result.code || 0)] || (result.message || '鐘舵€佹湭鐭?')
    };
}

export async function getSongDetail(id: string | number): Promise<SongDetail | null> {
    const [detailResult, commentResult, likeResult] = await Promise.all([
        requestJson('/song/detail', {
            params: { ids: id }
        }),
        requestJson('/comment/info/list', {
            params: {
                type: 0,
                ids: id
            }
        }),
        requestJson('/song/like/check', {
            params: {
                ids: `[${id}]`
            }
        })
    ]);
    const item = Array.isArray(detailResult?.songs) ? detailResult.songs[0] : null;
    if (!item) {
        return null;
    }
    const commentInfo = Array.isArray(commentResult?.data) ? commentResult.data[0] : null;
    const baseSong = normalizeSong(item);
    return {
        ...baseSong,
        commentCount: Number(commentInfo?.commentCount || 0),
        shareCount: Number(commentInfo?.shareCount || 0),
        likedCount: Number(commentInfo?.likedCount || 0),
        vipLabel: getVipLabel(Number(item?.fee || item?.privilege?.fee || 0)),
        maxQuality: getSongMaxQuality(item),
        publishTime: normalizeTimestamp(Number(item?.publishTime || 0)),
        alias: Array.isArray(item?.alia) ? item.alia.filter(Boolean) : [],
        liked: Array.isArray(likeResult?.ids) ? likeResult.ids.map(String).includes(String(id)) : false
    };
}

export async function toggleSongLike(id: string | number, like: boolean): Promise<boolean> {
    const session = await getLoginStatus();
    const uid = session?.profile?.userId;
    if (!uid || session?.isAnonymous) {
        return false;
    }
    const result = await requestJson('/song/like', {
        params: {
            id,
            uid,
            like: like ? 'true' : 'false',
            timestamp: Date.now()
        }
    });
    return !!result && result.code === 200;
}

function getExtensionFromUrl(url: string): string {
    const match = url.match(/\.([a-z0-9]+)(\?|$)/i);
    if (!match) {
        return 'mp3';
    }
    const ext = match[1].toLowerCase();
    if (ext === 'mflac') {
        return 'flac';
    }
    return ext;
}

export function formatDuration(seconds: number): string {
    if (!seconds) return '';
    const mins = Math.floor(seconds / 60);
    const secs = seconds % 60;
    return `${mins}:${secs.toString().padStart(2, '0')}`;
}

export function formatFileSize(bytes: number): string {
    if (!bytes) return '';
    if (bytes < 1024) return bytes + ' B';
    if (bytes < 1024 * 1024) return (bytes / 1024).toFixed(1) + ' KB';
    if (bytes < 1024 * 1024 * 1024) return (bytes / (1024 * 1024)).toFixed(1) + ' MB';
    return (bytes / (1024 * 1024 * 1024)).toFixed(1) + ' GB';
}

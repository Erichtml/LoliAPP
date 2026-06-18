import { Shell } from 'sixi';

const LICENSE_CACHE_KEY = 'pulsebox_license_cache';
const FB_ID_KEY = '.device_fb_id';
const API_BASE = 'http://example.com/api';
const MAX_OFFLINE_MS = 14 * 24 * 60 * 60 * 1000; // 14-day offline grace period.
const CACHE_SIGN_SALT = 'change-me';
const SERVER_SIGN_SALT = 'change-me';

function createClientKey(): string {
    const ts = Date.now().toString(36);
    const nonce = Math.floor(Math.random() * 0x7fffffff).toString(36);
    return `app-${ts}-${nonce}`;
}

let _globalLicenseStatus: LicenseStatus | 'checking' = 'checking';
let _globalLicenseCache: LicenseCache | null = null;
let _lastOnlineCheck = 0;
const ONLINE_REFRESH_MS = 60 * 60 * 1000;

export function getCachedLicenseStatus(): LicenseStatus | 'checking' { return _globalLicenseStatus; }
export function getCachedLicenseCache(): LicenseCache | null { return _globalLicenseCache ? { ..._globalLicenseCache } : null; }

export type LicenseStatus = 'trial' | 'active' | 'grace' | 'expired' | 'banned';

export interface LicenseCache {
    status: LicenseStatus;
    device_id: string;
    short_id?: string;
    license_key?: string;
    plan_name?: string;
    expires_at?: number;
    trial_end?: number;
    bound_qq?: string;
    require_qq_binding?: boolean;
    max_swaps?: number;
    swap_count?: number;
    swaps_remaining?: number;
    last_verified: number;
    signature?: string;
    server_signature?: string;
}

let cachedLicense: LicenseCache | null = null;
let cachedFingerprint: string | null = null;

function sanitize(v: string): string { return String(v || '').replace(/[\s\r\n]+/g, '').trim(); }

async function sha256(text: string): Promise<string> {
    try {
        const output = await (Shell as any).exec("echo -n '" + text.replace(/'/g, "'\\''") + "' | sha256sum");
        return String(output || '').trim().split(/\s+/)[0] || '';
    } catch (_) { return ''; }
}

export async function getDeviceFingerprint(): Promise<string> {
    if (cachedFingerprint) return cachedFingerprint;
    try {
        await Shell.initialize();
        let sn = '';
        let mac = '';
        try {
            const cmdline = await (Shell as any).readFile('/proc/cmdline');
            const m = String(cmdline || '').match(/serialno=([a-zA-Z0-9]+)/);
            if (m) sn = m[1];
        } catch (_) {}
        try { mac = sanitize(await (Shell as any).readFile('/sys/class/net/wlan0/address')); } catch (_) {}

        try {
            const ids = await (Shell as any).getDeviceId();
            if (ids) { sn = sanitize(ids.sn || sn); mac = sanitize(ids.mac || mac); }
        } catch (_) {}

        const combined = [sn, mac].filter(Boolean).join('|');
        if (combined.length >= 8) {
            const result = (await sha256(combined)).substring(0, 32);
            cachedFingerprint = result;
            return result;
        }

        try {
            const info = await Shell.getDeviceInfo();
            const raw = `${info?.deviceId || ''}|${info?.mac || ''}|${info?.deviceName || ''}`;
            if (raw.replace(/\|/g, '').length >= 4) {
                const result = (await sha256(raw)).substring(0, 32);
                cachedFingerprint = result;
                return result;
            }
        } catch (_) {}

        const result = await getFallbackFingerprint();
        cachedFingerprint = result;
        return result;
    } catch (_) {
        const result = await getFallbackFingerprint();
        cachedFingerprint = result;
        return result;
    }
}

async function getFallbackFingerprint(): Promise<string> {
    try {
        const existing = await (Shell as any).readFile(`/userdisk/Favorite/${FB_ID_KEY}`);
        if (existing && existing.trim()) return (await sha256(`fb_${existing.trim()}`)).substring(0, 32);
    } catch (_) {}
    const id = `${Date.now()}_${Math.random().toString(36).substring(2)}`;
    try { await (Shell as any).writeFile({ path: `/userdisk/Favorite/${FB_ID_KEY}`, content: id }); } catch (_) {}
    return (await sha256(`fb_${id}`)).substring(0, 32);
}

export function hashToShortId(hash: string): string {
    if (!hash || hash.length < 8) return '000000';
    const n = parseInt(hash.substring(0, 8), 16);
    if (isNaN(n)) return '000000';
    return n.toString(36).toUpperCase().padStart(6, '0');
}

async function signCache(cache: Partial<LicenseCache>): Promise<string> {
    return sha256(`${CACHE_SIGN_SALT}|${cache.status ?? ''}|${cache.device_id ?? ''}|${cache.license_key ?? ''}|${cache.expires_at ?? ''}|${cache.last_verified ?? ''}|${cache.server_signature ?? ''}`);
}

async function verifyServerSignature(cache: Partial<LicenseCache>): Promise<boolean> {
    if (!cache.server_signature) return cache.status === 'expired' || cache.status === 'banned';
    const expected = await sha256(`${SERVER_SIGN_SALT}|license:${cache.status ?? ''}:${cache.device_id ?? ''}:${cache.license_key ?? ''}:${cache.expires_at ?? 0}:${cache.last_verified ?? 0}`);
    return expected === cache.server_signature;
}

async function loadCache(): Promise<LicenseCache | null> {
    if (cachedLicense) return { ...cachedLicense };
    try {
        const raw = await (Shell as any).readFile(`/userdisk/Favorite/${LICENSE_CACHE_KEY}`);
        if (raw) {
            const p = JSON.parse(raw) as Partial<LicenseCache>;
            const sig = await signCache(p);
            if (!p.signature || p.signature !== sig) return null;
            if (!p.status || !p.device_id || typeof p.last_verified !== 'number') return null;
            if (!(await verifyServerSignature(p))) return null;
            cachedLicense = p as LicenseCache;
            return { ...cachedLicense };
        }
    } catch (_) {}
    return null;
}

async function saveCache(cache: LicenseCache): Promise<void> {
    const sig = await signCache(cache);
    const signed: LicenseCache = { ...cache, signature: sig };
    cachedLicense = signed;
    try { await (Shell as any).writeFile({ path: `/userdisk/Favorite/${LICENSE_CACHE_KEY}`, content: JSON.stringify(signed) }); } catch (_) {}
}

async function apiPost(endpoint: string, data: any, sessionToken?: string): Promise<any> {
    const headers: Record<string, string> = { 'Content-Type': 'application/json', 'X-PB-Key': createClientKey() };
    if (sessionToken) headers['X-Session-Token'] = sessionToken;
    const resp = await (Shell as any).httpRequest({
        method: 'POST', url: `${API_BASE}${endpoint}`,
        body: JSON.stringify(data), headers,
        timeout: 15, connectTimeout: 10
    });
    const status = resp?.statusCode || resp?.status || 200;
    const raw = typeof resp === 'string' ? resp : (resp?.body || resp?.data || '');
    const parsed = JSON.parse(typeof raw === 'string' ? raw : JSON.stringify(raw));
    if (status >= 400) throw new Error(parsed.error || `HTTP ${status}`);
    return parsed;
}

export async function checkLicense(forceRefresh = false): Promise<LicenseCache> {
    const deviceId = await getDeviceFingerprint();
    const shortId = hashToShortId(deviceId);

    const cache = await loadCache();
    const offlineMs = cache ? Date.now() - cache.last_verified : Infinity;
    const staleOnline = cache && offlineMs > MAX_OFFLINE_MS && (cache.status === 'active' || cache.status === 'trial' || cache.status === 'grace');

    try {
        try {
            const ch = await apiPost('/challenge', {});
            await apiPost('/register', { device_id: deviceId, nonce: ch.nonce, ts: ch.ts, signature: ch.signature });
        } catch (_) {}

        const st = await apiPost('/status', { device_id: shortId });

        if (st.status === 'banned') {
            const c = { status: 'banned' as LicenseStatus, device_id: deviceId, short_id: st.short_id || shortId, last_verified: Date.now() };
            await saveCache(c);
            _globalLicenseStatus = 'banned';
            _globalLicenseCache = c;
            _lastOnlineCheck = Date.now();
            return c;
        }

        const c = {
            status: (st.status || 'expired') as LicenseStatus,
            device_id: deviceId,
            short_id: st.short_id || shortId,
            license_key: st.license_key,
            plan_name: st.plan_name,
            expires_at: st.expires_at,
            trial_end: st.trial_end,
            bound_qq: st.bound_qq,
            require_qq_binding: !!st.require_qq_binding,
            max_swaps: st.max_swaps,
            swap_count: st.swap_count,
            swaps_remaining: st.swaps_remaining,
            last_verified: st.last_verified || Date.now(),
            server_signature: st.server_signature,
        };
        await saveCache(c);
        _globalLicenseStatus = c.status;
        _globalLicenseCache = c;
        _lastOnlineCheck = Date.now();
        return c;
    } catch (_) {
        if (staleOnline) {
            const expired = { status: 'expired' as LicenseStatus, device_id: deviceId, short_id: shortId, last_verified: cache!.last_verified };
            await saveCache(expired);
            _globalLicenseStatus = 'expired';
            _globalLicenseCache = expired;
            return expired;
        }

        if (cache && cache.device_id === deviceId) {
            _globalLicenseStatus = cache.status;
            _globalLicenseCache = cache;
            return cache;
        }

        const fallback = { status: 'expired' as LicenseStatus, device_id: deviceId, short_id: shortId, last_verified: Date.now() };
        await saveCache(fallback);
        _globalLicenseStatus = 'expired';
        _globalLicenseCache = fallback;
        return fallback;
    }
}

export async function refreshLicenseBackground(): Promise<void> {
    if (Date.now() - _lastOnlineCheck < ONLINE_REFRESH_MS) return;
    try {
        await checkLicense(true);
    } catch (_) {}
}

export async function redeemLicense(licenseKey: string): Promise<{ success: boolean; error?: string }> {
    try {
        const deviceId = await getDeviceFingerprint();
        const shortId = hashToShortId(deviceId);
        const ch = await apiPost('/challenge', {});
        const r = await apiPost('/redeem', { device_id: deviceId, license_key: licenseKey, nonce: ch.nonce, ts: ch.ts, signature: ch.signature });
        if (r.success) {
            await checkLicense(true);
            return { success: true };
        }
        return { success: false, error: r.error };
    } catch (_) { return { success: false, error: '缃戠粶閿欒' }; }
}

export async function sendVerifyCode(qq: string): Promise<{ success: boolean; error?: string; dev_code?: string }> {
    try {
        const r = await apiPost('/send-code', { qq });
        return { success: r.success, dev_code: r.dev_code };
    } catch (_) { return { success: false, error: '缃戠粶閿欒' }; }
}

export async function bindQQ(qq: string, code: string): Promise<{ success: boolean; error?: string }> {
    try {
        const deviceId = await getDeviceFingerprint();
        const ch = await apiPost('/challenge', {});
        const r = await apiPost('/bind-qq', { device_id: deviceId, qq, code, nonce: ch.nonce, ts: ch.ts, signature: ch.signature });
        if (r.success) {
            if (cachedLicense) {
                const updated = { ...cachedLicense, bound_qq: qq };
                await saveCache(updated);
            }
            return { success: true };
        }
        return { success: false, error: r.error };
    } catch (_) { return { success: false, error: '缃戠粶閿欒' }; }
}

export interface AccountDevice {
    device_id: string;
    short_id?: string;
    license_key?: string;
    activated_at?: number;
    expires_at?: number;
    plan_name?: string;
    license_status?: LicenseStatus;
    max_swaps?: number;
    swap_count?: number;
    swaps_remaining?: number;
    banned?: boolean;
}

export async function loginWithQQ(qq: string, code: string): Promise<{ success: boolean; token?: string; devices?: string[]; error?: string }> {
    try {
        const r = await apiPost('/login', { qq, code });
        if (r.success) return { success: true, token: r.token, devices: r.devices || [] };
        return { success: false, error: r.error };
    } catch (_) { return { success: false, error: '缃戠粶閿欒' }; }
}

export async function getMyDevices(sessionToken: string): Promise<{ success: boolean; qq?: string; devices?: AccountDevice[]; error?: string }> {
    try {
        const r = await apiPost('/my-devices', {}, sessionToken);
        return { success: true, qq: r.qq, devices: r.devices || [] };
    } catch (_) { return { success: false, error: '缃戠粶閿欒' }; }
}

export async function unbindDevice(sessionToken: string, deviceId: string): Promise<{ success: boolean; error?: string }> {
    try {
        const r = await apiPost('/unbind-device', { device_id: deviceId }, sessionToken);
        if (r.success) return { success: true };
        return { success: false, error: r.error };
    } catch (_) { return { success: false, error: '缃戠粶閿欒' }; }
}

export async function swapDevice(sessionToken: string, oldDeviceId: string, newDeviceId: string): Promise<{ success: boolean; swaps_remaining?: number; error?: string }> {
    try {
        const r = await apiPost('/swap-device', { old_device_id: oldDeviceId, new_device_id: newDeviceId }, sessionToken);
        if (r.success) return { success: true, swaps_remaining: r.swaps_remaining };
        return { success: false, error: r.error };
    } catch (_) { return { success: false, error: '缃戠粶閿欒' }; }
}

export function isFeatureAllowed(s: LicenseStatus): boolean { return s === 'active' || s === 'trial' || s === 'grace'; }
export function getStatusText(s: LicenseStatus): string { const m: Record<string, string> = { trial: 'Trial', active: 'Active', grace: 'Grace', expired: 'Expired', banned: 'Banned' }; return m[s] || 'Unknown'; }
export function getPlanLabel(plan?: string): string {
    const m: Record<string, string> = { week: '7 days', month: '30 days', year: '365 days', perm: 'Permanent' };
    return m[plan || ''] || '鏈煡濂楅';
}
export function getRemainingTime(expiresAt?: number): string {
    if (!expiresAt) return '鏈煡'; if (expiresAt === -1) return '姘镐箙';
    const r = expiresAt - Date.now(); if (r <= 0) return 'Expired';
    const d = Math.floor(r / 86400000);
    const h = Math.floor((r % 86400000) / 3600000);
    const m = Math.floor((r % 3600000) / 60000);
    if (d > 0) return `${d}澶?{h}灏忔椂`;
    if (h > 0) return `${h}灏忔椂${m}鍒嗛挓`;
    return `${m}鍒嗛挓`;
}

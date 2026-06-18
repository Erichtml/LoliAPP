import * as db from './db';

export interface BilibiliConfig {
    cookie: string;
    apiBase: string;
    preloadSeconds: number;
}

function flattenCookieMap(value: any): string {
    if (!value || typeof value !== 'object') {
        return '';
    }
    const pairs: string[] = [];
    Object.keys(value).forEach((key) => {
        const item = value[key];
        if (typeof item === 'string' || typeof item === 'number' || typeof item === 'boolean') {
            pairs.push(`${key}=${String(item)}`);
        }
    });
    return pairs.join('; ');
}

export function normalizeBilibiliCookieInput(input: string): string {
    const trimmed = String(input || '').trim();
    if (!trimmed) {
        return '';
    }
    if (!trimmed.startsWith('{')) {
        return trimmed;
    }
    try {
        const parsed = JSON.parse(trimmed);
        if (parsed && typeof parsed === 'object') {
            if (parsed.cookies && typeof parsed.cookies === 'object') {
                const cookie = flattenCookieMap(parsed.cookies);
                if (cookie) {
                    return cookie;
                }
            }
            const rootCookie = flattenCookieMap(parsed);
            if (rootCookie) {
                return rootCookie;
            }
            const rootKeys = Object.keys(parsed);
            for (let index = 0; index < rootKeys.length; index += 1) {
                const child = parsed[rootKeys[index]];
                if (child && typeof child === 'object' && child.cookies && typeof child.cookies === 'object') {
                    const nestedCookie = flattenCookieMap(child.cookies);
                    if (nestedCookie) {
                        return nestedCookie;
                    }
                }
            }
        }
    } catch (_error) {
        return trimmed;
    }
    return trimmed;
}

const BILIBILI_CONFIG_KEY = 'bilibili_config';

const DEFAULT_CONFIG: BilibiliConfig = {
    cookie: '',
    apiBase: 'https://api.bilibili.com',
    preloadSeconds: 5
};

function normalizeImportedCookie(input: string): string {
    const text = String(input || '').trim();
    if (!text) {
        return '';
    }
    if (!text.startsWith('{') && !text.startsWith('[')) {
        return text;
    }
    try {
        const parsed = JSON.parse(text);
        const cookieObject = parsed?.cookie && typeof parsed.cookie === 'object'
            ? parsed.cookie
            : parsed?.cookies && !Array.isArray(parsed.cookies) && typeof parsed.cookies === 'object'
                ? parsed.cookies
                : null;
        if (typeof parsed?.cookie === 'string') {
            return parsed.cookie.trim();
        }
        if (Array.isArray(parsed?.cookies)) {
            const fromArray = parsed.cookies
                .map((item: any) => {
                    if (!item || !item.name) {
                        return '';
                    }
                    return `${item.name}=${item.value || ''}`;
                })
                .filter(Boolean)
                .join('; ');
            if (fromArray) {
                return fromArray;
            }
        }
        if (cookieObject) {
            const preferredOrder = ['SESSDATA', 'bili_jct', 'DedeUserID', 'DedeUserID__ckMd5', 'sid', 'buvid3'];
            const keys = Object.keys(cookieObject);
            const orderedKeys = preferredOrder.filter((key) => key in cookieObject).concat(keys.filter((key) => !preferredOrder.includes(key)));
            const result = orderedKeys
                .map((key) => `${key}=${cookieObject[key] || ''}`)
                .filter((item) => !item.endsWith('='))
                .join('; ');
            if (result) {
                return result;
            }
        }
    } catch (_error) {
        return text;
    }
    return text;
}

class BilibiliConfigManager {
    private config: BilibiliConfig | null = null;
    private listeners: ((config: BilibiliConfig) => void)[] = [];

    async load(): Promise<BilibiliConfig> {
        if (this.config) {
            return this.config;
        }
        const saved = await db.get<BilibiliConfig>(BILIBILI_CONFIG_KEY);
        this.config = saved ? { ...DEFAULT_CONFIG, ...saved } : { ...DEFAULT_CONFIG };
        return this.config;
    }

    async save(config: Partial<BilibiliConfig>): Promise<boolean> {
        if (!this.config) {
            await this.load();
        }
        const normalizedConfig = { ...config };
        if (typeof normalizedConfig.cookie === 'string') {
            normalizedConfig.cookie = normalizeImportedCookie(normalizedConfig.cookie);
        }
        this.config = { ...this.config!, ...normalizedConfig };
        const success = await db.set(BILIBILI_CONFIG_KEY, this.config);
        if (success) {
            this.listeners.forEach((listener) => listener(this.config!));
        }
        return success;
    }

    get(): BilibiliConfig {
        return this.config ? { ...this.config } : { ...DEFAULT_CONFIG };
    }

    onConfigChange(callback: (config: BilibiliConfig) => void): () => void {
        this.listeners.push(callback);
        return () => {
            const index = this.listeners.indexOf(callback);
            if (index >= 0) {
                this.listeners.splice(index, 1);
            }
        };
    }
}

export const bilibiliConfig = new BilibiliConfigManager();

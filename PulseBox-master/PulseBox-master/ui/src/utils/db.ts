import sixi from 'sixi';

const DB_DIR = '/userdisk/Favorite';
const shellInstance = (sixi as any).Shell;
let initialized = false;

async function init(): Promise<void> {
    if (initialized) return;

    try {
        if (shellInstance) {
            await shellInstance.initialize();
            await shellInstance.makeDirs(DB_DIR);
            initialized = true;
        }
    } catch (e) {
    }
}

function encodeKey(key: string): string {
    return key.replace(/[^a-zA-Z0-9_.-]/g, (c) => {
        return '_' + c.charCodeAt(0).toString(16) + '_';
    });
}

function decodeKey(encoded: string): string {
    return encoded.replace(/_([a-fA-F0-9]+)_/g, (_, hex) => {
        return String.fromCharCode(parseInt(hex, 16));
    });
}

export async function get<T>(key: string): Promise<T | null> {
    await init();

    if (!shellInstance) return null;

    try {
        const safeKey = encodeKey(key);
        const filePath = `${DB_DIR}/${safeKey}`;
        const exists = await shellInstance.fileExists(filePath);
        if (!exists) {
            return null;
        }
        const result = await shellInstance.readFile(filePath);
        if (result && result.trim()) {
            return JSON.parse(result) as T;
        }
    } catch (e) {
    }

    return null;
}

export async function set<T>(key: string, value: T): Promise<boolean> {
    await init();

    if (!shellInstance) return false;

    try {
        const safeKey = encodeKey(key);
        const realFile = `${DB_DIR}/${safeKey}`;
        const content = JSON.stringify(value);
        await shellInstance.writeFile({
            path: realFile,
            content
        });
        return true;
    } catch (e) {
        return false;
    }
}

export async function remove(key: string): Promise<boolean> {
    await init();

    if (!shellInstance) return false;

    try {
        const safeKey = encodeKey(key);
        await shellInstance.removeFile(`${DB_DIR}/${safeKey}`);
        return true;
    } catch (e) {
        return false;
    }
}

export async function has(key: string): Promise<boolean> {
    await init();

    if (!shellInstance) return false;

    try {
        const safeKey = encodeKey(key);
        return await shellInstance.fileExists(`${DB_DIR}/${safeKey}`);
    } catch (e) {
        return false;
    }
}

export async function keys(): Promise<string[]> {
    await init();

    if (!shellInstance) return [];

    try {
        const result = await shellInstance.exec(`ls -1 ${DB_DIR}/ 2>/dev/null | grep -v "^\\."`);

        if (!result || !result.trim()) return [];

        return result.trim().split('\n')
            .filter((line: string) => line && !line.startsWith('.'))
            .map(decodeKey);
    } catch (e) {
        return [];
    }
}

export async function clear(): Promise<boolean> {
    await init();

    if (!shellInstance) return false;

    try {
        const allKeys = await keys();
        for (const key of allKeys) {
            await remove(key);
        }
        return true;
    } catch (e) {
        return false;
    }
}

export async function count(): Promise<number> {
    const allKeys = await keys();
    return allKeys.length;
}

export default {
    get,
    set,
    remove,
    has,
    keys,
    clear,
    count
};

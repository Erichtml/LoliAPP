import { Shell } from 'sixi';

const BILIBILI_VIDEO_DIR = '/userdisk/Video';
const BILIBILI_CACHE_MAX_BYTES = 1024 * 1024 * 1024;
const BILIBILI_CACHE_CHECK_INTERVAL = 100 * 1000;

let started = false;
let timer: any = 0;

function buildFilePath(name: string): string {
    return `${BILIBILI_VIDEO_DIR}/${name}`;
}

async function listEntries() {
    await Shell.initialize();
    const entries = await Shell.listDirectory(BILIBILI_VIDEO_DIR);
    return Array.isArray(entries) ? entries.filter((entry: any) => entry?.type === 'file') : [];
}

async function listFilesByOldestFirst(): Promise<string[]> {
    try {
        const output = await Shell.exec(`ls -1tr '${BILIBILI_VIDEO_DIR.replace(/'/g, "'\\''")}'`);
        return String(output || '')
            .split('\n')
            .map((item) => item.trim())
            .filter(Boolean);
    } catch (error) {
        return [];
    }
}

export async function cleanupBilibiliVideoCache(): Promise<void> {
    try {
        await Shell.initialize();
        await Shell.makeDirs(BILIBILI_VIDEO_DIR);
        const entries = await listEntries();
        let totalBytes = entries.reduce((sum: number, entry: any) => sum + Number(entry?.size || 0), 0);
        if (totalBytes <= BILIBILI_CACHE_MAX_BYTES) {
            return;
        }
        const entrySizeMap = new Map<string, number>();
        entries.forEach((entry: any) => {
            entrySizeMap.set(String(entry?.name || ''), Number(entry?.size || 0));
        });
        const orderedNames = await listFilesByOldestFirst();
        for (const name of orderedNames) {
            if (totalBytes <= BILIBILI_CACHE_MAX_BYTES) {
                break;
            }
            const size = entrySizeMap.get(name) || 0;
            if (!size) {
                continue;
            }
            const ok = await Shell.removeFile(buildFilePath(name));
            if (ok) {
                totalBytes -= size;
            }
        }
    } catch (error) {
    }
}

export function startBilibiliVideoCacheCleanup(): void {
    if (started) {
        return;
    }
    started = true;
    cleanupBilibiliVideoCache();
    timer = setInterval(() => {
        cleanupBilibiliVideoCache();
    }, BILIBILI_CACHE_CHECK_INTERVAL);
}

export function stopBilibiliVideoCacheCleanup(): void {
    if (timer) {
        clearInterval(timer);
        timer = 0;
    }
    started = false;
}

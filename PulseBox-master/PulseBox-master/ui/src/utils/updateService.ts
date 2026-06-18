import { Shell } from 'sixi';
import { CURRENT_VERSION, DEVICE_MODEL } from '../pages/update/update';

const UPDATE_API = 'http://example.com/api/update/check';
const UPDATE_DOWNLOAD_PATH = `/userdisk/Favorite/pulsebox-update-${DEVICE_MODEL}.amr`;

export interface UpdateInfo {
    enabled: boolean;
    available: boolean;
    force: boolean;
    version: string;
    current_version: string;
    min_version: string;
    release_url: string;
    download_url: string;
    sha256: string;
    size: number;
    notes: string;
    device?: string;
}

export interface DownloadProgress {
    percent: number;
    downloaded: number;
    total: number;
}

function escapeShell(str: string): string {
    return str.replace(/'/g, `'\\''`);
}

function formatSize(bytes: number): string {
    if (!bytes || bytes <= 0) return '0 B';
    if (bytes < 1024) return bytes + ' B';
    if (bytes < 1024 * 1024) return (bytes / 1024).toFixed(1) + ' KB';
    return (bytes / (1024 * 1024)).toFixed(1) + ' MB';
}

export async function checkForUpdate(): Promise<UpdateInfo | null> {
    if (!Shell || !Shell.httpRequest) {
        return null;
    }
    try {
        const url = `${UPDATE_API}?version=${encodeURIComponent(CURRENT_VERSION)}&device=${encodeURIComponent(DEVICE_MODEL)}`;
        const response = await Shell.httpRequest({
            method: 'GET',
            url,
            headers: {
                'User-Agent': 'PulseBox-Updater',
                'X-PB-Key': 'pb-sig-key'
            },
            timeout: 20,
            connectTimeout: 10,
            followLocation: true
        });
        if (!response || response.status < 200 || response.status >= 300 || !response.body) {
            return null;
        }
        return JSON.parse(String(response.body)) as UpdateInfo;
    } catch (error) {
        return null;
    }
}

export async function downloadUpdate(
    info: UpdateInfo,
    onProgress?: (p: DownloadProgress) => void
): Promise<boolean> {
    if (!Shell || !info.download_url) {
        return false;
    }
    try {
        await Shell.makeDirs('/userdisk/Favorite');
        await Shell.removeFile(UPDATE_DOWNLOAD_PATH).catch(() => {});

        const wgetCmd = `nohup wget -q -O '${escapeShell(UPDATE_DOWNLOAD_PATH)}' --header='User-Agent: PulseBox-Updater' '${escapeShell(info.download_url)}' > /dev/null 2>&1 &`;
        await Shell.exec(wgetCmd);

        const total = info.size || 0;
        let downloaded = 0;
        let lastReported = -1;

        for (let i = 0; i < 600; i++) {
            await new Promise((resolve) => setTimeout(resolve, 1000));
            try {
                const sizeStr = await Shell.exec(`stat -c%s '${escapeShell(UPDATE_DOWNLOAD_PATH)}' 2>/dev/null || echo 0`);
                downloaded = parseInt(String(sizeStr || '0').trim(), 10) || 0;
            } catch (_) {
                downloaded = 0;
            }

            const percent = total > 0 ? Math.min(99, Math.floor((downloaded / total) * 100)) : 0;
            if (onProgress && percent !== lastReported) {
                lastReported = percent;
                onProgress({ percent, downloaded, total });
            }

            const wgetRunning = await Shell.exec(`pidof wget >/dev/null 2>&1 && echo y || echo n`);
            if (String(wgetRunning || '').trim() === 'n' && downloaded > 0) {
                break;
            }
            if (String(wgetRunning || '').trim() === 'n' && downloaded === 0 && i > 5) {
                return false;
            }
        }

        if (onProgress) {
            onProgress({ percent: 100, downloaded: total || downloaded, total: total || downloaded });
        }

        if (info.sha256) {
            const hash = await Shell.exec(`sha256sum '${escapeShell(UPDATE_DOWNLOAD_PATH)}' | awk '{print $1}'`);
            if (String(hash || '').trim().toLowerCase() !== info.sha256.toLowerCase()) {
                await Shell.removeFile(UPDATE_DOWNLOAD_PATH);
                return false;
            }
        }
        return true;
    } catch (error) {
        return false;
    }
}

export async function installUpdate(): Promise<boolean> {
    try {
        await Shell.exec(`miniapp_cli install '${escapeShell(UPDATE_DOWNLOAD_PATH)}'`);
        return true;
    } catch (error) {
        return false;
    }
}

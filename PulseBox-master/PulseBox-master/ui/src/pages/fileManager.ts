import { defineComponent } from '../utils/compatVue';
import { Shell } from 'sixi';
import { formatFileSize } from '../utils/musicApi';
import { getGlobalModule } from '../utils/keyboard';
import { storage } from '../utils/musicService';
import { musicPlayer, DownloadedTrack } from '../utils/musicPlayer';

type AmrPreview = {
    name: string;
    path: string;
    size: number;
    appId?: string;
    version?: string;
    build?: string;
    iconData?: string;
};

interface FileEntry {
    type: 'file' | 'directory';
    size: number;
    name: string;
    path: string;
}

const IMAGE_EXTENSIONS = ['png', 'jpg', 'jpeg', 'gif', 'bmp', 'webp', 'svg'];
const TEXT_EXTENSIONS = ['txt', 'log', 'md', 'json', 'js', 'ts', 'vue', 'less', 'css', 'html', 'xml', 'yaml', 'yml', 'ini', 'conf', 'sh', 'cpp', 'hpp', 'h', 'c'];
const AUDIO_EXTENSIONS = ['mp3', 'flac', 'wav', 'aac', 'm4a', 'ogg', 'opus', 'amr'];
const VIDEO_EXTENSIONS = ['mp4', 'mkv', 'avi', 'mov', 'webm', 'm4v'];
const ARCHIVE_EXTENSIONS = ['zip', 'rar', '7z', 'tar', 'gz', 'bz2', 'xz', 'tgz'];
const APP_EXTENSIONS = ['amr', 'apk'];
const CODE_EXTENSIONS = ['js', 'ts', 'vue', 'less', 'css', 'html', 'xml', 'yaml', 'yml', 'ini', 'conf', 'sh', 'cpp', 'hpp', 'h', 'c', 'json'];
const DEFAULT_ROOT = '/userdisk';
const LAST_PATH_KEY = 'file_manager_last_path';
const BOOKMARKS_KEY = 'file_manager_bookmarks';

function getExtension(path: string): string {
    const dotIndex = path.lastIndexOf('.');
    if (dotIndex === -1 || dotIndex === path.length - 1) {
        return '';
    }
    return path.substring(dotIndex + 1).toLowerCase();
}

function escapeShell(str: string): string {
    return str.replace(/'/g, `'\''`);
}

function stripArchiveExtension(name: string): string {
    return name.replace(/\.(tar\.gz|tar\.bz2|tar\.xz|tgz|zip|rar|7z|tar|gz|bz2|xz)$/i, '') || 'archive';
}

function getArchiveExtractCommand(archivePath: string, destPath: string): string {
    const safeArchive = escapeShell(archivePath);
    const safeDest = escapeShell(destPath);
    const lower = archivePath.toLowerCase();
    if (lower.endsWith('.zip') || lower.endsWith('.amr')) {
        return `mkdir -p '${safeDest}' && unzip -o '${safeArchive}' -d '${safeDest}'`;
    }
    if (lower.endsWith('.tar.gz') || lower.endsWith('.tgz')) {
        return `mkdir -p '${safeDest}' && tar -xzf '${safeArchive}' -C '${safeDest}'`;
    }
    if (lower.endsWith('.tar.bz2')) {
        return `mkdir -p '${safeDest}' && tar -xjf '${safeArchive}' -C '${safeDest}'`;
    }
    if (lower.endsWith('.tar.xz')) {
        return `mkdir -p '${safeDest}' && tar -xJf '${safeArchive}' -C '${safeDest}'`;
    }
    if (lower.endsWith('.tar')) {
        return `mkdir -p '${safeDest}' && tar -xf '${safeArchive}' -C '${safeDest}'`;
    }
    if (lower.endsWith('.rar')) {
        return `mkdir -p '${safeDest}' && (unrar x -o+ '${safeArchive}' '${safeDest}/' || 7z x -y '${safeArchive}' -o'${safeDest}')`;
    }
    if (lower.endsWith('.7z')) {
        return `mkdir -p '${safeDest}' && 7z x -y '${safeArchive}' -o'${safeDest}'`;
    }
    const outputName = stripArchiveExtension(archivePath.substring(archivePath.lastIndexOf('/') + 1));
    if (lower.endsWith('.gz')) {
        return `mkdir -p '${safeDest}' && gzip -dc '${safeArchive}' > '${safeDest}/${escapeShell(outputName)}'`;
    }
    if (lower.endsWith('.bz2')) {
        return `mkdir -p '${safeDest}' && bzip2 -dc '${safeArchive}' > '${safeDest}/${escapeShell(outputName)}'`;
    }
    if (lower.endsWith('.xz')) {
        return `mkdir -p '${safeDest}' && xz -dc '${safeArchive}' > '${safeDest}/${escapeShell(outputName)}'`;
    }
    return `mkdir -p '${safeDest}' && unzip -o '${safeArchive}' -d '${safeDest}'`;
}

function getParentPath(path: string): string {
    const normalized = path.replace(/\/+/g, '/').replace(/\/+$/, '');
    const index = normalized.lastIndexOf('/');
    return index <= 0 ? '/' : normalized.substring(0, index);
}

export default defineComponent({
    data() {
        return {
            $page: {} as FalconPage<{}>,
            currentPath: DEFAULT_ROOT,
            entries: [] as FileEntry[],
            isLoading: false,
            statusText: '',
            
            selectedFile: null as FileEntry | null,
            unknownFormatPending: false,
            
            actionTarget: null as FileEntry | null,
            showActionSheet: false,
            showDeleteConfirm: false,
            deleteTarget: null as FileEntry | null,
            amrPreview: null as AmrPreview | null,
            archivePreviewRoot: '',
            archiveSourcePath: '',
            archiveSourceName: '',
            extractArchiveTarget: null as FileEntry | null,
            
            clipboard: null as { action: 'copy' | 'move'; sourceEntry: FileEntry } | null,
            
            shellReady: false,
            inputTaskUuid: '',
            renameTarget: null as FileEntry | null,
            editFinished: null as ((uuid: string, jsonData: string) => void) | null,
            
            bookmarks: [] as { name: string; path: string }[],
            showBookmarks: false
        };
    },
    async mounted() {
        await this.initializeShell();
        this.onEditFinished();
        await this.loadBookmarks();
        const lastPath = await storage.get(LAST_PATH_KEY);
        const startPath = (typeof lastPath === 'string' && lastPath) ? lastPath : DEFAULT_ROOT;
        await this.loadDirectory(startPath);
    },
    beforeDestroy() {
        const gm = getGlobalModule();
        if (gm && gm.textEditFinished && gm.textEditFinished.off && this.editFinished) {
            gm.textEditFinished.off(this.editFinished);
        }
        if (gm && gm.closeTextEdit && this.inputTaskUuid) {
            gm.closeTextEdit(this.inputTaskUuid);
        }
        this.inputTaskUuid = '';
    },
    methods: {
        async initializeShell() {
            if (!Shell) {
                this.showStatus('Shell 不可�?');
                return;
            }
            try {
                await Shell.initialize();
                this.shellReady = true;
            } catch (e) {
                this.shellReady = false;
                this.showStatus('Shell 初始化失�?');
            }
        },
        showStatus(msg: string) {
            this.statusText = msg;
            setTimeout(() => {
                if (this.statusText === msg) {
                    this.statusText = '';
                }
            }, 1800);
        },
        normalizeEntryType(entry: FileEntry): FileEntry {
            if (entry.type === 'directory') {
                return entry;
            }
            if (!entry.path || !entry.name) {
                return entry;
            }
            if (entry.path.indexOf('.') === -1 && entry.size === 0) {
                return { ...entry, type: 'directory' };
            }
            return entry;
        },
        async loadDirectory(path: string) {
            if (!this.shellReady) return;
            this.isLoading = true;
            try {
                const rawEntries = await Shell.listDirectory(path);
                let parsedEntries = Array.isArray(rawEntries) ? rawEntries.map((entry: FileEntry) => this.normalizeEntryType(entry)) : [];
                parsedEntries.sort((a, b) => {
                    const aDir = a.type === 'directory';
                    const bDir = b.type === 'directory';
                    if (aDir !== bDir) {
                        return aDir ? -1 : 1;
                    }
                    return a.name.localeCompare(b.name, 'zh-CN');
                });
                this.entries = parsedEntries;
                this.currentPath = path;
                storage.set(LAST_PATH_KEY, path);
            } catch (e) {
                this.showStatus('目录读取失败');
            } finally {
                this.isLoading = false;
            }
        },
        handleEntryClick(entry: FileEntry) {
            this.actionTarget = entry;
            this.selectedFile = entry;
            this.showActionSheet = true;
        },
        async openEntry(entry: FileEntry) {
            if (entry.type === 'directory') {
                await this.loadDirectory(entry.path);
                return;
            }
            this.selectedFile = entry;
            this.unknownFormatPending = false;

            const ext = getExtension(entry.path);
            if (ext === 'amr') {
                await this.openAmrPreview(entry);
                return;
            }
            if (ARCHIVE_EXTENSIONS.includes(ext)) {
                await this.previewArchive(entry);
                return;
            }
            if (AUDIO_EXTENSIONS.includes(ext)) {
                const track: DownloadedTrack = { name: entry.name, path: entry.path, size: entry.size, sourceType: 'local' };
                const ok = await musicPlayer.play(track);
                if (ok) {
                    $falcon.navTo('fullscreenPlayer', { sourcePage: 'fileManager' });
                } else {
                    this.showStatus('播放失败');
                }
                return;
            }
            if (VIDEO_EXTENSIONS.includes(ext)) {
                await this.openVideoFile(entry.path, entry.name);
                return;
            }
            if (IMAGE_EXTENSIONS.includes(ext)) {
                const url = entry.path.startsWith('/') ? `file://${entry.path}` : entry.path;
                $falcon.navTo('imageViewer', { url, title: entry.name });
                return;
            }
            if (TEXT_EXTENSIONS.includes(ext)) {
                await this.openTextFile(entry.path);
                return;
            }
            this.unknownFormatPending = true;
        },
        async openSelectedEntry() {
            const entry = this.actionTarget;
            this.closeActionSheet();
            if (!entry) return;
            await this.openEntry(entry);
        },
        async openTextFile(path: string) {
            if (!this.shellReady) return;
            const name = path.substring(path.lastIndexOf('/') + 1);
            $falcon.navTo('textEditor', { path, title: name });
        },
        async openVideoFile(path: string, name: string) {
            if (!this.shellReady) return;
            try {
                const info = await Shell.getLocalHttpServerInfo();
                if (!info.running) {
                    await Shell.startLocalHttpServer({
                        rootPath: '/root',
                        host: '0.0.0.0',
                        port: 18080
                    });
                }
                const url = await Shell.getAbsoluteFileUrl(path);
                $falcon.navTo("falcon://8001661999525016/index", {
                    url: url,
                    title: name
                });
            } catch (e) {
                this.showStatus('视频打开失败');
            }
        },
        async forceOpenSelected() {
            if (!this.selectedFile) return;
            this.unknownFormatPending = false;
            await this.openTextFile(this.selectedFile.path);
        },
        closeUnknownModal() {
            this.unknownFormatPending = false;
            this.selectedFile = null;
        },
        async installAmr(path: string) {
            if (!this.shellReady) return;
            try {
                await Shell.exec(`miniapp_cli install '${escapeShell(path)}'`);
                this.showStatus('安装命令已执�?');
            } catch (e) {
                this.showStatus('安装失败');
            }
        },
        async openAmrPreview(entry: FileEntry) {
            if (!this.shellReady) return;
            try {
                const tmpDir = '/tmp/pb_amr_preview';
                await Shell.exec(`rm -rf '${tmpDir}' && mkdir -p '${tmpDir}'`);
                await Shell.exec(`unzip -o '${escapeShell(entry.path)}' manifest.json app_icon.png -d '${tmpDir}' 2>/dev/null`);

                let appId = '';
                let version = '';
                let build = '';
                let iconData = '';

                // Parse manifest
                try {
                    const manifestRaw = await Shell.readFile(`${tmpDir}/manifest.json`);
                    if (manifestRaw) {
                        const json = JSON.parse(manifestRaw);
                        appId = String(json.appid || json.appId || json.id || '');
                        version = String(json.version || '');
                        build = String(json.build || json.buildNumber || '');
                    }
                } catch (_) {}

                // Check icon
                try {
                    const iconExists = await Shell.exec(`test -f '${tmpDir}/app_icon.png' && echo 1`);
                    if (iconExists && iconExists.trim() === '1') {
                        iconData = `file://${tmpDir}/app_icon.png`;
                    }
                } catch (_) {}

                // Cleanup will happen when modal closes (see closeAmrPreview)

                this.amrPreview = {
                    name: entry.name,
                    path: entry.path,
                    size: entry.size,
                    appId,
                    version,
                    build,
                    iconData
                };
            } catch (e) {
                this.showStatus('安装包解析失�?');
            }
        },
        closeAmrPreview() {
            this.amrPreview = null;
            Shell.exec('rm -rf /tmp/pb_amr_preview 2>/dev/null');
        },
        async confirmInstallAmr() {
            if (!this.amrPreview) return;
            const path = this.amrPreview.path;
            this.closeAmrPreview();
            await this.installAmr(path);
        },
        async previewArchive(entry: FileEntry) {
            if (!this.shellReady) return;
            const tempRoot = `/tmp/pb_archive_preview_${Date.now()}`;
            try {
                this.isLoading = true;
                await Shell.exec(`rm -rf '${escapeShell(tempRoot)}' && mkdir -p '${escapeShell(tempRoot)}'`);
                await Shell.exec(`${getArchiveExtractCommand(entry.path, tempRoot)} 2>/tmp/pb_archive_preview.err`);
                this.archivePreviewRoot = tempRoot;
                this.archiveSourcePath = entry.path;
                this.archiveSourceName = entry.name;
                await this.loadDirectory(tempRoot);
                this.showStatus('已解压到临时缓存');
            } catch (e) {
                this.showStatus('压缩包预览失�?');
                try {
                    await Shell.exec(`rm -rf '${escapeShell(tempRoot)}' 2>/dev/null`);
                } catch (_) {}
            } finally {
                this.isLoading = false;
            }
        },
        async exitArchivePreview() {
            const root = this.archivePreviewRoot;
            const source = this.archiveSourcePath;
            this.archivePreviewRoot = '';
            this.archiveSourcePath = '';
            this.archiveSourceName = '';
            if (root) {
                try {
                    await Shell.exec(`rm -rf '${escapeShell(root)}' 2>/dev/null`);
                } catch (_) {}
            }
            await this.loadDirectory(source ? getParentPath(source) : DEFAULT_ROOT);
        },
        chooseExtractDirectory() {
            const entry = this.actionTarget;
            this.closeActionSheet();
            if (!entry) return;
            this.extractArchiveTarget = entry;
            this.showStatus('进入目标目录后点击解压到�?');
        },
        async extractArchiveToCurrentDirectory() {
            const entry = this.extractArchiveTarget;
            if (!entry || !this.shellReady) return;
            const folderName = stripArchiveExtension(entry.name);
            const destPath = `${this.currentPath}/${folderName}`.replace(/\/\//g, '/');
            try {
                this.isLoading = true;
                await Shell.exec(`${getArchiveExtractCommand(entry.path, destPath)} 2>/tmp/pb_archive_extract.err`);
                this.extractArchiveTarget = null;
                this.showStatus('解压完成');
                await this.loadDirectory(this.currentPath);
            } catch (e) {
                this.showStatus('解压失败');
            } finally {
                this.isLoading = false;
            }
        },
        cancelExtractArchive() {
            this.extractArchiveTarget = null;
        },
        
        openActions(entry: FileEntry) {
            this.actionTarget = entry;
            this.selectedFile = entry;
            this.showActionSheet = true;
        },
        closeActionSheet() {
            this.showActionSheet = false;
            this.actionTarget = null;
        },
        
        async doDelete() {
            const entry = this.actionTarget;
            this.closeActionSheet();
            if (!entry) return;
            this.deleteTarget = entry;
            this.showDeleteConfirm = true;
        },
        closeDeleteConfirm() {
            this.showDeleteConfirm = false;
            this.deleteTarget = null;
        },
        async confirmDeleteNow() {
            const entry = this.deleteTarget;
            this.closeDeleteConfirm();
            if (!entry || !this.shellReady) return;

            try {
                await Shell.exec(`rm -rf '${escapeShell(entry.path)}'`);
                this.showStatus('已删�?');
                await this.loadDirectory(this.currentPath);
            } catch (e) {
                this.showStatus('删除失败');
            }
        },
        doCopy() {
            const entry = this.actionTarget;
            this.closeActionSheet();
            if (!entry) return;
            this.clipboard = { action: 'copy', sourceEntry: entry };
            this.showStatus('已复制，请进入目标文件夹后粘�?');
        },
        doMove() {
            const entry = this.actionTarget;
            this.closeActionSheet();
            if (!entry) return;
            this.clipboard = { action: 'move', sourceEntry: entry };
            this.showStatus('已剪切，请进入目标文件夹后粘�?');
        },
        async pasteClipboard() {
            if (!this.clipboard) return;
            const targetPath = `${this.currentPath}/${this.clipboard.sourceEntry.name}`.replace(/\/\//g, '/');
            const sourcePath = this.clipboard.sourceEntry.path;
            
            try {
                if (this.clipboard.action === 'copy') {
                    await Shell.exec(`cp -r '${escapeShell(sourcePath)}' '${escapeShell(targetPath)}'`);
                    this.showStatus('粘贴成功');
                } else if (this.clipboard.action === 'move') {
                    await Shell.exec(`mv '${escapeShell(sourcePath)}' '${escapeShell(targetPath)}'`);
                    this.showStatus('移动成功');
                    this.clipboard = null;
                }
                await this.loadDirectory(this.currentPath);
            } catch (e) {
                this.showStatus('操作失败');
            }
        },
        cancelClipboard() {
            this.clipboard = null;
        },
        
        doRename() {
            const entry = this.actionTarget;
            this.closeActionSheet();
            if (!entry) return;
            
            const gm = getGlobalModule();
            if (!gm || !gm.startTextEdit) {
                this.showStatus('系统键盘不可�?');
                return;
            }
            this.renameTarget = entry;
            this.inputTaskUuid = gm.startTextEdit(JSON.stringify({
                text: entry.name,
                placeholder: '输入新名�?',
                placeholderColor: '#878A99',
                autofocus: true,
                maxlength: 100,
                showCursor: true,
                cursorColor: '#3EA6FF',
                cursorSize: 3,
                confirmButtonDisabledOnTextEmpty: true,
                inputType: 'All',
                multiLinesEditVisible: false,
                capsLockSwitchOn: false,
                enterButtonText: '确定'
            }));
        },
        onEditFinished() {
            const gm = getGlobalModule();
            this.editFinished = async (uuid: string, jsonData: string) => {
                if (uuid !== this.inputTaskUuid) {
                    return;
                }
                try {
                    const result = JSON.parse(jsonData);
                    if (result.editConfirmed && result.text) {
                        const newName = result.text.trim();
                        const target = this.renameTarget;
                        if (!target) {
                            this.showStatus('未找到重命名目标');
                        } else if (!newName) {
                            this.showStatus('名称不能为空');
                        } else if (newName.includes('/')) {
                            this.showStatus('名称不能包含 /');
                        } else if (newName === target.name) {
                            this.showStatus('名称未变�?');
                        } else {
                            const newPath = `${getParentPath(target.path)}/${newName}`.replace(/\/\//g, '/');
                            await Shell.exec(`mv '${escapeShell(target.path)}' '${escapeShell(newPath)}'`);
                            this.showStatus('重命名成�?');
                            await this.loadDirectory(this.currentPath);
                        }
                    }
                } catch (e) {
                    this.showStatus('操作失败');
                }
                this.inputTaskUuid = '';
                this.renameTarget = null;
                this.actionTarget = null;
            };
            if (gm && gm.textEditFinished) {
                gm.textEditFinished.on(this.editFinished);
            }
        },

        async goParent() {
            if (this.currentPath === '/') {
                return;
            }
            const normalized = this.currentPath.replace(/\/+$/, '');
            const index = normalized.lastIndexOf('/');
            const parent = index <= 0 ? '/' : normalized.substring(0, index);
            await this.loadDirectory(parent);
        },
        formatSize(size: number): string {
            return formatFileSize(size || 0);
        },
        isImageFile(entry: FileEntry): boolean {
            return entry.type === 'file' && IMAGE_EXTENSIONS.includes(getExtension(entry.path));
        },
        isAppFile(entry: FileEntry): boolean {
            return entry.type === 'file' && APP_EXTENSIONS.includes(getExtension(entry.path));
        },
        isAudioFile(entry: FileEntry): boolean {
            return entry.type === 'file' && AUDIO_EXTENSIONS.includes(getExtension(entry.path));
        },
        isVideoFile(entry: FileEntry): boolean {
            return entry.type === 'file' && VIDEO_EXTENSIONS.includes(getExtension(entry.path));
        },
        isArchiveFile(entry: FileEntry): boolean {
            return entry.type === 'file' && ARCHIVE_EXTENSIONS.includes(getExtension(entry.path));
        },
        isCodeFile(entry: FileEntry): boolean {
            return entry.type === 'file' && CODE_EXTENSIONS.includes(getExtension(entry.path));
        },
        isTextFile(entry: FileEntry): boolean {
            return entry.type === 'file' && TEXT_EXTENSIONS.includes(getExtension(entry.path));
        },
        isFile(entry: FileEntry): boolean {
            return entry.type === 'file';
        },
        isDirectory(entry: FileEntry): boolean {
            return entry.type === 'directory';
        },
        async loadBookmarks() {
            try {
                const saved = await storage.get(BOOKMARKS_KEY);
                this.bookmarks = Array.isArray(saved) ? saved : [];
            } catch (_) {
                this.bookmarks = [];
            }
        },
        async saveBookmarks() {
            try {
                await storage.set(BOOKMARKS_KEY, this.bookmarks);
            } catch (_) {}
        },
        toggleBookmarks() {
            this.showBookmarks = !this.showBookmarks;
        },
        async addBookmark() {
            const path = this.currentPath;
            if (this.bookmarks.some((b: { path: string }) => b.path === path)) {
                this.showStatus('已收藏过该目�?');
                return;
            }
            const name = path === '/' ? 'Root' : path.substring(path.lastIndexOf('/') + 1) || path;
            this.bookmarks.push({ name, path });
            await this.saveBookmarks();
            this.showStatus('已收�? ' + name);
        },
        async removeBookmark(path: string) {
            this.bookmarks = this.bookmarks.filter((b: { path: string }) => b.path !== path);
            await this.saveBookmarks();
        },
        async goToBookmark(bookmark: { name: string; path: string }) {
            this.showBookmarks = false;
            await this.loadDirectory(bookmark.path);
        },
        closePage() {
            $falcon.back();
        }
    }
});

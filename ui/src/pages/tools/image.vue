<template>
  <div class="page">
    <div class="image-stage" @click="toggleControls">
      <image v-if="displayPath" class="preview-image" :src="displayUrl" resize="contain" @load="onImageLoad" @error="onImageError"></image>
      <div v-else class="loading-area">
        <text class="loading-title">{{ errorMessage ? '无法打开图片' : '正在准备图片' }}</text>
        <text class="loading-detail">{{ errorMessage || statusText }}</text>
      </div>
    </div>

    <div v-if="showControls" class="top-bar">
      <div class="icon-btn" @click="goBack"><image class="back-icon" :src="backIcon" resize="contain"></image></div>
      <text class="title">{{ imageTitle }}</text>
      <text class="status">{{ statusText }}</text>
    </div>

    <div v-if="showControls" class="bottom-bar">
      <div :class="['command-btn', usingOriginal ? 'command-active' : '']" @click="showOriginal">
        <text :class="['command-text', usingOriginal ? 'command-text-active' : '']">原图</text>
      </div>
      <div :class="['command-btn', !usingOriginal ? 'command-active' : '']" @click="showFastPreview">
        <text :class="['command-text', !usingOriginal ? 'command-text-active' : '']">快速预览</text>
      </div>
      <div class="command-btn" @click="preparePreview(true)"><text class="command-text">刷新缓存</text></div>
    </div>
  </div>
</template>

<script>
import { extensionOf, isDirectImageFile } from '../../res/mediaFormats.js';

const CACHE_DIR = '/userdisk/loli/cache/image_preview_v1';

export default {
  PAGE_KEY: 'tools_image',
  data() {
    return {
      shell: null,
      sourcePath: '',
      displayPath: '',
      cachePath: '',
      statusPath: '',
      imageTitle: '',
      statusText: '',
      errorMessage: '',
      showControls: true,
      usingOriginal: false,
      canAutoShowOriginal: false,
      pollTimer: null,
      pollStartedAt: 0,
      pollBusy: false,
      pollToken: 0,
      backIcon: require('../../res/video/back.png'),
    };
  },
  computed: {
    displayUrl() {
      return this.displayPath ? 'file://' + this.displayPath : '';
    },
  },
  mounted() {
    try {
      const modules = require('bridge');
      this.shell = modules && modules.Shell ? modules.Shell : null;
      if (modules && modules.__pageContext) modules.__pageContext.setPageId('tools_image');
    } catch (e) {}
    this.sourcePath = this.getSourcePath();
    this.imageTitle = this.getTitle();
    this.preparePreview(false);
  },
  beforeDestroy() {
    this.stopPolling();
  },
  methods: {
    getSourcePath() {
      if (this.$page && this.$page.loadOptions && this.$page.loadOptions.path) return String(this.$page.loadOptions.path);
      if (this.$route && this.$route.query && this.$route.query.path) return decodeURIComponent(this.$route.query.path);
      return '';
    },
    getTitle() {
      const options = this.$page && this.$page.loadOptions;
      if (options && options.title) return String(options.title);
      const parts = String(this.sourcePath || '').split('/');
      return parts[parts.length - 1] || '图片';
    },
    shellQuote(value) {
      return '"' + String(value || '').replace(/["\\$`]/g, '\\$&') + '"';
    },
    shellOutput(result) {
      if (result && typeof result === 'object' && result.output !== undefined) return String(result.output || '');
      return result === undefined || result === null ? '' : String(result);
    },
    async runShellCommand(command) {
      if (!this.shell || !this.shell.exec) throw new Error('Shell not ready');
      if (typeof this.shell.execAsync === 'function') return this.shellOutput(await this.shell.execAsync(command));
      return this.shellOutput(this.shell.exec(command));
    },
    hashPath(value) {
      let hash = 2166136261;
      const text = String(value || '');
      for (let i = 0; i < text.length; i++) {
        hash ^= text.charCodeAt(i);
        hash = (hash + ((hash << 1) + (hash << 4) + (hash << 7) + (hash << 8) + (hash << 24))) >>> 0;
      }
      return ('00000000' + hash.toString(16)).slice(-8);
    },
    preparePreview(force) {
      this.stopPolling();
      const pollToken = this.pollToken;
      this.displayPath = '';
      this.errorMessage = '';
      this.usingOriginal = false;
      this.canAutoShowOriginal = false;
      if (!this.sourcePath || this.sourcePath.charAt(0) !== '/') {
        this.errorMessage = '图片路径无效';
        return;
      }

      const direct = isDirectImageFile(this.sourcePath);
      const extension = extensionOf(this.sourcePath);
      const safeDirect = direct && extension === '.svg';
      this.canAutoShowOriginal = safeDirect;
      if (!force && safeDirect) {
        this.displayPath = this.sourcePath;
        this.usingOriginal = true;
        this.statusText = '原图';
        return;
      }
      if (!this.shell || !this.shell.exec) {
        if (direct) {
          this.displayPath = this.sourcePath;
          this.usingOriginal = true;
          this.statusText = '原图';
        } else {
          this.errorMessage = '当前设备无法转换此图片格式';
        }
        return;
      }

      const key = this.hashPath(this.sourcePath);
      this.cachePath = CACHE_DIR + '/' + key + '.jpg';
      this.statusPath = CACHE_DIR + '/' + key + '.status';
      const tempPath = CACHE_DIR + '/' + key + '.part.jpg';
      const source = this.shellQuote(this.sourcePath);
      const cache = this.shellQuote(this.cachePath);
      const status = this.shellQuote(this.statusPath);
      const temp = this.shellQuote(tempPath);
      const dir = this.shellQuote(CACHE_DIR);
      const forcePrefix = force ? 'rm -f ' + cache + '; ' : '';
      const command = 'mkdir -p ' + dir + '; rm -f ' + status + ' ' + temp + '; ' + forcePrefix +
        '( if [ -s ' + cache + ' ] && [ ' + cache + ' -nt ' + source + ' ]; then echo ok > ' + status +
        '; elif ffmpeg -nostdin -hide_banner -loglevel error -threads 1 -y -i ' + source +
        ' -an -sn -dn -vf "scale=w=1920:h=1080:force_original_aspect_ratio=decrease" -frames:v 1 -threads 1 -q:v 3 ' + temp +
        '; then mv -f ' + temp + ' ' + cache + '; echo ok > ' + status +
        '; else rm -f ' + temp + '; echo fail > ' + status + '; fi ) >/dev/null 2>&1 &';
      try {
        this.shell.exec(command);
        this.statusText = '生成快速预览';
        this.pollStartedAt = Date.now();
        this.pollTimer = setInterval(() => this.pollPreviewStatus(safeDirect, pollToken), 150);
      } catch (e) {
        if (safeDirect) this.showOriginal();
        else this.errorMessage = '图片转换启动失败';
      }
    },
    async pollPreviewStatus(directFallback, pollToken) {
      if (!this.shell || !this.shell.exec || this.pollBusy || pollToken !== this.pollToken) return;
      this.pollBusy = true;
      let state = '';
      try {
        state = (await this.runShellCommand('test -s ' + this.shellQuote(this.statusPath) + ' && cat ' + this.shellQuote(this.statusPath) + ' || true')).trim();
      } catch (e) {
      } finally {
        if (pollToken === this.pollToken) this.pollBusy = false;
      }
      if (pollToken !== this.pollToken) return;
      if (state === 'ok') {
        this.stopPolling();
        this.displayPath = this.cachePath;
        this.usingOriginal = false;
        this.statusText = '快速预览';
      } else if (state === 'fail') {
        this.stopPolling();
        if (directFallback) this.showOriginal();
        else this.errorMessage = '设备解码器不支持此图片';
      } else if (Date.now() - this.pollStartedAt > 20000) {
        this.stopPolling();
        if (directFallback) this.showOriginal();
        else this.errorMessage = '图片预览生成超时';
      }
    },
    stopPolling() {
      if (this.pollTimer) clearInterval(this.pollTimer);
      this.pollTimer = null;
      this.pollBusy = false;
      this.pollToken += 1;
    },
    showOriginal() {
      this.stopPolling();
      this.displayPath = this.sourcePath;
      this.usingOriginal = true;
      this.errorMessage = '';
      this.statusText = '原图';
    },
    async showFastPreview() {
      if (this.cachePath && this.shell && this.shell.exec) {
        try {
          const exists = (await this.runShellCommand('test -s ' + this.shellQuote(this.cachePath) + ' && echo yes || true')).trim();
          if (exists === 'yes') {
            this.displayPath = this.cachePath;
            this.usingOriginal = false;
            this.statusText = '快速预览';
            return;
          }
        } catch (e) {}
      }
      this.preparePreview(false);
    },
    onImageLoad() {
      if (!this.statusText) this.statusText = this.usingOriginal ? '原图' : '快速预览';
    },
    onImageError() {
      if (!this.usingOriginal && this.canAutoShowOriginal) this.showOriginal();
      else this.errorMessage = '图片加载失败';
    },
    toggleControls() {
      this.showControls = !this.showControls;
    },
    goBack() {
      if (this.$page && this.$page.finish) this.$page.finish();
      else if (this.$router) this.$router.back();
    },
  },
};
</script>

<style scoped>
.page { position: absolute; top: 0; left: 0; right: 0; bottom: 0; background-color: #050507; }
.image-stage { position: absolute; top: 0; left: 0; right: 0; bottom: 0; justify-content: center; align-items: center; }
.preview-image { width: 100%; height: 100%; }
.loading-area { flex: 1; justify-content: center; align-items: center; padding-left: 80px; padding-right: 80px; }
.loading-title { color: #FFFFFF; font-size: 18px; font-weight: bold; }
.loading-detail { color: #8E8E93; font-size: 12px; margin-top: 10px; text-align: center; lines: 3; }
.top-bar { position: absolute; top: 0; left: 0; right: 0; height: 54px; flex-direction: row; align-items: center; padding-left: 8px; padding-right: 14px; background-color: rgba(0,0,0,0.78); }
.icon-btn { width: 48px; height: 48px; justify-content: center; align-items: center; }
.back-icon { width: 18px; height: 18px; }
.title { flex: 1; color: #FFFFFF; font-size: 14px; font-weight: bold; lines: 1; text-overflow: ellipsis; }
.status { color: #1ECE9B; font-size: 11px; margin-left: 12px; }
.bottom-bar { position: absolute; left: 0; right: 0; bottom: 0; height: 58px; flex-direction: row; justify-content: center; align-items: center; background-color: rgba(0,0,0,0.78); }
.command-btn { min-width: 112px; height: 42px; margin-left: 5px; margin-right: 5px; justify-content: center; align-items: center; border-radius: 6px; background-color: #1C1C22; }
.command-active { background-color: rgba(30,206,155,0.18); border-width: 1px; border-color: rgba(30,206,155,0.5); }
.command-text { color: #EBEBF5; font-size: 12px; font-weight: bold; }
.command-text-active { color: #1ECE9B; }
</style>

<template>
  <div class="page">
    <div class="left-panel">
      <div class="header-row">
        <div class="back-btn" @click="goBack">
          <text class="back-txt">[返]</text>
        </div>
        <text class="page-title">语音录制</text>
        <text class="status-text" :style="{ color: statusColor }">{{ statusText }}</text>
        <text class="time-text" v-if="recordingTime > 0">{{ formatTime(recordingTime) }}</text>
      </div>

      <div class="btn-row">
        <div
          :class="isRecording ? 'action-btn rec-btn-recording' : 'action-btn rec-btn'"
          @click="toggleRecord"
        >
          <text class="btn-text">{{ isRecording ? '[停] 停止录音' : '[录] 开始录音' }}</text>
        </div>
        <div
          :class="uploading ? 'action-btn upload-btn-disabled' : 'action-btn upload-btn'"
          @click="uploadFile"
        >
          <text class="btn-text">{{ uploading ? '识别中..' : '[上传] 识别' }}</text>
        </div>
      </div>

      <div class="path-row" v-if="savedPath">
        <text class="path-text">{{ savedPath }}</text>
      </div>
    </div>

    <div class="right-panel">
      <div class="result-area" v-if="transcriptResult || errorMsg">
        <text class="result-text" v-if="transcriptResult">{{ transcriptResult }}</text>
        <text class="error-text" v-if="errorMsg">{{ errorMsg }}</text>
      </div>

      <div class="log-area">
        <div class="log-header">
          <text class="log-title">日志</text>
          <div class="clear-btn" @click="logs = []">
            <text class="clear-text">清除</text>
          </div>
        </div>
        <scroller class="log-scroll">
          <text class="log-line" v-for="(log, index) in logs" :key="index">{{ log }}</text>
        </scroller>
      </div>
    </div>
  </div>
</template>

<script>
import { DEFAULT_API_BASE, loadApiBase } from '../../utils/api-config.js';

/**
 * voice.vue — 使用 C++ bridge.Video.startRecord / stopRecord 录音
 * C++ 层已处理设备自动检测（hw:0,1 或 arecord -l 自动找）
 */
export default {
  data() {
    return {
      player: null,
      shell: null,
      Dbase: null,
      isRecording: false,
      savedPath: '',
      recordingTime: 0,
      uploading: false,
      transcriptResult: '',
      errorMsg: '',
      logs: [],
      recordTimer: null,
      recordStartTime: 0,
      apiBase: DEFAULT_API_BASE,
    };
  },

  computed: {
    statusText() {
      if (this.uploading) return '识别中';
      if (this.isRecording) return '● REC';
      if (this.savedPath) return '已录制';
      return '就绪';
    },
    statusColor() {
      if (this.uploading) return '#FF9900';
      if (this.isRecording) return '#FF3333';
      if (this.savedPath) return '#33CC66';
      return '#888888';
    }
  },

  mounted() {
    this.initModules();
  },

  beforeDestroy() {
    this.cleanup();
  },

  methods: {
    onShow() {
      this.applyApiBaseConfig();
    },

    applyApiBaseConfig() {
      this.apiBase = loadApiBase(this.Dbase);
    },

    addLog(msg) {
      var now = new Date();
      var ts = (now.getHours() < 10 ? '0' : '') + now.getHours() + ':' +
               (now.getMinutes() < 10 ? '0' : '') + now.getMinutes() + ':' +
               (now.getSeconds() < 10 ? '0' : '') + now.getSeconds();
      this.logs.unshift('[' + ts + '] ' + msg);
      if (this.logs.length > 40) this.logs.pop();
    },

    initModules() {
      var M = null;
      try { M = require('bridge'); } catch (e) {}
      if (!M && typeof bridge !== 'undefined') M = bridge;
      if (!M) { this.addLog('[X] bridge 不可用'); return; }

      if (M.Video) {
        this.player = M.Video;
        this.addLog('[OK] Video OK (startRecord 可用)');
      } else {
        this.addLog('[X] 无 Video 模块');
      }
      if (M.Shell && M.Shell.exec) {
        this.shell = M.Shell;
        this.addLog('[OK] Shell OK');
      }
      this.Dbase = M.Datas || M.Dbase || null;
      this.applyApiBaseConfig();
    },

    toggleRecord() {
      if (this.isRecording) this.stopRecord();
      else this.startRecord();
    },

    startRecord() {
      if (!this.player) { this.errorMsg = 'Video 模块不可用'; return; }
      this.errorMsg = '';
      this.transcriptResult = '';
      this.savedPath = '';

      var timestamp = Date.now();
      var filePath = '/userdisk/Favorite/rec_' + timestamp + '.wav';

      this.addLog('调用 startRecord...');
      var success = false;
      try {
        // C++ 自动探测录音设备（hw:0,1 或 arecord -l 找），采样率 16000
        success = this.player.startRecord(filePath, 16000);
      } catch(e) {
        this.addLog('[X] startRecord 异常: ' + String(e));
      }
      this.addLog('startRecord 返回: ' + success);

      if (success) {
        this.isRecording = true;
        this.savedPath = filePath;
        this.recordStartTime = Date.now();
        this.recordingTime = 0;
        this.startRecordTimer();
        this.addLog('[OK] 录音中...');
      } else {
        this.errorMsg = '录音启动失败';
      }
    },

    stopRecord() {
      if (!this.player) return;
      this.stopRecordTimer();
      this.addLog('调用 stopRecord...');
      var path = '';
      try { path = this.player.stopRecord(); } catch(e) {
        this.addLog('[X] stopRecord 异常: ' + String(e));
      }
      this.isRecording = false;
      this.addLog('stopRecord 返回: ' + path);
      if (path && path.length > 0) {
        this.savedPath = path;
        this.addLog('[OK] 已保存 ' + this.formatTime(this.recordingTime));
      } else {
        this.addLog('[!] 使用原路径');
      }
    },

    uploadFile() {
      if (!this.savedPath || this.uploading) return;
      if (!this.shell) { this.errorMsg = '需要 Shell 模块上传'; return; }
      var self = this;
      // 等待文件写入完成
      setTimeout(function() { self._doUpload(); }, 800);
    },

    _doUpload() {
      var self = this;
      self.uploading = true;
      self.errorMsg = '';
      self.transcriptResult = '';

      var url = self.apiBase + '/voice/v2t';
      var resultFile = '/tmp/voice_result_' + Date.now() + '.json';

      var cmd = 'curl -s -X POST "' + url + '"' +
                ' -F "file=@' + self.savedPath + '"' +
                ' --connect-timeout 15 --max-time 60' +
                ' -o ' + resultFile + ' & echo $!';

      self.addLog('上传中...');
      var curlPidStr = '';
      try {
        var r = self.shell.exec(cmd);
        curlPidStr = ((r && typeof r === 'object' ? r.output : r) || '').trim();
      } catch(e) { self.uploading = false; self.errorMsg = 'curl 启动失败'; return; }

      if (!curlPidStr || isNaN(parseInt(curlPidStr))) {
        self.uploading = false; self.errorMsg = 'curl 启动失败'; return;
      }

      var pollCount = 0;
      var pollTimer = setInterval(function() {
        pollCount++;
        var checkRes = self.shell.exec('kill -0 ' + curlPidStr + ' 2>&1');
        var checkStr = (checkRes && typeof checkRes === 'object' ? checkRes.output : checkRes) || '';
        var done = checkStr.indexOf('No such process') >= 0 || checkStr.indexOf('not found') >= 0;

        if (done || pollCount >= 60) {
          clearInterval(pollTimer);
          var catRes = self.shell.exec('cat ' + resultFile + ' 2>/dev/null');
          var result = (catRes && typeof catRes === 'object' ? catRes.output : catRes) || '';
          self.shell.exec('rm -f ' + resultFile);
          self.uploading = false;
          if (pollCount >= 60) {
            self.shell.exec('kill -9 ' + curlPidStr + ' 2>/dev/null');
            self.errorMsg = '识别超时';
            return;
          }
          if (result && result.trim().length > 0) {
            self.addLog('[OK] 响应: ' + result.trim().substring(0, 60));
            try {
              var json = JSON.parse(result.trim());
              self.transcriptResult = (json && typeof json.text === 'string') ? json.text : JSON.stringify(json);
            } catch(e) { self.transcriptResult = result.trim(); }
          } else { self.errorMsg = '识别返回空'; }
        }
      }, 1000);
    },

    startRecordTimer() {
      var self = this;
      if (this.recordTimer) clearInterval(this.recordTimer);
      this.recordTimer = setInterval(function() {
        self.recordingTime = Date.now() - self.recordStartTime;
      }, 200);
    },

    stopRecordTimer() {
      if (this.recordTimer) { clearInterval(this.recordTimer); this.recordTimer = null; }
    },

    formatTime(ms) {
      var s = Math.floor((ms || 0) / 1000);
      var m = Math.floor(s / 60);
      s = s % 60;
      return (m < 10 ? '0' + m : m) + ':' + (s < 10 ? '0' + s : s);
    },

    goBack() {
      this.cleanup();
      try { if (this.$page && this.$page.finish) this.$page.finish(); } catch(e) {}
    },

    cleanup() {
      this.stopRecordTimer();
      if (this.isRecording && this.player) {
        try { this.player.stopRecord(); } catch(e) {}
      }
    }
  }
};
</script>

<style scoped>
.page {
  position: absolute;
  top: 0; left: 0;
  width: 640px; height: 260px;
  background-color: #1a1a2e;
  flex-direction: row;
}
.left-panel {
  width: 340px;
  padding-left: 12px; padding-right: 12px;
  padding-top: 8px; padding-bottom: 8px;
}
.header-row {
  flex-direction: row; align-items: center;
  height: 32px; margin-bottom: 10px;
}
.back-btn {
  width: 36px; height: 32px;
  justify-content: center; align-items: center;
  background-color: #333355; border-radius: 6px;
  margin-right: 6px;
}
.back-txt { color: #aaaaff; font-size: 12px; }
.page-title { color: #ffffff; font-size: 15px; margin-right: 8px; }
.status-text { font-size: 13px; margin-right: 8px; }
.time-text { color: #FF6699; font-size: 13px; }
.btn-row {
  flex-direction: row; align-items: center;
  height: 44px; margin-bottom: 8px;
}
.action-btn {
  flex: 1; height: 40px; border-radius: 20px;
  justify-content: center; align-items: center;
  margin-right: 8px;
}
.rec-btn { background-color: #FF6699; }
.rec-btn-recording { background-color: #FF3333; }
.upload-btn { background-color: #3366FF; }
.upload-btn-disabled { background-color: #333355; }
.btn-text { color: #ffffff; font-size: 13px; }
.path-row { height: 20px; }
.path-text { color: #666666; font-size: 10px; lines: 1; text-overflow: ellipsis; }
.right-panel {
  flex: 1; padding-top: 8px; padding-right: 12px; padding-bottom: 8px;
  border-left-width: 1px; border-left-color: #333355;
}
.result-area {
  padding: 8px; margin-left: 10px; margin-bottom: 6px;
  background-color: #1a3344; border-radius: 8px; max-height: 90px;
}
.result-text { color: #33cc99; font-size: 13px; line-height: 20px; }
.error-text { color: #FF5555; font-size: 13px; }
.log-area { flex: 1; margin-left: 10px; }
.log-header {
  flex-direction: row; justify-content: space-between;
  align-items: center; height: 24px; margin-bottom: 4px;
}
.log-title { color: #888888; font-size: 12px; }
.clear-btn {
  padding-left: 8px; padding-right: 8px;
  height: 24px; justify-content: center; align-items: center;
}
.clear-text { color: #FF6699; font-size: 11px; }
.log-scroll { flex: 1; }
.log-line { color: #666666; font-size: 10px; line-height: 15px; }
</style>

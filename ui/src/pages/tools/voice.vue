<template>
  <div class="page">
    <div class="left-panel">
      <div class="header-row">
        <div class="back-btn" @click="goBack">
          <image class="back-icon" :src="backIcon" resize="contain" />
        </div>
        <text class="page-title">录音测试</text>
        <text class="status-text" :style="{ color: statusColor }">{{ statusText }}</text>
        <text class="time-text" v-if="recordingTime > 0">{{ formatTime(recordingTime) }}</text>
      </div>

      <div class="btn-row">
        <div
          class="action-btn rec-btn"
          :class="{ recording: isRecording }"
          @click="toggleRecord"
        >
          <text class="btn-text">{{ isRecording ? '⏹ 停止录音' : '⏺ 开始录音' }}</text>
        </div>
        <div
          class="action-btn upload-btn"
          :class="{ disabled: !savedPath || uploading }"
          @click="uploadFile"
        >
          <text class="btn-text">{{ uploading ? '识别中..' : '📤 上传识别' }}</text>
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
        <div class="log-scroll">
          <text class="log-line" v-for="(log, index) in logs" :key="index">{{ log }}</text>
        </div>
      </div>
    </div>
  </div>
</template>

<script>
import { DEFAULT_API_BASE, loadApiBase } from '../../utils/api-config.js';

export default {
  data() {
    return {
      player: null,
      shell: null,
      isRecording: false,
      savedPath: '',
      recordingTime: 0,
      uploading: false,
      transcriptResult: '',
      errorMsg: '',
      logs: [],
      recordTimer: null,
      recordStartTime: 0,
      Dbase: null,
      apiBase: DEFAULT_API_BASE,
      backIcon: require('./src/res/video/back.png'),
      $page: {}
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
    addLog(msg) {
      var now = new Date();
      var ts = (now.getHours() < 10 ? '0' : '') + now.getHours() + ':' +
               (now.getMinutes() < 10 ? '0' : '') + now.getMinutes() + ':' +
               (now.getSeconds() < 10 ? '0' : '') + now.getSeconds();
      this.logs.unshift('[' + ts + '] ' + msg);
      if (this.logs.length > 30) this.logs.pop();
    },

    initModules() {
      var M = null;
      if (typeof bridge !== 'undefined') {
        M = bridge;
      } else {
        try { M = require('bridge'); } catch (e) {}
      }

      if (!M) {
        this.addLog('❌ bridge 不可用');
        return;
      }

      var keys = Object.keys(M);
      this.addLog('bridge: ' + keys.join(', '));

      if (M.Video) {
        this.player = M.Video;
        this.addLog('✅ Video OK');
      } else {
        this.addLog('❌ 无 Video 模块');
      }

      if (M.Shell && M.Shell.exec) {
        this.shell = M.Shell;
        this.addLog('✅ Shell OK');
      } else {
        this.addLog('⚠ 无 Shell');
      }

      this.Dbase = M.Datas || M.Dbase || null;
      this.apiBase = loadApiBase(this.Dbase);
    },

    toggleRecord() {
      if (this.isRecording) {
        this.stopRecord();
      } else {
        this.startRecord();
      }
    },

    startRecord() {
      if (!this.player) {
        this.errorMsg = 'Video 模块不可用';
        return;
      }

      this.errorMsg = '';
      this.transcriptResult = '';
      this.savedPath = '';

      var timestamp = Date.now();
      var filePath = '/userdisk/Favorite/rec_' + timestamp + '.wav';

      this.addLog('调用 player.startRecord...');

      var success = false;
      try {
        success = this.player.startRecord(filePath, 44100);
      } catch(e) {
        this.addLog('❌ startRecord 异常: ' + e.message);
      }

      this.addLog('startRecord 返回: ' + success);

      if (success) {
        this.isRecording = true;
        this.savedPath = filePath;
        this.recordStartTime = Date.now();
        this.recordingTime = 0;
        this.startRecordTimer();
        this.addLog('✅ 录音中...');
      } else {
        this.errorMsg = '录音启动失败';
        this.addLog('❌ 录音启动失败');
      }
    },

    stopRecord() {
      if (!this.player) return;

      this.stopRecordTimer();
      this.addLog('调用 player.stopRecord...');

      var path = '';
      try {
        path = this.player.stopRecord();
      } catch(e) {
        this.addLog('❌ stopRecord 异常: ' + e.message);
      }

      this.isRecording = false;
      this.addLog('stopRecord 返回: ' + path);

      if (path && path.length > 0) {
        this.savedPath = path;
        this.addLog('✅ 已保存 ' + this.formatTime(this.recordingTime));
      } else {
        this.addLog('⚠ stopRecord 返回空，使用原路径');
      }
    },

    uploadFile() {
      if (!this.savedPath || this.uploading) return;
      if (!this.shell) {
        this.errorMsg = '需要 Shell 模块上传';
        return;
      }

      this.uploading = true;
      this.errorMsg = '';
      this.transcriptResult = '';

      var url = this.apiBase + '/voice/v2t';
      var resultFile = '/tmp/voice_result_' + Date.now() + '.json';
      var savedPath = this.savedPath;

      // curl 后台执行，不阻塞
      var cmd = 'curl -s -X POST "' + url + '"' +
                ' -F "file=@' + savedPath + '"' +
                ' --connect-timeout 15 --max-time 60' +
                ' -o ' + resultFile + ' & echo $!';

      this.addLog('上传中...');

      var curlResult = this.shell.exec(cmd);
      var curlPidStr = '';
      if (curlResult && typeof curlResult === 'object' && typeof curlResult.output === 'string') {
        curlPidStr = curlResult.output.trim();
      } else {
        curlPidStr = curlResult ? String(curlResult).trim() : '';
      }

      if (!curlPidStr || isNaN(parseInt(curlPidStr))) {
        this.uploading = false;
        this.errorMsg = 'curl 启动失败';
        return;
      }

      var self = this;
      var pollCount = 0;

      var pollTimer = setInterval(function() {
        pollCount++;

        // 检查 curl 是否还在运行
        var checkRes = self.shell.exec('kill -0 ' + curlPidStr + ' 2>&1');
        var checkStr = '';
        if (checkRes && typeof checkRes === 'object') checkStr = checkRes.output || '';
        else checkStr = checkRes ? String(checkRes) : '';

        var done = (checkStr.indexOf('No such process') >= 0 || checkStr.indexOf('not found') >= 0);

        if (done || pollCount >= 60) {
          clearInterval(pollTimer);

          // 读取结果
          var catRes = self.shell.exec('cat ' + resultFile + ' 2>/dev/null');
          var result = '';
          if (catRes && typeof catRes === 'object') result = catRes.output || '';
          else result = catRes ? String(catRes) : '';

          // 清理
          self.shell.exec('rm -f ' + resultFile);

          self.uploading = false;

          if (pollCount >= 60) {
            self.shell.exec('kill -9 ' + curlPidStr + ' 2>/dev/null');
            self.errorMsg = '识别超时';
            return;
          }

          if (result && result.trim().length > 0) {
            self.addLog('✅ 响应: ' + result.trim().substring(0, 100));
            try {
              var json = JSON.parse(result.trim());
              if (json && typeof json.text === 'string' && json.text.length > 0) {
                self.transcriptResult = json.text;
              } else {
                self.transcriptResult = JSON.stringify(json);
              }
            } catch(e) {
              self.transcriptResult = result.trim();
            }
          } else {
            self.errorMsg = '识别返回空';
          }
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
      if (this.recordTimer) {
        clearInterval(this.recordTimer);
        this.recordTimer = null;
      }
    },

    formatTime(ms) {
      var s = Math.floor((ms || 0) / 1000);
      var m = Math.floor(s / 60);
      s = s % 60;
      return (m < 10 ? '0' + m : m) + ':' + (s < 10 ? '0' + s : s);
    },

    goBack() {
      this.cleanup();
      if (this.$page && this.$page.finish) {
        this.$page.finish();
      } else if (this.$router) {
        this.$router.back();
      }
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
  top: 0; left: 0; right: 0; bottom: 0;
  background-color: #1a1a2e;
  flex-direction: row;
}

.left-panel {
  width: 440px;
  padding-left: 12px; padding-right: 12px;
  padding-top: 8px; padding-bottom: 8px;
}

.header-row {
  flex-direction: row; align-items: center;
  height: 32px; margin-bottom: 10px;
}

.back-btn {
  width: 32px; height: 32px;
  justify-content: center; align-items: center;
}

.back-icon { width: 16px; height: 16px; }

.page-title {
  color: #ffffff; font-size: 16px;
  margin-left: 6px; margin-right: 10px;
}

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

.btn-text { color: #ffffff; font-size: 14px; }

.path-row { height: 20px; }
.path-text { color: #666666; font-size: 10px; lines: 1; text-overflow: ellipsis; }

.right-panel {
  flex: 1; padding-top: 8px; padding-right: 12px; padding-bottom: 8px;
  border-left-width: 1px; border-left-color: #333355;
}

.result-area {
  padding: 8px; margin-left: 10px; margin-bottom: 6px;
  background-color: rgba(51, 204, 102, 0.08);
  border-radius: 8px; border-width: 1px;
  border-color: rgba(51, 204, 102, 0.2);
  max-height: 100px;
}

.result-text { color: #ffffff; font-size: 13px; line-height: 20px; }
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
.log-scroll { flex: 1; overflow: hidden; }
.log-line { color: #666666; font-size: 10px; line-height: 15px; }
</style>

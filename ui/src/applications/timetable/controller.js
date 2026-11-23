
import { openKeyboard } from '../legacy/original/res/base.js';
import { aiAssisOneShot } from '../legacy/original/res/other.js';
import {
  TT_DB_KEY, TT_DEFAULT_PERIODS, TT_DAY_NAMES,
  ttNormalize, ttMinutes, ttFmtTime, ttSubjectColor, ttComputeStatus, ttParseAiJson
} from '../legacy/original/res/timetable.js';

export default {
  data() {
    return {
      TT_DAY_NAMES: TT_DAY_NAMES,
      data: { days: 5, periods: TT_DEFAULT_PERIODS.slice(), grid: [] },
      todayIdx: 0,
      currentPeriodIdx: -1,
      status: { weekend: false, ongoing: null, next: null },
      showClearModal: false,
      toastText: '',
      // Ai 拍照识别
      aiPanel: false,
      aiImages: [],
      aiBusy: false,
      aiStatus: '',
      aiResult: null,
      showApplyModal: false,
      Fetch: null,
      Dbase: null,
      shell: null
    };
  },
  computed: {
    todayLabel() {
      var now = new Date();
      return (now.getMonth() + 1) + '月' + now.getDate() + '日 ' + TT_DAY_NAMES[this.todayIdx] + (this.status.weekend ? ' · 周末' : '');
    },
    gridWidth() {
      // 节次列 110 + 每天 128；7 天 1008 交给横向滚动（scroller 外层竖向，内层整体宽）
      return 110 + this.data.days * 128;
    },
    hasAnyCourse() {
      for (var i = 0; i < this.data.grid.length; i++) {
        var row = this.data.grid[i] || [];
        for (var j = 0; j < row.length; j++) {
          if (row[j]) return true;
        }
      }
      return false;
    }
  },
  mounted() {
    this.initBridge();
    this.load();
    this.refreshClock();
    var self = this;
    this._tick = setInterval(function () { self.refreshClock(); }, 30000);
  },
  beforeDestroy() {
    if (this._tick) clearInterval(this._tick);
    this.offGalleryHandler();
  },
  onShow() {
    this.refreshClock();
  },
  methods: {
    ttSubjectColor: ttSubjectColor,
    ttFmtTime: ttFmtTime,

    // ========== bridge（Fetch/Dbase/Shell，参照 assis.vue initBridge） ==========
    initBridge() {
      try {
        var M = null;
        try { M = globalThis.__frameLabAppsBridge; } catch (e) {}
        if (!M && typeof bridge !== 'undefined') M = bridge;
        if (M) {
          var actualM = M.default ? M.default : M;
          if (actualM.Fetch || M.Fetch) this.Fetch = actualM.Fetch || M.Fetch;
          // 存储句柄必须挂 $Dbase（load/save/doClear 都读它，对齐 RecordPanel/MemoPanel）；
          // 之前只赋了 this.Dbase，导致所有保存静默 no-op——识别结果填入后从不落盘
          this.$Dbase = actualM.Datas || actualM.Dbase || M.Datas || M.Dbase || actualM;
          this.Dbase = this.$Dbase;
          if (actualM.Shell || M.Shell) this.shell = actualM.Shell || M.Shell;
        }
      } catch (e) {}
    },

    // ========== Ai 拍照识别（多图合并一张课表） ==========
    openAiPanel() {
      this.aiPanel = true;
      this.aiStatus = this.aiImages.length ? '' : '先从相册选入课程表照片';
    },

    closeAiPanel() {
      if (this.aiBusy) { this.toast('识别中，稍等'); return; }
      this.aiPanel = false;
      this.aiStatus = '';
      this.offGalleryHandler();
    },

    offGalleryHandler() {
      if (this._galHandler) {
        try { $falcon.off('tools_gallery', this._galHandler); } catch (e) {}
        this._galHandler = null;
      }
    },

    pickFromGallery() {
      if (this.aiBusy) return;
      if (typeof $falcon === 'undefined') { this.toast('环境不支持'); return; }
      var self = this;
      // 处理器常驻注册：一次 navTo 选一张、返回后再点可继续追加（多图）
      if (!this._galHandler) {
        this._galHandler = function (e) {
          var p = '';
          if (typeof e.data === 'string') p = e.data;
          else if (e && e.data && typeof e.data === 'object') p = e.data.path || e.data.file || e.data.url || '';
          if (!p) return;
          self.addAiImage(p);
        };
        try { $falcon.on('tools_gallery', this._galHandler); } catch (e) {}
      }
      try { $falcon.navTo('tools_gallery', { from: 'apps_timetable' }); } catch (e) {}
    },

    addAiImage(localPath) {
      var path = String(localPath || '').replace(/^file:\/\//, '');
      if (!path) return;
      for (var i = 0; i < this.aiImages.length; i++) {
        if (this.aiImages[i].path === path) { this.toast('这张已选过'); return; }
      }
      if (this.aiImages.length >= 6) { this.toast('最多 6 张'); return; }
      this.aiImages.push({ path: path, preview: 'file://' + path });
      this.aiStatus = '已选 ' + this.aiImages.length + ' 张，选完点「开始识别」';
    },

    removeAiImage(i) {
      this.aiImages.splice(i, 1);
      this.aiStatus = this.aiImages.length ? ('已选 ' + this.aiImages.length + ' 张') : '';
    },

    // 图片 → data URL：ffmpeg 统一转码到 1280 宽（控制体积，画质优先——
    // 之前压到 960/q7 模型看不清小字，已撤销），失败回落原图
    imageToDataUrl(path, idx) {
      var self = this;
      var shell = this.shell;
      var shellExec = function (cmd) {
        if (!shell || !shell.exec) return '';
        try {
          var r = shell.exec(cmd);
          if (r && typeof r === 'object' && typeof r.output === 'string') return r.output.trim();
          if (typeof r === 'string') return r.trim();
        } catch (e) {}
        return '';
      };
      var toDataUrl = function (p) {
        var b64 = shellExec('base64 -w 0 "' + p + '"');
        if (!b64) return '';
        var ext = p.split('.').pop().toLowerCase();
        var mime = ext === 'png' ? 'image/png' : (ext === 'webp' ? 'image/webp' : 'image/jpeg');
        return 'data:' + mime + ';base64,' + b64;
      };
      if (shell && shell.exec) {
        var tmp = '/tmp/tt_ai_' + Date.now() + '_' + idx + '.jpg';
        shellExec('ffmpeg -y -i "' + path + '" -vf "scale=1280:-2" -q:v 5 "' + tmp + '" >/dev/null 2>&1');
        var small = toDataUrl(tmp);
        if (small) return small;
      }
      return toDataUrl(path);
    },

    async runAiRecognize() {
      if (this.aiBusy) return;
      if (!this.aiImages.length) { this.aiStatus = '先选至少 1 张照片'; return; }
      var self = this;
      this.aiBusy = true;
      this.aiStatus = '处理照片…';

      var content = [{
        type: 'text',
        text: '这些是同一份学校周课程表的照片，可能分多张拍摄（每张只是其中一部分）。请把它们合并成一张完整的周课程表，只提取每节课的科目名称和上下课时间，忽略教师、教室等其它信息。严格按下面 JSON 格式输出，不要输出 JSON 以外的任何内容：\n{"days":5,"periods":[{"s":"08:00","e":"08:45"},{"s":"08:55","e":"09:40"}],"grid":[["语文","数学","英语","物理","化学"],["数学","语文","物理","英语","体育"]]}\n要求：days 只能是 5、6 或 7（一周上几天课）；periods 按节次顺序列出每节的上、下课时间；grid[节次][星期] 是该天该节的科目，空堂用空字符串""；照片里看不清或没拍到的格子留空，不要编造。'
      }];
      var badImgs = 0;
      for (var i = 0; i < this.aiImages.length; i++) {
        var url = this.imageToDataUrl(this.aiImages[i].path, i);
        if (url) content.push({ type: 'image_url', image_url: { url: url } });
        else badImgs++;
      }
      if (badImgs === this.aiImages.length) {
        this.aiBusy = false;
        this.aiStatus = '照片读取失败，请重选';
        return;
      }

      this.aiStatus = 'Ai 识别中（约 10-30 秒）…';
      try {
        const r = await aiAssisOneShot([{ role: 'user', content: content }], { maxTokens: 2048, timeout: 180 }, { Fetch: this.Fetch, Dbase: this.Dbase });
        if (!r.ok) {
          var why = r.error === 'not_logged_in' ? '请先在「笔上 Ai」登录砂糖账号'
            : r.error === 'http_401' ? '登录已过期，去「笔上 Ai」重新登录'
            : r.error === 'http_402' ? '砂糖云余额不足或账号失效（402' + (r.detail ? '：' + r.detail : '') + '）'
            : r.error === 'network' ? '网络失败，重试一下'
            : r.error === 'no_fetch' ? '环境不支持'
            : '识别失败（' + r.error + (r.detail ? '：' + r.detail : '') + '）';
          self.aiBusy = false;
          self.aiStatus = why;
          return;
        }
        var parsed = ttParseAiJson(r.text);
        self.aiBusy = false;
        if (!parsed) {
          self.aiStatus = '没认出来：拍正一点、光线足一点再试';
          return;
        }
        self.aiResult = parsed;
        self.showApplyModal = true;
      } catch (e) {
        self.aiBusy = false;
        self.aiStatus = '识别异常，请重试';
      }
    },

    applyAiResult() {
      if (!this.aiResult) { this.showApplyModal = false; return; }
      this.data = this.aiResult;
      this.aiResult = null;
      this.showApplyModal = false;
      this.aiPanel = false;
      this.aiImages = [];
      this.aiStatus = '';
      this.offGalleryHandler();
      this.save();
      this.toast('已填入，点格子可微调');
    },

    toast(txt) {
      this.toastText = txt;
      if (this._toastTimer) clearTimeout(this._toastTimer);
      this._toastTimer = setTimeout(() => { this.toastText = ''; }, 1600);
    },

    load() {
      var raw = null;
      try {
        if (this.$Dbase && typeof this.$Dbase.read === 'function') raw = this.$Dbase.read(TT_DB_KEY);
      } catch (e) {}
      this.data = ttNormalize(raw);
      this._rawHadData = !!raw;
    },

    save() {
      try {
        if (this.$Dbase && typeof this.$Dbase.write === 'function') {
          this.$Dbase.write(TT_DB_KEY, this.data);
        }
      } catch (e) {}
      this.refreshClock();
    },

    refreshClock() {
      var now = new Date();
      this.todayIdx = (now.getDay() + 6) % 7;
      this.status = ttComputeStatus(this.data, now);
      this.currentPeriodIdx = -1;
      var cur = now.getHours() * 60 + now.getMinutes();
      for (var i = 0; i < this.data.periods.length; i++) {
        var s = ttMinutes(this.data.periods[i].s);
        var e = ttMinutes(this.data.periods[i].e);
        if (s >= 0 && e >= 0 && cur >= s && cur <= e) { this.currentPeriodIdx = i; break; }
      }
    },

    async editCell(pi, di) {
      var cur = this.data.grid[pi][di] || '';
      try {
        const v = await openKeyboard(cur, { loadOptions: { title: '第' + (pi + 1) + '节 ' + TT_DAY_NAMES[di] + '（留空清除）' } });
        if (v === null || v === undefined) return;
        var name = String(v).trim().slice(0, 10);
        this.data.grid[pi][di] = name;
        // 响应式兜底：整行替换，避免个别内核不追踪二维数组元素赋值
        var newRow = this.data.grid[pi].slice();
        this.data.grid.splice(pi, 1, newRow);
        this.save();
        this.toast(name ? '已设 ' + name : '已清除');
      } catch (e) {
        this.toast('输入取消');
      }
    },

    async editPeriodTime(pi) {
      var p = this.data.periods[pi];
      try {
        const v = await openKeyboard(p.s + '-' + p.e, { loadOptions: { title: '第' + (pi + 1) + '节时间 (如 08:00-08:45)' } });
        if (v === null || v === undefined) return;
        var m = String(v).match(/^(\d{1,2}:\d{2})\s*[-~到]\s*(\d{1,2}:\d{2})$/);
        if (!m || ttMinutes(m[1]) < 0 || ttMinutes(m[2]) < 0 || ttMinutes(m[2]) < ttMinutes(m[1])) {
          this.toast('格式：08:00-08:45');
          return;
        }
        this.data.periods.splice(pi, 1, { s: m[1], e: m[2] });
        this.save();
        this.toast('第' + (pi + 1) + '节 ' + m[1] + '-' + m[2]);
      } catch (e) {
        this.toast('输入取消');
      }
    },

    addPeriod() {
      if (this.data.periods.length >= 12) { this.toast('最多 12 节'); return; }
      var last = this.data.periods[this.data.periods.length - 1];
      var s = ttMinutes(last.e) >= 0 ? ttMinutes(last.e) + 15 : 480;
      this.data.periods.push({ s: ttFmtTime(s), e: ttFmtTime(s + 45) });
      var emptyRow = [];
      for (var d0 = 0; d0 < this.data.days; d0++) emptyRow.push('');
      this.data.grid.push(emptyRow);
      this.save();
      this.toast('加到第 ' + this.data.periods.length + ' 节');
    },

    removePeriod() {
      if (this.data.periods.length <= 1) { this.toast('至少留 1 节'); return; }
      this.data.periods.pop();
      this.data.grid.pop();
      this.save();
    },

    toggleDays() {
      var from = this.data.days;
      var to = from === 5 ? 7 : 5;
      // 扩列补空 / 缩列丢弃
      for (var i = 0; i < this.data.grid.length; i++) {
        var row = this.data.grid[i].slice(0, to);
        while (row.length < to) row.push('');
        this.data.grid.splice(i, 1, row);
      }
      this.data.days = to;
      this.save();
      this.toast(to + ' 天视图');
    },

    resetTimes() {
      for (var i = 0; i < this.data.periods.length; i++) {
        var def = TT_DEFAULT_PERIODS[i] || TT_DEFAULT_PERIODS[TT_DEFAULT_PERIODS.length - 1];
        this.data.periods.splice(i, 1, { s: def.s, e: def.e });
      }
      this.save();
      this.toast('作息已重置');
    },

    askClear() {
      this.showClearModal = true;
    },

    doClear() {
      this.showClearModal = false;
      var days = this.data.days;
      this.data = ttNormalize({ days: days });
      try {
        if (this.$Dbase && typeof this.$Dbase.write === 'function') this.$Dbase.write(TT_DB_KEY, null);
      } catch (e) {}
      this.toast('已清空');
    }
  }
};

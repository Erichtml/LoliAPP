<template>
  <div class="app">
    <!-- 主内容区 -->
    <div class="main">

      <!-- ========== 精选页 ========== -->
      <scroller v-if="tab === 'featured'" class="scroll">
        <div v-for="(row, ri) in appRows" :key="ri" class="card-row">
          <div v-for="(app, ai) in row" :key="ai" class="card" @click="showDetail(app)" @tap="showDetail(app)">
            <div class="card-icon">
              <text class="card-icon-txt">{{ app.icon }}</text>
            </div>
            <div class="card-body">
              <text class="card-name">{{ app.name }}</text>
              <text class="card-desc">{{ app.desc }}</text>
            </div>
          </div>
          <div v-if="row.length < 2" class="card card-ph"></div>
        </div>
      </scroller>

      <!-- ========== 搜索结果页 ========== -->
      <scroller v-if="tab === 'search_result'" class="scroll">
        <div class="sr-header">
          <text class="sr-kw">搜索: {{ keyword }}</text>
          <div class="sr-close" @click="closeSearch" @tap="closeSearch">
            <text class="sr-close-txt">清除并返回</text>
          </div>
        </div>

        <div v-if="searchResults.length > 0">
          <div v-for="(row, ri) in searchRows" :key="ri" class="card-row">
            <div v-for="(app, ai) in row" :key="ai" class="card" @click="showDetail(app)" @tap="showDetail(app)">
              <div class="card-icon">
                <text class="card-icon-txt">{{ app.icon }}</text>
              </div>
              <div class="card-body">
                <text class="card-name">{{ app.name }}</text>
                <text class="card-desc">{{ app.desc }}</text>
              </div>
            </div>
            <div v-if="row.length < 2" class="card card-ph"></div>
          </div>
        </div>

        <div v-if="searchResults.length === 0" class="empty">
          <text class="empty-txt">未找到相关应用</text>
        </div>
      </scroller>

      <!-- ========== 详情页 ========== -->
      <div v-if="showModalDetail" class="detail-full">
        <div class="detail-left">
          <scroller class="detail-left-scroll">
            <div class="dl-icon-wrap">
              <div class="dl-icon">
                <text class="dl-icon-txt">{{ currentApp.icon }}</text>
              </div>
            </div>
            <text class="dl-title">{{ currentApp.name }}</text>
            <text class="dl-sub">{{ currentApp.developer }}</text>

            <div class="dl-stats-box">
              <div class="dl-stat-row">
                <div class="dl-stat-item border-r border-b">
                  <text class="dl-stat-label">下载量</text>
                  <text class="dl-stat-val">{{ currentApp.downloads }}</text>
                </div>
                <div class="dl-stat-item border-b">
                  <text class="dl-stat-label">评分</text>
                  <text class="dl-stat-val">{{ currentApp.rating }}</text>
                </div>
              </div>
              <div class="dl-stat-row">
                <div class="dl-stat-item border-r">
                  <text class="dl-stat-label">版本</text>
                  <text class="dl-stat-val">{{ currentApp.version }}</text>
                </div>
                <div class="dl-stat-item">
                  <text class="dl-stat-label">大小</text>
                  <text class="dl-stat-val">{{ currentApp.size }}</text>
                </div>
              </div>
            </div>

            <div class="dl-tags-wrap">
              <div v-for="(tag, ti) in currentApp.tags" :key="ti" class="dl-tag">
                <text class="dl-tag-txt">{{ tag }}</text>
              </div>
            </div>
          </scroller>
        </div>

        <div class="detail-right">
          <scroller class="detail-right-scroll">
            <div class="dr-block">
              <text class="dr-sec-title">应用介绍</text>
              <text class="dr-desc">{{ currentApp.description }}</text>
            </div>

            <div class="dr-block">
              <text class="dr-sec-title">下载渠道</text>
              <div class="dr-list">
                <div v-for="(ch, chi) in currentApp.channels" :key="chi" class="dr-list-item" :class="[chi === currentApp.channels.length - 1 ? 'no-border' : '']">
                  <text class="dr-list-name">{{ ch.name }}</text>
                  <div class="dr-list-btn" @click="onDownload(ch)" @tap="onDownload(ch)">
                    <text class="dr-list-btn-txt">获取</text>
                  </div>
                </div>
              </div>
            </div>

            <div class="dr-close-btn" @click="closeDetail" @tap="closeDetail">
              <text class="dr-close-txt">返回</text>
            </div>
          </scroller>
        </div>
      </div>
    </div>

    <!-- 右侧选项卡栏：包裹内容 + 竖直居中 -->
    <div class="rail">
      <div class="rail-inner">
        <div class="rb" :style="tbs('featured')" @click="goFeatured" @tap="goFeatured">
          <text class="rl" :style="tfs('featured')">荐</text>
        </div>
        <div class="rb" :style="tbs('search')" @click="goSearch" @tap="goSearch">
          <text class="rl" :style="tfs('search')">搜</text>
        </div>
      </div>
    </div>
  </div>
</template>

<script>
export default {
  data: function () {
    return {
      bridge: null, Fetch: null, Dbase: null,
      tab: 'featured',
      keyword: '', searchResults: [],
      showModalDetail: false, currentApp: {},
      allApps: []
    };
  },
  computed: {
    appRows: function () { return this.getRows(this.allApps); },
    searchRows: function () { return this.getRows(this.searchResults); }
  },
  mounted: function () {
    var self = this;
    setTimeout(function () {
      self.initBridge();
      self.initData();
    }, 300);
  },
  methods: {
    tbs: function (t) {
      var active = this.tab === t || (t === 'search' && this.tab === 'search_result');
      return { backgroundColor: active ? '#3a3a3c' : 'transparent' };
    },
    tfs: function (t) {
      var active = this.tab === t || (t === 'search' && this.tab === 'search_result');
      return { color: active ? '#ffffff' : '#8e8e93' };
    },
    goFeatured: function () { this.tab = 'featured'; this.showModalDetail = false; },
    eatEvent: function () {},
    normalizeKbData: function (d) {
      if (typeof d === 'string') return d;
      if (d && typeof d === 'object') {
        if (typeof d.value === 'string') return d.value;
        if (typeof d.text === 'string') return d.text;
        if (typeof d.data === 'string') return d.data;
        if (typeof d.key === 'string') return d.key;
      }
      return '';
    },
    getRows: function (list) {
      var rows = [];
      for (var i = 0; i < list.length; i += 2) {
        var row = [list[i]];
        if (i + 1 < list.length) row.push(list[i + 1]);
        rows.push(row);
      }
      return rows;
    },
    initBridge: function () {
      try {
        var M = null;
        try { M = require('bridge'); } catch (e) {}
        if (!M && typeof bridge !== 'undefined') M = bridge;
        if (M) {
          this.bridge = M;
          if (M.Fetch) {
            this.Fetch = M.Fetch;
            if (this.Fetch.__update) {
              var F = this.Fetch;
              setInterval(function () { F.__update(); }, 16);
            }
          }
          this.Dbase = M.Datas || M.Dbase || null;
        }
      } catch (e) {}
    },
    initData: function () {
      this.allApps = [
        { id: 'wechat', name: '微信', icon: '💬', desc: '畅快沟通，乐享生活', category: '社交通讯', developer: '腾讯科技', version: '8.0.44', size: '236MB', downloads: '50亿+', rating: '4.8', tags: ['社交', '通讯', '聊天'], description: '微信是一款跨平台的通讯工具。支持单人、多人参与。通过手机网络发送语音、图片、视频和文字。提供公众号平台、朋友圈、消息推送等功能。', channels: [{ name: 'X7 系列' }, { name: 'A6 系列' }, { name: '通用版' }] },
        { id: 'qq', name: 'QQ', icon: '🐧', desc: '社交互动，精彩无限', category: '社交通讯', developer: '腾讯科技', version: '9.0.20', size: '198MB', downloads: '40亿+', rating: '4.6', tags: ['社交', '通讯', 'QQ空间'], description: 'QQ是腾讯公司推出的即时通讯软件，支持在线聊天、视频通话、文件传输、网络硬盘等多种功能。拥有丰富的个性化装扮和互动玩法。', channels: [{ name: 'X7 系列' }, { name: 'A6 系列' }, { name: '通用版' }] },
        { id: 'dingtalk', name: '钉钉', icon: '📌', desc: '高效办公协作平台', category: '社交通讯', developer: '阿里巴巴', version: '7.5.10', size: '305MB', downloads: '10亿+', rating: '4.2', tags: ['办公', '协作', '会议'], description: '钉钉是阿里巴巴集团打造的企业级智能移动办公平台，提供即时通讯、视频会议、在线文档、项目管理等一站式办公解决方案。', channels: [{ name: 'X7 系列' }, { name: 'A6 系列' }, { name: '通用版' }] },
        { id: 'telegram', name: 'Telegram', icon: '✈️', desc: '安全即时通讯工具', category: '社交通讯', developer: 'Telegram FZ-LLC', version: '10.8.1', size: '68MB', downloads: '10亿+', rating: '4.7', tags: ['通讯', '加密', '频道'], description: 'Telegram是一款专注于速度和安全的即时通讯应用。超级快速、简单且免费。支持端到端加密的秘密聊天、大型群组和频道广播。', channels: [{ name: 'X7 系列' }, { name: 'A6 系列' }, { name: '通用版' }] },
        { id: 'bilibili', name: '哔哩哔哩', icon: '📺', desc: '年轻人的视频社区', category: '影音娱乐', developer: '上海宽娱', version: '7.62.0', size: '142MB', downloads: '15亿+', rating: '4.7', tags: ['视频', '弹幕', '动漫'], description: '哔哩哔哩是国内知名的视频弹幕网站，提供动画、番剧、国创、音乐、舞蹈、游戏、科技、生活等多元化内容。独特的弹幕互动体验。', channels: [{ name: 'X7 系列' }, { name: 'A6 系列' }, { name: '通用版' }, { name: '旧版兼容' }] },
        { id: 'netease_music', name: '网易云音乐', icon: '🎵', desc: '发现好音乐', category: '影音娱乐', developer: '网易公司', version: '9.0.80', size: '178MB', downloads: '12亿+', rating: '4.5', tags: ['音乐', '歌单', '播客'], description: '网易云音乐是一款专注于发现与分享的音乐产品。依托专业音乐人、DJ、好友推荐及社交功能，提供个性化推荐和歌单分享。', channels: [{ name: 'X7 系列' }, { name: 'A6 系列' }, { name: '通用版' }] },
        { id: 'douyin', name: '抖音', icon: '🎬', desc: '记录美好生活', category: '影音娱乐', developer: '字节跳动', version: '29.5.0', size: '210MB', downloads: '30亿+', rating: '4.6', tags: ['短视频', '直播', '社交'], description: '抖音短视频是一款音乐创意短视频社交软件。用户可以拍摄短视频，支持各种特效、滤镜和音乐，还提供直播和电商功能。', channels: [{ name: 'X7 系列' }, { name: 'A6 系列' }, { name: '通用版' }] },
        { id: 'iqiyi', name: '爱奇艺', icon: '🎞️', desc: '热门影视综艺动漫', category: '影音娱乐', developer: '爱奇艺科技', version: '14.11.5', size: '155MB', downloads: '20亿+', rating: '4.3', tags: ['视频', '影视', '综艺'], description: '爱奇艺是国内领先的在线视频平台，提供海量电影、电视剧、综艺、动漫等正版高清视频内容。支持离线缓存和弹幕互动。', channels: [{ name: 'X7 系列' }, { name: 'A6 系列' }, { name: '通用版' }] },
        { id: 'alipay', name: '支付宝', icon: '💰', desc: '生活好帮手', category: '实用工具', developer: '蚂蚁集团', version: '10.5.36', size: '268MB', downloads: '35亿+', rating: '4.5', tags: ['支付', '理财', '生活'], description: '支付宝是全球领先的独立第三方支付平台。除支付功能外，还提供生活缴费、医疗健康、交通出行、理财保险等服务。', channels: [{ name: 'X7 系列' }, { name: 'A6 系列' }, { name: '通用版' }] },
        { id: 'baidu_map', name: '百度地图', icon: '🗺️', desc: '智能导航，出行必备', category: '实用工具', developer: '百度在线', version: '19.8.0', size: '145MB', downloads: '18亿+', rating: '4.4', tags: ['地图', '导航', '出行'], description: '百度地图是新一代人工智能地图，提供智能语音导航、实时路况、公交地铁规划、周边搜索等功能。', channels: [{ name: 'X7 系列' }, { name: 'A6 系列' }, { name: '通用版' }] },
        { id: 'wps', name: 'WPS Office', icon: '📄', desc: '移动办公首选', category: '实用工具', developer: '金山办公', version: '16.8.1', size: '98MB', downloads: '15亿+', rating: '4.6', tags: ['办公', '文档', 'PDF'], description: 'WPS Office是一款轻便高效的移动办公软件，完美支持Word、Excel、PPT、PDF等多种文档格式。', channels: [{ name: 'X7 系列' }, { name: 'A6 系列' }, { name: '通用版' }] },
        { id: 'via', name: 'Via 浏览器', icon: '🌐', desc: '极简高速浏览器', category: '实用工具', developer: 'Juzhe Tech', version: '5.7.0', size: '1.8MB', downloads: '5000万+', rating: '4.9', tags: ['浏览器', '极简', '广告拦截'], description: 'Via浏览器是一款极简设计的安卓浏览器，体积仅不到2MB。支持自定义搜索引擎、广告拦截、资源嗅探和油猴脚本。', channels: [{ name: 'X7 系列' }, { name: 'A6 系列' }, { name: '通用版' }, { name: '旧版兼容' }] },
        { id: 'files', name: '质感文件', icon: '📁', desc: 'Material文件管理', category: '实用工具', developer: 'Hai Zhang', version: '1.4.2', size: '6.5MB', downloads: '800万+', rating: '4.8', tags: ['文件管理', '开源'], description: '质感文件是一款开源的Material Design风格文件管理器。支持Root访问、存档文件浏览和FTP服务器。', channels: [{ name: 'X7 系列' }, { name: 'A6 系列' }, { name: '通用版' }] },
        { id: 'coolapk', name: '酷安', icon: '🍉', desc: '发现应用的乐趣', category: '实用工具', developer: '酷安网络', version: '13.4.1', size: '52MB', downloads: '3000万+', rating: '4.5', tags: ['应用市场', '社区'], description: '酷安是一个以应用分享和数码讨论为主的社区平台。提供应用下载、应用评测和数码资讯。', channels: [{ name: 'X7 系列' }, { name: 'A6 系列' }, { name: '通用版' }] },
        { id: 'yuanshen', name: '原神', icon: '⚔️', desc: '开放世界冒险RPG', category: '游戏', developer: '米哈游', version: '4.4.0', size: '20GB', downloads: '5亿+', rating: '4.7', tags: ['RPG', '开放世界'], description: '《原神》是由米哈游自研的全新开放世界冒险RPG。在提瓦特的幻想世界中探索七国、邂逅同伴、对抗强敌。', channels: [{ name: 'X7 系列' }, { name: 'A6 系列' }, { name: '通用版' }] },
        { id: 'wzry', name: '王者荣耀', icon: '👑', desc: '5v5公平竞技手游', category: '游戏', developer: '腾讯天美', version: '3.81.1', size: '4.2GB', downloads: '25亿+', rating: '4.5', tags: ['MOBA', '竞技'], description: '《王者荣耀》是腾讯天美工作室推出的5V5英雄公平对战手游。拥有丰富的英雄角色和完善的竞技体系。', channels: [{ name: 'X7 系列' }, { name: 'A6 系列' }, { name: '通用版' }] }
      ];
    },
    goSearch: function () {
      var self = this;
      $falcon.navTo('tools_keyboard', { data: self.keyword });
      var handler = function (e) {
        $falcon.off('tools_keyboard', handler);
        var rawData = (e && e.data !== undefined) ? e.data : e;
        var kw = self.normalizeKbData(rawData);
        if (kw && kw.trim() !== '') {
          self.keyword = kw.trim();
          self.doSearch();
          self.tab = 'search_result';
          self.showModalDetail = false;
        }
      };
      $falcon.on('tools_keyboard', handler);
    },
    doSearch: function () {
      var kw = this.keyword.toLowerCase();
      var results = [];
      for (var i = 0; i < this.allApps.length; i++) {
        var app = this.allApps[i];
        var match = false;
        if (app.name.toLowerCase().indexOf(kw) > -1) match = true;
        if (app.desc.toLowerCase().indexOf(kw) > -1) match = true;
        if (app.category.toLowerCase().indexOf(kw) > -1) match = true;
        if (app.developer.toLowerCase().indexOf(kw) > -1) match = true;
        if (app.tags) {
          for (var t = 0; t < app.tags.length; t++) {
            if (app.tags[t].toLowerCase().indexOf(kw) > -1) { match = true; break; }
          }
        }
        if (match) results.push(app);
      }
      this.searchResults = results;
    },
    closeSearch: function () { this.keyword = ''; this.searchResults = []; this.tab = 'featured'; },
    showDetail: function (app) {
      if (!app) return;
      this.currentApp = app;
      this.showModalDetail = true;
    },
    closeDetail: function () { this.showModalDetail = false; },
    onDownload: function (ch) { this.closeDetail(); }
  }
};
</script>

<style scoped>
.app { width: 100%; height: 100%; background-color: #000000; flex-direction: row; padding: 4px; }

/* ===== 右侧选项卡栏：包裹内容 + 竖直居中 ===== */
.rail { width: 56px; margin-left: 6px; justify-content: center; align-items: center; }
.rail-inner { background-color: #121212; border-radius: 14px; padding: 6px; align-items: center; border-width: 1px; border-color: #1c1c1e; }
.rb { width: 44px; height: 44px; border-radius: 22px; justify-content: center; align-items: center; margin-bottom: 4px; }
.rb:last-child { margin-bottom: 0; }
.rl { font-size: 11px; font-weight: 600; }

/* ===== 主内容区 ===== */
.main { flex: 1; background-color: #000000; position: relative; }
.scroll { flex: 1; padding: 4px; }

/* ===== 应用卡片：缩小圆角 + 缩小图标与卡片边距 ===== */
.card-row { flex-direction: row; margin-bottom: 8px; }
.card { flex: 1; flex-direction: row; align-items: center; background-color: #1c1c1e; border-radius: 10px; padding: 6px; margin-right: 8px; }
.card-ph { background-color: transparent; }
.card-icon { width: 108px; height: 108px; border-radius: 16px; background-color: #2c2c2e; justify-content: center; align-items: center; margin-right: 10px; }
.card-icon-txt { font-size: 38px; }
.card-body { flex: 1; justify-content: center; }
.card-name { color: #ffffff; font-size: 19px; font-weight: 600; lines: 1; text-overflow: ellipsis; margin-bottom: 6px; }
.card-desc { color: #8e8e93; font-size: 16px; lines: 1; text-overflow: ellipsis; }

/* ===== 搜索结果头部 ===== */
.sr-header { flex-direction: row; justify-content: space-between; align-items: center; background-color: #1c1c1e; border-radius: 10px; padding: 12px 16px; margin-bottom: 8px; margin-right: 8px; }
.sr-kw { color: #ffffff; font-size: 19px; font-weight: 600; }
.sr-close { background-color: #2c2c2e; padding: 8px 16px; border-radius: 14px; }
.sr-close-txt { color: #8e8e93; font-size: 13px; font-weight: 500; }

.empty { justify-content: center; align-items: center; height: 240px; }
.empty-txt { color: #636366; font-size: 17px; }

/* ===== 详情页 ===== */
.detail-full { position: absolute; top: 0; left: 0; right: 0; bottom: 0; background-color: #000000; flex-direction: row; border-radius: 12px; overflow: hidden; }

.detail-left { width: 260px; background-color: #1c1c1e; border-radius: 14px; margin-top: 6px; margin-right: 4px; margin-bottom: 6px; margin-left: 6px; }
.detail-left-scroll { flex: 1; padding: 16px 14px; align-items: center; }

.dl-icon-wrap { margin-bottom: 10px; }
.dl-icon { width: 76px; height: 76px; border-radius: 18px; background-color: #2c2c2e; justify-content: center; align-items: center; }
.dl-icon-txt { font-size: 27px; }

.dl-title { color: #ffffff; font-size: 16px; font-weight: 700; text-align: center; margin-bottom: 4px; }
.dl-sub { color: #8e8e93; font-size: 10px; text-align: center; margin-bottom: 14px; }

.dl-stats-box { width: 210px; background-color: #2c2c2e; border-radius: 10px; margin-bottom: 14px; overflow: hidden; }
.dl-stat-row { flex-direction: row; }
.dl-stat-item { flex: 1; padding: 8px 0; align-items: center; justify-content: center; }
.border-r { border-right-width: 1px; border-right-color: #3a3a3c; }
.border-b { border-bottom-width: 1px; border-bottom-color: #3a3a3c; }
.dl-stat-label { color: #8e8e93; font-size: 9px; margin-bottom: 3px; }
.dl-stat-val { color: #ffffff; font-size: 11px; font-weight: 600; }

.dl-tags-wrap { flex-direction: row; flex-wrap: wrap; justify-content: center; }
.dl-tag { background-color: #2c2c2e; padding: 3px 10px; border-radius: 10px; margin: 3px; }
.dl-tag-txt { color: #8e8e93; font-size: 10px; }

.detail-right { flex: 1; margin: 6px 6px 6px 0; }
.detail-right-scroll { flex: 1; padding: 0 4px; }

.dr-block { background-color: #1c1c1e; border-radius: 14px; padding: 14px; margin-bottom: 8px; }
.dr-sec-title { color: #ffffff; font-size: 14px; font-weight: 600; margin-bottom: 10px; }
.dr-desc { color: #d1d1d6; font-size: 12px; line-height: 19px; }

.dr-list { flex-direction: column; }
.dr-list-item { flex-direction: row; align-items: center; justify-content: space-between; padding: 10px 0; border-bottom-width: 1px; border-bottom-color: #2c2c2e; }
.no-border { border-bottom-width: 0; }
.dr-list-name { color: #ffffff; font-size: 13px; font-weight: 500; }
.dr-list-btn { background-color: #ffffff; padding: 5px 16px; border-radius: 14px; }
.dr-list-btn-txt { color: #000000; font-size: 11px; font-weight: 700; }

.dr-close-btn { background-color: #2c2c2e; height: 40px; border-radius: 12px; justify-content: center; align-items: center; margin-top: 2px; margin-bottom: 10px; }
.dr-close-txt { color: #ffffff; font-size: 13px; font-weight: 600; }
</style>
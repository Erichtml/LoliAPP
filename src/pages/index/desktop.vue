<template>
  <div class="wrapper">
    <!-- 主容器 -->
    <div class="launcher-container">
      
      <!-- 左侧：信息区 -->
      <div class="left-section">
        <!-- 顶部时间组件 -->
        <div class="clock-widget">
          <text class="time-text">{{ time }}</text>
          <text class="date-text">{{ date }}</text>
        </div>

        <!-- 底部文件管理入口 -->
        <div class="file-tile" @click="openApp('files')">
          <div class="file-icon-box">
             <image class="icon-img-small" :src="require('./src/res/desktop/files.png')" />
          </div>
          <text class="tile-label-row">文件管理</text>
        </div>
      </div>

      <!-- 右侧：应用网格 -->
      <div class="apps-section">
        
        <!-- 1. 笔上哔哩 (暗夜粉) -->
        <div class="app-tile tile-bilibili" @click="openApp('bilibili')">
          <div class="tile-content">
            <image class="icon-img" :src="require('./src/res/desktop/bili.png')" />
            <text class="tile-label">笔上哔哩</text>
          </div>
        </div>

        <!-- 2. 浏览器 (深得像海) -->
        <div class="app-tile tile-browser" @click="openApp('browser')">
          <div class="tile-content">
            <image class="icon-img" :src="require('./src/res/desktop/browser.png')" />
            <text class="tile-label">浏览器</text>
          </div>
        </div>

        <!-- 3. 系统设置 (深空灰) -->
        <div class="app-tile tile-settings">
          <div class="tile-content">
            <image class="icon-img" :src="require('./src/res/desktop/settings.png')" />
            <text class="tile-label">系统设置</text>
          </div>
        </div>

        <!-- 4. 检查更新 (极光绿) -->
        <div class="app-tile tile-update" @click="openApp('update')">
          <div class="tile-content">
            <image class="icon-img" :src="require('./src/res/desktop/update.png')" />
            <text class="tile-label">检查更新</text>
          </div>
        </div>

      </div>
    </div>
  </div>
</template>

<script>
export default {
  name: 'desktop',
  data() {
    return {
      time: '12:00',
      date: '10月24日 星期四',
      timer: null
    }
  },
  created() {
    this.updateTime();
    this.timer = setInterval(this.updateTime, 1000);
  },
  beforeDestroy() {
    if (this.timer) clearInterval(this.timer);
  },
  methods: {
    onShow() {
      this.updateTime();
    },
    updateTime() {
      const now = new Date();
      const hours = String(now.getHours()).padStart(2, '0');
      const minutes = String(now.getMinutes()).padStart(2, '0');
      this.time = `${hours}:${minutes}`;

      const month = now.getMonth() + 1;
      const day = now.getDate();
      const weekDays = ['周日', '周一', '周二', '周三', '周四', '周五', '周六'];
      const weekDay = weekDays[now.getDay()];
      this.date = `${month}月${day}日 ${weekDay}`;
    },
    openApp(type) {
      switch(type) {
        case 'files':
          $falcon.navTo('tools/files', { from: 'desktop' });
          break;
        case 'bilibili':
          $falcon.navTo('apps/bilis', { from: 'desktop' }); 
          break;
        case 'browser':
          $falcon.navTo('tools/browser', { from: 'desktop' });
          break;
        case 'settings':
          $falcon.navTo('tools/settings', { from: 'desktop' });
          break;
        case 'update':
          $falcon.navTo('tools/update', { from: 'desktop' }); 
          break;
      }
    }
  }
}
</script>

<style scoped>
/* 全局容器：深邃夜空 */
.wrapper {
  background-color: #0b1120; /* 极深的蓝黑色 */
  /* 如果支持线性渐变，增加一点光感 */
  background-image: linear-gradient(to bottom right, #0f172a, #000000);
  width: 966px;
  height: 280px;
  justify-content: center; 
  align-items: center;
}

.launcher-container {
  flex-direction: row; 
  width: 966px;
  height: 280px; 
  padding: 24px;
}

/* --- 左侧区域 --- */
.left-section {
  width: 240px;
  justify-content: space-between; 
  margin-right: 24px;
}

.clock-widget {
  padding-left: 5px;
}

.time-text {
  color: #f1f5f9; /* 亮灰白，在这个背景下比纯白更舒服 */
  font-size: 64px; 
  font-weight: 200;
  line-height: 64px; 
  margin-bottom: 5px;
}

.date-text {
  color: #94a3b8; /* 蓝灰色字体 */
  font-size: 18px;
  letter-spacing: 1px;
}

/* 左侧文件入口：深色卡片 */
.file-tile {
  height: 70px;
  width: 240px;
  /* 深蓝灰色背景 */
  background-color: #1e293b; 
  border-radius: 12px;
  flex-direction: row;
  align-items: center;
  padding-left: 20px;
  border-width: 1px;
  border-style: solid;
  border-color: #334155;
}

.file-icon-box {
  width: 32px;
  height: 32px;
  border-radius: 8px;
  background-color: #334155; /* 图标底座略亮 */
  justify-content: center;
  align-items: center;
  margin-right: 15px;
}

.icon-img-small {
  width: 20px;
  height: 20px;
  opacity: 0.9;
}

.tile-label-row {
  color: #e2e8f0; 
  font-size: 16px; 
  font-weight: bold;
}

/* --- 右侧 APP 区域 --- */
.apps-section {
  flex: 1;
  flex-direction: row;
  justify-content: space-between;
}

/* APP 磁贴通用 */
.app-tile {
  flex: 1; 
  margin-left: 16px; 
  flex-direction: column; 
  justify-content: center;
  align-items: center;
  border-radius: 12px;
  box-shadow: 0 4px 6px #000000;
}

/* 移除第一个元素的左边距 */
.tile-bilibili { margin-left: 0; }


/* 
   配色方案：Dark Blue Tone (深色调)
   让颜色沉下去，不要太刺眼，统一带有灰度或蓝度
*/

/* B站：暗紫红，像深夜的霓虹灯 */
.tile-bilibili { 
  background-color: #391c29; 
  border-width: 1px;
  border-style: solid;
  border-color: #5a2d3e;
}

/* 浏览器：深海蓝 */
.tile-browser  { 
  background-color: #111f38; 
  border-width: 1px;
  border-style: solid;
  border-color: #1e3a8a;
}

/* 设置：深空矿石灰 */
.tile-settings { 
  background-color: #1c1c1e; 
  border-width: 1px;
  border-style: solid;
  border-color: #3f3f46;
}

/* 更新：深幽绿 */
.tile-update   { 
  background-color: #0f292d; 
  border-width: 1px;
  border-style: solid;
  border-color: #134e4a;
}


.tile-content {
  flex-direction: column;
  justify-content: center;
  align-items: center;
  width: 100%;
  height: 100%;
}

.icon-img {
  width: 48px;  
  height: 48px;
  margin-bottom: 15px;
  /* 如果支持滤镜，可以给图标加一点亮度，让它自己在深色背景上跳出来 */
  /* filter: brightness(1.1); */
}

/* 文字在深色块上统一用亮白 */
.tile-label {
  color: #f8fafc;
  font-size: 14px;
  font-weight: bold;
  opacity: 0.9;
}

/* 按压态 */
.file-tile:active, .app-tile:active {
  opacity: 0.7;
  transform: scale(0.98);
}
</style>
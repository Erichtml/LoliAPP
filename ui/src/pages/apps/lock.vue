<template>
  <div class="lock-page">
    <div class="clock-section">
      <text class="time-text">{{ time }}</text>
      <div class="date-row">
        <text class="date-text">{{ date }}</text>
      </div>
    </div>
    <div class="action-row">
      <div class="lock-btn" @click="doLock">
        <text class="lock-btn-txt">一键锁屏</text>
      </div>
      <div class="back-btn" @click="goBack">
        <text class="back-btn-txt">返回</text>
      </div>
    </div>
    <text v-if="tip" class="tip-text">{{ tip }}</text>
  </div>
</template>

<script>
export default {
  name: 'lock-screen',
  data() {
    return {
      time: '12:00',
      date: '',
      timer: null,
      tip: '',
    };
  },
  created() {
    this.updateTime();
    this.timer = setInterval(this.updateTime, 1000);
  },
  beforeDestroy() {
    if (this.timer) clearInterval(this.timer);
  },
  methods: {
    updateTime() {
      var now = new Date();
      this.time = String(now.getHours()).padStart(2, '0') + ':' + String(now.getMinutes()).padStart(2, '0');
      var weekDays = ['周日', '周一', '周二', '周三', '周四', '周五', '周六'];
      this.date = (now.getMonth() + 1) + '月' + now.getDate() + '日 ' + weekDays[now.getDay()];
    },
    doLock() {
      try {
        if (typeof $falcon !== 'undefined' && $falcon.jsapi && $falcon.jsapi.system && $falcon.jsapi.system.sleep) {
          var self = this;
          $falcon.jsapi.system.sleep({ time: 1000 }).then(function() {}, function() {});
          self.tip = '已发送休眠指令';
        } else {
          this.tip = '设备不支持休眠';
        }
      } catch (e) {
        this.tip = '锁屏失败: ' + (e && e.message ? e.message : String(e));
      }
      var self2 = this;
      setTimeout(function() { self2.tip = ''; }, 2000);
    },
    goBack() {
      try {
        if (typeof $falcon !== 'undefined' && $falcon.$app && $falcon.$app.navigateBack) {
          $falcon.$app.navigateBack({ delta: 1 });
          return;
        }
      } catch (e) {}
      try {
        if (typeof $falcon !== 'undefined' && $falcon.navTo) {
          $falcon.navTo('desktop', {});
        }
      } catch (e2) {}
    },
  },
};
</script>

<style scoped>
.lock-page { width: 100%; height: 100%; background-color: #0a0a0a; justify-content: center; align-items: center; flex-direction: column; }
.clock-section { align-items: center; justify-content: center; }
.time-text { color: #e9d5ff; font-size: 96px; font-weight: 200; line-height: 100px; text-shadow: 0 0 20px rgba(139, 92, 246, 0.4); text-align: center; }
.date-row { flex-direction: row; align-items: center; justify-content: center; margin-top: 10px; }
.date-text { color: #64748b; font-size: 22px; letter-spacing: 1px; }
.action-row { flex-direction: row; align-items: center; justify-content: center; margin-top: 60px; }
.lock-btn { background-color: rgba(255, 255, 255, 0.12); padding: 12px 32px; border-radius: 16px; border-width: 1px; border-color: rgba(255, 255, 255, 0.4); margin-right: 30px; }
.lock-btn:active { opacity: 0.6; }
.lock-btn-txt { color: #ffffff; font-size: 22px; }
.back-btn { background-color: rgba(255, 255, 255, 0.12); padding: 12px 32px; border-radius: 16px; border-width: 1px; border-color: rgba(255, 255, 255, 0.4); }
.back-btn:active { opacity: 0.6; }
.back-btn-txt { color: #ffffff; font-size: 22px; }
.tip-text { color: #fbbf24; font-size: 16px; margin-top: 20px; }
</style>

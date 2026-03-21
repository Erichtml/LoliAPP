<template>
  <div class="container">
    <div class="notice-box">
      <text class="icon-text">[相机]</text>
      <text class="title-text">拍照功能</text>
      <text class="sub-text">此功能 S6 尚未支持</text>
      <text class="desc-text">当前硬件版本暂不开放摄像头访问</text>
    </div>
    <div class="back-btn" @click="goBack">
      <text class="back-text">返回</text>
    </div>
  </div>
</template>

<script>
export default {
  name: 'camera',
  methods: {
    onShow() {},
    goBack() {
      try {
        if (this.$page && typeof this.$page.finish === 'function') {
          this.$page.finish();
        } else {
          $falcon.navTo('desktop', { from: 'camera' });
        }
      } catch (e) {
        $falcon.navTo('desktop', { from: 'camera' });
      }
    }
  }
};
</script>

<style scoped>
.container {
  background-color: #1a1a2e;
  width: 640px;
  height: 260px;
  justify-content: center;
  align-items: center;
  flex-direction: column;
}

.notice-box {
  background-color: #16213e;
  border-radius: 16px;
  border-width: 1px;
  border-style: solid;
  border-color: #0f3460;
  padding: 20px;
  align-items: center;
  width: 400px;
  margin-bottom: 16px;
}

.icon-text {
  color: #888888;
  font-size: 32px;
  margin-bottom: 8px;
}

.title-text {
  color: #e2e2e2;
  font-size: 18px;
  font-weight: bold;
  margin-bottom: 6px;
}

.sub-text {
  color: #ff6b6b;
  font-size: 15px;
  margin-bottom: 4px;
}

.desc-text {
  color: #636366;
  font-size: 12px;
  text-align: center;
}

.back-btn {
  background-color: #0f3460;
  border-radius: 10px;
  padding: 10px;
  width: 120px;
  justify-content: center;
  align-items: center;
}

.back-btn:active {
  opacity: 0.7;
}

.back-text {
  color: #e2e2e2;
  font-size: 15px;
}
</style>

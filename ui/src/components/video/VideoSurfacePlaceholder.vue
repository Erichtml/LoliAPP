<template>
  <div class="surface-placeholder" :style="surfaceStyle" @click="onTap">
    <image v-if="snapshotUrl" class="surface-placeholder-image" :src="snapshotUrl" resize="contain" mode="aspectFit"></image>
    <image v-else-if="!paused && cover" class="surface-placeholder-image" :src="cover" resize="contain" mode="aspectFit"></image>
    <div v-else class="surface-placeholder-black"></div>
    <div v-if="paused" class="surface-placeholder-play"><image class="surface-placeholder-play-icon" :src="playIcon" resize="contain" mode="aspectFit"></image></div>
  </div>
</template>

<script>
export default {
  name: 'VideoSurfacePlaceholder',
  props: {
    width: { type: Number, default: 300 },
    height: { type: Number, default: 169 },
    cover: { type: String, default: '' },
    snapshot: { type: Object, default: null },
    paused: { type: Boolean, default: false }
  },
  data: function () { return { playIcon: require('../../res/svg/bf.png'), lastTapAt: 0 }; },
  computed: {
    snapshotUrl: function () {
      var value = this.snapshot || {};
      return value.available && value.path ? String(value.path) : '';
    },
    surfaceStyle: function () { return { width: Math.max(1, Number(this.width) || 300) + 'px', height: Math.max(1, Number(this.height) || 169) + 'px' }; }
  },
  methods: {
    onTap: function () {
      var now = Date.now(); if (now - this.lastTapAt < 300) return; this.lastTapAt = now;
      this.$emit(this.paused ? 'resume' : 'activate');
    }
  }
};
</script>

<style scoped>
.surface-placeholder { position: relative; background-color: #000000; overflow: hidden; }
.surface-placeholder-image { position: absolute; left: 0; top: 0; width: 100%; height: 100%; }
.surface-placeholder-black { position: absolute; left: 0; top: 0; right: 0; bottom: 0; background-color: #000000; }
.surface-placeholder-play { position: absolute; left: 0; top: 0; right: 0; bottom: 0; justify-content: center; align-items: center; }
.surface-placeholder-play-icon { width: 42px; height: 42px; }
</style>

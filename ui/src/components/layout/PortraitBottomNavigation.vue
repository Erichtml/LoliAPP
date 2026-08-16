<template>
  <div class="portrait-bottom-nav">
    <div v-for="item in items" :key="item.key" class="portrait-bottom-item" @click="$emit('select', item.key)">
      <image v-if="item.icon" class="portrait-bottom-icon" :src="item.icon" mode="aspectFit"></image>
      <text class="portrait-bottom-label" :style="item.key === active ? { color: activeColor } : null">{{ item.label }}</text>
    </div>
  </div>
</template>

<script>
export default {
  props: {
    items: { type: Array, default: function () { return []; } },
    active: { type: String, default: '' },
    activeColor: { type: String, default: '#60a5fa' }
  }
};
</script>

<style scoped>
.portrait-bottom-nav { width: 100%; height: 166px; flex-direction: row; align-items: center; background-color: rgba(18,19,23,0.96); }
.portrait-bottom-item { flex: 1; min-height: 125px; justify-content: center; align-items: center; }
.portrait-bottom-icon { width: 62px; height: 62px; margin-bottom: 8px; }
.portrait-bottom-label { color: #a9acb4; font-size: 29px; }
</style>

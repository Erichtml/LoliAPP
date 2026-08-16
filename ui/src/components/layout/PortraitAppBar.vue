<template>
  <div class="portrait-app-bar">
    <div v-if="back" class="portrait-app-bar-button" @click="$emit('back')"><text class="portrait-app-bar-icon">‹</text></div>
    <div v-else class="portrait-app-bar-spacer"></div>
    <text class="portrait-app-bar-title">{{ title }}</text>
    <div class="portrait-app-bar-actions"><slot name="actions"></slot></div>
  </div>
</template>

<script>
export default { props: { title: { type: String, default: '' }, back: { type: Boolean, default: true } } };
</script>

<style scoped>
.portrait-app-bar { width: 100%; height: 146px; flex-direction: row; align-items: center; }
.portrait-app-bar-button, .portrait-app-bar-spacer { width: 125px; height: 125px; justify-content: center; align-items: center; }
.portrait-app-bar-icon { color: #ffffff; font-size: 72px; line-height: 110px; }
.portrait-app-bar-title { flex: 1; color: #ffffff; font-size: 52px; font-weight: 600; lines: 1; text-overflow: ellipsis; }
.portrait-app-bar-actions { min-width: 125px; min-height: 125px; flex-direction: row; align-items: center; justify-content: flex-end; }
</style>

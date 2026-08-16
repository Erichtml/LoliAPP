<template>
  <div class="portrait-list-item" @click="$emit('click')">
    <image v-if="icon" class="portrait-list-icon" :src="icon" mode="aspectFit"></image>
    <div class="portrait-list-main"><text class="portrait-list-title">{{ title }}</text><text v-if="subtitle" class="portrait-list-subtitle">{{ subtitle }}</text></div>
    <text v-if="value" class="portrait-list-value">{{ value }}</text><text v-if="arrow" class="portrait-list-arrow">›</text>
  </div>
</template>

<script>export default { props: { icon: String, title: String, subtitle: String, value: String, arrow: { type: Boolean, default: false } } };</script>

<style scoped>
.portrait-list-item { width: 100%; min-height: 146px; flex-direction: row; align-items: center; padding: 21px 31px; border-radius: 31px; background-color: #202126; margin-bottom: 21px; }
.portrait-list-icon { width: 83px; height: 83px; border-radius: 21px; margin-right: 31px; }
.portrait-list-main { flex: 1; min-width: 0; }
.portrait-list-title { color: #f6f7fb; font-size: 42px; lines: 1; text-overflow: ellipsis; }
.portrait-list-subtitle, .portrait-list-value { color: #9699a2; font-size: 31px; margin-top: 8px; lines: 1; text-overflow: ellipsis; }
.portrait-list-arrow { color: #9699a2; font-size: 68px; margin-left: 21px; }
</style>

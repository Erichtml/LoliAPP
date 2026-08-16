<template><div class="portrait-empty"><text class="portrait-empty-title">{{ title }}</text><text v-if="description" class="portrait-empty-desc">{{ description }}</text><slot></slot></div></template>
<script>export default { props: { title: { type: String, default: '暂无内容' }, description: String } };</script>
<style scoped>
.portrait-empty { flex: 1; min-height: 468px; justify-content: center; align-items: center; padding: 62px; }
.portrait-empty-title { color: #f4f5f8; font-size: 47px; }
.portrait-empty-desc { color: #92959e; font-size: 34px; text-align: center; margin-top: 21px; }
</style>

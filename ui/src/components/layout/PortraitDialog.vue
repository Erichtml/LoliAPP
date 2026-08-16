<template>
  <div v-if="visible" class="portrait-dialog-root">
    <div class="portrait-dialog-scrim"></div>
    <div class="portrait-dialog-card"><text class="portrait-dialog-title">{{ title }}</text><slot></slot><div class="portrait-dialog-actions"><slot name="actions"></slot></div></div>
  </div>
</template>

<script>export default { props: { visible: Boolean, title: String } };</script>

<style scoped>
.portrait-dialog-root { position: fixed; left: 0; right: 0; top: 0; bottom: 0; z-index: 5100; justify-content: center; align-items: center; padding: 83px 42px; }
.portrait-dialog-scrim { position: absolute; left: 0; right: 0; top: 0; bottom: 0; background-color: rgba(0,0,0,0.64); }
.portrait-dialog-card { width: 100%; max-width: 853px; padding: 52px; border-radius: 52px; background-color: #202126; }
.portrait-dialog-title { color: #ffffff; font-size: 52px; font-weight: 600; margin-bottom: 31px; }
.portrait-dialog-actions { margin-top: 47px; min-height: 125px; flex-direction: row; justify-content: flex-end; align-items: center; }
</style>

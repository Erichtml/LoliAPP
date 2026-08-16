<template>
  <div v-if="visible" class="portrait-sheet-root">
    <div class="portrait-sheet-scrim" @click="$emit('close')"></div>
    <div class="portrait-sheet"><div class="portrait-sheet-handle"></div><slot></slot></div>
  </div>
</template>

<script>export default { props: { visible: { type: Boolean, default: false } } };</script>

<style scoped>
.portrait-sheet-root { position: fixed; left: 0; right: 0; top: 0; bottom: 0; z-index: 5000; justify-content: flex-end; }
.portrait-sheet-scrim { position: absolute; left: 0; right: 0; top: 0; bottom: 0; background-color: rgba(0,0,0,0.58); }
.portrait-sheet { width: 100%; max-height: 78%; padding: 31px 42px 83px; border-top-left-radius: 62px; border-top-right-radius: 62px; background-color: #202126; }
.portrait-sheet-handle { width: 104px; height: 10px; border-radius: 5px; align-self: center; background-color: #777981; margin-bottom: 31px; }
</style>

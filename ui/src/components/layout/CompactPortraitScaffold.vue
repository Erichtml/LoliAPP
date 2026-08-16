<template>
  <div class="portrait-scaffold">
    <div class="portrait-background"><slot name="background"></slot></div>
    <PortraitSafeArea class="portrait-content">
      <slot></slot>
    </PortraitSafeArea>
  </div>
</template>

<script>
import PortraitSafeArea from './PortraitSafeArea.vue';
export default { components: { PortraitSafeArea } };
</script>

<style scoped>
.portrait-scaffold { width: 100%; height: 100%; position: relative; background-color: #101114; }
.portrait-background { position: absolute; left: 0; right: 0; top: 0; bottom: 0; }
.portrait-content { position: relative; z-index: 1; }
</style>

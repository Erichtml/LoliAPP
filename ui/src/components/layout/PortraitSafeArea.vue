<template>
  <div class="portrait-safe-area" :style="safeStyle"><slot></slot></div>
</template>

<script>
export default {
  props: {
    top: { type: Number, default: 83 },
    bottom: { type: Number, default: 83 },
    left: { type: Number, default: 42 },
    right: { type: Number, default: 42 }
  },
  computed: {
    safeStyle() {
      return {
        paddingTop: this.top + 'px', paddingBottom: this.bottom + 'px',
        paddingLeft: this.left + 'px', paddingRight: this.right + 'px'
      };
    }
  }
};
</script>

<style scoped>
.portrait-safe-area { flex: 1; width: 100%; box-sizing: border-box; }
</style>

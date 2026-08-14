<template>
  <VideoSurface v-if="session" :session="session" mode="standalone" @close="closePage" />
</template>

<script>
import VideoSurface from '../../components/video/VideoSurface.vue';

export default {
  name: 'ToolsVideoPage',
  components: { VideoSurface },
  data: function () { return { session: null }; },
  mounted: function () {
    var options = this.$page && this.$page.loadOptions ? this.$page.loadOptions : {};
    this.session = {
      // The native surface ABI intentionally uses a non-zero uint32 token.
      // Keep the JS session inside that range on both 32-bit S6 and 64-bit X7.
      generation: (Date.now() % 2147483646) + 1,
      source: String(options.path || ''),
      title: String(options.title || ''),
      initialPosition: Math.max(0, Number(options.position) || 0),
      initialPaused: !!options.paused,
      rotation: Number(options.rotation) || 0
    };
  },
  methods: {
    closePage: function () { if (this.$page && typeof this.$page.finish === 'function') this.$page.finish(); }
  }
};
</script>

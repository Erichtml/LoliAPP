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
      generation: Date.now(),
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

<template>
  <div class="root">
    <Gamer v-if="gameId==='gamer'" />
    <WuZiq v-if="gameId==='wuziq'" />
  </div>
</template>

<script>
import Gamer from './gamer.vue';
import WuZiq from './wuziq.vue';

export default {
  name: 'games_full',
  PAGE_KEY: 'apps_games_full',
  components: { Gamer, WuZiq },
  data() {
    var opts = {};
    try { opts = (this.$page && this.$page.options) ? this.$page.options : {}; } catch(e) {console.error(e)}
    return {
      gameId: opts.game || ''
    };
  },
  mounted() {
    try {
      var M = require('bridge');
      if (M.__pageContext) M.__pageContext.setPageId(this.$options.PAGE_KEY);
    } catch(e) {console.error(e)}
    try {
      var opts = (this.$page && this.$page.options) ? this.$page.options : {};
      if (opts.game && !this.gameId) this.gameId = opts.game;
    } catch(e) {console.error(e)}
  },
  methods: {
    onShow() {}
  }
};
</script>

<style scoped>
.root { width:100vw; height:100vh; flex:1; background-color:#06080d; }
.root:active { opacity: 1; }
</style>

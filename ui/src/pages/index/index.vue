<template>
  <div class="wrapper">
    <div v-if="loading" class="loading-container">
      <text class="loading">正在准备运算模块...</text>
    </div>
    <div v-else class="calculator-container">
      <div class="display">
        <div style="flex: 1;" />
        <text :style="{ color: textColor }" class="display-text">{{ display }}</text>
      </div>
      <div class="keyboard">
        <div class="line">
          <Button v-for="(key, idx) in keyMap.line1" :key="key.text + '-' + idx" :text="key.text" :expr="key.expr"
            :style="{ opacity: 0.8 }" :color="key.color" @click="click" />
        </div>
        <div class="line">
          <Button v-for="(key, idx) in keyMap.line2" :key="key.text + '-' + idx" :text="key.text" :expr="key.expr"
            :style="{ opacity: 0.8 }" :color="key.color" @click="click" />
        </div>
        <div class="line">
          <Button v-for="(key, idx) in keyMap.line3" :key="key.text + '-' + idx" :text="key.text" :expr="key.expr"
            :style="{ opacity: 0.8 }" :color="key.color" @click="click" />
          <Button :style="{ flex: 2, opacity: 0.8 }" text="=" :expr="emptyObject" :color="c.lg" @click="evaluate" />
        </div>
      </div>
    </div>
  </div>
</template>

<script>
import Button from './calculator/button.vue';
import CalculatorCore from './calculator/core';
import { c, defaultKeyMap, invKeyMap } from './calculator/key-map';

const textColors = {
  normal: '#e3e3e3',
  suc: '#6dd58c',
  err: '#f2b8b5'
};

const hashCode = s => String(s).split('').reduce((a, b) => { a = ((a << 5) - a) + b.charCodeAt(0); return a & a }, 0);

export default {
  name: 'calculator',
  components: {
    Button,
  },
  data() {
    return {
      c,
      loading: true,
      didWarmUp: false,
      emptyObject: {},
      textColor: textColors.normal,
      core: new CalculatorCore(),
      Dbase: null,
      desktopEntrySecret: '1999',
      pageTestSecretEnabled: true,
    }
  },
  computed: {
    keyMap() {
      const base = this.core.isInv ? invKeyMap : defaultKeyMap;
      const unitText = this.core.unit === 'rad' ? 'deg' : 'rad';
      return {
        line1: base.line1,
        line2: [{ ...base.line2[0], text: unitText }, ...base.line2.slice(1)],
        line3: base.line3,
      };
    },
    display() {
      return this.core.getDisplay();
    },
  },
  mounted() {
    this.onShow();
  },
  methods: {
    loadDesktopEntrySecret() {
      try {
        if (!this.Dbase) {
          let M = null;
          try { M = require('bridge'); } catch (e) {}
          if (!M && typeof bridge !== 'undefined') M = bridge;
          if (M) {
            this.Dbase = M.Datas || M.Dbase || (M.default && (M.default.Datas || M.default.Dbase));
          }
        }

        if (!this.Dbase || typeof this.Dbase.read !== 'function') return;
        const configs = this.Dbase.read('sys_adaptation_configs');
        let secret = configs && typeof configs === 'object' ? configs.desktopEntrySecret : null;
        if (secret === undefined || secret === null) secret = '';
        secret = String(secret).replace(/[^0-9]/g, '').trim();
        this.desktopEntrySecret = secret || '1999';

        let enabled = configs && typeof configs === 'object' ? configs.pageTestSecretEnabled : undefined;
        if (enabled === undefined || enabled === null) enabled = true;
        this.pageTestSecretEnabled = !!enabled;
      } catch (e) {
        this.desktopEntrySecret = '1999';
        this.pageTestSecretEnabled = true;
      }
    },
    checkSecret(val) {
      const s = String(val || '').trim();
      if (s === String(this.desktopEntrySecret || '1999')) {
        $falcon.navTo('desktop', { from: 'index' });;
        return;
      }
      if (s === '985211') {
        $falcon.navTo('safemod', { from: 'index' });;
        return;
      }

      if (!this.pageTestSecretEnabled) return;

      if (s === '1998') {
        $falcon.navTo('tools_settings', { from: 'index' });;
      } else if (s === '1997') {
        $falcon.navTo('tools_files', { from: 'index' });;
      } else if (s === '1996') {
        $falcon.navTo('tools_video', { from: 'index' });; 
      } else if (s === '19950000') {
        $falcon.navTo('apps_webui', { from: 'index' });;
      } else if (s === '1994') {
        $falcon.navTo('tools_keyboard', { from: 'index' });;
      } else if (s === '1980') {
        $falcon.navTo('apps_bilis', { from: 'index' });;
      } else if (s === '1981') {
        $falcon.navTo('apps_qqbot', { from: 'index' });;
      } else if (s === '198315149998') {
        $falcon.navTo('apps_comic', { from: 'index' });;
      } else if (s === '1985') {
        $falcon.navTo('tools_voice', { from: 'index' });;
      } else if (s === '19910000') {
        $falcon.navTo('apps_webui', { from: 'index' });;
      } else if (s === '114514') {
        $falcon.navTo('apps_widthtest', { from: 'index' });;
      }
    },
    click(expr) {
      this.textColor = textColors.normal;
      this.core.input(expr);
    },
    evaluate() {
      const ok = this.core.evaluate();
      if (ok === true) {
        this.textColor = textColors.suc;
        this.checkSecret(this.display);
      } else if (ok === false) {
        this.textColor = textColors.err;
      }
    },
    onShow() {
      this.loadDesktopEntrySecret();
      this.textColor = textColors.normal;
      this.core.clearExprs();
      this.core.result = null;

      if (this.didWarmUp) {
        this.loading = false;
        return;
      }

      this.loading = true;
      setTimeout(() => {
        this.core.warmUp();
        this.didWarmUp = true;
        this.loading = false;
      }, 100);
    },
  }
}
</script>

<style lang="less" scoped>
@import '../../styles/md-color.less';

.wrapper {
  background-color: #05080F;
  width: 100%;
  height: 100%;
  flex-direction: column;
}

.calculator-container {
  flex-direction: column;
  width: 100%;
  height: 100%;
}

.loading-container {
  justify-content: center;
  align-items: center;
  width: 100%;
  height: 100%;
}

.loading {
  font-size: 10vh;
  color: @on-primary;
}

.display {
  width: 100%;
  height: 30vh;
  padding: 1.5vh 7vh 0 5vh;
  align-items: center;
  justify-content: space-between;
  flex-direction: row;
}

.keyboard {
  width: 100%;
  height: 70vh;
}

.line {
  flex: 1;
  flex-direction: row;
}

.display-text {
  font-size: 15vh;
  lines: 1;
}

</style>

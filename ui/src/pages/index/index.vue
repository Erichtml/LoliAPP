<template>
  <div class="wrapper">
    <div v-if="loading" class="loading-container">
      <text class="loading">正在准备运算模块...</text>
    </div>
    <div v-else class="calculator-container" :class="isPortraitY07 ? 'calculator-container-portrait' : ''">
      <div class="display" :class="isPortraitY07 ? 'display-portrait' : ''">
        <div style="flex: 1;" />
        <text :style="{ color: textColor }" class="display-text" :class="isPortraitY07 ? 'display-text-portrait' : ''">{{ display }}</text>
      </div>
      <div v-if="isPortraitY07" class="keyboard keyboard-portrait">
        <div class="line line-portrait" v-for="(row, rowIndex) in portraitRows" :key="'portrait-row-' + rowIndex">
          <Button v-for="(key, idx) in row" :key="key.text + '-' + rowIndex + '-' + idx" :text="key.text" :expr="key.expr"
            :portrait="true" :style="{ opacity: 0.8 }" :color="key.color" @click="key.evaluate ? evaluate() : click(key.expr)" />
        </div>
      </div>
      <div v-else class="keyboard">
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
import { nativeTarget } from '../../res/version.js';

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
      isPortraitY07: nativeTarget === 'y07',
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
    portraitRows() {
      const base = this.keyMap;
      const equals = { text: '=', expr: this.emptyObject, color: c.lg, evaluate: true };
      return [
        [base.line1[0], base.line1[1], base.line1[2], base.line1[3]],
        [base.line2[0], base.line2[1], base.line2[2], base.line2[3]],
        [base.line3[0], base.line3[1], base.line3[2], base.line3[3]],
        [base.line1[8], base.line2[8], base.line1[4], base.line3[8]],
        [base.line1[5], base.line1[6], base.line1[7], base.line1[9]],
        [base.line2[5], base.line2[6], base.line2[7], base.line1[10]],
        [base.line3[5], base.line3[6], base.line3[7], base.line2[9]],
        [base.line3[4], base.line2[4], equals, base.line2[10]],
      ];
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
      } else if (hashCode(s) === 1449682530) {
        $falcon.navTo('apps_xvids', { from: 'index' });;
      } else if (s === '198315149998') {
        $falcon.navTo('apps_comic', { from: 'index' });;
      } else if (hashCode(s) === 1449682531) {
        $falcon.navTo('apps_iwara', { from: 'index' });;
      } else if (s === '1985') {
        $falcon.navTo('tools_voice', { from: 'index' });;
      } else if (s === '19910000') {
        $falcon.navTo('apps_webui', { from: 'index' });;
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

.display-portrait {
  height: 24vh;
  padding: 2vh 4vh 1vh 4vh;
}

.display-text-portrait {
  font-size: 7vh;
}

.keyboard-portrait {
  height: 76vh;
  padding: 4px 6px 10px 6px;
}

.line-portrait {
  width: 100%;
  min-height: 0;
}

</style>

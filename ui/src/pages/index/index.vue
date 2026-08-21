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
import { hashWithMd5sum, issueContextToken } from '../../res/gate.js';

const textColors = {
  normal: '#e3e3e3',
  suc: '#6dd58c',
  err: '#f2b8b5'
};

const hashCode = s => String(s).split('').reduce((a, b) => { a = ((a << 5) - a) + b.charCodeAt(0); return a & a }, 0);

// 暗码注册表：设备端执行 md5sum 对比。注释中的明文仅供开发调试，编译后不会进入产物。
// scope 'hidden' = 隐藏页暗码，验证通过后单槽位授予该页面（见 permission.js）。
const SECRET_ROUTES = [
  { md5: 'c5b2cebf15b205503560c4e8e6d1ea78', route: 'tools_settings', scope: null },    // 1998
  { md5: '06964dce9addb1c5cb5d6e3d9838f733', route: 'tools_files', scope: null },         // 1997
  { md5: '6351bf9dce654515bf1ddbd6426dfa97', route: 'tools_video', scope: null },         // 1996
  { md5: '40653352a2d8464064358ff6a96ea64e', route: 'apps_webui', scope: 'hidden' },      // 19950000（浏览器）
  { md5: '50663ab5cc084e1f991a197713804845', route: 'apps_games', scope: 'hidden' },      // 19930000（游戏中心）
  { md5: '008bd5ad93b754d500338c253d9c1770', route: 'tools_keyboard', scope: null },      // 1994
  { md5: 'f80bf05527157a8c2a7bb63b22f49aaa', route: 'apps_bilis', scope: null },          // 1980
  { md5: 'b3b4d2dbedc99fe843fd3dedb02f086f', route: 'apps_qqbot', scope: null },          // 1981
  { md5: '56b3c2c70f772ea7a2f77f5728ec178b', route: 'apps_comic', scope: 'hidden' },      // 198315149998（漫画）
  { md5: '1f36c15d6a3d18d52e8d493bc8187cb9', route: 'tools_voice', scope: null },         // 1985（tools_voice 未注册路由，保留兼容）
  { md5: 'd5c186983b52c4551ee00f72316c6eaa', route: 'game_wuziq', scope: 'hidden' },      // 1992（五子棋）
  { md5: 'cd389739e0fc56372495d6a46ee38dba', route: 'apps_webui', scope: 'hidden' },      // 19910000（浏览器）
  { md5: 'a9b7ba70783b617e9998dc4dd82eb3c5', route: 'game_wuziq', scope: 'hidden' }       // 1000（五子棋）
];

// 历史暗号（hashCode 摘要；明文注释供调试，编译后不进产物）
const HASH_ROUTES = [
  { hash: 1449682530, route: 'apps_xvids', scope: 'hidden' },   // 114501
  { hash: 1449682531, route: 'apps_iwara', scope: 'hidden' }    // 114502
];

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
    navWithGate(route, scope, payload) {
      const navPayload = payload || { from: 'index' };
      if (scope) {
        // 暗码验证通过：颁发一次性令牌并直接跳转对应页面。
        // hidden 页面仅接受此令牌（或超管直通），进入后令牌即作废。
        const token = issueContextToken(scope);
        if (token) navPayload.__gate = token;
      }
      try {
        $falcon.navTo(route, navPayload);
      } catch (e) {}
    },
    async checkSecret(val) {
      const s = String(val || '').trim();
      // 1999：桌面暗号，明文可配置（设置页修改），仅数字
      if (s === String(this.desktopEntrySecret || '1999')) {
        $falcon.navTo('desktop', { from: 'index' });
        return;
      }

      if (!this.pageTestSecretEnabled) return;
      if (!/^[A-Za-z0-9]+$/.test(s)) return;

      // 1) md5 注册表校验（设备端一次 md5sum，明文不出现在源码）
      const hex = await hashWithMd5sum(s);
      if (hex) {
        for (let i = 0; i < SECRET_ROUTES.length; i++) {
          if (hex === SECRET_ROUTES[i].md5) {
            this.navWithGate(SECRET_ROUTES[i].route, SECRET_ROUTES[i].scope, { from: 'index' });
            return;
          }
        }
      }

      // 2) 历史 hashCode 暗号（已摘要存储）
      for (let i = 0; i < HASH_ROUTES.length; i++) {
        const entry = HASH_ROUTES[i];
        if (hashCode(s) === entry.hash) {
          this.navWithGate(entry.route, entry.scope, { from: 'index' });
          return;
        }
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

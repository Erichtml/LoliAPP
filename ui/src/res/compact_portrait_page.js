import { nativeTarget } from './version.js';
import { createUiProfile, y07StaticProfile } from './ui_profile.js';

export function y07SemanticClasses(classNames) {
  var tokens = String(classNames || '').split(/\s+/).filter(Boolean);
  var joined = tokens.join('-').toLowerCase();
  var semantic = 'y07-type-body';
  if (/(^|-)(title|heading|name|logo)(-|$)/.test(joined)) semantic = 'y07-type-title';
  else if (/(^|-)(sub|subtitle|meta|desc|hint|time|status|label|badge|count|preview|unit)(-|$)/.test(joined)) semantic = 'y07-type-caption';
  return tokens.map(function (name) { return 'y07-' + name; }).concat([semantic]).join(' ');
}

export const compactPortraitPageMixin = {
  data() {
    return {
      compactPortrait: nativeTarget === 'y07',
      compactPortraitProfile: y07StaticProfile()
    };
  },
  mounted() {
    if (nativeTarget !== 'y07') return;
    try {
      var bridgeModule = null;
      try { bridgeModule = require('bridge'); } catch (e) {}
      var Shell = bridgeModule && bridgeModule.Shell ? bridgeModule.Shell : this.$Shell;
      if (Shell && typeof Shell.getScreenSize === 'function') {
        var profile = createUiProfile(Shell.getScreenSize() || {});
        this.compactPortraitProfile = profile;
        this.compactPortrait = profile.formFactor === 'compact-portrait';
      }
    } catch (e) {}
  },
  methods: {
    y07Classes(classNames) {
      if (!this.compactPortrait) return '';
      return y07SemanticClasses(classNames);
    },
    compactPortraitBack() {
      try { this.$falcon.finish(); } catch (e) {}
    }
  }
};

export function compactPortraitRootClass(enabled) {
  return enabled ? 'y07-portrait-page' : '';
}

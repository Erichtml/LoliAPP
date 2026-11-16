import { readLocalApps } from './other.js';
import { STANDALONE_APP_IDS, hasInstalledApp, standaloneInstalledFlags } from './app-registry.js';

export const installedAppsMixin = {
  data() {
    return { standaloneInstalled: standaloneInstalledFlags([]) };
  },
  methods: {
    refreshInstalledApps() {
      const apps = readLocalApps(this);
      this.standaloneInstalled = standaloneInstalledFlags(apps);
      return apps;
    },
    openStandaloneApp(type, payload) {
      const id = STANDALONE_APP_IDS[type];
      if (!id) return false;
      // A stale notification or a just-uninstalled tile must not navigate blindly.
      if (!hasInstalledApp(this.refreshInstalledApps(), id)) {
        if (typeof this.deskToast === 'function') this.deskToast('请先在应用商店安装该应用');
        else if (typeof $falcon !== 'undefined') $falcon.toast('请先在应用商店安装该应用');
        return true;
      }
      try {
        $falcon.navTo('falcon://' + id + '/index', payload && payload._aiChatId
          ? { chatId: String(payload._aiChatId) } : {});
      } catch (e) {
        if (typeof $falcon !== 'undefined') $falcon.toast('应用打开失败，请重试');
      }
      return true;
    }
  }
};

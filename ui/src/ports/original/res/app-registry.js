// Read the system's package registry, not an app-to-app mailbox.
export const STANDALONE_APP_IDS = {
  qq: '8001687764241360',
  rccws: '8001687764241359',
  assis: '8001687764241361'
};

export function parseInstalledApps(raw) {
  try {
    const value = typeof raw === 'string' ? JSON.parse(raw) : raw;
    const apps = Array.isArray(value) ? value : value && (Array.isArray(value.packages) ? value.packages : value.apps);
    return Array.isArray(apps) ? apps.filter(item => item && typeof item === 'object') : [];
  } catch (e) { return []; }
}

export function installedAppId(app) {
  return String(app && (app.appid || app.appId || app.id) || '').trim();
}

export function hasInstalledApp(apps, id) {
  return Array.isArray(apps) && apps.some(app => installedAppId(app) === String(id));
}

export function standaloneInstalledFlags(apps) {
  const flags = {};
  Object.keys(STANDALONE_APP_IDS).forEach(key => {
    flags[key] = hasInstalledApp(apps, STANDALONE_APP_IDS[key]);
  });
  return flags;
}

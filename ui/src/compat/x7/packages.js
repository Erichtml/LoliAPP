const packageRegistries = [
  '/userdata/miniapp/data/mini_app/pkg/packages.json',
  '/userdisk/secondary/miniapp/data/mini_app/pkg/packages.json',
  '/userdisk/miniapp/data/mini_app/pkg/packages.json'
];

export function readInstalledPackages(shell, parse) {
  for (const path of packageRegistries) {
    try {
      const response = shell.exec('cat ' + path + ' 2>/dev/null');
      const raw = String(response && typeof response === 'object' ? response.output || '' : response || '').trim();
      return parse(raw);
    } catch (_) {}
  }
  throw new Error('暂时无法读取应用列表');
}

export function pluginStorageKey(id, name) {
  if (typeof name !== 'string' || !/^[a-zA-Z0-9_.-]{1,64}$/.test(name)) {
    throw new TypeError('Invalid application storage key');
  }
  return 'lab_plugin:' + id + ':' + name;
}

export function createPluginContext({host, manager, id, storage, isCurrent}) {
  const key = name => pluginStorageKey(id, name);
  return Object.freeze({
    invalidate: () => { if (isCurrent()) host.invalidateCanvas(); },
    toast: message => host.toast(String(message)),
    goHome: () => isCurrent() && host.dispatchLoli('loliPage', 'desktop'),
    keyboard: (text, options) => isCurrent() ? manager.openKeyboard(text, options) : Promise.resolve(null),
    pickFile: () => isCurrent() ? host._services.pick('file') : Promise.resolve({status: 'cancelled'}),
    pickImage: () => isCurrent() ? host._services.pick('image') : Promise.resolve({status: 'cancelled'}),
    capture: () => isCurrent() ? host._services.capture() : Promise.resolve({status: 'cancelled'}),
    copy: text => host._services.copy(text),
    notify: notification => isCurrent() && host._services.notifications.push({...notification, route: id}),
    playVideo: (url, title) => isCurrent() && manager.openVideo(url, title),
    storage: Object.freeze({
      read: name => storage.read(key(name)),
      write: (name, value) => storage.write(key(name), value)
    })
  });
}

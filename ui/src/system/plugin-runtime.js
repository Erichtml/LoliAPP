import {validateAppPage} from './app-registry';
import {createPluginContext} from './plugin-context';

export function mountPlugin(app, manager, host, storage) {
  const {id} = app;
  const page = {_plugin: null, _labBootError: '', _labRunning: false};
  manager.pages[id] = page;
  const isCurrent = () => !manager.dead && manager.active === id && manager.pages[id] === page && page._labRunning;
  const context = createPluginContext({host, manager, id, storage, isCurrent});
  try {
    page._plugin = validateAppPage(app.create(context));
  } catch (error) {
    failPlugin(page, error, host);
  }
}

function failPlugin(page, error, host) {
  page._labBootError = String(error?.message || error);
  host.invalidateCanvas();
}

export function callPlugin(manager, page, hook, ...args) {
  const report = error => {
    if (!manager.dead && manager.get() === page) failPlugin(page, error, manager.host);
  };
  try {
    const result = page._plugin[hook]?.(...args);
    return result && typeof result.then === 'function' ? Promise.resolve(result).catch(report) : result;
  } catch (error) {
    report(error);
  }
}

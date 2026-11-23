import {validateBackground} from './background-apps';
import {memberAllows} from './membership';

export const APP_API_VERSION = 1;
const workspaces = ['shell', 'qq', 'capture', 'port'];
const shellRoutes = new Set(['desktop', 'apps', 'notifications', 'media', 'membership', 'system']);
const hooks = ['onResume', 'onPause', 'onClose', 'onTick', 'onAction'];

export function defineApp({apiVersion, id, name, icon = 'grid', aliases = '', create, background}) {
  if (apiVersion !== APP_API_VERSION || typeof create !== 'function') {
    throw new TypeError('Unsupported application API or missing create()');
  }
  return Object.freeze({apiVersion, id, name, icon, aliases, workspace: 'port', create, ...(background ? {background: validateBackground(background)} : {}), local: true});
}

export function validateAppPage(page) {
  if (!page || typeof page.render !== 'function' || hooks.some(key => page[key] != null && typeof page[key] !== 'function')) {
    throw new TypeError('Application must provide render() and valid lifecycle hooks');
  }
  return page;
}

export class AppRegistry {
  constructor(apps) {
    this.entries = new Map();
    for (const app of apps) {
      if (!app || typeof app.id !== 'string' || !/^[a-z][a-z0-9-]{0,47}$/.test(app.id) || shellRoutes.has(app.id) || typeof app.name !== 'string' || !app.name.trim() || !workspaces.includes(app.workspace)) {
        throw new TypeError('Invalid application descriptor: ' + app?.id);
      }
      if (this.entries.has(app.id)) throw new Error('Application already registered: ' + app.id);
      this.entries.set(app.id, Object.freeze({...app}));
    }
  }
  get(id) { return this.entries.get(id); }
  list() { return [...this.entries.values()]; }
  allowed(id, member) {
    const app = this.get(id);
    return !!app && (!app.tier || !!member && memberAllows(member.snapshot(), app.tier));
  }
  opensInPort(id) {
    const app = this.get(id);
    return !!app && (app.workspace === 'port' || app.legacyPort === true);
  }
}

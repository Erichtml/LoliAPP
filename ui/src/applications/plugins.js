import {builtinApps} from './catalog';
import {AppRegistry} from '../system/app-registry';

// Add build-time application descriptors here. The desktop and task switcher share this registry.
export const plugins = [];
export const createAppRegistry = () => new AppRegistry([...builtinApps, ...plugins]);

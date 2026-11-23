import {uiColors} from './theme';
import {Scene} from './scene';
import {failure, toast} from './feedback';

export function appFailure(portrait, message) {
  const scene = new Scene(portrait ? 280 : 936, portrait ? 936 : 280);
  scene.portrait = portrait;
  failure(scene, '应用暂时无法打开', message || '应用尚未就绪');
  return scene;
}

export function pluginScene(page, portrait, notification, keyboard) {
  const scene = new Scene(portrait ? 280 : 936, portrait ? 936 : 280);
  scene.portrait = portrait;
  try {
    const action = (name, value) => ({method: 'pluginAction', args: [name, value]});
    page._plugin.render(scene, {portrait, width: scene.w, height: scene.h, focusedField: keyboard?.portrait ? keyboard.field : undefined, appearance: scene.appearance, colors: uiColors, action});
    toast(scene, notification);
    return scene;
  } catch (error) {
    page._labBootError = String(error?.message || error);
    return appFailure(portrait, page._labBootError);
  }
}

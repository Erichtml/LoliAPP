import {Frame} from 'framelab';

// The Falcon native ABI uses negative layer IDs for orientation and snapshots.
export const display = Object.freeze({
  config: () => Frame.displayConfig(),
  start: (width, height) => Frame.start(width, height),
  stop: () => Frame.stop(),
  draw: (scene, portrait) => Frame.render(null, portrait ? -2 : -1, -1, 0, 0, scene),
  saveTask: id => Frame.render(null, -3, -1, 0, 0, id),
  dropTask: id => Frame.render(null, -4, -1, 0, 0, id),
  screenshot: path => Frame.capture(path),
  textMetrics: () => typeof Frame.measureText === 'function'
    ? request => Frame.measureText(JSON.stringify(request)) : null
});

// Falcon's diagnostic and fallback video pages still use native host surfaces.
export {Frame};

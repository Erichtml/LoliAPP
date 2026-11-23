import AI from '../ai/pages/apps/assis';
import CC from '../cc/pages/apps/rccws';
import Bili from '../bilibili/controller';
import Chaty from '../chaty/controller';
import Music from '../music/controller';
import Novel from '../novel/controller';
import Shop from '../shop/controller';
import Timetable from '../timetable/controller';
import {assistantScene, chatyScene} from './messaging';
import {mobilePortScene} from './mobile';
import {utilityScene} from './utilities';

// The old controllers retain their own internal state and hooks. Only this
// table binds their controllers and renderers to application IDs.
export const legacyApps = Object.freeze({
  assis: {controller: AI, render: assistantScene},
  rccws: {controller: CC, render: assistantScene},
  bilibili: {controller: Bili, render: mobilePortScene},
  chaty: {controller: Chaty, render: (host, id, page) => chatyScene(host, page)},
  music: {controller: Music, render: mobilePortScene},
  novel: {controller: Novel, render: mobilePortScene},
  shop: {controller: Shop, render: mobilePortScene},
  timetable: {controller: Timetable, render: (host, id, page) => host._loli?.orientation === 'portrait' ? utilityScene(host, id, page) : null},
  tools: {render: utilityScene},
  camera: {render: utilityScene},
  gallery: {render: utilityScene}
});

import {inputField,PORTRAIT_KEYBOARD_TOP} from '../../components/input-field';
import {APP_API_VERSION, defineApp} from '../../system/app-registry';
import {header, surface} from '../../components/chrome';
import {themeColor} from '../../components/theme';

const paper = themeColor('#101113', '#f4f5f8');
const textColor = themeColor('#eeeeee', '#262a34');
const hint = themeColor('#a7a7a7', '#626978');

export const notesApp = defineApp({
  apiVersion: APP_API_VERSION,
  id: 'notes',
  name: '备忘录',
  icon: 'note',
  aliases: 'notes beiwanglu bwl',
  create(context) {
    let text = String(context.storage.read('text') || '');
    return {
      async onAction(action) {
        if (action === 'back') return context.goHome();
        if (action !== 'edit') return;
        const value = await context.keyboard(text,{field:'notes-text',placeholder:'写下想记住的事情…'});
        if (value != null) {
          const next = String(value);
          context.storage.write('text', next);
          text = next;
        }
      },
      render(scene, {portrait, action, focusedField}) {
        const width = scene.w;
        const inset = portrait ? 12 : 24;
        const top = portrait ? 76 : 64;
        const height = portrait ? (focusedField==='notes-text' ? PORTRAIT_KEYBOARD_TOP - top - 10 : 816) : 200;
        const padding = portrait ? 14 : 20;
        const back = action('back');
        const edit = action('edit');
        scene.rect(0, 0, width, scene.h, paper);
        if (!portrait) header(scene);
        scene.iconButton('chevron', inset, portrait ? 12 : 8, 'portAction', back);
        scene.text('备忘录', portrait ? 62 : 72, 10, width - 120, 35, 20, textColor, {valign: 'center'});
        scene.iconButton('edit', width - (portrait ? 48 : 56), portrait ? 12 : 8, 'portAction', edit);
        surface(scene, inset, top, width - inset * 2, height);
        inputField(scene,'notes-text',text,portrait ? '暂无备忘录' : '轻触这里，写下想记住的事情…',
          inset + padding, top + padding, width - (inset + padding) * 2, height - padding * 2,
          portrait ? 17 : 18, textColor, hint, true);
        scene.hit(inset, top, width - inset * 2, height, 'portAction', edit);
      }
    };
  }
});

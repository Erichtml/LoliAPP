
import {themeColor} from '../../components/theme';

const settingsCard = themeColor('#24252d', '#ffffff');
const settingsInk = themeColor('#f0f0f4', '#242832');

const sources = [['qq', '笔上 QQ'], ['chaty', 'Chaty'], ['update', '软件更新']];
const modes = [['all', '横幅和列表'], ['history', '仅列表'], ['off', '关闭']];

export function drawNotificationSettings(scene, center, portrait) {
  const left = portrait ? 12 : 24;
  const width = scene.w - 2 * left;
  const top = portrait ? 318 : 103;
  const row = (title, y, height) => {
    scene.rect(left, y, width, height, settingsCard, 15);
    scene.text(title, left + 12, y + 5, portrait ? 168 : 300, portrait ? 30 : height - 10,
      16, settingsInk, {valign: 'center'});
  };
  row('全局横幅', top, portrait ? 50 : 38);
  scene.button(center.silent ? '已静音' : '已开启', scene.w - left - 100, top + 4,
    92, portrait ? 42 : 30, 'loliNotificationMute', null, !center.silent);
  const gap = portrait ? 100 : 42;
  sources.forEach(([id, title], index) => {
    const y = top + (portrait ? 62 : 44) + gap * index;
    row(title, y, portrait ? 88 : 38);
    const buttonWidth = portrait ? 76 : 116;
    const x = portrait ? left + 8 : scene.w - left - 3 * (buttonWidth + 4) - 4;
    modes.forEach(([mode, label], i) => {
      scene.button(label, x + i * (buttonWidth + 4), y + (portrait ? 42 : 4),
        buttonWidth, portrait ? 36 : 30, 'loliNotificationMode', {id, mode}, center.mode(id) === mode);
    });
  });
}

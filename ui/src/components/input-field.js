import {uiColors} from './theme';
import {textMetricsRevision} from './text-layout';
import {textRows} from './keyboard-text';

export const PORTRAIT_KEYBOARD_TOP = 594;

export function inputBottom(host, scene, id) {
  const keyboard = host._appPages?.keyboard;
  return scene.portrait && keyboard?.portrait && keyboard.field === id
    ? PORTRAIT_KEYBOARD_TOP : scene.h;
}

export function inputField(scene, id, value, placeholder, x, y, w, h, size, ink, muted, multiline = false) {
  const commandIndex = scene.commands.length;
  scene.text(value || placeholder, x, y, w, h, size, value ? ink : muted, {
    valign: multiline ? 'top' : 'center', wrap: multiline, lineHeight: multiline ? 26 : undefined, fixedBaseline: true
  });
  if (!scene.inputFields) scene.inputFields = {};
  scene.inputFields[id] = {x, y, w, h, size, ink, muted, placeholder, multiline, commandIndex};
}

export function paintFocusedInput(scene, keyboard, field, top) {
  const {x, y, w, h, size, ink, muted, placeholder, multiline} = field;
  const height = Math.min(h, top - y);
  if (height <= 0) return;
  const value = String(keyboard.text || '');
  const cursor = keyboard.cursor ?? value.length;
  const composing = keyboard.password ? '' : String(keyboard.preview || keyboard.composition || '');
  const lineHeight = multiline ? 26 : height;
  const width = multiline ? w - 3 : Infinity;
  const revision = textMetricsRevision();
  const cached = keyboard.inlineRows;
  const rows = cached && cached.value === value && cached.width === width && cached.size === size && cached.revision === revision
    ? cached.rows : textRows(multiline ? value : value.replace(/\n/g, ' '), width, size, keyboard.password);
  keyboard.inlineRows = {value, width, size, revision, rows};
  const rowIndex = Math.max(0, rows.findIndex(row => cursor >= row.start && cursor <= row.end));
  const caret = rows[rowIndex].cells.reduce((end, cell) => cell.end <= cursor ? cell.x + cell.w : end, 0);
  const scrollX = multiline ? 0 : Math.max(0, caret - w + (composing ? Math.min(w / 2, composing.length * size) : 5));
  const scrollY = multiline ? Math.max(0, (rowIndex + 1) * lineHeight - height) : 0;
  const [start, end] = keyboard.range?.() || [cursor, cursor];
  scene.withClip([x, y, w, height], () => {
    if (!value && !composing && placeholder) scene.text(placeholder, x + 4, y, w - 4, lineHeight, size, muted, {valign:'center',fixedBaseline:true});
    const first = Math.floor(scrollY / lineHeight);
    for (let i = first; i < Math.min(rows.length, first + Math.ceil(height / lineHeight) + 1); i++) {
      const row = rows[i], rowY = y + i * lineHeight - scrollY;
      const cells = row.cells.filter(cell => cell.x + cell.w >= scrollX && cell.x < scrollX + w);
      for (const cell of cells) {
        const cellX = x + cell.x - scrollX;
        if (start !== end && cell.start >= start && cell.end <= end) scene.rect(cellX, rowY, cell.w, lineHeight, uiColors.raised, 2);
        scene.text(cell.label, cellX, rowY, cell.w + 8, lineHeight, size, ink, {valign:'center',fixedBaseline:true});
        scene.hit(cellX, rowY, cell.w / 2, lineHeight, 'portAction', {method:'canvasKeyboard', args:['position',cell.start]});
        scene.hit(cellX + cell.w / 2, rowY, cell.w / 2, lineHeight, 'portAction', {method:'canvasKeyboard', args:['position',cell.end]});
      }
      if (i === rowIndex) {
        const caretX = Math.min(x + w - 2, x + caret - scrollX);
        if (composing) scene.text(composing, caretX + 2, rowY, w, lineHeight, size, muted, {valign:'center',fixedBaseline:true});
        scene.rect(caretX, rowY + (lineHeight - size) / 2, 1.5, size, ink, 1);
      }
      const tailX = Math.max(x, x + row.width - scrollX);
      if (tailX < x + w) scene.hit(tailX, rowY, x + w - tailX, lineHeight, 'portAction', {method:'canvasKeyboard', args:['position',row.end]});
    }
  });
}

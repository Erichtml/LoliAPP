export function normalizeKeyboardInputMode(value) {
  var mode = String(value || 'text').toLowerCase();
  if (mode === 'cn') mode = 'chinese';
  if (mode === 'en' || mode === 'url' || mode === 'email') mode = 'english';
  if (mode === 'numeric' || mode === 'tel') mode = 'number';
  return ['text', 'chinese', 'english', 'number', 'password'].indexOf(mode) >= 0 ? mode : 'text';
}

export function chooseKeyboardLayout(inputMode, rememberedLayout) {
  var mode = normalizeKeyboardInputMode(inputMode);
  if (mode === 'number') return 'num';
  if (mode === 'password' || mode === 'english') return 'en';
  if (mode === 'chinese') return 'cn';
  return ['cn', '9', 'en'].indexOf(rememberedLayout) >= 0 ? rememberedLayout : 'cn';
}

export function calculateKeyboardLayout(screenWidth) {
  var width = Math.max(1, Number(screenWidth) || 960);
  var left = Math.round(width * 0.38);
  left = Math.max(220, Math.min(380, left));
  if (left >= width - 240) left = Math.max(180, width - 240);
  // Falcon compiles this app against a 936px design viewport, then scales it
  // to the actual framebuffer. Keep the sizing rule in physical logical
  // pixels, but convert the result back into design coordinates for styles.
  var designWidth = 936;
  var scale = designWidth / width;
  var styleLeft = Math.round(left * scale);
  return {
    screenWidth: width,
    leftWidth: left,
    keyboardWidth: Math.max(1, width - left),
    styleViewportWidth: designWidth,
    styleLeftWidth: styleLeft,
    styleKeyboardWidth: Math.max(1, designWidth - styleLeft),
    compact: width < 760
  };
}

export function normalizeKeyboardScreen(width, height, rotation) {
  var w = Math.max(1, Number(width) || 960);
  var h = Math.max(1, Number(height) || 266);
  var r = Number(rotation) || 0;
  // Shell may expose the physical portrait framebuffer on a 90/270-degree
  // dictionary pen. Keyboard layout is authored in Falcon's landscape logic
  // coordinates, so normalize only that unambiguous portrait response.
  if ((r === 90 || r === 270) && w < h) {
    var swap = w;
    w = h;
    h = swap;
  }
  return { width: w, height: h };
}

export function extractKeyboardTouchPoint(event) {
  var source = event || {};
  var touches = source.changedTouches || source.touches || (source.detail && (source.detail.changedTouches || source.detail.touches));
  var point = touches && touches.length ? touches[0] : source;
  var x = Number(point && (point.pageX !== undefined ? point.pageX
    : (point.screenX !== undefined ? point.screenX : point.clientX)));
  var y = Number(point && (point.pageY !== undefined ? point.pageY
    : (point.screenY !== undefined ? point.screenY : point.clientY)));
  return { x: isFinite(x) ? x : 0, y: isFinite(y) ? y : 0 };
}

export function beginKeyPress(id, label, character, event, now) {
  var point = extractKeyboardTouchPoint(event);
  return {
    id: String(id || ''),
    label: String(label === undefined || label === null ? '' : label),
    character: character === true,
    startX: point.x,
    startY: point.y,
    x: point.x,
    y: point.y,
    cancelled: false,
    startedAt: Number(now) || Date.now()
  };
}

export function moveKeyPress(state, event, cancelDistance) {
  if (!state || !state.id) return state;
  var point = extractKeyboardTouchPoint(event);
  var dx = point.x - state.startX;
  var dy = point.y - state.startY;
  var limit = Math.max(12, Number(cancelDistance) || 30);
  return Object.assign({}, state, {
    x: point.x,
    y: point.y,
    cancelled: state.cancelled || Math.sqrt(dx * dx + dy * dy) > limit
  });
}

export function finishKeyPress(state, cancelled) {
  return {
    commit: !!(state && state.id && !state.cancelled && cancelled !== true),
    id: state && state.id ? state.id : '',
    label: state && state.label ? state.label : ''
  };
}

export function moveCursorByVisualLine(content, cursor, direction, columns) {
  var text = String(content || '');
  var pos = Math.max(0, Math.min(text.length, Number(cursor) || 0));
  var width = Math.max(4, Number(columns) || 24);
  var starts = [0];
  var column = 0;
  for (var i = 0; i < text.length; i++) {
    if (text[i] === '\n') {
      starts.push(i + 1);
      column = 0;
    } else {
      column++;
      if (column >= width && i + 1 < text.length && text[i + 1] !== '\n') {
        starts.push(i + 1);
        column = 0;
      }
    }
  }
  var row = 0;
  for (var rowIndex = 1; rowIndex < starts.length && starts[rowIndex] <= pos; rowIndex++) row = rowIndex;
  var wantedRow = direction === 'up' ? row - 1 : (direction === 'down' ? row + 1 : row);
  if (wantedRow < 0) return 0;
  if (wantedRow >= starts.length) return text.length;
  var visualColumn = Math.max(0, pos - starts[row]);
  var targetStart = starts[wantedRow];
  var targetEnd = wantedRow + 1 < starts.length ? starts[wantedRow + 1] : text.length;
  if (targetEnd > targetStart && text[targetEnd - 1] === '\n') targetEnd--;
  return Math.min(targetEnd, targetStart + visualColumn);
}

function keyboardGlyphWidth(character, fontSize) {
  var value = String(character || '');
  var size = Math.max(8, Number(fontSize) || 16);
  if (!value) return 0;
  var code = value.codePointAt ? value.codePointAt(0) : value.charCodeAt(0);
  // Falcon's monospace font keeps ASCII close to 0.6em while CJK, emoji and
  // full-width punctuation occupy one em. The layout and hit tester share this
  // estimate, so cursor dragging remains stable even without DOM measurement.
  if (code <= 0x7f) return size * 0.6;
  if ((code >= 0xff61 && code <= 0xff9f) || (code >= 0x2000 && code <= 0x206f)) return size * 0.65;
  return size;
}

export function buildKeyboardDisplayLayout(content, cursor, options) {
  var text = String(content || '');
  var config = options && typeof options === 'object' ? options : {};
  var maxChars = Math.max(32, Number(config.maxChars) || 360);
  var width = Math.max(32, Number(config.width) || 320);
  var fontSize = Math.max(8, Number(config.fontSize) || 16);
  var markerWidth = Math.max(0, Number(config.markerWidth) || 0);
  var caret = Math.max(0, Math.min(text.length, Number(cursor) || 0));
  var sliceStart = 0;
  if (text.length > maxChars) {
    sliceStart = Math.max(0, caret - Math.floor(maxChars / 2));
    sliceStart = Math.min(sliceStart, text.length - maxChars);
    // Never split a surrogate pair at the beginning of the render window.
    if (sliceStart > 0 && /[\uDC00-\uDFFF]/.test(text.charAt(sliceStart))) sliceStart--;
  }
  var sliceEnd = Math.min(text.length, sliceStart + maxChars);
  if (sliceEnd < text.length && /[\uD800-\uDBFF]/.test(text.charAt(sliceEnd - 1))) sliceEnd--;

  var rows = [];
  var row = null;
  var startRow = function (start, prefixMarker) {
    var initialX = prefixMarker ? markerWidth : 0;
    return {
      start: start,
      end: start,
      breakType: 'end',
      prefixMarker: !!prefixMarker,
      glyphs: [],
      boundaries: [{ index: start, x: initialX }],
      width: initialX
    };
  };
  row = startRow(sliceStart, sliceStart > 0);

  var index = sliceStart;
  while (index < sliceEnd) {
    var first = text.charCodeAt(index);
    var units = first >= 0xD800 && first <= 0xDBFF && index + 1 < sliceEnd
      && text.charCodeAt(index + 1) >= 0xDC00 && text.charCodeAt(index + 1) <= 0xDFFF ? 2 : 1;
    var character = text.slice(index, index + units);
    if (character === '\n') {
      row.end = index;
      row.breakType = 'newline';
      rows.push(row);
      index += units;
      row = startRow(index, false);
      continue;
    }
    var glyphWidth = keyboardGlyphWidth(character, fontSize);
    if (row.glyphs.length && row.width + glyphWidth > width) {
      row.end = index;
      row.breakType = 'wrap';
      rows.push(row);
      row = startRow(index, false);
    }
    var glyphStart = index;
    index += units;
    row.glyphs.push({ text: character, start: glyphStart, end: index, x: row.width, width: glyphWidth });
    row.width += glyphWidth;
    row.end = index;
    row.boundaries.push({ index: index, x: row.width });
  }
  row.end = Math.max(row.end, sliceEnd);
  rows.push(row);

  return {
    textLength: text.length,
    sliceStart: sliceStart,
    sliceEnd: sliceEnd,
    hasPrefixMarker: sliceStart > 0,
    hasSuffixMarker: sliceEnd < text.length,
    width: width,
    rows: rows
  };
}

export function cursorIndexFromDisplayPoint(layout, x, y, options) {
  var source = layout && typeof layout === 'object' ? layout : { rows: [], sliceStart: 0, sliceEnd: 0 };
  var rows = Array.isArray(source.rows) ? source.rows : [];
  if (!rows.length) return Math.max(0, Number(source.sliceStart) || 0);
  var config = options && typeof options === 'object' ? options : {};
  var lineHeight = Math.max(1, Number(config.lineHeight) || 22);
  var scrollTop = Math.max(0, Number(config.scrollTop) || 0);
  var localX = Number(x);
  var localY = Number(y) + scrollTop;
  if (!isFinite(localX)) localX = 0;
  if (!isFinite(localY)) localY = 0;
  var rowIndex = Math.floor(localY / lineHeight);
  rowIndex = Math.max(0, Math.min(rows.length - 1, rowIndex));
  var boundaries = rows[rowIndex].boundaries || [];
  if (!boundaries.length) return Math.max(0, Number(rows[rowIndex].start) || 0);
  var nearest = boundaries[0];
  var nearestDistance = Math.abs(localX - Number(nearest.x || 0));
  for (var i = 1; i < boundaries.length; i++) {
    var distance = Math.abs(localX - Number(boundaries[i].x || 0));
    if (distance < nearestDistance) {
      nearest = boundaries[i];
      nearestDistance = distance;
    }
  }
  return Math.max(Number(source.sliceStart) || 0,
    Math.min(Number(source.sliceEnd) || 0, Number(nearest.index) || 0));
}

export function trimFrequencyMap(source, keep) {
  var limit = Math.max(1, Number(keep) || 1);
  var rows = [];
  var map = source && typeof source === 'object' ? source : {};
  for (var key in map) {
    if (!Object.prototype.hasOwnProperty.call(map, key)) continue;
    rows.push({ key: key, count: Math.max(0, Number(map[key]) || 0) });
  }
  rows.sort(function (a, b) { return b.count - a.count; });
  var result = {};
  for (var i = 0; i < rows.length && i < limit; i++) result[rows[i].key] = rows[i].count;
  return result;
}

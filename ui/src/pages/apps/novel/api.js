// novel/api.js — novel.vue 的数据层（仿 wyyyy/netease.js 的兄弟模块模式）。
// 从 fanqie.vue 平移来的容错解析逻辑：walkJson 深搜、目录双源合并、正文提取等
// 全部保持原行为，保证与旧番茄页共享同一套 fq_* 缓存数据的兼容性。

export function buildQuery(params) {
  var parts = [];
  if (!params) return '';
  for (var k in params) {
    if (!Object.prototype.hasOwnProperty.call(params, k)) continue;
    var v = params[k];
    if (v === undefined || v === null) continue;
    parts.push(encodeURIComponent(k) + '=' + encodeURIComponent(String(v)));
  }
  return parts.length ? ('?' + parts.join('&')) : '';
}

export function apiUrl(apiBase, path, params) {
  return String(apiBase || '').replace(/\/+$/, '') + path + buildQuery(params);
}

export function resText(r) {
  if (!r) return '';
  if (typeof r.text === 'function') return r.text();
  return r.body || r._body || '';
}

export function parseApiJson(res) {
  var txt = resText(res);
  if (!txt) return null;
  try { return JSON.parse(txt); } catch (e) { return null; }
}

export function apiOk(payload) {
  return !!(payload && (payload.code === 200 || payload.code === 1));
}

export function apiErrorMessage(payload) {
  if (!payload) return '请求失败';
  if (payload.data && payload.data.error) return payload.data.error;
  if (payload.data && payload.data.msg) return payload.data.msg;
  return payload.error || payload.msg || payload.detail || '请求失败';
}

export function walkJson(value, handler) {
  var stack = [value];
  while (stack.length) {
    var current = stack.pop();
    handler(current);
    if (Array.isArray(current)) {
      for (var i = current.length - 1; i >= 0; i--) stack.push(current[i]);
    } else if (current && typeof current === 'object') {
      for (var key in current) {
        if (!Object.prototype.hasOwnProperty.call(current, key)) continue;
        stack.push(current[key]);
      }
    }
  }
}

// 依次尝试候选接口：404 或网络错误才落到下一个（fanqie.vue apiGetCandidates 原逻辑）
export function fetchCandidates(Fetch, apiBase, candidates, timeout) {
  var idx = 0;
  var lastErr = null;
  var lastRes = null;
  function runNext() {
    if (idx >= candidates.length) {
      if (lastErr) throw lastErr;
      return lastRes;
    }
    var current = candidates[idx++] || {};
    return Fetch.fetch(apiUrl(apiBase, current.path, current.params || null), { method: 'GET', timeout: timeout || 20 })
      .then(function (res) {
        lastRes = res;
        if (res && (res.ok || res.status !== 404)) return res;
        return runNext();
      })
      .catch(function (err) {
        lastErr = err;
        return runNext();
      });
  }
  return runNext();
}

export function normalizeSearchResults(payload) {
  var list = [];
  if (!apiOk(payload) || !payload.data) return list;
  var sourceList = [];
  if (Array.isArray(payload.data)) sourceList = payload.data;
  else if (payload.data && Array.isArray(payload.data.books)) sourceList = payload.data.books;
  if (!sourceList.length) return list;
  for (var i = 0; i < sourceList.length; i++) {
    var b = sourceList[i] || {};
    list.push({
      id: String(b.book_id || b.bookId || b.id || ''),
      name: String(b.title || b.book_name || b.bookName || b.name || ''),
      author: String(b.author || ''),
      desc: String(b.description || b.abstract || b.book_abstract_v2 || b.book_abstract || ''),
      cover: String(b.cover_url || b.thumb_url || b.audio_thumb_url_hd || b.cover || ''),
      status: String(b.status || b.category || '')
    });
  }
  return list.filter(function (item) { return item.id && item.name; });
}

// /novel/recommend 的 data.sections[].books 字段名与搜索不同（book_id/thumb_url）
export function normalizeRecommendSections(payload) {
  var sections = [];
  if (!apiOk(payload) || !payload.data || !Array.isArray(payload.data.sections)) return sections;
  for (var i = 0; i < payload.data.sections.length; i++) {
    var sec = payload.data.sections[i] || {};
    var books = [];
    var rows = Array.isArray(sec.books) ? sec.books : [];
    for (var j = 0; j < rows.length; j++) {
      var b = rows[j] || {};
      var item = {
        id: String(b.book_id || b.bookId || b.id || ''),
        name: String(b.book_name || b.title || b.name || ''),
        author: String(b.author || ''),
        desc: String(b.abstract || b.description || ''),
        cover: String(b.thumb_url || b.cover_url || b.cover || ''),
        status: String(b.category || b.status || '')
      };
      if (item.id && item.name) books.push(item);
    }
    if (books.length) sections.push({ key: String(sec.key || sec.title || i), title: String(sec.title || ''), books: books });
  }
  return sections;
}

export function extractCatalogRows(payload, source) {
  var rows = [];
  if (!apiOk(payload) || !Array.isArray(payload.data)) return rows;
  for (var i = 0; i < payload.data.length; i++) {
    var item = payload.data[i] || {};
    var idx = parseInt(item.index, 10);
    if (isNaN(idx) || idx < 1) idx = i + 1;
    rows.push({
      index: idx,
      item_id: String(item.item_id || ''),
      title: String(item.title || ''),
      volume: String(item.volume || ''),
      source: source
    });
  }
  rows.sort(function (a, b) { return a.index - b.index; });
  return rows;
}

// mcp 提供正文 item_id，orz 提供听书音频 item_id，按 1-based index 合并
export function mergeCatalogs(mcpRows, orzRows) {
  var mcpMap = {};
  var orzMap = {};
  var maxIndex = 0;
  var i = 0;
  for (i = 0; i < mcpRows.length; i++) {
    mcpMap[mcpRows[i].index] = mcpRows[i];
    if (mcpRows[i].index > maxIndex) maxIndex = mcpRows[i].index;
  }
  for (i = 0; i < orzRows.length; i++) {
    orzMap[orzRows[i].index] = orzRows[i];
    if (orzRows[i].index > maxIndex) maxIndex = orzRows[i].index;
  }
  var out = [];
  for (i = 1; i <= maxIndex; i++) {
    var mcp = mcpMap[i] || null;
    var orz = orzMap[i] || null;
    if (!mcp && !orz) continue;
    var title = '';
    if (mcp && mcp.title) title = mcp.title;
    else if (orz && orz.title) title = orz.title;
    else title = '第' + i + '章';
    out.push({
      id: mcp && mcp.item_id ? mcp.item_id : '',
      audioId: orz && orz.item_id ? orz.item_id : (mcp && mcp.item_id ? mcp.item_id : ''),
      title: title,
      audioTitle: orz && orz.title ? orz.title : title,
      volume: orz && orz.volume ? orz.volume : '',
      content: ''
    });
  }
  return out;
}

export function extractDirectoryRows(payload) {
  var rows = [];
  var base = payload && payload.data !== undefined ? payload.data : payload;
  walkJson(base, function (node) {
    if (!node || Array.isArray(node) || typeof node !== 'object') return;
    var itemId = node.item_id || node.itemId || node.chapter_id || node.chapterId || '';
    var title = node.title || node.chapter_title || node.item_title || node.name || '';
    if (!itemId || !title) return;
    var idx = parseInt(
      node.index || node.chapter_index || node.order || node.seq || node.idx || node.chapter_order,
      10
    );
    rows.push({
      index: isNaN(idx) ? 0 : idx,
      item_id: String(itemId),
      title: String(title),
      volume: String(node.volume || node.volume_name || node.volume_title || '')
    });
  });
  var seen = {};
  var normalized = [];
  for (var i = 0; i < rows.length; i++) {
    var key = rows[i].item_id;
    if (!key || seen[key]) continue;
    seen[key] = true;
    normalized.push(rows[i]);
  }
  var hasRealIndex = normalized.some(function (item) { return item.index > 0; });
  if (!hasRealIndex) {
    for (var j = 0; j < normalized.length; j++) normalized[j].index = j + 1;
  }
  normalized.sort(function (a, b) { return a.index - b.index; });
  return normalized;
}

export function extractChapterContentText(payload) {
  if (!payload) return '';
  if (payload.data && typeof payload.data.content === 'string') return payload.data.content;
  var base = payload && payload.data !== undefined ? payload.data : payload;
  var content = '';
  walkJson(base, function (node) {
    if (content || !node || Array.isArray(node) || typeof node !== 'object') return;
    var value = node.content || node.chapter_content || node.text || node.body || node.article_content || '';
    if (typeof value === 'string' && value.trim()) content = value;
  });
  return content;
}

export function formatChapterContent(rawText) {
  if (!rawText) return '（空白章节）';
  var text = String(rawText);
  text = text.replace(/\r\n?/g, '\n');
  text = text.replace(/<br\s*\/?\s*>/gi, '\n');
  text = text.replace(/<\/p\s*>/gi, '\n\n');
  text = text.replace(/<p(?:\s[^>]*)?>/gi, '');
  text = text.replace(/<[^>]+>/g, '');
  text = text.replace(/&nbsp;/gi, ' ');
  text = text.replace(/&quot;/gi, '"');
  text = text.replace(/&#39;/g, "'");
  text = text.replace(/&lt;/gi, '<');
  text = text.replace(/&gt;/gi, '>');
  text = text.replace(/&amp;/gi, '&');
  var lines = text.split('\n');
  var result = [];
  for (var i = 0; i < lines.length; i++) {
    var line = lines[i].trim();
    if (line.length > 0) result.push('　　' + line);
  }
  return result.length ? result.join('\n\n') : '（空白章节）';
}

export function formatMs(ms) {
  if (!ms || ms <= 0) return '00:00';
  var sec = Math.floor(ms / 1000);
  return Math.floor(sec / 60).toString().padStart(2, '0') + ':' + Math.floor(sec % 60).toString().padStart(2, '0');
}

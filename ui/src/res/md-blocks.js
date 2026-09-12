/**
 * md-blocks.js — Markdown + LaTeX 手动渲染解析器（AI 聊天 / AI 伴学共用）
 *
 * 在 HaaS 受限标签（div/text/image/latex）下把模型输出解析成结构化的
 * block 数组，由页面模板逐块渲染：
 *   line        → 段落行（含 segments：text/bold/italic/bold_italic/strike/mark/link/code/latex/image_url）
 *   code        → 多行代码块（含语言标签 lang）
 *   latex_block → 独立公式（$$...$$ 或 \[...\]）
 *   image       → 图片（<image>标签</image>、裸图片 URL、![alt](url)、image_url 数组项）
 *   table       → 表格（header + rows + allRows）
 *   mcq         → [MCQ] 选择题块
 *   suggest     → [SUGGEST] 追问建议块
 *   hr          → 分隔线
 *   spacer      → 空行占位
 */
import { createChatImageUrl } from './base.js';

function emptyLine(role) {
  return {
    type: 'line',
    variant: 'paragraph',
    role: role || 'assistant',
    prefix: '',
    segments: [{ type: 'text', text: '' }]
  };
}

function isImageUrl(u) {
  if (!u || typeof u !== 'string') return false;
  if (/^https?:\/\/.+\.(png|jpe?g|gif|webp|bmp)(\?.*)?$/i.test(u)) return true;
  if (/^file:\/\/.+\.(png|jpe?g|gif|webp|bmp)$/i.test(u)) return true;
  return false;
}

function isLikelyLatex(text) {
  var source = String(text || '').trim();
  return !!source && /\\[a-zA-Z]+|[_^{}]|=|\+|-|\*|\/|<|>/.test(source);
}

function isSimpleInlineMath(text) {
  var s = String(text || '').trim();
  if (!s) return false;
  if (/^[0-9]$/.test(s)) return true;
  if (/^[a-zA-Z]$/.test(s)) return true;
  if (/^[a-zA-Z]{2,3}$/.test(s)) return true;
  return false;
}

/**
 * 把纯文本片段里的裸 URL 拆成 link / image_url 段。
 */
function splitBareUrls(parts) {
  var out = [];
  for (var i = 0; i < parts.length; i++) {
    var p = parts[i];
    if (!p || p.type !== 'text' || !p.text) {
      out.push(p);
      continue;
    }
    var re = /(https?:\/\/[^\s<>"')\]]+)/g;
    var last = 0;
    var m;
    var any = false;
    while ((m = re.exec(p.text)) !== null) {
      any = true;
      if (m.index > last) out.push({ type: 'text', text: p.text.slice(last, m.index) });
      var url = m[1];
      if (isImageUrl(url)) out.push({ type: 'image_url', url: url });
      else out.push({ type: 'link', text: url, url: url });
      last = m.index + m[0].length;
    }
    if (!any) {
      out.push(p);
    } else if (last < p.text.length) {
      out.push({ type: 'text', text: p.text.slice(last) });
    }
  }
  return out;
}

function parseMarkdownTextSegments(text) {
  var source = String(text || '');
  var parts = [];
  // 顺序：***加粗斜体*** → ~~删除线~~ → ==高亮== → **加粗** → *斜体*
  var regex = /\*\*\*([^\n]+?)\*\*\*|~~([^\n]+?)~~|==([^\n]+?)==|\*\*([^\n]+?)\*\*|\*([^\n]+?)\*/g;
  var lastIndex = 0;
  var match;
  while ((match = regex.exec(source))) {
    if (match.index > lastIndex) {
      parts.push({ type: 'text', text: source.slice(lastIndex, match.index) });
    }
    if (match[1]) {
      parts.push({ type: 'bold_italic', text: match[1] });
    } else if (match[2]) {
      parts.push({ type: 'strike', text: match[2] });
    } else if (match[3]) {
      parts.push({ type: 'mark', text: match[3] });
    } else if (match[4]) {
      parts.push({ type: 'bold', text: match[4] });
    } else if (match[5]) {
      parts.push({ type: 'italic', text: match[5] });
    }
    lastIndex = regex.lastIndex;
  }
  if (lastIndex < source.length) {
    parts.push({ type: 'text', text: source.slice(lastIndex) });
  }
  if (parts.length === 0) parts.push({ type: 'text', text: source });
  return parts;
}

function isBareLatexCandidate(text) {
  var source = String(text || '').trim();
  if (!source || source.length > 120) return false;
  if (/[\u3400-\u9fff]/.test(source)) return false;
  if (/https?:\/\//i.test(source)) return false;
  if (/^[\[]{2}[\s\S]*[\]]{2}$/.test(source) && !/\\[a-zA-Z]+|[_^]|[=+\-*\/<>]/.test(source)) return false;

  var hasCommand = /\\[a-zA-Z]+/.test(source);
  var hasScript = /[_^]/.test(source);
  var hasMathOp = /\d\s*[=+\-*\/<>]\s*\d|[A-Za-z]\s*[=+\-*\/<>]\s*[A-Za-z0-9\\]/.test(source);
  var hasBraceGroup = /\{[^{}]+\}/.test(source);
  var plainWords = source.replace(/\\[a-zA-Z]+/g, ' ').match(/[A-Za-z]{2,}/g) || [];

  if (plainWords.length > 6 && !hasCommand && !hasScript && !hasMathOp) return false;
  if (hasCommand) return true;
  if (hasScript) return true;
  if (hasMathOp) return true;
  if (hasBraceGroup && (hasCommand || hasScript || hasMathOp)) return true;
  return false;
}

function parseInlineSegments(text, enableLatex) {
  var source = String(text || '');
  var parts = [];
  // 提取 \(...\)、![alt](url)、[text](url)、$...$、`code`
  var regex = /\\\(([\s\S]+?)\\\)|!\[([^\]]*)\]\(([^)]+)\)|\[([^\]]+)\]\(([^)]+)\)|\$([^\$\n]+?)\$|`([^`\n]+?)`/g;
  var lastIndex = 0;
  var match;
  while ((match = regex.exec(source))) {
    if (match.index > lastIndex) {
      parts = parts.concat(parseMarkdownTextSegments(source.slice(lastIndex, match.index)));
    }
    if (match[1]) {
      if (enableLatex) parts.push({ type: 'latex', value: match[1].trim(), display: 'inline' });
      else parts.push({ type: 'text', text: '\\(' + match[1] + '\\)' });
    } else if (match[2] !== undefined && match[3]) {
      parts.push({ type: 'image_url', url: match[3] });
    } else if (match[4] && match[5]) {
      parts.push({ type: 'link', text: match[4], url: match[5] });
    } else if (match[6]) {
      var inner = match[6].trim();
      if (enableLatex && (isLikelyLatex(inner) || isSimpleInlineMath(inner))) parts.push({ type: 'latex', value: inner, display: 'inline' });
      else parts.push({ type: 'text', text: '$' + match[6] + '$' });
    } else if (match[7]) {
      parts.push({ type: 'code', text: match[7] });
    }
    lastIndex = regex.lastIndex;
  }
  if (lastIndex < source.length) {
    parts = parts.concat(parseMarkdownTextSegments(source.slice(lastIndex)));
  }
  parts = splitBareUrls(parts);
  if (parts.length === 0) parts.push({ type: 'text', text: source });
  return parts;
}

function buildLineBlock(role, variant, text, prefix, enableLatex, indent) {
  var segments = [];
  var source = String(text || '');
  var trimmedSource = source.trim();
  var blockLatex = trimmedSource.match(/^\$\$([\s\S]+)\$\$$|^\\\[([\s\S]+)\\\]$/);
  if (enableLatex && blockLatex) {
    var formula = (blockLatex[1] || blockLatex[2] || '').trim();
    if (formula) segments.push({ type: 'latex', value: formula, display: 'block' });
  } else if (enableLatex && isBareLatexCandidate(trimmedSource)) {
    segments.push({ type: 'latex', value: trimmedSource, display: 'inline' });
  } else {
    segments = parseInlineSegments(source, enableLatex);
  }
  return {
    type: 'line',
    role: role,
    variant: variant || 'paragraph',
    prefix: prefix || '',
    segments: segments,
    indent: indent || 0
  };
}

// ── 表格 ────────────────────────────────────────────────

function cleanCellText(c) {
  var s = String(c || '').trim();
  s = s.replace(/^[\s*_~`$]+|[\s*_~`$]+$/g, '');
  return s;
}

function parseTableRow(line) {
  var s = String(line || '').trim();
  if (s.charAt(0) === '|') s = s.slice(1);
  if (s.charAt(s.length - 1) === '|') s = s.slice(0, -1);
  var cells = s.split('|');
  var out = [];
  for (var i = 0; i < cells.length; i++) out.push(cleanCellText(cells[i]));
  return out;
}

function isTableSeparator(line) {
  if (!line || typeof line !== 'string') return false;
  var s = line.trim();
  if (s.indexOf('-') === -1) return false;
  return /^\|?[\s:\-|]+\|[\s:\-|]*$/.test(s);
}

/**
 * 从 lines[i] 开始解析表格（lines[i] 为表头行，lines[i+1] 为分隔行）。
 * 返回新循环下标（最后一行消费到的下标），并 push table block。
 */
function appendTableBlock(blocks, lines, i, role) {
  var headerCells = parseTableRow(lines[i]);
  var rows = [];
  var j = i + 2;
  while (j < lines.length) {
    var rl = lines[j].trim();
    if (!rl || rl.charAt(0) !== '|') break;
    rows.push(parseTableRow(rl));
    j++;
  }
  var allRows = [headerCells].concat(rows);
  blocks.push({ type: 'table', role: role, header: headerCells, rows: rows, allRows: allRows });
  return j - 1;
}

function appendMarkdownBlocks(blocks, text, enableLatex, role) {
  var source = String(text || '').replace(/\r\n/g, '\n');
  var lines = source.split('\n');
  for (var i = 0; i < lines.length; i++) {
    var line = lines[i];
    var trimmed = line.trim();
    if (!trimmed) {
      if (blocks.length > 0 && blocks[blocks.length - 1].type !== 'spacer') blocks.push({ type: 'spacer' });
      continue;
    }

    // 表格：当前行以 | 开头且下一行是分隔行
    if (line.charAt(0) === '|' && i + 1 < lines.length && isTableSeparator(lines[i + 1])) {
      i = appendTableBlock(blocks, lines, i, role);
      continue;
    }

    if (/^(-{3,}|\*{3,}|_{3,})$/.test(trimmed)) {
      blocks.push({ type: 'hr', role: role });
      continue;
    }

    // 单行图片：<image>标签</image> / 裸图片 URL / ![alt](url)
    var singleImgMatch = line.match(/^<image>([\s\S]*?)<\/image>$/);
    if (singleImgMatch) {
      blocks.push({ type: 'image', role: role, src: createChatImageUrl(singleImgMatch[1] || '') });
      continue;
    }
    var mdImgMatch = trimmed.match(/^!\[([^\]]*)\]\(([^)]+)\)$/);
    if (mdImgMatch) {
      blocks.push({ type: 'image', role: role, src: mdImgMatch[2] });
      continue;
    }
    var bareImgMatch = trimmed.match(/^(https?:\/\/[^\s]+)$/);
    if (bareImgMatch && isImageUrl(bareImgMatch[1])) {
      blocks.push({ type: 'image', role: role, src: bareImgMatch[1] });
      continue;
    }

    var headingMatch = trimmed.match(/^(#{1,6})\s+(.+)$/);
    if (headingMatch) {
      var level = headingMatch[1].length;
      if (level > 6) level = 6;
      blocks.push(buildLineBlock(role, 'heading' + level, headingMatch[2], '', enableLatex));
      continue;
    }

    var quoteMatch = line.match(/^(\s*)(>+)\s?(.*)$/);
    if (quoteMatch) {
      var quoteIndent = Math.floor((quoteMatch[1] || '').length / 2) + Math.max(0, quoteMatch[2].length - 1) * 2;
      blocks.push(buildLineBlock(role, 'quote', quoteMatch[3], '', enableLatex, quoteIndent));
      continue;
    }

    var unorderedMatch = line.match(/^(\s*)[-*]\s+(.+)$/);
    if (unorderedMatch) {
      var indent1 = Math.floor(unorderedMatch[1].length / 2);
      var taskMatch = unorderedMatch[2].match(/^\[([ xX])\]\s*(.*)$/);
      if (taskMatch) {
        var done = taskMatch[1].toLowerCase() === 'x';
        blocks.push(buildLineBlock(role, 'list', taskMatch[2], done ? '☑ ' : '☐ ', enableLatex, indent1));
      } else {
        blocks.push(buildLineBlock(role, 'list', unorderedMatch[2], '• ', enableLatex, indent1));
      }
      continue;
    }

    var orderedMatch = line.match(/^(\s*)(\d+)\.\s+(.+)$/);
    if (orderedMatch) {
      var indent2 = Math.floor(orderedMatch[1].length / 2);
      blocks.push(buildLineBlock(role, 'list', orderedMatch[3], orderedMatch[2] + '. ', enableLatex, indent2));
      continue;
    }

    blocks.push(buildLineBlock(role, 'paragraph', line, '', enableLatex));
  }
}

function parseMcqBlock(text) {
  var mcqLines = String(text || '').trim().split('\n');
  var question = [];
  var options = [];
  for (var i = 0; i < mcqLines.length; i++) {
    var line = mcqLines[i].trim();
    if (!line) continue;
    var optMatch = line.match(/^([A-Z])[\.、]\s*(.+)$/);
    if (optMatch) options.push({ label: optMatch[1], text: optMatch[2] });
    else question.push(line);
  }
  return { question: question.join('\n'), options: options };
}

function parseSuggestBlock(text) {
  var suggestLines = String(text || '').trim().split('\n');
  var suggests = [];
  for (var j = 0; j < suggestLines.length; j++) {
    var sline = suggestLines[j].trim();
    if (!sline) continue;
    var sugMatch = sline.match(/^[-*]\s*(.+)$/);
    if (sugMatch) suggests.push(sugMatch[1]);
    else suggests.push(sline);
  }
  return suggests;
}

function appendParsedBlocks(blocks, text, enableLatex, role) {
  var source = String(text || '');
  var regex = /<image>([\s\S]*?)<\/image>|```([a-zA-Z0-9_\-\+]+)?\n?([\s\S]*?)```|~~~([a-zA-Z0-9_\-\+]*)\n?([\s\S]*?)~~~|\$\$([\s\S]*?)\$\$|\\\[([\s\S]*?)\\\]|\[MCQ\]([\s\S]*?)\[\/MCQ\]|\[SUGGEST\]([\s\S]*?)\[\/SUGGEST\]/g;
  var lastIndex = 0;
  var match;
  while ((match = regex.exec(source))) {
    if (match.index > lastIndex) {
      appendMarkdownBlocks(blocks, source.slice(lastIndex, match.index), enableLatex, role);
    }
    if (match[1] !== undefined) {
      blocks.push({ type: 'image', role: role, src: createChatImageUrl(match[1] || '') });
    } else if (match[3] !== undefined) {
      blocks.push({ type: 'code', role: role, lang: match[2] || '', text: match[3] || '' });
    } else if (match[5] !== undefined) {
      blocks.push({ type: 'code', role: role, lang: match[4] || '', text: match[5] || '' });
    } else if (match[6] !== undefined && enableLatex) {
      blocks.push({ type: 'latex_block', role: role, value: match[6].trim() });
    } else if (match[7] !== undefined && enableLatex) {
      blocks.push({ type: 'latex_block', role: role, value: match[7].trim() });
    } else if (match[8] !== undefined) {
      var mcq = parseMcqBlock(match[8]);
      blocks.push({ type: 'mcq', role: role, question: mcq.question, options: mcq.options });
    } else if (match[9] !== undefined) {
      blocks.push({ type: 'suggest', role: role, suggests: parseSuggestBlock(match[9]) });
    } else {
      appendMarkdownBlocks(blocks, match[0], enableLatex, role);
    }
    lastIndex = regex.lastIndex;
  }
  if (lastIndex < source.length) {
    appendMarkdownBlocks(blocks, source.slice(lastIndex), enableLatex, role);
  }
}

/**
 * 把一条消息的 content 解析为渲染 block 列表。
 * @param {string|Array} content  消息内容（字符串或 [{type:'text'|'image_url'}] 数组）
 * @param {string} role           'user' | 'assistant'
 * @returns {Array} block 数组
 */
export function parseMdContent(content, role) {
  var targetRole = role || 'assistant';
  if (!content) return [emptyLine(targetRole)];
  if (Array.isArray(content)) {
    var parts = [];
    for (var i = 0; i < content.length; i++) {
      var item = content[i];
      if (item && item.type === 'text' && item.text) {
        appendParsedBlocks(parts, item.text, true, targetRole);
      } else if (item && item.type === 'image_url' && item.image_url && item.image_url.url) {
        parts.push({ type: 'image', role: targetRole, src: item.image_url.url });
      }
    }
    if (parts.length === 0) parts.push(emptyLine(targetRole));
    return parts;
  }
  var blocks = [];
  appendParsedBlocks(blocks, String(content), true, targetRole);
  return blocks;
}

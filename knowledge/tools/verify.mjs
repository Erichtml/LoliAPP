#!/usr/bin/env node
/**
 * 知识库自检：确认 knowledge/architecture/*.md 里的 `路径:行号` 引用仍然有效。
 *
 * 为什么需要它：
 *   知识库过期比没有知识库更危险 —— 过期的路径和行号会把改代码的 AI 引到错误位置。
 *   每次改完源代码或知识库，跑一遍这个脚本。
 *
 * 判定口径：
 *   - STALE_RANGE（真问题）：文件找得到，但引用的行号超出该文件当前行数，或区间反了。
 *     → 说明目标文件改动过，文档里的行号已经对不上，必须修。
 *   - UNRESOLVED（提示）：路径解析不到。可能确实是写错了，也可能只是文档用了简写
 *     （如 `calculator/core.js`、`desktop-upgrade/README.md`）。列出但不判失败。
 *   - JSON_INVALID（真问题）：knowledge 下任何 .json 语法错误。
 *
 * 用法：
 *   node knowledge/tools/verify.mjs
 *   node knowledge/tools/verify.mjs --strict   # UNRESOLVED 也算失败
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const KNOWLEDGE = path.resolve(HERE, '..');
const REPO = path.resolve(KNOWLEDGE, '..');           // loli/
const PARENT = path.resolve(REPO, '..');              // 笔上QQ（父仓库，含 integrations/ 与 test/）
const ARCH = path.join(KNOWLEDGE, 'architecture');

const strict = process.argv.includes('--strict');

// 查找引用时的候选根目录（按优先级）
const ROOTS = [
  REPO,
  PARENT,
  path.join(REPO, 'ui', 'src'),
  path.join(REPO, 'ui'),
  path.join(PARENT, 'integrations', 'loliapp'),
];

const REF_RE = /`([A-Za-z0-9_./\-\[\]]+\.(?:m?js|vue|json|md|ps1|cpp|h|css|less|txt|so|amr|conf|yml|yaml))(?::(\d+)(?:-(\d+))?)?`/g;

function resolveRef(relPath) {
  // knowledge 自身内部引用跳过
  if (/^(architecture|guardrails|index|tools)\//.test(relPath)) return { kind: 'internal' };
  // 裸文件名不做文件级校验
  if (!relPath.includes('/')) return { kind: 'bare' };

  for (const root of ROOTS) {
    const abs = path.join(root, relPath);
    if (fs.existsSync(abs) && fs.statSync(abs).isFile()) return { kind: 'found', abs };
  }
  return { kind: 'unresolved' };
}

function countLines(file) {
  try {
    return fs.readFileSync(file, 'utf8').split('\n').length;
  } catch {
    return -1;
  }
}

const stale = [];        // 行号越界 —— 必须修
const unresolved = [];   // 路径解析不到 —— 提示
const jsonProblems = [];
let checked = 0, okRefs = 0, bareRefs = 0, internalRefs = 0;

if (!fs.existsSync(ARCH)) {
  console.error('找不到 architecture 目录:', ARCH);
  process.exit(1);
}

const mdFiles = fs.readdirSync(ARCH).filter((f) => f.endsWith('.md')).sort();

for (const mdName of mdFiles) {
  const mdPath = path.join(ARCH, mdName);
  const lines = fs.readFileSync(mdPath, 'utf8').split('\n');

  lines.forEach((text, i) => {
    const lineNo = i + 1;
    REF_RE.lastIndex = 0;
    let m;
    while ((m = REF_RE.exec(text)) !== null) {
      const [, relPath, startStr, endStr] = m;
      if (relPath.startsWith('http') || relPath.startsWith('/')) continue;

      checked++;
      const r = resolveRef(relPath);

      if (r.kind === 'internal') { internalRefs++; continue; }
      if (r.kind === 'bare') { bareRefs++; continue; }
      if (r.kind === 'unresolved') {
        unresolved.push({ mdName, lineNo, ref: relPath });
        continue;
      }

      if (startStr) {
        const total = countLines(r.abs);
        const start = Number(startStr);
        const end = endStr ? Number(endStr) : start;

        if (total < 0) { unresolved.push({ mdName, lineNo, ref: relPath, why: 'READ_FAILED' }); continue; }
        if (end < start) { stale.push({ mdName, lineNo, ref: `${relPath}:${start}-${end}`, why: 'REVERSED_RANGE' }); continue; }
        if (start > total) { stale.push({ mdName, lineNo, ref: `${relPath}:${start}`, why: `LINE_OUT_OF_RANGE(file has ${total})` }); continue; }
        if (end > total) { stale.push({ mdName, lineNo, ref: `${relPath}:${start}-${end}`, why: `END_LINE_OUT_OF_RANGE(file has ${total})` }); continue; }
      }

      okRefs++;
    }
  });
}

// JSON 语法自检
function walkJson(dir) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, e.name);
    if (e.isDirectory()) walkJson(full);
    else if (e.name.endsWith('.json')) {
      try {
        JSON.parse(fs.readFileSync(full, 'utf8'));
      } catch (err) {
        jsonProblems.push({ file: path.relative(KNOWLEDGE, full), err: String(err.message).slice(0, 160) });
      }
    }
  }
}
walkJson(KNOWLEDGE);

// ── 报告 ──
console.log('=== 知识库自检 ===');
console.log(`文档 ${mdFiles.length} 个: ${mdFiles.join(', ')}`);
console.log(`引用 ${checked} 处 = 通过 ${okRefs} + 行号过期 ${stale.length} + 未解析 ${unresolved.length} + 裸名 ${bareRefs} + 内部 ${internalRefs}`);

if (stale.length) {
  console.log('\n--- 行号过期（真问题，必须修）---');
  for (const s of stale) console.log(`  ${s.mdName}:${s.lineNo}  ${s.ref}  -> ${s.why}`);
}

if (unresolved.length) {
  const byDoc = new Map();
  for (const u of unresolved) {
    if (!byDoc.has(u.mdName)) byDoc.set(u.mdName, []);
    byDoc.get(u.mdName).push(u.ref);
  }
  console.log('\n--- 未解析路径（多为简写，建议补全或忽略）---');
  for (const [doc, refs] of byDoc) {
    console.log(`  ${doc}: ${[...new Set(refs)].join(', ')}`);
  }
}

console.log(`\nJSON: ${jsonProblems.length === 0 ? '全部有效' : jsonProblems.length + ' 个有问题'}`);
for (const p of jsonProblems) console.log(`  ${p.file}: ${p.err}`);

const hardFail = stale.length + jsonProblems.length;
const softFail = unresolved.length;

if (hardFail > 0) {
  console.log(`\n结果: FAIL (行号过期 ${stale.length} / JSON ${jsonProblems.length})`);
  process.exit(1);
}
if (strict && softFail > 0) {
  console.log(`\n结果: FAIL (--strict 模式，未解析 ${softFail} 处)`);
  process.exit(1);
}
console.log('\n结果: PASS');
process.exit(0);

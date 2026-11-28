// 离线验收：用仓库外的课件包跑一遍答案解析，统计每门课的覆盖。
// 用法：node tools/verify-packages.mjs <课件包根目录> [--answers]
// 目录结构要保留站点的路径，例如 <根>/mzl/GWB12121029/index.html。
// 课件包不放进仓库。可读答案数低于 tools/expected.json 时以退出码 1 结束。

import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, relative, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const GPBB = require('../analyze.js');

const root = process.argv[2];
if (!root || root.startsWith('--')) {
  console.error('用法：node tools/verify-packages.mjs <课件包根目录> [--answers]');
  process.exit(1);
}
const verbose = process.argv.includes('--answers');

function walk(dir) {
  const out = [];
  for (const name of readdirSync(dir)) {
    const full = join(dir, name);
    if (statSync(full).isDirectory()) out.push(...walk(full));
    else out.push(full);
  }
  return out;
}

const files = new Map(
  walk(root).map((file) => ['/' + relative(root, file).split('\\').join('/'), file]),
);
const read = (path) => readFileSync(files.get(path), 'utf8');

const totals = { questions: 0, answered: 0, choice: 0, filled: 0, raw: 0 };
const results = [];

for (const entryPath of [...files.keys()].filter((path) => /index\.html?$/i.test(path)).sort()) {
  const entryHtml = read(entryPath);
  const plan = GPBB.collectEntry(entryPath, entryHtml);
  const name = entryPath.split('/')[2];
  const texts = new Map();
  for (const path of plan.scripts) if (files.has(path)) texts.set(path, read(path));
  if (plan.questionUrl && files.has(plan.questionUrl)) texts.set(plan.questionUrl, read(plan.questionUrl));

  let result;
  try {
    result = GPBB.analyzePackage({ entryPath, entryHtml, files: texts });
  } catch (error) {
    console.log(`${name.padEnd(13)} ${plan.kind.padEnd(8)} 失败：${error.message}`);
    results.push({ name, kind: plan.kind, failed: error.message });
    continue;
  }
  if (result.kind === 'unity') {
    console.log(`${name.padEnd(13)} unity    网页里没有判分脚本，只能查题干和提交`);
    continue;
  }

  const answers = [...result.answers.values()];
  const choice = answers.filter((answer) => answer.startsWith('正确选项')).length;
  const filled = answers.filter((answer) => answer.startsWith('填写')).length;
  const raw = answers.filter((answer) => answer.startsWith('判分条件')).length;
  const dropped = result.diagnostics.dropped.length;
  const row = { name, questions: result.questions.length, readable: choice + filled, raw, dropped };
  results.push(row);
  totals.questions += row.questions;
  totals.answered += answers.length;
  totals.choice += choice;
  totals.filled += filled;
  totals.raw += raw;
  console.log(
    `${name.padEnd(13)} ${plan.kind.padEnd(8)} 题=${String(row.questions).padStart(2)}` +
    ` 有答案=${String(answers.length).padStart(2)} 选项=${String(choice).padStart(2)}` +
    ` 填写=${String(filled).padStart(2)} 仅条件=${String(raw).padStart(2)}` +
    `${dropped ? ` 对不上=${dropped}` : ''} 题干=${result.diagnostics.hasQuestionFile ? 'y' : 'n'}`,
  );
  if (verbose) {
    for (const [index, answer] of [...result.answers].slice(0, 40)) {
      console.log(`    ${index + 1}. ${answer.slice(0, 96)}`);
    }
  }
}

console.log(`\n合计 题=${totals.questions} 有答案=${totals.answered} 选项=${totals.choice} 填写=${totals.filled} 仅条件=${totals.raw}`);

const baselinePath = join(dirname(fileURLToPath(import.meta.url)), 'expected.json');
let baseline = null;
try {
  baseline = JSON.parse(readFileSync(baselinePath, 'utf8')).courses;
} catch {
  console.log('没有 tools/expected.json，跳过覆盖对比。');
}

if (baseline) {
  const regressions = [];
  const changes = [];
  for (const row of results) {
    if (row.failed) {
      regressions.push(`${row.name} 解析失败：${row.failed}`);
      continue;
    }
    const expected = baseline[row.name];
    if (!expected) {
      changes.push(`${row.name} 不在基线里`);
      continue;
    }
    if (row.readable < expected.readable) {
      regressions.push(`${row.name} 可读答案 ${row.readable} < 基线 ${expected.readable}`);
    }
    if (row.questions !== expected.questions) {
      changes.push(`${row.name} 题数 ${expected.questions} → ${row.questions}`);
    }
  }
  for (const [name, expected] of Object.entries(baseline)) {
    if (!results.some((row) => row.name === name)) changes.push(`${name} 本次没有跑到`);
  }
  if (changes.length) console.log(`\n与基线不同（课件可能改版）：\n  ${changes.join('\n  ')}`);
  if (regressions.length) {
    console.log(`\n覆盖下降：\n  ${regressions.join('\n  ')}`);
    process.exit(1);
  }
  console.log('\n覆盖不低于基线。');
}

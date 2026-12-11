#!/usr/bin/env node
/**
 * 校验惠城指标真源 hc-viz/data.js（L1）
 * 用法: node validate_data.js <仓库目录>
 * 退出码 0=通过, 1=有错误
 *
 * 校验什么：结构字段是否齐全、枚举是否合法、双期是否分层、期次日期是否可解析。
 * 不校验什么：不判断数字真伪（真伪靠报告里的来源 URL），也不校验 model.js。
 */
const fs = require('fs');
const path = require('path');

const repo = process.argv[2] || '.';
const file = path.join(repo, 'hc-viz', 'data.js');

const errs = [];
const warns = [];
const err = m => errs.push(m);
const warn = m => warns.push(m);

if (!fs.existsSync(file)) {
  console.error(`缺少文件: ${file}`);
  process.exit(1);
}

const src = fs.readFileSync(file, 'utf8');
const win = {};
try {
  new Function('window', src)(win);
} catch (e) {
  console.error(`data.js 执行失败（语法或运行错误）: ${e.message}`);
  process.exit(1);
}

const { HC_OFFICIAL, HC_CURRENT, HC_ASOF, HC_POP } = win;

const STATUS_OFFICIAL = new Set(['good', 'warn', 'flat', 'bad']);
const STATUS_CURRENT = new Set(['b', 'n', 'g']);
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
// 核验时刻允许精确到分：同一天会核多次，只到日无法区分上午与下午的快照
const DATETIME_RE = /^\d{4}-\d{2}-\d{2}( \d{2}:\d{2})?$/;

function need(cond, msg) { if (!cond) err(msg); }

// 1) 顶层三件套
need(HC_OFFICIAL && Array.isArray(HC_OFFICIAL.metrics), 'HC_OFFICIAL.metrics 缺失或不是数组');
need(HC_CURRENT && Array.isArray(HC_CURRENT.metrics), 'HC_CURRENT.metrics 缺失或不是数组');
need(HC_ASOF && typeof HC_ASOF === 'object', 'HC_ASOF 缺失');

// 2) 2025 官方口径
if (HC_OFFICIAL && Array.isArray(HC_OFFICIAL.metrics)) {
  need(HC_OFFICIAL.period, 'HC_OFFICIAL.period 缺失');
  const ids = HC_OFFICIAL.metrics.map(m => m.id);
  new Set(ids).size !== ids.length && err('HC_OFFICIAL 存在重复 id');
  HC_OFFICIAL.metrics.forEach((m, i) => {
    const tag = `HC_OFFICIAL[${i}](${m.id || '无id'})`;
    ['id', 'k', 'v', 'status', 'detail'].forEach(f => need(m[f], `${tag} 缺字段 ${f}`));
    need(STATUS_OFFICIAL.has(m.status), `${tag} status 非法: ${m.status}`);
    // 指标卡要能渲染：sub 或 tag 至少有一个
    need(m.sub || m.tag, `${tag} 至少需要 sub 或 tag 之一用于卡片第二行`);
  });
}

// 3) 2026 当期
if (HC_CURRENT && Array.isArray(HC_CURRENT.metrics)) {
  ['period', 'periodShort', 'released_at', 'source'].forEach(f =>
    need(HC_CURRENT[f], `HC_CURRENT 缺字段 ${f}`));
  need(DATE_RE.test(HC_CURRENT.released_at || ''), `HC_CURRENT.released_at 格式应为 YYYY-MM-DD，实为 ${HC_CURRENT.released_at}`);
  const ids = HC_CURRENT.metrics.map(m => m.id);
  new Set(ids).size !== ids.length && err('HC_CURRENT 存在重复 id');
  HC_CURRENT.metrics.forEach((m, i) => {
    const tag = `HC_CURRENT[${i}](${m.id || '无id'})`;
    ['id', 'k', 'yoy', 'status', 'note'].forEach(f => need(m[f], `${tag} 缺字段 ${f}`));
    need(STATUS_CURRENT.has(m.status), `${tag} status 非法（应为 b/n/g）: ${m.status}`);
    need(/^[+-]?[0-9]/.test(String(m.yoy)), `${tag} yoy 不是数字形态: ${m.yoy}`);
  });
  // 目标对照
  if (Array.isArray(HC_CURRENT.targets)) {
    HC_CURRENT.targets.forEach((t, i) => {
      ['k', 'goal', 'actual', 'gap'].forEach(f =>
        need(t[f], `HC_CURRENT.targets[${i}] 缺字段 ${f}`));
    });
  }
}

// 4) 期次汇总
if (HC_ASOF && typeof HC_ASOF === 'object') {
  ['official', 'current'].forEach(f => {
    need(DATE_RE.test(HC_ASOF[f] || ''), `HC_ASOF.${f} 格式应为 YYYY-MM-DD，实为 ${HC_ASOF[f]}`);
  });
  need(DATETIME_RE.test(HC_ASOF.checked || ''), `HC_ASOF.checked 格式应为 YYYY-MM-DD 或 YYYY-MM-DD HH:MM，实为 ${HC_ASOF.checked}`);
  // 当期截止不应晚于核验日
  if (DATE_RE.test(HC_ASOF.current || '') && DATETIME_RE.test(HC_ASOF.checked || '')) {
    if (HC_ASOF.current > HC_ASOF.checked.slice(0, 10)) err(`HC_ASOF.current(${HC_ASOF.current}) 晚于 checked(${HC_ASOF.checked.slice(0, 10)})`);
  }
  if (DATE_RE.test(HC_ASOF.official || '') && DATE_RE.test(HC_ASOF.current || '')) {
    if (HC_ASOF.official >= HC_ASOF.current) warn(`HC_ASOF.official(${HC_ASOF.official}) 不早于 current(${HC_ASOF.current})，请确认两期是否真的分层`);
  }
  need(HC_ASOF.note, 'HC_ASOF.note 缺失（需说明两期不可比较）');
}

// 5) 人口背景（报告页要用）
if (HC_POP && typeof HC_POP === 'object') {
  ['pop', 'urban'].forEach(f => need(HC_POP[f], `HC_POP 缺字段 ${f}`));
} else {
  warn('HC_POP 缺失：报告页人口背景说明将无法渲染');
}

// 6) 两期 id 必须互斥（同 id 跨期共用会让按 id 取数静默命中旧期）
if (HC_OFFICIAL && HC_CURRENT) {
  const off = new Set(HC_OFFICIAL.metrics.map(m => m.id));
  const collide = HC_CURRENT.metrics.map(m => m.id).filter(id => off.has(id));
  if (collide.length) err(`两期共用 id ${collide.length} 个（${collide.join('、')}）：当期 id 必须带期次后缀，如 _2609`);

  const offK = new Set(HC_OFFICIAL.metrics.map(m => m.k));
  const curK = new Set(HC_CURRENT.metrics.map(m => m.k));
  const missing = [...offK].filter(k => !curK.has(k));
  if (missing.length > 3) warn(`当期缺少年度指标 ${missing.length} 项（${missing.join('、')}），确认是否为不公布的季报项`);
}

// 输出
console.log('='.repeat(52));
if (HC_OFFICIAL) console.log(`2025 全年口径: ${HC_OFFICIAL.metrics.length} 项`);
if (HC_CURRENT) console.log(`当期口径: ${HC_CURRENT.period} · ${HC_CURRENT.metrics.length} 项 · 发布 ${HC_CURRENT.released_at}`);
if (HC_CURRENT && HC_CURRENT.targets) console.log(`目标对照: ${HC_CURRENT.targets.length} 项`);
if (HC_ASOF) console.log(`期次: 官方 ${HC_ASOF.official} / 当期 ${HC_ASOF.current} / 核验 ${HC_ASOF.checked}`);
console.log('='.repeat(52));

warns.forEach(w => console.log('  [提示]', w));
if (errs.length) {
  console.log('校验失败:');
  errs.forEach(e => console.log('  -', e));
  process.exit(1);
}
console.log('✅ 校验通过：结构与枚举合法、两期分层清楚、期次日期可解析');

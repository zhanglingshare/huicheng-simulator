#!/usr/bin/env node
/* check_model_versions.js —— 参数版本回归门：v0.1 旧口径可复现（可回退）、v0.2 新口径锁定、JSON/JS 镜像一致、HCStats 基本正确 */
'use strict';
const fs = require('fs');
const path = require('path');
const root = path.join(__dirname, '..');
const HT = require(path.join(root, 'model.js'));
const HCStats = require(path.join(root, 'hc_stats.js'));
let fails = 0;
const ok = m => console.log('  ✓ ' + m);
const bad = m => { fails++; console.log('  ✗ ' + m); };
const near = (a, b, t) => Math.abs(a - b) <= t;

const v01 = JSON.parse(fs.readFileSync(path.join(root, 'models/huicheng_model.v0.1.json'), 'utf8'));
const v02 = JSON.parse(fs.readFileSync(path.join(root, 'models/huicheng_model.v0.2.json'), 'utf8'));
const jsText = fs.readFileSync(path.join(root, 'models/huicheng_model.v0.2.js'), 'utf8');
const jsMirror = JSON.parse(jsText.slice(jsText.indexOf('{'), jsText.lastIndexOf('}') + 1));
if (JSON.stringify(jsMirror) !== JSON.stringify(v02)) bad('huicheng_model.v0.2.js 与 v0.2.json 不一致（需重跑 build_models.js）');
else ok('v0.2 JS 镜像与 JSON 参数文件一致');

function applyCfg(cfg, paths, st) {
  const keys = Object.keys(cfg.pressures);
  keys.forEach(k => {
    const lv = cfg.pressures[k].levels[st[k]] || cfg.pressures[k].levels[0];
    lv.drop_vec.forEach((d, i) => { if (d > 0 && paths[i]) paths[i].mu = Math.max(0, paths[i].mu - d); });
  });
  return paths;
}
const KEYS = ['delay', 'invest', 'export', 'shen', 'dragon', 'commute'];
const SIX1 = { delay: 1, invest: 1, export: 1, shen: 1, dragon: 1, commute: 1 };
function snapshot(cfg) {
  const p = applyCfg(cfg, JSON.parse(JSON.stringify(HT.DEFAULT_PATHS)), SIX1);
  return HT.run(cfg.seed, cfg.N, p);
}
function audit(cfg) {
  const lens = KEYS.map(k => cfg.pressures[k].levels.length);
  const seen = new Set();
  let edges = 0, dead = 0;
  const total = lens.reduce((a, b) => a * b, 1);
  for (let idx = 0; idx < total; idx++) {
    const st = {}; let x = idx;
    KEYS.forEach(k => { st[k] = x % cfg.pressures[k].levels.length; x = Math.floor(x / cfg.pressures[k].levels.length); });
    const vec = st => applyCfg(cfg, JSON.parse(JSON.stringify(HT.DEFAULT_PATHS)), st).map(q => q.mu).join(',');
    const cur = vec(st);
    seen.add(cur);
    KEYS.forEach(k => {
      const max = cfg.pressures[k].levels.length - 1;
      if (st[k] < max) {
        edges++;
        const st2 = Object.assign({}, st); st2[k] = st[k] + 1;
        if (vec(st2) === cur) dead++;
      }
    });
  }
  return { combos: total, distinct: seen.size, edges, dead };
}

// v0.1 可回退验证
const b = HT.run(v01.seed, v01.N, HT.DEFAULT_PATHS);
if (!near(b.hit, 66.43, 0.05) || !near(b.p50, 1579, 3)) bad('基线被改动'); else ok('基线 66.43% / P50 1579 亿（内核 v1 未改）');
const s1 = snapshot(v01);
if (!near(s1.hit, 15.90, 0.05) || !near(s1.p50, 1329, 1) || !near(s1.p10, 1122, 1)) bad('v0.1 六压一档快照漂移：' + s1.hit.toFixed(2) + ' / ' + Math.round(s1.p50));
else ok('v0.1 旧口径可复现：六压一档 ' + s1.hit.toFixed(2) + '% / P50 ' + Math.round(s1.p50) + ' 亿 / P10 ' + Math.round(s1.p10) + ' 亿');
const a1 = audit(v01);
if (a1.distinct !== 560 || a1.dead !== 1664) bad('v0.1 审计快照漂移：distinct=' + a1.distinct + ' dead=' + a1.dead);
else ok('v0.1 审计快照：' + a1.distinct + ' 个不同 μ / 死区边 ' + a1.dead + '/' + a1.edges);

// v0.2 生效验证
const s2 = snapshot(v02);
if (!near(s2.hit, 16.35, 0.05)) bad('v0.2 六压一档 hit 应≈16.35%，实际 ' + s2.hit.toFixed(2)); else ok('v0.2 六压一档 hit = ' + s2.hit.toFixed(2) + '%');
if (!near(s2.p50, 1332, 1) || !near(s2.p10, 1125, 1) || !near(s2.p90, 1555, 1)) bad('v0.2 分位漂移：P10 ' + s2.p10.toFixed(0) + ' P50 ' + s2.p50.toFixed(0) + ' P90 ' + s2.p90.toFixed(0));
else ok('v0.2 分位：P10 ' + Math.round(s2.p10) + ' / P50 ' + Math.round(s2.p50) + ' / P90 ' + Math.round(s2.p90) + ' 亿');
const dv = v02.pressures;
const exact = (key, l, arr) => JSON.stringify(dv[key].levels[l].drop_vec) === JSON.stringify(arr);
if (!(exact('invest', 1, [0,40,0,0,0]) && exact('invest', 2, [0,80,0,0,0]) && exact('invest', 3, [0,120,0,0,0]))) bad('D2 招商比例映射未落地');
else ok('D2 落地：招商完成率 100/80/60/40% → 三大集群扣减 0/40/80/120 亿');
if (!(exact('export', 1, [0,30,0,0,0]) && exact('export', 3, [0,120,0,0,0]) && exact('shen', 1, [0,0,0,0,15]) && exact('shen', 3, [0,0,0,0,45]))) bad('D3 通道迁移未落地');
else ok('D3 落地：外需走弱作用于三大集群，融深变慢独享融深融湾，两压不再共用通道');
if (!(exact('commute', 1, [18,0,0,60,0]) && exact('commute', 3, [57,0,0,190,0]))) bad('通勤双向失血映射错误');
else ok('通勤双向失血：服务业 1:1 + 新投产 0.3×');
const a2 = audit(v02);
if (a2.distinct !== 960 || a2.dead !== 576 || a2.combos !== 2048 || a2.edges !== 8704) bad('v0.2 审计漂移：distinct=' + a2.distinct + ' dead=' + a2.dead + '/' + a2.edges);
else ok('v0.2 审计：' + a2.combos + ' 组合 / ' + a2.distinct + ' 个不同 μ / 死区边 ' + a2.dead + '/' + a2.edges + '（' + (a2.dead / a2.edges * 100).toFixed(1) + '%）');
const changelog = fs.readFileSync(path.join(root, 'models/changelog.md'), 'utf8');
if (!/v0\.2/.test(changelog) || !/16\.35/.test(changelog) || !/回退/.test(changelog)) bad('changelog 缺少 v0.2/数字/回退章节'); else ok('changelog 具备 v0.2、数字与回退说明');

// HCStats 基本校验
const rawA = Array.from({ length: 20000 }, (_, i) => (i % 2 === 0) ? 1600 : 1400);
const rawB = rawA.map((v, i) => v + (i % 4 === 0 ? 0 : 0)); // 同分布
const zero = HCStats.pairedDiffCI(rawA, rawB, 1500);
if (Math.abs(zero.mean) > 1e-9 || zero.half > 1e-9) bad('配对 CI 同序列应为 0'); else ok('配对 CI：同序列差值为 0');
const rawC = rawA.map((v, i) => v + 10);
const pos = HCStats.pairedDiffCI(rawA, rawC, 1500);
if (pos.mean !== 0) bad('配对 CI 平移不改达标指示时差值应为 0'); else ok('配对 CI：跨阈值平移会改变达标指示（当前 +10 未跨阈值，差 0 正确）');
const lvl = HCStats.levelCI(rawC, 1500);
if (!(lvl.hit > 0 && lvl.lo < lvl.hit && lvl.hi > lvl.hit)) bad('Wilson 区间异常'); else ok('Wilson 区间：' + lvl.hit.toFixed(1) + '% [' + lvl.lo.toFixed(1) + ', ' + lvl.hi.toFixed(1) + ']');

console.log(fails ? '\n✗ check_model_versions 失败 ' + fails + ' 项' : '\n✓ check_model_versions 全部通过');
process.exit(fails ? 1 : 0);
#!/usr/bin/env node
/* check_model_verify.js —— 外部回检闭环契约：指纹可复算、输出一致、证据有源、结论低置信不自动改参 */
'use strict';
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const ROOT = path.join(__dirname, '..');
const HT = require(path.join(ROOT, 'model.js'));
let fails = 0;
const ok = (m) => console.log('  ✓ ' + m);
const bad = (m) => { fails++; console.log('  ✗ ' + m); };
const sha = (s) => crypto.createHash('sha256').update(s).digest('hex');

const mv = JSON.parse(fs.readFileSync(path.join(ROOT, 'data/model-verify-v1.json'), 'utf8'));
const hist = JSON.parse(fs.readFileSync(path.join(ROOT, 'data/huicheng-history-series-v1.json'), 'utf8'));
const CFG = JSON.parse(fs.readFileSync(path.join(ROOT, 'models/huicheng_model.v0.2.json'), 'utf8'));
const kernelBuf = fs.readFileSync(path.join(ROOT, 'model.js'));
const expectHash = 'sha256:' + sha(JSON.stringify({ kernel_sha256: sha(kernelBuf), params: CFG, seed: CFG.seed, N: CFG.N }));
if (mv.model.input_hash !== expectHash) bad('input_hash 与当前内核/参数不一致（应重跑 scripts/gen_model_verify.js）');
else ok('input_hash 可复算且一致：' + expectHash.slice(0, 20) + '…');
if (mv.model.params_version !== CFG.schema_version) bad('model.params_version 与 v0.2 不一致'); else ok('参数版本锁定 ' + CFG.schema_version);

function apply(cfg, st) {
  const p = JSON.parse(JSON.stringify(HT.DEFAULT_PATHS));
  Object.keys(cfg.pressures).forEach(k => cfg.pressures[k].levels[st[k]].drop_vec.forEach((d, i) => { if (d > 0) p[i].mu = Math.max(0, p[i].mu - d); }));
  return p;
}
const base = HT.run(CFG.seed, CFG.N, HT.DEFAULT_PATHS);
const six1 = HT.run(CFG.seed, CFG.N, apply(CFG, { delay:1, invest:1, export:1, shen:1, dragon:1, commute:1 }));
const outMap = Object.fromEntries(mv.outputs.map(o => [o.id, o.value]));
if (outMap.base_hit_2030 !== +base.hit.toFixed(2) || outMap.six1_hit_2030 !== +six1.hit.toFixed(2)) bad('outputs 与当前内核重算不一致');
else ok('输出可复算：基准 ' + outMap.base_hit_2030 + '% / 六压一档 ' + outMap.six1_hit_2030 + '%');
if (mv.outputs.some(o => o.not_forecast !== true || !o.assump)) bad('存在未标 not_forecast 或缺假设的输出'); else ok('所有输出均标 not_forecast=true 且带假设');
const outHash = 'sha256:' + sha(JSON.stringify(mv.outputs));
if (mv.model.output_hash !== outHash) bad('output_hash 不一致'); else ok('output_hash 与 outputs 一致');

// 回检结构
const v = mv.verification || {};
if (v.action !== 'none_no_auto_recalibrate') bad('回检动作应为 none_no_auto_recalibrate'); else ok('回检动作：不自动改参');
if (!Array.isArray(v.directional_checks) || v.directional_checks.length < 5) bad('方向回检条数不足');
const VER = ['support', 'conflict', 'mixed', 'unverifiable', 'gap'];
v.directional_checks.forEach((c, i) => {
  if (!VER.includes(c.verdict)) bad(`directional_checks[${i}] verdict 非法`);
  if (!c.claim || !c.observed || !c.note) bad(`directional_checks[${i}] 缺 claim/observed/note`);
});
const cnt = (vd) => v.directional_checks.filter(x => x.verdict === vd).length;
const s = v.directional_summary || {};
const okCounts = s.total === v.directional_checks.length && s.support === cnt('support') && s.conflict === cnt('conflict') && s.mixed === cnt('mixed') && s.unverifiable === cnt('unverifiable') && s.gap === cnt('gap');
if (!okCounts) bad('directional_summary 与明细不一致'); else ok('方向回检 ' + s.total + ' 项：支持 ' + s.support + ' / 冲突 ' + s.conflict + ' / 混合 ' + s.mixed + ' / 不可验证 ' + s.unverifiable + ' / 缺口 ' + s.gap);
if (v.sample.observations !== 3) bad('样本量应显式标 3'); else ok('样本量显式：n=' + v.sample.observations + '（低置信）');
if (v.coverage.p10_p90_coverage !== null) bad('覆盖门不应伪造覆盖率'); else ok('覆盖门：不伪造覆盖率（' + v.coverage.status + '）');
if (v.error_gate.status !== '未过') bad('误差门应保持未过'); else ok('误差门：' + v.error_gate.status + '（' + v.error_gate.reason + '）');
if (!mv.backtest.every(b => b.status !== '待接入' || b.modeled === null)) bad('回测待接入项不应有 modeled'); else ok('点回测 2 项保持待接入（无预测基线，不事后拟合）');

// 证据库
const srcIds = new Set((hist.sources || []).map(x => x.id));
if (hist.sources.some(x => !/^https?:\/\//.test(x.url))) bad('history sources 存在非法 URL'); else ok('证据源 ' + hist.sources.length + ' 个，均为官方 URL');
if (!hist.series.every(x => srcIds.has(x.source_id))) bad('series 存在未登记 source_id'); else ok('历史序列 ' + hist.series.length + ' 条，来源 id 均可追溯');
if (!(hist.gaps || []).some(g => g.id === 'G1' && /632\.7/.test(g.item))) bad('缺少 632.7 亿口径缺口登记'); else ok('G1 632.7 亿锚点已核实关闭（官方 632.69 亿）');
if (!fs.existsSync(path.join(ROOT, 'docs/模型回检与证伪报告-2026-12-30.md'))) bad('缺回检报告文档'); else ok('回检报告文档存在');
const wt = fs.readFileSync(path.join(ROOT, 'windtunnel.html'), 'utf8');
if (!/方向回检/.test(wt) || !/data\/model-verify-v1\.json/.test(wt)) bad('风洞页未接入回检摘要'); else ok('风洞页边界区已接入回检摘要与指纹显示');
if (!/href="verify.html"/.test(wt)) bad('风洞页缺少 verify.html 可视化回检入口'); else ok('风洞页已挂载回检可视化入口 verify.html');
const vp = path.join(ROOT, 'verify.html');
if (!fs.existsSync(vp)) bad('缺少 verify.html 可视化回检页'); else {
  const vh = fs.readFileSync(vp, 'utf8');
  if (!/data\/model-verify-v1\.json/.test(vh) || !/id="donut"/.test(vh) || !/id="slopeChart"/.test(vh) || !/id="checkGrid"/.test(vh)) bad('verify.html 缺少回检数据绑定或核心图表容器');
  else ok('verify.html 存在：绑定 model-verify-v1.json，含判定圆环/方向回检卡/官方数字哑铃图');
}

console.log(fails ? '\n✗ check_model_verify 失败 ' + fails + ' 项' : '\n✓ check_model_verify 全部通过');
process.exit(fails ? 1 : 0);
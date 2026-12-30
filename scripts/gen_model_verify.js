#!/usr/bin/env node
/* 生成 data/model-verify-v1.json：输入指纹 + 可复算输出 + 外部回检块。
   只写 data/model-verify-v1.json，不修改 model.js / 参数文件 / 任何页面。 */
'use strict';
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const ROOT = path.join(__dirname, '..');
const HT = require(path.join(ROOT, 'model.js'));
const sha = (s) => crypto.createHash('sha256').update(s).digest('hex');
const CFG = JSON.parse(fs.readFileSync(path.join(ROOT, 'models/huicheng_model.v0.2.json'), 'utf8'));
const kernelBuf = fs.readFileSync(path.join(ROOT, 'model.js'));
const SEED = CFG.seed, N = CFG.N;

const inputHash = 'sha256:' + sha(JSON.stringify({
  kernel_sha256: sha(kernelBuf),
  params: CFG,
  seed: SEED,
  N: N
}));

function apply(cfg, paths, st) {
  Object.keys(cfg.pressures).forEach(k => {
    const lv = cfg.pressures[k].levels[st[k]] || cfg.pressures[k].levels[0];
    lv.drop_vec.forEach((d, i) => { if (d > 0 && paths[i]) paths[i].mu = Math.max(0, paths[i].mu - d); });
  });
  return paths;
}
const base = HT.run(SEED, N, HT.DEFAULT_PATHS);
const six1 = HT.run(SEED, N, apply(CFG, JSON.parse(JSON.stringify(HT.DEFAULT_PATHS)), { delay:1, invest:1, export:1, shen:1, dragon:1, commute:1 }));
const r2 = (v) => +v.toFixed(2);
const outputs = [
  { id: 'base_hit_2030', kind: 'sim', value: r2(base.hit), unit: '%', not_forecast: true, params_version: CFG.version, assump: '五路径 μ/σ + 8% 噪声先验，SEED=42 N=20000，无压力' },
  { id: 'base_p50_2030', kind: 'dist', value: Math.round(base.p50), unit: '亿元', not_forecast: true, params_version: CFG.version, assump: '同上；1500 亿为 2030 官方公开目标，模型仅作参考刻度，非硬约束' },
  { id: 'six1_hit_2030', kind: 'sim', value: r2(six1.hit), unit: '%', not_forecast: true, params_version: CFG.version, assump: '六压各一档（v0.2 桥梁方程与通道），SEED=42 N=20000' },
  { id: 'six1_p50_2030', kind: 'dist', value: Math.round(six1.p50), unit: '亿元', not_forecast: true, params_version: CFG.version, assump: '同上' },
  { id: 'six1_p10_2030', kind: 'dist', value: Math.round(six1.p10), unit: '亿元', not_forecast: true, params_version: CFG.version, assump: '同上' }
];
const outputHash = 'sha256:' + sha(JSON.stringify(outputs));

const mv = {
  schema_version: 'model-verify-v1',
  region: 'huicheng',
  generated_at: '2026-12-31T02:45:00+08:00',
  model: {
    name: '惠城情景内核',
    file: 'model.js',
    version: 'v0.2（内核 v1）',
    kernel_version: 'kernel v1',
    params_version: CFG.schema_version,
    params_file: 'models/huicheng_model.v0.2.json',
    as_of: '2026-12-31',
    seed: SEED,
    N: N,
    input_hash: inputHash,
    output_hash: outputHash,
    status: 'watch_low_confidence'
  },
  inputs: [
    { k: 'GDP 2025 全年', v: 1203.33, unit: '亿元', src: '惠城区2025年统计公报（初步核算数）' },
    { k: 'GDP 增速 2025', v: 4.3, unit: '%（不变价）', src: '惠城区2025年统计公报（初步核算数）' },
    { k: '规上工业增加值 2025', v: 10.8, unit: '%（同比）', src: '惠城区2025年统计公报（初步核算数）' },
    { k: '地区生产总值 2026 前三季度', v: 883.46, unit: '亿元', src: '惠城区2026年前三季度经济运行数据（当期快报，非年度终值）' },
    { k: '规上工业增加值 2026 1-11', v: -1.4, unit: '%（同比）', src: '惠城区2026年1-11月经济运行简况（区统计局，2026-12-28）' },
    { k: '固定资产投资 2026 1-11', v: -46.8, unit: '%（同比）', src: '惠城区2026年1-11月经济运行简况（区统计局，2026-12-28）' },
    { k: '社会消费品零售总额 2026 1-11', v: 743.94, unit: '亿元', src: '惠城区2026年1-11月经济运行简况（区统计局，2026-12-28）' },
    { k: '外贸进出口 2026 1-11', v: 408.8, unit: '亿元', src: '惠城区2026年1-11月经济运行简况（区统计局，2026-12-28）' },
    { k: '区本级一般公共预算收入 2026 1-11', v: 55.92, unit: '亿元', src: '惠城区2026年1-11月经济运行简况（区统计局，2026-12-28）' },
    { k: '高新区规上工业总产值 2025（模型 BASE 锚点）', v: 632.7, unit: '亿元', src: '惠州市人民政府 2026-02-03 公开报道：2025 年惠城高新区规上工业总产值 632.69 亿元（模型取 632.7 亿，四舍五入）' }
  ],
  outputs,
  outputs_note: '情景输出、蒙特卡洛分位为模型推演数（not_forecast=true），不进事实卡；旧口径 v0.1 快照保留在 models/ 目录。',
  backtest: [
    {
      period: '2025', metric: 'GDP 增速', actual: 4.3,
      actual_src: '惠城区2025年统计公报（初步核算数）',
      modeled: null, abs_err: null, rel_err: null, threshold_pct: 5, status: '待接入',
      note: '内核尚未记录 2025 年初的预测值，无法回测；不以事后拟合冒充预测。'
    },
    {
      period: '2025', metric: '规上工业增加值增速', actual: 10.8,
      actual_src: '惠城区2025年统计公报（初步核算数）',
      modeled: null, abs_err: null, rel_err: null, threshold_pct: 5, status: '待接入',
      note: '同上，缺预测基线；2026 1-11 为累计快报（-1.4%），不能作为 2026 年度终值做点误差。'
    }
  ],
  verification: {
    as_of: '2026-12-31',
    history_file: 'data/huicheng-history-series-v1.json',
    report_file: 'docs/模型回检与证伪报告-2026-12-30.md',
    status: 'direction_conflict_low_confidence',
    sample: {
      observations: 3,
      periods: ['2025 全年（初步核算）', '2026年1-9月（累计快报）', '2026年1-11月（累计快报）'],
      note: '无 2030 实际值、无 2025 年初预测基线；样本少，全部结论低置信，只作方向回检。'
    },
    directional_checks: [
      {
        id: 'D1',
        claim: '新投产项目 μ=500、三大集群 μ=200 的强扩张假设',
        observed: '2026 1-11 规上工业增加值 -1.4%（2025 全年 +10.8%）；固投 -46.8%、工业投资 -49.0%',
        verdict: 'conflict',
        confidence: 'low',
        note: '方向冲突：现实工业动能与投资明显弱于强扩张叙事；但口径为全区增加值/投资，非高新区产值，且为累计快报，不自动改参。'
      },
      {
        id: 'D2',
        claim: '投产延期压力通道（固投/工期是主要约束）',
        observed: '2026 1-11 固投 -46.8%，降幅较 2025 全年 -37.1% 继续扩大',
        verdict: 'support',
        confidence: 'medium',
        note: '方向一致：投资收缩延续，延期风险具现实基础；无事件级因果识别。'
      },
      {
        id: 'D3',
        claim: '外需走弱压力通道（作用于三大集群）',
        observed: '2026 1-11 出口 +11.5%（较 2025 全年 +17.6% 回落），进出口 +16.9%',
        verdict: 'mixed',
        confidence: 'low',
        note: '出口增速回落但整体外贸仍正增长，不能判定“外需走弱”已发生；方向部分支持、强度不足。'
      },
      {
        id: 'D4',
        claim: '财政/配套压力通道（影响投产与通勤配套）',
        observed: '2026 1-11 区本级一般公共预算收入 -5.6%（2025 全年 +3.5%）',
        verdict: 'support',
        confidence: 'medium',
        note: '财政收入转负，对配套投入形成约束，方向与 delay/commute 压力一致。'
      },
      {
        id: 'D5',
        claim: '通勤压力双向失血（服务业带动 + 新投产 0.3×）',
        observed: '缺真实出行起止数据',
        verdict: 'unverifiable',
        confidence: 'low',
        note: '维持第四级估算，不参与本次核对。'
      },
      {
        id: 'D6',
        claim: 'BASE 632.7 亿（2025 高新区规上工业实测）',
        observed: '惠州市人民政府 2026-02-03 公开报道：2025 年惠城高新区规上工业总产值 632.69 亿元，模型取 632.7 亿为四舍五入',
        verdict: 'support',
        confidence: 'high',
        note: '锚点官方原文已核实（S4）；原 G1 证据缺口关闭，不改变模型参数。'
      }
    ],
    directional_summary: {
      total: 6,
      support: 3,
      conflict: 1,
      mixed: 1,
      unverifiable: 1,
      gap: 0,
      headline: '1 项方向冲突（强扩张假设 vs 2026 1-11 工业负增长/投资收缩），3 项支持（延期、财政约束、632.7 锚点已核实），1 项混合、1 项不可验证；样本 n=3，低置信。'
    },
    coverage: {
      status: '待接入',
      p10_p90_coverage: null,
      threshold_pct: 80,
      note: '模型只给 2030 分布，2026 1-9/1-11 为年内累计快报，不是可对照的年度终值；不计算覆盖率，不以快报充当年终观测。'
    },
    error_gate: {
      status: '未过',
      reason: '缺 2025 年初预测基线，0 项点误差可计算'
    },
    action: 'none_no_auto_recalibrate',
    candidate_notes: [
      '若 2026 年报确认高新区产值明显低于 800 亿目标，可由凌哥拍板是否新增/调整压力档位或路径先验（本轮不改任何权重/阈值/参数）。',
      '632.7 亿锚点已由 S4 官方原文核实（G1 关闭）；下一步从 2027 年起保存年度预测基线，再启用误差门与覆盖门数值判定。'
    ]
  },
  frequency: {
    fact: '季度·年度，跟随公报',
    relation: '每日巡检，事件驱动',
    model: '输入变化重跑 + 季度回检（只出方向冲突与覆盖率描述，不自动改参）'
  },
  note: '本文件只放三类数：输入（带官方来源）、输出（带参数/假设/not_forecast 标记）、回检（方向冲突与覆盖率状态）。事实数不进本文件，模型数不进事实卡。判据与阈值见 docs/change-rubric.md。'
};

fs.writeFileSync(path.join(ROOT, 'data/model-verify-v1.json'), JSON.stringify(mv, null, 2) + '\n', 'utf8');
console.log('wrote data/model-verify-v1.json');
console.log('input_hash=' + inputHash);
console.log('output_hash=' + outputHash);
console.log('summary=' + mv.verification.directional_summary.headline);
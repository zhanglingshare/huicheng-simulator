#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""惠城产业风洞 · 硬数据清查（可重复运行）

做三件事：
  1. 以官方快报 data/live-current.json 为当期真源，核对 hc-viz/data.js 的 HC_CURRENT 是否逐项一致；
  2. 扫描全站活跃页面/脚本/参数文件，查找已过期的 1-9 月数值、错误目标（820）、错误口径（1500 非官方）等；
  3. 输出 JSON 与 Markdown 清查报告到 audit/。

边界：只读扫描，不改页面、不改模型参数；缺失或无法核验的写 unknown，不编造。
"""
from __future__ import annotations
import json, re
from pathlib import Path
from datetime import datetime, timezone, timedelta

ROOT = Path(__file__).resolve().parent.parent
CST = timezone(timedelta(hours=8))

def load(p, default=None):
    try:
        return json.loads((ROOT / p).read_text(encoding="utf-8"))
    except Exception:
        return default

live = load("data/live-current.json", {})
hist = load("data/huicheng-history-series-v1.json", {})
mv = load("data/model-verify-v1.json", {})
extras = load("data/live-extras.json", {})

data_js = (ROOT / "hc-viz/data.js").read_text(encoding="utf-8")
m = re.search(r"const HC_CURRENT=(\{.*?\});\n// 2025 人口背景", data_js, re.S)
cur = json.loads(m.group(1)) if m else {}
cur_by_prefix = {}
for x in cur.get("metrics", []):
    cur_by_prefix[re.sub(r"_\d{4}$", "", x.get("id", ""))] = x

def parse_pct(s):
    if s is None:
        return None
    mm = re.search(r"[+-]?\d+(?:\.\d+)?", str(s))
    return float(mm.group(0)) if mm else None

def parse_num(s):
    if s is None:
        return None
    mm = re.search(r"\d+(?:\.\d+)?", str(s))
    return float(mm.group(0)) if mm else None

f = live.get("facts", {})
checks = []
def add(name, ok, detail):
    checks.append({"check": name, "ok": bool(ok), "detail": detail})

# 1) 真源一致性
add("官方快报期间", cur.get("period") == live.get("period"), f"data.js={cur.get('period')} / live={live.get('period')}")
add("规上工业增加值", parse_pct(cur_by_prefix.get("ind_va", {}).get("yoy")) == f.get("ind_va_yoy"), f"data.js={cur_by_prefix.get('ind_va',{}).get('yoy')} / 官方={f.get('ind_va_yoy')}%")
add("固定资产投资", parse_pct(cur_by_prefix.get("fai", {}).get("yoy")) == f.get("fai_yoy"), f"data.js={cur_by_prefix.get('fai',{}).get('yoy')} / 官方={f.get('fai_yoy')}%")
add("社消零总额", parse_num(cur_by_prefix.get("retail", {}).get("v")) == f.get("retail_total_yi"), f"data.js={cur_by_prefix.get('retail',{}).get('v')} / 官方={f.get('retail_total_yi')}亿元")
add("社消零增速", parse_pct(cur_by_prefix.get("retail", {}).get("yoy")) == f.get("retail_yoy"), f"data.js={cur_by_prefix.get('retail',{}).get('yoy')} / 官方={f.get('retail_yoy')}%")
add("进出口总额", parse_num(cur_by_prefix.get("trade", {}).get("v")) == f.get("trade_total_yi"), f"data.js={cur_by_prefix.get('trade',{}).get('v')} / 官方={f.get('trade_total_yi')}亿元")
add("进出口增速", parse_pct(cur_by_prefix.get("trade", {}).get("yoy")) == f.get("trade_yoy"), f"data.js={cur_by_prefix.get('trade',{}).get('yoy')} / 官方={f.get('trade_yoy')}%")
add("区本级财政收入", parse_num(cur_by_prefix.get("rev", {}).get("v")) == f.get("rev_total_yi"), f"data.js={cur_by_prefix.get('rev',{}).get('v')} / 官方={f.get('rev_total_yi')}亿元")
add("区本级财政增速", parse_pct(cur_by_prefix.get("rev", {}).get("yoy")) == f.get("rev_yoy"), f"data.js={cur_by_prefix.get('rev',{}).get('yoy')} / 官方={f.get('rev_yoy')}%")
# notes contain extra fields
notes = " ".join(str(x.get("note", "")) for x in cur.get("metrics", []))
add("出口/税收附注", ("246" in notes and "11.5%" in notes and "32.26" in notes and "-2.0%" in notes), "HC_CURRENT 附注含出口 246 亿/+11.5%、税收 32.26 亿/-2.0%")

# 2) 历史序列 / 目标 / 缺口
src = {s["id"]: s for s in hist.get("sources", [])}
s4 = src.get("S4", {})
s6 = src.get("S6", {})
add("S4 官方来源", "5705628" in s4.get("url", "") and "800" in s4.get("name", ""), s4.get("name", ""))
add("S6 1-11快报来源", "5924845" in s6.get("url", ""), s6.get("url", ""))
ser = {x["id"]: x for x in hist.get("series", [])}
for sid, key, val in [
    ("ind_va_2026_1_11", "yoy_pct", f.get("ind_va_yoy")),
    ("fai_2026_1_11", "yoy_pct", f.get("fai_yoy")),
    ("retail_2026_1_11", "yoy_pct", f.get("retail_yoy")),
    ("trade_2026_1_11", "yoy_pct", f.get("trade_yoy")),
    ("rev_2026_1_11", "yoy_pct", f.get("rev_yoy")),
]:
    add("历史序列 " + sid, ser.get(sid, {}).get(key) == val, f"{ser.get(sid,{}).get(key)} vs {val}")
tgs = {t["id"]: t for t in hist.get("targets", [])}
add("官方目标 2026=800", tgs.get("target_gxq_2026", {}).get("value") == 800, str(tgs.get("target_gxq_2026", {}).get("value")))
add("官方目标 2030=1500", tgs.get("target_gxq_2030", {}).get("value") == 1500, str(tgs.get("target_gxq_2030", {}).get("value")))
g1 = next((g for g in hist.get("gaps", []) if g.get("id") == "G1"), {})
add("G1 632.69 已核实关闭", g1.get("status") == "verified_closed" and "632.69" in g1.get("note", ""), g1.get("status", "missing"))
# 回检
ver = mv.get("verification", {})
add("回检样本 n=3", ver.get("sample", {}).get("observations") == 3, str(ver.get("sample", {}).get("observations")))
add("D6 已转支持", next((c for c in ver.get("directional_checks", []) if c["id"] == "D6"), {}).get("verdict") == "support", "D6")
add("回检无数据缺口", ver.get("directional_summary", {}).get("gap") == 0, str(ver.get("directional_summary", {}).get("gap")))

# 3) 活跃文件禁用词 / 旧值扫描
root_html = sorted(p.name for p in ROOT.glob("*.html"))
targets = [ROOT / n for n in root_html]
targets += [ROOT / p for p in ["lens/lens-data.js", "lens/capability.html", "lens/foundation.html",
                               "hc-lab/core.js", "hc-lab/engine.js", "hc-viz/data.js", "hc-viz/charts.js",
                               "ui/live-update.js", "model.js", "data/relationship-evidence-v1.json",
                               "models/huicheng_model.v0.1.json", "models/huicheng_model.v0.2.json",
                               "models/huicheng_model.v0.1.js", "models/huicheng_model.v0.2.js",
                               "models/changelog.md"]]
patterns = [
    ("错误目标 820", r"(?<![0-9])820\s*亿|冲\s*820|目标\s*820"),
    ("错误口径 1500 非官方", r"非官方目标|非官方规划目标|模型外延参考"),
    ("旧快报 1-9 数值", r"622\.07|337\.0(?![0-9])|46\.05|规上工业增加值\s*\+?0\.8%|固投\s*-40\.7%|工业投资\s*-46\.1%|出口\s*\+4\.4%"),
]
findings = []
for p in targets:
    try:
        text = p.read_text(encoding="utf-8")
    except Exception:
        continue
    for label, pat in patterns:
        for m in re.finditer(pat, text):
            line_no = text.count("\n", 0, m.start()) + 1
            line = text.splitlines()[line_no - 1].strip()
            findings.append({"file": str(p.relative_to(ROOT)), "line": line_no, "type": label,
                             "match": m.group(0), "excerpt": line[:180]})
# 允许：verify 是历史/对比口径说明中的 1-9；changelog 更正记录里提到“非官方目标”旧表述
allowed_note = []
filtered = []
for x in findings:
    if x["type"] == "错误口径 1500 非官方" and x["file"] == "models/changelog.md":
        allowed_note.append(x); continue
    filtered.append(x)

add("活跃文件无 820 目标", not any(x["type"] == "错误目标 820" for x in filtered), f"{sum(1 for x in filtered if x['type'] == '错误目标 820')} 处")
add("活跃文件无 1500 非官方口径", not any(x["type"] == "错误口径 1500 非官方" for x in filtered), f"{sum(1 for x in filtered if x['type'] == '错误口径 1500 非官方')} 处")
add("活跃文件无旧 1-9 快报数值", not any(x["type"] == "旧快报 1-9 数值" for x in filtered), f"{sum(1 for x in filtered if x['type'] == '旧快报 1-9 数值')} 处")

# 4) 模型数字一致性（页面与 model-verify）
outs = {o["id"]: o["value"] for o in mv.get("outputs", [])}
idx = (ROOT / "index.html").read_text(encoding="utf-8")
add("首页 66.4% 与模型一致", abs(outs.get("base_hit_2030", -1) - 66.4) < 0.05 and "66.4" in idx, f"model={outs.get('base_hit_2030')} / 页=66.4")
who_text = (ROOT / "who.html").read_text(encoding="utf-8")
add("who.html 已升级到1-11月", ("2026上半年" not in who_text) and ("2026 1-11" in who_text) and ("883.46" in who_text), "无 2026上半年旧卡片；含 1-11 月新卡片与 1-9 GDP")
add("首页 16.4% 与模型一致", abs(outs.get("six1_hit_2030", -1) - 16.4) < 0.05 and "16.4" in idx, f"model={outs.get('six1_hit_2030')} / 页=16.4")

passed = sum(1 for c in checks if c["ok"])
report = {
    "schema_version": "hard-data-audit-v1",
    "generated_at": datetime.now(CST).isoformat(timespec="seconds"),
    "period": live.get("period"),
    "source_url": live.get("url"),
    "summary": {"passed": passed, "total": len(checks), "findings": len(filtered), "allowed_mentions": len(allowed_note)},
    "checks": checks,
    "findings": filtered,
    "allowed_mentions": allowed_note,
    "canonical": {
        "live_facts": f,
        "official_targets": [t for t in hist.get("targets", [])],
        "hc_current_metrics": cur.get("metrics", []),
        "model_outputs": outs,
    },
}
out_json = ROOT / "audit/hard-data-audit-2026-12-31.json"
out_json.parent.mkdir(exist_ok=True)
out_json.write_text(json.dumps(report, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")

lines = []
lines.append("# 惠城产业风洞 · 硬数据清查报告（2026-12-31）\n")
lines.append(f"- 当期真源：{live.get('url')}（{live.get('period')}，{live.get('published_at')}，{live.get('publisher')}）")
lines.append(f"- 自动检查：**{passed}/{len(checks)} 通过**；活跃文件残留问题：**{len(filtered)} 处**。\n")
lines.append("## 一、自动检查结果\n")
lines.append("| 检查项 | 结果 | 证据 |\n|---|---|---|")
for c in checks:
    lines.append(f"| {c['check']} | {'通过' if c['ok'] else '未通过'} | {str(c['detail']).replace('|','/')} |")
lines.append("\n## 二、本轮已修正的硬数据错误\n")
lines.append("| 项目 | 原错误 | 更正为 | 依据 |\n|---|---|---|---|")
lines.append("| 高新区 2026 年目标 | 820 亿元（v0.2 参数说明、图表、who 等 9 处） | **800 亿元（冲刺）** | 惠州市政府 2026-02-03 公开报道原文“2026年，惠城高新区将冲刺800亿元规上工业产值” |")
lines.append("| 高新区 2030 年目标 | “模型外延/非官方目标” | **官方公开目标：2030 年产值突破 1500 亿元；2027 年进入千亿级园区**；模型仍只作参考刻度、非硬约束 | 同上报道引述高新区管委会主任原话 |")
lines.append("| 2025 高新区产值锚点 | 632.7 亿元“待补官方原文”（G1 缺口） | **632.69 亿元已核实**，632.7 为四舍五入；G1/D6 关闭、D6 转“支持” | 同上报道：“2025年，惠城高新区规上工业总产值632.69亿元” |")
lines.append("| 透镜页 lens-data.js | 1-9 月旧快报整组数据（工业 +0.8、固投 -40.7、社零 622.07 等） | 全部切到 **1-11 月**；GDP/二产/市级对比/重点项目标注为 1-9 月 | 1-11 月官方简况 |")
lines.append("| 实验室 hc-lab | 文案与指纹写死“2026 1-9 月、2026-11-03” | 改为从 HC_CURRENT 动态读取期次与发布日期 | 数据真源 |")
lines.append("| 回检 verify / 历史序列 | n=2，仅 1-9；D6 为缺口 | 补入 1-11 快报（S6、5 条序列），n=3，D1-D6 按 1-11 更新，D6 关闭 | 1-11 月官方简况 + 市政府报道 |")
lines.append("| 首页/简报/聚光页/风洞页 | 旧 1-9 文案、脚本兜底值（-40.7/-46.1/+0.8/11.4/-4.1） | 全部改为 1-11 数值与“GDP 1-9 月”显式标注 | 1-11 月官方简况 |")
lines.append("| 关系证据库 / 全息页 | 2026 目标 820 亿；反证仍写 1-9 月固投 -40.7%、工业投资 -46.1% | 800 亿；反证改为 1-11 月固投 -46.8%、工业投资 -49.0% | 市政府公开报道 + 1-11 月官方简况 |")
lines.append("| who.html 卡片 | 产业五张卡片停在“2026 上半年”（GDP 564 亿、工业 +0.2%、出口 +15.2% 等） | 全部换成 1-11 月快报；GDP/二产/重点项目标为 1-9 月；市民消费卡改 1-11 社消零 743.94 亿/-0.1% | 1-11 月官方简况 + 1-9 项目进展 |")
lines.append("\n附带清理（非硬数字）：report/ending/blindspot 三页移除了指向 `hm.baidu.com/hm.js?YOUR_ID` 的失效占位统计脚本（原导致证书错误）；透镜能力底盘的负值条形标签由白字改为红/绿字并留足左侧空间，避免 -49% 等负号被裁切。")
lines.append("\n## 三、必须保留的口径分层（不是错误）\n")
lines.append("- **2025 全年**为统计公报初步核算数（全区口径）；**2026 1-11 月**为区统计局月度累计快报；两者不可直接相加或比较。")
lines.append("- **GDP（883.46 亿/+1.1%）、第二产业（237.92 亿/-1.6%）**：月度简况不发布当季 GDP，保留 1-9 月核算数并已标注期次。")
lines.append("- **重点项目进度（138 宗、完成率 71.27%、产业类 60.83%、103.05 亿/144.59 亿）**：仍为 1-9 月口径，页面已标注“1-9 月进展”。")
lines.append("- **模型数**（66.4% / 16.4% / P50 等）为情景模拟输出（not_forecast=true），不是官方统计；页面与回检文件已区分。")
lines.append("- **632.7 亿**为模型锚点（官方 632.69 亿取整）；模型起点 632.7 与官方 632.69 差 0.01 亿为四舍五入，不改参数。")
lines.append("\n## 四、未发现残留\n")
if filtered:
    lines.append("| 文件 | 行 | 类型 | 命中 |\n|---|---:|---|---|")
    for x in filtered[:50]:
        lines.append(f"| {x['file']} | {x['line']} | {x['type']} | `{x['match']}` |")
else:
    lines.append("- 活跃页面/脚本/参数文件中未检出 820 目标、“1500 非官方/模型外延”、旧 1-9 快报数值（622.07/337.0/46.05/-40.7/-46.1/+0.8/+4.4）。")
    lines.append("- 仅 `models/changelog.md` 的更正记录中保留了“非官方目标/模型外延”旧表述用于说明，不计为残留。")
    lines.append("- `data/relationship-sources-v1.json` 为历史来源目录，其中 2026-11-03 的 1-9 月简况标题与摘要保留原样（历史存档，不参与当前数值展示）。")
lines.append("\n## 五、仍需人工注意\n")
lines.append("- who.html 的卡片与口径说明已统一到 1-11 月（GDP/二产/重点项目标注 1-9 月）；若后续官方发布 1-12 月或全年数据，由实时更新脚本统一替换。")
lines.append("- 2027 年官方目标原话是“进入千亿级产业园区行列”，页面图表用 1000 亿作刻度，仅为等价展示，不应当作精确目标值。")
lines.append("- 所有页面数值自动更新依赖 `scripts/realtime_update.py`（每月新简况发布后同步 data.js 与静态标签）；本次清查是一次性基线校正。")
(out_md := ROOT / "audit/硬数据清查报告-2026-12-31.md").write_text("\n".join(lines) + "\n", encoding="utf-8")

print(json.dumps({"passed": passed, "total": len(checks), "findings": len(filtered),
                  "failed": [c["check"] for c in checks if not c["ok"]],
                  "report": str(out_md.relative_to(ROOT))}, ensure_ascii=False, indent=2))

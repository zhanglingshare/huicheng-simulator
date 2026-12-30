#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""惠城产业风洞 · 实时增量更新脚本

做四件事：
  1. 读取 config/live_sources.json，抓取公开来源列表中最新一期“经济运行简况”；
  2. 从正文抽取结构化事实（工业增加值/固投/社零/进出口/财政等），带来源 URL、发布日期；
  3. 与 data/live-current.json 的 content_hash 比对：
       - 无变化：不改任何业务数据文件，只返回 unchanged；
       - 有变化：原子写入 live-current.json、site-manifest.json，追加更新日志；
  4. 根据 data/page-map.json 输出受影响页面清单。

边界：只抓公开页面，不改模型参数/权重/阈值；不编造缺失字段，缺失写 null。
"""
from __future__ import annotations
import argparse
import calendar
import hashlib
import json
import os
import re
import sys
import tempfile
from datetime import datetime, timezone, timedelta
from pathlib import Path
from urllib.parse import urljoin

import requests
from bs4 import BeautifulSoup

ROOT = Path(__file__).resolve().parent.parent
CST = timezone(timedelta(hours=8))
UA = {"User-Agent": "Mozilla/5.0 (compatible; HuichengWindTunnel/1.0; public-data-checker)"}


def now_cst() -> str:
    return datetime.now(CST).isoformat(timespec="seconds")


def read_json(path: Path, default=None):
    try:
        return json.loads(path.read_text(encoding="utf-8"))
    except Exception:
        return default


def atomic_write(path: Path, text: str):
    path.parent.mkdir(parents=True, exist_ok=True)
    fd, tmp = tempfile.mkstemp(dir=str(path.parent), prefix=path.name + ".", suffix=".tmp")
    try:
        with os.fdopen(fd, "w", encoding="utf-8") as f:
            f.write(text)
        os.replace(tmp, path)
    finally:
        if os.path.exists(tmp):
            os.unlink(tmp)


def fetch(url: str, timeout: int = 20) -> str:
    r = requests.get(url, headers=UA, timeout=timeout)
    r.raise_for_status()
    r.encoding = r.apparent_encoding or r.encoding
    return r.text


def parse_period(title: str):
    """从标题解析 (year, 截止月, 期次标签)。支持 1-11月 / 1—11月 / 一季度 / 上半年。"""
    m = re.search(r"(20\d{2})年\s*1\s*[-—–~至]\s*(\d{1,2})\s*月", title)
    if m:
        y, mo = int(m.group(1)), int(m.group(2))
        return y, mo, f"{y}年1-{mo}月"
    m = re.search(r"(20\d{2})年\s*上半年", title)
    if m:
        return int(m.group(1)), 6, f"{m.group(1)}年上半年"
    m = re.search(r"(20\d{2})年\s*一季度", title)
    if m:
        return int(m.group(1)), 3, f"{m.group(1)}年一季度"
    return None


def find_latest_brief(list_url: str, pattern: str, timeout: int = 20):
    html = fetch(list_url, timeout)
    soup = BeautifulSoup(html, "html.parser")
    cands = []
    seen = set()
    for a in soup.select("a[href]"):
        title = " ".join(a.get_text(" ", strip=True).split())
        title = re.sub(r"\s+20\d{2}-\d{2}-\d{2}$", "", title).strip()
        href = a.get("href", "")
        if pattern not in title or "经济运行简况" not in title:
            continue
        p = parse_period(title)
        if not p:
            continue
        url = urljoin(list_url, href)
        if url in seen:
            continue
        seen.add(url)
        cands.append({"title": title, "url": url, "year": p[0], "month": p[1], "period": p[2]})
    if not cands:
        raise RuntimeError("列表中未找到经济运行简况")
    cands.sort(key=lambda x: (x["year"], x["month"]), reverse=True)
    return cands[0]


def norm_text(html: str) -> str:
    soup = BeautifulSoup(html, "html.parser")
    for t in soup(["script", "style", "nav", "footer"]):
        t.decompose()
    lines = [" ".join(x.split()) for x in soup.get_text("\n").splitlines()]
    lines = [x for x in lines if x]
    return "\n".join(lines)


def signed(word: str, num: str) -> float:
    v = float(num)
    return -v if word in ("下降", "减少", "回落") else v


def search_pct(text: str, patterns):
    for pat in patterns:
        m = re.search(pat, text)
        if m:
            return signed(m.group("dir") or "增长", m.group("num"))
    return None


def search_num(text: str, patterns):
    for pat in patterns:
        m = re.search(pat, text)
        if m:
            return float(m.group("num"))
    return None


def parse_brief(text: str, title: str, url: str):
    # 正文核心段落（标题之后、附注之前），压缩换行为空格方便匹配
    body = text
    idx = body.find(title)
    start = idx + len(title) if idx >= 0 else 0
    end = body.find("附注：", start)
    core = body[start:end if end > 0 else len(body)].replace("\n", " ")
    core = re.sub(r"\s+", " ", core)

    # 发布日期
    dm = re.search(r"日期[:：]\s*(20\d{2})[-/年](\d{1,2})[-/月](\d{1,2})", body)
    published = f"{dm.group(1)}-{int(dm.group(2)):02d}-{int(dm.group(3)):02d}" if dm else None
    sm = re.search(r"来源[:：]\s*([^\s]+(?:\s+[^\s]+)?)\s+日期", body)
    source_name = sm.group(1).strip() if sm else "惠城区统计局"

    facts = {}
    facts["ind_va_yoy"] = search_pct(core, [
        r"规模以上工业增加值\s*(?:同比)?(?P<dir>增长|下降)\s*(?P<num>\d+(?:\.\d+)?)\s*%",
        r"规上工业增加值\s*(?:同比)?(?P<dir>增长|下降)\s*(?P<num>\d+(?:\.\d+)?)\s*%",
    ])
    facts["fai_yoy"] = search_pct(core, [
        r"固定资产投资[^。；]*?(?:同比)?(?P<dir>增长|下降)\s*(?P<num>\d+(?:\.\d+)?)\s*%",
    ])
    facts["ind_invest_yoy"] = search_pct(core, [
        r"工业投资\s*(?:同比)?(?P<dir>增长|下降)\s*(?P<num>\d+(?:\.\d+)?)\s*%",
    ])
    facts["infra_invest_yoy"] = search_pct(core, [
        r"基础设施投资[^。；]*?(?:同比)?(?P<dir>增长|下降)\s*(?P<num>\d+(?:\.\d+)?)\s*%",
    ])
    facts["realestate_invest_yoy"] = search_pct(core, [
        r"房地产投资\s*(?:同比)?(?P<dir>增长|下降)\s*(?P<num>\d+(?:\.\d+)?)\s*%",
    ])

    m = re.search(r"(?:社消零总额|社会消费品零售总额)[^0-9]{0,12}(?P<amt>\d+(?:\.\d+)?)\s*亿元[^。；]*?(?:，|,)?\s*(?:同比)?(?P<dir>增长|下降)\s*(?P<num>\d+(?:\.\d+)?)\s*%", core)
    if m:
        facts["retail_total_yi"] = float(m.group("amt"))
        facts["retail_yoy"] = signed(m.group("dir"), m.group("num"))
    else:
        facts["retail_total_yi"] = None
        facts["retail_yoy"] = None

    m = re.search(r"进出口总额[^0-9]{0,12}(?P<amt>\d+(?:\.\d+)?)\s*亿元[^。；]*?(?:，|,)?\s*(?:同比)?(?P<dir>增长|下降)\s*(?P<num>\d+(?:\.\d+)?)\s*%", core)
    if m:
        facts["trade_total_yi"] = float(m.group("amt"))
        facts["trade_yoy"] = signed(m.group("dir"), m.group("num"))
    else:
        facts["trade_total_yi"] = None
        facts["trade_yoy"] = None

    m = re.search(r"(?<!进)出口总额[^0-9]{0,12}(?P<amt>\d+(?:\.\d+)?)\s*亿元[^。；]*?(?:，|,)?\s*(?:同比)?(?P<dir>增长|下降)\s*(?P<num>\d+(?:\.\d+)?)\s*%", core)
    if m:
        facts["export_total_yi"] = float(m.group("amt"))
        facts["export_yoy"] = signed(m.group("dir"), m.group("num"))
    else:
        facts["export_total_yi"] = None
        facts["export_yoy"] = None

    m = re.search(r"区本级一般公共预算收入[^0-9]{0,12}(?P<amt>\d+(?:\.\d+)?)\s*亿元[^。；]*?(?:，|,)?\s*(?:同比)?(?P<dir>增长|下降)\s*(?P<num>\d+(?:\.\d+)?)\s*%", core)
    if m:
        facts["rev_total_yi"] = float(m.group("amt"))
        facts["rev_yoy"] = signed(m.group("dir"), m.group("num"))
    else:
        facts["rev_total_yi"] = None
        facts["rev_yoy"] = None

    m = re.search(r"税收收入[^0-9]{0,12}(?P<amt>\d+(?:\.\d+)?)\s*亿元[^。；]*?(?:，|,)?\s*(?:同比)?(?P<dir>增长|下降)\s*(?P<num>\d+(?:\.\d+)?)\s*%", core)
    if m:
        facts["tax_total_yi"] = float(m.group("amt"))
        facts["tax_yoy"] = signed(m.group("dir"), m.group("num"))
    else:
        facts["tax_total_yi"] = None
        facts["tax_yoy"] = None

    # 居民消费价格等若存在也保留（不强行补齐 GDP：月报无 GDP）
    facts["gdp_note"] = "月度经济运行简况不含 GDP 核算数；GDP 以季度发布为准" if "地区生产总值" not in core else "本期正文提及地区生产总值"

    return {
        "title": title,
        "url": url,
        "publisher": source_name,
        "published_at": published,
        "facts": facts,
    }


def content_hash(payload: dict) -> str:
    core = {
        "title": payload.get("title"),
        "published_at": payload.get("published_at"),
        "facts": payload.get("facts"),
    }
    raw = json.dumps(core, ensure_ascii=False, sort_keys=True, separators=(",", ":"))
    return "sha256:" + hashlib.sha256(raw.encode("utf-8")).hexdigest()


def describe_changes(old: dict | None, new: dict):
    if not old:
        return ["首次建立实时数据快照"]
    of, nf = old.get("facts") or {}, new.get("facts") or {}
    out = []
    for k in nf:
        if of.get(k) != nf.get(k):
            out.append(f"{k}: {of.get(k)} → {nf.get(k)}")
    if old.get("title") != new.get("title"):
        out.append(f"标题: {old.get('title')} → {new.get('title')}")
    return out[:12]



def _pct(v):
    return "—" if v is None else f"{v:+.1f}%"


def _num(v):
    if v is None:
        return None
    return f"{v:.2f}".rstrip("0").rstrip(".")


def build_current_js(record: dict, extras: dict, checked_at: str) -> str:
    """从实时快报记录重建 hc-viz/data.js 里的 HC_CURRENT 与 HC_ASOF（只改当期快报区）。"""
    f = record.get("facts") or {}
    year, month = record.get("year"), record.get("month") or 12
    suffix = f"{year % 100:02d}{month:02d}"
    try:
        month_end = calendar.monthrange(year, month)[1]
    except Exception:
        month_end = 28
    label = record.get("period") or record.get("title") or ""
    short = re.sub(r"^20\d{2}年", "", label)
    metrics = []
    for m in extras.get("metrics", []):
        metrics.append(dict(m))
    metrics += [
        {"id": f"ind_va_{suffix}", "k": "规上工业增加值", "yoy": _pct(f.get("ind_va_yoy")), "status": "b",
         "note": f"{short}累计；工业投资 {_pct(f.get('ind_invest_yoy'))}"},
        {"id": f"fai_{suffix}", "k": "固定资产投资", "yoy": _pct(f.get("fai_yoy")), "status": "b",
         "note": f"{short}累计；工业投资 {_pct(f.get('ind_invest_yoy'))}、基础设施 {_pct(f.get('infra_invest_yoy'))}、房地产 {_pct(f.get('realestate_invest_yoy'))}"},
    ]
    m_retail = {"id": f"retail_{suffix}", "k": "社会消费品零售", "yoy": _pct(f.get("retail_yoy")), "status": "n",
                "note": f"{short}累计"}
    if f.get("retail_total_yi") is not None:
        m_retail["v"] = _num(f.get("retail_total_yi")); m_retail["unit"] = "亿元"
    metrics.append(m_retail)
    m_trade = {"id": f"trade_{suffix}", "k": "外贸进出口", "yoy": _pct(f.get("trade_yoy")), "status": "n",
               "note": f"出口 {_num(f.get('export_total_yi')) or '—'} 亿、{_pct(f.get('export_yoy'))}（{short}累计）"}
    if f.get("trade_total_yi") is not None:
        m_trade["v"] = _num(f.get("trade_total_yi")); m_trade["unit"] = "亿元"
    metrics.append(m_trade)
    m_rev = {"id": f"rev_{suffix}", "k": "区本级一般公共预算收入", "yoy": _pct(f.get("rev_yoy")), "status": "b",
             "note": f"税收 {_num(f.get('tax_total_yi')) or '—'} 亿、{_pct(f.get('tax_yoy'))}（{short}累计）"}
    if f.get("rev_total_yi") is not None:
        m_rev["v"] = _num(f.get("rev_total_yi")); m_rev["unit"] = "亿元"
    metrics.append(m_rev)

    def gap(goal, actual):
        try:
            return f"{float(actual) - float(goal):+.1f}pct"
        except Exception:
            return "—"

    g = extras.get("gdp_target") or {}
    targets = [
        {"k": "GDP 增长", "goal": g.get("goal", "+6%"), "actual": g.get("actual", "—"), "gap": g.get("gap", "—")},
        {"k": "规上工业增加值", "goal": "+9%", "actual": _pct(f.get("ind_va_yoy")), "gap": gap(9, f.get("ind_va_yoy"))},
        {"k": "固定资产投资", "goal": "+1%", "actual": _pct(f.get("fai_yoy")), "gap": gap(1, f.get("fai_yoy"))},
        {"k": "社会消费品零售", "goal": "+6%", "actual": _pct(f.get("retail_yoy")), "gap": gap(6, f.get("retail_yoy"))},
        {"k": "区本级财政收入", "goal": "+3%", "actual": _pct(f.get("rev_yoy")), "gap": gap(3, f.get("rev_yoy"))},
    ]
    obj = {
        "period": label,
        "periodShort": short,
        "released_at": record.get("published_at") or "",
        "source": record.get("url") or "",
        "metrics": metrics,
        "targets": targets,
    }
    safe_label = label.replace("'", "\\'")
    js = ("const HC_CURRENT=" + json.dumps(obj, ensure_ascii=False, separators=(",", ":")) + ";\n"
          "// 2025 人口背景")
    return js, label, f"{year:04d}-{month:02d}-{month_end:02d}", checked_at[:16].replace("T", " ")


def sync_data_js(record: dict, dry_run: bool = False):
    """同步 hc-viz/data.js 当期快报区；返回 (是否变更, 说明)。"""
    path = ROOT / "hc-viz/data.js"
    text = path.read_text(encoding="utf-8")
    extras = read_json(ROOT / "data/live-extras.json", {})
    now = now_cst()
    js, label, cur_date, checked = build_current_js(record, extras, now)
    m = re.search(r"const HC_CURRENT=\{.*?\};\n// 2025 人口背景", text, flags=re.S)
    if not m:
        return False, "未找到 hc-viz/data.js 的 HC_CURRENT 区块"
    new = text[:m.start()] + js + text[m.end():]
    asof = ("const HC_ASOF={official:'2025-12-31',officialLabel:'2025 全年',current:'" + cur_date + "',\n"
            " currentLabel:'" + label.replace("'", "\\'") + "',checked:'" + checked + "',\n"
            " note:'官方年度口径为 2025 全年终值；" + label.replace("'", "\\'") + " 为当期累计快报，两类增速不可直接比较。'};\n")
    new2, n = re.subn(r"const HC_ASOF=\{.*?\};\n", asof, new, count=1, flags=re.S)
    if n == 0:
        new2 = new
    changed = new2 != text
    if changed and not dry_run:
        atomic_write(path, new2)
    page_changes = []
    if not dry_run:
        page_changes = sync_static_pages(record)
    else:
        page_changes = []  # 干跑不改 HTML
    total_changed = changed or bool(page_changes)
    msg = (f"hc-viz/data.js 已同步至 {label}" if changed else "hc-viz/data.js 已是当期快报")
    if page_changes:
        msg += "；静态标签同步：" + "、".join(page_changes)
    return total_changed, msg



def sync_static_pages(record: dict):
    """同步少量写死在 HTML 里的当期快报数字/期次标签（只动明确匹配的片段）。"""
    f = record.get("facts") or {}
    year, month = record.get("year"), record.get("month") or 12
    lab = f"1-{month} 月"          # 统一版式：1-11 月（带空格）
    changes = []
    def num1(v):
        return "—" if v is None else f"{v:.1f}"
    def pct(v):
        return "—" if v is None else f"{v:+.1f}%"

    def patch(fn, subs):
        path = ROOT / fn
        if not path.exists():
            return
        s = path.read_text(encoding="utf-8"); o = s
        for pat, rep in subs:
            s = re.sub(pat, rep, s)
        if s != o:
            atomic_write(path, s); changes.append(fn)

    ind, fai = f.get("ind_va_yoy"), f.get("fai_yoy")
    subs_i = []
    if fai is not None:
        subs_i.append((r'(<div class="num" style="color:var\(--orange\)">)[+-]?[\d.]+(<em>%</em></div><div class="lab">2026 )1[—–-]\d+\s*月固投',
                       lambda m: m.group(1) + num1(fai) + m.group(2) + lab + "固投"))
    if ind is not None:
        val = f"只增 {ind:.1f}%" if ind >= 0 else f"下降 {abs(ind):.1f}%"
        subs_i.append((r'但 2026 年 1[—–-]\d+\s*月规上工业增加值(?:只增|下降) [\d.]+%',
                       f"但 2026 年 {lab}规上工业增加值{val}"))
    subs_i += [
        (r'(2025 规上工业利润 / 2026 )1[—–-]\d+\s*月(规上工业增加值)', lambda m: m.group(1) + lab + m.group(2)),
        (r'(当期目标差距 <span>2026 年 )1-\d+\s*月(快报)', lambda m: m.group(1) + lab + m.group(2)),
    ]
    patch("index.html", subs_i)

    subs_b = []
    if ind is not None:
        subs_b.append((r'(<span id="heroInd">)[+-]?[\d.]+(</span>)', lambda m: m.group(1) + f"{ind:.1f}" + m.group(2)))
        subs_b.append((r'(简报信号：规上工业增加值 )[+-]?[\d.]+%( · 固定资产投资 )[+-]?[\d.]+%',
                       lambda m: m.group(1) + pct(ind) + m.group(2) + pct(fai)))
    subs_b.append((r'规上工业增加值 · 1[—–-]\d+\s*月', f"规上工业增加值 · {lab}"))
    patch("briefing.html", subs_b)

    patch("spotlight.html", [
        (r'(2026 年 )1-\d+\s*月(快报)', lambda m: m.group(1) + lab + m.group(2)),
        (r'(2026 )1-\d+\s*(规上工业|固投|工业投资)', lambda m: m.group(1) + lab + m.group(2)),
        (r'1[—–-]\d+\s*月(固定资产投资同比|规上工业增加值回落到|外贸进出口同比)', lambda m: lab + m.group(1)),
    ])
    return changes

def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--dry-run", action="store_true")
    ap.add_argument("--timeout", type=int, default=20)
    args = ap.parse_args()

    cfg = read_json(ROOT / "config/live_sources.json", {})
    enabled = [s for s in cfg.get("sources", []) if s.get("enabled", True)]
    if not enabled:
        print(json.dumps({"changed": False, "summary": "没有启用的数据源"}, ensure_ascii=False))
        return 0
    src = enabled[0]

    latest = find_latest_brief(src["list_url"], src.get("title_pattern", "经济运行简况"), args.timeout)
    html = fetch(latest["url"], args.timeout)
    text = norm_text(html)
    parsed = parse_brief(text, latest["title"], latest["url"])

    live_path = ROOT / "data/live-current.json"
    old = read_json(live_path)
    h = content_hash(parsed)
    # 关键字段全缺失时拒绝写入（防止页面结构变了却写入空数据）
    f = parsed["facts"]
    required = ["ind_va_yoy", "fai_yoy", "retail_yoy", "trade_yoy", "rev_yoy"]
    missing = [k for k in required if f.get(k) is None]
    if len(missing) >= 3:
        print(json.dumps({"changed": False, "error": "解析到的新快报关键字段缺失过多",
                          "missing": missing, "parsed": parsed}, ensure_ascii=False))
        return 2

    now = now_cst()
    same_data = bool(old and old.get("content_hash") == h)
    record_preview = {"year": latest.get("year"), "month": latest.get("month"),
                      "period": latest.get("period"), **parsed, "content_hash": h}
    if same_data:
        js_changed, js_msg = sync_data_js(record_preview, dry_run=True)
        if not js_changed:
            print(json.dumps({"changed": False, "period": parsed.get("title"), "hash": h,
                              "summary": "官方公开数据无变化", "checked_at": now}, ensure_ascii=False))
            return 0
    record = {
        "schema_version": "live-current-v1",
        "region": "huicheng",
        "source_id": src["id"],
        "source_name": src["name"],
        "trust": src.get("trust", "official_public"),
        "fetched_at": now,
        "period": latest.get("period"),
        "year": latest.get("year"),
        "month": latest.get("month"),
        **parsed,
        "content_hash": h,
        "note": "仅抽取公开经济运行简况原文中的字段；缺失字段写 null；不改模型参数、权重与阈值。",
    }
    changes = describe_changes(old, record)
    page_map = read_json(ROOT / "data/page-map.json", {})
    pages = page_map.get("datasets", {}).get("live-current", {}).get("pages", [])

    headline = (
        f"{latest['title']}已发布：规上工业增加值 {f.get('ind_va_yoy'):+.1f}%、"
        f"固投 {f.get('fai_yoy'):+.1f}%、社消零 {f.get('retail_yoy'):+.1f}%、"
        f"进出口 {f.get('trade_yoy'):+.1f}%、区本级财政收入 {f.get('rev_yoy'):+.1f}%"
    )
    version = datetime.now(CST).strftime("%Y%m%d-%H%M%S")
    manifest = {
        "schema_version": "site-manifest-v1",
        "version": version,
        "updated_at": now,
        "headline": headline,
        "changed_datasets": ["live-current"],
        "affected_pages": pages,
        "source_url": latest["url"],
        "period": latest.get("period"),
        "source_title": latest["title"],
        "diff_summary": changes,
    }

    if args.dry_run:
        print(json.dumps({"changed": True, "dry_run": True, "parsed": record, "manifest": manifest}, ensure_ascii=False, indent=2))
        return 0

    if same_data:
        changes = ["页面数据文件 hc-viz/data.js 同步至当期快报"]
    js_changed, js_msg = sync_data_js(record, dry_run=False)
    manifest["data_js_synced"] = js_changed
    if not same_data:
        atomic_write(live_path, json.dumps(record, ensure_ascii=False, indent=2) + "\n")
    atomic_write(ROOT / "data/site-manifest.json", json.dumps(manifest, ensure_ascii=False, indent=2) + "\n")
    log_path = ROOT / "data/live-updates-log.jsonl"
    with open(log_path, "a", encoding="utf-8") as lf:
        lf.write(json.dumps({
            "at": now, "version": version, "changed": True, "period": latest.get("period"),
            "headline": headline, "changes": changes, "source_url": latest["url"],
            "affected_pages": len(pages),
        }, ensure_ascii=False) + "\n")
    print(json.dumps({"changed": True, "version": version, "headline": headline,
                      "changes": changes, "affected_pages": len(pages),
                      "source_url": latest["url"], "hash": h, "data_js": js_msg}, ensure_ascii=False))
    return 0


if __name__ == "__main__":
    sys.exit(main())

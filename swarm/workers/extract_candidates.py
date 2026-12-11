#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""从页面中抽取疑似指标数字，带上下文。纯确定性，不花 token。
排除 <style> 块与 style="" 属性里的值（那是样式，不是指标）。"""
import argparse, json, re, sys

NUM = re.compile(r'(?<![\w.])[-+]?\d+(?:\.\d+)?\s*(?:亿元|亿|万元|万|%|个百分点)')
STYLE_BLOCK = re.compile(r'<style[\s\S]*?</style>', re.I)
STYLE_ATTR = re.compile(r'style\s*=\s*"[^"]*"', re.I)


def mask(s):
    """把样式区替换成等长空白，保持偏移不变。"""
    def blank(m):
        return ' ' * (m.end() - m.start())
    return STYLE_ATTR.sub(blank, STYLE_BLOCK.sub(blank, s))


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("file")
    ap.add_argument("--context", type=int, default=90)
    ap.add_argument("--out", required=True)
    a = ap.parse_args()

    raw = open(a.file, encoding="utf-8").read()
    masked = mask(raw)
    out = []
    for i, m in enumerate(NUM.finditer(masked), 1):
        s, e = m.start(), m.end()
        out.append({
            "id": f"n{i:03d}",
            "value": m.group().strip(),
            "pos": s,
            "line": raw.count("\n", 0, s) + 1,
            "before": raw[max(0, s - a.context):s].replace("\n", " ").strip(),
            "after": raw[e:e + a.context].replace("\n", " ").strip(),
        })
    json.dump({"file": a.file, "count": len(out), "candidates": out},
              open(a.out, "w", encoding="utf-8"), ensure_ascii=False, indent=1)
    print(f"{a.file}: {len(out)} 个候选 -> {a.out}")


if __name__ == "__main__":
    sys.exit(main())

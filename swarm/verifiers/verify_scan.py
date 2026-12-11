#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""独立判定器：复核方舟 worker 对数字的判断。
worker 无权修改本文件。任何一条对不上，整体不通过。"""
import glob, json, os, re, sys

KINDS = {"indicator", "style", "decorative", "other"}
CONF = {"high", "medium", "low"}
GAP_HINT = ("缺", "未收录", "无对应", "没有", "不存在", "无此", "未纳入", "无此指标", "无人口", "未含")
MINUS = str.maketrans({"−": "-", "–": "-", "—": "-"})


def norm(s):
    return s.translate(MINUS).replace(" ", "")


def main():
    root = sys.argv[1] if len(sys.argv) > 1 else "."
    os.chdir(root)
    files = sorted(glob.glob("audit/numeric-scan-*.json"))
    files = [f for f in files if not f.endswith(".candidates.json") and not f.endswith(".judge.json")]
    if not files:
        print("没有待复核的扫描结果")
        return 1

    bad = []   # 真正的错误
    gaps = []  # 真源缺指标：不是 worker 的错，但要显式记账
    for jf in files:
        stem = jf[:-5]
        cf = stem + ".candidates.json"
        if not os.path.exists(cf):
            bad.append(f"{jf}: 缺少候选文件 {cf}")
            continue
        cand = json.load(open(cf, encoding="utf-8"))
        res = json.load(open(jf, encoding="utf-8"))
        data_src = open(res["data"], encoding="utf-8").read()
        data_ids = set(re.findall(r"id:\s*'([a-zA-Z0-9_]+)'", data_src))
        data_norm = norm(data_src)

        want = {c["id"]: c for c in cand["candidates"]}
        got = {}
        for it in res.get("items", []):
            i = it.get("id")
            if i in got:
                bad.append(f"{jf}: id {i} 重复")
            got[i] = it

        missing = set(want) - set(got)
        extra = set(got) - set(want)
        if missing:
            bad.append(f"{jf}: 漏判 {len(missing)} 条 {sorted(missing)[:5]}")
        if extra:
            bad.append(f"{jf}: 多出未知 id {sorted(extra)[:5]}")

        for i, it in got.items():
            if i not in want:
                continue
            if it.get("kind") not in KINDS:
                bad.append(f"{jf}: {i} kind 非法 {it.get('kind')}")
            if it.get("confidence") not in CONF:
                bad.append(f"{jf}: {i} confidence 非法 {it.get('confidence')}")
            if it.get("kind") == "indicator":
                did = it.get("data_id")
                note = it.get("note") or ""
                if not did or did == "null":
                    if any(h in note for h in GAP_HINT):
                        gaps.append(f"{i} 真源缺指标：{want[i]['value']}｜{note[:60]}")
                    else:
                        bad.append(f"{jf}: {i} 判为指标但未给出 data_id，且未说明是缺口")
                    continue
                if did not in data_ids:
                    bad.append(f"{jf}: {i} data_id「{did}」不存在于真源")
                    continue
                core = re.sub(r"[^\d.]", "", want[i]["value"])
                if core and norm(core) not in data_norm:
                    bad.append(f"{jf}: {i} 数值 {want[i]['value']} 在真源里找不到对应数字")

    if bad:
        print("复核不通过：")
        for b in bad[:20]:
            print(" -", b)
        if len(bad) > 20:
            print(f" …共 {len(bad)} 条问题")
        return 1
    n = sum(1 for _ in files)
    print(f"复核通过：{n} 个扫描文件，条目覆盖完整、映射合法、数值均可在真源中核到")
    if gaps:
        print(f"真源缺口 {len(gaps)} 条（非错误，建议补 data.js）：")
        for g in gaps:
            print("  GAP", g)
    return 0


if __name__ == "__main__":
    sys.exit(main())

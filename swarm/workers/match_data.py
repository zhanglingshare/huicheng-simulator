#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""确定性映射器：把模型判出的性质结果（不含 data_id）与数据真源做数值精确匹配。

设计原则：
- 模型只负责「这是什么性质」，不做映射——映射是字符串相等判断，不需要智能，需要绝对可靠。
- 只在指标的头部字段（id/k/v/total/per/sub/unit）里找数字，不碰 detail/note 散文，
  否则「常住人口 159.78 万」写在收入指标的注释里，会把人口错配到收入上。
- 匹配到唯一 id 才填 data_id；多义或零命中一律置 null，交给缺口报告，绝不猜。
"""
import json, re, sys

MINUS = str.maketrans({"−": "-", "–": "-", "—": "-", "－": "-"})
NUM = re.compile(r"-?\d+(?:\.\d+)?")


def norm(s):
    return s.translate(MINUS).replace(",", "").replace("，", "")


def load_headers(path):
    """返回 ({id: set(数字)}, {id: 出现次数})。同 id 多次定义时并集，出现次数用于报重。"""
    src = open(path, encoding="utf-8").read()
    heads, counts = {}, {}
    starts = [m for m in re.finditer(r"\{id:\s*'([A-Za-z0-9_]+)'", src)]
    for idx, m in enumerate(starts):
        end = starts[idx + 1].start() if idx + 1 < len(starts) else len(src)
        body = src[m.end():end]
        body = re.sub(r"spark:\s*'[^']*'", "", body)          # 去掉迷你折线坐标
        for cut in ("detail:", "note:", "tag:"):
            p = body.find(cut)
            if p >= 0:
                body = body[:p]
        i = m.group(1)
        heads.setdefault(i, set()).update(NUM.findall(norm(body)))
        counts[i] = counts.get(i, 0) + 1
    return heads, counts


def core_of(value):
    nums = NUM.findall(norm(value))
    return nums[0] if nums else None


def main():
    import argparse
    ap = argparse.ArgumentParser()
    ap.add_argument("--judged", required=True, help="judge_numbers.py 的输出")
    ap.add_argument("--data", default="hc-viz/data.js")
    ap.add_argument("--out", required=True)
    a = ap.parse_args()

    heads, counts = load_headers(a.data)
    dup = sorted(i for i, n in counts.items() if n > 1)
    doc = json.load(open(a.judged, encoding="utf-8"))
    cand_path = re.sub(r"\.judge\.json$", ".candidates.json", a.judged)
    cand = {c["id"]: c for c in json.load(open(cand_path, encoding="utf-8"))["candidates"]}

    exact = amb = none = 0
    for it in doc["items"]:
        c = cand.get(it["id"])
        it["data_id"] = None
        if it.get("kind") != "indicator" or not c:
            continue
        core = core_of(c["value"])
        if core is None:
            continue
        hits = [i for i, nums in heads.items()
                if core in nums or core.lstrip("-") in {n.lstrip("-") for n in nums}]
        sign_differ = bool(hits) and core not in heads[hits[0]]
        if len(hits) == 1:
            it["data_id"] = hits[0]
            it["match"] = "exact"
            if hits[0] in dup:
                it["confidence"] = "medium"
                it["note"] = (it.get("note") or "") + \
                    f"｜脚本核数：{core} 命中 {hits[0]}，但该 id 在真源中重复定义，口径存疑"
            else:
                it["confidence"] = "high"
                it["note"] = (it.get("note") or "") + f"｜脚本核数：{core} 唯一命中 {hits[0]}"
            if sign_differ:
                it["confidence"] = "medium"
                it["note"] += "（按绝对值命中，符号以真源为准）"
            exact += 1
        elif len(hits) > 1:
            it["match"] = "ambiguous"
            it["confidence"] = "low"
            it["note"] = (it.get("note") or "") + f"｜脚本核数：{core} 同时命中 {','.join(hits)}，不猜"
            amb += 1
        else:
            it["match"] = "none"
            it["confidence"] = "low"
            it["note"] = (it.get("note") or "") + f"｜脚本核数：真源口径无 {core}，属数据缺口"
            none += 1

    doc["mapping"] = {"exact": exact, "ambiguous": amb, "gap": none}
    doc["duplicate_ids"] = [{"id": i, "times": counts[i]} for i in dup]
    json.dump(doc, open(a.out, "w", encoding="utf-8"), ensure_ascii=False, indent=1)
    print(f"映射完成：精确 {exact} 条｜多义 {amb} 条｜缺口 {none} 条 -> {a.out}")
    if dup:
        print(f"⚠ 真源重定义 id {len(dup)} 个：{', '.join(dup)}（同 id 多口径，页面按 id 取数可能取错）")


if __name__ == "__main__":
    sys.exit(main())

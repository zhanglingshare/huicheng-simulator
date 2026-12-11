#!/usr/bin/env python3
"""校验 hot.json / life.json 是否符合网站渲染要求。
用法: python3 validate_json.py <repo目录>
退出码 0=通过, 1=有错误(会打印明细)。
"""
import json, sys, os

HOT_CATS = {"industry","livelihood","city","food","fun","gossip"}
TIERS = {"高","较高","中"}
SRCLEVELS = {"官方发布","媒体报道","市民讨论"}
DIRS = {"利好","中性","利空"}
LIFE_C = {"cafe","shop","night","kid","sport","show","food"}
LEVELS = {"高","较高","中"}
SEASONS = {"春","夏","秋","冬"}

errs = []

def err(msg): errs.append(msg)

def check_hot(path):
    try:
        d = json.load(open(path, encoding="utf-8"))
    except Exception as e:
        err(f"hot.json 解析失败: {e}"); return
    items = d.get("items")
    if not isinstance(items, list):
        err("hot.json 缺少 items 数组"); return
    if d.get("count") != len(items):
        err(f"hot.json count={d.get('count')} 但 items 实际 {len(items)} 条")
    for i, it in enumerate(items):
        p = f"items[{i}]"
        for k in ("title","summary","source","url"):
            if not it.get(k): err(f"{p} 缺 {k}")
        if it.get("cat") not in HOT_CATS: err(f"{p} cat={it.get('cat')!r} 非法")
        if it.get("tier") not in TIERS: err(f"{p} tier={it.get('tier')!r} 非法")
        if it.get("srcLevel") not in SRCLEVELS: err(f"{p} srcLevel={it.get('srcLevel')!r} 非法")
        fate = it.get("fate") or {}
        if fate.get("direction") not in DIRS: err(f"{p} fate.direction={fate.get('direction')!r} 非法")

def check_life(path):
    try:
        d = json.load(open(path, encoding="utf-8"))
    except Exception as e:
        err(f"life.json 解析失败: {e}"); return
    pulse = d.get("pulse")
    if not isinstance(pulse, list) or len(pulse) != 3:
        err(f"life.json pulse 应 3 条, 实际 {len(pulse) if isinstance(pulse,list) else '非数组'}")
    if d.get("season") not in SEASONS:
        err(f"life.json season={d.get('season')!r} 非法")
    spots = d.get("spots")
    if not isinstance(spots, list):
        err("life.json 缺少 spots 数组"); return
    for i, s in enumerate(spots):
        p = f"spots[{i}]"
        for k in ("n","d","why","watch"):
            if not s.get(k): err(f"{p} 缺 {k}")
        if s.get("c") not in LIFE_C: err(f"{p} c={s.get('c')!r} 非法")
        if s.get("level") not in LEVELS: err(f"{p} level={s.get('level')!r} 非法")
        hot = s.get("hot")
        if not isinstance(hot, (int,float)) or not (40 <= hot <= 100):
            err(f"{p} hot={hot!r} 应在 40-100")

def main():
    repo = sys.argv[1] if len(sys.argv) > 1 else "."
    check_hot(os.path.join(repo, "hot.json"))
    check_life(os.path.join(repo, "life.json"))
    if errs:
        print("校验失败:")
        for e in errs: print("  -", e)
        sys.exit(1)
    print("校验通过: hot.json / life.json 字段与数值范围 OK")

if __name__ == "__main__":
    main()

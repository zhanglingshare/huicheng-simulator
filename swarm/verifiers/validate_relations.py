#!/usr/bin/env python3
"""校验惠城关系底座（data/relationship-*.json 三件套）。
用法: python3 validate_relations.py <仓库目录>
退出码 0=通过, 1=有错误(打印明细)。
"""
import json, os, sys

# ---- 枚举 ----
GRADES = {"A", "B", "C"}
ETYPES = {"已证实事实", "证据推断", "待验证假设"}
CONFS = {"高", "中", "低"}
CHANGES = {"新增", "增强", "减弱", "断裂", "退出", "无显著变化", "待核实"}
NTYPES = {"core", "anchor", "cluster", "enterprise", "infrastructure", "external", "agriculture", "exit"}
NSTATUS = {"active", "new", "pending", "exit"}
RTYPES = {"supply_chain", "investment", "commute", "transport", "tourism_consumption", "eco_constraint", "regional"}
CTYPES = {"new_entity", "new_edge", "strengthen", "weaken", "exit", "break", "alternative"}
SRC_TYPES = {"政府文件", "官方统计", "媒体报道", "企业公告", "项目公示", "规划方案"}
DIRS = {"有方向", "双向", "方向未知"}

errs, warns = [], []
def err(m): errs.append(m)
def warn(m): warns.append(m)

def load(path):
    try:
        with open(path, encoding="utf-8") as f:
            return json.load(f)
    except FileNotFoundError:
        err(f"缺少文件: {path}")
    except Exception as e:
        err(f"{path} 解析失败: {e}")
    return None

def is_url(u):
    return isinstance(u, str) and u.startswith("http")

def dup_check(ids, label):
    seen, dups = set(), set()
    for x in ids:
        if x in seen: dups.add(x)
        seen.add(x)
    if dups: err(f"{label} 重复ID: {sorted(dups)}")

def main():
    repo = sys.argv[1] if len(sys.argv) > 1 else "."
    data_dir = os.path.join(repo, "data")
    ev = load(os.path.join(data_dir, "relationship-evidence-v1.json"))
    src = load(os.path.join(data_dir, "relationship-sources-v1.json"))
    chg = load(os.path.join(data_dir, "relationship-changes-v1.json"))
    if not (ev and src and chg):
        sys.exit(1)

    node_ids = {n["node_id"] for n in ev.get("nodes", [])}
    edge_ids = {e["edge_id"] for e in ev.get("edges", [])}
    source_ids = {s["source_id"] for s in src.get("sources", [])}

    # 1) 重复
    dup_check([n["node_id"] for n in ev.get("nodes", [])], "node")
    dup_check([e["edge_id"] for e in ev.get("edges", [])], "edge")
    dup_check([s["source_id"] for s in src.get("sources", [])], "source")
    dup_check([c["change_id"] for c in chg.get("changes", [])], "change")

    # 2) 悬空引用
    for e in ev.get("edges", []):
        if e["source_node_id"] not in node_ids:
            err(f"{e['edge_id']} source 悬空: {e['source_node_id']}")
        if e["target_node_id"] not in node_ids:
            err(f"{e['edge_id']} target 悬空: {e['target_node_id']}")
        for s in e.get("source_ids", []):
            if s not in source_ids: err(f"{e['edge_id']} source_id 悬空: {s}")
    for n in ev.get("nodes", []):
        for s in n.get("source_ids", []):
            if s not in source_ids: err(f"node {n['node_id']} source_id 悬空: {s}")
    for c in chg.get("changes", []):
        for n in c.get("involved_node_ids", []):
            if n not in node_ids: err(f"{c['change_id']} node 悬空: {n}")
        for x in c.get("involved_edge_ids", []):
            if x not in edge_ids: err(f"{c['change_id']} edge 悬空: {x}")
        for s in c.get("source_ids", []):
            if s not in source_ids: err(f"{c['change_id']} source 悬空: {s}")

    # 3) 关键字段
    node_req = ["node_id","name","node_type","node_status","change_status","evidence_grade","source_ids"]
    edge_req = ["edge_id","source_node_id","target_node_id","relation_type","evidence_type",
                "evidence_grade","confidence","strength_basis","source_ids","change_status"]
    src_req = ["source_id","title","publisher","source_type","url","published_at"]
    for n in ev.get("nodes", []):
        for k in node_req:
            if k not in n or n[k] in (None, ""):
                err(f"node {n.get('node_id')} 缺字段 {k}")
    for e in ev.get("edges", []):
        for k in edge_req:
            if k not in e or e[k] in (None, ""):
                err(f"edge {e.get('edge_id')} 缺字段 {k}")
    for s in src.get("sources", []):
        for k in src_req:
            if k not in s or s[k] in (None, ""):
                err(f"source {s.get('source_id')} 缺字段 {k}")

    # 4) URL 合法
    for s in src.get("sources", []):
        if not is_url(s.get("url")):
            err(f"source {s.get('source_id')} URL 非法: {s.get('url')!r}")
        if s.get("source_type") not in SRC_TYPES:
            err(f"source {s.get('source_id')} source_type 非法")

    # 5) 枚举合法
    for n in ev.get("nodes", []):
        if n.get("node_type") not in NTYPES: err(f"node {n['node_id']} node_type 非法")
        if n.get("node_status") not in NSTATUS: err(f"node {n['node_id']} node_status 非法")
        if n.get("evidence_grade") not in GRADES: err(f"node {n['node_id']} grade 非法")
        if n.get("change_status") not in CHANGES: err(f"node {n['node_id']} change_status 非法")
    for e in ev.get("edges", []):
        if e.get("relation_type") not in RTYPES: err(f"edge {e['edge_id']} relation_type 非法")
        if e.get("evidence_type") not in ETYPES: err(f"edge {e['edge_id']} etype 非法")
        if e.get("evidence_grade") not in GRADES: err(f"edge {e['edge_id']} grade 非法")
        if e.get("confidence") not in CONFS: err(f"edge {e['edge_id']} confidence 非法")
        if e.get("change_status") not in CHANGES: err(f"edge {e['edge_id']} change_status 非法")
        if e.get("direction") not in DIRS: err(f"edge {e['edge_id']} direction 非法")
    for c in chg.get("changes", []):
        if c.get("change_type") not in CTYPES: err(f"change {c['change_id']} change_type 非法")

    # 6) 自洽性
    for e in ev.get("edges", []):
        if e["evidence_grade"] == "C" and e["evidence_type"] == "已证实事实":
            err(f"edge {e['edge_id']} C级却标已证实事实")
        if e["evidence_grade"] == "A" and e["evidence_type"] == "待验证假设":
            warn(f"edge {e['edge_id']} A级却标待验证假设")
        m = e.get("metric")
        if m and not all(k in m for k in ("metric_name", "metric_value", "metric_unit")):
            err(f"edge {e['edge_id']} metric 缺字段")
        if e.get("change_status") == "断裂" and e.get("evidence_grade") == "C":
            warn(f"edge {e['edge_id']} 断裂标C级——请确认是情景假设还是已证实")

    # 7) 统计
    print("=" * 50)
    print(f"节点 {len(ev.get('nodes', []))} | 边 {len(ev.get('edges', []))} | 来源 {len(src.get('sources', []))} | 变化 {len(chg.get('changes', []))}")
    from collections import Counter
    print("边 grade:", dict(Counter(e["evidence_grade"] for e in ev.get("edges", []))))
    print("边 change:", dict(Counter(e["change_status"] for e in ev.get("edges", []))))
    print("=" * 50)
    for w in warns:
        print("  [提示]", w)
    if errs:
        print("校验失败:")
        for e in errs: print("  -", e)
        sys.exit(1)
    print("✅ 校验通过：无悬空引用、无重复、字段完整、URL 合法、枚举自洽")

if __name__ == "__main__":
    main()

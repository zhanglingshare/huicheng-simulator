#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
蜂群调度骨架 v0.1 —— 惠城模拟器

设计边界（很重要）：
  1. 本脚本是大脑：确定性状态机，可复现、可审计。行为不依赖模型心情。
  2. worker 由 tasks.json 里的 cmd 决定；cmd 为空则空跑，不消耗任何 token。
  3. 判定器在 swarm/verifiers/，worker 无权修改（444 只读）。
  4. 永不自动合并：合格任务只产出 patch + verdict，是否 apply 由人决定。
  5. 预算闸门优先于并发：额度不够，任务直接 blocked。

用法：
  python3 swarm/orchestrator.py --tasks swarm/tasks.example.json
  python3 swarm/orchestrator.py --tasks ... --workers 3
"""
import argparse
import fnmatch
import json
import os
import shutil
import subprocess
import sys
from concurrent.futures import ThreadPoolExecutor, as_completed
from datetime import datetime
from pathlib import Path

SWARM = Path(__file__).resolve().parent
REPO = SWARM.parent
VERIFIERS = SWARM / "verifiers"


def load_json(p, default=None):
    try:
        with open(p, "r", encoding="utf-8") as f:
            return json.load(f)
    except FileNotFoundError:
        return default


def sh(cmd, cwd, check=False):
    r = subprocess.run(cmd, cwd=cwd, shell=True, capture_output=True, text=True)
    if check and r.returncode != 0:
        raise RuntimeError(f"{cmd}\n{r.stdout}\n{r.stderr}")
    return r


def changed_paths(wt):
    """工作树里所有相对仓库根的变更路径（含未跟踪）。"""
    r = sh("git status --porcelain", cwd=wt, check=True)
    out = []
    for line in r.stdout.splitlines():
        if not line.strip():
            continue
        p = line[3:].strip()
        if " -> " in p:          # rename
            p = p.split(" -> ")[-1]
        out.append(p.strip('"'))
    return sorted(set(out))


def scope_check(paths, territory):
    """deny 优先，其次必须命中 allow。返回违规列表。"""
    bad = []
    for p in paths:
        if any(fnmatch.fnmatch(p, d) for d in territory.get("deny", [])):
            bad.append((p, "命中禁区"))
        elif not any(fnmatch.fnmatch(p, a) for a in territory.get("allow", [])):
            bad.append((p, "不在领地白名单"))
    return bad


def budget_gate(state, budget, est_tokens):
    today = datetime.now().strftime("%Y-%m-%d")
    used_t = state.get("tokens", 0) if state.get("date") == today else 0
    used_c = state.get("calls", 0) if state.get("date") == today else 0
    if est_tokens > budget["per_task_cap_tokens"]:
        return False, f"单任务预估 {est_tokens} 超上限 {budget['per_task_cap_tokens']}"
    if used_t + est_tokens > budget["daily_cap_tokens"]:
        return False, f"今日额度不足（已用 {used_t} / {budget['daily_cap_tokens']}）"
    if used_c + 1 > budget["daily_cap_calls"]:
        return False, f"今日调用次数已满（{used_c} / {budget['daily_cap_calls']}）"
    return True, ""


def run_task(task, territory, runs_dir, state, budget):
    tid, run_id = task["id"], task.get("_run_id", "run")
    est = int(task.get("est_tokens", 0))

    ok, why = budget_gate(state, budget, est)
    if not ok:
        return {"task": tid, "verdict": "blocked", "reason": why, "files": [], "patch": None}

    base = runs_dir / run_id / tid
    wt = base / "wt"
    if base.exists():
        shutil.rmtree(base, ignore_errors=True)
    base.mkdir(parents=True, exist_ok=True)

    sh(f'git worktree add --detach "{wt}" HEAD', cwd=REPO, check=True)
    try:
        # ---- worker ----
        cmd = (task.get("cmd") or "").strip()
        worker_log = "(空跑：未接入 worker)"
        if cmd:
            r = sh(cmd, cwd=wt)
            worker_log = (r.stdout + r.stderr).strip()[:2000]
            if r.returncode != 0:
                (base / "worker.log").write_text(worker_log, encoding="utf-8")
                return {"task": tid, "verdict": "failed", "reason": f"worker 退出码 {r.returncode}",
                        "files": [], "patch": None, "log": worker_log}

        files = changed_paths(wt)

        # ---- 判定器（只读副本，与 worker 隔离）----
        ver_fail = []
        if files:
            for tpl in territory.get("verifiers", []):
                c = tpl.format(verifiers=VERIFIERS, wt=wt)
                r = sh(c, cwd=wt)
                if r.returncode != 0:
                    ver_fail.append(f"{c.split('/')[-1].split()[0]}: {r.stdout.strip()[-400:] or r.stderr.strip()[-400:]}")

        # ---- 越界审计 ----
        bad = scope_check(files, territory)

        # ---- 出 patch（无论成败都留证）----
        patch = None
        if files:
            sh("git add -A", cwd=wt)
            pr = sh("git diff --cached HEAD --binary", cwd=wt)
            patch = base / "out.patch"
            patch.write_text(pr.stdout, encoding="utf-8")
        (base / "verdict.json").write_text(json.dumps({
            "task": tid, "territory": task["territory"], "files": files,
            "verifier_fail": ver_fail, "scope_violation": bad,
        }, ensure_ascii=False, indent=2), encoding="utf-8")
        (base / "worker.log").write_text(worker_log, encoding="utf-8")

        if bad:
            reason = "; ".join(f"{p}({w})" for p, w in bad)
            return {"task": tid, "verdict": "blocked", "reason": f"越界：{reason}",
                    "files": files, "patch": str(patch) if patch else None, "log": worker_log}
        if ver_fail:
            return {"task": tid, "verdict": "failed", "reason": "判定器未通过：" + " | ".join(ver_fail),
                    "files": files, "patch": str(patch) if patch else None, "log": worker_log}

        # 计入预算
        state.setdefault("date", datetime.now().strftime("%Y-%m-%d"))
        if state["date"] != datetime.now().strftime("%Y-%m-%d"):
            state["date"] = datetime.now().strftime("%Y-%m-%d")
            state["tokens"] = 0
            state["calls"] = 0
        state["tokens"] = state.get("tokens", 0) + est
        state["calls"] = state.get("calls", 0) + 1

        return {"task": tid, "verdict": "passed", "reason": "判定器全过、领地无越界",
                "files": files, "patch": str(patch) if patch else None, "log": worker_log}
    finally:
        sh(f'git worktree remove --force "{wt}"', cwd=REPO)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--tasks", required=True)
    ap.add_argument("--workers", type=int, default=0, help="覆盖 tasks.json 的并发数")
    ap.add_argument("--runs-dir", default=os.path.expanduser("~/huicheng-swarm-runs"))
    args = ap.parse_args()

    tasks_cfg = load_json(args.tasks)
    territories = load_json(SWARM / "territories.json")
    budget = load_json(SWARM / "budget.json")
    state_path = SWARM / "budget-state.json"
    state = load_json(state_path, {}) or {}
    runs_dir = Path(args.runs_dir)

    run_id = tasks_cfg.get("run_id") or datetime.now().strftime("%Y%m%d-%H%M%S")
    tasks = tasks_cfg["tasks"]
    for t in tasks:
        t["_run_id"] = run_id
    parallel = args.workers or int(tasks_cfg.get("max_parallel", 2))

    print(f"\n运行 {run_id}｜任务 {len(tasks)} 个｜并发 {parallel}｜预算 {budget['daily_cap_tokens']} tokens/日\n")
    print(f"{'任务':<18}{'领地':<12}{'结论':<10}{'变更文件':<10}说明")
    print("-" * 78)

    done, results = set(), []
    ledger = open(SWARM / "ledger.jsonl", "a", encoding="utf-8")

    while len(done) < len(tasks):
        ready = [t for t in tasks if t["id"] not in done and all(d in done for d in t.get("deps", []))]
        if not ready:
            for t in tasks:
                if t["id"] not in done:
                    results.append({"task": t["id"], "verdict": "blocked", "reason": "依赖未满足", "files": []})
                    done.add(t["id"])
            break
        with ThreadPoolExecutor(max_workers=parallel) as ex:
            futs = {ex.submit(run_task, t, territories[t["territory"]], runs_dir, state, budget): t for t in ready}
            for f in as_completed(futs):
                r = f.result()
                done.add(r["task"])
                results.append(r)
                print(f"{r['task']:<18}{futs[f]['territory']:<12}{r['verdict']:<10}{len(r['files']):<10}{r['reason'][:40]}")
                ledger.write(json.dumps({"ts": datetime.now().isoformat(timespec="seconds"), "run_id": run_id, **r},
                                        ensure_ascii=False) + "\n")

    ledger.close()
    state_path.write_text(json.dumps(state, ensure_ascii=False, indent=2), encoding="utf-8")

    p = sum(1 for r in results if r["verdict"] == "passed")
    b = sum(1 for r in results if r["verdict"] == "blocked")
    fl = sum(1 for r in results if r["verdict"] == "failed")
    print("-" * 78)
    print(f"通过 {p}｜拦截 {b}｜失败 {fl}｜今日已用 {state.get('tokens', 0)} tokens / {state.get('calls', 0)} 次\n")
    print("合格任务只产出 patch，不会自动合并。确认后手动 apply。")


if __name__ == "__main__":
    sys.exit(main())

#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""惠城产业风洞 · 本地实时更新中心

用法：
  python3 server/update_server.py            # http://127.0.0.1:8900
  python3 server/update_server.py --port 8900 --host 127.0.0.1

安全边界：
  - 只监听本机回环地址；密码只用于本地防误触，不构成公网安全边界。
  - 密码默认 zl888888，可用环境变量 HC_UPDATE_PASSWORD 覆盖，不写入前端。
  - 更新任务串行执行，失败保留旧数据，不做破坏性重写。
"""
from __future__ import annotations
import argparse
import json
import os
import secrets
import subprocess
import sys
import threading
import time
import uuid
from datetime import datetime, timezone, timedelta
from pathlib import Path

from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel

ROOT = Path(__file__).resolve().parent.parent
CST = timezone(timedelta(hours=8))
PASSWORD = os.environ.get("HC_UPDATE_PASSWORD", "zl888888")
UPDATE_SCRIPT = ROOT / "scripts" / "realtime_update.py"

app = FastAPI(title="Huicheng Live Update Center", docs_url=None, redoc_url=None)
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_methods=["GET", "POST"],
    allow_headers=["*"],
)

JOBS: dict[str, dict] = {}
JOB_LOCK = threading.Lock()
RUN_LOCK = threading.Lock()


def now_cst() -> str:
    return datetime.now(CST).isoformat(timespec="seconds")


class UpdateReq(BaseModel):
    password: str


def _read_json(path: Path, default=None):
    try:
        return json.loads(path.read_text(encoding="utf-8"))
    except Exception:
        return default


def _run_job(job_id: str, extra_args=None):
    cmd = [sys.executable, "-u", str(UPDATE_SCRIPT)] + list(extra_args or [])
    with JOB_LOCK:
        JOBS[job_id].update(status="running", started_at=now_cst(), log=[])
    rc = 0
    out_lines = []
    try:
        proc = subprocess.Popen(cmd, cwd=str(ROOT), stdout=subprocess.PIPE, stderr=subprocess.STDOUT,
                                text=True, encoding="utf-8", errors="replace")
        for line in proc.stdout:
            line = line.rstrip("\n")
            out_lines.append(line)
            with JOB_LOCK:
                JOBS[job_id]["log"] = out_lines[-80:]
            if len(out_lines) > 200:
                out_lines = out_lines[-200:]
        rc = proc.wait(timeout=120)
    except Exception as e:
        out_lines.append("ERROR: " + repr(e))
        rc = 1
    result = None
    for line in reversed(out_lines):
        line = line.strip()
        if line.startswith("{") and line.endswith("}"):
            try:
                result = json.loads(line)
                break
            except Exception:
                pass
    manifest = _read_json(ROOT / "data/site-manifest.json", {})
    with JOB_LOCK:
        JOBS[job_id].update(
            status="done" if rc == 0 else "failed",
            finished_at=now_cst(),
            returncode=rc,
            result=result,
            manifest=manifest,
            log=out_lines[-80:],
        )


@app.get("/api/health")
def health():
    return {"ok": True, "service": "huicheng-live-update", "time": now_cst()}


@app.get("/api/manifest")
def manifest():
    return JSONResponse(_read_json(ROOT / "data/site-manifest.json", {}), headers={"Cache-Control": "no-store"})


@app.post("/api/update/start")
def update_start(req: UpdateReq):
    if not secrets.compare_digest(str(req.password or ""), PASSWORD):
        raise HTTPException(status_code=403, detail="密码不正确")
    if not RUN_LOCK.acquire(blocking=False):
        with JOB_LOCK:
            active = next((jid for jid, j in JOBS.items() if j.get("status") in ("queued", "running")), None)
        raise HTTPException(status_code=409, detail={"message": "已有更新任务在运行", "job_id": active})
    job_id = uuid.uuid4().hex[:12]
    with JOB_LOCK:
        JOBS[job_id] = {"job_id": job_id, "status": "queued", "created_at": now_cst(), "log": []}
    def runner():
        try:
            _run_job(job_id)
        finally:
            RUN_LOCK.release()
    threading.Thread(target=runner, daemon=True).start()
    return {"job_id": job_id, "status": "queued"}


@app.get("/api/update/status/{job_id}")
def update_status(job_id: str):
    with JOB_LOCK:
        job = JOBS.get(job_id)
        if not job:
            raise HTTPException(status_code=404, detail="任务不存在")
        return dict(job)


# 静态站点放最后（根路径挂载，不覆盖 /api）
app.mount("/", StaticFiles(directory=str(ROOT), html=True), name="site")


def main():
    import uvicorn
    ap = argparse.ArgumentParser()
    ap.add_argument("--host", default="127.0.0.1")
    ap.add_argument("--port", type=int, default=8900)
    args = ap.parse_args()
    print(f"惠城实时更新中心: http://{args.host}:{args.port}/  (仅本机，密码保护)")
    uvicorn.run(app, host=args.host, port=args.port, log_level="warning")


if __name__ == "__main__":
    main()

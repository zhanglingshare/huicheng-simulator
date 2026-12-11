#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""方舟 worker：判断每个候选数字是不是指标，并映射到 data.js 字段。
只做判断，不改文件；结论由 verify_scan.py 独立复核。"""
import argparse, json, os, re, subprocess, sys

ENV = dict(os.environ, ARKCLI_NO_UPDATE_NOTIFIER="1", ARKCLI_NO_TUI="1",
           ARKCLI_CALLER_TYPE="ai_agent", ARKCLI_CALLER_NAME="doubao",
           ARKCLI_SKILL_NAME="arkcli-chat")

SYS = """你是数据审计员。任务是判断网页里每一个硬编码数字的性质。
分类只能是以下四种之一：
- indicator：真实的统计指标数值（GDP、增速、金额、占比等），页面本应读取数据真源
- style：样式值（宽度、位置、比例、透明度等）
- decorative：装饰性文字（序号、年份、版本号、计数等）
- other：无法判断

你只需要判断性质，不要做任何数据映射：data_id 由下游脚本用数值精确匹配完成，你的输出里不要出现 data_id 字段。
note 要写清这个数字在页面上是什么（如"全区 GDP""三栋镇镇级 GDP""卡片宽度"）。
只输出 JSON，不要解释，不要代码块围栏。格式：
{"items":[{"id":"n001","kind":"indicator","confidence":"high","note":"全区地区生产总值"}]}"""


def call(prompt, model=None, max_out=6000, schema=None):
    cmd = ["arkcli", "+chat", "--format", "json", "--thinking", "disabled",
           "--max-output-tokens", str(max_out), "--no-progress"]
    if schema:
        cmd += ["--text-format", "json_schema", "--text-schema", schema, "--text-strict"]
    if model:
        cmd += ["--model", model]
    cmd.append(prompt)
    r = subprocess.run(cmd, capture_output=True, text=True, env=ENV, timeout=300)
    if r.returncode != 0:
        raise RuntimeError(f"arkcli 失败: {r.stderr[-600:]}")
    d = json.loads(r.stdout)
    return d.get("content", ""), d.get("usage", {}), d.get("id")


def parse_json(text):
    t = text.strip()
    t = re.sub(r"^```(?:json)?\s*|\s*```$", "", t)
    try:
        return json.loads(t)
    except Exception:
        m = re.search(r"\{[\s\S]*\}", t)
        if m:
            return json.loads(m.group())
        raise


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--candidates", required=True)
    ap.add_argument("--data", required=True)
    ap.add_argument("--out", required=True)
    ap.add_argument("--batch", type=int, default=16)
    ap.add_argument("--schema", default="swarm/workers/scan.schema.json")
    ap.add_argument("--model", default=None)
    a = ap.parse_args()

    cand = json.load(open(a.candidates, encoding="utf-8"))
    data_src = open(a.data, encoding="utf-8").read()
    items = cand["candidates"]
    ids = sorted(set(re.findall(r"id:\s*'([a-zA-Z0-9_]+)'", data_src)))

    results, usage_total, resp_ids = [], 0, []
    for i in range(0, len(items), a.batch):
        chunk = items[i:i + a.batch]
        lines = [f"{c['id']} | 值={c['value']} | 行{c['line']} | …{c['before'][-70:]}◆{c['after'][:70]}…"
                 for c in chunk]
        prompt = (f"数据真源中已有的指标 id：{', '.join(ids)}\n\n"
                  f"数据真源全文：\n{data_src}\n\n"
                  f"页面 {cand['file']} 的待判候选（共 {len(chunk)} 条）：\n" + "\n".join(lines))
        content, usage, rid = call(prompt, a.model, schema=a.schema)
        usage_total += int(usage.get("total_tokens", 0))
        resp_ids.append(rid)
        part = parse_json(content)
        results.extend(part.get("items", []))
        print(f"  批次 {i//a.batch+1}: {len(part.get('items', []))} 条, {usage.get('total_tokens',0)} tokens")

    json.dump({"file": cand["file"], "data": a.data, "items": results,
               "usage_total": usage_total, "response_ids": resp_ids},
              open(a.out, "w", encoding="utf-8"), ensure_ascii=False, indent=1)
    print(f"判断完成 {len(results)} 条，共 {usage_total} tokens -> {a.out}")


if __name__ == "__main__":
    sys.exit(main())

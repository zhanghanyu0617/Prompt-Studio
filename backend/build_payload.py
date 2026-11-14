#!/usr/bin/env python3
"""
把 backend/functions/<name>/index.ts 与其依赖的 _shared/*.ts 组装成
Supabase deploy_edge_function 所需的 files[] 数组（扁平结构）。

Supabase 部署时 _shared/ 会被拍平到函数根目录，所以这里把所有模块
统一放到根级，import 路径从 '../_shared/x.ts' 改写为 './x.ts'。

用法：
    python3 build_payload.py <function-name> [--live-index <path>]
输出：
    /tmp/payload_<name>.json   （可直接喂给 deploy 工具）
"""
import json
import re
import sys
from pathlib import Path

BASE = Path(__file__).resolve().parent / "functions"
SHARED = BASE / "_shared"

# Supabase 项目 ref（Prompt-Studio）。deploy_edge_function 要求必传。
PROJECT_ID = "afyeslpcmqyzajasxssh"

# 每个函数的 _shared 依赖集合
DEPS = {
    "chat": ["cors.ts", "supabase.ts", "auth.ts", "secrets.ts", "quota.ts", "modality.ts", "providers.ts", "agnes.ts", "upstream-error.ts"],
    "image": ["cors.ts", "supabase.ts", "auth.ts", "secrets.ts", "quota.ts", "modality.ts", "providers.ts", "agnes.ts", "storage.ts", "upstream-error.ts"],
    "polish": ["cors.ts", "supabase.ts", "auth.ts", "secrets.ts", "quota.ts", "modality.ts", "providers.ts", "agnes.ts", "upstream-error.ts"],
    "translate": ["cors.ts", "supabase.ts", "auth.ts", "secrets.ts", "quota.ts", "modality.ts", "providers.ts", "agnes.ts", "upstream-error.ts"],
    "video-create": ["cors.ts", "supabase.ts", "auth.ts", "secrets.ts", "quota.ts", "modality.ts", "providers.ts", "agnes.ts", "storage.ts", "upstream-error.ts"],
    "video-status": ["cors.ts", "supabase.ts", "auth.ts", "secrets.ts", "quota.ts", "modality.ts", "providers.ts", "agnes.ts", "upstream-error.ts"],
    "model-options": ["cors.ts", "supabase.ts", "auth.ts", "modality.ts"],
    "admin-models": ["cors.ts", "supabase.ts", "auth.ts", "modality.ts"],
    "admin-providers": ["cors.ts", "supabase.ts", "auth.ts", "secrets.ts", "modality.ts", "providers.ts", "upstream-error.ts", "agnes.ts"],
    "payment-create": ["cors.ts", "supabase.ts", "auth.ts", "secrets.ts", "util.ts"],
    "payment-config": ["cors.ts", "supabase.ts", "auth.ts", "secrets.ts"],
    "payment-notify": ["cors.ts", "supabase.ts", "secrets.ts", "util.ts"],
    "payment-status": ["cors.ts", "supabase.ts", "auth.ts"],
    "site-config": ["cors.ts", "supabase.ts", "secrets.ts"],
    "register": ["cors.ts", "supabase.ts", "auth.ts", "secrets.ts"],
    "send-code": ["cors.ts", "supabase.ts", "auth.ts", "secrets.ts", "smtp.ts"],
}

VERIFY_JWT = {
    "model-options": False,
    "payment-notify": False,
    # 落地页/未登录也要读到联系方式，本函数只输出两个白名单字段
    "site-config": False,
    # 注册在登录之前发生，本来就没有 JWT
    "register": False,
    "send-code": False,
    "chat": True,
    "image": True,
    "polish": True,
    "translate": True,
    "video-create": True,
    "video-status": True,
    "admin-models": True,
    "admin-providers": True,
    "payment-create": True,
    "payment-config": True,
    "payment-status": True,
}


def rewrite(src: str) -> str:
    """../_shared/x.ts  ->  ./x.ts"""
    src = re.sub(r"['\"]\.\./_shared/([A-Za-z0-9_.\-]+)['\"]", r"'./\1'", src)
    return src


def build(name: str, live_index: str | None = None) -> dict:
    if live_index:
        index_src = Path(live_index).read_text(encoding="utf-8")
    else:
        index_src = (BASE / name / "index.ts").read_text(encoding="utf-8")

    files = [{"name": "index.ts", "content": rewrite(index_src)}]

    deps = DEPS.get(name)
    if deps is None:
        raise SystemExit(f"未知函数 {name}，请先在 DEPS 中登记其依赖")

    for dep in deps:
        p = SHARED / dep
        if not p.exists():
            raise SystemExit(f"缺少共享模块: {p}")
        files.append({"name": dep, "content": rewrite(p.read_text(encoding="utf-8"))})

    return {
        "project_id": PROJECT_ID,
        "name": name,
        "entrypoint_path": "index.ts",
        "verify_jwt": VERIFY_JWT.get(name, True),
        "files": files,
    }


if __name__ == "__main__":
    name = sys.argv[1]
    live = None
    if "--live-index" in sys.argv:
        live = sys.argv[sys.argv.index("--live-index") + 1]
    payload = build(name, live)
    out = Path(f"/tmp/payload_{name}.json")
    out.write_text(json.dumps(payload, ensure_ascii=False), encoding="utf-8")
    print(f"{out}  files={[f['name'] for f in payload['files']]}  verify_jwt={payload['verify_jwt']}")

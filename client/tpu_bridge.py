#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
Google Cloud TPU v6e-4 (qwen4-bf16-worker) オンデマンド連携ブリッジ
- 標準ライブラリ + gcloud CLI のみで動作
- TPU VM の状態確認 / 起動 / 停止
- GCS バケット (gs://tohostudio-qwen4-jobs-toho-studio) 経由のオンデマンド推論ジョブ投入・結果取得
  * text  -> google/gemma-4-31B-it (vLLM JAX-native BF16)
  * image -> stabilityai/sdxl-turbo (PNG)
  * audio -> facebook/musicgen-small (WAV)
- 処理完了後は TPU VM 側の startup_worker.sh が自動停止し、20分安全タイマーで課金暴走を防止します。
"""

import base64
import json
import os
import shutil
import subprocess
import tempfile
import time
import uuid
from typing import Any, Dict, List, Optional, Tuple

DEFAULT_TPU_PROJECT = os.environ.get("TOHO_TPU_PROJECT", "toho-studio")
DEFAULT_TPU_ZONE = os.environ.get("TOHO_TPU_ZONE", "asia-northeast1-b")
DEFAULT_TPU_NAME = os.environ.get("TOHO_TPU_NAME", "qwen4-bf16-worker")
DEFAULT_TPU_BUCKET = os.environ.get("TOHO_TPU_BUCKET", "tohostudio-qwen4-jobs-toho-studio")


def _find_gcloud_bin() -> str:
    found = shutil.which("gcloud")
    if found:
        return found
    for cand in (
        "/usr/bin/gcloud",
        "/usr/local/bin/gcloud",
        "/snap/bin/gcloud",
        os.path.expanduser("~/google-cloud-sdk/bin/gcloud"),
    ):
        if os.path.isfile(cand) and os.access(cand, os.X_OK):
            return cand
    return ""


def _run_gcloud(args: List[str], timeout: float = 25.0) -> Tuple[int, str, str]:
    gcloud = _find_gcloud_bin()
    if not gcloud:
        return 127, "", "gcloud CLI が見つかりません。Google Cloud CLI をインストールしてください。"
    try:
        proc = subprocess.run(
            [gcloud, *args],
            capture_output=True,
            text=True,
            timeout=timeout,
        )
        return proc.returncode, (proc.stdout or "").strip(), (proc.stderr or "").strip()
    except subprocess.TimeoutExpired:
        return 124, "", f"gcloud コマンドがタイムアウトしました ({timeout:.0f}秒)"
    except Exception as exc:
        return 1, "", str(exc)


def get_tpu_status(
    project: str = DEFAULT_TPU_PROJECT,
    zone: str = DEFAULT_TPU_ZONE,
    tpu_name: str = DEFAULT_TPU_NAME,
    bucket: str = DEFAULT_TPU_BUCKET,
) -> Dict[str, Any]:
    proj = (project or DEFAULT_TPU_PROJECT).strip()
    zn = (zone or DEFAULT_TPU_ZONE).strip()
    nm = (tpu_name or DEFAULT_TPU_NAME).strip()
    bkt = (bucket or DEFAULT_TPU_BUCKET).strip().replace("gs://", "").strip("/")

    rc, out, err = _run_gcloud(
        [
            "compute", "tpus", "tpu-vm", "describe", nm,
            f"--zone={zn}",
            f"--project={proj}",
            "--format=json",
        ],
        timeout=20.0,
    )
    if rc != 0:
        return {
            "ok": False,
            "state": "UNAVAILABLE",
            "project": proj,
            "zone": zn,
            "tpu_name": nm,
            "bucket": bkt,
            "error": err or out or f"gcloud exit {rc}",
        }
    try:
        data = json.loads(out)
    except Exception as exc:
        return {
            "ok": False,
            "state": "PARSE_ERROR",
            "project": proj,
            "zone": zn,
            "tpu_name": nm,
            "bucket": bkt,
            "error": f"TPU情報JSON解析失敗: {exc}",
        }
    state = str(data.get("state") or "UNKNOWN").upper()
    acc = str(data.get("acceleratorType") or "v6e-4")
    topo = str((data.get("acceleratorConfig") or {}).get("topology") or "")
    health = str(data.get("health") or "")
    runtime = str(data.get("runtimeVersion") or "")
    meta = data.get("metadata") if isinstance(data.get("metadata"), dict) else {}
    meta_bkt = str(meta.get("tohostudio-bucket") or bkt).replace("gs://", "").strip("/")
    return {
        "ok": True,
        "state": state,
        "is_running": state in ("READY", "STARTING", "CREATING"),
        "project": proj,
        "zone": zn,
        "tpu_name": nm,
        "accelerator_type": acc,
        "topology": topo,
        "health": health,
        "runtime_version": runtime,
        "bucket": meta_bkt,
        "startup_script": str(meta.get("startup-script-url") or ""),
    }


def start_tpu_vm(
    project: str = DEFAULT_TPU_PROJECT,
    zone: str = DEFAULT_TPU_ZONE,
    tpu_name: str = DEFAULT_TPU_NAME,
    bucket: str = DEFAULT_TPU_BUCKET,
) -> Dict[str, Any]:
    proj = (project or DEFAULT_TPU_PROJECT).strip()
    zn = (zone or DEFAULT_TPU_ZONE).strip()
    nm = (tpu_name or DEFAULT_TPU_NAME).strip()
    st = get_tpu_status(proj, zn, nm, bucket)
    if st.get("ok") and st.get("state") in ("READY", "STARTING"):
        return {
            "ok": True,
            "already_running": True,
            "state": st.get("state"),
            "message": f"TPU ({nm}) はすでに {st.get('state')} 状態です。",
            "status": st,
        }
    rc, out, err = _run_gcloud(
        [
            "compute", "tpus", "tpu-vm", "start", nm,
            f"--zone={zn}",
            f"--project={proj}",
            "--async",
            "--quiet",
        ],
        timeout=30.0,
    )
    if rc != 0:
        return {
            "ok": False,
            "state": st.get("state", "UNKNOWN"),
            "error": err or out or f"TPU起動に失敗しました (exit {rc})",
        }
    return {
        "ok": True,
        "already_running": False,
        "state": "STARTING",
        "message": f"Google Cloud TPU ({nm} / {zn}) の起動を開始しました。完了後は自動停止します。",
        "stdout": out,
    }


def stop_tpu_vm(
    project: str = DEFAULT_TPU_PROJECT,
    zone: str = DEFAULT_TPU_ZONE,
    tpu_name: str = DEFAULT_TPU_NAME,
) -> Dict[str, Any]:
    proj = (project or DEFAULT_TPU_PROJECT).strip()
    zn = (zone or DEFAULT_TPU_ZONE).strip()
    nm = (tpu_name or DEFAULT_TPU_NAME).strip()
    rc, out, err = _run_gcloud(
        [
            "compute", "tpus", "tpu-vm", "stop", nm,
            f"--zone={zn}",
            f"--project={proj}",
            "--async",
            "--quiet",
        ],
        timeout=30.0,
    )
    if rc != 0:
        return {
            "ok": False,
            "error": err or out or f"TPU停止に失敗しました (exit {rc})",
        }
    return {
        "ok": True,
        "state": "STOPPING",
        "message": f"Google Cloud TPU ({nm} / {zn}) の停止を要求しました。",
        "stdout": out,
    }


def submit_tpu_job_and_wait(
    task_type: str,
    prompt: str = "",
    messages: Optional[List[Dict[str, str]]] = None,
    output_format: str = "",
    max_tokens: int = 1024,
    temperature: float = 0.72,
    project: str = DEFAULT_TPU_PROJECT,
    zone: str = DEFAULT_TPU_ZONE,
    tpu_name: str = DEFAULT_TPU_NAME,
    bucket: str = DEFAULT_TPU_BUCKET,
    wait_seconds: float = 360.0,
    auto_start: bool = True,
) -> Dict[str, Any]:
    """
    GCSキュー (queue/pending/{job_id}.json) にジョブを投入し、必要なら TPU VM を起動して
    queue/completed/{job_id}.json の結果を待機・取得する。
    """
    proj = (project or DEFAULT_TPU_PROJECT).strip()
    zn = (zone or DEFAULT_TPU_ZONE).strip()
    nm = (tpu_name or DEFAULT_TPU_NAME).strip()
    bkt = (bucket or DEFAULT_TPU_BUCKET).strip().replace("gs://", "").strip("/")
    job_id = f"renai_{task_type}_{int(time.time())}_{uuid.uuid4().hex[:8]}"

    job_payload: Dict[str, Any] = {
        "job_id": job_id,
        "task_type": task_type,
        "max_tokens": int(max_tokens),
        "temperature": float(temperature),
        "source": "touhou_renai_simulator",
    }
    if messages:
        job_payload["messages"] = messages
    if prompt:
        job_payload["prompt"] = prompt
        job_payload["user_prompt"] = prompt
    if output_format:
        job_payload["output_format"] = output_format

    pending_uri = f"gs://{bkt}/queue/pending/{job_id}.json"
    completed_uri = f"gs://{bkt}/queue/completed/{job_id}.json"

    with tempfile.NamedTemporaryFile("w", encoding="utf-8", suffix=".json", delete=False) as tf:
        json.dump(job_payload, tf, ensure_ascii=False, indent=2)
        tmp_path = tf.name
    try:
        rc_up, out_up, err_up = _run_gcloud(
            ["storage", "cp", tmp_path, pending_uri, "--quiet"],
            timeout=30.0,
        )
    finally:
        try:
            os.remove(tmp_path)
        except Exception:
            pass

    if rc_up != 0:
        return {
            "ok": False,
            "job_id": job_id,
            "error": f"GCSキューへのジョブ投入に失敗しました: {err_up or out_up}",
        }

    start_res: Dict[str, Any] = {}
    if auto_start:
        start_res = start_tpu_vm(proj, zn, nm, bkt)
        if not start_res.get("ok"):
            return {
                "ok": False,
                "job_id": job_id,
                "error": start_res.get("error") or "TPU VM の自動起動に失敗しました",
            }

    if wait_seconds <= 0:
        return {
            "ok": True,
            "queued": True,
            "job_id": job_id,
            "pending_uri": pending_uri,
            "completed_uri": completed_uri,
            "tpu_start": start_res,
        }

    deadline = time.monotonic() + float(wait_seconds)
    while time.monotonic() < deadline:
        rc_cat, out_cat, _ = _run_gcloud(["storage", "cat", completed_uri], timeout=20.0)
        if rc_cat == 0 and out_cat:
            try:
                result = json.loads(out_cat)
                result["ok"] = (result.get("status") == "completed")
                return result
            except Exception as exc:
                return {"ok": False, "job_id": job_id, "error": f"TPU結果JSON解析エラー: {exc}"}
        time.sleep(5.0)

    return {
        "ok": False,
        "job_id": job_id,
        "timed_out": True,
        "error": f"Cloud TPU ジョブ ({job_id}) が {int(wait_seconds)} 秒以内に完了しませんでした（TPUは起動中・処理継続中の可能性があります）。",
    }

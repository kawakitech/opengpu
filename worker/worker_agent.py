"""
GPU Mesh Worker Agent
Run inside Google Colab, Kaggle Notebooks, Lightning AI, Hugging Face, or local GPU machines.
Connects outbound to the GPU Mesh Control Plane, streams GPU telemetry, runs QLoRA fine-tuning jobs,
and serves LLM inference requests via reverse-polling over HTTPS.
"""

from __future__ import annotations

import argparse
import json
import os
import platform
import shutil
import subprocess
import sys
import tempfile
import threading
import time
from pathlib import Path
from typing import Any

import psutil
import requests

from serve_llm import InferenceEngine


def detect_gpu_telemetry(simulate: bool, sim_gpu: str = "Tesla T4") -> dict[str, Any]:
    if simulate:
        return {
            "gpuName": sim_gpu,
            "gpuCount": 1,
            "vramTotalMb": 15360 if "T4" in sim_gpu else 16384,
            "vramUsedMb": 1120,
            "gpuUtilPct": 12,
            "temperatureC": 44,
            "cudaVersion": "12.4",
            "ramTotalGb": round(psutil.virtual_memory().total / (1024**3), 1),
            "ramUsedGb": round(psutil.virtual_memory().used / (1024**3), 1),
            "platform": f"{platform.system()} (simulated)",
        }

    if shutil.which("nvidia-smi"):
        try:
            cmd = [
                "nvidia-smi",
                "--query-gpu=name,memory.total,memory.used,utilization.gpu,temperature.gpu",
                "--format=csv,noheader,nounits",
            ]
            out = subprocess.check_output(cmd, text=True, timeout=5).strip()
            lines = [line.strip() for line in out.splitlines() if line.strip()]
            if lines:
                parts = [p.strip() for p in lines[0].split(",")]
                total_vram = sum(int(float(l.split(",")[1].strip())) for l in lines)
                used_vram = sum(int(float(l.split(",")[2].strip())) for l in lines)
                return {
                    "gpuName": parts[0],
                    "gpuCount": len(lines),
                    "vramTotalMb": total_vram,
                    "vramUsedMb": used_vram,
                    "gpuUtilPct": int(float(parts[3])),
                    "temperatureC": int(float(parts[4])),
                    "cudaVersion": os.environ.get("CUDA_VERSION", "12.x"),
                    "ramTotalGb": round(psutil.virtual_memory().total / (1024**3), 1),
                    "ramUsedGb": round(psutil.virtual_memory().used / (1024**3), 1),
                    "platform": platform.platform(),
                }
        except Exception:
            pass

    return {
        "gpuName": "CPU-Only Fallback",
        "gpuCount": 0,
        "vramTotalMb": 0,
        "vramUsedMb": 0,
        "gpuUtilPct": int(psutil.cpu_percent(interval=0.1)),
        "temperatureC": 0,
        "cudaVersion": "none",
        "ramTotalGb": round(psutil.virtual_memory().total / (1024**3), 1),
        "ramUsedGb": round(psutil.virtual_memory().used / (1024**3), 1),
        "platform": platform.platform(),
    }


class WorkerClient:
    def __init__(
        self,
        server_url: str,
        token: str,
        provider: str,
        name: str,
        session_limit_min: int,
        simulate: bool = False,
        sim_gpu: str = "Tesla T4",
    ) -> None:
        self.server_url = server_url.rstrip("/")
        self.token = token
        self.provider = provider
        self.name = name
        self.session_limit_min = session_limit_min
        self.simulate = simulate
        self.sim_gpu = sim_gpu
        self.started_at = time.time()
        self.worker_id: str | None = None
        self.status = "idle"
        self.active_job_id: str | None = None
        self.loaded_model: str | None = None
        self.engine: InferenceEngine | None = None
        self.stop_event = threading.Event()
        self.session = requests.Session()
        self.session.headers.update({"Authorization": f"Bearer {token}", "Content-Type": "application/json"})

    def remaining_seconds(self) -> int:
        elapsed = time.time() - self.started_at
        return max(0, int(self.session_limit_min * 60 - elapsed))

    def register(self) -> None:
        telemetry = detect_gpu_telemetry(self.simulate, self.sim_gpu)
        resp = self.session.post(
            f"{self.server_url}/api/workers/register",
            json={
                "provider": self.provider,
                "name": self.name,
                "token": self.token,
                "sessionLimitMin": self.session_limit_min,
                "telemetry": telemetry,
            },
            timeout=15,
        )
        resp.raise_for_status()
        data = resp.json()
        self.worker_id = data["worker"]["id"]
        print(f"[worker] Registered as {self.name} ({self.worker_id}) on {self.provider}", flush=True)

    def send_heartbeat(self) -> None:
        if not self.worker_id:
            return
        telemetry = detect_gpu_telemetry(self.simulate, self.sim_gpu)
        if self.status == "training" and self.simulate:
            telemetry["gpuUtilPct"] = 96
            telemetry["vramUsedMb"] = int(telemetry["vramTotalMb"] * 0.82)
            telemetry["temperatureC"] = 71
        elif self.status == "serving" and self.simulate:
            telemetry["gpuUtilPct"] = 38
            telemetry["vramUsedMb"] = int(telemetry["vramTotalMb"] * 0.64)
            telemetry["temperatureC"] = 58

        self.session.post(
            f"{self.server_url}/api/workers/heartbeat",
            json={
                "workerId": self.worker_id,
                "status": self.status,
                "activeJobId": self.active_job_id,
                "loadedModel": self.loaded_model,
                "sessionRemainingSec": self.remaining_seconds(),
                "telemetry": telemetry,
            },
            timeout=10,
        )

    def push_job_log(self, job_id: str, level: str, message: str, metric: dict[str, Any] | None = None) -> None:
        try:
            self.session.post(
                f"{self.server_url}/api/jobs/{job_id}/logs",
                json={"level": level, "message": message, "metric": metric},
                timeout=10,
            )
        except Exception as exc:
            print(f"[worker] Failed to push log: {exc}", flush=True)

    def update_job_status(self, job_id: str, status: str, result: dict[str, Any] | None = None, error: str | None = None) -> None:
        self.session.patch(
            f"{self.server_url}/api/jobs/{job_id}",
            json={"status": status, "result": result, "error": error},
            timeout=10,
        )

    def execute_fine_tune(self, job: dict[str, Any]) -> None:
        job_id = job["id"]
        self.status = "training"
        self.active_job_id = job_id
        self.update_job_status(job_id, "running")
        self.send_heartbeat()

        config = {
            "jobId": job_id,
            "baseModel": job["baseModel"],
            "dataset": job["dataset"],
            **(job.get("config") or {}),
        }

        with tempfile.NamedTemporaryFile("w", suffix=".json", delete=False, encoding="utf-8") as tmp:
            json.dump(config, tmp)
            cfg_path = tmp.name

        script_path = Path(__file__).resolve().parent / "train_qlora.py"
        cmd = [sys.executable, str(script_path), "--config", cfg_path]
        if self.simulate:
            cmd.append("--simulate")

        final_summary: dict[str, Any] = {}
        try:
            proc = subprocess.Popen(cmd, stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True)
            assert proc.stdout is not None
            for raw_line in proc.stdout:
                line = raw_line.strip()
                if not line:
                    continue
                try:
                    event = json.loads(line)
                except json.JSONDecodeError:
                    self.push_job_log(job_id, "info", line)
                    continue

                etype = event.get("type")
                if etype == "log":
                    self.push_job_log(job_id, event.get("level", "info"), event.get("message", ""))
                elif etype == "metric":
                    self.push_job_log(job_id, "metric", f"step {event.get('step')} loss={event.get('loss')}", event)
                elif etype == "done":
                    final_summary = event
                elif etype == "error":
                    raise RuntimeError(event.get("message", "Training error"))

            rc = proc.wait()
            if rc != 0:
                raise RuntimeError(f"Trainer exited with code {rc}")

            self.update_job_status(job_id, "completed", result=final_summary)
            print(f"[worker] Completed fine-tune job {job_id}", flush=True)
        except Exception as exc:
            self.push_job_log(job_id, "error", str(exc))
            self.update_job_status(job_id, "failed", error=str(exc))
            print(f"[worker] Fine-tune job {job_id} failed: {exc}", flush=True)
        finally:
            try:
                os.unlink(cfg_path)
            except OSError:
                pass
            self.status = "idle"
            self.active_job_id = None
            self.send_heartbeat()

    def activate_inference_job(self, job: dict[str, Any]) -> None:
        job_id = job["id"]
        model_name = job["baseModel"]
        adapter_path = (job.get("config") or {}).get("adapterPath") or None

        self.status = "serving"
        self.active_job_id = job_id
        self.loaded_model = model_name
        self.update_job_status(job_id, "running")
        self.push_job_log(job_id, "info", f"Loading {model_name} for inference on {self.name}...")

        try:
            self.engine = InferenceEngine(model_name=model_name, adapter_path=adapter_path, simulate=self.simulate)
            self.engine.load()
            self.push_job_log(job_id, "info", f"Model {model_name} ready; reverse-polling inference queue.")
            self.send_heartbeat()
        except Exception as exc:
            self.push_job_log(job_id, "error", f"Model load failed: {exc}")
            self.update_job_status(job_id, "failed", error=str(exc))
            self.engine = None
            self.status = "idle"
            self.active_job_id = None
            self.loaded_model = None
            self.send_heartbeat()

    def poll_inference_queue(self) -> None:
        if not self.worker_id or not self.engine or self.status != "serving":
            return
        try:
            resp = self.session.get(
                f"{self.server_url}/api/workers/inference/poll",
                params={"workerId": self.worker_id},
                timeout=10,
            )
            if resp.status_code != 200:
                return
            req = resp.json().get("request")
            if not req:
                return

            output = self.engine.generate(
                messages=req["messages"],
                max_tokens=int(req.get("maxTokens", 256)),
                temperature=float(req.get("temperature", 0.7)),
                worker_label=self.name,
            )
            self.session.post(
                f"{self.server_url}/api/workers/inference/respond",
                json={"requestId": req["id"], "workerId": self.worker_id, **output},
                timeout=15,
            )
        except Exception as exc:
            print(f"[worker] Inference poll error: {exc}", flush=True)

    def run_forever(self, once: bool = False) -> None:
        self.register()
        last_heartbeat = 0.0

        while not self.stop_event.is_set():
            now = time.time()
            if now - last_heartbeat >= 5.0:
                try:
                    self.send_heartbeat()
                except Exception as exc:
                    print(f"[worker] Heartbeat error: {exc}", flush=True)
                last_heartbeat = now

            if self.status == "serving":
                # Check if serving job was cancelled/stopped by dashboard
                try:
                    poll = self.session.get(
                        f"{self.server_url}/api/workers/poll",
                        params={"workerId": self.worker_id},
                        timeout=10,
                    )
                    if poll.status_code == 200:
                        data = poll.json()
                        if data.get("stopServing"):
                            if self.active_job_id:
                                self.push_job_log(self.active_job_id, "info", "Inference server stopped by control plane.")
                                self.update_job_status(self.active_job_id, "completed")
                            self.engine = None
                            self.status = "idle"
                            self.active_job_id = None
                            self.loaded_model = None
                            self.send_heartbeat()
                            continue
                except Exception:
                    pass
                self.poll_inference_queue()
                time.sleep(0.5)
                continue

            try:
                poll = self.session.get(
                    f"{self.server_url}/api/workers/poll",
                    params={"workerId": self.worker_id},
                    timeout=10,
                )
                if poll.status_code == 200:
                    job = poll.json().get("job")
                    if job:
                        if job["type"] == "fine_tune":
                            self.execute_fine_tune(job)
                            if once:
                                break
                        elif job["type"] == "inference":
                            self.activate_inference_job(job)
            except Exception as exc:
                print(f"[worker] Poll error: {exc}", flush=True)

            if once and self.status == "idle":
                break
            time.sleep(1.5)


def main() -> None:
    parser = argparse.ArgumentParser(description="GPU Mesh Worker Agent")
    parser.add_argument("--server", default="http://127.0.0.1:3000", help="Control Plane URL")
    parser.add_argument("--token", required=True, help="Worker pairing token from dashboard")
    parser.add_argument(
        "--provider",
        default="colab",
        choices=["colab", "kaggle", "lightning", "huggingface", "paperspace", "local"],
        help="Free GPU provider preset",
    )
    parser.add_argument("--name", default="colab-t4-worker", help="Human-readable worker label")
    parser.add_argument("--session-limit-min", type=int, default=240, help="Expected free session limit in minutes")
    parser.add_argument("--simulate", action="store_true", help="Simulate GPU telemetry, training, and inference")
    parser.add_argument("--sim-gpu", default="Tesla T4", help="Simulated GPU model name")
    parser.add_argument("--once", action="store_true", help="Exit after finishing one fine-tune job or idle poll")
    args = parser.parse_args()

    client = WorkerClient(
        server_url=args.server,
        token=args.token,
        provider=args.provider,
        name=args.name,
        session_limit_min=args.session_limit_min,
        simulate=args.simulate,
        sim_gpu=args.sim_gpu,
    )
    try:
        client.run_forever(once=args.once)
    except KeyboardInterrupt:
        print("\n[worker] Shutting down.", flush=True)


if __name__ == "__main__":
    main()

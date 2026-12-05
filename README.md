# GPU Mesh — Free GPU LLM Orchestration System

A local control-plane dashboard (`gpu-mesh/`) and Python worker bridge (`worker/`) for running **LLM QLoRA fine-tuning** and **LLM inference** across free GPU tiers including **Google Colab**, **Kaggle Notebooks**, **Lightning AI**, **Hugging Face Spaces**, **Paperspace**, and local CUDA machines.

## Architecture

1. **Control Plane & Dashboard (`gpu-mesh/`)**:
   - Next.js App Router + `shadcn/ui` operational console (`Fleet & Quotas`, `Connect GPUs`, `Fine-Tune Studio`, `LLM Playground`).
   - File-backed atomic JSON database (`gpu-mesh/data/gpu-mesh.json`) tracking provider weekly quotas, worker heartbeats, job queues, loss metrics, and pairing tokens.
   - OpenAI-compatible inference proxy (`POST /api/v1/chat/completions`) using outbound HTTPS reverse-polling so Colab and Kaggle workers do not require inbound firewall ports or third-party tunnel tokens.

2. **Worker Agent (`worker/`)**:
   - `worker_agent.py`: Registers with a pairing token, streams `nvidia-smi` telemetry and remaining session countdown, polls for fine-tuning or inference jobs, and bridges chat completions.
   - `train_qlora.py`: Runs 4-bit NF4 QLoRA fine-tuning via `transformers`, `peft`, `trl` (`SFTTrainer`), and `bitsandbytes`, streaming step-by-step loss curves back to the dashboard.
   - `serve_llm.py`: Loads base models (and optional LoRA adapters) for chat generation.
   - `GET /api/notebooks/[provider]`: Generates a self-contained `.ipynb` notebook with the worker scripts and pairing token embedded.

## Quick Start

### 1. Start the Dashboard
```bash
cd gpu-mesh
npm install
npm run dev
```
Open `http://127.0.0.1:3000`.

### 2. Test Locally (Simulated T4 / P100 Worker)
Click **Sim T4** in the dashboard header, or run:
```bash
cd worker
pip install requests psutil
python worker_agent.py --server http://127.0.0.1:3000 --token <TOKEN_FROM_CONNECT_GPUS> --provider colab --name colab-sim --simulate
```

### 3. Connect Real Google Colab or Kaggle GPUs (3 Steps)
1. Click **+ Add GPU** in the dashboard header (`/provision`) and select **Google Colab** or **Kaggle**.
2. Click **Start 1-Click Public Tunnel** (uses `cloudflared` or built-in Windows `ssh` to expose port `3000` over HTTPS automatically).
3. Click **Copy 1-Cell Code**, open Colab/Kaggle with GPU enabled (`T4` on Colab, `P100` or `T4 x2` + Internet on Kaggle), paste the single cell, and run it (or download the optional `.ipynb`).

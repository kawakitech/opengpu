<div align="center">

<img src="assets/hero-banner.svg" alt="OpenGPU — Turn Free Cloud GPUs Into One LLM Cluster" width="100%" />

<br />
<br />

[![MIT License](https://img.shields.io/badge/License-MIT-22c55e.svg?style=flat-square)](LICENSE)
[![CI](https://github.com/kawakitech/opengpu/actions/workflows/ci.yml/badge.svg)](https://github.com/kawakitech/opengpu/actions/workflows/ci.yml)
[![Next.js 16](https://img.shields.io/badge/Dashboard-Next.js%2016-black?style=flat-square)](gpu-mesh/package.json)
[![Python 3.10+](https://img.shields.io/badge/Worker-Python%203.10%2B-3776ab?style=flat-square)](worker/requirements.txt)
[![Open In Colab](https://colab.research.google.com/assets/colab-badge.svg)](https://colab.research.google.com/github/kawakitech/opengpu/blob/main/notebooks/opengpu_colab.ipynb)

**Pool free GPUs from Google Colab, Kaggle, Lightning AI, Hugging Face Spaces, Paperspace, and your own CUDA boxes into a single local control plane for 4-bit QLoRA fine-tuning and OpenAI-compatible LLM inference.**

[Quick Start](#quick-start) · [Screenshots](#screenshots) · [Architecture](#architecture) · [Free GPU Tiers](#supported-free-gpu-providers) · [OpenAI API](#openai-compatible-api)

</div>

---

## Why OpenGPU?

Free GPU notebooks are scattered, ephemeral, and sit behind cloud NATs without inbound ports. **OpenGPU** turns your local machine into a lightweight orchestrator so you can:

- **Connect in 1 Cell** — Start a 1-click public tunnel (`cloudflared` or built-in `ssh`), copy a 2-line snippet, and paste it into Colab or Kaggle. Zero manual config or `git clone` in the notebook.
- **Fine-Tune 3B–7B LLMs with 4-Bit QLoRA** — Built-in `transformers` + `peft` + `trl` (`SFTTrainer`) + `bitsandbytes` runner with 1-click recipes, live VRAM Fit Advisor, real-time Recharts loss curves, and optional Hugging Face Hub checkpoint push before sessions reset.
- **Serve Models Anywhere (Zero Inbound Ports)** — Reverse-polled HTTPS inference bridge lets your local `POST /api/v1/chat/completions` endpoint and Playground route prompts directly to GPUs inside Colab or Kaggle.
- **Track Session Timers & Weekly Quotas** — Monitor live `nvidia-smi` VRAM, utilization, temperature, remaining session countdowns, and Kaggle's 30 hr/week GPU budget.
- **Test Locally Without Hardware** — Click **Sim T4** in the header to launch a simulated worker (`worker_agent.py --simulate`) and exercise training, loss charts, and chat completions in seconds.

---

## Screenshots

<table>
  <tr>
    <td width="50%">
      <strong>Fleet &amp; Free-Tier Quotas</strong><br />
      <img src="assets/screenshots/fleet.png" alt="OpenGPU Fleet and Quotas Dashboard" />
    </td>
    <td width="50%">
      <strong>3-Step Connect GPUs Wizard</strong><br />
      <img src="assets/screenshots/provision.png" alt="OpenGPU Connect GPUs 3-Step Wizard" />
    </td>
  </tr>
  <tr>
    <td width="50%">
      <strong>QLoRA Fine-Tuning Studio &amp; Loss Curve</strong><br />
      <img src="assets/screenshots/fine-tune.png" alt="OpenGPU QLoRA Fine-Tuning Studio" />
    </td>
    <td width="50%">
      <strong>LLM Inference Playground &amp; OpenAI Proxy</strong><br />
      <img src="assets/screenshots/playground.png" alt="OpenGPU LLM Inference Playground" />
    </td>
  </tr>
</table>

---

## Architecture

<div align="center">
  <img src="assets/architecture.svg" alt="OpenGPU Outbound HTTPS Reverse-Polling Architecture" width="100%" />
</div>

1. **Control Plane (`gpu-mesh/`)**: Next.js App Router + `shadcn/ui` operational console backed by an atomic JSON store (`gpu-mesh/data/gpu-mesh.json`), pairing-token auth, `.ipynb` & single-cell script generators, and `/api/v1/chat/completions`.
2. **Worker Agent (`worker/`)**: `worker_agent.py` makes outbound HTTPS calls only—sending `nvidia-smi` heartbeats, pulling queued `fine_tune` (`train_qlora.py`) or `inference` (`serve_llm.py`) jobs, streaming step-by-step loss metrics, and long-polling chat prompts.

---

## Quick Start

### 1. Run the Dashboard Locally

```bash
git clone https://github.com/kawakitech/opengpu.git
cd opengpu
npm --prefix gpu-mesh install
npm run dev
```

Open **http://localhost:3000**.

### 2. Test Immediately Without a GPU (Optional)

Click **Sim T4** in the dashboard top bar, then queue a job in **Fine-Tune Studio** or serve a model in **LLM Playground**.

### 3. Attach a Real Google Colab or Kaggle GPU (3 Steps)

1. Click **Add GPU** (`/provision`) in the top bar and pick **Google Colab** or **Kaggle**.
2. Click **Start 1-Click Public Tunnel** *(uses `cloudflared` if installed—`winget install Cloudflare.cloudflared`—or built-in `ssh`)*.
3. Click **Copy 1-Cell Code**, open [Colab](https://colab.research.google.com/github/kawakitech/opengpu/blob/main/notebooks/opengpu_colab.ipynb) or [Kaggle](notebooks/opengpu_kaggle.ipynb) with GPU acceleration enabled, paste the single cell, and run it.

---

## Supported Free GPU Providers

| Provider | Free GPUs | Typical Session Cap | Quota / Notes |
| --- | --- | --- | --- |
| **Google Colab** | Tesla T4 (15 GB) | ~4h rolling | Dynamic cooldown; push LoRA checkpoints to HF Hub or Drive |
| **Kaggle Notebooks** | Tesla P100 (16 GB) / 2× T4 (32 GB) | 9h / run | **30 hrs/week** free GPU quota (Internet ON required) |
| **Lightning AI Studios** | Tesla T4 (16 GB) / L4 (24 GB) | ~4h / run | Monthly free GPU credit hours + persistent disk |
| **Hugging Face Spaces** | ZeroGPU / T4 (16 GB) | ~2h / run | Great for quick model evals & inference demos |
| **Paperspace Gradient** | Free-GPU (8 GB) | 6h auto-stop | Best for 1B–3B 4-bit models |
| **Local / Custom Node** | Any CUDA GPU (or `--simulate`) | Unlimited | Run `python worker/worker_agent.py` directly |

---

## OpenAI-Compatible API

Once a model is deployed in **LLM Playground**, any OpenAI client or script can call your free cloud GPU locally:

```bash
curl -X POST http://127.0.0.1:3000/api/v1/chat/completions \
  -H "Content-Type: application/json" \
  -d '{
    "model": "Qwen/Qwen2.5-7B-Instruct",
    "messages": [{"role": "user", "content": "Explain QLoRA in two sentences."}],
    "max_tokens": 256,
    "temperature": 0.7
  }'
```

Or with the official `openai` Python SDK:

```python
from openai import OpenAI

client = OpenAI(base_url="http://127.0.0.1:3000/api/v1", api_key="opengpu")
resp = client.chat.completions.create(
    model="Qwen/Qwen2.5-7B-Instruct",
    messages=[{"role": "user", "content": "Write a PyTorch LoRA snippet."}],
)
print(resp.choices[0].message.content)
```

---

## Contributing & License

Contributions are welcome — see [CONTRIBUTING.md](CONTRIBUTING.md). Licensed under the [MIT License](LICENSE).

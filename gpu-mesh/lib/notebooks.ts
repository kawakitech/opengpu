import fs from "node:fs"
import path from "node:path"

import { DEFAULT_PROVIDERS } from "./providers"
import type { ProviderId } from "./types"

function readWorkerSource(filename: string): string {
  const candidates = [
    path.resolve(process.cwd(), "..", "worker", filename),
    path.resolve(process.cwd(), "worker", filename),
  ]
  for (const candidate of candidates) {
    if (fs.existsSync(candidate)) {
      return fs.readFileSync(candidate, "utf-8")
    }
  }
  throw new Error(`Worker source file not found: ${filename}`)
}

function toNotebookLines(text: string): string[] {
  const lines = text.replace(/\r\n/g, "\n").split("\n")
  return lines.map((line, idx) => (idx < lines.length - 1 ? `${line}\n` : line))
}

function markdownCell(source: string) {
  return {
    cell_type: "markdown",
    metadata: {},
    source: toNotebookLines(source),
  }
}

function codeCell(source: string) {
  return {
    cell_type: "code",
    execution_count: null,
    metadata: {},
    outputs: [],
    source: toNotebookLines(source),
  }
}

export function generateProviderNotebook(params: {
  provider: ProviderId
  controlPlaneUrl: string
  token: string
  workerName: string
  hfToken?: string
}) {
  const profile = DEFAULT_PROVIDERS[params.provider]
  const trainCode = readWorkerSource("train_qlora.py")
  const serveCode = readWorkerSource("serve_llm.py")
  const agentCode = readWorkerSource("worker_agent.py")

  const providerInstructions =
    params.provider === "colab"
      ? [
          "### Google Colab Setup",
          "1. In Colab, open **Runtime → Change runtime type → T4 GPU**.",
          "2. Expose your local GPU Mesh Control Plane with a tunnel (e.g., `cloudflared tunnel --url http://localhost:3000`) and ensure `CONTROL_PLANE_URL` below matches it.",
          "3. Optional: Mount Google Drive to save LoRA checkpoints across disconnects.",
        ].join("\n")
      : params.provider === "kaggle"
        ? [
            "### Kaggle Notebooks Setup",
            "1. In the right sidebar under **Session options**, enable **Internet** and pick **Accelerator: GPU T4 x2** or **GPU P100**.",
            "2. Check your remaining 30 hr/week GPU quota in Kaggle before long fine-tuning runs.",
            "3. Ensure `CONTROL_PLANE_URL` points to your tunneled dashboard URL.",
          ].join("\n")
        : [
            `### ${profile.name} Setup`,
            profile.setupNotes,
          ].join("\n")

  const driveCell =
    params.provider === "colab"
      ? [
          "# Optional: Mount Google Drive for persistent LoRA checkpoints",
          "# from google.colab import drive",
          "# drive.mount('/content/drive')",
        ].join("\n")
      : `# Workspace path for ${profile.shortName}\nimport os\nos.makedirs('./checkpoints', exist_ok=True)`

  const installCell = [
    "!nvidia-smi",
    "!pip install -q requests psutil transformers peft trl bitsandbytes datasets accelerate huggingface_hub sentencepiece",
  ].join("\n")

  const writeFilesCell = [
    "import pathlib",
    "work_dir = pathlib.Path('./gpu_mesh_worker')",
    "work_dir.mkdir(parents=True, exist_ok=True)",
    `(work_dir / "train_qlora.py").write_text(${JSON.stringify(trainCode)}, encoding="utf-8")`,
    `(work_dir / "serve_llm.py").write_text(${JSON.stringify(serveCode)}, encoding="utf-8")`,
    `(work_dir / "worker_agent.py").write_text(${JSON.stringify(agentCode)}, encoding="utf-8")`,
    'print("Worker scripts written to", work_dir.resolve())',
  ].join("\n")

  const launchCell = [
    "import os, subprocess, sys",
    "",
    `CONTROL_PLANE_URL = ${JSON.stringify(params.controlPlaneUrl)}`,
    `WORKER_TOKEN = ${JSON.stringify(params.token)}`,
    `WORKER_NAME = ${JSON.stringify(params.workerName)}`,
    `PROVIDER = ${JSON.stringify(params.provider)}`,
    `SESSION_LIMIT_MIN = ${profile.sessionLimitMin}`,
    `HF_TOKEN = ${JSON.stringify(params.hfToken ?? "")}  # Optional: paste Hugging Face token for gated models / Hub push`,
    "",
    "env = os.environ.copy()",
    "if HF_TOKEN:",
    '    env["HF_TOKEN"] = HF_TOKEN',
    "",
    "cmd = [",
    '    sys.executable, "./gpu_mesh_worker/worker_agent.py",',
    '    "--server", CONTROL_PLANE_URL,',
    '    "--token", WORKER_TOKEN,',
    '    "--provider", PROVIDER,',
    '    "--name", WORKER_NAME,',
    '    "--session-limit-min", str(SESSION_LIMIT_MIN),',
    "]",
    'print("Connecting worker to", CONTROL_PLANE_URL)',
    "proc = subprocess.Popen(cmd, stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True, env=env)",
    "for line in proc.stdout:",
    "    print(line, end='')",
    "proc.wait()",
  ].join("\n")

  const notebook = {
    nbformat: 4,
    nbformat_minor: 5,
    metadata: {
      kernelspec: {
        display_name: "Python 3",
        language: "python",
        name: "python3",
      },
      language_info: {
        name: "python",
        version: "3.10.0",
      },
      accelerator: "GPU",
      colab: {
        provenance: [],
        gpuType: "T4",
      },
    },
    cells: [
      markdownCell(
        `# GPU Mesh Worker — ${profile.name}\n\n${providerInstructions}\n\nRun all cells below to attach this GPU to your GPU Mesh Dashboard for QLoRA fine-tuning and LLM inference.`
      ),
      codeCell(installCell),
      codeCell(driveCell),
      codeCell(writeFilesCell),
      codeCell(launchCell),
    ],
  }

  return JSON.stringify(notebook, null, 2)
}

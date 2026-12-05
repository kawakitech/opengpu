import fs from "node:fs"
import path from "node:path"

import { NextResponse } from "next/server"

import { DEFAULT_PROVIDERS } from "@/lib/providers"
import { getDb } from "@/lib/store"
import type { ProviderId } from "@/lib/types"

export const dynamic = "force-dynamic"

function readWorkerSource(filename: string): string {
  const candidates = [
    path.resolve(process.cwd(), "..", "worker", filename),
    path.resolve(process.cwd(), "worker", filename),
  ]
  for (const candidate of candidates) {
    if (fs.existsSync(/*turbopackIgnore: true*/ candidate)) {
      return fs.readFileSync(/*turbopackIgnore: true*/ candidate, "utf-8")
    }
  }
  throw new Error(`Worker source file not found: ${filename}`)
}

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url)
  const rawProvider = (searchParams.get("provider") ?? "colab") as ProviderId
  const provider: ProviderId = rawProvider in DEFAULT_PROVIDERS ? rawProvider : "colab"
  const profile = DEFAULT_PROVIDERS[provider]

  const db = getDb()
  const token = searchParams.get("token") ?? db.tokens[0]?.token ?? ""
  const server = searchParams.get("server") ?? db.settings.controlPlaneUrl
  const workerName = searchParams.get("name") ?? `${provider}-gpu-01`
  const hfToken = searchParams.get("hfToken") ?? ""

  const trainCode = readWorkerSource("train_qlora.py")
  const serveCode = readWorkerSource("serve_llm.py")
  const agentCode = readWorkerSource("worker_agent.py")

  const bootstrapScript = [
    "import os",
    "import pathlib",
    "import subprocess",
    "import sys",
    "",
    'work_dir = pathlib.Path("./gpu_mesh_worker")',
    "work_dir.mkdir(parents=True, exist_ok=True)",
    `(work_dir / "train_qlora.py").write_text(${JSON.stringify(trainCode)}, encoding="utf-8")`,
    `(work_dir / "serve_llm.py").write_text(${JSON.stringify(serveCode)}, encoding="utf-8")`,
    `(work_dir / "worker_agent.py").write_text(${JSON.stringify(agentCode)}, encoding="utf-8")`,
    "",
    `CONTROL_PLANE_URL = ${JSON.stringify(server)}`,
    `WORKER_TOKEN = ${JSON.stringify(token)}`,
    `WORKER_NAME = ${JSON.stringify(workerName)}`,
    `PROVIDER = ${JSON.stringify(provider)}`,
    `SESSION_LIMIT_MIN = ${profile.sessionLimitMin}`,
    `HF_TOKEN = ${JSON.stringify(hfToken)}`,
    "",
    "env = os.environ.copy()",
    "if HF_TOKEN:",
    '    env["HF_TOKEN"] = HF_TOKEN',
    "",
    "cmd = [",
    "    sys.executable,",
    '    str(work_dir / "worker_agent.py"),',
    '    "--server", CONTROL_PLANE_URL,',
    '    "--token", WORKER_TOKEN,',
    '    "--provider", PROVIDER,',
    '    "--name", WORKER_NAME,',
    '    "--session-limit-min", str(SESSION_LIMIT_MIN),',
    "]",
    'print(f"[gpu-mesh] Connecting {WORKER_NAME} ({PROVIDER}) -> {CONTROL_PLANE_URL}", flush=True)',
    "proc = subprocess.Popen(cmd, stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True, env=env)",
    "assert proc.stdout is not None",
    "for line in proc.stdout:",
    '    print(line, end="", flush=True)',
    "sys.exit(proc.wait())",
  ].join("\n")

  return new NextResponse(bootstrapScript, {
    status: 200,
    headers: {
      "Content-Type": "text/x-python; charset=utf-8",
      "Content-Disposition": `inline; filename="run_gpu_mesh_${provider}.py"`,
    },
  })
}

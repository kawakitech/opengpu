import { spawn, type ChildProcess } from "node:child_process"
import fs from "node:fs"
import path from "node:path"

import { NextResponse } from "next/server"

import { getDb } from "@/lib/store"
import type { ProviderId } from "@/lib/types"

export const dynamic = "force-dynamic"

declare global {
  var __simWorkerProcs: Map<string, ChildProcess> | undefined
}

function getSimMap() {
  if (!globalThis.__simWorkerProcs) {
    globalThis.__simWorkerProcs = new Map()
  }
  return globalThis.__simWorkerProcs
}

export async function POST(request: Request) {
  const body = (await request.json()) as {
    provider?: ProviderId
    name?: string
    simGpu?: string
  }

  const provider = body.provider ?? "colab"
  const name = (body.name ?? `${provider}-sim-t4`).trim()
  const simGpu =
    body.simGpu ??
    (provider === "kaggle" ? "Tesla P100-PCIE-16GB" : "Tesla T4")

  const db = getDb()
  const token = db.tokens[0]?.token
  if (!token) {
    return NextResponse.json({ error: "Create a pairing token first" }, { status: 400 })
  }

  const candidates = [
    path.resolve(process.cwd(), "..", "worker", "worker_agent.py"),
    path.resolve(process.cwd(), "worker", "worker_agent.py"),
  ]
  const scriptPath = candidates.find((p) => fs.existsSync(p))
  if (!scriptPath) {
    return NextResponse.json({ error: "worker_agent.py not found" }, { status: 500 })
  }

  const serverUrl = `http://127.0.0.1:${process.env.PORT || 3000}`
  const pythonBin = process.platform === "win32" ? "python" : "python3"

  const child = spawn(
    pythonBin,
    [
      scriptPath,
      "--server",
      serverUrl,
      "--token",
      token,
      "--provider",
      provider,
      "--name",
      name,
      "--simulate",
      "--sim-gpu",
      simGpu,
    ],
    {
      stdio: "ignore",
      detached: false,
    }
  )

  const key = `${provider}:${name}`
  const map = getSimMap()
  const existing = map.get(key)
  if (existing && !existing.killed) {
    existing.kill()
  }
  map.set(key, child)
  child.on("exit", () => {
    map.delete(key)
  })

  return NextResponse.json({
    started: true,
    pid: child.pid,
    name,
    provider,
    simGpu,
  })
}

export async function DELETE() {
  const map = getSimMap()
  let stopped = 0
  for (const child of map.values()) {
    if (!child.killed) {
      child.kill()
      stopped += 1
    }
  }
  map.clear()
  return NextResponse.json({ stopped })
}

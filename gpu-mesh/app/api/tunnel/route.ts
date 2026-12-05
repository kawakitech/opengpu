import { execFileSync, spawn, type ChildProcess } from "node:child_process"

import { NextResponse } from "next/server"

import { getDb, updateSettings } from "@/lib/store"

export const dynamic = "force-dynamic"

interface TunnelState {
  process: ChildProcess | null
  url: string | null
  mode: "cloudflared" | "ssh" | null
  status: "stopped" | "starting" | "running" | "error"
  error: string | null
}

declare global {
  var __gpuMeshTunnel: TunnelState | undefined
}

function getTunnelState(): TunnelState {
  if (!globalThis.__gpuMeshTunnel) {
    globalThis.__gpuMeshTunnel = {
      process: null,
      url: null,
      mode: null,
      status: "stopped",
      error: null,
    }
  }
  return globalThis.__gpuMeshTunnel
}

function hasBinary(cmd: string): boolean {
  try {
    const tool = process.platform === "win32" ? "where.exe" : "which"
    execFileSync(tool, [cmd], { stdio: "ignore" })
    return true
  } catch {
    return false
  }
}

function extractTunnelUrl(chunk: string): string | null {
  const cf = chunk.match(/https:\/\/[a-z0-9-]+\.trycloudflare\.com/i)
  if (cf) return cf[0]
  const lhr = chunk.match(/https:\/\/[a-z0-9-]+\.lhr\.life/i)
  if (lhr) return lhr[0]
  const lhrAlt = chunk.match(/https:\/\/[a-z0-9-]+\.localhost\.run/i)
  if (lhrAlt) return lhrAlt[0]
  return null
}

export async function GET() {
  const state = getTunnelState()
  return NextResponse.json({
    status: state.status,
    url: state.url,
    mode: state.mode,
    error: state.error,
    available: {
      cloudflared: hasBinary("cloudflared"),
      ssh: hasBinary("ssh"),
    },
  })
}

export async function POST(request: Request) {
  const body = (await request.json().catch(() => ({}))) as {
    mode?: "auto" | "cloudflared" | "ssh"
    port?: number
  }
  const port = Number(body.port) || Number(process.env.PORT) || 3000
  const state = getTunnelState()

  if (state.process && !state.process.killed) {
    state.process.kill()
    state.process = null
  }

  const hasCf = hasBinary("cloudflared")
  const hasSsh = hasBinary("ssh")
  const chosenMode: "cloudflared" | "ssh" | null =
    body.mode === "cloudflared"
      ? hasCf
        ? "cloudflared"
        : null
      : body.mode === "ssh"
        ? hasSsh
          ? "ssh"
          : null
        : hasCf
          ? "cloudflared"
          : hasSsh
            ? "ssh"
            : null

  if (!chosenMode) {
    return NextResponse.json(
      {
        error:
          "Neither cloudflared nor ssh was found on PATH. Install cloudflared (`winget install Cloudflare.cloudflared`) or paste any public tunnel URL manually.",
      },
      { status: 400 }
    )
  }

  state.status = "starting"
  state.url = null
  state.mode = chosenMode
  state.error = null

  const cmd = chosenMode === "cloudflared" ? "cloudflared" : "ssh"
  const args =
    chosenMode === "cloudflared"
      ? ["tunnel", "--url", `http://127.0.0.1:${port}`]
      : [
          "-o",
          "StrictHostKeyChecking=no",
          "-o",
          "UserKnownHostsFile=/dev/null",
          "-o",
          "ServerAliveInterval=30",
          "-o",
          "ExitOnForwardFailure=yes",
          "-R",
          `80:127.0.0.1:${port}`,
          "nokey@localhost.run",
        ]

  const child = spawn(cmd, args, { stdio: ["ignore", "pipe", "pipe"] })
  state.process = child

  const url = await new Promise<string | null>((resolve) => {
    let settled = false
    let recentOutput = ""
    const finish = (found: string | null) => {
      if (settled) return
      settled = true
      clearTimeout(timer)
      resolve(found)
    }

    const onData = (buf: Buffer) => {
      const text = buf.toString("utf-8")
      recentOutput = (recentOutput + text).slice(-2000)
      const matched = extractTunnelUrl(text)
      if (matched) {
        state.status = "running"
        state.url = matched
        updateSettings({ controlPlaneUrl: matched })
        finish(matched)
      }
    }

    child.stdout?.on("data", onData)
    child.stderr?.on("data", onData)
    child.on("exit", (code) => {
      if (!settled) {
        state.status = "error"
        state.error = recentOutput.trim() || `Tunnel exited with code ${code ?? "unknown"}`
        state.process = null
        finish(null)
      } else {
        state.status = "stopped"
        state.url = null
        state.process = null
      }
    })

    const timer = setTimeout(() => {
      if (!settled) {
        state.status = "error"
        state.error =
          recentOutput.trim() ||
          `Timed out waiting for ${chosenMode} tunnel URL. Try installing cloudflared (winget install Cloudflare.cloudflared).`
        child.kill()
        state.process = null
        finish(null)
      }
    }, 15000)
  })

  if (!url) {
    return NextResponse.json(
      { error: state.error ?? "Failed to start tunnel", mode: chosenMode },
      { status: 502 }
    )
  }

  return NextResponse.json({
    status: state.status,
    url,
    mode: chosenMode,
    settings: getDb().settings,
  })
}

export async function DELETE() {
  const state = getTunnelState()
  if (state.process && !state.process.killed) {
    state.process.kill()
  }
  state.process = null
  state.status = "stopped"
  state.url = null
  state.error = null
  return NextResponse.json({ stopped: true })
}

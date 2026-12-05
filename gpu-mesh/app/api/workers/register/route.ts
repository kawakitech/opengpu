import { NextResponse } from "next/server"

import { registerWorker, verifyToken } from "@/lib/store"
import type { ProviderId, WorkerTelemetry } from "@/lib/types"

export const dynamic = "force-dynamic"

export async function POST(request: Request) {
  const body = (await request.json()) as {
    provider?: ProviderId
    name?: string
    token?: string
    sessionLimitMin?: number
    telemetry?: WorkerTelemetry
  }

  const authHeader = request.headers.get("authorization") ?? body.token
  const verified = verifyToken(authHeader)
  if (!verified) {
    return NextResponse.json({ error: "Invalid worker pairing token" }, { status: 401 })
  }

  const worker = registerWorker({
    provider: body.provider ?? "colab",
    name: (body.name ?? "gpu-worker").trim(),
    token: verified.token,
    sessionLimitMin: Number(body.sessionLimitMin) || 240,
    telemetry: body.telemetry ?? {
      gpuName: "Unknown GPU",
      gpuCount: 1,
      vramTotalMb: 0,
      vramUsedMb: 0,
      gpuUtilPct: 0,
      temperatureC: 0,
      cudaVersion: "unknown",
      ramTotalGb: 0,
      ramUsedGb: 0,
      platform: "unknown",
    },
  })

  return NextResponse.json({ worker }, { status: 201 })
}

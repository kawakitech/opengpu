import { NextResponse } from "next/server"

import { heartbeatWorker, verifyToken } from "@/lib/store"
import type { WorkerStatus, WorkerTelemetry } from "@/lib/types"

export const dynamic = "force-dynamic"

export async function POST(request: Request) {
  const verified = verifyToken(request.headers.get("authorization"))
  if (!verified) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 })
  }

  const body = (await request.json()) as {
    workerId?: string
    status?: WorkerStatus
    activeJobId?: string | null
    loadedModel?: string | null
    sessionRemainingSec?: number
    telemetry?: WorkerTelemetry
  }

  if (!body.workerId || !body.telemetry) {
    return NextResponse.json({ error: "Missing workerId or telemetry" }, { status: 400 })
  }

  const worker = heartbeatWorker({
    workerId: body.workerId,
    status: body.status ?? "idle",
    activeJobId: body.activeJobId ?? null,
    loadedModel: body.loadedModel ?? null,
    sessionRemainingSec: Number(body.sessionRemainingSec) || 0,
    telemetry: body.telemetry,
  })

  if (!worker) {
    return NextResponse.json({ error: "Worker not registered" }, { status: 404 })
  }

  return NextResponse.json({ worker })
}

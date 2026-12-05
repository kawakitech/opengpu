import { NextResponse } from "next/server"

import { appendJobLog } from "@/lib/store"
import type { JobLogEntry, JobMetricPoint } from "@/lib/types"

export const dynamic = "force-dynamic"

export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  const { id } = await context.params
  const body = (await request.json()) as {
    level?: JobLogEntry["level"]
    message?: string
    metric?: Omit<JobMetricPoint, "ts"> | null
  }

  const job = appendJobLog(id, {
    level: body.level ?? "info",
    message: body.message ?? "",
    metric: body.metric ?? null,
  })
  if (!job) {
    return NextResponse.json({ error: "Job not found" }, { status: 404 })
  }
  return NextResponse.json({ ok: true })
}

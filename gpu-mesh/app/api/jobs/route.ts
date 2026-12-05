import { NextResponse } from "next/server"

import { createJob, getDb } from "@/lib/store"
import type { JobConfig, JobType, ProviderId } from "@/lib/types"

export const dynamic = "force-dynamic"

export async function GET() {
  return NextResponse.json({ jobs: getDb().jobs })
}

export async function POST(request: Request) {
  const body = (await request.json()) as {
    type?: JobType
    title?: string
    baseModel?: string
    dataset?: string
    targetProvider?: ProviderId | "any"
    targetWorkerId?: string | null
    config?: JobConfig
  }

  if (!body.baseModel) {
    return NextResponse.json({ error: "baseModel is required" }, { status: 400 })
  }

  const job = createJob({
    type: body.type ?? "fine_tune",
    title: body.title ?? "",
    baseModel: body.baseModel.trim(),
    dataset: body.dataset?.trim() ?? "",
    targetProvider: body.targetProvider ?? "any",
    targetWorkerId: body.targetWorkerId || null,
    config: body.config ?? {},
  })

  return NextResponse.json({ job }, { status: 201 })
}

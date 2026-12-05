import { NextResponse } from "next/server"

import { deleteJob, updateJob } from "@/lib/store"
import type { JobStatus } from "@/lib/types"

export const dynamic = "force-dynamic"

export async function PATCH(request: Request, context: { params: Promise<{ id: string }> }) {
  const { id } = await context.params
  const body = (await request.json()) as {
    status?: JobStatus
    result?: Record<string, unknown> | null
    error?: string | null
  }

  const updated = updateJob(id, body)
  if (!updated) {
    return NextResponse.json({ error: "Job not found" }, { status: 404 })
  }
  return NextResponse.json({ job: updated })
}

export async function DELETE(_request: Request, context: { params: Promise<{ id: string }> }) {
  const { id } = await context.params
  const ok = deleteJob(id)
  if (!ok) {
    return NextResponse.json({ error: "Job not found" }, { status: 404 })
  }
  return NextResponse.json({ deleted: true })
}

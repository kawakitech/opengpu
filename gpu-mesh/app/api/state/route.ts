import { NextResponse } from "next/server"

import { DATASET_PRESETS, MODEL_PRESETS } from "@/lib/providers"
import { getDb, updateProviderUsage, updateSettings } from "@/lib/store"
import type { ProviderId } from "@/lib/types"

export const dynamic = "force-dynamic"

export async function GET() {
  const db = getDb()
  return NextResponse.json({
    providers: Object.values(db.providers),
    workers: db.workers,
    jobs: db.jobs,
    tokens: db.tokens,
    settings: db.settings,
    presets: {
      models: MODEL_PRESETS,
      datasets: DATASET_PRESETS,
    },
  })
}

export async function PATCH(request: Request) {
  const body = (await request.json()) as {
    controlPlaneUrl?: string
    defaultHfRepoPrefix?: string
    heartbeatTimeoutSec?: number
    providerUsage?: { providerId: ProviderId; usedWeeklyHours: number }
  }

  if (body.providerUsage) {
    updateProviderUsage(body.providerUsage.providerId, Number(body.providerUsage.usedWeeklyHours) || 0)
  }

  const nextSettings = updateSettings({
    ...(body.controlPlaneUrl !== undefined ? { controlPlaneUrl: body.controlPlaneUrl.trim() } : {}),
    ...(body.defaultHfRepoPrefix !== undefined ? { defaultHfRepoPrefix: body.defaultHfRepoPrefix.trim() } : {}),
    ...(body.heartbeatTimeoutSec !== undefined ? { heartbeatTimeoutSec: Number(body.heartbeatTimeoutSec) || 30 } : {}),
  })

  return NextResponse.json({ settings: nextSettings })
}

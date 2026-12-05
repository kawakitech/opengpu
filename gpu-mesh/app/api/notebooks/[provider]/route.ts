import { NextResponse } from "next/server"

import { generateProviderNotebook } from "@/lib/notebooks"
import { DEFAULT_PROVIDERS } from "@/lib/providers"
import { getDb } from "@/lib/store"
import type { ProviderId } from "@/lib/types"

export const dynamic = "force-dynamic"

export async function GET(request: Request, context: { params: Promise<{ provider: string }> }) {
  const { provider } = await context.params
  if (!(provider in DEFAULT_PROVIDERS)) {
    return NextResponse.json({ error: "Unknown provider" }, { status: 404 })
  }

  const db = getDb()
  const { searchParams } = new URL(request.url)
  const token = searchParams.get("token") ?? db.tokens[0]?.token ?? ""
  const server = searchParams.get("server") ?? db.settings.controlPlaneUrl
  const workerName = searchParams.get("name") ?? `${provider}-gpu-worker`
  const hfToken = searchParams.get("hfToken") ?? ""

  const ipynb = generateProviderNotebook({
    provider: provider as ProviderId,
    controlPlaneUrl: server,
    token,
    workerName,
    hfToken,
  })

  return new NextResponse(ipynb, {
    status: 200,
    headers: {
      "Content-Type": "application/x-ipynb+json",
      "Content-Disposition": `attachment; filename="gpu-mesh-${provider}.ipynb"`,
    },
  })
}

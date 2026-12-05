import { NextResponse } from "next/server"

import { completeInferenceRequest, verifyToken } from "@/lib/store"

export const dynamic = "force-dynamic"

export async function POST(request: Request) {
  const verified = verifyToken(request.headers.get("authorization"))
  if (!verified) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 })
  }

  const body = (await request.json()) as {
    requestId?: string
    content?: string
    promptTokens?: number
    completionTokens?: number
    latencyMs?: number
    tokensPerSec?: number
    error?: string | null
  }

  if (!body.requestId) {
    return NextResponse.json({ error: "Missing requestId" }, { status: 400 })
  }

  const updated = completeInferenceRequest({
    requestId: body.requestId,
    content: body.content ?? "",
    promptTokens: Number(body.promptTokens) || 0,
    completionTokens: Number(body.completionTokens) || 0,
    latencyMs: Number(body.latencyMs) || 0,
    tokensPerSec: Number(body.tokensPerSec) || 0,
    error: body.error ?? null,
  })

  if (!updated) {
    return NextResponse.json({ error: "Inference request not found" }, { status: 404 })
  }

  return NextResponse.json({ ok: true })
}

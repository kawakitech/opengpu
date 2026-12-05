import { NextResponse } from "next/server"

import { createPairingToken, deletePairingToken, getDb } from "@/lib/store"
import type { ProviderId } from "@/lib/types"

export const dynamic = "force-dynamic"

export async function GET() {
  return NextResponse.json({ tokens: getDb().tokens })
}

export async function POST(request: Request) {
  const body = (await request.json()) as { label?: string; provider?: ProviderId }
  const token = createPairingToken(body.label ?? "Free GPU Worker", body.provider ?? "colab")
  return NextResponse.json({ token }, { status: 201 })
}

export async function DELETE(request: Request) {
  const { searchParams } = new URL(request.url)
  const id = searchParams.get("id")
  if (!id) {
    return NextResponse.json({ error: "Missing token id" }, { status: 400 })
  }
  const ok = deletePairingToken(id)
  if (!ok) {
    return NextResponse.json({ error: "Token not found" }, { status: 404 })
  }
  return NextResponse.json({ deleted: true })
}

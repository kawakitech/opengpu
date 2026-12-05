import { NextResponse } from "next/server"

import { pollInferenceForWorker, verifyToken } from "@/lib/store"

export const dynamic = "force-dynamic"

export async function GET(request: Request) {
  const verified = verifyToken(request.headers.get("authorization"))
  if (!verified) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 })
  }

  const { searchParams } = new URL(request.url)
  const workerId = searchParams.get("workerId")
  if (!workerId) {
    return NextResponse.json({ error: "Missing workerId" }, { status: 400 })
  }

  const pending = pollInferenceForWorker(workerId)
  return NextResponse.json({ request: pending })
}

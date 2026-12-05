import { NextResponse } from "next/server"

import { removeWorker } from "@/lib/store"

export const dynamic = "force-dynamic"

export async function DELETE(_request: Request, context: { params: Promise<{ id: string }> }) {
  const { id } = await context.params
  const removed = removeWorker(id)
  if (!removed) {
    return NextResponse.json({ error: "Worker not found" }, { status: 404 })
  }
  return NextResponse.json({ deleted: true })
}

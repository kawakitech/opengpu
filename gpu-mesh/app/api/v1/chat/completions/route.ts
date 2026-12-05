import { NextResponse } from "next/server"

import {
  createInferenceRequest,
  getDb,
  getInferenceRequest,
} from "@/lib/store"
import type { ChatMessage } from "@/lib/types"

export const dynamic = "force-dynamic"

function sleep(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

export async function POST(request: Request) {
  const body = (await request.json()) as {
    model?: string
    workerId?: string
    messages?: ChatMessage[]
    max_tokens?: number
    maxTokens?: number
    temperature?: number
  }

  if (!Array.isArray(body.messages) || body.messages.length === 0) {
    return NextResponse.json({ error: "messages array is required" }, { status: 400 })
  }

  const db = getDb()
  const servingWorkers = db.workers.filter((w) => w.status === "serving")
  if (servingWorkers.length === 0) {
    return NextResponse.json(
      {
        error:
          "No active inference GPU worker is currently serving a model. Deploy an Inference job onto an online worker first.",
      },
      { status: 503 }
    )
  }

  const worker =
    (body.workerId ? servingWorkers.find((w) => w.id === body.workerId) : undefined) ??
    (body.model ? servingWorkers.find((w) => w.loadedModel === body.model) : undefined) ??
    servingWorkers[0]

  const reqRecord = createInferenceRequest({
    workerId: worker.id,
    jobId: worker.activeJobId,
    model: worker.loadedModel ?? body.model ?? "unknown",
    messages: body.messages,
    maxTokens: Number(body.max_tokens ?? body.maxTokens ?? 256),
    temperature: Number(body.temperature ?? 0.7),
  })

  const deadline = Date.now() + 60_000
  while (Date.now() < deadline) {
    const current = getInferenceRequest(reqRecord.id)
    if (!current) {
      return NextResponse.json({ error: "Inference request lost" }, { status: 500 })
    }
    if (current.status === "completed") {
      return NextResponse.json({
        id: `chatcmpl-${current.id}`,
        object: "chat.completion",
        created: Math.floor(Date.now() / 1000),
        model: current.model,
        choices: [
          {
            index: 0,
            message: {
              role: "assistant",
              content: current.responseContent ?? "",
            },
            finish_reason: "stop",
          },
        ],
        usage: {
          prompt_tokens: current.promptTokens,
          completion_tokens: current.completionTokens,
          total_tokens: current.promptTokens + current.completionTokens,
        },
        mesh: {
          workerId: worker.id,
          workerName: worker.name,
          provider: worker.provider,
          gpuName: worker.telemetry.gpuName,
          latencyMs: current.latencyMs,
          tokensPerSec: current.tokensPerSec,
        },
      })
    }
    if (current.status === "failed") {
      return NextResponse.json({ error: current.error ?? "Worker inference failed" }, { status: 502 })
    }
    await sleep(250)
  }

  return NextResponse.json(
    { error: "Timed out waiting for GPU worker response (60s)" },
    { status: 504 }
  )
}

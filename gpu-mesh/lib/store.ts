import crypto from "node:crypto"
import fs from "node:fs"
import path from "node:path"

import { DEFAULT_PROVIDERS } from "./providers"
import type {
  ChatMessage,
  GpuJob,
  InferenceRequest,
  JobConfig,
  JobLogEntry,
  JobMetricPoint,
  JobStatus,
  JobType,
  MeshDatabase,
  MeshSettings,
  PairingToken,
  ProviderId,
  WorkerNode,
  WorkerStatus,
  WorkerTelemetry,
} from "./types"

const DATA_DIR = path.join(process.cwd(), "data")
const DB_PATH = path.join(DATA_DIR, "gpu-mesh.json")

declare global {
  var __gpuMeshDb: MeshDatabase | undefined
}

function createInitialDb(): MeshDatabase {
  const now = new Date().toISOString()
  return {
    providers: structuredClone(DEFAULT_PROVIDERS),
    workers: [],
    jobs: [],
    tokens: [
      {
        id: "tok-default-colab",
        label: "Default Free GPU Token",
        provider: "colab",
        token: `gm_${crypto.randomBytes(12).toString("hex")}`,
        createdAt: now,
        lastUsedAt: null,
      },
    ],
    inferenceRequests: [],
    settings: {
      controlPlaneUrl: "http://127.0.0.1:3000",
      defaultHfRepoPrefix: "username/gpu-mesh-lora",
      heartbeatTimeoutSec: 30,
    },
  }
}

function loadDbFromDisk(): MeshDatabase {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true })
  }
  if (!fs.existsSync(DB_PATH)) {
    const initial = createInitialDb()
    persistDbToDisk(initial)
    return initial
  }
  try {
    const raw = fs.readFileSync(DB_PATH, "utf-8")
    const parsed = JSON.parse(raw) as Partial<MeshDatabase>
    const base = createInitialDb()
    return {
      providers: { ...base.providers, ...(parsed.providers ?? {}) },
      workers: Array.isArray(parsed.workers) ? parsed.workers : [],
      jobs: Array.isArray(parsed.jobs) ? parsed.jobs : [],
      tokens: Array.isArray(parsed.tokens) && parsed.tokens.length > 0 ? parsed.tokens : base.tokens,
      inferenceRequests: Array.isArray(parsed.inferenceRequests) ? parsed.inferenceRequests : [],
      settings: { ...base.settings, ...(parsed.settings ?? {}) },
    }
  } catch {
    const initial = createInitialDb()
    persistDbToDisk(initial)
    return initial
  }
}

function persistDbToDisk(db: MeshDatabase): void {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true })
  }
  const tmpPath = `${DB_PATH}.tmp`
  fs.writeFileSync(tmpPath, JSON.stringify(db, null, 2), "utf-8")
  fs.renameSync(tmpPath, DB_PATH)
}

export function getDb(): MeshDatabase {
  if (!globalThis.__gpuMeshDb) {
    globalThis.__gpuMeshDb = loadDbFromDisk()
  }
  refreshStaleWorkers(globalThis.__gpuMeshDb)
  return globalThis.__gpuMeshDb
}

export function saveDb(db: MeshDatabase): void {
  globalThis.__gpuMeshDb = db
  persistDbToDisk(db)
}

function refreshStaleWorkers(db: MeshDatabase): void {
  const timeoutMs = (db.settings.heartbeatTimeoutSec || 30) * 1000
  const now = Date.now()
  let changed = false
  for (const w of db.workers) {
    const lastMs = Date.parse(w.lastHeartbeatAt)
    if (w.status !== "offline" && Number.isFinite(lastMs) && now - lastMs > timeoutMs) {
      w.status = "offline"
      changed = true
    }
  }
  if (changed) {
    persistDbToDisk(db)
  }
}

export function verifyToken(rawToken: string | null | undefined): PairingToken | null {
  if (!rawToken) return null
  const cleaned = rawToken.replace(/^Bearer\s+/i, "").trim()
  const db = getDb()
  const match = db.tokens.find((t) => t.token === cleaned)
  if (!match) return null
  match.lastUsedAt = new Date().toISOString()
  saveDb(db)
  return match
}

export function createPairingToken(label: string, provider: ProviderId): PairingToken {
  const db = getDb()
  const entry: PairingToken = {
    id: `tok_${crypto.randomUUID().slice(0, 8)}`,
    label: label.trim() || `${provider} token`,
    provider,
    token: `gm_${crypto.randomBytes(14).toString("hex")}`,
    createdAt: new Date().toISOString(),
    lastUsedAt: null,
  }
  db.tokens.unshift(entry)
  saveDb(db)
  return entry
}

export function deletePairingToken(id: string): boolean {
  const db = getDb()
  const before = db.tokens.length
  db.tokens = db.tokens.filter((t) => t.id !== id)
  if (db.tokens.length !== before) {
    saveDb(db)
    return true
  }
  return false
}

export function updateSettings(partial: Partial<MeshSettings>): MeshSettings {
  const db = getDb()
  db.settings = { ...db.settings, ...partial }
  saveDb(db)
  return db.settings
}

export function updateProviderUsage(providerId: ProviderId, usedWeeklyHours: number): void {
  const db = getDb()
  const p = db.providers[providerId]
  if (!p) return
  p.usedWeeklyHours = Math.max(0, Math.round(usedWeeklyHours * 100) / 100)
  saveDb(db)
}

export function registerWorker(input: {
  provider: ProviderId
  name: string
  token: string
  sessionLimitMin: number
  telemetry: WorkerTelemetry
}): WorkerNode {
  const db = getDb()
  const now = new Date().toISOString()
  const tokenPreview = `${input.token.slice(0, 6)}...${input.token.slice(-4)}`

  // Reuse existing offline worker with same name + provider to avoid duplicates across reconnects
  const existing = db.workers.find(
    (w) => w.name === input.name && w.provider === input.provider
  )
  if (existing) {
    existing.status = "idle"
    existing.tokenPreview = tokenPreview
    existing.lastHeartbeatAt = now
    existing.sessionLimitMin = input.sessionLimitMin
    existing.sessionRemainingSec = input.sessionLimitMin * 60
    existing.activeJobId = null
    existing.loadedModel = null
    existing.stopServingFlag = false
    existing.telemetry = input.telemetry
    saveDb(db)
    return existing
  }

  const worker: WorkerNode = {
    id: `wrk_${crypto.randomUUID().slice(0, 8)}`,
    name: input.name,
    provider: input.provider,
    status: "idle",
    tokenPreview,
    registeredAt: now,
    lastHeartbeatAt: now,
    sessionLimitMin: input.sessionLimitMin,
    sessionRemainingSec: input.sessionLimitMin * 60,
    activeJobId: null,
    loadedModel: null,
    stopServingFlag: false,
    telemetry: input.telemetry,
  }
  db.workers.unshift(worker)
  saveDb(db)
  return worker
}

export function heartbeatWorker(input: {
  workerId: string
  status: WorkerStatus
  activeJobId: string | null
  loadedModel: string | null
  sessionRemainingSec: number
  telemetry: WorkerTelemetry
}): WorkerNode | null {
  const db = getDb()
  const worker = db.workers.find((w) => w.id === input.workerId)
  if (!worker) return null

  const prevMs = Date.parse(worker.lastHeartbeatAt)
  const nowMs = Date.now()
  if (Number.isFinite(prevMs) && nowMs > prevMs) {
    const deltaHours = Math.min(0.05, (nowMs - prevMs) / 3_600_000)
    const provider = db.providers[worker.provider]
    if (provider && worker.status !== "offline") {
      provider.usedWeeklyHours = Math.round((provider.usedWeeklyHours + deltaHours) * 1000) / 1000
    }
  }

  worker.status = input.status
  worker.activeJobId = input.activeJobId
  worker.loadedModel = input.loadedModel
  worker.sessionRemainingSec = input.sessionRemainingSec
  worker.telemetry = input.telemetry
  worker.lastHeartbeatAt = new Date(nowMs).toISOString()
  saveDb(db)
  return worker
}

export function removeWorker(workerId: string): boolean {
  const db = getDb()
  const before = db.workers.length
  db.workers = db.workers.filter((w) => w.id !== workerId)
  if (db.workers.length !== before) {
    saveDb(db)
    return true
  }
  return false
}

export function createJob(input: {
  type: JobType
  title: string
  baseModel: string
  dataset?: string
  targetProvider?: ProviderId | "any"
  targetWorkerId?: string | null
  config?: JobConfig
}): GpuJob {
  const db = getDb()
  const now = new Date().toISOString()
  const job: GpuJob = {
    id: `job_${crypto.randomUUID().slice(0, 8)}`,
    type: input.type,
    title: input.title.trim() || `${input.type === "fine_tune" ? "QLoRA" : "Serve"} · ${input.baseModel}`,
    baseModel: input.baseModel,
    dataset: input.dataset ?? "",
    targetProvider: input.targetProvider ?? "any",
    targetWorkerId: input.targetWorkerId ?? null,
    assignedWorkerId: null,
    status: "queued",
    progress: 0,
    config: input.config ?? {},
    metrics: [],
    logs: [
      {
        id: `log_${crypto.randomUUID().slice(0, 6)}`,
        ts: now,
        level: "info",
        message: `Job queued for ${input.targetWorkerId ? `worker ${input.targetWorkerId}` : input.targetProvider ?? "any"} GPU.`,
      },
    ],
    result: null,
    error: null,
    createdAt: now,
    updatedAt: now,
  }
  db.jobs.unshift(job)
  saveDb(db)
  return job
}

export function pollJobForWorker(workerId: string): {
  job: GpuJob | null
  stopServing: boolean
} {
  const db = getDb()
  const worker = db.workers.find((w) => w.id === workerId)
  if (!worker) return { job: null, stopServing: false }

  if (worker.stopServingFlag) {
    worker.stopServingFlag = false
    saveDb(db)
    return { job: null, stopServing: true }
  }

  if (worker.status !== "idle") {
    return { job: null, stopServing: false }
  }

  const candidate = [...db.jobs]
    .reverse()
    .find(
      (j) =>
        j.status === "queued" &&
        (!j.targetWorkerId || j.targetWorkerId === worker.id) &&
        (j.targetProvider === "any" || j.targetProvider === worker.provider)
    )

  if (!candidate) {
    return { job: null, stopServing: false }
  }

  candidate.assignedWorkerId = worker.id
  candidate.status = "running"
  candidate.updatedAt = new Date().toISOString()
  candidate.logs.push({
    id: `log_${crypto.randomUUID().slice(0, 6)}`,
    ts: candidate.updatedAt,
    level: "info",
    message: `Assigned to worker ${worker.name} (${worker.provider}).`,
  })
  saveDb(db)
  return { job: candidate, stopServing: false }
}

export function appendJobLog(
  jobId: string,
  entry: { level: JobLogEntry["level"]; message: string; metric?: Omit<JobMetricPoint, "ts"> | null }
): GpuJob | null {
  const db = getDb()
  const job = db.jobs.find((j) => j.id === jobId)
  if (!job) return null

  const now = new Date().toISOString()
  if (entry.metric) {
    const pt: JobMetricPoint = { ...entry.metric, ts: now }
    job.metrics.push(pt)
    if (job.metrics.length > 300) {
      job.metrics = job.metrics.slice(-300)
    }
    job.progress = pt.progress
  }

  job.logs.push({
    id: `log_${crypto.randomUUID().slice(0, 6)}`,
    ts: now,
    level: entry.level,
    message: entry.message,
  })
  if (job.logs.length > 400) {
    job.logs = job.logs.slice(-400)
  }
  job.updatedAt = now
  saveDb(db)
  return job
}

export function updateJob(
  jobId: string,
  patch: {
    status?: JobStatus
    result?: Record<string, unknown> | null
    error?: string | null
  }
): GpuJob | null {
  const db = getDb()
  const job = db.jobs.find((j) => j.id === jobId)
  if (!job) return null

  if (patch.status) {
    job.status = patch.status
    if (patch.status === "completed") {
      job.progress = 100
    }
    if (patch.status === "stopped" && job.type === "inference" && job.assignedWorkerId) {
      const worker = db.workers.find((w) => w.id === job.assignedWorkerId)
      if (worker) {
        worker.stopServingFlag = true
      }
    }
  }
  if (patch.result !== undefined) job.result = patch.result
  if (patch.error !== undefined) job.error = patch.error
  job.updatedAt = new Date().toISOString()
  saveDb(db)
  return job
}

export function deleteJob(jobId: string): boolean {
  const db = getDb()
  const before = db.jobs.length
  db.jobs = db.jobs.filter((j) => j.id !== jobId)
  if (db.jobs.length !== before) {
    saveDb(db)
    return true
  }
  return false
}

export function createInferenceRequest(input: {
  workerId: string
  jobId: string | null
  model: string
  messages: ChatMessage[]
  maxTokens: number
  temperature: number
}): InferenceRequest {
  const db = getDb()
  const req: InferenceRequest = {
    id: `inf_${crypto.randomUUID().slice(0, 10)}`,
    workerId: input.workerId,
    jobId: input.jobId,
    model: input.model,
    messages: input.messages,
    maxTokens: input.maxTokens,
    temperature: input.temperature,
    status: "pending",
    responseContent: null,
    promptTokens: 0,
    completionTokens: 0,
    latencyMs: 0,
    tokensPerSec: 0,
    error: null,
    createdAt: new Date().toISOString(),
    completedAt: null,
  }
  db.inferenceRequests.push(req)
  if (db.inferenceRequests.length > 100) {
    db.inferenceRequests = db.inferenceRequests.slice(-100)
  }
  saveDb(db)
  return req
}

export function pollInferenceForWorker(workerId: string): InferenceRequest | null {
  const db = getDb()
  const req = db.inferenceRequests.find(
    (r) => r.workerId === workerId && r.status === "pending"
  )
  return req ?? null
}

export function completeInferenceRequest(input: {
  requestId: string
  content: string
  promptTokens: number
  completionTokens: number
  latencyMs: number
  tokensPerSec: number
  error?: string | null
}): InferenceRequest | null {
  const db = getDb()
  const req = db.inferenceRequests.find((r) => r.id === input.requestId)
  if (!req) return null

  req.status = input.error ? "failed" : "completed"
  req.responseContent = input.content
  req.promptTokens = input.promptTokens
  req.completionTokens = input.completionTokens
  req.latencyMs = input.latencyMs
  req.tokensPerSec = input.tokensPerSec
  req.error = input.error ?? null
  req.completedAt = new Date().toISOString()
  saveDb(db)
  return req
}

export function getInferenceRequest(requestId: string): InferenceRequest | null {
  const db = getDb()
  return db.inferenceRequests.find((r) => r.id === requestId) ?? null
}

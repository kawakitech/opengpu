export type ProviderId =
  | "colab"
  | "kaggle"
  | "lightning"
  | "huggingface"
  | "paperspace"
  | "local"

export type WorkerStatus = "idle" | "training" | "serving" | "offline"

export type JobType = "fine_tune" | "inference"

export type JobStatus = "queued" | "running" | "completed" | "failed" | "stopped"

export interface ProviderProfile {
  id: ProviderId
  name: string
  shortName: string
  gpuOptions: string[]
  vramGb: number
  sessionLimitMin: number
  weeklyQuotaHours: number | null
  usedWeeklyHours: number
  resetSchedule: string
  launchUrl: string
  setupNotes: string
}

export interface WorkerTelemetry {
  gpuName: string
  gpuCount: number
  vramTotalMb: number
  vramUsedMb: number
  gpuUtilPct: number
  temperatureC: number
  cudaVersion: string
  ramTotalGb: number
  ramUsedGb: number
  platform: string
}

export interface WorkerNode {
  id: string
  name: string
  provider: ProviderId
  status: WorkerStatus
  tokenPreview: string
  registeredAt: string
  lastHeartbeatAt: string
  sessionLimitMin: number
  sessionRemainingSec: number
  activeJobId: string | null
  loadedModel: string | null
  stopServingFlag: boolean
  telemetry: WorkerTelemetry
}

export interface JobMetricPoint {
  step: number
  totalSteps: number
  epoch: number
  loss: number
  learningRate?: number
  progress: number
  ts: string
}

export interface JobLogEntry {
  id: string
  ts: string
  level: "info" | "warn" | "error" | "metric"
  message: string
}

export interface JobConfig {
  loraRank?: number
  loraAlpha?: number
  epochs?: number
  batchSize?: number
  gradAccumSteps?: number
  learningRate?: number
  maxSeqLength?: number
  maxSamples?: number
  use4bit?: boolean
  pushToHubRepo?: string
  adapterPath?: string
  maxTokens?: number
  temperature?: number
  simStepsPerEpoch?: number
}

export interface GpuJob {
  id: string
  type: JobType
  title: string
  baseModel: string
  dataset: string
  targetProvider: ProviderId | "any"
  targetWorkerId: string | null
  assignedWorkerId: string | null
  status: JobStatus
  progress: number
  config: JobConfig
  metrics: JobMetricPoint[]
  logs: JobLogEntry[]
  result: Record<string, unknown> | null
  error: string | null
  createdAt: string
  updatedAt: string
}

export interface ChatMessage {
  role: "system" | "user" | "assistant"
  content: string
}

export interface InferenceRequest {
  id: string
  workerId: string
  jobId: string | null
  model: string
  messages: ChatMessage[]
  maxTokens: number
  temperature: number
  status: "pending" | "completed" | "failed"
  responseContent: string | null
  promptTokens: number
  completionTokens: number
  latencyMs: number
  tokensPerSec: number
  error: string | null
  createdAt: string
  completedAt: string | null
}

export interface PairingToken {
  id: string
  label: string
  provider: ProviderId
  token: string
  createdAt: string
  lastUsedAt: string | null
}

export interface MeshSettings {
  controlPlaneUrl: string
  defaultHfRepoPrefix: string
  heartbeatTimeoutSec: number
}

export interface MeshDatabase {
  providers: Record<ProviderId, ProviderProfile>
  workers: WorkerNode[]
  jobs: GpuJob[]
  tokens: PairingToken[]
  inferenceRequests: InferenceRequest[]
  settings: MeshSettings
}

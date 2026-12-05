export interface VramEstimate {
  paramsB: number
  weightsGb: number
  overheadGb: number
  totalGb: number
  tiers: {
    label: string
    vramGb: number
    status: "fits" | "tight" | "oom"
  }[]
}

export function inferModelParamsB(modelId: string): number {
  const lower = modelId.toLowerCase()
  const match = lower.match(/(\d+(?:\.\d+)?)\s*b\b/)
  if (match) {
    const val = Number.parseFloat(match[1])
    if (Number.isFinite(val) && val > 0) return val
  }
  if (lower.includes("tinyllama")) return 1.1
  if (lower.includes("phi-3-mini")) return 3.8
  return 3
}

export function estimateFineTuneVram(params: {
  modelId: string
  use4bit: boolean
  maxSeqLength: number
  loraRank: number
}): VramEstimate {
  const paramsB = inferModelParamsB(params.modelId)
  const bytesPerParam = params.use4bit ? 0.55 : 2.0
  const weightsGb = paramsB * bytesPerParam
  const seqFactor = Math.max(0.5, params.maxSeqLength / 512)
  const rankFactor = 1 + params.loraRank / 64
  const overheadGb = (0.9 + paramsB * 0.38 * seqFactor) * rankFactor
  const totalGb = Math.round((weightsGb + overheadGb) * 10) / 10

  const targets = [
    { label: "Colab T4", vramGb: 15 },
    { label: "Kaggle P100", vramGb: 16 },
    { label: "Lightning L4", vramGb: 24 },
    { label: "Kaggle 2×T4", vramGb: 32 },
  ]

  return {
    paramsB,
    weightsGb: Math.round(weightsGb * 10) / 10,
    overheadGb: Math.round(overheadGb * 10) / 10,
    totalGb,
    tiers: targets.map((t) => ({
      ...t,
      status:
        totalGb <= t.vramGb * 0.85
          ? "fits"
          : totalGb <= t.vramGb
            ? "tight"
            : "oom",
    })),
  }
}

export interface FineTuneRecipe {
  id: string
  name: string
  tag: string
  baseModel: string
  dataset: string
  loraRank: number
  loraAlpha: number
  epochs: number
  maxSamples: number
  maxSeqLength: number
  use4bit: boolean
}

export const FINE_TUNE_RECIPES: FineTuneRecipe[] = [
  {
    id: "llama3-alpaca",
    name: "Llama 3.2 3B · Alpaca",
    tag: "Colab T4",
    baseModel: "unsloth/Llama-3.2-3B-Instruct-bnb-4bit",
    dataset: "yahma/alpaca-cleaned",
    loraRank: 16,
    loraAlpha: 32,
    epochs: 2,
    maxSamples: 500,
    maxSeqLength: 512,
    use4bit: true,
  },
  {
    id: "qwen7b-coder",
    name: "Qwen 2.5 7B · Python",
    tag: "Kaggle P100",
    baseModel: "Qwen/Qwen2.5-7B-Instruct",
    dataset: "iamtarun/python_code_instructions_18k_alpaca",
    loraRank: 16,
    loraAlpha: 32,
    epochs: 1,
    maxSamples: 800,
    maxSeqLength: 512,
    use4bit: true,
  },
  {
    id: "gemma2-chat",
    name: "Gemma 2 2B · Chat",
    tag: "Fast 4-bit",
    baseModel: "google/gemma-2-2b-it",
    dataset: "mlabonne/guanaco-llama2-1k",
    loraRank: 8,
    loraAlpha: 16,
    epochs: 2,
    maxSamples: 500,
    maxSeqLength: 512,
    use4bit: true,
  },
  {
    id: "tinyllama-smoke",
    name: "TinyLlama 1.1B · Smoke Test",
    tag: "~2 min",
    baseModel: "TinyLlama/TinyLlama-1.1B-Chat-v1.0",
    dataset: "yahma/alpaca-cleaned",
    loraRank: 8,
    loraAlpha: 16,
    epochs: 1,
    maxSamples: 120,
    maxSeqLength: 256,
    use4bit: true,
  },
]

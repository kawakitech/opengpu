import type { ProviderId, ProviderProfile } from "./types"

export const DEFAULT_PROVIDERS: Record<ProviderId, ProviderProfile> = {
  colab: {
    id: "colab",
    name: "Google Colab (Free Tier)",
    shortName: "Colab",
    gpuOptions: ["Tesla T4 (15 GB)"],
    vramGb: 15,
    sessionLimitMin: 240,
    weeklyQuotaHours: null,
    usedWeeklyHours: 0,
    resetSchedule: "Dynamic rolling cooldown",
    launchUrl: "https://colab.research.google.com/",
    setupNotes:
      "Open Runtime → Change runtime type → T4 GPU. Mount Google Drive or set HF_TOKEN to persist checkpoints across disconnects.",
  },
  kaggle: {
    id: "kaggle",
    name: "Kaggle Notebooks",
    shortName: "Kaggle",
    gpuOptions: ["Tesla P100 (16 GB)", "2× Tesla T4 (32 GB)"],
    vramGb: 16,
    sessionLimitMin: 540,
    weeklyQuotaHours: 30,
    usedWeeklyHours: 0,
    resetSchedule: "Resets every Saturday 00:00 UTC",
    launchUrl: "https://www.kaggle.com/code",
    setupNotes:
      "Enable Internet + Accelerator (GPU T4 x2 or P100) in Notebook Settings. Save LoRA outputs to /kaggle/working or push to HF Hub.",
  },
  lightning: {
    id: "lightning",
    name: "Lightning AI Studios",
    shortName: "Lightning",
    gpuOptions: ["Tesla T4 (16 GB)", "NVIDIA L4 (24 GB)"],
    vramGb: 16,
    sessionLimitMin: 240,
    weeklyQuotaHours: 15,
    usedWeeklyHours: 0,
    resetSchedule: "Monthly free credit allowance",
    launchUrl: "https://lightning.ai/",
    setupNotes:
      "Create a Studio with a free GPU quota, open the terminal, and launch worker_agent.py directly from your persistent disk.",
  },
  huggingface: {
    id: "huggingface",
    name: "Hugging Face Spaces",
    shortName: "HF Spaces",
    gpuOptions: ["ZeroGPU / T4 (16 GB)"],
    vramGb: 16,
    sessionLimitMin: 120,
    weeklyQuotaHours: null,
    usedWeeklyHours: 0,
    resetSchedule: "Per-space quota / queue",
    launchUrl: "https://huggingface.co/spaces",
    setupNotes:
      "Best for lightweight inference endpoints or short evaluation runs using Space secrets for HF_TOKEN and MESH_TOKEN.",
  },
  paperspace: {
    id: "paperspace",
    name: "Paperspace Gradient",
    shortName: "Paperspace",
    gpuOptions: ["Free-GPU (M4000 / P4000 8 GB)"],
    vramGb: 8,
    sessionLimitMin: 360,
    weeklyQuotaHours: null,
    usedWeeklyHours: 0,
    resetSchedule: "6h auto-shutdown per notebook",
    launchUrl: "https://www.paperspace.com/console",
    setupNotes:
      "Suitable for 1B–3B 4-bit QLoRA or small inference models when free instances are available in your region.",
  },
  local: {
    id: "local",
    name: "Local / Custom GPU Node",
    shortName: "Local",
    gpuOptions: ["Local CUDA / WSL2 / Rented Pod"],
    vramGb: 16,
    sessionLimitMin: 1440,
    weeklyQuotaHours: null,
    usedWeeklyHours: 0,
    resetSchedule: "Unlimited",
    launchUrl: "http://127.0.0.1:3000",
    setupNotes:
      "Run worker_agent.py locally with a CUDA GPU or with --simulate for testing pipelines and chat routing.",
  },
}

export interface ModelPreset {
  id: string
  label: string
  params: string
  minVramGb: number
  recommendedQuant: string
  notes: string
}

export const MODEL_PRESETS: ModelPreset[] = [
  {
    id: "unsloth/Llama-3.2-3B-Instruct-bnb-4bit",
    label: "Llama 3.2 3B Instruct (4-bit)",
    params: "3B",
    minVramGb: 5,
    recommendedQuant: "4-bit NF4",
    notes: "Fast QLoRA fine-tuning and responsive chat on Colab T4.",
  },
  {
    id: "Qwen/Qwen2.5-3B-Instruct",
    label: "Qwen 2.5 3B Instruct",
    params: "3B",
    minVramGb: 6,
    recommendedQuant: "4-bit NF4",
    notes: "Strong coding and structured JSON reasoning in 16 GB VRAM.",
  },
  {
    id: "Qwen/Qwen2.5-7B-Instruct",
    label: "Qwen 2.5 7B Instruct",
    params: "7B",
    minVramGb: 10,
    recommendedQuant: "4-bit NF4",
    notes: "Fits Kaggle P100 / Colab T4 with seq_len 512–1024 and grad checkpointing.",
  },
  {
    id: "mistralai/Mistral-7B-Instruct-v0.3",
    label: "Mistral 7B Instruct v0.3",
    params: "7B",
    minVramGb: 11,
    recommendedQuant: "4-bit NF4",
    notes: "Reliable general instruction tuning with LoRA rank 8–16.",
  },
  {
    id: "google/gemma-2-2b-it",
    label: "Gemma 2 2B IT",
    params: "2B",
    minVramGb: 4,
    recommendedQuant: "4-bit / fp16",
    notes: "Low VRAM footprint; fast iteration on any free GPU tier.",
  },
  {
    id: "TinyLlama/TinyLlama-1.1B-Chat-v1.0",
    label: "TinyLlama 1.1B Chat",
    params: "1.1B",
    minVramGb: 3,
    recommendedQuant: "fp16 / 4-bit",
    notes: "Smoke-test QLoRA pipelines and inference in under 2 minutes.",
  },
]

export const DATASET_PRESETS = [
  {
    id: "yahma/alpaca-cleaned",
    label: "Alpaca Cleaned (Instruction)",
    format: "instruction / input / output",
  },
  {
    id: "mlabonne/guanaco-llama2-1k",
    label: "Guanaco 1K (Chat)",
    format: "text",
  },
  {
    id: "HuggingFaceH4/ultrachat_200k",
    label: "UltraChat 200K (Sampled)",
    format: "messages",
  },
  {
    id: "iamtarun/python_code_instructions_18k_alpaca",
    label: "Python Code Instructions 18K",
    format: "instruction / output",
  },
]

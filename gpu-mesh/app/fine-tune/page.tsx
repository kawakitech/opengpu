"use client"

import * as React from "react"
import {
  FlameIcon,
  PlayIcon,
  SquareIcon,
  TerminalIcon,
  Trash2Icon,
} from "lucide-react"
import { CartesianGrid, Line, LineChart, XAxis, YAxis } from "recharts"
import { toast } from "sonner"

import { useMesh } from "@/components/mesh-provider"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from "@/components/ui/card"
import {
  ChartContainer,
  ChartTooltip,
  ChartTooltipContent,
  type ChartConfig,
} from "@/components/ui/chart"
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@/components/ui/empty"
import {
  Field,
  FieldDescription,
  FieldGroup,
  FieldLabel,
} from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import { Progress } from "@/components/ui/progress"
import { ScrollArea } from "@/components/ui/scroll-area"
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import { Switch } from "@/components/ui/switch"
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table"
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group"
import type { JobStatus, ProviderId } from "@/lib/types"
import { estimateFineTuneVram, FINE_TUNE_RECIPES } from "@/lib/vram"

const lossChartConfig = {
  loss: {
    label: "Training Loss",
    color: "var(--chart-1)",
  },
} satisfies ChartConfig

function jobStatusVariant(status: JobStatus) {
  switch (status) {
    case "running":
      return "default" as const
    case "completed":
      return "secondary" as const
    case "failed":
      return "destructive" as const
    default:
      return "outline" as const
  }
}

export default function FineTunePage() {
  const { data, refresh, spawnSimWorker } = useMesh()
  const jobs = (data?.jobs ?? []).filter((j) => j.type === "fine_tune")
  const workers = data?.workers ?? []
  const modelPresets = data?.presets.models ?? []
  const datasetPresets = data?.presets.datasets ?? []

  const [title, setTitle] = React.useState("")
  const [baseModel, setBaseModel] = React.useState("unsloth/Llama-3.2-3B-Instruct-bnb-4bit")
  const [dataset, setDataset] = React.useState("yahma/alpaca-cleaned")
  const [target, setTarget] = React.useState("any")
  const [loraRank, setLoraRank] = React.useState("16")
  const [loraAlpha, setLoraAlpha] = React.useState("32")
  const [epochs, setEpochs] = React.useState("2")
  const [learningRate, setLearningRate] = React.useState("0.0002")
  const [maxSamples, setMaxSamples] = React.useState("500")
  const [maxSeqLength, setMaxSeqLength] = React.useState("512")
  const [use4bit, setUse4bit] = React.useState(true)
  const [pushToHubRepo, setPushToHubRepo] = React.useState("")
  const [submitting, setSubmitting] = React.useState(false)
  const [selectedJobId, setSelectedJobId] = React.useState<string | null>(null)
  const [recipeId, setRecipeId] = React.useState<string>("llama3-alpaca")

  const selectedJob = jobs.find((j) => j.id === selectedJobId) ?? jobs[0] ?? null
  const vramEstimate = React.useMemo(
    () =>
      estimateFineTuneVram({
        modelId: baseModel,
        use4bit,
        maxSeqLength: Number(maxSeqLength) || 512,
        loraRank: Number(loraRank) || 16,
      }),
    [baseModel, use4bit, maxSeqLength, loraRank]
  )

  function applyRecipe(nextId: string) {
    const recipe = FINE_TUNE_RECIPES.find((r) => r.id === nextId)
    if (!recipe) return
    setRecipeId(recipe.id)
    setBaseModel(recipe.baseModel)
    setDataset(recipe.dataset)
    setLoraRank(String(recipe.loraRank))
    setLoraAlpha(String(recipe.loraAlpha))
    setEpochs(String(recipe.epochs))
    setMaxSamples(String(recipe.maxSamples))
    setMaxSeqLength(String(recipe.maxSeqLength))
    setUse4bit(recipe.use4bit)
  }

  async function handleQueueJob(e: React.FormEvent) {
    e.preventDefault()
    setSubmitting(true)
    try {
      const isWorkerTarget = target.startsWith("worker:")
      const targetWorkerId = isWorkerTarget ? target.replace("worker:", "") : null
      const targetProvider = isWorkerTarget ? "any" : (target as ProviderId | "any")

      const res = await fetch("/api/jobs", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          type: "fine_tune",
          title: title || `QLoRA · ${baseModel.split("/").pop()}`,
          baseModel,
          dataset,
          targetProvider,
          targetWorkerId,
          config: {
            loraRank: Number(loraRank) || 16,
            loraAlpha: Number(loraAlpha) || 32,
            epochs: Number(epochs) || 1,
            learningRate: Number(learningRate) || 2e-4,
            maxSamples: Number(maxSamples) || 500,
            maxSeqLength: Number(maxSeqLength) || 512,
            use4bit,
            pushToHubRepo: pushToHubRepo.trim() || undefined,
          },
        }),
      })
      if (!res.ok) {
        toast.error("Failed to queue fine-tuning job")
        return
      }
      const created = (await res.json()) as { job: { id: string } }
      setSelectedJobId(created.job.id)
      setTitle("")
      toast.success("Fine-tuning job queued for next matching GPU worker")
      void refresh()
    } finally {
      setSubmitting(false)
    }
  }

  async function handleDeleteJob(id: string) {
    const res = await fetch(`/api/jobs/${id}`, { method: "DELETE" })
    if (res.ok) {
      toast.success("Job deleted")
      if (selectedJobId === id) setSelectedJobId(null)
      void refresh()
    }
  }

  async function handleStopJob(id: string) {
    const res = await fetch(`/api/jobs/${id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ status: "stopped" }),
    })
    if (res.ok) {
      toast.info("Marked job as stopped")
      void refresh()
    }
  }

  return (
    <div className="grid gap-6 lg:grid-cols-12">
      {/* Left: QLoRA Configurator */}
      <Card className="lg:col-span-5">
        <CardHeader>
          <CardTitle>Launch QLoRA / LoRA Job</CardTitle>
          <CardDescription>
            Sized for free 15–16 GB GPUs (Colab T4, Kaggle P100/2×T4, Lightning).
          </CardDescription>
        </CardHeader>
        <form onSubmit={handleQueueJob}>
          <CardContent>
            <FieldGroup>
              <Field>
                <FieldLabel>1-Click QLoRA Recipes</FieldLabel>
                <ToggleGroup
                  type="single"
                  variant="outline"
                  size="sm"
                  value={recipeId}
                  onValueChange={(val) => {
                    if (val) applyRecipe(val)
                  }}
                  className="flex flex-wrap justify-start"
                >
                  {FINE_TUNE_RECIPES.map((r) => (
                    <ToggleGroupItem key={r.id} value={r.id}>
                      {r.name}
                    </ToggleGroupItem>
                  ))}
                </ToggleGroup>
              </Field>

              <div className="flex flex-col gap-2 rounded-lg border bg-muted/40 p-3">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-medium">
                    Estimated VRAM ({vramEstimate.paramsB}B · {use4bit ? "4-bit" : "FP16"})
                  </span>
                  <span className="font-mono font-semibold">~{vramEstimate.totalGb} GB</span>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {vramEstimate.tiers.map((tier) => (
                    <Badge
                      key={tier.label}
                      variant={
                        tier.status === "fits"
                          ? "default"
                          : tier.status === "tight"
                            ? "secondary"
                            : "destructive"
                      }
                    >
                      {tier.label}: {tier.status === "fits" ? "Fits" : tier.status === "tight" ? "Tight" : "OOM"}
                    </Badge>
                  ))}
                </div>
              </div>

              <Field>
                <FieldLabel htmlFor="job-title">Job Label (Optional)</FieldLabel>
                <Input
                  id="job-title"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="e.g. llama3-alpaca-r16"
                />
              </Field>

              <Field>
                <FieldLabel htmlFor="base-model">Base Model Preset</FieldLabel>
                <Select value={baseModel} onValueChange={setBaseModel}>
                  <SelectTrigger id="base-model" className="w-full">
                    <SelectValue placeholder="Choose a base model" />
                  </SelectTrigger>
                  <SelectContent position="popper">
                    <SelectGroup>
                      {modelPresets.map((m) => (
                        <SelectItem key={m.id} value={m.id}>
                          {m.label} (~{m.minVramGb} GB)
                        </SelectItem>
                      ))}
                    </SelectGroup>
                  </SelectContent>
                </Select>
                <Input
                  aria-label="Custom Hugging Face model ID"
                  value={baseModel}
                  onChange={(e) => setBaseModel(e.target.value)}
                  className="font-mono text-xs"
                />
              </Field>

              <Field>
                <FieldLabel htmlFor="dataset">Dataset (HF Hub ID or Worker JSONL Path)</FieldLabel>
                <Select value={dataset} onValueChange={setDataset}>
                  <SelectTrigger id="dataset" className="w-full">
                    <SelectValue placeholder="Select dataset preset" />
                  </SelectTrigger>
                  <SelectContent position="popper">
                    <SelectGroup>
                      {datasetPresets.map((d) => (
                        <SelectItem key={d.id} value={d.id}>
                          {d.label}
                        </SelectItem>
                      ))}
                    </SelectGroup>
                  </SelectContent>
                </Select>
                <Input
                  aria-label="Custom dataset ID"
                  value={dataset}
                  onChange={(e) => setDataset(e.target.value)}
                  className="font-mono text-xs"
                />
              </Field>

              <Field>
                <FieldLabel htmlFor="target-gpu">Target GPU Pool / Worker</FieldLabel>
                <Select value={target} onValueChange={setTarget}>
                  <SelectTrigger id="target-gpu" className="w-full">
                    <SelectValue placeholder="Any idle GPU" />
                  </SelectTrigger>
                  <SelectContent position="popper">
                    <SelectGroup>
                      <SelectItem value="any">Any Online Free GPU</SelectItem>
                      <SelectItem value="colab">Google Colab Pool</SelectItem>
                      <SelectItem value="kaggle">Kaggle Pool</SelectItem>
                      <SelectItem value="lightning">Lightning AI Pool</SelectItem>
                      <SelectItem value="local">Local / Custom Pool</SelectItem>
                      {workers
                        .filter((w) => w.status !== "offline")
                        .map((w) => (
                          <SelectItem key={w.id} value={`worker:${w.id}`}>
                            Worker: {w.name} ({w.telemetry.gpuName})
                          </SelectItem>
                        ))}
                    </SelectGroup>
                  </SelectContent>
                </Select>
              </Field>

              <div className="grid grid-cols-2 gap-3">
                <Field>
                  <FieldLabel htmlFor="lora-r">LoRA Rank (r)</FieldLabel>
                  <Input
                    id="lora-r"
                    type="number"
                    min={4}
                    max={128}
                    value={loraRank}
                    onChange={(e) => setLoraRank(e.target.value)}
                  />
                </Field>
                <Field>
                  <FieldLabel htmlFor="lora-alpha">LoRA Alpha</FieldLabel>
                  <Input
                    id="lora-alpha"
                    type="number"
                    min={4}
                    max={256}
                    value={loraAlpha}
                    onChange={(e) => setLoraAlpha(e.target.value)}
                  />
                </Field>
                <Field>
                  <FieldLabel htmlFor="epochs">Epochs</FieldLabel>
                  <Input
                    id="epochs"
                    type="number"
                    min={1}
                    max={20}
                    value={epochs}
                    onChange={(e) => setEpochs(e.target.value)}
                  />
                </Field>
                <Field>
                  <FieldLabel htmlFor="lr">Learning Rate</FieldLabel>
                  <Input
                    id="lr"
                    value={learningRate}
                    onChange={(e) => setLearningRate(e.target.value)}
                    className="font-mono text-xs"
                  />
                </Field>
                <Field>
                  <FieldLabel htmlFor="samples">Max Samples</FieldLabel>
                  <Input
                    id="samples"
                    type="number"
                    min={10}
                    value={maxSamples}
                    onChange={(e) => setMaxSamples(e.target.value)}
                  />
                </Field>
                <Field>
                  <FieldLabel htmlFor="seq-len">Max Seq Length</FieldLabel>
                  <Input
                    id="seq-len"
                    type="number"
                    min={128}
                    max={4096}
                    value={maxSeqLength}
                    onChange={(e) => setMaxSeqLength(e.target.value)}
                  />
                </Field>
              </div>

              <Field orientation="horizontal">
                <FieldLabel htmlFor="use-4bit">4-bit NF4 QLoRA Quantization</FieldLabel>
                <Switch id="use-4bit" checked={use4bit} onCheckedChange={setUse4bit} />
              </Field>

              <Field>
                <FieldLabel htmlFor="hub-repo">Push Adapter to HF Hub (Optional)</FieldLabel>
                <Input
                  id="hub-repo"
                  value={pushToHubRepo}
                  onChange={(e) => setPushToHubRepo(e.target.value)}
                  placeholder="username/my-finetuned-lora"
                />
                <FieldDescription>
                  Recommended for Colab/Kaggle so LoRA weights persist after session resets.
                </FieldDescription>
              </Field>
            </FieldGroup>
          </CardContent>
          <CardFooter className="border-t pt-4">
            <Button type="submit" disabled={submitting} className="w-full">
              <FlameIcon data-icon="inline-start" />
              {submitting ? "Queuing..." : "Queue Fine-Tuning Job"}
            </Button>
          </CardFooter>
        </form>
      </Card>

      {/* Right: Job Queue & Live Telemetry */}
      <div className="flex flex-col gap-6 lg:col-span-7">
        <Card>
          <CardHeader className="flex flex-row items-center justify-between gap-4">
            <div className="flex flex-col gap-1">
              <CardTitle>Fine-Tuning Queue</CardTitle>
              <CardDescription>
                Click any job row to inspect its live loss curve and trainer logs.
              </CardDescription>
            </div>
            {workers.filter((w) => w.status !== "offline").length === 0 ? (
              <Button variant="outline" size="sm" onClick={() => void spawnSimWorker("kaggle")}>
                <PlayIcon data-icon="inline-start" />
                Spawn Sim P100
              </Button>
            ) : null}
          </CardHeader>
          <CardContent>
            {jobs.length === 0 ? (
              <Empty className="border">
                <EmptyHeader>
                  <EmptyMedia variant="icon">
                    <FlameIcon />
                  </EmptyMedia>
                  <EmptyTitle>No fine-tuning jobs yet</EmptyTitle>
                  <EmptyDescription>
                    Configure a QLoRA job on the left and queue it. Any matching online worker will pick it up automatically.
                  </EmptyDescription>
                </EmptyHeader>
                <EmptyContent>
                  <Button variant="outline" onClick={() => void spawnSimWorker("colab")}>
                    <PlayIcon data-icon="inline-start" />
                    Start Sim T4 Worker
                  </Button>
                </EmptyContent>
              </Empty>
            ) : (
              <div className="overflow-x-auto">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Job</TableHead>
                      <TableHead>Status</TableHead>
                      <TableHead>Progress</TableHead>
                      <TableHead>Target</TableHead>
                      <TableHead className="text-right">Actions</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {jobs.map((j) => (
                      <TableRow
                        key={j.id}
                        onClick={() => setSelectedJobId(j.id)}
                        className="cursor-pointer"
                        data-state={selectedJob?.id === j.id ? "selected" : undefined}
                      >
                        <TableCell>
                          <div className="flex flex-col">
                            <span className="font-medium">{j.title}</span>
                            <span className="font-mono text-xs text-muted-foreground">
                              {j.baseModel}
                            </span>
                          </div>
                        </TableCell>
                        <TableCell>
                          <Badge variant={jobStatusVariant(j.status)}>{j.status}</Badge>
                        </TableCell>
                        <TableCell>
                          <div className="flex min-w-28 flex-col gap-1">
                            <Progress value={j.progress} />
                            <span className="font-mono text-xs text-muted-foreground">
                              {j.progress.toFixed(0)}%
                            </span>
                          </div>
                        </TableCell>
                        <TableCell className="font-mono text-xs">
                          {j.assignedWorkerId ?? j.targetProvider}
                        </TableCell>
                        <TableCell className="text-right" onClick={(e) => e.stopPropagation()}>
                          <div className="flex justify-end gap-1">
                            {j.status === "running" || j.status === "queued" ? (
                              <Button
                                variant="ghost"
                                size="icon"
                                onClick={() => void handleStopJob(j.id)}
                                aria-label="Stop job"
                              >
                                <SquareIcon />
                              </Button>
                            ) : null}
                            <Button
                              variant="ghost"
                              size="icon"
                              onClick={() => void handleDeleteJob(j.id)}
                              aria-label="Delete job"
                            >
                              <Trash2Icon />
                            </Button>
                          </div>
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
            )}
          </CardContent>
        </Card>

        {selectedJob ? (
          <Card>
            <CardHeader>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <CardTitle>{selectedJob.title}</CardTitle>
                  <CardDescription className="font-mono text-xs">
                    {selectedJob.id} · dataset: {selectedJob.dataset}
                  </CardDescription>
                </div>
                <Badge variant={jobStatusVariant(selectedJob.status)}>
                  {selectedJob.status}
                </Badge>
              </div>
            </CardHeader>
            <CardContent className="flex flex-col gap-4">
              {selectedJob.metrics.length > 0 ? (
                <ChartContainer config={lossChartConfig} className="h-52 w-full">
                  <LineChart data={selectedJob.metrics}>
                    <CartesianGrid vertical={false} />
                    <XAxis
                      dataKey="step"
                      tickLine={false}
                      axisLine={false}
                      tickMargin={8}
                    />
                    <YAxis
                      tickLine={false}
                      axisLine={false}
                      width={40}
                      domain={["auto", "auto"]}
                    />
                    <ChartTooltip content={<ChartTooltipContent />} />
                    <Line
                      type="monotone"
                      dataKey="loss"
                      stroke="var(--color-loss)"
                      strokeWidth={2}
                      dot={{ r: 3 }}
                      isAnimationActive={false}
                    />
                  </LineChart>
                </ChartContainer>
              ) : (
                <div className="flex h-28 items-center justify-center rounded-lg border border-dashed text-xs text-muted-foreground">
                  Waiting for worker training loss metrics...
                </div>
              )}

              <div className="flex flex-col gap-2">
                <div className="flex items-center gap-2 text-xs font-medium text-muted-foreground">
                  <TerminalIcon className="size-3.5" />
                  <span>Trainer Logs ({selectedJob.logs.length})</span>
                </div>
                <ScrollArea className="h-48 rounded-lg border bg-muted/40 p-3">
                  <div className="flex flex-col gap-1 font-mono text-xs">
                    {selectedJob.logs.map((log) => (
                      <div key={log.id} className="flex gap-2">
                        <span className="shrink-0 text-muted-foreground">
                          {log.ts.slice(11, 19)}
                        </span>
                        <span
                          className={
                            log.level === "error"
                              ? "text-destructive"
                              : "text-foreground"
                          }
                        >
                          {log.message}
                        </span>
                      </div>
                    ))}
                  </div>
                </ScrollArea>
              </div>
            </CardContent>
          </Card>
        ) : null}
      </div>
    </div>
  )
}

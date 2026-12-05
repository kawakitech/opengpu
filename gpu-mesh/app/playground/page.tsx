"use client"

import * as React from "react"
import {
  BotIcon,
  CheckIcon,
  CopyIcon,
  PlayIcon,
  RocketIcon,
  SendIcon,
  SquareIcon,
  UserIcon,
} from "lucide-react"
import { toast } from "sonner"

import { useMesh } from "@/components/mesh-provider"
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"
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
import {
  InputGroup,
  InputGroupAddon,
  InputGroupButton,
  InputGroupTextarea,
} from "@/components/ui/input-group"
import { ScrollArea } from "@/components/ui/scroll-area"
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import { Slider } from "@/components/ui/slider"
import { Spinner } from "@/components/ui/spinner"
import { Textarea } from "@/components/ui/textarea"
import type { ChatMessage, ProviderId } from "@/lib/types"

interface PlaygroundTurn extends ChatMessage {
  id: string
  meta?: {
    workerName: string
    gpuName: string
    latencyMs: number
    tokensPerSec: number
    totalTokens: number
  }
}

export default function PlaygroundPage() {
  const { data, refresh, spawnSimWorker } = useMesh()
  const workers = data?.workers ?? []
  const modelPresets = data?.presets.models ?? []
  const servingWorkers = workers.filter((w) => w.status === "serving")
  const onlineWorkers = workers.filter((w) => w.status !== "offline")

  // Deploy state
  const [deployModel, setDeployModel] = React.useState("unsloth/Llama-3.2-3B-Instruct-bnb-4bit")
  const [deployAdapter, setDeployAdapter] = React.useState("")
  const [deployTarget, setDeployTarget] = React.useState("any")
  const [deploying, setDeploying] = React.useState(false)

  // Chat state
  const [selectedWorkerId, setSelectedWorkerId] = React.useState<string>("")
  const [systemPrompt, setSystemPrompt] = React.useState(
    "You are a concise, accurate AI engineering assistant."
  )
  const [temperature, setTemperature] = React.useState(0.7)
  const [maxTokens, setMaxTokens] = React.useState(256)
  const [promptInput, setPromptInput] = React.useState("")
  const [sending, setSending] = React.useState(false)
  const [turns, setTurns] = React.useState<PlaygroundTurn[]>([])
  const [copiedCurl, setCopiedCurl] = React.useState(false)
  const turnSeqRef = React.useRef(0)

  const activeWorker = servingWorkers.find((w) => w.id === selectedWorkerId) ?? servingWorkers[0]

  const curlExample = `curl -X POST http://127.0.0.1:3000/api/v1/chat/completions \\\n  -H "Content-Type: application/json" \\\n  -d '{"model":"${activeWorker?.loadedModel ?? deployModel}","messages":[{"role":"user","content":"Explain LoRA in 2 sentences"}]}'`

  async function handleDeployInference(e: React.FormEvent) {
    e.preventDefault()
    setDeploying(true)
    try {
      const isWorkerTarget = deployTarget.startsWith("worker:")
      const res = await fetch("/api/jobs", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          type: "inference",
          title: `Serve · ${deployModel.split("/").pop()}`,
          baseModel: deployModel,
          targetProvider: isWorkerTarget ? "any" : (deployTarget as ProviderId | "any"),
          targetWorkerId: isWorkerTarget ? deployTarget.replace("worker:", "") : null,
          config: {
            adapterPath: deployAdapter.trim() || undefined,
          },
        }),
      })
      if (res.ok) {
        toast.success("Inference server job queued on GPU fleet")
        void refresh()
      } else {
        toast.error("Failed to queue inference server")
      }
    } finally {
      setDeploying(false)
    }
  }

  async function handleStopServing(jobId: string | null) {
    if (!jobId) return
    const res = await fetch(`/api/jobs/${jobId}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ status: "stopped" }),
    })
    if (res.ok) {
      toast.info("Sent stop signal to inference worker")
      void refresh()
    }
  }

  async function handleSendMessage(e: React.FormEvent) {
    e.preventDefault()
    const trimmed = promptInput.trim()
    if (!trimmed || !activeWorker) return

    turnSeqRef.current += 1
    const userTurn: PlaygroundTurn = {
      id: `u-${turnSeqRef.current}`,
      role: "user",
      content: trimmed,
    }
    const nextTurns = [...turns, userTurn]
    setTurns(nextTurns)
    setPromptInput("")
    setSending(true)

    try {
      const messages: ChatMessage[] = [
        ...(systemPrompt.trim() ? [{ role: "system" as const, content: systemPrompt.trim() }] : []),
        ...nextTurns.map(({ role, content }) => ({ role, content })),
      ]

      const res = await fetch("/api/v1/chat/completions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          workerId: activeWorker.id,
          model: activeWorker.loadedModel ?? deployModel,
          messages,
          max_tokens: maxTokens,
          temperature,
        }),
      })

      const json = (await res.json()) as {
        error?: string
        choices?: { message: { content: string } }[]
        usage?: { total_tokens: number }
        mesh?: {
          workerName: string
          gpuName: string
          latencyMs: number
          tokensPerSec: number
        }
      }

      if (!res.ok) {
        toast.error(json.error ?? "Inference request failed")
        return
      }

      const content = json.choices?.[0]?.message?.content ?? ""
      turnSeqRef.current += 1
      const assistantId = `a-${turnSeqRef.current}`
      setTurns((prev) => [
        ...prev,
        {
          id: assistantId,
          role: "assistant",
          content,
          meta: json.mesh
            ? {
                workerName: json.mesh.workerName,
                gpuName: json.mesh.gpuName,
                latencyMs: json.mesh.latencyMs,
                tokensPerSec: json.mesh.tokensPerSec,
                totalTokens: json.usage?.total_tokens ?? 0,
              }
            : undefined,
        },
      ])
    } catch {
      toast.error("Network error calling /api/v1/chat/completions")
    } finally {
      setSending(false)
    }
  }

  return (
    <div className="grid gap-6 lg:grid-cols-12">
      {/* Left: Deploy & Inference Parameters */}
      <div className="flex flex-col gap-6 lg:col-span-4">
        <Card>
          <CardHeader>
            <CardTitle>Deploy LLM to Free GPU</CardTitle>
            <CardDescription>
              Load a 4-bit model (plus optional fine-tuned LoRA adapter) onto a connected worker.
            </CardDescription>
          </CardHeader>
          <form onSubmit={handleDeployInference}>
            <CardContent>
              <FieldGroup>
                <Field>
                  <FieldLabel htmlFor="serve-model">Model</FieldLabel>
                  <Select value={deployModel} onValueChange={setDeployModel}>
                    <SelectTrigger id="serve-model" className="w-full">
                      <SelectValue placeholder="Choose model" />
                    </SelectTrigger>
                    <SelectContent position="popper">
                      <SelectGroup>
                        {modelPresets.map((m) => (
                          <SelectItem key={m.id} value={m.id}>
                            {m.label}
                          </SelectItem>
                        ))}
                      </SelectGroup>
                    </SelectContent>
                  </Select>
                  <Input
                    aria-label="Custom inference model ID"
                    value={deployModel}
                    onChange={(e) => setDeployModel(e.target.value)}
                    className="font-mono text-xs"
                  />
                </Field>

                <Field>
                  <FieldLabel htmlFor="adapter-path">LoRA Adapter Path / HF Repo (Optional)</FieldLabel>
                  <Input
                    id="adapter-path"
                    value={deployAdapter}
                    onChange={(e) => setDeployAdapter(e.target.value)}
                    placeholder="./checkpoints/job_xxx or user/lora-repo"
                    className="font-mono text-xs"
                  />
                </Field>

                <Field>
                  <FieldLabel htmlFor="serve-target">Target GPU</FieldLabel>
                  <Select value={deployTarget} onValueChange={setDeployTarget}>
                    <SelectTrigger id="serve-target" className="w-full">
                      <SelectValue placeholder="Any idle GPU" />
                    </SelectTrigger>
                    <SelectContent position="popper">
                      <SelectGroup>
                        <SelectItem value="any">Any Idle GPU</SelectItem>
                        <SelectItem value="colab">Google Colab</SelectItem>
                        <SelectItem value="kaggle">Kaggle</SelectItem>
                        <SelectItem value="lightning">Lightning AI</SelectItem>
                        {onlineWorkers.map((w) => (
                          <SelectItem key={w.id} value={`worker:${w.id}`}>
                            {w.name} ({w.status})
                          </SelectItem>
                        ))}
                      </SelectGroup>
                    </SelectContent>
                  </Select>
                </Field>
              </FieldGroup>
            </CardContent>
            <CardFooter className="border-t pt-4">
              <Button type="submit" disabled={deploying} className="w-full">
                <RocketIcon data-icon="inline-start" />
                {deploying ? "Deploying..." : "Serve Model on GPU"}
              </Button>
            </CardFooter>
          </form>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Sampling &amp; OpenAI API</CardTitle>
            <CardDescription>
              Any app can call <code>POST /api/v1/chat/completions</code> on this dashboard.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <FieldGroup>
              <Field>
                <FieldLabel htmlFor="sys-prompt">System Prompt</FieldLabel>
                <Textarea
                  id="sys-prompt"
                  rows={3}
                  value={systemPrompt}
                  onChange={(e) => setSystemPrompt(e.target.value)}
                />
              </Field>

              <Field>
                <div className="flex items-center justify-between">
                  <FieldLabel>Temperature</FieldLabel>
                  <span className="font-mono text-xs text-muted-foreground">
                    {temperature.toFixed(2)}
                  </span>
                </div>
                <Slider
                  value={[temperature]}
                  min={0}
                  max={1.5}
                  step={0.05}
                  onValueChange={(v) => setTemperature(v[0] ?? 0.7)}
                />
              </Field>

              <Field>
                <div className="flex items-center justify-between">
                  <FieldLabel>Max New Tokens</FieldLabel>
                  <span className="font-mono text-xs text-muted-foreground">{maxTokens}</span>
                </div>
                <Slider
                  value={[maxTokens]}
                  min={64}
                  max={2048}
                  step={64}
                  onValueChange={(v) => setMaxTokens(v[0] ?? 256)}
                />
              </Field>

              <Field>
                <div className="flex items-center justify-between">
                  <FieldLabel>OpenAI-Compatible cURL</FieldLabel>
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={() => {
                      void navigator.clipboard.writeText(curlExample)
                      setCopiedCurl(true)
                      toast.success("cURL copied")
                      setTimeout(() => setCopiedCurl(false), 1500)
                    }}
                  >
                    {copiedCurl ? (
                      <CheckIcon data-icon="inline-start" />
                    ) : (
                      <CopyIcon data-icon="inline-start" />
                    )}
                    Copy
                  </Button>
                </div>
                <FieldDescription className="rounded-lg border bg-muted/50 p-2 font-mono text-xs break-all whitespace-pre-wrap">
                  {curlExample}
                </FieldDescription>
              </Field>
            </FieldGroup>
          </CardContent>
        </Card>
      </div>

      {/* Right: Live Chat Console */}
      <Card className="flex min-h-[600px] flex-col lg:col-span-8">
        <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-3 border-b">
          <div className="flex flex-col gap-1">
            <CardTitle>Inference Playground</CardTitle>
            <CardDescription>
              Prompts route over HTTPS reverse-polling to the selected GPU worker.
            </CardDescription>
          </div>
          <div className="flex items-center gap-2">
            {servingWorkers.length > 0 ? (
              <>
                <Select value={activeWorker?.id ?? ""} onValueChange={setSelectedWorkerId}>
                  <SelectTrigger className="w-60">
                    <SelectValue placeholder="Active serving GPU" />
                  </SelectTrigger>
                  <SelectContent position="popper">
                    <SelectGroup>
                      {servingWorkers.map((w) => (
                        <SelectItem key={w.id} value={w.id}>
                          {w.name} · {w.loadedModel?.split("/").pop()}
                        </SelectItem>
                      ))}
                    </SelectGroup>
                  </SelectContent>
                </Select>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => void handleStopServing(activeWorker?.activeJobId ?? null)}
                >
                  <SquareIcon data-icon="inline-start" />
                  Stop
                </Button>
              </>
            ) : (
              <Badge variant="outline">No serving worker active</Badge>
            )}
          </div>
        </CardHeader>

        <CardContent className="flex flex-1 flex-col gap-4 pt-4">
          {servingWorkers.length === 0 ? (
            <Empty className="my-auto border">
              <EmptyHeader>
                <EmptyMedia variant="icon">
                  <BotIcon />
                </EmptyMedia>
                <EmptyTitle>No LLM currently loaded on a GPU</EmptyTitle>
                <EmptyDescription>
                  Click &ldquo;Serve Model on GPU&rdquo; on the left once a Colab, Kaggle, or simulated worker is online.
                </EmptyDescription>
              </EmptyHeader>
              {onlineWorkers.length === 0 ? (
                <EmptyContent>
                  <Button variant="outline" onClick={() => void spawnSimWorker("colab")}>
                    <PlayIcon data-icon="inline-start" />
                    Launch Sim T4 Worker
                  </Button>
                </EmptyContent>
              ) : null}
            </Empty>
          ) : (
            <>
              <Alert>
                <BotIcon />
                <AlertTitle>
                  Routed to {activeWorker?.name} ({activeWorker?.telemetry.gpuName})
                </AlertTitle>
                <AlertDescription className="font-mono text-xs">
                  Model: {activeWorker?.loadedModel} · VRAM:{" "}
                  {activeWorker?.telemetry.vramUsedMb}/{activeWorker?.telemetry.vramTotalMb} MB
                </AlertDescription>
              </Alert>

              <ScrollArea className="h-[400px] flex-1 rounded-lg border p-4">
                {turns.length === 0 ? (
                  <div className="flex h-full items-center justify-center text-sm text-muted-foreground">
                    Send a message below to test live inference on {activeWorker?.name}.
                  </div>
                ) : (
                  <div className="flex flex-col gap-4">
                    {turns.map((turn) => (
                      <div key={turn.id} className="flex flex-col gap-1.5">
                        <div className="flex items-center gap-2 text-xs font-medium text-muted-foreground">
                          {turn.role === "user" ? (
                            <UserIcon className="size-3.5" />
                          ) : (
                            <BotIcon className="size-3.5" />
                          )}
                          <span className="uppercase">{turn.role}</span>
                          {turn.meta ? (
                            <Badge variant="secondary" className="font-mono">
                              {turn.meta.tokensPerSec} tok/s · {turn.meta.latencyMs}ms ·{" "}
                              {turn.meta.totalTokens} tok
                            </Badge>
                          ) : null}
                        </div>
                        <div className="rounded-lg border bg-muted/30 px-3 py-2 text-sm whitespace-pre-wrap">
                          {turn.content}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </ScrollArea>
            </>
          )}
        </CardContent>

        <CardFooter className="border-t pt-4">
          <form onSubmit={handleSendMessage} className="w-full">
            <InputGroup>
              <InputGroupTextarea
                rows={2}
                value={promptInput}
                onChange={(e) => setPromptInput(e.target.value)}
                placeholder={
                  activeWorker
                    ? `Message ${activeWorker.loadedModel}...`
                    : "Deploy a model onto an online worker to start chatting"
                }
                disabled={!activeWorker || sending}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && !e.shiftKey) {
                    e.preventDefault()
                    void handleSendMessage(e)
                  }
                }}
              />
              <InputGroupAddon align="block-end" className="justify-end">
                <InputGroupButton
                  type="submit"
                  variant="default"
                  size="sm"
                  disabled={!activeWorker || sending || !promptInput.trim()}
                >
                  {sending ? (
                    <>
                      <Spinner data-icon="inline-start" />
                      Generating
                    </>
                  ) : (
                    <>
                      <SendIcon data-icon="inline-start" />
                      Send
                    </>
                  )}
                </InputGroupButton>
              </InputGroupAddon>
            </InputGroup>
          </form>
        </CardFooter>
      </Card>
    </div>
  )
}

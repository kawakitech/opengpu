"use client"

import * as React from "react"
import Link from "next/link"
import {
  ActivityIcon,
  CheckCircle2Icon,
  CheckIcon,
  ChevronDownIcon,
  CopyIcon,
  DownloadIcon,
  ExternalLinkIcon,
  FlameIcon,
  GlobeIcon,
  KeyRoundIcon,
  PlusIcon,
  SquareIcon,
  SquareTerminalIcon,
  Trash2Icon,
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
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "@/components/ui/collapsible"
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
  InputGroupInput,
} from "@/components/ui/input-group"
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import { Spinner } from "@/components/ui/spinner"
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table"
import { Textarea } from "@/components/ui/textarea"
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group"
import type { ProviderId } from "@/lib/types"

interface TunnelInfo {
  status: "stopped" | "starting" | "running" | "error"
  url: string | null
  mode: "cloudflared" | "ssh" | null
  error: string | null
  available?: {
    cloudflared: boolean
    ssh: boolean
  }
}

export function ProvisionClient({ initialProvider }: { initialProvider: ProviderId }) {
  const { data, refresh } = useMesh()
  const providers = data?.providers ?? []
  const tokens = data?.tokens ?? []
  const workers = data?.workers ?? []
  const savedUrl = data?.settings.controlPlaneUrl ?? "http://127.0.0.1:3000"

  const [selectedProvider, setSelectedProvider] = React.useState<ProviderId>(initialProvider)
  const [controlUrlDraft, setControlUrlDraft] = React.useState<string | null>(null)
  const [workerNameDraft, setWorkerNameDraft] = React.useState<string | null>(null)
  const [hfToken, setHfToken] = React.useState("")
  const [selectedTokenId, setSelectedTokenId] = React.useState<string>("")
  const [newTokenLabel, setNewTokenLabel] = React.useState("")
  const [copiedId, setCopiedId] = React.useState<string | null>(null)
  const [tunnel, setTunnel] = React.useState<TunnelInfo>({
    status: "stopped",
    url: null,
    mode: null,
    error: null,
  })
  const [tunnelBusy, setTunnelBusy] = React.useState(false)
  const [advancedOpen, setAdvancedOpen] = React.useState(false)

  React.useEffect(() => {
    fetch("/api/tunnel", { cache: "no-store" })
      .then((res) => (res.ok ? (res.json() as Promise<TunnelInfo>) : null))
      .then((info) => {
        if (info) setTunnel(info)
      })
      .catch(() => {})
  }, [])

  const controlUrl = controlUrlDraft ?? savedUrl
  const workerName = workerNameDraft ?? `${selectedProvider}-gpu-01`
  const activeProvider = providers.find((p) => p.id === selectedProvider)
  const activeToken = tokens.find((t) => t.id === selectedTokenId) ?? tokens[0]
  const isRemoteProvider = selectedProvider !== "local"
  const isLocalhostUrl =
    controlUrl.includes("127.0.0.1") || controlUrl.includes("localhost")

  const bootstrapParams = activeToken
    ? new URLSearchParams({
        provider: selectedProvider,
        token: activeToken.token,
        server: controlUrl,
        name: workerName,
        ...(hfToken.trim() ? { hfToken: hfToken.trim() } : {}),
      }).toString()
    : ""

  const oneCellSnippet = activeToken
    ? [
        "!pip install -q requests psutil transformers peft trl bitsandbytes datasets accelerate huggingface_hub sentencepiece",
        `!curl -sSL "${controlUrl.replace(/\/$/, "")}/api/worker/bootstrap?${bootstrapParams}" -o run_worker.py && python3 run_worker.py`,
      ].join("\n")
    : ""

  const cliCommand = activeToken
    ? `python worker/worker_agent.py --server "${controlUrl}" --token "${activeToken.token}" --provider ${selectedProvider} --name "${workerName}"`
    : ""

  const notebookDownloadHref = activeToken
    ? `/api/notebooks/${selectedProvider}?${bootstrapParams}`
    : "#"

  const matchingOnlineWorkers = workers.filter(
    (w) => w.status !== "offline" && w.provider === selectedProvider
  )

  function copyText(id: string, value: string, label: string) {
    void navigator.clipboard.writeText(value)
    setCopiedId(id)
    toast.success(`${label} copied`)
    setTimeout(() => setCopiedId((prev) => (prev === id ? null : prev)), 1500)
  }

  async function handleStartTunnel() {
    setTunnelBusy(true)
    try {
      const res = await fetch("/api/tunnel", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ mode: "auto" }),
      })
      const json = (await res.json()) as TunnelInfo & { error?: string }
      if (!res.ok || !json.url) {
        toast.error(json.error ?? "Could not start tunnel automatically")
        setTunnel((prev) => ({
          ...prev,
          status: "error",
          error: json.error ?? "Tunnel failed",
        }))
        return
      }
      setTunnel({
        status: "running",
        url: json.url,
        mode: json.mode,
        error: null,
        available: tunnel.available,
      })
      setControlUrlDraft(null)
      toast.success(`Public tunnel active: ${json.url}`)
      void refresh()
    } catch {
      toast.error("Failed to start public tunnel")
    } finally {
      setTunnelBusy(false)
    }
  }

  async function handleStopTunnel() {
    setTunnelBusy(true)
    try {
      await fetch("/api/tunnel", { method: "DELETE" })
      setTunnel((prev) => ({ ...prev, status: "stopped", url: null, mode: null }))
      toast.info("Tunnel stopped")
    } finally {
      setTunnelBusy(false)
    }
  }

  async function handleSaveControlUrl(e: React.FormEvent) {
    e.preventDefault()
    const res = await fetch("/api/state", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ controlPlaneUrl: controlUrl }),
    })
    if (res.ok) {
      setControlUrlDraft(null)
      toast.success("Control plane URL saved")
      void refresh()
    } else {
      toast.error("Failed to save URL")
    }
  }

  async function handleCreateToken(e: React.FormEvent) {
    e.preventDefault()
    const res = await fetch("/api/tokens", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        label: newTokenLabel || `${selectedProvider} worker`,
        provider: selectedProvider,
      }),
    })
    if (res.ok) {
      const json = (await res.json()) as { token: { id: string } }
      setSelectedTokenId(json.token.id)
      setNewTokenLabel("")
      toast.success("Pairing token created")
      void refresh()
    } else {
      toast.error("Failed to create token")
    }
  }

  async function handleDeleteToken(id: string) {
    const res = await fetch(`/api/tokens?id=${encodeURIComponent(id)}`, {
      method: "DELETE",
    })
    if (res.ok) {
      toast.success("Token revoked")
      void refresh()
    }
  }

  return (
    <div className="flex flex-col gap-6">
      {/* Step 1: Pick Provider */}
      <Card>
        <CardHeader>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <CardTitle>Step 1 — Pick Your Free GPU Platform</CardTitle>
              <CardDescription>
                Choose where your free GPU will run. Google Colab and Kaggle give 15–32 GB VRAM for free.
              </CardDescription>
            </div>
            {activeProvider ? (
              <Badge variant="secondary" className="font-mono">
                {activeProvider.gpuOptions.join(" / ")}
              </Badge>
            ) : null}
          </div>
        </CardHeader>
        <CardContent className="flex flex-col gap-3">
          <ToggleGroup
            type="single"
            variant="outline"
            value={selectedProvider}
            onValueChange={(val) => {
              if (val) {
                setSelectedProvider(val as ProviderId)
                setWorkerNameDraft(null)
              }
            }}
            className="flex flex-wrap justify-start"
          >
            <ToggleGroupItem value="colab">Google Colab</ToggleGroupItem>
            <ToggleGroupItem value="kaggle">Kaggle</ToggleGroupItem>
            <ToggleGroupItem value="lightning">Lightning AI</ToggleGroupItem>
            <ToggleGroupItem value="huggingface">HF Spaces</ToggleGroupItem>
            <ToggleGroupItem value="paperspace">Paperspace</ToggleGroupItem>
            <ToggleGroupItem value="local">Local / Custom</ToggleGroupItem>
          </ToggleGroup>
          {activeProvider ? (
            <p className="text-xs text-muted-foreground">{activeProvider.setupNotes}</p>
          ) : null}
        </CardContent>
      </Card>

      {/* Step 2: Public Tunnel (auto-handled in 1 click for remote providers) */}
      {isRemoteProvider ? (
        <Card>
          <CardHeader>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <CardTitle>Step 2 — Expose Dashboard to Cloud Notebook</CardTitle>
                <CardDescription>
                  Cloud GPUs need a public HTTPS link to reach your local dashboard. Start one with 1 click or paste a URL.
                </CardDescription>
              </div>
              <Badge variant={tunnel.status === "running" || !isLocalhostUrl ? "default" : "outline"}>
                <GlobeIcon data-icon="inline-start" />
                {tunnel.status === "running"
                  ? `Tunnel live (${tunnel.mode})`
                  : isLocalhostUrl
                    ? "Local only"
                    : "Custom HTTPS URL"}
              </Badge>
            </div>
          </CardHeader>
          <CardContent className="flex flex-col gap-4">
            <div className="flex flex-wrap items-center gap-2">
              {tunnel.status !== "running" ? (
                <Button onClick={() => void handleStartTunnel()} disabled={tunnelBusy}>
                  {tunnelBusy ? (
                    <>
                      <Spinner data-icon="inline-start" />
                      Starting Public Tunnel...
                    </>
                  ) : (
                    <>
                      <GlobeIcon data-icon="inline-start" />
                      Start 1-Click Public Tunnel
                    </>
                  )}
                </Button>
              ) : (
                <Button
                  variant="outline"
                  onClick={() => void handleStopTunnel()}
                  disabled={tunnelBusy}
                >
                  <SquareIcon data-icon="inline-start" />
                  Stop Tunnel
                </Button>
              )}
              {!tunnel.available?.cloudflared ? (
                <span className="text-xs text-muted-foreground">
                  Tip: for the fastest tunnel, install Cloudflare Tunnel once with{" "}
                  <code>winget install Cloudflare.cloudflared</code>
                </span>
              ) : null}
            </div>

            {tunnel.error ? (
              <Alert variant="destructive">
                <AlertTitle>Tunnel could not start automatically</AlertTitle>
                <AlertDescription className="text-xs">{tunnel.error}</AlertDescription>
              </Alert>
            ) : null}

            <form onSubmit={handleSaveControlUrl}>
              <Field>
                <FieldLabel htmlFor="control-url">Dashboard Public URL</FieldLabel>
                <InputGroup>
                  <InputGroupInput
                    id="control-url"
                    value={controlUrl}
                    onChange={(e) => setControlUrlDraft(e.target.value)}
                    placeholder="https://xxxx.trycloudflare.com"
                  />
                  <InputGroupAddon align="inline-end">
                    <InputGroupButton type="submit" variant="secondary">
                      Save URL
                    </InputGroupButton>
                  </InputGroupAddon>
                </InputGroup>
                {isLocalhostUrl ? (
                  <FieldDescription>
                    Click &ldquo;Start 1-Click Public Tunnel&rdquo; above before copying the notebook code below.
                  </FieldDescription>
                ) : null}
              </Field>
            </form>
          </CardContent>
        </Card>
      ) : null}

      {/* Step 3: Copy 1-Cell Code & Open Provider */}
      <Card>
        <CardHeader>
          <CardTitle>
            {isRemoteProvider ? "Step 3 — Paste 1 Cell & Run" : "Step 2 — Run Worker Locally"}
          </CardTitle>
          <CardDescription>
            {isRemoteProvider
              ? "Open a new notebook, turn on GPU acceleration, paste this single cell, and run it."
              : "Run this command in your terminal (add --simulate if you have no CUDA GPU)."}
          </CardDescription>
        </CardHeader>
        <CardContent className="flex flex-col gap-4">
          {isRemoteProvider ? (
            <Field>
              <FieldLabel htmlFor="one-cell-code">1-Cell Notebook Code</FieldLabel>
              <Textarea
                id="one-cell-code"
                readOnly
                rows={4}
                value={oneCellSnippet}
                className="font-mono text-xs"
              />
            </Field>
          ) : (
            <Field>
              <FieldLabel>Local Terminal Command</FieldLabel>
              <InputGroup>
                <InputGroupInput readOnly value={cliCommand} className="font-mono text-xs" />
                <InputGroupAddon align="inline-end">
                  <InputGroupButton
                    size="icon-xs"
                    onClick={() => copyText("cli", cliCommand, "CLI command")}
                    aria-label="Copy CLI command"
                  >
                    {copiedId === "cli" ? <CheckIcon /> : <CopyIcon />}
                  </InputGroupButton>
                </InputGroupAddon>
              </InputGroup>
            </Field>
          )}
        </CardContent>
        <CardFooter className="flex flex-wrap items-center justify-between gap-2 border-t pt-4">
          <div className="flex flex-wrap gap-2">
            {isRemoteProvider ? (
              <Button
                onClick={() => copyText("cell", oneCellSnippet, "1-cell notebook code")}
                disabled={!activeToken}
              >
                {copiedId === "cell" ? (
                  <CheckIcon data-icon="inline-start" />
                ) : (
                  <CopyIcon data-icon="inline-start" />
                )}
                Copy 1-Cell Code
              </Button>
            ) : (
              <Button
                onClick={() => copyText("cli-btn", cliCommand, "CLI command")}
                disabled={!activeToken}
              >
                <CopyIcon data-icon="inline-start" />
                Copy Command
              </Button>
            )}

            {activeProvider && activeProvider.id !== "local" ? (
              <Button variant="outline" asChild>
                <a href={activeProvider.launchUrl} target="_blank" rel="noreferrer">
                  Open {activeProvider.shortName}
                  <ExternalLinkIcon data-icon="inline-end" />
                </a>
              </Button>
            ) : null}

            {activeToken ? (
              <Button variant="ghost" asChild>
                <a
                  href={notebookDownloadHref}
                  download={`gpu-mesh-${selectedProvider}.ipynb`}
                  onClick={() => toast.success(`Downloading gpu-mesh-${selectedProvider}.ipynb`)}
                >
                  <DownloadIcon data-icon="inline-start" />
                  Download .ipynb
                </a>
              </Button>
            ) : null}
          </div>
        </CardFooter>
      </Card>

      {/* Live Connection Status */}
      <Card>
        <CardHeader>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              {matchingOnlineWorkers.length > 0 ? (
                <CheckCircle2Icon className="size-4 text-primary" />
              ) : (
                <ActivityIcon className="size-4 text-muted-foreground" />
              )}
              <CardTitle>
                {matchingOnlineWorkers.length > 0
                  ? `${matchingOnlineWorkers.length} ${activeProvider?.shortName ?? selectedProvider} GPU Connected`
                  : `Waiting for ${activeProvider?.shortName ?? selectedProvider} GPU to connect...`}
              </CardTitle>
            </div>
            <Badge variant={matchingOnlineWorkers.length > 0 ? "default" : "secondary"}>
              {matchingOnlineWorkers.length > 0 ? "Ready for jobs" : "Listening"}
            </Badge>
          </div>
          <CardDescription>
            {matchingOnlineWorkers.length > 0
              ? matchingOnlineWorkers
                  .map((w) => `${w.name} (${w.telemetry.gpuName}, ${w.telemetry.vramTotalMb} MB)`)
                  .join(" · ")
              : "As soon as your notebook cell starts running, the GPU appears here automatically."}
          </CardDescription>
        </CardHeader>
        {matchingOnlineWorkers.length > 0 ? (
          <CardFooter className="flex flex-wrap gap-2 border-t pt-4">
            <Button asChild>
              <Link href="/fine-tune">
                <FlameIcon data-icon="inline-start" />
                Start Fine-Tuning
              </Link>
            </Button>
            <Button variant="outline" asChild>
              <Link href="/playground">
                <SquareTerminalIcon data-icon="inline-start" />
                Run / Chat with LLM
              </Link>
            </Button>
          </CardFooter>
        ) : null}
      </Card>

      {/* Collapsible Advanced Options */}
      <Collapsible open={advancedOpen} onOpenChange={setAdvancedOpen}>
        <Card>
          <CardHeader>
            <CollapsibleTrigger asChild>
              <Button variant="ghost" className="flex w-full justify-between px-0">
                <span className="flex items-center gap-2 text-sm font-medium">
                  <KeyRoundIcon />
                  Advanced: Worker Name, Hugging Face Token &amp; Pairing Tokens
                </span>
                <ChevronDownIcon />
              </Button>
            </CollapsibleTrigger>
          </CardHeader>
          <CollapsibleContent>
            <CardContent className="flex flex-col gap-6 border-t pt-4">
              <FieldGroup>
                <div className="grid gap-4 sm:grid-cols-2">
                  <Field>
                    <FieldLabel htmlFor="worker-name">Worker Name</FieldLabel>
                    <Input
                      id="worker-name"
                      value={workerName}
                      onChange={(e) => setWorkerNameDraft(e.target.value)}
                      placeholder="colab-gpu-01"
                    />
                  </Field>

                  <Field>
                    <FieldLabel htmlFor="pairing-token">Pairing Token</FieldLabel>
                    <Select value={activeToken?.id ?? ""} onValueChange={setSelectedTokenId}>
                      <SelectTrigger id="pairing-token" className="w-full">
                        <SelectValue placeholder="Select a pairing token" />
                      </SelectTrigger>
                      <SelectContent position="popper">
                        <SelectGroup>
                          {tokens.map((t) => (
                            <SelectItem key={t.id} value={t.id}>
                              {t.label} ({t.token.slice(0, 8)}...)
                            </SelectItem>
                          ))}
                        </SelectGroup>
                      </SelectContent>
                    </Select>
                  </Field>
                </div>

                <Field>
                  <FieldLabel htmlFor="hf-token">Hugging Face Token (Optional)</FieldLabel>
                  <Input
                    id="hf-token"
                    type="password"
                    value={hfToken}
                    onChange={(e) => setHfToken(e.target.value)}
                    placeholder="hf_... (needed only for gated models or Hub push)"
                  />
                </Field>
              </FieldGroup>

              <div className="flex flex-col gap-3">
                <form onSubmit={handleCreateToken} className="flex gap-2">
                  <Input
                    value={newTokenLabel}
                    onChange={(e) => setNewTokenLabel(e.target.value)}
                    placeholder="New token label (e.g. kaggle-p100)"
                  />
                  <Button type="submit" variant="secondary">
                    <PlusIcon data-icon="inline-start" />
                    Create Token
                  </Button>
                </form>

                <div className="overflow-x-auto">
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead>Label</TableHead>
                        <TableHead>Token</TableHead>
                        <TableHead className="text-right">Actions</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {tokens.map((t) => (
                        <TableRow key={t.id}>
                          <TableCell className="text-xs font-medium">{t.label}</TableCell>
                          <TableCell className="font-mono text-xs text-muted-foreground">
                            {t.token.slice(0, 10)}...
                          </TableCell>
                          <TableCell className="text-right">
                            <div className="flex justify-end gap-1">
                              <Button
                                variant="ghost"
                                size="icon"
                                onClick={() => copyText(t.id, t.token, "Token")}
                                aria-label={`Copy ${t.label}`}
                              >
                                {copiedId === t.id ? <CheckIcon /> : <CopyIcon />}
                              </Button>
                              <Button
                                variant="ghost"
                                size="icon"
                                disabled={tokens.length <= 1}
                                onClick={() => void handleDeleteToken(t.id)}
                                aria-label={`Revoke ${t.label}`}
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
              </div>
            </CardContent>
          </CollapsibleContent>
        </Card>
      </Collapsible>
    </div>
  )
}

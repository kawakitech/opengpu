"use client"

import * as React from "react"
import Link from "next/link"
import {
  ActivityIcon,
  ClockIcon,
  CpuIcon,
  ExternalLinkIcon,
  FlameIcon,
  HardDriveIcon,
  PlayIcon,
  PlugZapIcon,
  ServerIcon,
  Trash2Icon,
} from "lucide-react"
import { toast } from "sonner"

import { useMesh } from "@/components/mesh-provider"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import {
  Card,
  CardContent,
  CardDescription,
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
import { Progress } from "@/components/ui/progress"
import { Skeleton } from "@/components/ui/skeleton"
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table"
import type { WorkerStatus } from "@/lib/types"

function formatDuration(totalSec: number): string {
  const s = Math.max(0, Math.floor(totalSec))
  const h = Math.floor(s / 3600)
  const m = Math.floor((s % 3600) / 60)
  const rem = s % 60
  return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}:${String(rem).padStart(2, "0")}`
}

function statusBadgeVariant(status: WorkerStatus) {
  switch (status) {
    case "training":
    case "serving":
      return "default" as const
    case "idle":
      return "secondary" as const
    case "offline":
      return "outline" as const
  }
}

export default function FleetPage() {
  const { data, loading, refresh, spawnSimWorker } = useMesh()

  const workers = data?.workers ?? []
  const providers = data?.providers ?? []
  const jobs = data?.jobs ?? []

  const onlineWorkers = workers.filter((w) => w.status !== "offline")
  const totalVramMb = onlineWorkers.reduce((s, w) => s + (w.telemetry.vramTotalMb || 0), 0)
  const usedVramMb = onlineWorkers.reduce((s, w) => s + (w.telemetry.vramUsedMb || 0), 0)
  const vramPct = totalVramMb > 0 ? Math.round((usedVramMb / totalVramMb) * 100) : 0

  const kaggle = providers.find((p) => p.id === "kaggle")
  const kaggleLeftHrs = kaggle?.weeklyQuotaHours
    ? Math.max(0, kaggle.weeklyQuotaHours - kaggle.usedWeeklyHours)
    : 30

  const runningJobs = jobs.filter((j) => j.status === "running").length
  const completedJobs = jobs.filter((j) => j.status === "completed").length

  async function handleRemoveWorker(id: string) {
    const res = await fetch(`/api/workers/${id}`, { method: "DELETE" })
    if (res.ok) {
      toast.success("Worker removed from fleet")
      void refresh()
    } else {
      toast.error("Failed to remove worker")
    }
  }

  async function handleResetQuota(providerId: string) {
    const res = await fetch("/api/state", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        providerUsage: { providerId, usedWeeklyHours: 0 },
      }),
    })
    if (res.ok) {
      toast.success("Weekly usage counter reset")
      void refresh()
    }
  }

  if (loading && !data) {
    return (
      <div className="flex flex-col gap-6">
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {Array.from({ length: 4 }).map((_, i) => (
            <Skeleton key={i} className="h-28 w-full rounded-xl" />
          ))}
        </div>
        <Skeleton className="h-64 w-full rounded-xl" />
      </div>
    )
  }

  return (
    <div className="flex flex-col gap-6">
      {/* KPI Summary */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Card>
          <CardHeader className="pb-2">
            <CardDescription className="flex items-center justify-between">
              <span>Connected GPUs</span>
              <ServerIcon className="size-4 text-muted-foreground" />
            </CardDescription>
            <CardTitle className="font-mono text-2xl tabular-nums">
              {onlineWorkers.length}
              <span className="ml-2 text-xs font-normal text-muted-foreground">
                / {workers.length} registered
              </span>
            </CardTitle>
          </CardHeader>
          <CardContent className="text-xs text-muted-foreground">
            {onlineWorkers.filter((w) => w.status === "idle").length} idle ·{" "}
            {onlineWorkers.filter((w) => w.status === "training").length} training ·{" "}
            {onlineWorkers.filter((w) => w.status === "serving").length} serving
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-2">
            <CardDescription className="flex items-center justify-between">
              <span>Cluster VRAM</span>
              <HardDriveIcon className="size-4 text-muted-foreground" />
            </CardDescription>
            <CardTitle className="font-mono text-2xl tabular-nums">
              {(totalVramMb / 1024).toFixed(1)} GB
            </CardTitle>
          </CardHeader>
          <CardContent className="flex flex-col gap-1.5">
            <Progress value={vramPct} />
            <span className="font-mono text-xs text-muted-foreground">
              {usedVramMb} / {totalVramMb} MB allocated ({vramPct}%)
            </span>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-2">
            <CardDescription className="flex items-center justify-between">
              <span>Kaggle Weekly Headroom</span>
              <ClockIcon className="size-4 text-muted-foreground" />
            </CardDescription>
            <CardTitle className="font-mono text-2xl tabular-nums">
              {kaggleLeftHrs.toFixed(1)} hrs
            </CardTitle>
          </CardHeader>
          <CardContent className="text-xs text-muted-foreground">
            Out of {kaggle?.weeklyQuotaHours ?? 30} hr/week free P100 / 2×T4 pool
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-2">
            <CardDescription className="flex items-center justify-between">
              <span>Workload Queue</span>
              <FlameIcon className="size-4 text-muted-foreground" />
            </CardDescription>
            <CardTitle className="font-mono text-2xl tabular-nums">
              {runningJobs} active
            </CardTitle>
          </CardHeader>
          <CardContent className="text-xs text-muted-foreground">
            {jobs.filter((j) => j.status === "queued").length} queued · {completedJobs} completed
          </CardContent>
        </Card>
      </div>

      {/* Live Worker Fleet */}
      <Card>
        <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-4">
          <div className="flex flex-col gap-1">
            <CardTitle>Active GPU Workers</CardTitle>
            <CardDescription>
              Remote Colab, Kaggle, Lightning, and local nodes heartbeating into this control plane.
            </CardDescription>
          </div>
          <div className="flex items-center gap-2">
            <Button variant="outline" size="sm" asChild>
              <Link href="/provision">
                <PlugZapIcon data-icon="inline-start" />
                Connect Notebook
              </Link>
            </Button>
            <Button size="sm" asChild>
              <Link href="/fine-tune">
                <FlameIcon data-icon="inline-start" />
                New Job
              </Link>
            </Button>
          </div>
        </CardHeader>
        <CardContent>
          {workers.length === 0 ? (
            <Empty className="border">
              <EmptyHeader>
                <EmptyMedia variant="icon">
                  <CpuIcon />
                </EmptyMedia>
                <EmptyTitle>No GPU workers connected yet</EmptyTitle>
                <EmptyDescription>
                  Download a pre-configured Colab or Kaggle notebook from Connect GPUs, or launch a local simulated T4 worker to test fine-tuning and inference.
                </EmptyDescription>
              </EmptyHeader>
              <EmptyContent>
                <div className="flex flex-wrap items-center justify-center gap-2">
                  <Button asChild>
                    <Link href="/provision">
                      <PlugZapIcon data-icon="inline-start" />
                      Generate Colab / Kaggle Notebook
                    </Link>
                  </Button>
                  <Button variant="outline" onClick={() => void spawnSimWorker("colab")}>
                    <PlayIcon data-icon="inline-start" />
                    Launch Sim T4 Worker
                  </Button>
                </div>
              </EmptyContent>
            </Empty>
          ) : (
            <div className="overflow-x-auto">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Worker</TableHead>
                    <TableHead>Provider</TableHead>
                    <TableHead>Status</TableHead>
                    <TableHead>GPU &amp; VRAM</TableHead>
                    <TableHead>Util / Temp</TableHead>
                    <TableHead>Session Left</TableHead>
                    <TableHead>Workload</TableHead>
                    <TableHead className="text-right">Action</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {workers.map((w) => {
                    const vramUsedPct =
                      w.telemetry.vramTotalMb > 0
                        ? Math.round((w.telemetry.vramUsedMb / w.telemetry.vramTotalMb) * 100)
                        : 0
                    return (
                      <TableRow key={w.id}>
                        <TableCell>
                          <div className="flex flex-col">
                            <span className="font-medium">{w.name}</span>
                            <span className="font-mono text-xs text-muted-foreground">
                              {w.id}
                            </span>
                          </div>
                        </TableCell>
                        <TableCell>
                          <Badge variant="outline" className="uppercase">
                            {w.provider}
                          </Badge>
                        </TableCell>
                        <TableCell>
                          <Badge variant={statusBadgeVariant(w.status)}>
                            <ActivityIcon data-icon="inline-start" />
                            {w.status}
                          </Badge>
                        </TableCell>
                        <TableCell>
                          <div className="flex min-w-40 flex-col gap-1">
                            <span className="text-xs font-medium">
                              {w.telemetry.gpuCount > 1 ? `${w.telemetry.gpuCount}× ` : ""}
                              {w.telemetry.gpuName}
                            </span>
                            <Progress value={vramUsedPct} />
                            <span className="font-mono text-xs text-muted-foreground">
                              {w.telemetry.vramUsedMb} / {w.telemetry.vramTotalMb} MB
                            </span>
                          </div>
                        </TableCell>
                        <TableCell className="font-mono text-xs tabular-nums">
                          {w.telemetry.gpuUtilPct}% · {w.telemetry.temperatureC}°C
                        </TableCell>
                        <TableCell className="font-mono text-xs tabular-nums">
                          {formatDuration(w.sessionRemainingSec)}
                        </TableCell>
                        <TableCell className="max-w-44 truncate font-mono text-xs">
                          {w.loadedModel ?? w.activeJobId ?? "—"}
                        </TableCell>
                        <TableCell className="text-right">
                          <Button
                            variant="ghost"
                            size="icon"
                            onClick={() => void handleRemoveWorker(w.id)}
                            aria-label={`Remove ${w.name}`}
                          >
                            <Trash2Icon />
                          </Button>
                        </TableCell>
                      </TableRow>
                    )
                  })}
                </TableBody>
              </Table>
            </div>
          )}
        </CardContent>
      </Card>

      {/* Free Provider Pool & Quotas */}
      <Card>
        <CardHeader>
          <CardTitle>Free GPU Provider Pool &amp; Quotas</CardTitle>
          <CardDescription>
            Standard free-tier specifications, session limits, and tracked weekly usage across providers.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <div className="overflow-x-auto">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Provider</TableHead>
                  <TableHead>Free GPU Tiers</TableHead>
                  <TableHead>Session Cap</TableHead>
                  <TableHead>Tracked Weekly Usage</TableHead>
                  <TableHead className="text-right">Quick Actions</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {providers.map((p) => {
                  const pct = p.weeklyQuotaHours
                    ? Math.min(100, Math.round((p.usedWeeklyHours / p.weeklyQuotaHours) * 100))
                    : 0
                  const onlineCount = onlineWorkers.filter((w) => w.provider === p.id).length
                  return (
                    <TableRow key={p.id}>
                      <TableCell>
                        <div className="flex flex-col gap-0.5">
                          <div className="flex items-center gap-2">
                            <span className="font-medium">{p.name}</span>
                            {onlineCount > 0 ? (
                              <Badge variant="default">{onlineCount} live</Badge>
                            ) : null}
                          </div>
                          <span className="text-xs text-muted-foreground">{p.resetSchedule}</span>
                        </div>
                      </TableCell>
                      <TableCell className="text-xs">
                        {p.gpuOptions.join(", ")}
                      </TableCell>
                      <TableCell className="font-mono text-xs tabular-nums">
                        {Math.round(p.sessionLimitMin / 60)}h / run
                      </TableCell>
                      <TableCell>
                        {p.weeklyQuotaHours ? (
                          <div className="flex min-w-36 flex-col gap-1">
                            <Progress value={pct} />
                            <div className="flex items-center justify-between font-mono text-xs text-muted-foreground">
                              <span>
                                {p.usedWeeklyHours.toFixed(2)} / {p.weeklyQuotaHours}h
                              </span>
                              {p.usedWeeklyHours > 0 ? (
                                <button
                                  type="button"
                                  onClick={() => void handleResetQuota(p.id)}
                                  className="underline hover:text-foreground"
                                >
                                  reset
                                </button>
                              ) : null}
                            </div>
                          </div>
                        ) : (
                          <span className="font-mono text-xs text-muted-foreground">
                            {p.usedWeeklyHours.toFixed(2)}h logged (rolling)
                          </span>
                        )}
                      </TableCell>
                      <TableCell className="text-right">
                        <div className="flex justify-end gap-2">
                          <Button variant="outline" size="sm" asChild>
                            <Link href={`/provision?provider=${p.id}`}>Notebook</Link>
                          </Button>
                          {p.id !== "local" ? (
                            <Button variant="ghost" size="icon" asChild aria-label={`Open ${p.name}`}>
                              <a href={p.launchUrl} target="_blank" rel="noreferrer">
                                <ExternalLinkIcon />
                              </a>
                            </Button>
                          ) : null}
                        </div>
                      </TableCell>
                    </TableRow>
                  )
                })}
              </TableBody>
            </Table>
          </div>
        </CardContent>
      </Card>
    </div>
  )
}

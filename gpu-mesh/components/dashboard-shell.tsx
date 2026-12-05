"use client"

import * as React from "react"
import Link from "next/link"
import { usePathname } from "next/navigation"
import { useTheme } from "next-themes"
import {
  ActivityIcon,
  CpuIcon,
  ExternalLinkIcon,
  FlameIcon,
  MoonIcon,
  PlayIcon,
  PlugZapIcon,
  RefreshCwIcon,
  ServerIcon,
  SquareIcon,
  SquareTerminalIcon,
  SunIcon,
} from "lucide-react"

import { useMesh } from "@/components/mesh-provider"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Separator } from "@/components/ui/separator"
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarGroupContent,
  SidebarGroupLabel,
  SidebarHeader,
  SidebarInset,
  SidebarMenu,
  SidebarMenuBadge,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarProvider,
  SidebarTrigger,
} from "@/components/ui/sidebar"

const NAV_ITEMS = [
  { href: "/", label: "Fleet & Quotas", icon: ServerIcon },
  { href: "/provision", label: "Connect GPUs", icon: PlugZapIcon },
  { href: "/fine-tune", label: "Fine-Tune Studio", icon: FlameIcon },
  { href: "/playground", label: "LLM Playground", icon: SquareTerminalIcon },
]

const PAGE_TITLES: Record<string, string> = {
  "/": "GPU Fleet & Free-Tier Quotas",
  "/provision": "Connect Colab, Kaggle & Remote GPUs",
  "/fine-tune": "QLoRA / LoRA Fine-Tuning Studio",
  "/playground": "LLM Inference & OpenAI Proxy",
}

const emptySubscribe = () => () => {}

export function DashboardShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname()
  const { resolvedTheme, setTheme } = useTheme()
  const { data, refresh, spawnSimWorker, stopSimWorkers } = useMesh()
  const mounted = React.useSyncExternalStore(
    emptySubscribe,
    () => true,
    () => false
  )

  const workers = data?.workers ?? []
  const jobs = data?.jobs ?? []
  const onlineWorkers = workers.filter((w) => w.status !== "offline")
  const servingWorkers = workers.filter((w) => w.status === "serving")
  const activeJobs = jobs.filter((j) => j.status === "running" || j.status === "queued")
  const totalVramGb = Math.round(
    onlineWorkers.reduce((acc, w) => acc + (w.telemetry.vramTotalMb || 0), 0) / 1024
  )

  return (
    <SidebarProvider>
      <Sidebar collapsible="icon">
        <SidebarHeader>
          <SidebarMenu>
            <SidebarMenuItem>
              <SidebarMenuButton size="lg" asChild>
                <Link href="/">
                  <div className="flex size-8 items-center justify-center rounded-lg bg-primary text-primary-foreground">
                    <CpuIcon />
                  </div>
                  <div className="flex flex-col gap-0.5 leading-none">
                    <span className="font-semibold tracking-tight">OpenGPU</span>
                    <span className="text-xs text-muted-foreground">
                      Free GPU LLM Control
                    </span>
                  </div>
                </Link>
              </SidebarMenuButton>
            </SidebarMenuItem>
          </SidebarMenu>
        </SidebarHeader>

        <SidebarContent>
          <SidebarGroup>
            <SidebarGroupLabel>Operations</SidebarGroupLabel>
            <SidebarGroupContent>
              <SidebarMenu>
                {NAV_ITEMS.map((item) => {
                  const Icon = item.icon
                  const isActive = pathname === item.href
                  return (
                    <SidebarMenuItem key={item.href}>
                      <SidebarMenuButton asChild isActive={isActive} tooltip={item.label}>
                        <Link href={item.href}>
                          <Icon />
                          <span>{item.label}</span>
                        </Link>
                      </SidebarMenuButton>
                      {item.href === "/" && onlineWorkers.length > 0 ? (
                        <SidebarMenuBadge>{onlineWorkers.length}</SidebarMenuBadge>
                      ) : null}
                      {item.href === "/fine-tune" && activeJobs.length > 0 ? (
                        <SidebarMenuBadge>{activeJobs.length}</SidebarMenuBadge>
                      ) : null}
                      {item.href === "/playground" && servingWorkers.length > 0 ? (
                        <SidebarMenuBadge>{servingWorkers.length}</SidebarMenuBadge>
                      ) : null}
                    </SidebarMenuItem>
                  )
                })}
              </SidebarMenu>
            </SidebarGroupContent>
          </SidebarGroup>
        </SidebarContent>

        <SidebarFooter>
          <SidebarMenu>
            <SidebarMenuItem>
              <SidebarMenuButton asChild tooltip="GitHub Repository">
                <a
                  href="https://github.com/kawakitech/opengpu"
                  target="_blank"
                  rel="noreferrer"
                >
                  <ExternalLinkIcon />
                  <span>kawakitech/opengpu</span>
                </a>
              </SidebarMenuButton>
            </SidebarMenuItem>
            <SidebarMenuItem>
              <SidebarMenuButton
                onClick={() => setTheme(resolvedTheme === "dark" ? "light" : "dark")}
                tooltip="Toggle theme (d)"
              >
                {mounted && resolvedTheme === "dark" ? <SunIcon /> : <MoonIcon />}
                <span>{mounted && resolvedTheme === "dark" ? "Light Mode" : "Dark Mode"}</span>
              </SidebarMenuButton>
            </SidebarMenuItem>
          </SidebarMenu>
        </SidebarFooter>
      </Sidebar>

      <SidebarInset>
        <header className="sticky top-0 z-10 flex h-14 shrink-0 items-center justify-between gap-3 border-b bg-background/95 px-4 backdrop-blur-sm">
          <div className="flex min-w-0 items-center gap-2">
            <SidebarTrigger />
            <Separator orientation="vertical" className="h-4" />
            <h1 className="truncate text-sm font-semibold tracking-tight">
              {PAGE_TITLES[pathname] ?? "GPU Mesh"}
            </h1>
          </div>

          <div className="flex items-center gap-2">
            <div className="hidden items-center gap-2 md:flex">
              <Badge variant={onlineWorkers.length > 0 ? "default" : "secondary"}>
                <ActivityIcon data-icon="inline-start" />
                {onlineWorkers.length} GPUs Online
              </Badge>
              <Badge variant="outline" className="font-mono">
                {totalVramGb} GB VRAM
              </Badge>
              <Badge variant="outline" className="font-mono">
                {activeJobs.length} Active Jobs
              </Badge>
            </div>

            <Button variant="default" size="sm" asChild>
              <Link href="/provision">
                <PlugZapIcon data-icon="inline-start" />
                <span className="hidden sm:inline">Add GPU</span>
              </Link>
            </Button>

            <Button
              variant="outline"
              size="sm"
              onClick={() => void spawnSimWorker("colab")}
              title="Spawn a local simulated Colab T4 worker to test pipelines"
            >
              <PlayIcon data-icon="inline-start" />
              <span className="hidden sm:inline">Sim T4</span>
            </Button>

            {onlineWorkers.some((w) => w.telemetry.platform.includes("simulated")) ? (
              <Button
                variant="outline"
                size="sm"
                onClick={() => void stopSimWorkers()}
                title="Stop local simulated workers"
              >
                <SquareIcon data-icon="inline-start" />
                <span className="hidden sm:inline">Stop Sim</span>
              </Button>
            ) : null}

            <Button
              variant="ghost"
              size="icon"
              onClick={() => void refresh()}
              aria-label="Refresh cluster state"
            >
              <RefreshCwIcon />
            </Button>
          </div>
        </header>

        <main className="flex flex-1 flex-col gap-6 p-4 md:p-6">{children}</main>
      </SidebarInset>
    </SidebarProvider>
  )
}

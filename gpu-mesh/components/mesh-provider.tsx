"use client"

import * as React from "react"
import { toast } from "sonner"

import type { ModelPreset } from "@/lib/providers"
import type {
  GpuJob,
  MeshSettings,
  PairingToken,
  ProviderProfile,
  WorkerNode,
} from "@/lib/types"

export interface MeshStatePayload {
  providers: ProviderProfile[]
  workers: WorkerNode[]
  jobs: GpuJob[]
  tokens: PairingToken[]
  settings: MeshSettings
  presets: {
    models: ModelPreset[]
    datasets: { id: string; label: string; format: string }[]
  }
}

interface MeshContextValue {
  data: MeshStatePayload | null
  loading: boolean
  refresh: () => Promise<void>
  spawnSimWorker: (provider?: string) => Promise<void>
  stopSimWorkers: () => Promise<void>
}

const MeshContext = React.createContext<MeshContextValue | null>(null)

export function MeshProvider({ children }: { children: React.ReactNode }) {
  const [data, setData] = React.useState<MeshStatePayload | null>(null)
  const [loading, setLoading] = React.useState(true)

  const refresh = React.useCallback(async () => {
    try {
      const res = await fetch("/api/state", { cache: "no-store" })
      if (!res.ok) return
      const json = (await res.json()) as MeshStatePayload
      setData(json)
    } catch {
      // Ignore transient network hiccups during polling
    } finally {
      setLoading(false)
    }
  }, [])

  React.useEffect(() => {
    let active = true
    const poll = () => {
      fetch("/api/state", { cache: "no-store" })
        .then((res) => (res.ok ? (res.json() as Promise<MeshStatePayload>) : null))
        .then((json) => {
          if (active && json) setData(json)
        })
        .catch(() => {})
        .finally(() => {
          if (active) setLoading(false)
        })
    }
    poll()
    const timer = setInterval(poll, 2000)
    return () => {
      active = false
      clearInterval(timer)
    }
  }, [])

  const spawnSimWorker = React.useCallback(
    async (provider = "colab") => {
      try {
        const res = await fetch("/api/workers/simulate", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            provider,
            name: `${provider}-sim-${Math.floor(100 + Math.random() * 899)}`,
          }),
        })
        if (!res.ok) {
          const err = (await res.json()) as { error?: string }
          toast.error(err.error ?? "Failed to start simulated worker")
          return
        }
        const info = (await res.json()) as { name: string; simGpu: string }
        toast.success(`Started ${info.name} (${info.simGpu})`)
        setTimeout(() => void refresh(), 700)
      } catch {
        toast.error("Could not launch simulated Python worker")
      }
    },
    [refresh]
  )

  const stopSimWorkers = React.useCallback(async () => {
    try {
      const res = await fetch("/api/workers/simulate", { method: "DELETE" })
      if (res.ok) {
        toast.info("Stopped local simulated workers")
        void refresh()
      }
    } catch {
      toast.error("Failed to stop simulated workers")
    }
  }, [refresh])

  return (
    <MeshContext.Provider
      value={{ data, loading, refresh, spawnSimWorker, stopSimWorkers }}
    >
      {children}
    </MeshContext.Provider>
  )
}

export function useMesh() {
  const ctx = React.useContext(MeshContext)
  if (!ctx) {
    throw new Error("useMesh must be used inside MeshProvider")
  }
  return ctx
}

import type { Metadata } from "next"
import { Geist, Geist_Mono } from "next/font/google"

import "./globals.css"
import { DashboardShell } from "@/components/dashboard-shell"
import { MeshProvider } from "@/components/mesh-provider"
import { ThemeProvider } from "@/components/theme-provider"
import { Toaster } from "@/components/ui/sonner"
import { TooltipProvider } from "@/components/ui/tooltip"
import { cn } from "@/lib/utils"

const geist = Geist({ subsets: ["latin"], variable: "--font-sans" })

const fontMono = Geist_Mono({
  subsets: ["latin"],
  variable: "--font-mono",
})

export const metadata: Metadata = {
  title: "GPU Mesh — Free GPU LLM Orchestration",
  description:
    "Control plane dashboard to run QLoRA fine-tuning and LLM inference across Google Colab, Kaggle, Lightning AI, and local GPUs.",
}

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode
}>) {
  return (
    <html
      lang="en"
      suppressHydrationWarning
      className={cn("antialiased", fontMono.variable, "font-sans", geist.variable)}
    >
      <body>
        <ThemeProvider>
          <TooltipProvider>
            <MeshProvider>
              <DashboardShell>{children}</DashboardShell>
              <Toaster />
            </MeshProvider>
          </TooltipProvider>
        </ThemeProvider>
      </body>
    </html>
  )
}

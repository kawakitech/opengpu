import { ImageResponse } from "next/og"

export const size = { width: 1200, height: 630 }
export const contentType = "image/png"

export default function OpenGraphImage() {
  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          flexDirection: "column",
          justifyContent: "space-between",
          backgroundColor: "#0b0d11",
          color: "#f4f4f5",
          padding: "64px 72px",
          fontFamily: "sans-serif",
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: "16px" }}>
          <div
            style={{
              width: "22px",
              height: "22px",
              borderRadius: "6px",
              backgroundColor: "#22c55e",
            }}
          />
          <span style={{ fontSize: "24px", fontWeight: 600, color: "#a1a1aa" }}>
            github.com/kawakitech/opengpu
          </span>
        </div>

        <div style={{ display: "flex", flexDirection: "column", gap: "18px" }}>
          <div style={{ fontSize: "74px", fontWeight: 700, letterSpacing: "-0.03em" }}>
            OpenGPU
          </div>
          <div style={{ fontSize: "30px", color: "#d4d4d8", maxWidth: "920px" }}>
            Turn free Google Colab, Kaggle, and Lightning AI GPUs into one QLoRA fine-tuning and OpenAI-compatible LLM cluster.
          </div>
        </div>

        <div style={{ display: "flex", gap: "16px", fontSize: "20px", color: "#a1a1aa" }}>
          <span>Colab T4 15GB</span>
          <span>·</span>
          <span>Kaggle P100 / 2×T4 32GB</span>
          <span>·</span>
          <span>4-bit QLoRA</span>
          <span>·</span>
          <span>/v1/chat/completions</span>
        </div>
      </div>
    ),
    size
  )
}

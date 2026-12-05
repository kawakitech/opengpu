# Design Direction

Design skill: `frontend-design-direction`, `shadcn`

## Product & Audience
- **Purpose**: Local control-plane dashboard and worker orchestration system for running LLM fine-tuning (LoRA/QLoRA) and inference on free GPU tiers (Google Colab, Kaggle, Lightning AI, Hugging Face, local/custom workers).
- **Audience**: ML practitioners and developers running repeatable multi-hour training and inference jobs across ephemeral free GPU sessions.
- **Tone**: Dense, quiet, technical operations console — scannable telemetry, tabular precision, minimal visual noise.
- **Memorable Detail**: Live session-countdown and weekly-quota budget bars paired with one-click provider `.ipynb` notebook generation and unified OpenAI-compatible inference routing.
- **Constraints**: Next.js App Router, TypeScript, Tailwind CSS v4, `shadcn/ui` semantic tokens (`bg-background`, `text-muted-foreground`, etc.), full keyboard/ARIA accessibility, responsive layout.

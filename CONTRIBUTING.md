# Contributing to OpenGPU

Contributions are welcome! Whether it is a new free GPU provider preset, QLoRA optimization, UI improvement, or bug fix, here is how to get started.

## Local Development

1. Install dashboard dependencies:
   ```bash
   npm --prefix gpu-mesh install
   ```
2. Start the development server:
   ```bash
   npm run dev
   ```
3. Run a simulated GPU worker locally (no CUDA GPU required):
   ```bash
   pip install -r worker/requirements.txt
   # Or click "Sim T4" in the dashboard header
   ```

## Checks Before Opening a PR

Run all checks from the repository root:

```bash
npm run typecheck
npm run lint
npm run build
python -m py_compile worker/worker_agent.py worker/train_qlora.py worker/serve_llm.py
```

## Guidelines

- Keep `shadcn/ui` components and semantic color tokens (`bg-background`, `text-muted-foreground`, etc.) consistent across views.
- Never commit `.env*`, runtime `gpu-mesh/data/` files, or pairing tokens.
- Test provider presets and worker changes with `--simulate` at minimum before submitting.

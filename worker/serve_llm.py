"""
Lightweight LLM inference runner for connected free GPU workers.
Loads a base model (with optional LoRA adapter) in 4-bit or fp16, or runs a simulated responder.
"""

from __future__ import annotations

import time
from typing import Any


class InferenceEngine:
    def __init__(self, model_name: str, adapter_path: str | None = None, simulate: bool = False) -> None:
        self.model_name = model_name
        self.adapter_path = adapter_path
        self.simulate = simulate
        self._model = None
        self._tokenizer = None

    def load(self) -> None:
        if self.simulate or self._model is not None:
            return

        import torch
        from transformers import AutoModelForCausalLM, AutoTokenizer, BitsAndBytesConfig

        bnb_config = None
        if torch.cuda.is_available():
            bnb_config = BitsAndBytesConfig(
                load_in_4bit=True,
                bnb_4bit_quant_type="nf4",
                bnb_4bit_compute_dtype=torch.float16,
            )

        self._tokenizer = AutoTokenizer.from_pretrained(self.model_name, trust_remote_code=True)
        if self._tokenizer.pad_token is None:
            self._tokenizer.pad_token = self._tokenizer.eos_token

        self._model = AutoModelForCausalLM.from_pretrained(
            self.model_name,
            quantization_config=bnb_config,
            device_map="auto" if torch.cuda.is_available() else None,
            trust_remote_code=True,
        )

        if self.adapter_path:
            from peft import PeftModel

            self._model = PeftModel.from_pretrained(self._model, self.adapter_path)

        self._model.eval()

    def generate(
        self,
        messages: list[dict[str, str]],
        max_tokens: int = 256,
        temperature: float = 0.7,
        worker_label: str = "gpu-worker",
    ) -> dict[str, Any]:
        started = time.perf_counter()

        if self.simulate:
            last_user = next((m.get("content", "") for m in reversed(messages) if m.get("role") == "user"), "")
            time.sleep(0.35)
            reply = (
                f"[{worker_label} | {self.model_name} (sim)] Received prompt ({len(last_user)} chars). "
                f"In live GPU mode on Colab/Kaggle, this response is generated on-device via 4-bit Transformers/PEFT "
                f"and bridged back over HTTPS without opening inbound firewall ports.\n\n"
                f"Prompt echo: {last_user[:240]}"
            )
            elapsed = max(0.05, time.perf_counter() - started)
            prompt_tokens = max(8, sum(len(m.get("content", "").split()) for m in messages))
            completion_tokens = max(12, len(reply.split()))
            return {
                "content": reply,
                "promptTokens": prompt_tokens,
                "completionTokens": completion_tokens,
                "latencyMs": round(elapsed * 1000),
                "tokensPerSec": round(completion_tokens / elapsed, 1),
            }

        import torch

        self.load()
        assert self._tokenizer is not None and self._model is not None

        if hasattr(self._tokenizer, "apply_chat_template"):
            prompt_text = self._tokenizer.apply_chat_template(
                messages, tokenize=False, add_generation_prompt=True
            )
        else:
            prompt_text = "\n".join(f"{m['role']}: {m['content']}" for m in messages) + "\nassistant:"

        inputs = self._tokenizer(prompt_text, return_tensors="pt")
        if torch.cuda.is_available():
            inputs = {k: v.to(self._model.device) for k, v in inputs.items()}

        with torch.no_grad():
            outputs = self._model.generate(
                **inputs,
                max_new_tokens=max_tokens,
                do_sample=temperature > 0,
                temperature=max(0.01, temperature),
                pad_token_id=self._tokenizer.eos_token_id,
            )

        input_len = inputs["input_ids"].shape[1]
        generated_ids = outputs[0][input_len:]
        reply = self._tokenizer.decode(generated_ids, skip_special_tokens=True).strip()
        elapsed = max(0.01, time.perf_counter() - started)
        completion_tokens = int(generated_ids.shape[0])

        return {
            "content": reply,
            "promptTokens": int(input_len),
            "completionTokens": completion_tokens,
            "latencyMs": round(elapsed * 1000),
            "tokensPerSec": round(completion_tokens / elapsed, 1),
        }

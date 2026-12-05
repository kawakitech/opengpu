"""
QLoRA / LoRA fine-tuning runner for free GPU workers (Colab T4, Kaggle P100/2xT4, Lightning, Local).
Streams training loss and progress callbacks back to worker_agent.py via stdout JSON lines.
"""

from __future__ import annotations

import argparse
import json
import os
import sys
import time
from pathlib import Path
from typing import Any, Callable


def emit_event(event_type: str, payload: dict[str, Any]) -> None:
    print(json.dumps({"type": event_type, **payload}), flush=True)


def run_simulated_training(config: dict[str, Any]) -> dict[str, Any]:
    epochs = int(config.get("epochs", 3))
    steps_per_epoch = int(config.get("simStepsPerEpoch", 6))
    total_steps = max(1, epochs * steps_per_epoch)
    base_loss = 2.42
    output_dir = Path(config.get("outputDir", "./outputs/sim-adapter"))
    output_dir.mkdir(parents=True, exist_ok=True)

    emit_event(
        "log",
        {
            "level": "info",
            "message": (
                f"[SIM] Initializing QLoRA trainer for {config.get('baseModel')} "
                f"(r={config.get('loraRank', 16)}, alpha={config.get('loraAlpha', 32)}, "
                f"4bit={config.get('use4bit', True)})"
            ),
        },
    )
    time.sleep(0.5)

    loss = base_loss
    for step in range(1, total_steps + 1):
        progress = step / total_steps
        loss = max(0.38, base_loss * (0.35 ** progress) + (0.04 if step % 3 == 0 else -0.02))
        epoch_val = round((step / steps_per_epoch), 2)
        lr = float(config.get("learningRate", 2e-4)) * max(0.1, 1.0 - 0.7 * progress)
        emit_event(
            "metric",
            {
                "step": step,
                "totalSteps": total_steps,
                "epoch": epoch_val,
                "loss": round(loss, 4),
                "learningRate": round(lr, 7),
                "progress": round(progress * 100, 1),
            },
        )
        emit_event(
            "log",
            {
                "level": "info",
                "message": f"Step {step}/{total_steps} | epoch={epoch_val} | loss={loss:.4f} | lr={lr:.2e}",
            },
        )
        time.sleep(0.6)

    adapter_meta = {
        "base_model_name_or_path": config.get("baseModel"),
        "lora_r": config.get("loraRank", 16),
        "lora_alpha": config.get("loraAlpha", 32),
        "final_loss": round(loss, 4),
        "simulated": True,
    }
    (output_dir / "adapter_config.json").write_text(json.dumps(adapter_meta, indent=2), encoding="utf-8")
    emit_event("log", {"level": "info", "message": f"[SIM] Saved LoRA adapter checkpoint to {output_dir}"})
    return {"outputDir": str(output_dir), "finalLoss": round(loss, 4), "totalSteps": total_steps}


def run_real_training(config: dict[str, Any]) -> dict[str, Any]:
    import torch
    from datasets import load_dataset
    from peft import LoraConfig, get_peft_model, prepare_model_for_kbit_training
    from transformers import (
        AutoModelForCausalLM,
        AutoTokenizer,
        BitsAndBytesConfig,
        TrainerCallback,
        TrainingArguments,
    )
    from trl import SFTTrainer

    base_model = config["baseModel"]
    dataset_name = config["dataset"]
    dataset_split = config.get("datasetSplit", "train")
    max_samples = int(config.get("maxSamples", 500))
    max_seq_len = int(config.get("maxSeqLength", 512))
    epochs = int(config.get("epochs", 1))
    batch_size = int(config.get("batchSize", 2))
    grad_accum = int(config.get("gradAccumSteps", 4))
    lr = float(config.get("learningRate", 2e-4))
    lora_r = int(config.get("loraRank", 16))
    lora_alpha = int(config.get("loraAlpha", 32))
    use_4bit = bool(config.get("use4bit", True))
    output_dir = config.get("outputDir") or f"./checkpoints/{config.get('jobId', 'run')}"
    hf_token = config.get("hfToken") or os.environ.get("HF_TOKEN")

    emit_event("log", {"level": "info", "message": f"Loading tokenizer and model: {base_model}"})

    bnb_config = None
    if use_4bit and torch.cuda.is_available():
        compute_dtype = torch.bfloat16 if torch.cuda.is_bf16_supported() else torch.float16
        bnb_config = BitsAndBytesConfig(
            load_in_4bit=True,
            bnb_4bit_quant_type="nf4",
            bnb_4bit_compute_dtype=compute_dtype,
            bnb_4bit_use_double_quant=True,
        )

    tokenizer = AutoTokenizer.from_pretrained(base_model, token=hf_token, trust_remote_code=True)
    if tokenizer.pad_token is None:
        tokenizer.pad_token = tokenizer.eos_token

    model = AutoModelForCausalLM.from_pretrained(
        base_model,
        quantization_config=bnb_config,
        device_map="auto" if torch.cuda.is_available() else None,
        token=hf_token,
        trust_remote_code=True,
    )
    if use_4bit and torch.cuda.is_available():
        model = prepare_model_for_kbit_training(model)

    lora_config = LoraConfig(
        r=lora_r,
        lora_alpha=lora_alpha,
        lora_dropout=0.05,
        bias="none",
        task_type="CAUSAL_LM",
        target_modules=["q_proj", "k_proj", "v_proj", "o_proj", "gate_proj", "up_proj", "down_proj"],
    )
    model = get_peft_model(model, lora_config)

    emit_event("log", {"level": "info", "message": f"Loading dataset: {dataset_name} ({dataset_split})"})
    if Path(dataset_name).exists():
        ds = load_dataset("json", data_files=dataset_name, split="train")
    else:
        ds = load_dataset(dataset_name, split=dataset_split, token=hf_token)

    if max_samples > 0 and len(ds) > max_samples:
        ds = ds.select(range(max_samples))

    text_field = config.get("textField", "text")
    if text_field not in ds.column_names:
        def format_row(example: dict[str, Any]) -> dict[str, str]:
            if "instruction" in example and "output" in example:
                inp = f"\n{example['input']}" if example.get("input") else ""
                return {"text": f"### Instruction:\n{example['instruction']}{inp}\n\n### Response:\n{example['output']}"}
            if "messages" in example and isinstance(example["messages"], list):
                joined = "\n".join(f"{m.get('role', 'user')}: {m.get('content', '')}" for m in example["messages"])
                return {"text": joined}
            first_col = ds.column_names[0]
            return {"text": str(example[first_col])}

        ds = ds.map(format_row)
        text_field = "text"

    class TelemetryCallback(TrainerCallback):
        def on_log(self, args, state, control, logs=None, **kwargs):
            if not logs or "loss" not in logs:
                return
            total = max(1, state.max_steps or 1)
            progress = min(100.0, round((state.global_step / total) * 100.0, 1))
            emit_event(
                "metric",
                {
                    "step": state.global_step,
                    "totalSteps": total,
                    "epoch": round(float(state.epoch or 0.0), 2),
                    "loss": round(float(logs["loss"]), 4),
                    "learningRate": logs.get("learning_rate"),
                    "progress": progress,
                },
            )
            emit_event(
                "log",
                {
                    "level": "info",
                    "message": f"Step {state.global_step}/{total} | epoch={state.epoch:.2f} | loss={logs['loss']:.4f}",
                },
            )

    training_args = TrainingArguments(
        output_dir=output_dir,
        num_train_epochs=epochs,
        per_device_train_batch_size=batch_size,
        gradient_accumulation_steps=grad_accum,
        learning_rate=lr,
        fp16=torch.cuda.is_available() and not torch.cuda.is_bf16_supported(),
        bf16=torch.cuda.is_available() and torch.cuda.is_bf16_supported(),
        logging_steps=1,
        save_strategy="epoch",
        optim="paged_adamw_8bit" if use_4bit and torch.cuda.is_available() else "adamw_torch",
        report_to="none",
        gradient_checkpointing=True,
    )

    trainer = SFTTrainer(
        model=model,
        train_dataset=ds,
        dataset_text_field=text_field,
        max_seq_length=max_seq_len,
        tokenizer=tokenizer,
        args=training_args,
        callbacks=[TelemetryCallback()],
    )

    emit_event("log", {"level": "info", "message": "Starting QLoRA training loop..."})
    result = trainer.train()
    trainer.save_model(output_dir)
    tokenizer.save_pretrained(output_dir)

    hub_repo = config.get("pushToHubRepo")
    if hub_repo and hf_token:
        emit_event("log", {"level": "info", "message": f"Pushing adapter to Hugging Face Hub: {hub_repo}"})
        model.push_to_hub(hub_repo, token=hf_token)
        tokenizer.push_to_hub(hub_repo, token=hf_token)

    return {
        "outputDir": output_dir,
        "finalLoss": round(float(result.training_loss), 4),
        "totalSteps": int(result.global_step),
    }


def main() -> None:
    parser = argparse.ArgumentParser(description="QLoRA fine-tuning runner")
    parser.add_argument("--config", required=True, help="Path to JSON training config")
    parser.add_argument("--simulate", action="store_true", help="Run dry-run simulation without GPU")
    args = parser.parse_args()

    config = json.loads(Path(args.config).read_text(encoding="utf-8"))
    if args.simulate:
        summary = run_simulated_training(config)
    else:
        summary = run_real_training(config)

    emit_event("done", summary)


if __name__ == "__main__":
    try:
        main()
    except Exception as exc:
        emit_event("error", {"message": str(exc)})
        sys.exit(1)

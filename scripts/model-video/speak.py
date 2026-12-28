"""Reads every line of the script with the narrator's voice, several times each, so that the best take can be chosen.

    speak.py lines.json narrator.wav takes/ --takes 3 [--only s1 s2 …]

The voice is synthetic. It was made from a written description with Qwen3-TTS (Apache 2.0), not from a person, and the Base model
of the same family repeats it in every line, so that it does not change along the video."""

import argparse, json, sys, time
from pathlib import Path
import mlx.core as mx, numpy as np, soundfile as sf
from mlx_audio.tts.utils import load_model

ask = argparse.ArgumentParser()
ask.add_argument("lines")
ask.add_argument("narrator")
ask.add_argument("out")
ask.add_argument("--takes", type=int, default=3)
ask.add_argument("--first", type=int, default=1)
ask.add_argument("--batch", type=int, default=6)
ask.add_argument("--only", nargs="*")
ask.add_argument("--temperature", type=float, default=0.75)
a = ask.parse_args()
out = Path(a.out)
out.mkdir(exist_ok=True, parents=True)
said = Path(a.narrator).with_suffix(".txt").read_text().strip()
lines = [l for c in json.loads(Path(a.lines).read_text()) for l in c["lines"] if not a.only or l["id"] in a.only]
model = load_model("mlx-community/Qwen3-TTS-12Hz-1.7B-Base-bf16")
jobs = [(l, take) for take in range(a.first, a.first + a.takes) for l in sorted(lines, key=lambda l: len(l["say"]))]  # similar lengths together
jobs = [(l, take) for l, take in jobs if not (out / f"{l['id']}_{take}.wav").exists()]
for k in range(0, len(jobs), a.batch):
    group = jobs[k : k + a.batch]
    mx.random.seed(1000 * group[0][1] + k)
    start = time.time()
    seconds = 0
    pieces = {}
    for r in model.batch_generate(
        texts=[l["say"] for l, _ in group], ref_audio=a.narrator, ref_text=said, lang_code="english", temperature=a.temperature, max_tokens=500
    ):
        pieces.setdefault(r.sequence_idx, []).append(np.array(r.audio))
        rate = r.sample_rate
    for n, (l, take) in enumerate(group):
        audio = np.concatenate(pieces[n])
        sf.write(out / f"{l['id']}_{take}.wav", audio, rate)
        seconds += len(audio) / rate
    print(" ".join(f"{l['id']}_{t}" for l, t in group), f"{seconds:.0f} s of voice in {time.time() - start:.0f} s", flush=True)

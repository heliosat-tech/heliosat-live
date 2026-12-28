"""Chooses the best take of every line: well understood, unhurried, and with the same voice as the narrator's reference.

choose.py heard.json takes/ narrator.wav chosen.json [--not k2_1 h4_2 …] [--only k2 h4 …]

With --only, the other lines keep the take that chosen.json already gives them."""

import argparse, json
from pathlib import Path
import numpy as np, soundfile as sf

ask = argparse.ArgumentParser()
ask.add_argument("heard")
ask.add_argument("takes")
ask.add_argument("narrator")
ask.add_argument("out")
ask.add_argument("--not", dest="no", nargs="*", default=[])
ask.add_argument("--only", nargs="*")
a = ask.parse_args()
heard = json.loads(Path(a.heard).read_text())


def timbre(path):
    """Average spectrum of the voiced parts, in 26 bands: how the voice sounds, apart from what it says."""
    x, rate = sf.read(path, dtype="float32")
    n = 1024
    frames = np.lib.stride_tricks.sliding_window_view(x, n)[::512] * np.hanning(n)
    e = (frames**2).mean(axis=1)
    s = np.abs(np.fft.rfft(frames[e > 0.1 * np.percentile(e, 90)])) ** 2
    mel = lambda f: 2595 * np.log10(1 + f / 700)
    f = np.fft.rfftfreq(n, 1 / rate)
    edges = np.linspace(mel(90), mel(8000), 28)
    m = mel(f)
    bands = np.array(
        [
            (s * np.clip(np.minimum((m - lo) / (mid - lo), (hi - m) / (hi - mid)), 0, None)).sum(axis=1).mean()
            for lo, mid, hi in zip(edges, edges[1:], edges[2:])
        ]
    )
    d = 10 * np.log10(bands + 1e-12)
    return d - d.mean()


own = timbre(a.narrator)
rows = {}
for name, h in heard.items():
    line = name.rsplit("_", 1)[0]
    if a.only and line not in a.only:
        continue
    far = float(np.sqrt(((timbre(Path(a.takes) / f"{name}.wav") - own) ** 2).mean()))
    score = (
        max(0, h["wpm"] - 172) / 11
        + max(0, 150 - h["wpm"]) / 11
        + 1.1 * abs(12 * np.log2(h["pitch"] / 103))
        + 0.35 * abs(h["lively"] - 6.4)
        + 0.6 * far
        + (99 if name in a.no else 0)
    )
    rows.setdefault(line, []).append((round(score, 2), name, h["wpm"], h["pitch"], h["lively"], round(far, 1)))
best = {line: min(r)[1] for line, r in rows.items()}
if a.only:
    best = json.loads(Path(a.out).read_text()) | best
Path(a.out).write_text(json.dumps(best, indent=1))
for line, r in rows.items():
    print(
        line,
        "  ".join(
            f"{'*' if n == best[line] else ' '}{n[-1]}: {s:4.1f} ({w} wpm, {p:.0f} Hz, ±{l}, {f} dB)"
            for s, n, w, p, l, f in sorted(r, key=lambda q: q[1])
        ),
    )
total = sum(heard[n]["last"] - heard[n]["first"] for n in best.values())
print(f"{len(best)} lines, {total:.0f} s of voice")

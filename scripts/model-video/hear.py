"""Listens to every take: what a speech recogniser understands, when each word is said, how fast it goes, the pitch and the pauses.

    hear.py lines.json takes/ heard.json [part of parts]

The word times are the ones that the animation and the captions follow."""

import json, re, sys
from pathlib import Path
import mlx_whisper, numpy as np, soundfile as sf
from scipy.signal import resample_poly

lines = {l["id"]: l for c in json.loads(Path(sys.argv[1]).read_text()) for l in c["lines"]}
takes, out = Path(sys.argv[2]), Path(sys.argv[3])
heard = json.loads(out.read_text()) if out.exists() else {}
UNITS = "zero one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen".split()
TENS = "x x twenty thirty forty fifty sixty seventy eighty ninety".split()


def words(n):
    n = int(n)
    if n < 20:
        return UNITS[n]
    if n < 100:
        return TENS[n // 10] + (" " + UNITS[n % 10] if n % 10 else "")
    if n < 1000:
        return UNITS[n // 100] + " hundred" + (" and " + words(n % 100) if n % 100 else "")
    return words(n // 1000) + " thousand" + (" and " if 0 < n % 1000 < 100 else " " if n % 1000 else "") + (words(n % 1000) if n % 1000 else "")


def plain(text):
    text = (
        text.lower()
        .replace("%", " per cent ")
        .replace("percent", "per cent")
        .replace("u.s.", "u s")
        .replace("delta-v", "delta vee")
        .replace("delta v ", "delta vee ")
        .replace("deltavee", "delta vee")
        .replace("kilometers", "kilometres")
        .replace("meter", "metre")
        .replace("metres", "metres")
        .replace("maneuver", "manoeuvre")
        .replace("center", "centre")
        .replace("millimeter", "millimetre")
        .replace("centimeter", "centimetre")
        .replace("f10", "f 10")
        .replace("3a", "3 a")
        .replace("3b", "3 b")
    )
    text = re.sub(r"(\d),(\d{3})", r"\1\2", text)
    text = re.sub(r"\b(19|20)(\d\d)\b", lambda m: ("twenty " if m[1] == "20" else "nineteen ") + words(m[2]), text)
    text = re.sub(r"(\d+)\.(\d+)", lambda m: words(m[1]) + " point " + " ".join(UNITS[int(d)] for d in m[2]), text)
    text = re.sub(r"\d+", lambda m: " " + words(m[0]) + " ", text)
    return [w for w in re.sub(r"[^a-z' ]", " ", text).replace("'", "").split() if w not in ("a", "and", "the")]


def distance(a, b):
    d = list(range(len(b) + 1))
    for i, x in enumerate(a, 1):
        last, d[0] = d[0], i
        for j, y in enumerate(b, 1):
            last, d[j] = d[j], min(d[j] + 1, d[j - 1] + 1, last + (x != y))
    return d[-1]


for path in sorted(takes.glob("*.wav")):
    name = path.stem
    if name in heard:
        continue
    audio, rate = sf.read(path, dtype="float32")
    a16 = resample_poly(audio, 2, 3).astype(np.float32) if rate == 24000 else resample_poly(audio, 16000, rate).astype(np.float32)
    r = mlx_whisper.transcribe(
        a16, path_or_hf_repo="mlx-community/whisper-large-v3-turbo", language="en", word_timestamps=True, condition_on_previous_text=False
    )
    w = [[x["word"].strip(), round(float(x["start"]), 3), round(float(x["end"]), 3)] for s in r["segments"] for x in s["words"]]
    level = np.sqrt(np.convolve(a16**2, np.ones(320) / 320, "same"))[::160]
    loud = np.nonzero(level > max(0.012, 0.05 * np.percentile(level, 95)))[0]
    first, last = loud[0] / 100, (loud[-1] + 1) / 100
    gaps = np.diff(loud)
    quiet = [round(float(g) / 100, 2) for g in gaps if g > 35]
    pitch = []
    for k in range(0, len(a16) - 1024, 480):
        f = a16[k : k + 1024] - a16[k : k + 1024].mean()
        if np.sqrt((f**2).mean()) < 0.02:
            continue
        c = np.correlate(f, f, "full")[1023:]
        q = 45 + int(np.argmax(c[45:246]))
        if c[q] > 0.45 * c[0]:
            pitch.append(16000 / q)
    want, got = plain(lines[name.rsplit("_", 1)[0]]["say"]), plain(r["text"])
    semis = 12 * np.log2(np.array(pitch) / np.median(pitch))
    heard[name] = {
        "text": r["text"].strip(),
        "errors": distance(want, got),
        "words": w,
        "first": round(first, 3),
        "last": round(last, 3),
        "wpm": round(60 * len(lines[name.rsplit("_", 1)[0]]["say"].split()) / (last - first)),
        "pitch": round(float(np.median(pitch)), 1),
        "lively": round(float(np.percentile(semis, 84) - np.percentile(semis, 16)), 1),
        "pauses": quiet,
        "peak": round(float(np.abs(audio).max()), 2),
        "rms": round(float(np.sqrt((a16[int(first * 16000) : int(last * 16000)] ** 2).mean())), 4),
    }
    out.write_text(json.dumps(heard))
for name, h in sorted(heard.items()):
    print(
        f"{name:6s} err {h['errors']:2d}  {h['last'] - h['first']:5.1f}s {h['wpm']:4d} wpm  {h['pitch']:5.0f} Hz ±{h['lively']:4.1f}  rms {h['rms']:.3f}  pauses {h['pauses']}"
        + (f"\n        {h['text']}" if h["errors"] else "")
    )

"""Turns the chosen takes into the narration: a calmer pace, longer pauses between sentences, the same loudness in every line,
and the moment when each word is said.

    voice.py lines.json heard.json chosen.json takes/ out/ spoken.json"""

import difflib, json, re, subprocess, sys
from pathlib import Path
import numpy as np, soundfile as sf
from scipy.signal import lfilter

lines_file, heard_file, chosen_file, takes, out, spoken_file = map(Path, sys.argv[1:])
out.mkdir(exist_ok=True, parents=True)
lines = {l["id"]: l for c in json.loads(lines_file.read_text()) for l in c["lines"]}
heard, chosen = json.loads(heard_file.read_text()), json.loads(chosen_file.read_text())
RATE, PAUSE, SPEED = 48000, 0.66, 4.05  # sample rate; seconds between sentences; syllables a second
UNITS = "zero one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen".split()
TENS = "x x twenty thirty forty fifty sixty seventy eighty ninety".split()


def number(n):
    if n < 20:
        return [UNITS[n]]
    if n < 100:
        return [TENS[n // 10]] + ([UNITS[n % 10]] if n % 10 else [])
    if n < 1000:
        return [UNITS[n // 100], "hundred"] + (["and"] + number(n % 100) if n % 100 else [])
    return number(n // 1000) + ["thousand"] + ((["and"] if n % 1000 < 100 else []) + number(n % 1000) if n % 1000 else [])


def tokens(word):
    """A written word as it is spoken: 2.88 → two point eight eight."""
    w = word.lower().replace("’", "'")
    w = re.sub(r"(\d),(\d{3})", r"\1\2", w)
    parts = []
    for bit in re.findall(r"\d+\.\d+|\d+|[a-z']+|%", w):
        if re.fullmatch(r"(19|20)\d\d", bit):
            parts += (["twenty"] if bit[:2] == "20" else ["nineteen"]) + number(int(bit[2:]))
        elif "." in bit:
            a, b = bit.split(".")
            parts += number(int(a)) + ["point"] + [UNITS[int(d)] for d in b]
        elif bit.isdigit():
            parts += number(int(bit))
        elif bit == "%":
            parts += ["per", "cent"]
        else:
            parts.append(bit.replace("'", "").replace("meter", "metre").replace("center", "centre"))
    return parts


def syllables(text):
    return sum(max(1, len(re.findall(r"[aeiouy]+", re.sub(r"(?<=[^aeiouy])e$", "", w)))) for word in text.split() for w in tokens(word))


def when(say, words, first, last):
    """Start and end of every word of the script, from those that the recogniser heard."""
    said = [(t, k) for k, w in enumerate(say) for t in tokens(w)]
    got = []
    for w, a, b in words:
        ts = tokens(w)
        size = sum(map(len, ts)) or 1
        at = a
        for t in ts:
            got.append((t, at, at + (b - a) * len(t) / size))
            at = got[-1][2]
    start, end = [None] * len(said), [None] * len(said)
    for block in difflib.SequenceMatcher(None, [t for t, _ in said], [t for t, *_ in got], autojunk=False).get_matching_blocks():
        for n in range(block.size):
            start[block.a + n], end[block.a + n] = got[block.b + n][1:]
    known = [n for n, v in enumerate(start) if v is not None]
    for n in range(len(said)):
        if start[n] is None:
            before, after = max((k for k in known if k < n), default=None), min((k for k in known if k > n), default=None)
            a, b = end[before] if before is not None else first, start[after] if after is not None else last
            lo, hi = before if before is not None else -1, after if after is not None else len(said)
            start[n], end[n] = a + (b - a) * (n - lo - 1) / (hi - lo - 1), a + (b - a) * (n - lo) / (hi - lo - 1)
    return [
        (
            (min(start[n] for n, (_, k) in enumerate(said) if k == w), max(end[n] for n, (_, k) in enumerate(said) if k == w))
            if any(k == w for _, k in said)
            else None
        )
        for w in range(len(say))
    ], len(known) / len(said)


def loudness(x):
    """LUFS of a line, after BS.1770: the K filter and the gate."""
    y = lfilter([1.53512485958697, -2.69169618940638, 1.19839281085285], [1, -1.69065929318241, 0.73248077421585], x)
    y = lfilter([1, -2, 1], [1, -1.99004745483398, 0.99007225036621], y)
    n, h = int(0.4 * RATE), int(0.1 * RATE)
    p = np.array([(y[k : k + n] ** 2).mean() for k in range(0, max(1, len(y) - n), h)])
    db = -0.691 + 10 * np.log10(p + 1e-12)
    p = p[db > -70]
    gate = -0.691 + 10 * np.log10(p.mean()) - 10
    return -0.691 + 10 * np.log10(p[-0.691 + 10 * np.log10(p) > gate].mean())


spoken, report = {}, []


def one(line):
    name = chosen[line]
    h = heard[name]
    x, rate = sf.read(takes / f"{name}.wav", dtype="float64")
    say = lines[line]["say"].split()
    times, share = when(say, h["words"], h["first"], h["last"])
    a, b = max(0, h["first"] - 0.05), min(len(x) / rate, h["last"] + 0.14)
    env = np.sqrt(np.convolve(x**2, np.ones(480) / 480, "same"))
    quiet = env < 0.035 * np.percentile(env, 95)
    runs = [
        (s / rate, e / rate) for s, e in zip(*[np.nonzero(np.diff(np.r_[0, quiet.astype(int), 0]) == v)[0] for v in (1, -1)]) if (e - s) / rate > 0.12
    ]
    # The recogniser counts the silence before a word as part of it. The word starts when the sound comes back.
    for k, t in enumerate(times):
        for s, e in runs:
            if t and s - 0.08 <= t[0] < e < t[1] - 0.04:
                t = times[k] = (e - 0.02, t[1])
                if k and times[k - 1]:
                    times[k - 1] = (times[k - 1][0], max(times[k - 1][0], min(times[k - 1][1], s + 0.06)))
    syl = syllables(lines[line]["say"])
    silence = sum(e - s for s, e in runs if s > a and e < b)
    pace = syl / max(0.1, b - a - silence * 0.6)
    tempo = float(np.clip(SPEED / pace * 1.13, 0.9, 1.0))
    inserts, rest = [], dict(lines[line].get("rest", {}))
    for k, w in enumerate(say[:-1]):
        if w[-1] in ".?!" and w.lower() not in ("u.s.",):
            near = [(s, e) for s, e in runs if s < times[k + 1][0] + 0.3 and e > times[k][1] - 0.3]
            if near:
                s, e = max(near, key=lambda r: r[1] - r[0])
                if times[k + 1][0] < e - 0.02:  # after "per cent" the recogniser can be further off
                    times[k], times[k + 1] = (times[k][0], max(times[k][0], s)), (e - 0.02, max(times[k + 1][1], e + 0.1))
                inserts.append(((s + e) / 2, max(0, (PAUSE + rest.pop(w, 0)) * tempo - (e - s))))
    if rest:
        sys.exit(f"{line}: no sentence ends in {', '.join(rest)}")
    pieces, last = [], a
    for at, extra in inserts:
        pieces += [x[int(last * rate) : int(at * rate)], np.zeros(int(extra * rate))]
        last = at
    pieces.append(x[int(last * rate) : int(b * rate)])
    y = np.concatenate(pieces)
    fade = int(0.012 * rate)
    y[:fade] *= np.linspace(0, 1, fade)
    y[-fade * 4 :] *= np.linspace(1, 0, fade * 4)
    raw = out / f"{line}.raw.wav"
    sf.write(raw, y, rate, subtype="FLOAT")
    chain = f"atempo={tempo:.4f},aresample={RATE}:resampler=swr:filter_size=64,highpass=f=65,equalizer=f=260:t=q:w=1.0:g=-1.6,equalizer=f=3400:t=q:w=1.0:g=1.4,highshelf=f=7500:g=1.2,acompressor=threshold=0.09:ratio=2.2:attack=8:release=140:knee=5"
    done = out / f"{line}.wav"
    subprocess.run([FFMPEG, "-v", "error", "-y", "-i", raw, "-af", chain, "-c:a", "pcm_f32le", done], check=True)
    raw.unlink()
    z, _ = sf.read(done)
    z *= 10 ** ((-20 - loudness(z)) / 20)
    sf.write(done, z, RATE, subtype="FLOAT")
    move = lambda t: (t - a + sum(extra for at, extra in inserts if at < t)) / tempo
    length = len(z) / RATE
    return (
        line,
        {
            "length": round(length, 3),
            "words": [
                [w, round(float(np.clip(move(t[0]), 0, length)), 3), round(float(np.clip(move(t[1]), 0, length)), 3)] if t else [w, None, None]
                for w, t in zip(say, times)
            ],
        },
        f"{line:3s} {name:5s} {b - a:5.1f} → {length:5.1f} s  tempo {tempo:.3f}  words placed {share * 100:3.0f} %  peak {np.abs(z).max():.2f}",
    )


if __name__ == "__main__":
    from concurrent.futures import ThreadPoolExecutor
    from shutil import which

    FFMPEG = which("ffmpeg") or "ffmpeg"
    with ThreadPoolExecutor(6) as pool:
        for line, info, note in pool.map(one, lines):
            spoken[line] = info
            report.append(note)
    spoken_file.write_text(json.dumps(spoken))
    print("\n".join(report))
    print(f"{sum(s['length'] for s in spoken.values()):.0f} s of narration")

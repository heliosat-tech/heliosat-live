"""The music and the sounds of the video, written and synthesised here, so that they need nobody's licence.

    music.py timeline.json out/        → out/music.wav and out/sounds.wav (48 kHz, stereo, without the voice)

The score follows the chapters: every one of them starts on a bar, so the tempo changes by a few per cent from one to the next."""

import json, sys
from pathlib import Path
import numpy as np
from scipy.io import wavfile
from scipy.signal import butter, sosfilt, sosfiltfilt

RATE, BAR = 48000, 3.2  # samples a second, and how long a bar should last
times, out = json.loads(Path(sys.argv[1]).read_text()), Path(sys.argv[2])
out.mkdir(exist_ok=True, parents=True)
chapters, LENGTH = {c["id"]: c for c in times["chapters"]}, times["duration"]
N = int(LENGTH * RATE) + RATE
lines = {l["id"]: l for c in times["chapters"] for l in c["lines"]}
rng = np.random.default_rng(107)
cue = lambda i: lines[i]["start"]


def said(line, word, nth=0):
    return [a for w, a, _ in lines[line]["words"] if w.lower().strip(".,?!").startswith(word)][nth]


hz = lambda midi: 440 * 2 ** ((midi - 69) / 12)
db = lambda v: 10 ** (v / 20)
smooth = lambda v: (lambda x: x * x * (3 - 2 * x))(np.clip(v, 0, 1))

# ---------- Chords: the notes of the pad and the note of the bass. Everything is in D major.
CHORDS = {
    "D": ([50, 57, 61, 64, 66], 38),
    "Bm": ([47, 54, 57, 61, 62], 35),
    "G": ([43, 50, 54, 57, 59], 43),
    "A": ([45, 52, 57, 59, 64], 45),
    "As": ([45, 52, 57, 59, 62], 45),
    "Em": ([52, 55, 59, 62, 66], 40),
    "F#m": ([42, 49, 54, 57, 64], 42),
    "C": ([48, 55, 59, 62, 66], 36),
}
HIGH = {
    "D": [69, 73, 74, 76, 78],
    "Bm": [69, 71, 74, 76, 78],
    "G": [69, 71, 74, 78],
    "A": [69, 71, 73, 76],
    "As": [69, 71, 74, 76],
    "Em": [71, 74, 76, 78],
    "F#m": [69, 73, 76, 78],
    "C": [71, 74, 76, 78],
}
# The theme, over four bars of D, Bm, G and A: beat, note and loudness.
THEME = [[(0, 69, 0.8), (2, 78, 1)], [(0, 76, 0.85), (1.5, 74, 0.7), (2, 69, 0.75)], [(0, 71, 0.8), (2, 74, 0.9)], [(0, 76, 0.9), (2, 73, 0.75)]]
THEME2 = [[(0, 81, 1), (2, 78, 0.85)], [(0, 76, 0.85), (1.5, 74, 0.7), (2, 78, 0.9)], [(0, 74, 0.85), (2, 71, 0.75)], [(0, 69, 0.8), (2, 76, 0.9)]]
card = times["card"]["start"] - 0.5
credits = times["credits"]["start"]


def section(name, start, end, chords, **levels):
    n = len(chords)
    return {"name": name, "start": start, "bar": (end - start) / n, "chords": chords, "levels": levels}


def bars(start, end):
    return max(1, round((end - start) / BAR))


def cycle(text, n):
    """The chords of a part, repeated if it is longer, and always with the same two at the end, which lead to the next part."""
    c = text.split()
    if len(c) < 3:
        return (c * n)[:n]
    return [c[:-2][k % (len(c) - 2)] for k in range(max(0, n - 2))] + c[-2:][-n:]


def part(name, a, b, text, **levels):
    return section(name, a, b, cycle(text, bars(a, b)), **levels)


ch = lambda name: (chapters[name]["start"], chapters[name]["end"])
m9, m3, m8, h3, k4, o2 = (cue(l) - 0.3 for l in ("m9", "m3", "m8", "h3", "k4", "o2"))
a1yes = said("a1", "yes") - 0.1
score = [
    part("problem", 0, card, "Bm Bm G G Em Em F#m F#m G As", pad=0.85, glass=0.6, piano=0.5, bass=0.25),
    section("card", card, chapters["sun"]["start"], ["D", "D"], pad=1.1, strings=0.8, piano=1, bass=0.8, theme=1),
    part("sun", *ch("sun"), "D D Bm Bm G G A A D D Bm G Em As", pad=0.95, glass=0.35, piano=0.55, pluck=0.22, bass=0.4),
    part("drag", *ch("drag"), "Bm Bm G G D D A A Bm Bm G G Em Em As As", pad=0.8, piano=0.3, pluck=0.45, bass=0.6, kick=0.35),
    part(
        "data",
        *ch("data"),
        "G A Bm Bm G A D D G A Bm Bm Em Em As As G A D D Bm Bm G G Em As A",
        pad=0.72,
        piano=0.2,
        pluck=0.68,
        bass=0.6,
        kick=0.5,
        shaker=0.4,
    ),
    part("model", ch("model")[0], m9, "D D Bm Bm G G A A", pad=0.8, piano=0.42, pluck=0.55, bass=0.6, kick=0.4, shaker=0.3),
    part("air", m9, m3, "Bm Bm G G D D A A", pad=0.95, piano=0.45, glass=0.4, pluck=0.35, bass=0.5),
    part("divide", m3, m8, "D D F#m F#m G G As As Bm Bm G G D D A A Em Em G G As As", pad=0.8, piano=0.42, pluck=0.55, bass=0.6, kick=0.4, shaker=0.3),
    part("heart", m8, ch("model")[1], "D Bm G A", pad=0.95, strings=0.75, piano=0.7, pluck=0.5, bass=0.8, kick=0.4, theme=1),
    part("hidden", ch("hidden")[0], h3, "Em Em C C", pad=0.7, pluck=0.5, low=0.5, bass=0.8, kick=0.6),
    part("uncover", h3, ch("hidden")[1], "D D G A Bm G As As", pad=1, strings=0.6, piano=0.6, pluck=0.5, bass=0.7, kick=0.4),
    part("spheres", ch("spheres")[0], k4, "D D G G Bm Bm A A D D G G Em As As", pad=0.62, piano=0.4, pluck=0.8, bass=0.3),
    part("weak", k4, ch("spheres")[1], "Em Em C C G G Bm Bm G G D D Em As As", pad=0.8, piano=0.45, glass=0.3, pluck=0.55, bass=0.5),
    part("cost", *ch("cost"), "Bm Bm G G D D A A Bm Bm G G Em G As As", pad=0.8, piano=0.35, pluck=0.5, bass=0.7, kick=0.45, shaker=0.3),
    part("storm", ch("storm")[0], o2, "Em Em C C", pad=0.95, low=0.6, bass=0.9, kick=0.7),
    part("after", o2, ch("storm")[1], "G G D D Bm Em As", pad=0.8, piano=0.45, glass=0.4, bass=0.5),
    part("answer", ch("answer")[0], a1yes, "As", pad=0.7, bass=0.4),
    part("yes", a1yes, credits, "D Bm G A D Bm G As", pad=0.9, strings=0.45, piano=0.6, pluck=0.4, bass=0.6, theme=1),
    section("credits", credits, LENGTH, ["D", "G", "D"], pad=1.1, strings=0.8, piano=1, bass=0.7, glass=0.5, theme=1),
]


# ---------- Instruments
def ensemble(midi, cut, spread, size=2**19):
    """A sound with many voices that repeats without a seam: harmonics with a width, and random phases, a different set for each ear."""
    f0, spectrum = hz(midi), np.zeros(size // 2 + 1)
    freqs = np.arange(size // 2 + 1) * RATE / size
    for k in range(1, 40):
        f = f0 * k
        if f > 9000:
            break
        width = max(0.35, f0 * k**0.85 * (2 ** (spread / 1200) - 1))
        lo, hi = np.searchsorted(freqs, [f - 5 * width, f + 5 * width])
        spectrum[lo:hi] += k**-1.05 / (1 + (f / cut) ** 2.4) * np.exp(-0.5 * ((freqs[lo:hi] - f) / width) ** 2) / np.sqrt(width)
    both = np.stack([np.fft.irfft(spectrum * np.exp(2j * np.pi * rng.random(len(spectrum))), size) for _ in range(2)], 1)
    return (both / np.sqrt((both**2).mean())).astype(np.float32)


loops = {}


def sustained(bus, kind, midi, a, b, gain, attack, release):
    key = (kind, midi)
    cut, spread = {"pad": (620, 22), "strings": (1900, 16), "glass": (5200, 9)}[kind]
    if key not in loops:
        loops[key] = ensemble(midi, cut, spread)
    loop = loops[key]
    n = int((b - a + release) * RATE)
    t = np.arange(n) / RATE
    env = smooth(t / attack) * (1 - smooth((t - (b - a)) / release))
    env = env * (1 + 0.14 * np.sin(2 * np.pi * (0.06 + 0.05 * rng.random()) * t + 6.28 * rng.random()))
    first = rng.integers(len(loop))
    at = int(a * RATE)
    if at < 0:
        env, n, at = env[-at:], n + at, 0
    n = min(n, N - at)
    bus[at : at + n] += loop[(first + np.arange(n)) % len(loop)] * (env[:n, None] * gain).astype(np.float32)


notes = {}


def struck(kind, midi, force):
    """A note that is hit and dies away: a piano with felt on its hammers, or a wooden bar."""
    key = (kind, midi, round(force * 4))
    if key in notes:
        return notes[key]
    f0 = hz(midi)
    long = {"piano": 5.5, "pluck": 1.5, "low": 0.9}[kind]
    t = np.arange(int(long * RATE)) / RATE
    x = np.zeros_like(t)
    if kind == "piano":
        life = 2.3 * 2 ** (-(midi - 60) / 26)
        for k in range(1, 15):
            f = f0 * k * np.sqrt(1 + 0.00035 * k * k)
            if f > 8000:
                break
            size = np.exp(-(0.78 - 0.26 * force) * (k - 1)) * abs(np.sin(np.pi * k * 0.13)) / 0.4
            tau = life / (1 + 0.38 * (k - 1))
            for cents, share in ((-0.7, 0.5), (0.8, 0.5)):
                x += (
                    size
                    * share
                    * np.sin(2 * np.pi * f * 2 ** (cents / 1200) * t + 6.28 * rng.random())
                    * (0.62 * np.exp(-t / (0.32 * tau)) + 0.38 * np.exp(-t / (1.5 * tau)))
                )
        knock = sosfilt(butter(2, 700, fs=RATE, output="sos"), rng.standard_normal(len(t))) * np.exp(-t / 0.016)
        x = x * smooth(t / 0.006) + 0.10 * knock
    elif kind == "pluck":
        for ratio, size, tau in ((1, 1, 0.42), (2, 0.16, 0.20), (3.93, 0.20, 0.10), (9.2, 0.03, 0.03)):
            x += size * np.sin(2 * np.pi * f0 * ratio * t + rng.random()) * np.exp(-t / (tau * 2 ** (-(midi - 69) / 30)))
        x *= smooth(t / 0.004)
    else:
        for k in range(1, 9):
            x += np.sin(2 * np.pi * f0 * k * t) / k**1.5 / (1 + (f0 * k / 420) ** 2) * np.exp(-t * (3.4 + 1.8 * k))
        x *= smooth(t / 0.008)
    x *= 1 - smooth((t - long + 0.25) / 0.25)
    x = (x / np.abs(x).max()).astype(np.float32)
    notes[key] = x
    return x


def hit(bus, x, at, gain, pan=0.0):
    k = int(at * RATE)
    if k < 0 or k >= N:
        return
    n = min(len(x), N - k)
    l, r = np.cos((pan + 1) * np.pi / 4), np.sin((pan + 1) * np.pi / 4)
    bus[k : k + n, 0] += x[:n] * np.float32(gain * l * 1.414)
    bus[k : k + n, 1] += x[:n] * np.float32(gain * r * 1.414)


def bass_note(midi, long):
    t = np.arange(int((long + 0.6) * RATE)) / RATE
    f = hz(midi)
    x = np.sin(2 * np.pi * f * t) + 0.32 * np.sin(4 * np.pi * f * t) + 0.10 * np.sin(6 * np.pi * f * t)
    return (x * smooth(t / 0.09) * np.exp(-t / (long * 1.6)) * (1 - smooth((t - long) / 0.6))).astype(np.float32)


def heartbeat():
    t = np.arange(int(0.6 * RATE)) / RATE
    f = 44 + 42 * np.exp(-t / 0.035)
    return (np.sin(2 * np.pi * np.cumsum(f) / RATE) * np.exp(-t / 0.13) * smooth(t / 0.004)).astype(np.float32)


def noise(long, low, high):
    return sosfilt(butter(2, [low, high], "band", fs=RATE, output="sos"), rng.standard_normal(int(long * RATE)))


# ---------- The music
dry, wet = np.zeros((N, 2), np.float32), np.zeros((N, 2), np.float32)
beat_sound, last = heartbeat(), 74


def play(level, send, x, at, gain, pan=0.0):
    hit(dry, x, at, gain * level, pan)
    hit(wet, x, at, gain * level * send, pan)


pads = np.zeros((N, 2), np.float32)
for kind, share in (("pad", 0.030), ("strings", 0.021), ("glass", 0.007)):
    # The same note in two chords in a row goes on without being played again.
    playing = {}

    def close(midi, now):
        a, b, g = playing.pop(midi)
        sustained(pads, kind, midi, a, b, g * share, *{"pad": (1.5, 1.9), "strings": (2.0, 2.2), "glass": (2.4, 2.8)}[kind])

    for s in score:
        g = s["levels"].get(kind, 0)
        for n, name in enumerate(s["chords"]):
            a, b = s["start"] + n * s["bar"], s["start"] + (n + 1) * s["bar"]
            voices = CHORDS[name][0]
            wanted = {m + {"pad": 0, "strings": 12, "glass": 24}[kind] for m in (voices if kind == "pad" else voices[1:])} if g else set()
            for midi in [m for m, (_, _, old) in playing.items() if m not in wanted or abs(old - g) > 1e-6]:
                close(midi, a)
            for midi in wanted:
                playing[midi] = (playing[midi][0], b, g) if midi in playing else (max(0, a - 0.25), b, g)
    for midi in list(playing):
        close(midi, LENGTH)
dry += pads * 0.75
wet += pads * 0.55
del pads
for s in score:
    L, bar, beat = s["levels"], s["bar"], s["bar"] / 4
    for n, name in enumerate(s["chords"]):
        a, voices, root = s["start"] + n * bar, CHORDS[name][0], CHORDS[name][1]
        new = n == 0 or s["chords"][n - 1] != name
        if L.get("bass") and (new or L.get("kick")):
            play(
                L["bass"],
                0.12,
                bass_note(root, bar * (2 if n + 1 < len(s["chords"]) and s["chords"][n + 1] == name and not L.get("kick") else 1)),
                a,
                0.085,
            )
        if L.get("kick"):
            for q, g in ((0, 1), (0.36, 0.45), (2, 0.8)):
                play(L["kick"], 0.10, beat_sound, a + q * beat, 0.15 * g)
        if L.get("pluck"):
            tones = sorted(m + 12 for m in voices[1:]) + [voices[1] + 24]
            for k, i in enumerate([0, 2, 3, 4, 3, 2, 3, 1]):
                play(
                    L["pluck"],
                    0.75,
                    struck("pluck", tones[i % len(tones)], 0.6),
                    a + k * beat / 2 + rng.normal(0, 0.006),
                    0.085 * (1.25 if k % 4 == 0 else 0.85) * rng.uniform(0.85, 1.1),
                    0.55 * np.sin(k * 1.9 + n),
                )
        if L.get("low"):
            for k in range(8):
                play(L["low"], 0.25, struck("low", root + 12, 0.6), a + k * beat / 2, 0.10 * (1.2 if k % 4 == 0 else 0.75), -0.15 if k % 2 else 0.15)
        if L.get("shaker"):
            for k in range(8):
                long = 0.07
                x = (noise(long, 6000, 11000) * np.exp(-np.arange(int(long * RATE)) / RATE / 0.018)).astype(np.float32)
                play(L["shaker"], 0.4, x, a + k * beat / 2 + rng.normal(0, 0.004), 0.014 * (1.3 if k % 2 else 0.6), 0.35)
        if L.get("piano"):
            if L.get("theme"):
                tune = (THEME2 if (n // 4) % 2 else THEME)[n % 4 if s["name"] != "credits" else [0, 2, 0][n]]
            else:
                # Few notes: always from the chord, and close to the one before.
                shape = [[(0, 0.8)], [(1, 0.7), (3, 0.6)], [(0, 0.75), (2.5, 0.6)], []][int(rng.integers(4)) if n % 4 else 0]
                tune = []
                for q, force in shape:
                    near = sorted((m for m in HIGH[name] if m != last), key=lambda m: abs(m - last) + rng.random() * 2.5)
                    last = near[0]
                    tune.append((q, last, force))
            for q, midi, force in tune:
                play(L["piano"], 0.85, struck("piano", midi, force), a + q * beat + rng.normal(0, 0.012), 0.24 * force, (midi - 74) / 22)
                (L.get("theme") and q == 0) and play(
                    L["piano"], 0.8, struck("piano", midi - 12, force * 0.7), a + q * beat + 0.012, 0.10 * force, -0.2
                )
end = credits + (LENGTH - credits) * 2 / 3
play(1, 0.9, struck("piano", 62, 0.7), end, 0.16, -0.2)
play(1, 0.9, struck("piano", 86, 0.5), end + 0.35, 0.07, 0.3)


def room(x, long=3.4, low=190, high=5200, seed=5):
    """A big room, made of noise that dies away, faster in the high notes."""
    r = np.random.default_rng(seed)
    t = np.arange(int(long * RATE)) / RATE
    ir = np.zeros((len(t), 2))
    edges = [low, 500, 1200, 2600, high]
    for lo, hi, life in zip(edges[:-1], edges[1:], (1.0, 0.86, 0.62, 0.42)):
        ir += (
            sosfiltfilt(butter(2, [lo, hi], "band", fs=RATE, output="sos"), r.standard_normal((len(t), 2)), axis=0)
            * np.exp(-6.9 * t / (long * life))[:, None]
        )
    ir *= smooth(t / 0.022)[:, None]
    ir /= np.sqrt((ir**2).sum(0))
    size = 2**21
    step = size - len(t)
    H = np.fft.rfft(ir, size, axis=0)
    y = np.zeros_like(x)
    for k in range(0, len(x), step):
        piece = np.fft.irfft(np.fft.rfft(x[k : k + step], size, axis=0) * H, size, axis=0)
        n = min(size, len(x) - k)
        y[k : k + n] += piece[:n].astype(np.float32)
    return y


music = dry + room(wet) * 0.9
del dry, wet
# Room for the voice: a little less between 1 and 4 kHz, and nothing below what a speaker can give.
music = sosfilt(butter(2, 34, "high", fs=RATE, output="sos"), music, axis=0).astype(np.float32)
music -= (0.24 * sosfiltfilt(butter(1, [1100, 4200], "band", fs=RATE, output="sos"), music, axis=0)).astype(np.float32)
t = np.arange(N) / RATE
music *= (smooth(t / 2.5) * (1 - smooth((t - LENGTH + 2.6) / 2.4)))[:, None].astype(np.float32)

# ---------- The sounds: few, soft, and only where something happens
fx, echo = np.zeros((N, 2), np.float32), np.zeros((N, 2), np.float32)


def sound(x, at, level, pan=0.0, send=0.5):
    x = (np.asarray(x) / (np.abs(x).max() + 1e-9)).astype(np.float32)
    hit(fx, x, at, db(level), pan)
    hit(echo, x, at, db(level) * send, pan)


def whoosh(at, level=-31, long=1.5, low=260, high=1700, pan=0.0):
    n = int(long * RATE)
    q = np.arange(n) / n
    x = sum(noise(long, f, f * 1.9) * np.exp(-(((q - c) / 0.2) ** 2)) for f, c in ((low, 0.36), ((low * high) ** 0.5, 0.52), (high, 0.62)))
    sound(x * smooth(q / 0.25) * (1 - smooth((q - 0.55) / 0.45)), at - 0.58 * long, level, pan, 0.6)


def boom(at, level=-19):
    t = np.arange(int(3 * RATE)) / RATE
    sound(
        np.sin(2 * np.pi * np.cumsum(37 + 30 * np.exp(-t / 0.08)) / RATE) * np.exp(-t / 0.75) * smooth(t / 0.01)
        + 0.05 * sosfilt(butter(2, 240, fs=RATE, output="sos"), rng.standard_normal(len(t))) * np.exp(-t / 0.4),
        at,
        level,
        0,
        0.5,
    )


def burn(at, long, level=-30):
    q = np.arange(int((long + 0.35) * RATE)) / RATE
    sound(
        (noise(long + 0.35, 70, 620) + 0.25 * noise(long + 0.35, 900, 3200)) * smooth(q / 0.07) * (1 - smooth((q - long) / 0.35)),
        at,
        level,
        -0.25,
        0.3,
    )


def glass(at, midi, level=-33, pan=0.0):
    t = np.arange(int(2.2 * RATE)) / RATE
    f = hz(midi)
    sound(
        sum(a * np.sin(2 * np.pi * f * k * t) * np.exp(-t / d) for k, a, d in ((1, 1, 0.55), (2.76, 0.28, 0.22), (5.4, 0.10, 0.08)))
        * smooth(t / 0.003),
        at,
        level,
        pan,
        0.9,
    )


def tick(at, level, midi=93, pan=0.0):
    t = np.arange(int(0.06 * RATE)) / RATE
    sound(np.sin(2 * np.pi * hz(midi) * t) * np.exp(-t / 0.010) * smooth(t / 0.001), at, level, pan, 0.5)


def wind(a, b, level, low=350, high=1500):
    long = b - a
    q = np.arange(int(long * RATE)) / RATE
    sound(
        noise(long, low, high) * smooth(q / 0.9) * (1 - smooth((q - long + 0.9) / 0.9)) * (1 + 0.35 * np.sin(2 * np.pi * 0.31 * q)),
        a,
        level,
        0.0,
        0.35,
    )


for c in times["chapters"][1:]:
    whoosh(c["start"], -33)
wind(said("p2", "there") - 0.4, cue("p3") + 0.2, -34)
boom(card + 0.45, -17)
whoosh(card + 0.2, -27, 2.2)
go, dry_at = cue("p4") - 0.05, said("p4", "runs")
for n in range(3):
    burn(go + 0.15 + n * (dry_at - go - 0.1) / 3, 0.62)
wind(said("d1", "dense") - 0.5, ends := lines["d1"]["end"], -36)
whoosh(cue("d2") + 0.35, -36, 1.0, 500, 2600)
first = said("d4", "each") - 0.1
for d in (0, 1.45, 2.75, 3.9, 4.9):
    burn(first + d, 0.5, -33)
burn(said("d4", "empties") - 0.9, 2.6, -30)
for n in range(5):
    glass(said("t1", "publishes") - 0.2 + n * 0.62, 90 if n % 2 else 85, -41, 0.45)
glass(lines["t5"]["end"] - 0.4, 90, -31)
glass(lines["t5"]["end"] - 0.25, 97, -35, 0.2)
a, b = said("m2", "place") - 0.3, said("m2", "hour") + 0.5
ease = lambda v: 4 * v**3 if v < 0.5 else 1 - (-2 * v + 2) ** 3 / 2
grid = np.linspace(0, 1, 4001)
eased = np.array([ease(v) for v in grid])
for n in range(48):
    tick(a + (b - a) * float(np.interp((n + 0.4) / 48, eased, grid)), -37, 86 + [0, 4, 7, 12][n % 4], 0.6 * np.sin(n * 0.9))
for word, note, pan in (("rockets", 78, -0.2), ("radars", 81, 0.1), ("satellites", 85, 0.4)):
    glass(said("m9", word) - 0.1, note, -40, pan)
glass(said("m9", "answers") + 0.4, 90, -35)
whoosh(said("m9", "density") + 0.6, -36, 1.8, 600, 2800, -0.3)
whoosh(said("m3", "repeat") + 0.4, -34, 1.4)
glass(said("m7", "zero"), 90, -33, 0.3)
glass(said("m6", "zero", 1), 85, -35, 0.3)
whoosh(said("h1", "hide") + 0.2, -29, 1.3)
whoosh(cue("h3") + 0.9, -28, 2.0)
glass(said("h4", "twelve", 1), 90, -34)
q = np.arange(int(0.5 * RATE)) / RATE
sound(
    np.sin(2 * np.pi * np.cumsum(95 + 70 * np.exp(-q / 0.02)) / RATE) * np.exp(-q / 0.07) + 0.3 * noise(0.5, 300, 1800) * np.exp(-q / 0.02),
    said("k2", "known") + 0.05,
    -24,
    0,
    0.35,
)
for n in range(8):
    glass(
        said("k3", "eight") - 0.3 + (n + 0.5) / 9 * (said("k3", "from") + 0.5 - said("k3", "eight")),
        [73, 74, 78, 81, 85, 86, 90, 93][n],
        -38,
        -0.6 + n * 0.17,
    )
for n in range(8):
    glass(said("k5", "same") - 0.1 + (n + 3) / 16 * (said("k5", "orbits") + 0.9 - said("k5", "same")), [73, 74, 78, 81, 85, 86, 90, 93][n], -41, -0.2 + n * 0.1)
whoosh(said("k5", "takes") + 0.7, -33, 1.6, 400, 2600, 0.1)
glass(said("k5", "needed"), 90, -35, 0.3)
storm, calm = chapters["storm"]["start"], cue("o2")
boom(storm + 0.4, -18)
boom(said("o1", "strongest") - 0.1, -21)
wind(storm + 0.3, calm + 0.6, -32, 180, 900)
for n in range(70):
    at = storm + 1 + (calm - storm - 1.5) * rng.random()
    long = 0.02 + 0.05 * rng.random()
    q = np.arange(int(long * RATE)) / RATE
    sound(noise(long, 1800, 7000) * np.exp(-q / (long / 4)), at, -42 + 6 * rng.random(), rng.uniform(-0.8, 0.8), 0.4)
boom(a1yes + 0.1, -22)
glass(a1yes + 0.1, 90, -30)
glass(a1yes + 0.22, 85, -34, -0.3)
glass(a1yes + 0.34, 97, -36, 0.3)
boom(credits + 0.1, -21)
fx += room(echo, 2.4, 220, 6500, 9) * 0.8
fx = sosfilt(butter(2, 32, "high", fs=RATE, output="sos"), fx, axis=0).astype(np.float32)
fx *= (1 - smooth((t - LENGTH + 1.5) / 1.4))[:, None].astype(np.float32)
for name, x in (("music", music), ("sounds", fx)):
    wavfile.write(out / f"{name}.wav", RATE, x[: int(LENGTH * RATE)].astype(np.float32))
    print(f"{name}: peak {np.abs(x).max():.2f}, rms {20 * np.log10(np.sqrt((x ** 2).mean()) + 1e-9):.1f} dB")
for s in score:
    print(f"{s['name']:8s} {s['start']:6.1f} s, {len(s['chords'])} bars of {s['bar']:.2f} s")

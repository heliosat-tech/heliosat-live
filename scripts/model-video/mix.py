"""Puts the voice, the music and the sounds together: the music steps back while the narrator speaks, and the whole ends at the
loudness that is usual on the web (-16 LUFS), without peaks that a phone could distort.

    mix.py timeline.json voice/ audio/     → audio/mix.wav, and a report chapter by chapter"""

import json, sys
from pathlib import Path
import numpy as np
from scipy.io import wavfile
from scipy.ndimage import maximum_filter1d, uniform_filter1d
from scipy.signal import lfilter, resample_poly

RATE, TARGET, UNDER, CEILING = (
    48000,
    -16.0,
    17.5,
    10 ** (-1.9 / 20),
)  # LUFS of the whole; dB between the voice and the music behind it; highest sample
times, voices, audio = json.loads(Path(sys.argv[1]).read_text()), Path(sys.argv[2]), Path(sys.argv[3])
N = int(times["duration"] * RATE)
db = lambda v: 10 ** (v / 20)
lines = [l for c in times["chapters"] for l in c["lines"]]


def power(x):
    """Weighted power every 100 ms, over 400 ms, as BS.1770 asks."""
    x = x if x.ndim == 2 else x[:, None]
    total = 0
    for ch in range(x.shape[1]):
        y = lfilter([1.53512485958697, -2.69169618940638, 1.19839281085285], [1, -1.69065929318241, 0.73248077421585], x[:, ch])
        y = lfilter([1, -2, 1], [1, -1.99004745483398, 0.99007225036621], y) ** 2
        s = np.concatenate([[0], np.cumsum(y)])
        at = np.arange(0, len(y) - 19200, 4800)
        total = total + (s[at + 19200] - s[at]) / 19200
    return total * (2 if x.shape[1] == 1 else 1)  # a voice in the middle comes out of both speakers


lufs = lambda p: -0.691 + 10 * np.log10(p + 1e-12)


def loudness(p):
    p = p[lufs(p) > -70]
    return lufs(p[lufs(p) > lufs(p.mean()) - 10].mean()) if len(p) else -120


voice, speaking = np.zeros(N, np.float32), np.zeros(N, np.float32)
for l in lines:
    x = wavfile.read(voices / f"{l['id']}.wav")[1].astype(np.float32)
    k = int(l["start"] * RATE)
    n = min(len(x), N - k)
    voice[k : k + n] += x[:n]
    speaking[max(0, k - int(0.35 * RATE)) : k + n + int(0.25 * RATE)] = 1
_, music = wavfile.read(audio / "music.wav")
_, sounds = wavfile.read(audio / "sounds.wav")
music, sounds = music[:N], sounds[:N]
# The music goes down before the narrator starts and comes back slowly, so that it does not pump between one line and the next.
step = 480
s = speaking[::step]
g = np.zeros(len(s))
level = 0.0
for k, v in enumerate(s):
    level += (v - level) * (1 - np.exp(-0.01 / (0.16 if v > level else 1.15)))
    g[k] = level
duck = np.interp(np.arange(N), np.arange(len(g)) * step, g).astype(np.float32)
vp, talk = power(voice), None
talk = lufs(vp) > -40
behind = lufs(power(music)[talk].mean())
base = loudness(vp) - UNDER - behind  # gain of the music while he speaks
OPEN = 11.0
music = music * (db(base) * db(OPEN * (1 - duck)))[:, None].astype(np.float32)
sounds = sounds * (db(3.5) * db(-4.0 * duck))[:, None].astype(np.float32)
mix = music + sounds
mix += voice[:, None]


def limit(x):
    """Holds the peaks with a gain that moves smoothly and that starts to go down before they arrive."""
    peak = np.abs(x).max(1)
    hold = maximum_filter1d(peak, 481)
    gain = np.minimum(1, CEILING / np.maximum(hold, 1e-9))
    return x * uniform_filter1d(gain, 481)[:, None].astype(np.float32), gain.min()


gain = TARGET - loudness(power(mix))
for _ in range(3):
    done, least = limit(mix * db(gain).__float__())
    gain += TARGET - loudness(power(done))
done = done.astype(np.float32)
wavfile.write(audio / "mix.wav", RATE, done)
true = max(np.abs(resample_poly(done[k : k + 480000], 4, 1, axis=0)).max() for k in range(0, N, 480000))
mp, sp = power(music * db(gain)), power(sounds * db(gain))
vp = vp * db(gain) ** 2
print(
    f"whole {loudness(power(done)):.1f} LUFS, true peak {20 * np.log10(true):.1f} dB, the limiter takes at most {-20 * np.log10(least):.1f} dB; voice {loudness(vp):.1f}, music behind it {lufs(mp[talk].mean()):.1f}, music alone up to {lufs(uniform_filter1d(mp, 30)).max():.1f}, sounds up to {lufs(sp).max():.1f}"
)
centre = (np.arange(len(vp)) * 4800 + 9600) / RATE
for c in times["chapters"]:
    own = (centre >= c["start"]) & (centre < c["end"])
    here = own & talk
    print(
        f"{c['id']:8s} voice {lufs(vp[here].mean()):6.1f}   music behind {lufs(mp[here].mean()):6.1f} (loudest second {lufs(uniform_filter1d(np.where(here, mp, 0), 10)).max():6.1f})   between lines {lufs(mp[own & ~talk].mean()):6.1f}"
    )

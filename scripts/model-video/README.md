# The film on the model

The film at the bottom of the overview explains in ten minutes where the figures of the site come from: how the Sun changes the air, how the air brings a satellite down, how that is measured on real satellites, how the model predicts it and how it was tested. The files that the site serves are in [`public/video/`](../../public/video).

It is all made with code. A web page draws each frame, a synthetic voice reads the script, and the music is composed by a program. Any number, sentence or drawing can be changed without starting again.

## What does what

| File | |
|---|---|
| `script.mjs` | The text, in ten chapters. `say` is how a line is read aloud when it differs from how it is written, and `rest` is how long to wait after a sentence when the picture needs time. |
| `scenes/` | One file per chapter, with its drawings. They ask when each word is said (`said("s1", "expands")`), so the picture follows the voice if the script changes. |
| `engine.js`, `space.js`, `flight.js`, `parts.js` | What the scenes share: text, charts and colours; the Earth, the satellites and the air in 3D; the satellite in flight; the smaller pieces. |
| `main.js`, `stage.html` | The page. `window.frame(t)` draws the second `t`, always the same way. |
| `data.py`, `quiet.mjs` | Take the figures from the research repository and check 52 of those that the narrator says. They stop if one does not match. |
| `narrator.py`, `speak.py`, `hear.py`, `choose.py`, `voice.py` | The voice: make it, read each line three times, listen to the takes, choose one, and set the pace and the loudness. |
| `layout.mjs`, `timeline.mjs` | When each line and each word is said, and how long a finished drawing stays before the next one. |
| `music.py`, `mix.py` | The music and the sounds, and the mix with the voice. |
| `render.mjs`, `finish.mjs`, `captions.mjs` | The film, the files for the site, and the captions, chapters and transcript. |
| `look.mjs` | A sheet with a few moments, to check a drawing without rendering the film. |

## Changing something

Everything that is made or downloaded goes to one folder, here `tmp/model-video`, which Git ignores. Run this from the root of the repository.

```bash
W=tmp/model-video; M=scripts/model-video
export PLAYWRIGHT=/path/to/playwright-core/index.mjs    # draws with the Chromium that Playwright installs
```

**A drawing.** Look at it first, and then make the film. A moment is a second (`40.5`), a range with its step (`20-30:2`) or a line of the script with an offset (`p3+1.5`).

```bash
node $M/look.mjs $W trial p3+1.5 20-30:2     # writes $W/looks/trial.jpg
node $M/render.mjs $W $W/film.mkv            # some 4 minutes on an M4 Pro
node $M/finish.mjs $W                        # some 2 minutes more, writes in public/video/
npm test
```

**A sentence.** Change it in `script.mjs`, delete its takes from `$W/takes` and its entries from `$W/heard.json`, and go on from step 3 below, without `narrator.py`. Give `choose.py` the names of the lines that changed (`--only k4 k5`), so that the others keep the take they had. The times of everything after it move, so the music and the film have to be made again.

**A pause.** The next drawing comes 0.4 seconds before the next line, so a drawing that is finished with the last word needs a longer pause to be seen, about a second. The pauses after each line are in `layout.mjs`, and those between two sentences of a line are its `rest`. After changing a `rest`, run `lines.mjs` and `voice.py`, and then step 4.

## From the beginning

Python needs numpy, scipy and Pillow. The voice runs on a Mac with Apple silicon and needs `mlx-audio` 0.6.13, `mlx-whisper` 0.4.3 and `soundfile`; its models take some 10 GB. `ffmpeg` needs libx264. `<lab>` is the research repository.

```bash
# 1. Pictures and typeface
python3 $M/earth.py $W
node $M/sun.mjs $W/sun
npm pack @fontsource-variable/inter@6.0.1 --pack-destination $W && tar xzf $W/fontsource-variable-inter-6.0.1.tgz -C $W
cp $W/package/files/inter-latin-opsz-normal.woff2 $W/assets/inter.woff2
cp $W/package/files/inter-greek-opsz-normal.woff2 $W/assets/inter-greek.woff2

# 2. Figures
PYTHONDONTWRITEBYTECODE=1 PYTHONPATH=<lab>/research/.venv/lib/python3.12/site-packages python3 $M/data.py <lab> $W/data.json

# 3. Voice
node $M/lines.mjs > $W/lines.json
python3 $M/narrator.py $W/narrator.wav
python3 $M/speak.py $W/lines.json $W/narrator.wav $W/takes
python3 $M/hear.py $W/lines.json $W/takes $W/heard.json
python3 $M/choose.py $W/heard.json $W/takes $W/narrator.wav $W/chosen.json
python3 $M/voice.py $W/lines.json $W/heard.json $W/chosen.json $W/takes $W/voice $W/spoken.json

# 4. Times, music and mix
node $M/timeline.mjs $W/spoken.json > $W/timeline.json
python3 $M/music.py $W/timeline.json $W/audio
python3 $M/mix.py $W/timeline.json $W/voice $W/audio

# 5. Film, files for the site and captions
node $M/render.mjs $W $W/film.mkv
node $M/finish.mjs $W
node $M/captions.mjs $W/timeline.json public/video src/components/mission/model-video.json
npm test
```

`npm test` checks that the film, the captions, the chapters and the text of the page still say the same.

## What must stay out of the repository

`data.json` holds the altitude of Sentinel-3A day by day. It comes from public orbits, which must not be passed on.

## Where things come from

- **Figures.** The report of the research repository. The density of the air comes from NRLMSIS 2.0, whose [licence](../../README.md#data-files-of-the-drag-forecast) only allows academic, non-commercial use.
- **Voice.** Made from a written description with [Qwen3-TTS](https://github.com/QwenLM/Qwen3-TTS) (Apache 2.0). It copies nobody. The credits say that it is synthetic.
- **Music and sounds.** Composed for the film in `music.py`, without samples.
- **Pictures of the Sun.** Courtesy of NASA/SDO and the AIA, EVE, and HMI science teams.
- **Maps of the Earth.** NASA Blue Marble and Black Marble.
- **Typeface.** Inter (SIL Open Font License 1.1).

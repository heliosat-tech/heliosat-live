"""Makes the narrator's voice out of a written description. It is nobody's voice: no recording of a person goes in.

    narrator.py narrator.wav        → narrator.wav, and narrator.txt with what it says

speak.py repeats this voice in every line of the script. Another number in SEED gives another narrator."""

import sys
from pathlib import Path
import mlx.core as mx, numpy as np, soundfile as sf
from mlx_audio.tts.utils import load_model

SEED = 2
WHO = (
    "A British male documentary narrator in his forties with a warm, low, steady voice. Standard southern British accent. "
    "Calm, curious and clear, unhurried, with natural pauses."
)
SAYS = (
    "Eight hundred kilometres above the ground, this satellite looks as if it were flying through nothing. It is not. "
    "There is still a little air up there, and the satellite crosses it at more than seven kilometres per second. "
    "That air slows it down, so day after day its orbit sinks. To climb back, it has to fire its thrusters and burn propellant. "
    "And when the propellant runs out, the mission is over."
)

out = Path(sys.argv[1])
model = load_model("mlx-community/Qwen3-TTS-12Hz-1.7B-VoiceDesign-bf16")
mx.random.seed(SEED)
pieces = list(model.generate_voice_design(text=SAYS, language="English", instruct=WHO))
audio = np.concatenate([np.array(p.audio) for p in pieces])
sf.write(out, audio, pieces[0].sample_rate)
out.with_suffix(".txt").write_text(SAYS)
print(f"{len(audio) / pieces[0].sample_rate:.0f} s of voice in {out}")

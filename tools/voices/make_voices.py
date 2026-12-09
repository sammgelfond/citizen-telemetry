"""Make the spoken alert lines shipped in web/public/voices (see README.md here).

    VENV/Scripts/python.exe tools/voices/make_voices.py MODELS_DIR [LINE_ID...]

Reads VOICE_SPEAKERS and VOICE_LINES from web/src/soundAlerts.ts (through Node), speaks every
line with Kokoro (kokoro-onnx, Apache-2.0 model and voices), trims the silence around it, brings
it to an even loudness and writes web/public/voices/<speaker>/<line>.ogg (Opus). Give line ids to
remake only those. Run it from its own venv, never the app's: Kokoro is not bundled with the app.
"""
import json
import subprocess
import sys
from pathlib import Path

import numpy as np
import soundfile as sf
from kokoro_onnx import Kokoro

ROOT = Path(__file__).resolve().parents[2]
OUT = ROOT / "web" / "public" / "voices"
TARGET_RMS = 0.1
PEAK = 0.95
SILENCE = 0.01
PADDING_S = 0.04

DUMP = """
import("./web/src/soundAlerts.ts").then(({ VOICE_SPEAKERS, VOICE_LINES }) =>
  console.log(JSON.stringify({ speakers: VOICE_SPEAKERS, lines: VOICE_LINES }))
);
"""


def catalogue() -> dict:
    node = subprocess.run(
        ["node", "--experimental-strip-types", "--no-warnings", "--input-type=module", "-e", DUMP],
        cwd=ROOT,
        capture_output=True,
        text=True,
        encoding="utf-8",
        check=True,
    )
    return json.loads(node.stdout)


def tidy(samples: np.ndarray, rate: int) -> np.ndarray:
    """Silence trimmed (a little kept), loudness evened, peaks kept under PEAK."""
    loud = np.flatnonzero(np.abs(samples) > SILENCE)
    if loud.size:
        pad = int(PADDING_S * rate)
        samples = samples[max(0, loud[0] - pad) : loud[-1] + pad]
    rms = float(np.sqrt(np.mean(samples**2))) or 1.0
    samples = samples * (TARGET_RMS / rms)
    peak = float(np.max(np.abs(samples))) or 1.0
    if peak > PEAK:
        samples = samples * (PEAK / peak)
    return samples.astype(np.float32)


def main() -> None:
    if len(sys.argv) < 2:
        raise SystemExit(__doc__)
    models = Path(sys.argv[1])
    only = set(sys.argv[2:])
    data = catalogue()
    kokoro = Kokoro(str(models / "kokoro-v1.0.onnx"), str(models / "voices-v1.0.bin"))
    known = set(kokoro.get_voices())
    for speaker in data["speakers"]:
        voice = speaker["kokoro"]
        if voice not in known:
            raise SystemExit(f"Kokoro has no voice {voice}")
        folder = OUT / speaker["id"]
        folder.mkdir(parents=True, exist_ok=True)
        lang = "en-gb" if voice.startswith("b") else "en-us"
        for line in data["lines"]:
            if only and line["id"] not in only:
                continue
            samples, rate = kokoro.create(line["text"], voice=voice, speed=1.0, lang=lang)
            sf.write(folder / f"{line['id']}.ogg", tidy(np.asarray(samples), rate), rate, format="OGG", subtype="OPUS")
        print(f"{speaker['id']}: {len(list(folder.glob('*.ogg')))} lines", flush=True)


if __name__ == "__main__":
    main()

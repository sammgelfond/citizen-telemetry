# Spoken alert lines

`web/public/voices/<speaker>/<line>.ogg` holds the lines an alert can say (ALERTS & SOUNDS →
VOICE). They are made once with [Kokoro](https://github.com/hexgrad/kokoro) through
[kokoro-onnx](https://github.com/thewh1teagle/kokoro-onnx) (model and voices under Apache-2.0)
and committed: the app only plays the files, and Kokoro is never bundled with it.

The lines and speakers live in `web/src/soundAlerts.ts` (`VOICE_LINES`, `VOICE_SPEAKERS`). A line
is fixed text, never a number. After adding or changing one, make its files again:

1. A venv of its own, outside the repo (not the app's `.venv`):

   ```sh
   py -3.14 -m venv VENV
   VENV/Scripts/python.exe -m pip install kokoro-onnx soundfile
   ```

2. The model files (about 350 MB), from the kokoro-onnx release `model-files-v1.0`, into a folder
   outside the repo: `kokoro-v1.0.onnx` and `voices-v1.0.bin`.

3. From the repo root (Node must be on the PATH: it reads the lines from the `.ts`):

   ```sh
   VENV/Scripts/python.exe tools/voices/make_voices.py MODELS_DIR            # every line
   VENV/Scripts/python.exe tools/voices/make_voices.py MODELS_DIR fuel-low   # only these
   ```

Each file is trimmed, brought to the same loudness and written as OGG Opus (about 8 KB a line).
`web/test/soundAlerts.test.mjs` fails when a line has no file for a speaker. Listen to new lines
before committing them: Kokoro sometimes stresses a word oddly; rewording the text usually helps.

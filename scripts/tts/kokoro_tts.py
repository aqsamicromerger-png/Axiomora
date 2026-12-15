#!/usr/bin/env python3
"""Free, local text-to-speech with Kokoro (Apache-2.0) via kokoro-onnx.

Usage: kokoro_tts.py --model kokoro-v1.0.onnx --voices voices-v1.0.bin --input jobs.json --out-dir DIR
jobs.json: {"voice": "af_heart", "speed": 1.0, "items": [{"id": "intro", "text": "..."}]}
Writes DIR/<id>.wav (24 kHz mono) and prints JSON {"items": [{"id", "file", "seconds"}]} on stdout.
"""
import argparse
import json
import os
import re
import sys

import soundfile as sf
from kokoro_onnx import Kokoro

SAFE_ID = re.compile(r"^[a-z0-9-]{1,40}$")


def main() -> int:
    p = argparse.ArgumentParser()
    p.add_argument("--model", required=True)
    p.add_argument("--voices", required=True)
    p.add_argument("--input", required=True)
    p.add_argument("--out-dir", required=True)
    a = p.parse_args()

    with open(a.input, encoding="utf-8") as f:
        job = json.load(f)
    voice = job.get("voice", "af_heart")
    speed = float(job.get("speed", 1.0))

    kokoro = Kokoro(a.model, a.voices)
    if voice not in kokoro.get_voices():
        print(f"Unknown voice: {voice}", file=sys.stderr)
        return 2

    results = []
    for item in job["items"]:
        if not SAFE_ID.match(item["id"]):
            print(f"Bad id: {item['id']!r}", file=sys.stderr)
            return 2
        audio, sr = kokoro.create(item["text"], voice=voice, speed=speed, lang="en-us")
        out = os.path.join(a.out_dir, f"{item['id']}.wav")
        sf.write(out, audio, sr)
        results.append({"id": item["id"], "file": out, "seconds": round(len(audio) / sr, 3)})
        print(f"voiced {item['id']}: {len(audio) / sr:.1f}s", file=sys.stderr)

    json.dump({"items": results}, sys.stdout)
    return 0


if __name__ == "__main__":
    sys.exit(main())

#!/usr/bin/env python3
"""Ssenarinin çatışmayan səs fayllarını ElevenLabs API ilə yaradır (voiceover/<name>/<id>.mp3).
Açar: TUTORIAL_ELEVEN_KEY mühit dəyişəni və ya macOS Keychain «wcu-tutorials-elevenlabs». Mövcud fayllar toxunulmur — yanında <id>.txt (səsləndirilən mətn) varsa və mətn dəyişibsə, klip yenidən yaradılır.
"""

import json
import os
import subprocess
import sys
import urllib.request

sc_path = sys.argv[1]
sc = json.load(open(sc_path))
d = json.load(open(os.path.join(os.path.dirname(__file__), "scenarios", "_defaults.json")))
key = (
    os.environ.get("TUTORIAL_ELEVEN_KEY")
    or subprocess.run(
        ["security", "find-generic-password", "-s", "wcu-tutorials-elevenlabs", "-w"], capture_output=True, text=True
    ).stdout.strip()
)
voice = sc.get("elevenVoice") or d["elevenVoice"]
model = (sc.get("elevenModel") or d["elevenModel"])[0]
out = os.path.join(os.path.dirname(__file__), "voiceover", sc["name"])
os.makedirs(out, exist_ok=True)
total = 0
for s in sc["steps"]:
    f = os.path.join(out, s["id"] + ".mp3")
    txt = os.path.join(out, s["id"] + ".txt")
    if not s.get("say"):
        continue
    if os.path.exists(f):
        if not os.path.exists(txt) or open(txt).read() == s["say"]:
            continue
        print("mətn dəyişib:", s["id"])
    req = urllib.request.Request(
        f"https://api.elevenlabs.io/v1/text-to-speech/{voice}?output_format=mp3_44100_128",
        data=json.dumps({"text": s["say"], "model_id": model, "language_code": "az"}).encode(),
        headers={"xi-api-key": key, "content-type": "application/json", "accept": "audio/mpeg"},
    )
    open(f, "wb").write(urllib.request.urlopen(req).read())
    open(txt, "w").write(s["say"])
    total += len(s["say"])
    print(
        s["id"],
        subprocess.run(
            ["ffprobe", "-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", f],
            capture_output=True,
            text=True,
        ).stdout.strip(),
    )
print("simvol:", total)

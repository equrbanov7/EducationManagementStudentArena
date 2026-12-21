#!/usr/bin/env python3
"""Çəkilmiş kadrları diktor mətni ilə birləşdirib filmi yığır.

    python films/render.py <ssenari.json> <çəkiliş qovluğu> <çıxış qovluğu> [--engine edge|eleven]

Mətndəki {a}, {b} … nişanları hərəkətin hansı sözdə baş verəcəyini göstərir: səs mühərrikinin
hərf vaxtlarından həmin söz tapılır və kursor ora söz deyiləndə çatır. `edge` qaralama üçündür
(pulsuz), `eleven` yekun səsdir. Səs mətnə görə keşlənir — dəyişməyən abzas təkrar alınmır.
"""

import argparse
import base64
import hashlib
import json
import math
import os
import re
import subprocess
import sys
import urllib.error
import urllib.request
from collections import OrderedDict
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw, ImageFilter

ROOT = Path(__file__).resolve().parents[1]
DEFAULTS = json.loads((ROOT / "scenarios/_defaults.json").read_text())
FPS, WIDTH, HEIGHT = 30, 1920, 1080
CHAPTER_GAP = 0.95
MARK = re.compile(r"\{(\w+)\}")
TAG = re.compile(r"\[[^\]]*\]\s*")


# ── Səs ─────────────────────────────────────────────────────────────────────
def split_marks(say):
    """(nişansız mətn, {nişan: mətndəki mövqe})."""
    text, marks, last = "", {}, 0
    for m in MARK.finditer(say):
        text += say[last : m.start()]
        marks[m.group(1)] = len(text)
        last = m.end()
    return text + say[last:], marks


def probe(path):
    out = subprocess.check_output(
        ["ffprobe", "-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", str(path)], text=True
    )
    return float(out.strip())


def speak_edge(text, cache):
    """Qaralama: edge-tts söz vaxtları ilə (layihənin tutorials/.venv mühitində)."""
    plain = TAG.sub("", text)
    sig = hashlib.sha256(("edge2" + plain).encode()).hexdigest()[:24]
    mp3, js = cache / f"{sig}.mp3", cache / f"{sig}.json"
    if not js.exists():
        code = (
            "import asyncio,edge_tts,json,sys\n"
            "async def go():\n"
            " c=edge_tts.Communicate(sys.argv[1],sys.argv[2],rate=sys.argv[3],boundary='WordBoundary');w=[]\n"
            " with open(sys.argv[4],'wb') as f:\n"
            "  async for x in c.stream():\n"
            "   if x['type']=='audio': f.write(x['data'])\n"
            "   elif x['type']=='WordBoundary': w.append([x['text'],x['offset']/1e7,x['duration']/1e7])\n"
            " print(json.dumps(w))\n"
            "asyncio.run(go())\n"
        )
        py = os.environ.get("EDGE_PYTHON", str(ROOT / ".venv/bin/python"))
        out = subprocess.check_output([py, "-c", code, plain, DEFAULTS["voice"], "+0%", str(mp3)], text=True)
        js.write_text(out)
    words, offset, times = json.loads(js.read_text()), 0, []
    shift = len(text) - len(plain)
    for word, start, _ in words:
        at = plain.find(word, offset)
        if at >= 0:
            times.append((at + shift, start))
            offset = at + len(word)
    return mp3, times


def speak_eleven(text, cache):
    voice, model = DEFAULTS["elevenVoice"], DEFAULTS["elevenModel"][0]
    sig = hashlib.sha256((voice + model + text).encode()).hexdigest()[:24]
    mp3, js = cache / f"{sig}.mp3", cache / f"{sig}.json"
    if not js.exists():
        key = subprocess.check_output(
            ["security", "find-generic-password", "-s", "wcu-tutorials-elevenlabs", "-w"], text=True
        ).strip()
        request = urllib.request.Request(
            f"https://api.elevenlabs.io/v1/text-to-speech/{voice}/with-timestamps?output_format=mp3_44100_128",
            data=json.dumps({"text": text, "model_id": model, "language_code": "az"}).encode(),
            headers={"xi-api-key": key, "Content-Type": "application/json"},
        )
        try:
            with urllib.request.urlopen(request, timeout=180) as response:
                result = json.load(response)
        except urllib.error.HTTPError as error:
            raise SystemExit(f"ElevenLabs {error.code}: {error.read().decode()[:300]}") from None
        mp3.write_bytes(base64.b64decode(result["audio_base64"]))
        js.write_text(json.dumps(result["alignment"]))
        print("  səs alındı:", len(text), "simvol", flush=True)
    a = json.loads(js.read_text())
    chars = "".join(a["characters"])
    shift = text.find(chars[:12]) if text.find(chars[:12]) > 0 else 0
    return mp3, [(i + shift, t) for i, t in enumerate(a["character_start_times_seconds"])]


def time_at(times, position):
    """Mətn mövqeyinin deyildiyi an."""
    best = 0.0
    for at, t in times:
        if at > position:
            break
        best = t
    return best


def quiet_point(mp3, start, end):
    """İki abzas arasında ən sakit an: səs məhz orada bölünür, heç bir söz kəsilmir."""
    raw = subprocess.check_output(["ffmpeg", "-v", "error", "-ss", f"{start:.3f}", "-t", f"{end - start:.3f}", "-i", str(mp3),
                                   "-f", "s16le", "-ac", "1", "-ar", "16000", "-"])  # fmt: skip
    wave = np.frombuffer(raw, np.int16).astype(np.float32)
    size = 640
    if len(wave) <= size:
        return (start + end) / 2
    power = np.convolve(wave**2, np.ones(size), "valid")
    return start + (int(power.argmin()) + size / 2) / 16000


def speak_chapter(speak, texts, cache):
    """Fəsil bütöv səsləndirilir ki, intonasiya abzasdan-abzasa axsın; sonra abzaslara bölünür."""
    full = "\n".join(texts)
    mp3, times = speak(full, cache)
    starts = [sum(len(t) + 1 for t in texts[:i]) for i in range(len(texts))]
    cuts = [0.0]
    for at in starts[1:]:
        begin = time_at(times, at)
        cuts.append(quiet_point(mp3, max(cuts[-1], begin - 0.5), begin + 0.02))
    cuts.append(probe(mp3))
    return mp3, [
        (a, b, [(p - at, t - a) for p, t in times if at <= p <= at + len(text)])
        for at, text, a, b in zip(starts, texts, cuts, cuts[1:], strict=False)
    ]


def bought(texts, cache):
    """Bu mətn ElevenLabs səsi ilə artıq alınıbmı (keşdədirmi)."""
    sig = hashlib.sha256((DEFAULTS["elevenVoice"] + DEFAULTS["elevenModel"][0] + "\n".join(texts)).encode()).hexdigest()
    return (cache / f"{sig[:24]}.json").exists()


def voice_plan(texts, cache):
    """Fəsli hissələrə bölür: [(səsin tam mətni, götürüləcək abzaslar)].

    Fəsil bütöv alınıbsa, bir hissədir. Alınmayıbsa, eyni abzas başqa filmin fəslində artıq
    səsləndirilibsə, oradan kəsilir; yalnız yeni abzaslar (ardıcılları birlikdə) alınır.
    """
    if bought(texts, cache):
        return [(texts, range(len(texts)))]
    library = {}
    for script in sorted((Path(__file__).parent / "scripts").glob("*.json")):
        for chapter in json.loads(script.read_text())["chapters"]:
            said = [split_marks(beat["say"])[0] for beat in chapter["beats"]]
            if any(text in texts for text in said) and bought(said, cache):
                for i, text in enumerate(said):
                    library.setdefault(text, (said, i))
    plan = []
    for text in texts:
        if text in library:
            said, i = library[text]
            plan.append((said, [i]))
        elif plan and plan[-1][2:]:
            plan[-1][0].append(text)
            plan[-1][1].append(len(plan[-1][1]))
        else:
            plan.append(([text], [0], True))
    return [part[:2] for part in plan]


# ── Hərəkətlərin zaman xətti ────────────────────────────────────────────────
def travel(a, b):
    return min(1.15, max(0.5, 0.42 + math.dist(a, b) / 1350))


def lead(events, cursor):
    """Başlanğıcdan sözün üstünə düşməli ana qədər vaxt: son klik; klik yoxdursa, kursorun son dayanacağı."""
    total, pos, scroll, stop, click = 0.0, cursor, None, None, None
    for e in events:
        if e["k"] == "move":
            total += travel(pos, (e["x"], e["y"]))
            pos, stop = (e["x"], e["y"]), total
        elif e["k"] == "seq":
            scroll = total + 0.25 if scroll is None else scroll
            total += len(e["imgs"]) / e["fps"]
        elif e["k"] == "click":
            total += 0.36
            click = total - 0.2
        elif e["k"] == "wait":
            total += e["s"]
    return next((v for v in (click, stop, scroll) if v is not None), 0.0)


class Timeline:
    """Hər kanal üçün açar kadrlar: şəkil, çərçivə, kursor, klik, vurğu."""

    def __init__(self):
        self.images, self.moves, self.clicks, self.rings = [], [], [], []
        self.cursor = (700, 380)
        self.free = 0.0

    def picture(self, t, img, bar, fade=0):
        self.images.append((t, img, bar, fade))

    def play(self, events, anchor, earliest=0.0):
        t = max(self.free, earliest, anchor - lead(events, self.cursor))
        for e in events:
            if e["k"] == "still":
                self.picture(t, e["img"], e["bar"], e["fade"])
            elif e["k"] == "move":
                goal, d = (e["x"], e["y"]), travel(self.cursor, (e["x"], e["y"])) * (0.7 if t > anchor + 0.4 else 1)
                self.moves.append((t, t + d, self.cursor, goal, e["cursor"]))
                self.cursor, t = goal, t + d
            elif e["k"] == "click":
                t += 0.16
                self.clicks.append((t, *self.cursor))
                t += 0.20
            elif e["k"] == "seq":
                # Səhifə sürüşəndə çərçivə köhnə yerində qalmasın.
                self.rings = [(a, min(b, t + 0.1), *box) for a, b, *box in self.rings]
                # Nitq artıq irəlidədirsə, yazı (və kursor) sürətlənir ki, səssiz fasilə qalmasın.
                fps = e["fps"] * (2 if t > anchor + 0.4 else 1)
                for i, img in enumerate(e["imgs"]):
                    self.picture(t + i / fps, img, e["bar"])
                t += len(e["imgs"]) / fps
            elif e["k"] == "ring":
                self.rings.append((t + 0.1, t + 0.1 + e["s"], e["x"], e["y"], e["w"], e["h"]))
            elif e["k"] == "wait":
                t += e["s"]
        self.free = t + 0.12
        return t

    def breathe(self, duration):
        """İzah uzananda ekran donmuş görünməsin: kursor dayandığı yerin ətrafında yüngülcə tərpənir."""
        busy = sorted([t for t, *_ in self.images] + [t for t, *_ in self.clicks] + [m[0] for m in self.moves])
        moves = []
        for i, (start, end, a, b, kind) in enumerate(self.moves):
            if moves and math.dist(moves[-1][3], a) < 40:
                a = moves[-1][3]
            moves.append((start, end, a, b, kind))
            t, spot, side = end, b, 1
            while True:
                following = next((x for x in busy if x > t + 0.01), duration)
                # Növbəti hadisə klikdirsə, kursor yerində qalmalıdır.
                if following - t < 3.4 or (i + 1 < len(self.moves) and t > self.moves[i + 1][0]):
                    break
                if any(abs(c[0] - following) < 0.01 for c in self.clicks):
                    break
                goal = (b[0] + 13 * side, b[1] + 7 * side) if spot == b else b
                moves.append((t + 2.1, t + 3.0, spot, goal, kind))
                spot, side, t = goal, -side, t + 3.0
        self.moves = moves


# ── Kadr yığımı ─────────────────────────────────────────────────────────────
class Painter:
    def __init__(self, shots, frame):
        self.dir, self.scale, self.bar = shots, frame["scale"], round(frame["bar"] * frame["scale"])
        self.cache = OrderedDict()
        self.cursors = {name: self.draw_cursor(name) for name in ("arrow", "hand", "text")}

    def screen(self, img, bar):
        key = (img, bar)
        if key not in self.cache:
            if bar is None:  # giriş slaydı: bütöv kadr, brauzer çərçivəsi və kursor yoxdur
                self.cache[key] = np.asarray(Image.open(self.dir / img).convert("RGB"))
                return self.cache[key]
            canvas = np.empty((HEIGHT, WIDTH, 3), np.uint8)
            canvas[: self.bar] = np.asarray(Image.open(self.dir / bar).convert("RGB"))[: self.bar, :WIDTH]
            canvas[self.bar :] = np.asarray(Image.open(self.dir / img).convert("RGB"))[: HEIGHT - self.bar, :WIDTH]
            self.cache[key] = canvas
            while len(self.cache) > 12:
                self.cache.popitem(last=False)
        self.cache.move_to_end(key)
        return self.cache[key]

    def draw_cursor(self, kind):
        k, size = 4, 64
        big = Image.new("RGBA", (size * k, size * k), (0, 0, 0, 0))
        d = ImageDraw.Draw(big)

        def poly(points, s, ox=10, oy=8):
            return [((x * s + ox) * k, (y * s + oy) * k) for x, y in points]

        if kind == "text":
            for w, fill in ((5, "white"), (2, "black")):
                d.line([(32 * k, 16 * k), (32 * k, 46 * k)], fill=fill, width=w * k)
                for y in (16, 46):
                    d.line([(26 * k, y * k), (38 * k, y * k)], fill=fill, width=w * k)
            hot = (32, 31)
        elif kind == "hand":
            shape = [(9, 1), (12, 1), (13, 3), (13, 12), (14, 10.5), (17, 10.5), (18, 12), (19, 11.5), (21.5, 12), (22, 14),
                     (23, 13.5), (25, 14.5), (25.5, 17), (25.5, 22), (23, 28), (23, 31), (11, 31), (11, 29), (4, 20),
                     (1.5, 16.5), (3, 14.5), (5.5, 15), (8, 18), (8, 3)]  # fmt: skip
            pts = poly(shape, 1.25)
            d.polygon(pts, fill="white")
            d.line(pts + pts[:2], fill="black", width=round(2.1 * k), joint="curve")
            hot = (10 + 10.5 * 1.25, 8 + 1.25)
        else:
            shape = [(0, 0), (0, 22), (5.2, 17.2), (8.9, 25.6), (12.6, 24), (9, 15.8), (16, 15.4)]
            pts = poly(shape, 1.35)
            d.polygon(pts, fill="black")
            d.line(pts + pts[:2], fill="white", width=round(2.4 * k), joint="curve")
            hot = (10, 8)
        shadow = Image.new("RGBA", big.size, (0, 0, 0, 0))
        shadow.paste((0, 0, 0, 95), mask=big.getchannel("A"))
        shadow = shadow.filter(ImageFilter.GaussianBlur(2.2 * k))
        out = Image.new("RGBA", big.size, (0, 0, 0, 0))
        out.alpha_composite(shadow, (1 * k, 3 * k))
        out.alpha_composite(big)
        small = np.asarray(out.resize((size, size), Image.Resampling.LANCZOS)).astype(np.float32)
        return small[..., :3], small[..., 3:] / 255, hot

    def blend(self, frame, rgb, alpha, x, y):
        h, w = alpha.shape[:2]
        x0, y0, x1, y1 = max(0, x), max(0, y), min(WIDTH, x + w), min(HEIGHT, y + h)
        if x0 >= x1 or y0 >= y1:
            return
        a = alpha[y0 - y : y1 - y, x0 - x : x1 - x]
        part = frame[y0:y1, x0:x1]
        source = rgb[y0 - y : y1 - y, x0 - x : x1 - x] if isinstance(rgb, np.ndarray) and rgb.ndim == 3 else rgb
        part[:] = (part * (1 - a) + source * a).astype(np.uint8)

    def point(self, x, y):
        return x * self.scale, y * self.scale + self.bar

    def ripple(self, frame, x, y, t):
        cx, cy = self.point(x, y)
        r = 10 + 30 * t
        box = 46
        yy, xx = np.mgrid[-box:box, -box:box]
        dist = np.hypot(xx, yy)
        alpha = np.clip(2.6 - np.abs(dist - r), 0, 1) * (1 - t) * 0.9 + np.clip(r - dist, 0, 1) * 0.16 * (1 - t)
        self.blend(frame, np.array([37, 99, 235], np.float32), alpha[..., None], round(cx) - box, round(cy) - box)

    def ring(self, frame, x, y, w, h, strength):
        cx, cy = self.point(x - 5, y - 5)
        W, H = round((w + 10) * self.scale), round((h + 10) * self.scale)
        pad = 6
        mask = Image.new("L", (W + 2 * pad, H + 2 * pad), 0)
        ImageDraw.Draw(mask).rounded_rectangle((pad, pad, W + pad, H + pad), radius=14, outline=255, width=4)
        alpha = np.asarray(mask.filter(ImageFilter.GaussianBlur(0.8))).astype(np.float32)[..., None] / 255 * strength
        self.blend(frame, np.array([37, 99, 235], np.float32), alpha, round(cx) - pad, round(cy) - pad)


def ease(t):
    return t * t * t * (t * (6 * t - 15) + 10)


def cursor_at(moves, t, index):
    while index + 1 < len(moves) and moves[index + 1][0] <= t:
        index += 1
    if not moves or t < moves[0][0]:
        return (700, 380), "arrow", index
    start, end, a, b, kind = moves[index]
    if t >= end:
        return b, kind, index
    e = ease((t - start) / (end - start))
    bend = min(26, math.dist(a, b) * 0.05) * math.sin(math.pi * e)
    length = math.dist(a, b) or 1
    nx, ny = -(b[1] - a[1]) / length, (b[0] - a[0]) / length
    return (
        (a[0] + (b[0] - a[0]) * e + nx * bend, a[1] + (b[1] - a[1]) * e + ny * bend),
        (kind if e > 0.93 or length < 40 else "arrow"),
        index,
    )


def draw(line, painter, duration, command):
    encoder = subprocess.Popen(command, stdin=subprocess.PIPE)
    images = sorted(line.images, key=lambda r: r[0])
    pi, mi, last, data = 0, 0, None, b""
    for n in range(math.ceil(duration * FPS)):
        t = n / FPS
        while pi + 1 < len(images) and images[pi + 1][0] <= t + 1e-6:
            pi += 1
        start, img, bar, fade = images[pi]
        mix = 1.0
        if fade and pi and (t - start) * FPS < fade:
            mix = ((t - start) * FPS + 1) / (fade + 1)
            mix = round(mix * mix * (3 - 2 * mix), 3)
        (x, y), kind, mi = cursor_at(line.moves, t, mi)
        ripples = [(cx, cy, round((t - c) / 0.5, 3)) for c, cx, cy in line.clicks if 0 <= t - c < 0.5]
        rings = [
            (rx, ry, rw, rh, round(min(1, (t - a) / 0.22, (b - t) / 0.35), 3))
            for a, b, rx, ry, rw, rh in line.rings
            if a < t < b
        ]
        state = (img, bar, mix, round(x, 2), round(y, 2), kind, tuple(ripples), tuple(rings), pi if mix < 1 else 0)
        if state != last:
            frame = painter.screen(img, bar).copy()
            if mix < 1:
                before = painter.screen(images[pi - 1][1], images[pi - 1][2])
                frame = (before * (1 - mix) + frame * mix).astype(np.uint8)
            for ring in rings:
                painter.ring(frame, *ring)
            for ripple in ripples:
                painter.ripple(frame, *ripple)
            if bar is not None:
                rgb, alpha, hot = painter.cursors[kind]
                px, py = painter.point(x, y)
                painter.blend(frame, rgb, alpha, round(px - hot[0]), round(py - hot[1]))
            data, last = frame.tobytes(), state
        encoder.stdin.write(data)
    encoder.stdin.close()
    if encoder.wait():
        raise SystemExit("ffmpeg alınmadı")


# ── Altyazı və fəsillər ─────────────────────────────────────────────────────
def stamp(t, sep=","):
    ms = max(0, round(t * 1000))
    return f"{ms // 3600000:02}:{ms // 60000 % 60:02}:{ms // 1000 % 60:02}{sep}{ms % 1000:03}"


def cues(text, times, start, duration):
    """Cümlələr ən çox ~84 simvolluq hissələrə bölünür, vaxt səsin özündəndir."""
    out, pos = [], 0
    for sentence in re.findall(r"[^.!?…]+[.!?…]+[»\"]?\s*|[^.!?…]+$", text):
        words, piece, at = re.findall(r"\S+\s*", sentence), "", pos
        for w in words:
            if piece and (len(piece) + len(w.strip()) > 84 or (len(piece) > 46 and piece.rstrip()[-1] in ",:;—")):
                out.append((at, piece))
                at += len(piece)
                piece = ""
            piece += w
        if piece:
            out.append((at, piece))
        pos += len(sentence)
    rows = []
    for i, (at, piece) in enumerate(out):
        clean = TAG.sub("", piece).strip()
        if not clean:
            continue
        begin = start + time_at(times, at)
        end = start + (time_at(times, out[i + 1][0]) if i + 1 < len(out) else duration)
        rows.append((begin, max(begin + 0.6, end) - 0.03, clean))
    return rows


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("script", type=Path)
    parser.add_argument("shots", type=Path, nargs="?")
    parser.add_argument("output", type=Path, nargs="?")
    parser.add_argument("--cost", action="store_true", help="yalnız neçə simvol səs alınacağını göstər")
    parser.add_argument("--engine", choices=("edge", "eleven"), default="edge")
    parser.add_argument("--cache", type=Path, default=ROOT / "out/film-voice")
    parser.add_argument("--only", nargs="*")
    args = parser.parse_args()
    film = json.loads(args.script.read_text())
    if args.cost:
        total = 0
        for chapter in film["chapters"]:
            texts = [split_marks(beat["say"])[0] for beat in chapter["beats"]]
            new = [said for said, _ in voice_plan(texts, args.cache) if not bought(said, args.cache)]
            if new:
                total += (size := sum(len("\n".join(said)) for said in new))
                print(f"  {chapter['id']}: {size}")
        print(f"{film['name']}: {total} simvol alınacaq")
        return
    shots = json.loads((args.shots / "shots.json").read_text())
    args.cache.mkdir(parents=True, exist_ok=True)
    args.output.mkdir(parents=True, exist_ok=True)
    speak = speak_eleven if args.engine == "eleven" else speak_edge
    line, clips, subtitles, chapters, t = Timeline(), [], [], [], 0.5
    for e in shots["opening"]:
        line.picture(0, e["img"], e["bar"])
    cabin = shots.get("cabinet")  # slayddan sonra yumşaq keçidlə açılan ilk kabinet kadrı
    for chapter in film["chapters"]:
        if cabin and "slide" not in chapter:
            line.picture(t - 0.5, cabin["img"], cabin["bar"], 14)
            cabin = None
        if args.only and chapter["id"] not in args.only:
            continue
        chapters.append({"start": round(0 if not chapters else t - 0.45, 3), "title": chapter["title"],
                         "section": chapter["section"], "menu": "slide" not in chapter, "covers": chapter.get("covers", [])})  # fmt: skip
        lines = [split_marks(beat["say"]) for beat in chapter["beats"]]
        texts = [text for text, _ in lines]
        parts = []
        for said, wanted in voice_plan(texts, args.cache) if args.engine == "eleven" else [(texts, range(len(texts)))]:
            mp3, pieces = speak_chapter(speak, said, args.cache)
            parts += [(mp3, *pieces[i]) for i in wanted]
        for i, ((text, marks), (mp3, cut, stop, times)) in enumerate(zip(lines, parts, strict=True)):
            if i and mp3 != parts[i - 1][0]:
                t += 0.35  # başqa fəsildən götürülən səsin qarşısında təbii nəfəs
            length = stop - cut
            clips.append((t, mp3, cut, stop))
            subtitles += cues(text, times, t, length)
            events = shots["beats"][f"{chapter['id']}/{i}"]
            if set(events) - set(marks):
                raise SystemExit(f"{chapter['id']}/{i}: mətndə nişan yoxdur {set(events) - set(marks)}")
            done = t
            for mark in sorted(events, key=lambda m: marks[m]):
                target = t + time_at(times, marks[mark])
                done = line.play(events[mark], target, t - 1.4)
                clicks = [c[0] for c in line.clicks if c[0] >= target - 4]
                late = (clicks[-1] if clicks and any(e["k"] == "click" for e in events[mark]) else done) - target
                if late > 2.2:
                    print(f"  yubanma {chapter['id']}/{i} {{{mark}}}: {late:.1f} s")
            if done - t - length > 0.8:
                print(f"  fasilə {chapter['id']}/{i}: görüntü nitqdən {done - t - length:.1f} s uzundur")
            t = max(t + length, done - 0.8) + chapter["beats"][i].get("gap", 0)
        t += CHAPTER_GAP
    duration = t + 1.2
    name = film["name"]
    srt = args.output / f"{name}.srt"
    srt.write_text("\n".join(f"{i}\n{stamp(a)} --> {stamp(b)}\n{s}\n" for i, (a, b, s) in enumerate(subtitles, 1)))
    vtt = "\n".join(f"{i}\n{stamp(a, '.')} --> {stamp(b, '.')}\n{s}\n" for i, (a, b, s) in enumerate(subtitles, 1))
    (args.output / f"{name}.vtt").write_text("WEBVTT\n\n" + vtt)
    esc = lambda s: re.sub(r"([\\=;#])", r"\\\1", s)  # noqa: E731
    meta = [";FFMETADATA1"]
    for i, c in enumerate(chapters):
        end = chapters[i + 1]["start"] if i + 1 < len(chapters) else duration
        meta += ["[CHAPTER]", "TIMEBASE=1/1000", f"START={round(c['start'] * 1000)}", f"END={round(end * 1000)}",
                 f"title={esc(c['title'])}"]  # fmt: skip
    ffmeta = args.output / "chapters.ffmeta"
    ffmeta.write_text("\n".join(meta) + "\n")
    line.breathe(duration)
    silent = args.output / "silent.mp4"
    draw(line, Painter(args.shots, shots["frame"]), duration, [
        "ffmpeg", "-v", "error", "-y", "-f", "rawvideo", "-pix_fmt", "rgb24", "-s", f"{WIDTH}x{HEIGHT}", "-r", str(FPS), "-i", "-",
        "-c:v", "libx264", "-preset", "medium", "-crf", "23", "-g", "150", "-pix_fmt", "yuv420p",
        "-color_primaries", "bt709", "-color_trc", "bt709", "-colorspace", "bt709", "-vf", "scale=out_color_matrix=bt709:out_range=tv",
        str(silent),
    ])  # fmt: skip
    inputs, filters = [], []
    for i, (at, mp3, cut, stop) in enumerate(clips):
        inputs += ["-i", str(mp3)]
        filters.append(
            f"[{i + 1}:a]atrim={cut:.4f}:{stop:.4f},asetpts=PTS-STARTPTS,aresample=44100,adelay={round(at * 1000)}:all=1[a{i}]"
        )
    joined = "".join(f"[a{i}]" for i in range(len(clips)))
    filters.append(
        f"{joined}amix=inputs={len(clips)}:normalize=0:dropout_transition=0,loudnorm=I=-16:TP=-1.5:LRA=11,apad[v]"
    )
    mp4, k = args.output / f"{name}.mp4", len(clips) + 1
    subprocess.run([
        "ffmpeg", "-v", "error", "-y", "-i", str(silent), *inputs, "-i", str(srt), "-i", str(ffmeta),
        "-filter_complex", ";".join(filters), "-map", "0:v", "-map", "[v]", "-map", f"{k}:s", "-map_chapters", str(k + 1),
        "-t", f"{duration:.3f}", "-c:v", "copy", "-c:a", "aac", "-b:a", "112k", "-ac", "1", "-ar", "44100",
        "-c:s", "mov_text", "-metadata:s:s:0", "language=aze", "-movflags", "+faststart", str(mp4),
    ], check=True)  # fmt: skip
    silent.unlink()
    result = {key: film[key] for key in ("name", "title", "audience", "summary", "role")}
    result.update(duration=round(probe(mp4), 3), chapters=chapters, mp4=str(mp4.resolve()), srt=str(srt.resolve()),
                  characters=sum(len(split_marks(b["say"])[0]) for c in film["chapters"] for b in c["beats"]),
                  engine=args.engine)  # fmt: skip
    (args.output / "meta.json").write_text(json.dumps(result, ensure_ascii=False, indent=2))
    print(
        f"{name}: {len(chapters)} fəsil, {stamp(duration)[:8]}, {mp4.stat().st_size / 1e6:.1f} MB, {result['characters']} simvol"
    )


if __name__ == "__main__":
    sys.exit(main())

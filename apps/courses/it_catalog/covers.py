"""Sertifikatlı IT kursları üçün örtük şəkli (1200×600 PNG, Pillow) — 2026-12-03.

Hər istiqamətin öz iki rəngli diaqonal keçidi, yumşaq dairə naxışı, yuxarıda «SERTİFİKATLI KURS» etiketi, ortada
kursun qısa adı və altda sertifikat adı «nişanı». Şrift — ``static/fonts/DejaVuSans*`` (Azərbaycan hərfləri).
Deterministikdir (təsadüf yoxdur): eyni kurs → eyni şəkil.
"""

from __future__ import annotations

import io

from django.conf import settings

W, H = 1200, 600

PALETTES = {
    "frontend": ((79, 70, 229), (14, 165, 233)),
    "backend": ((15, 23, 42), (13, 148, 136)),
    "fullstack": ((124, 58, 237), (236, 72, 153)),
    "data": ((3, 105, 161), (16, 185, 129)),
    "ai": ((49, 46, 129), (168, 85, 247)),
    "security": ((17, 24, 39), (220, 38, 38)),
    "devops": ((12, 74, 110), (6, 182, 212)),
}
DEFAULT_PALETTE = ((30, 41, 59), (79, 70, 229))


def _font(size: int, bold: bool = True):
    from PIL import ImageFont

    name = "DejaVuSans-Bold.ttf" if bold else "DejaVuSans.ttf"
    return ImageFont.truetype(str(settings.BASE_DIR / "static" / "fonts" / name), size)


def _wrap(draw, text: str, font, width: int) -> list[str]:
    lines, current = [], ""
    for word in text.split():
        candidate = f"{current} {word}".strip()
        if current and draw.textlength(candidate, font=font) > width:
            lines.append(current)
            current = word
        else:
            current = candidate
    if current:
        lines.append(current)
    return lines


def cover_png(*, track: str, headline: str, certificate_title: str) -> bytes:
    from PIL import Image, ImageDraw

    start, end = PALETTES.get(track, DEFAULT_PALETTE)
    image = Image.new("RGB", (W, H))
    pixels = image.load()
    for y in range(H):
        for x in range(0, W, 2):
            t = (x / W) * 0.65 + (y / H) * 0.35
            color = tuple(int(start[i] + (end[i] - start[i]) * t) for i in range(3))
            pixels[x, y] = color
            if x + 1 < W:
                pixels[x + 1, y] = color

    overlay = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    shapes = ImageDraw.Draw(overlay)
    for cx, cy, r, alpha in ((1060, 90, 230, 34), (1130, 520, 160, 26), (120, 560, 140, 20), (900, 330, 70, 30)):
        shapes.ellipse((cx - r, cy - r, cx + r, cy + r), fill=(255, 255, 255, alpha))
    shapes.ellipse((960, 360, 1150, 550), outline=(246, 215, 122, 150), width=6)
    image = Image.alpha_composite(image.convert("RGBA"), overlay)

    draw = ImageDraw.Draw(image)
    eyebrow = "SERTİFİKATLI KURS  ·  QR İLƏ YOXLANILIR"
    draw.rounded_rectangle(
        (70, 64, 70 + int(draw.textlength(eyebrow, font=_font(22))) + 40, 110), 22, fill=(246, 215, 122)
    )
    draw.text((90, 74), eyebrow, font=_font(22), fill=(59, 42, 0))

    size = 64
    while size > 38:
        lines = _wrap(draw, headline, _font(size), 900)
        if len(lines) <= 3:
            break
        size -= 4
    y = 150
    for line in lines[:3]:
        draw.text((70, y), line, font=_font(size), fill=(255, 255, 255))
        y += int(size * 1.18)

    pill_font = _font(30)
    pill_w = int(draw.textlength(certificate_title, font=pill_font)) + 56
    top = H - 120
    draw.rounded_rectangle((70, top, 70 + pill_w, top + 58), 29, fill=(255, 255, 255, 235))
    draw.text((98, top + 11), certificate_title, font=pill_font, fill=start)

    buffer = io.BytesIO()
    image.convert("RGB").save(buffer, format="PNG", optimize=True)
    return buffer.getvalue()


__all__ = ["cover_png"]

"""Kurs örtüklərinin «təmiz» üslubu — mətnsiz, illüstrativ, ardıcıl (sahib 2026-12-05).

Sahib: «Kurslarımdakı şəkillər qarışıqdır, pis görünür — müasir, səliqəli şəkillər qoy». Köhnə örtüklərdə kursun adı,
alt başlıq, «ONLAYN KURS · 15 HƏFTƏ» kimi mətnlər ŞƏKLİN İÇİNDƏ idi: kart onları kəsir, ad isə kartda onsuz da
yazılır. Yeni örtük MƏTNSİZDİR:

* iki rəngli diaqonal keçid + iki yumşaq «işıq ləkəsi» (Gaussian blur) — dərinlik;
* zəif nöqtə şəbəkəsi — tekstura;
* ortada yarımşəffaf «şüşə» kafel və içində sadə xətti ikon (kursun mövzusu: kod, ağac, çip, telefon …).

Kompozisiya MƏRKƏZDƏDİR — «Kurslarım» kartı (enli zolaq) və profil kartı (16:10) şəkli fərqli kəsir, ikon hər
ikisində görünür. 2× ölçüdə çəkilib LANCZOS ilə kiçildilir (hamar kənarlar). Deterministikdir: eyni (motiv,
palitra) → eyni baytlar. Üçüncü tərəf qrafikası yoxdur — hər şey Pillow primitivləri ilə burada çəkilir.
"""

from __future__ import annotations

import io

W, H = 1200, 600
_S = 2  # supersampling
_WHITE = (255, 255, 255)

#: Palitra: (başlanğıc, son, ləkə rəngi) — tünd → parlaq, ağ ikonla AA kontrast.
PALETTES: dict[str, tuple[tuple[int, int, int], tuple[int, int, int], tuple[int, int, int]]] = {
    "indigo": ((30, 27, 75), (79, 70, 229), (129, 140, 248)),
    "violet": ((46, 16, 101), (124, 58, 237), (232, 121, 249)),
    "rose": ((76, 5, 25), (225, 29, 72), (251, 146, 60)),
    "amber": ((67, 20, 7), (217, 119, 6), (250, 204, 21)),
    "emerald": ((2, 44, 34), (5, 150, 105), (45, 212, 191)),
    "teal": ((4, 47, 46), (13, 148, 136), (56, 189, 248)),
    "sky": ((8, 47, 73), (2, 132, 199), (125, 211, 252)),
    "slate": ((15, 23, 42), (51, 65, 85), (99, 102, 241)),
}

MOTIFS = (
    "code",
    "tree",
    "layers",
    "phone",
    "cloud",
    "chip",
    "terminal",
    "sparkles",
    "document",
    "kanban",
    "wireframe",
    "notebook",
)


def _gradient(start, end):
    from PIL import Image

    w, h = W * _S, H * _S
    vertical = Image.linear_gradient("L")
    horizontal = vertical.rotate(90)  # 256×256 kvadrat — fırlatma küncdə boşluq yaratmır
    ramp = Image.blend(horizontal, vertical, 0.38).transpose(Image.Transpose.FLIP_LEFT_RIGHT).resize((w, h))
    return Image.composite(Image.new("RGB", (w, h), end), Image.new("RGB", (w, h), start), ramp)


def _glow(image, glow):
    from PIL import Image, ImageDraw, ImageFilter

    w, h = image.size
    layer = Image.new("RGBA", (w, h), (0, 0, 0, 0))
    draw = ImageDraw.Draw(layer)
    for cx, cy, r, alpha in ((0.82, 0.12, 0.42, 120), (0.14, 0.95, 0.36, 90)):
        x, y, rad = cx * w, cy * h, r * w
        draw.ellipse((x - rad, y - rad, x + rad, y + rad), fill=(*glow, alpha))
    layer = layer.filter(ImageFilter.GaussianBlur(radius=w * 0.07))
    return Image.alpha_composite(image.convert("RGBA"), layer)


def _dots(image):
    from PIL import Image, ImageDraw

    w, h = image.size
    layer = Image.new("RGBA", (w, h), (0, 0, 0, 0))
    draw = ImageDraw.Draw(layer)
    step, rad = 44 * _S, 2 * _S
    for y in range(step // 2, h, step):
        for x in range(step // 2, w, step):
            # Mərkəzdən uzaqlaşdıqca zəifləyir — kafelin ətrafı «təmiz» qalsın.
            dx, dy = (x - w / 2) / (w / 2), (y - h / 2) / (h / 2)
            alpha = int(10 + 26 * min(1.0, (dx * dx + dy * dy) ** 0.5))
            draw.ellipse((x - rad, y - rad, x + rad, y + rad), fill=(255, 255, 255, alpha))
    return Image.alpha_composite(image, layer)


def _tile(image):
    """Mərkəzdə şüşə kafel (kölgə + yarımşəffaf dolğu + nazik ağ kənar); ikonun qutusunu qaytarır."""
    from PIL import Image, ImageDraw, ImageFilter

    w, h = image.size
    size = int(h * 0.5)
    x0, y0 = (w - size) // 2, (h - size) // 2
    radius = int(size * 0.26)
    shadow = Image.new("RGBA", (w, h), (0, 0, 0, 0))
    ImageDraw.Draw(shadow).rounded_rectangle(
        (x0, y0 + 18 * _S, x0 + size, y0 + size + 18 * _S), radius, fill=(0, 0, 0, 70)
    )
    image = Image.alpha_composite(image, shadow.filter(ImageFilter.GaussianBlur(radius=22 * _S)))
    glass = Image.new("RGBA", (w, h), (0, 0, 0, 0))
    ImageDraw.Draw(glass).rounded_rectangle(
        (x0, y0, x0 + size, y0 + size), radius, fill=(255, 255, 255, 34), outline=(255, 255, 255, 96), width=3 * _S
    )
    image = Image.alpha_composite(image, glass)
    pad = int(size * 0.24)
    return image, (x0 + pad, y0 + pad, x0 + size - pad, y0 + size - pad)


# ── İkonlar: qutu (x0, y0, x1, y1) içində ağ xətlər ─────────────────────────────


def _line(draw, points, width):
    draw.line(points, fill=_WHITE, width=width, joint="curve")
    rad = width / 2
    for x, y in (points[0], points[-1]):
        draw.ellipse((x - rad, y - rad, x + rad, y + rad), fill=_WHITE)


def _code(draw, box, sw):
    x0, y0, x1, y1 = box
    w, h = x1 - x0, y1 - y0
    _line(draw, [(x0 + w * 0.30, y0 + h * 0.22), (x0, y0 + h * 0.5), (x0 + w * 0.30, y0 + h * 0.78)], sw)
    _line(draw, [(x1 - w * 0.30, y0 + h * 0.22), (x1, y0 + h * 0.5), (x1 - w * 0.30, y0 + h * 0.78)], sw)
    _line(draw, [(x0 + w * 0.58, y0 + h * 0.08), (x0 + w * 0.42, y0 + h * 0.92)], sw)


def _tree(draw, box, sw):
    x0, y0, x1, y1 = box
    w, h = x1 - x0, y1 - y0
    root = (x0 + w * 0.5, y0 + h * 0.1)
    mid = [(x0 + w * 0.24, y0 + h * 0.5), (x0 + w * 0.76, y0 + h * 0.5)]
    leaves = [(x0 + w * 0.08, y0 + h * 0.9), (x0 + w * 0.40, y0 + h * 0.9), (x0 + w * 0.92, y0 + h * 0.9)]
    for a, b in ((root, mid[0]), (root, mid[1]), (mid[0], leaves[0]), (mid[0], leaves[1]), (mid[1], leaves[2])):
        _line(draw, [a, b], sw)
    for (x, y), rad in [(root, w * 0.13), *((p, w * 0.1) for p in mid), *((p, w * 0.08) for p in leaves)]:
        draw.ellipse((x - rad, y - rad, x + rad, y + rad), fill=_WHITE)


def _layers(draw, box, sw):
    x0, y0, x1, y1 = box
    w, h = x1 - x0, y1 - y0
    cx = x0 + w / 2
    for i, top in enumerate((0.05, 0.30, 0.55)):
        ty = y0 + h * top
        diamond = [(cx, ty), (x1, ty + h * 0.2), (cx, ty + h * 0.4), (x0, ty + h * 0.2), (cx, ty)]
        if i == 0:
            draw.polygon(diamond[:-1], fill=(255, 255, 255, 255))
        else:
            _line(draw, [(x0, ty + h * 0.2), (cx, ty + h * 0.4), (x1, ty + h * 0.2)], sw)


def _phone(draw, box, sw):
    x0, y0, x1, y1 = box
    w, h = x1 - x0, y1 - y0
    px0, px1 = x0 + w * 0.24, x1 - w * 0.24
    draw.rounded_rectangle((px0, y0, px1, y1), int(w * 0.12), outline=_WHITE, width=sw)
    _line(draw, [(x0 + w * 0.44, y0 + h * 0.1), (x0 + w * 0.56, y0 + h * 0.1)], sw)
    rad = sw * 0.75
    cx, cy = x0 + w / 2, y1 - h * 0.12
    draw.ellipse((cx - rad, cy - rad, cx + rad, cy + rad), fill=_WHITE)


def _cloud(draw, box, sw, *, ink):
    """Dolu ağ bulud + içində yuxarı ox (palitranın tünd rəngi ilə) — «deploy»."""
    x0, y0, x1, y1 = box
    w, h = x1 - x0, y1 - y0
    base = y0 + h * 0.78
    draw.rounded_rectangle((x0, y0 + h * 0.46, x1, base), int(h * 0.16), fill=_WHITE)
    for cx, cy, r in ((0.30, 0.50, 0.2), (0.56, 0.38, 0.27), (0.80, 0.54, 0.17)):
        x, y, rad = x0 + w * cx, y0 + h * cy, w * r
        draw.ellipse((x - rad, y - rad, x + rad, y + rad), fill=_WHITE)
    cx = x0 + w * 0.52
    draw.line([(cx, base - h * 0.06), (cx, y0 + h * 0.4)], fill=ink, width=sw)
    draw.line(
        [(cx - w * 0.13, y0 + h * 0.52), (cx, y0 + h * 0.38), (cx + w * 0.13, y0 + h * 0.52)],
        fill=ink,
        width=sw,
        joint="curve",
    )


def _chip(draw, box, sw):
    x0, y0, x1, y1 = box
    w, h = x1 - x0, y1 - y0
    inset = w * 0.2
    draw.rounded_rectangle((x0 + inset, y0 + inset, x1 - inset, y1 - inset), int(w * 0.08), outline=_WHITE, width=sw)
    core = w * 0.36
    draw.rounded_rectangle((x0 + core, y0 + core, x1 - core, y1 - core), int(w * 0.04), fill=_WHITE)
    for t in (0.36, 0.5, 0.64):
        _line(draw, [(x0 + w * t, y0), (x0 + w * t, y0 + inset)], sw)
        _line(draw, [(x0 + w * t, y1 - inset), (x0 + w * t, y1)], sw)
        _line(draw, [(x0, y0 + h * t), (x0 + inset, y0 + h * t)], sw)
        _line(draw, [(x1 - inset, y0 + h * t), (x1, y0 + h * t)], sw)


def _terminal(draw, box, sw):
    x0, y0, x1, y1 = box
    w, h = x1 - x0, y1 - y0
    draw.rounded_rectangle((x0, y0 + h * 0.1, x1, y1 - h * 0.1), int(w * 0.1), outline=_WHITE, width=sw)
    _line(draw, [(x0 + w * 0.2, y0 + h * 0.36), (x0 + w * 0.36, y0 + h * 0.5), (x0 + w * 0.2, y0 + h * 0.64)], sw)
    _line(draw, [(x0 + w * 0.48, y0 + h * 0.66), (x0 + w * 0.78, y0 + h * 0.66)], sw)


def _sparkle(draw, cx, cy, r):
    k = r * 0.22
    draw.polygon(
        [
            (cx, cy - r),
            (cx + k, cy - k),
            (cx + r, cy),
            (cx + k, cy + k),
            (cx, cy + r),
            (cx - k, cy + k),
            (cx - r, cy),
            (cx - k, cy - k),
        ],
        fill=_WHITE,
    )


def _sparkles(draw, box, sw):
    x0, y0, x1, y1 = box
    w, h = x1 - x0, y1 - y0
    _sparkle(draw, x0 + w * 0.42, y0 + h * 0.56, w * 0.42)
    _sparkle(draw, x0 + w * 0.84, y0 + h * 0.18, w * 0.17)
    _sparkle(draw, x0 + w * 0.86, y0 + h * 0.86, w * 0.11)


def _document(draw, box, sw):
    x0, y0, x1, y1 = box
    w, h = x1 - x0, y1 - y0
    dx0, dx1 = x0 + w * 0.12, x1 - w * 0.2
    draw.rounded_rectangle((dx0, y0, dx1, y1), int(w * 0.08), outline=_WHITE, width=sw)
    for t, length in ((0.28, 0.5), (0.46, 0.5), (0.64, 0.32)):
        _line(draw, [(dx0 + w * 0.14, y0 + h * t), (dx0 + w * (0.14 + length * 0.9), y0 + h * t)], sw)
    _sparkle(draw, x1 - w * 0.06, y1 - h * 0.12, w * 0.2)


# 2026-12-08: peşəkar sertifikatlı kurslar (``apps.courses.pro_catalog``) — layihə idarəetməsi, UX, Python.


def _kanban(draw, box, sw):
    """Üç sütunlu lövhə: hər sütunda kartlar, soldan sağa azalır (iş axını)."""
    x0, y0, x1, y1 = box
    w, h = x1 - x0, y1 - y0
    col, gap = w * 0.29, w * 0.065
    for index, cards in enumerate((3, 2, 1)):
        cx0 = x0 + index * (col + gap)
        draw.rounded_rectangle((cx0, y0, cx0 + col, y0 + h * 0.1), int(h * 0.05), fill=_WHITE)
        for row in range(cards):
            top = y0 + h * (0.22 + row * 0.27)
            draw.rounded_rectangle(
                (cx0, top, cx0 + col, top + h * 0.2), int(w * 0.04), outline=_WHITE, width=max(2, sw // 2)
            )


def _wireframe(draw, box, sw):
    """Brauzer pəncərəsində maket: başlıq zolağı, şəkil bloku, mətn xətləri və kursor."""
    x0, y0, x1, y1 = box
    w, h = x1 - x0, y1 - y0
    thin = max(2, sw // 2)
    draw.rounded_rectangle((x0, y0, x1, y1 - h * 0.12), int(w * 0.08), outline=_WHITE, width=sw)
    draw.line([(x0 + sw / 2, y0 + h * 0.2), (x1 - sw / 2, y0 + h * 0.2)], fill=_WHITE, width=thin)
    draw.rounded_rectangle((x0 + w * 0.12, y0 + h * 0.32, x0 + w * 0.46, y0 + h * 0.62), int(w * 0.03), fill=_WHITE)
    for t, length in ((0.36, 0.3), (0.47, 0.3), (0.58, 0.18)):
        _line(draw, [(x0 + w * 0.56, y0 + h * t), (x0 + w * (0.56 + length), y0 + h * t)], thin)
    tx, ty = x0 + w * 0.74, y0 + h * 0.62
    draw.polygon(
        [(tx, ty), (tx, ty + h * 0.36), (tx + w * 0.09, ty + h * 0.27), (tx + w * 0.24, ty + h * 0.25)],
        fill=_WHITE,
        outline=None,
    )


def _notebook(draw, box, sw):
    """Kod dəftəri: «işə sal» üçbucaqlı hüceyrə, kod xətləri və kiçik sütunlu qrafik."""
    x0, y0, x1, y1 = box
    w, h = x1 - x0, y1 - y0
    thin = max(2, sw // 2)
    draw.rounded_rectangle((x0, y0, x1, y0 + h * 0.42), int(w * 0.08), outline=_WHITE, width=sw)
    draw.polygon(
        [(x0 + w * 0.14, y0 + h * 0.11), (x0 + w * 0.14, y0 + h * 0.31), (x0 + w * 0.27, y0 + h * 0.21)], fill=_WHITE
    )
    for t, length in ((0.15, 0.46), (0.27, 0.3)):
        _line(draw, [(x0 + w * 0.38, y0 + h * t), (x0 + w * (0.38 + length), y0 + h * t)], thin)
    draw.rounded_rectangle((x0, y0 + h * 0.54, x1, y1), int(w * 0.08), outline=_WHITE, width=sw)
    for index, height in enumerate((0.12, 0.24, 0.17, 0.3)):
        bx = x0 + w * (0.17 + index * 0.18)
        draw.rounded_rectangle(
            (bx, y1 - h * 0.08 - h * height, bx + w * 0.1, y1 - h * 0.08), int(w * 0.02), fill=_WHITE
        )


_DRAWERS = {
    "code": _code,
    "tree": _tree,
    "layers": _layers,
    "phone": _phone,
    "cloud": _cloud,
    "chip": _chip,
    "terminal": _terminal,
    "sparkles": _sparkles,
    "document": _document,
    "kanban": _kanban,
    "wireframe": _wireframe,
    "notebook": _notebook,
}


def cover_png(*, motif: str, palette: str) -> bytes:
    """1200×600 PNG — mətnsiz kurs örtüyü."""
    from PIL import Image, ImageDraw

    start, end, glow = PALETTES.get(palette, PALETTES["indigo"])
    image = _gradient(start, end)
    image = _glow(image, glow)
    image = _dots(image)
    image, box = _tile(image)
    icon = Image.new("RGBA", image.size, (0, 0, 0, 0))
    stroke = max(4, int((box[2] - box[0]) * 0.085))
    drawer = _DRAWERS.get(motif, _code)
    if drawer is _cloud:
        drawer(ImageDraw.Draw(icon), box, stroke, ink=(*start, 255))
    else:
        drawer(ImageDraw.Draw(icon), box, stroke)
    image = Image.alpha_composite(image, icon)
    image = image.convert("RGB").resize((W, H), Image.Resampling.LANCZOS)
    buffer = io.BytesIO()
    image.save(buffer, format="PNG", optimize=True)
    return buffer.getvalue()


__all__ = ["MOTIFS", "PALETTES", "cover_png"]

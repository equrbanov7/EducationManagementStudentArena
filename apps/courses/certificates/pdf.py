"""Kurs sertifikatının PDF-i — PyMuPDF, A4 üfüqi, RƏSMİ blank (sahib 2026-12-05 redizayn).

Sahib: «rəsmi formaya oxşasın, soldakı xətt qəşəng görünmür, rəng tonu da uyğun deyil; WCU yaz». Dizayn:
fil sümüyü vərəq, tünd-göy xarici + qızılı ikiqat daxili çərçivə, künc ornamentləri, mərkəzdə solğun «WCU»
su nişanı; yuxarıda loqo + WCU yazısı + təşkilatın adı, serif «SERTİFİKAT», sahibin adı, kurs cümləsi və
ixtisas; altda tarix, müəllim imzası, qızılı möhür, ikinci imza (defolt: elektron möhür) və vektor QR
(publik ``/yoxla/<kod>/``). Mətnlər ``texts.resolve`` — RİM redaktə edir, verilmə anında snapshot olunur.

DETERMİNİSTİKDİR: eyni ``facts`` + ``texts`` + ``mark`` → eyni baytlar (``no_new_id=True``) — möhürün
``file_sha256``-sı sonrakı yükləmələrdə də üst-üstə düşür. Şriftlər: ``static/fonts/DejaVu*`` (ə ğ ı ö ş ü ç).
"""

from __future__ import annotations

import math
from dataclasses import dataclass

from django.conf import settings
from django.utils import timezone

from apps.verification.public import qr_matrix

from .texts import fill_body
from .texts import resolve as resolve_texts

_W, _H = 842.0, 595.0  # A4 üfüqi (pt)
_CX = _W / 2

_NAVY = (0.078, 0.157, 0.294)
_GOLD = (0.698, 0.553, 0.239)
_GOLD_LIGHT = (0.875, 0.808, 0.647)
_PAPER = (0.992, 0.984, 0.961)
_WATERMARK = (0.965, 0.949, 0.910)
_INK = (0.110, 0.137, 0.188)
_MUTED = (0.384, 0.420, 0.478)
_SAMPLE = (0.925, 0.902, 0.941)

_FONTS = {
    "sans": "DejaVuSans.ttf",
    "sansb": "DejaVuSans-Bold.ttf",
    "serif": "DejaVuSerif.ttf",
    "serifb": "DejaVuSerif-Bold.ttf",
    "serifi": "DejaVuSerif-Italic.ttf",
}

#: Azərbaycan hərflərinin BÖYÜK yazılışı — ``str.upper()`` «i»-ni nöqtəsiz «I» edir.
_AZ_UPPER = str.maketrans({"i": "İ", "ı": "I"})


def az_upper(value: str) -> str:
    return str(value or "").translate(_AZ_UPPER).upper()


@dataclass(frozen=True)
class CertificateFacts:
    holder_name: str
    course_title: str
    certificate_title: str
    track_label: str
    score_percent: str
    teacher_name: str
    org_name: str


def _font_path(font: str) -> str:
    return str(settings.BASE_DIR / "static" / "fonts" / _FONTS[font])


_measure: dict = {}


def _text_width(value: str, *, size: float, font="sans", spacing=0.0) -> float:
    import fitz

    measurer = _measure.get(font)
    if measurer is None:
        measurer = _measure[font] = fitz.Font(fontfile=_font_path(font))
    return measurer.text_length(str(value), fontsize=size) + spacing * max(len(str(value)) - 1, 0)


def _fit(value: str, *, width: float, size: float, font="sans", spacing=0.0, floor=7.0) -> float:
    while size > floor and _text_width(value, size=size, font=font, spacing=spacing) > width:
        size -= 0.5
    return size


def _wrap(value: str, *, width: float, size: float, font="sans") -> list[str]:
    lines, current = [], ""
    for word in str(value).split():
        candidate = f"{current} {word}".strip()
        if current and _text_width(candidate, size=size, font=font) > width:
            lines.append(current)
            current = word
        else:
            current = candidate
    if current:
        lines.append(current)
    return lines


class _Canvas:
    def __init__(self, page):
        self.page = page
        for name in _FONTS:
            page.insert_font(fontname=name, fontfile=_font_path(name))

    def text(self, x, y, value, *, size, font="sans", color=_INK, spacing=0.0, morph=None):
        if spacing:
            for char in str(value):
                self.page.insert_text((x, y), char, fontname=font, fontsize=size, color=color)
                x += _text_width(char, size=size, font=font) + spacing
            return
        self.page.insert_text((x, y), str(value), fontname=font, fontsize=size, color=color, morph=morph)

    def centered(self, cx, y, value, *, size, font="sans", color=_INK, spacing=0.0):
        width = _text_width(value, size=size, font=font, spacing=spacing)
        self.text(cx - width / 2, y, value, size=size, font=font, color=color, spacing=spacing)
        return width

    def rect(self, x0, y0, x1, y1, *, fill=None, color=None, width=0.8):
        import fitz

        self.page.draw_rect(fitz.Rect(x0, y0, x1, y1), color=color, fill=fill, width=width if color else 0)

    def poly(self, points, *, fill):
        shape = self.page.new_shape()
        shape.draw_polyline(points + [points[0]])
        shape.finish(color=None, fill=fill, width=0, closePath=True)
        shape.commit()

    def circle(self, cx, cy, r, *, fill=None, color=None, width=1.0):
        shape = self.page.new_shape()
        shape.draw_circle((cx, cy), r)
        shape.finish(color=color, fill=fill, width=width if color else 0)
        shape.commit()

    def line(self, x0, y0, x1, y1, *, color=_MUTED, width=0.8):
        self.page.draw_line((x0, y0), (x1, y1), color=color, width=width)

    def diamond(self, cx, cy, r, *, fill=_GOLD):
        self.poly([(cx, cy - r), (cx + r, cy), (cx, cy + r), (cx - r, cy)], fill=fill)


def _draw_frame(c: _Canvas, texts: dict, *, sample: bool):
    import fitz

    c.rect(0, 0, _W, _H, fill=_PAPER)
    # Solğun «WCU» su nişanı — vərəqin mərkəzində, mətnin ARXASINDA.
    brand = texts["brand"] or "WCU"
    size = _fit(brand, width=560, size=190, font="serifb", floor=60)
    c.centered(_CX, 392, brand, size=size, font="serifb", color=_WATERMARK)
    if sample:
        label = "NÜMUNƏ"
        width = _text_width(label, size=92, font="sansb")
        pivot = fitz.Point(_CX, 335)
        c.text(_CX - width / 2, 368, label, size=92, font="sansb", color=_SAMPLE, morph=(pivot, fitz.Matrix(16)))
    # Çərçivə: tünd-göy xarici, qızılı ikiqat daxili.
    c.rect(14, 14, _W - 14, _H - 14, color=_NAVY, width=5)
    c.rect(24, 24, _W - 24, _H - 24, color=_GOLD, width=1.4)
    c.rect(28.5, 28.5, _W - 28.5, _H - 28.5, color=_GOLD_LIGHT, width=0.5)
    # Künc ornamentləri: qızılı «L» + romb.
    for x, y, dx, dy in ((36, 36, 1, 1), (_W - 36, 36, -1, 1), (36, _H - 36, 1, -1), (_W - 36, _H - 36, -1, -1)):
        c.line(x, y, x + dx * 34, y, color=_GOLD, width=1.6)
        c.line(x, y, x, y + dy * 34, color=_GOLD, width=1.6)
        c.diamond(x + dx * 9, y + dy * 9, 3.6)


def _draw_header(c: _Canvas, organization, texts: dict):
    import fitz

    logo = _logo_bytes(organization)
    if logo:
        try:
            c.page.insert_image(fitz.Rect(_CX - 25, 44, _CX + 25, 94), stream=logo)
        except Exception:  # noqa: BLE001 — loqo problemi sertifikatı dayandırmır
            pass
    brand = texts["brand"]
    if brand:
        c.centered(
            _CX, 118, brand, size=_fit(brand, width=300, size=15, font="serifb"), font="serifb", color=_NAVY, spacing=5
        )
    org_line = az_upper(texts["org_line"])
    if org_line:
        size = _fit(org_line, width=560, size=8, font="sans", spacing=1.6, floor=6)
        c.centered(_CX, 133, org_line, size=size, font="sans", color=_MUTED, spacing=1.6)
    c.line(_CX - 46, 145, _CX - 8, 145, color=_GOLD, width=0.8)
    c.line(_CX + 8, 145, _CX + 46, 145, color=_GOLD, width=0.8)
    c.diamond(_CX, 145, 3)


def _draw_body(c: _Canvas, facts: CertificateFacts, texts: dict):
    title = az_upper(texts["title"])
    c.centered(
        _CX,
        194,
        title,
        size=_fit(title, width=600, size=40, font="serifb", spacing=7, floor=20),
        font="serifb",
        color=_NAVY,
        spacing=7,
    )
    subtitle = az_upper(texts["subtitle"])
    if subtitle:
        size = _fit(subtitle, width=420, size=9, font="sansb", spacing=3)
        width = c.centered(_CX, 216, subtitle, size=size, font="sansb", color=_GOLD, spacing=3)
        c.line(_CX - width / 2 - 54, 213, _CX - width / 2 - 14, 213, color=_GOLD, width=0.8)
        c.line(_CX + width / 2 + 14, 213, _CX + width / 2 + 54, 213, color=_GOLD, width=0.8)
    if texts["lead"]:
        c.centered(
            _CX,
            252,
            texts["lead"],
            size=_fit(texts["lead"], width=560, size=12.5, font="serifi"),
            font="serifi",
            color=_MUTED,
        )

    name_size = _fit(facts.holder_name, width=560, size=30, font="serifb", floor=16)
    c.centered(_CX, 290, facts.holder_name, size=name_size, font="serifb", color=_NAVY)
    c.line(_CX - 190, 303, _CX + 190, 303, color=_GOLD, width=0.9)

    sentence = fill_body(texts, course=facts.course_title, score=facts.score_percent)
    y = 330
    for line in _wrap(sentence, width=560, size=12, font="serif")[:3]:
        c.centered(_CX, y, line, size=12, font="serif", color=_INK)
        y += 17

    credential = az_upper(facts.certificate_title)
    if texts["credential_label"]:
        c.centered(_CX, y + 6, az_upper(texts["credential_label"]), size=7.5, font="sansb", color=_GOLD, spacing=2.2)
    size = _fit(credential, width=600, size=17, font="serifb", spacing=1.5, floor=10)
    c.centered(_CX, y + 27, credential, size=size, font="serifb", color=_NAVY, spacing=1.5)
    if facts.track_label and facts.track_label.lower() != facts.certificate_title.lower():
        c.centered(_CX, y + 42, facts.track_label, size=9, font="sans", color=_MUTED)


def _signature(c: _Canvas, cx: float, value: str, label: str):
    value = value or "—"
    c.centered(
        cx, 494, value, size=_fit(value, width=140, size=11.5, font="serifb", floor=7), font="serifb", color=_INK
    )
    c.line(cx - 64, 501, cx + 64, 501, color=_MUTED, width=0.6)
    if label:
        c.centered(cx, 514, label, size=_fit(label, width=150, size=8, font="sans", floor=6), font="sans", color=_MUTED)


def _draw_seal(c: _Canvas, texts: dict, issued_at, *, cx=_CX, cy=492.0):
    c.circle(cx, cy, 41, fill=_GOLD_LIGHT)
    c.circle(cx, cy, 37.5, fill=_PAPER)
    c.circle(cx, cy, 34.5, fill=_GOLD)
    c.circle(cx, cy, 30, color=_PAPER, width=0.7)
    for i in range(24):  # möhür kənarında kiçik nöqtələr
        angle = 2 * math.pi * i / 24
        c.circle(cx + 39.2 * math.cos(angle), cy + 39.2 * math.sin(angle), 0.9, fill=_GOLD)
    if texts["seal_text"]:
        c.centered(
            cx,
            cy - 12,
            az_upper(texts["seal_text"]),
            size=_fit(az_upper(texts["seal_text"]), width=44, size=6, font="sansb", spacing=1, floor=4.5),
            font="sansb",
            color=_PAPER,
            spacing=1,
        )
    brand = texts["brand"] or "WCU"
    c.centered(
        cx, cy + 5, brand, size=_fit(brand, width=48, size=15, font="serifb", floor=7), font="serifb", color=_PAPER
    )
    c.centered(cx, cy + 17, issued_at.strftime("%Y"), size=7, font="sansb", color=_PAPER, spacing=0.8)


def _draw_footer(c: _Canvas, facts: CertificateFacts, texts: dict, issued_at, mark):
    _signature(c, 129, issued_at.strftime("%d.%m.%Y"), texts["date_label"])
    _signature(c, 275, facts.teacher_name, texts["teacher_label"])
    _draw_seal(c, texts, issued_at)
    _signature(c, 567, texts["signer_name"], texts["signer_label"])
    if mark is not None:
        _draw_qr(c, mark, texts, cx=713, top=446)


def _draw_qr(c: _Canvas, mark, texts: dict, *, cx, top):
    import fitz

    size = 60.0
    matrix = qr_matrix(mark.url)
    modules = len(matrix) or 1
    cell = size / modules
    x0 = cx - size / 2
    c.rect(x0 - 4, top - 4, x0 + size + 4, top + size + 4, fill=(1, 1, 1), color=_GOLD_LIGHT, width=0.6)
    shape = c.page.new_shape()
    for r, row in enumerate(matrix):
        for col, dark in enumerate(row):
            if dark:
                left, upper = x0 + col * cell, top + r * cell
                shape.draw_rect(fitz.Rect(left, upper, left + cell, upper + cell))
    shape.finish(color=None, fill=_NAVY, width=0)
    shape.commit()
    label = texts["verify_label"]
    if label:
        c.centered(
            cx,
            top - 9,
            label,
            size=_fit(label, width=150, size=7.5, font="sansb", floor=5.5),
            font="sansb",
            color=_NAVY,
        )
    c.centered(
        cx,
        top + size + 15,
        mark.code,
        size=_fit(mark.code, width=150, size=7.5, font="sansb", floor=5.5),
        font="sansb",
        color=_NAVY,
    )
    c.centered(
        cx,
        top + size + 25,
        mark.short_url,
        size=_fit(mark.short_url, width=150, size=7, font="sans", floor=5),
        font="sans",
        color=_MUTED,
    )


def _logo_bytes(organization):
    data = None
    logo = getattr(organization, "logo", None)
    if logo:
        try:
            with logo.open("rb") as handle:
                data = handle.read()
        except Exception:  # noqa: BLE001 — storage problemi sertifikatı dayandırmır
            data = None
    if data is None:
        try:
            data = settings.BASE_DIR.joinpath("static", "brand", "wcu-logo-circle.png").read_bytes()
        except OSError:
            return None
    return _round_logo(data)


def _round_logo(data: bytes) -> bytes:
    """Loqonu dairəvi kəsir (künclər şəffaf) — ağ kvadrat fil sümüyü vərəqdə görünməsin. Deterministikdir."""
    import io

    from PIL import Image, ImageDraw

    try:
        image = Image.open(io.BytesIO(data)).convert("RGBA")
    except Exception:  # noqa: BLE001 — oxunmayan loqo olduğu kimi qalır
        return data
    side = min(image.size)
    left, top = (image.width - side) // 2, (image.height - side) // 2
    image = image.crop((left, top, left + side, top + side)).resize((360, 360), Image.LANCZOS)
    mask = Image.new("L", (1440, 1440), 0)
    ImageDraw.Draw(mask).ellipse((8, 8, 1432, 1432), fill=255)
    alpha = Image.composite(
        image.getchannel("A"), Image.new("L", image.size, 0), mask.resize(image.size, Image.LANCZOS)
    )
    image.putalpha(alpha)
    out = io.BytesIO()
    image.save(out, format="PNG", optimize=True)
    return out.getvalue()


def render_certificate_pdf(*, organization, facts: CertificateFacts, mark, texts=None, sample=False) -> bytes:
    """Sertifikat PDF → baytlar. ``mark`` (``SealMark``) QR + kodu və verilmə anını verir.

    ``texts`` — ``texts.resolve(...)`` nəticəsi (verilmiş sertifikatda snapshot); verilməsə təşkilatın cari mətnləri.
    ``sample`` — «NÜMUNƏ» su nişanı (redaktorun önizləməsi; möhürlənmir).
    """
    import fitz

    texts = texts or resolve_texts(organization)
    issued_at = timezone.localtime(mark.issued_at)
    doc = fitz.open()
    page = doc.new_page(width=_W, height=_H)
    canvas = _Canvas(page)
    _draw_frame(canvas, texts, sample=sample)
    _draw_header(canvas, organization, texts)
    _draw_body(canvas, facts, texts)
    _draw_footer(canvas, facts, texts, issued_at, mark)
    brand = getattr(settings, "SITE_BRAND_NAME", "") or facts.org_name
    doc.set_metadata(
        {
            "title": f"{texts['title'] or 'Sertifikat'} — {facts.certificate_title}",
            "author": facts.org_name,
            "creator": facts.org_name or brand,
            "producer": f"{brand} / PyMuPDF",
        }
    )
    doc.subset_fonts()
    return doc.tobytes(deflate=True, garbage=3, no_new_id=True)


__all__ = ["CertificateFacts", "az_upper", "render_certificate_pdf"]

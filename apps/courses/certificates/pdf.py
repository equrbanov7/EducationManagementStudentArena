"""Kurs sertifikatının PDF-i — PyMuPDF, A4 üfüqi, müasir blank (sahib 2026-12-03).

Dizayn: ağ vərəq, solda tünd «gradient» zolaq (bir-birinə keçən dar düzbucaqlılar), küncdə həndəsi
aksent üçbucaqları, nazik qızılı daxili çərçivə; mərkəzdə «SERTİFİKAT», sahibin adı, kursun adı və iri
ixtisas «nişanı» (məs. FRONTEND DEVELOPER); altda verilmə tarixi, müəllim imzası, qızılı «rozet» və vektor QR
(publik ``/yoxla/<kod>/``).

DETERMİNİSTİKDİR: eyni ``facts`` + eyni ``mark`` → eyni baytlar (``no_new_id=True``) — möhürün ``file_sha256``-sı
sonrakı yükləmələrdə də üst-üstə düşür. Şriftlər: ``static/fonts/DejaVu*`` (ə ğ ı ö ş ü ç).
"""

from __future__ import annotations

from dataclasses import dataclass

from django.conf import settings
from django.utils import timezone
from django.utils.translation import pgettext

from apps.verification.public import qr_matrix

_CTX = "courses.certificate.pdf"
_W, _H = 842.0, 595.0  # A4 üfüqi (pt)
_FONT, _FONT_BOLD = "cert", "certb"

_NAVY = (0.059, 0.090, 0.165)
_INDIGO = (0.310, 0.275, 0.898)
_TEAL = (0.051, 0.580, 0.533)
_GOLD = (0.788, 0.635, 0.153)
_GOLD_SOFT = (0.957, 0.902, 0.729)
_INK = (0.067, 0.094, 0.153)
_MUTED = (0.392, 0.455, 0.545)
_LINE = (0.886, 0.906, 0.937)
_WHITE = (1, 1, 1)

_LEFT_BAND = 150.0
_CONTENT_X0 = _LEFT_BAND + 46
_CONTENT_X1 = _W - 46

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


def _font_path(bold=False) -> str:
    return str(settings.BASE_DIR / "static" / "fonts" / ("DejaVuSans-Bold.ttf" if bold else "DejaVuSans.ttf"))


_measure: dict = {}


def _text_width(value: str, *, size: float, bold=False) -> float:
    import fitz

    font = _measure.get(bold)
    if font is None:
        font = _measure[bold] = fitz.Font(fontfile=_font_path(bold=bold))
    return font.text_length(str(value), fontsize=size)


def _fit(value: str, *, width: float, size: float, bold=False, floor=7.0) -> float:
    while size > floor and _text_width(value, size=size, bold=bold) > width:
        size -= 0.5
    return size


def _wrap(value: str, *, width: float, size: float, bold=False) -> list[str]:
    lines, current = [], ""
    for word in str(value).split():
        candidate = f"{current} {word}".strip()
        if current and _text_width(candidate, size=size, bold=bold) > width:
            lines.append(current)
            current = word
        else:
            current = candidate
    if current:
        lines.append(current)
    return lines


def _mix(a, b, t):
    return tuple(a[i] + (b[i] - a[i]) * t for i in range(3))


class _Canvas:
    def __init__(self, page):
        self.page = page
        page.insert_font(fontname=_FONT, fontfile=_font_path())
        page.insert_font(fontname=_FONT_BOLD, fontfile=_font_path(bold=True))

    def text(self, x, y, value, *, size, bold=False, color=_INK, spacing=0.0):
        if spacing:
            for char in str(value):
                self.page.insert_text((x, y), char, fontname=_FONT_BOLD if bold else _FONT, fontsize=size, color=color)
                x += _text_width(char, size=size, bold=bold) + spacing
            return
        self.page.insert_text((x, y), str(value), fontname=_FONT_BOLD if bold else _FONT, fontsize=size, color=color)

    def centered(self, cx, y, value, *, size, bold=False, color=_INK, spacing=0.0):
        width = _text_width(value, size=size, bold=bold) + spacing * max(len(str(value)) - 1, 0)
        self.text(cx - width / 2, y, value, size=size, bold=bold, color=color, spacing=spacing)

    def rect(self, x0, y0, x1, y1, *, fill=None, color=None, width=0.8, radius=None):
        import fitz

        self.page.draw_rect(
            fitz.Rect(x0, y0, x1, y1), color=color, fill=fill, width=width if color else 0, radius=radius
        )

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

    def line(self, x0, y0, x1, y1, *, color=_LINE, width=0.8):
        self.page.draw_line((x0, y0), (x1, y1), color=color, width=width)


def _draw_frame(c: _Canvas):
    # Sol zolaq: tünd göydən indiqoya yumşaq keçid (40 dar zolaq — vektor «gradient»).
    steps = 40
    for i in range(steps):
        y0, y1 = _H * i / steps, _H * (i + 1) / steps + 0.5
        c.rect(0, y0, _LEFT_BAND, y1, fill=_mix(_NAVY, _INDIGO, i / (steps - 1)))
    # Zolağın sağ kənarında qızılı nazik xətt.
    c.rect(_LEFT_BAND, 0, _LEFT_BAND + 3, _H, fill=_GOLD)
    # Küncdə həndəsi aksentlər (sağ yuxarı və sağ aşağı).
    c.poly([(_W - 150, 0), (_W, 0), (_W, 120)], fill=_mix(_INDIGO, _WHITE, 0.86))
    c.poly([(_W - 80, 0), (_W, 0), (_W, 64)], fill=_mix(_TEAL, _WHITE, 0.55))
    c.poly([(_W, _H - 110), (_W, _H), (_W - 170, _H)], fill=_mix(_GOLD, _WHITE, 0.78))
    # Daxili nazik çərçivə.
    c.rect(_LEFT_BAND + 18, 18, _W - 18, _H - 18, color=_GOLD_SOFT, width=0.9)


def _draw_band(c: _Canvas, organization, facts: CertificateFacts):
    cx = _LEFT_BAND / 2
    logo = _logo_bytes(organization)
    top = 58
    if logo:
        try:
            import fitz

            c.circle(cx, top + 34, 42, fill=_WHITE)
            c.page.insert_image(fitz.Rect(cx - 27, top + 7, cx + 27, top + 61), stream=logo)
        except Exception:  # noqa: BLE001 — loqo problemi sertifikatı dayandırmır
            pass
    org_lines = _wrap(az_upper(facts.org_name), width=_LEFT_BAND - 28, size=8, bold=True)[:3]
    y = top + 100
    for line in org_lines:
        c.centered(cx, y, line, size=8, bold=True, color=_WHITE)
        y += 11
    # Şaquli «CERTIFIED» yazısı əvəzinə üfüqi iri hərflər — PDF oxuyucularında fırlanmış mətn seçilməsi çətindir.
    c.centered(cx, _H - 150, pgettext(_CTX, "RƏSMİ"), size=9, bold=True, color=_GOLD_SOFT, spacing=2.5)
    c.centered(cx, _H - 136, pgettext(_CTX, "SERTİFİKAT"), size=9, bold=True, color=_GOLD_SOFT, spacing=2.5)
    c.line(cx - 30, _H - 124, cx + 30, _H - 124, color=_GOLD, width=1.2)


def _draw_body(c: _Canvas, facts: CertificateFacts, issued_at):
    cx = (_CONTENT_X0 + _CONTENT_X1) / 2
    width = _CONTENT_X1 - _CONTENT_X0
    c.centered(cx, 100, az_upper(pgettext(_CTX, "Sertifikat")), size=34, bold=True, color=_NAVY, spacing=6)
    c.centered(cx, 124, pgettext(_CTX, "UĞURLU TAMAMLAMA HAQQINDA"), size=9.5, bold=True, color=_GOLD, spacing=3)
    c.centered(cx, 176, pgettext(_CTX, "Bu sertifikat təsdiq edir ki,"), size=11.5, color=_MUTED)

    name_size = _fit(facts.holder_name, width=width - 40, size=30, bold=True, floor=16)
    c.centered(cx, 220, facts.holder_name, size=name_size, bold=True, color=_INK)
    c.line(cx - 170, 233, cx + 170, 233, color=_GOLD, width=1.1)

    sentence = pgettext(
        _CTX, "«%(course)s» kursunu uğurla başa vurmuş və yekun sertifikat imtahanından %(score)s nəticə göstərmişdir."
    ) % {"course": facts.course_title, "score": facts.score_percent}
    y = 262
    for line in _wrap(sentence, width=width - 60, size=11.5)[:3]:
        c.centered(cx, y, line, size=11.5, color=_INK)
        y += 16

    # İxtisas «nişanı» — iri, rəngli, yuvarlaq künclü.
    title = az_upper(facts.certificate_title)
    size = _fit(title, width=width - 120, size=20, bold=True, floor=11)
    badge_w = _text_width(title, size=size, bold=True) + 2 * max(len(title) - 1, 0) + 56
    top = y + 14
    c.rect(cx - badge_w / 2, top, cx + badge_w / 2, top + 40, fill=_INDIGO, radius=0.45)
    c.centered(cx, top + 26.5, title, size=size, bold=True, color=_WHITE, spacing=2)
    if facts.track_label and facts.track_label.lower() != facts.certificate_title.lower():
        c.centered(cx, top + 58, facts.track_label, size=9.5, color=_MUTED)


def _draw_footer(c: _Canvas, facts: CertificateFacts, issued_at, mark):
    base = _H - 92
    x0 = _CONTENT_X0
    # Tarix.
    c.text(x0, base, issued_at.strftime("%d.%m.%Y"), size=12, bold=True, color=_INK)
    c.line(x0, base + 8, x0 + 120, base + 8, color=_MUTED, width=0.6)
    c.text(x0, base + 21, pgettext(_CTX, "Verilmə tarixi"), size=8.5, color=_MUTED)
    # Müəllim.
    tx = x0 + 150
    teacher = facts.teacher_name or "—"
    c.text(tx, base, teacher, size=_fit(teacher, width=150, size=12, bold=True, floor=8), bold=True, color=_INK)
    c.line(tx, base + 8, tx + 160, base + 8, color=_MUTED, width=0.6)
    c.text(tx, base + 21, pgettext(_CTX, "Kurs müəllimi"), size=8.5, color=_MUTED)
    # Qızılı rozet (möhür).
    rx, ry = tx + 236, base + 2
    c.circle(rx, ry, 34, fill=_mix(_GOLD, _WHITE, 0.15))
    c.circle(rx, ry, 28, color=_WHITE, width=1.2)
    c.circle(rx, ry, 23, fill=_GOLD)
    c.centered(rx, ry - 2, pgettext(_CTX, "TƏSDİQ"), size=6.5, bold=True, color=_WHITE, spacing=0.8)
    c.centered(rx, ry + 8, issued_at.strftime("%Y"), size=8, bold=True, color=_WHITE)
    if mark is not None:
        _draw_qr(c, mark, right=_CONTENT_X1, top=base - 44)


def _draw_qr(c: _Canvas, mark, *, right, top):
    import fitz

    size = 74.0
    matrix = qr_matrix(mark.url)
    modules = len(matrix) or 1
    cell = size / modules
    x0 = right - size
    c.rect(x0 - 6, top - 6, right + 6, top + size + 6, fill=_WHITE, color=_LINE, width=0.6, radius=0.08)
    shape = c.page.new_shape()
    for r, row in enumerate(matrix):
        for col, dark in enumerate(row):
            if dark:
                left, upper = x0 + col * cell, top + r * cell
                shape.draw_rect(fitz.Rect(left, upper, left + cell, upper + cell))
    shape.finish(color=None, fill=_NAVY, width=0)
    shape.commit()
    # Yoxlama mətni QR-ın ÜSTÜNDƏ, sağa düzlənmiş (imza/rozet zolağı ilə toqquşmur).
    label = pgettext(_CTX, "Həqiqiliyini yoxlayın")
    code_size = _fit(mark.code, width=200, size=8.5, bold=True)
    rows = (
        (label, 8.5, True, _INK, top - 46),
        (mark.short_url, 8, False, _INDIGO, top - 33),
        (mark.code, code_size, True, _NAVY, top - 18),
    )
    for value, size, bold, color, y in rows:
        c.text(right + 6 - _text_width(value, size=size, bold=bold), y, value, size=size, bold=bold, color=color)


def _logo_bytes(organization):
    logo = getattr(organization, "logo", None)
    if logo:
        try:
            with logo.open("rb") as handle:
                return handle.read()
        except Exception:  # noqa: BLE001 — storage problemi sertifikatı dayandırmır
            pass
    try:
        return settings.BASE_DIR.joinpath("static", "brand", "wcu-logo-circle.png").read_bytes()
    except OSError:
        return None


def render_certificate_pdf(*, organization, facts: CertificateFacts, mark) -> bytes:
    """Sertifikat PDF → baytlar. ``mark`` (``SealMark``) QR + kodu və verilmə anını verir."""
    import fitz

    issued_at = timezone.localtime(mark.issued_at)
    doc = fitz.open()
    page = doc.new_page(width=_W, height=_H)
    canvas = _Canvas(page)
    _draw_frame(canvas)
    _draw_band(canvas, organization, facts)
    _draw_body(canvas, facts, issued_at)
    _draw_footer(canvas, facts, issued_at, mark)
    brand = getattr(settings, "SITE_BRAND_NAME", "") or facts.org_name
    doc.set_metadata(
        {
            "title": f"{pgettext(_CTX, 'Sertifikat')} — {facts.certificate_title}",
            "author": facts.org_name,
            "creator": facts.org_name or brand,
            "producer": f"{brand} / PyMuPDF",
        }
    )
    doc.subset_fonts()
    return doc.tobytes(deflate=True, garbage=3, no_new_id=True)


__all__ = ["CertificateFacts", "az_upper", "render_certificate_pdf"]

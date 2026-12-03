"""QR kodu HTML üçün — tək ``<path>`` (inline stil/skript yoxdur, CSP-yə uyğundur).

``verification.qr_matrix`` modul matrisini ``M x y h1v1h-1z`` addımlarına çevirir; şablon onu
``<svg viewBox="0 0 N N"><path d="…" fill="currentColor"/></svg>`` kimi çəkir.
"""

from __future__ import annotations

from dataclasses import dataclass

from apps.verification.public import qr_matrix


@dataclass(frozen=True)
class QrSvg:
    path: str
    size: int


def qr_svg_path(data: str) -> QrSvg:
    matrix = qr_matrix(data)
    parts = []
    for y, row in enumerate(matrix):
        x = 0
        width = len(row)
        while x < width:
            if row[x]:
                start = x
                while x < width and row[x]:
                    x += 1
                parts.append(f"M{start} {y}h{x - start}v1h-{x - start}z")
            else:
                x += 1
    return QrSvg(path="".join(parts), size=len(matrix))


__all__ = ["QrSvg", "qr_svg_path"]

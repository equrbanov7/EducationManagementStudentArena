"""Kurs təsvirindəki sertifikat vədləri (sahib 2026-12-09: «mövcud olanlardan da götür»).

Seed edilmiş sertifikatlı kursların (``it_catalog``, ``pro_catalog``) təsvirində «Sertifikat imtahanından ən azı 80%
toplayan tələbə QR kodlu rəsmi … sertifikatı alır.» kimi cümlələr var. «Sistem tənzimləmələri» → «Kurslar» açarı
sönülüdürsə bu cümlələr GÖSTƏRİLMİR — bazadakı təsvir DƏYİŞMİR (açar yandırılanda hər şey geri qayıdır).

Qayda (mühafizəkar): təsvir sətirlərə, sətir cümlələrə (``.`` / ``!`` / ``?`` / ``…`` + boşluq) bölünür; yalnız
5 dildən birində «sertifikat» sözü olan BÜTÖV cümlə çıxarılır (az/tr «sertifika(t)», en «certificate», ru
«сертификат», de «Zertifikat»). Qalan mətn, sətir sonları və boşluqlar olduğu kimi qalır.
"""

from __future__ import annotations

import re

from .switch import certificates_enabled

#: «sertifikat» sözü 5 dildə (böyük/kiçik hərf, Azərbaycan «İ»/«ı» daxil).
CERTIFICATE_WORD = re.compile(r"s[eə]rt[iİıI]f[iİıI]ka|certifica|сертификат|zertifikat", re.IGNORECASE)
#: Cümlə sonu (nöqtə / nida / sual / üç nöqtə, ola bilsin bağlanan dırnaq/mötərizə ilə) + ardınca boşluq.
_SENTENCE_BREAK = re.compile(r"(?<=[.!?…])([»\"')\]]*)(\s+)")


def _split_sentences(line: str) -> list[tuple[str, str]]:
    """``[(cümlə, ardındakı_boşluq)]`` — birləşdirəndə sətir dəqiq bərpa olunur."""
    parts, start = [], 0
    for match in _SENTENCE_BREAK.finditer(line):
        end = match.start(2)
        parts.append((line[start:end], match.group(2)))
        start = match.end()
    parts.append((line[start:], ""))
    return parts


def strip_certificate_sentences(text: str) -> str:
    """Sertifikat sözü olan bütöv cümlələri çıxarır; qalan mətnə toxunmur."""
    if not text or not CERTIFICATE_WORD.search(text):
        return text or ""
    lines = []
    for line in str(text).split("\n"):
        if not CERTIFICATE_WORD.search(line):
            lines.append(line)
            continue
        kept = [(sentence, gap) for sentence, gap in _split_sentences(line) if not CERTIFICATE_WORD.search(sentence)]
        rebuilt = "".join(sentence + gap for sentence, gap in kept).rstrip()
        if rebuilt.strip():
            lines.append(rebuilt)
    return re.sub(r"\n{3,}", "\n\n", "\n".join(lines)).strip("\n")


def public_description(text: str) -> str:
    """Göstəriləcək təsvir: açar yanılıdırsa dəyişməz, sönülüdürsə sertifikat cümlələri çıxarılmış."""
    if not text:
        return text or ""
    if certificates_enabled():
        return text
    return strip_certificate_sentences(text)


__all__ = ["CERTIFICATE_WORD", "public_description", "strip_certificate_sentences"]

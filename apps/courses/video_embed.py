"""Kurs resursunda YouTube / Vimeo video dərsləri (sahib 2026-12-03: «video dərslər … formatı çox elə»).

«Link» tipli resursun ünvanı tanınan video xidmətinə aiddirsə, kurs səhifəsində **kliklə yüklənən** oynadıcı
göstərilir: əvvəl yalnız önizləmə şəkli (``i.ytimg.com`` / ``vumbnail``), «Oynat» basılanda
``youtube-nocookie.com`` / ``player.vimeo.com`` iframe-i qurulur (``resource_embed.js``). Səhifə açılanda yalnız
çerezsiz statik önizləmə şəkli yüklənir — oynadıcı (və onun çerezləri) yalnız klikdən sonra; CSP ``frame-src``
yalnız bu iki hostu buraxır.

Yalnız **ciddi format** tanınır (11 simvollu YouTube ID, rəqəmli Vimeo ID); qalan hər şey adi keçid qalır —
istifadəçinin yazdığı URL heç vaxt birbaşa iframe ``src``-ə qoyulmur.
"""

from __future__ import annotations

import re
from dataclasses import dataclass
from urllib.parse import parse_qs, urlsplit

_YT_ID = re.compile(r"^[A-Za-z0-9_-]{11}$")
_VIMEO_ID = re.compile(r"^\d{6,12}$")
_YT_HOSTS = {"youtube.com", "www.youtube.com", "m.youtube.com", "music.youtube.com", "youtube-nocookie.com"}
_YT_SHORT_HOSTS = {"youtu.be", "www.youtu.be"}
_VIMEO_HOSTS = {"vimeo.com", "www.vimeo.com", "player.vimeo.com"}

#: CSP ``frame-src`` / ``img-src`` üçün (config/settings/components/csp.py).
FRAME_HOSTS = ("https://www.youtube-nocookie.com", "https://player.vimeo.com")
THUMB_HOSTS = ("https://i.ytimg.com", "https://vumbnail.com")


@dataclass(frozen=True)
class VideoEmbed:
    provider: str
    video_id: str
    start: int = 0

    @property
    def embed_url(self) -> str:
        if self.provider == "youtube":
            start = f"&start={self.start}" if self.start else ""
            return f"https://www.youtube-nocookie.com/embed/{self.video_id}?autoplay=1&rel=0&modestbranding=1{start}"
        return f"https://player.vimeo.com/video/{self.video_id}?autoplay=1&dnt=1"

    @property
    def thumbnail_url(self) -> str:
        if self.provider == "youtube":
            return f"https://i.ytimg.com/vi/{self.video_id}/hqdefault.jpg"
        return f"https://vumbnail.com/{self.video_id}.jpg"

    @property
    def provider_label(self) -> str:
        return "YouTube" if self.provider == "youtube" else "Vimeo"


def _start_seconds(raw: str) -> int:
    """``t=90`` / ``t=1m30s`` / ``start=90`` → saniyə (səhv formatda 0)."""
    raw = (raw or "").strip().lower()
    if raw.isdigit():
        return min(int(raw), 86400)
    match = re.fullmatch(r"(?:(\d+)h)?(?:(\d+)m)?(?:(\d+)s)?", raw)
    if not match or not any(match.groups()):
        return 0
    hours, minutes, seconds = (int(part or 0) for part in match.groups())
    return min(hours * 3600 + minutes * 60 + seconds, 86400)


def embed_for(url) -> VideoEmbed | None:
    """URL tanınan video xidmətinə aiddirsə ``VideoEmbed``, deyilsə ``None``."""
    try:
        parts = urlsplit(str(url or "").strip())
    except ValueError:
        return None
    if parts.scheme not in ("http", "https"):
        return None
    host = (parts.hostname or "").lower()
    query = parse_qs(parts.query)
    start = _start_seconds((query.get("t") or query.get("start") or [""])[0])
    segments = [segment for segment in parts.path.split("/") if segment]

    video_id = ""
    if host in _YT_SHORT_HOSTS and segments:
        video_id = segments[0]
    elif host in _YT_HOSTS:
        if segments[:1] == ["watch"]:
            video_id = (query.get("v") or [""])[0]
        elif len(segments) >= 2 and segments[0] in ("embed", "shorts", "live", "v"):
            video_id = segments[1]
    if video_id:
        return VideoEmbed("youtube", video_id, start) if _YT_ID.match(video_id) else None

    if host in _VIMEO_HOSTS and segments:
        candidate = segments[1] if segments[0] == "video" and len(segments) > 1 else segments[0]
        if _VIMEO_ID.match(candidate):
            return VideoEmbed("vimeo", candidate)
    return None


__all__ = ["FRAME_HOSTS", "THUMB_HOSTS", "VideoEmbed", "embed_for"]

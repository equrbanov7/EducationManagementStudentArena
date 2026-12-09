"""Sertifikat imtahanlarının adı (sahib 2026-12-09: «mövcud olanlardan da götür»).

Seed edilmiş sertifikat imtahanlarının adı «Frontend Developer — sertifikat imtahanı» kimidir. «Sistem tənzimləmələri»
→ «Kurslar» açarı sönülüdürsə ad «— sertifikat imtahanı» SONLUĞU olmadan göstərilir («Frontend Developer»).

YEGANƏ köməkçi :func:`display_exam_title`. İmtahan adı 140+ şablonda / bildirişdə ``exam.title`` kimi oxunduğu üçün o,
``Exam`` nümunəsinə yüklənmə anında tətbiq olunur (:func:`connect`):

* ``post_init`` — açar sönülüdürsə və ad sonluqla bitirsə ``instance.title`` göstəriş adına dəyişir, bazadakı ad
  ``instance._stored_certificate_title``-da saxlanır;
* ``pre_save`` — ad toxunulmayıbsa (göstəriş adı ilə eynidirsə) saxlamadan əvvəl BAZADAKI ad geri qoyulur, yəni
  forma / ``save()`` adı heç vaxt qısaltmır; istifadəçi adı özü dəyişibsə yeni adı yazılır;
* ``post_save`` — eyni sorğuda yenidən göstəriş adı.

Bazadakı ``Exam.title`` DƏYİŞMİR — açar yandırılanda tam ad qayıdır. ``values("exam__title")`` kimi lüğət
sorğularında köməkçi əl ilə çağırılır.
"""

from __future__ import annotations

import re

from .switch import certificates_enabled

#: « — sertifikat imtahanı» sonluğu (az + 4 dil), tire / defis / en-tire ilə.
_SUFFIX = re.compile(
    r"\s*[—–-]\s*(?:s[eə]rt[iİıI]f[iİıI]kat\s+imtahan[ıi]|certificate\s+exam(?:ination)?|"
    r"сертификационный\s+экзамен|экзамен\s+на\s+сертификат|sertifika\s+sınavı|zertifikatsprüfung)\s*$",
    re.IGNORECASE,
)


def strip_certificate_suffix(title: str) -> str:
    """«X — sertifikat imtahanı» → «X»; sonluq yoxdursa (və ya ad yalnız sonluqdan ibarətdirsə) dəyişməz."""
    if not title:
        return title or ""
    stripped = _SUFFIX.sub("", title)
    return stripped if stripped.strip() else title


def has_certificate_suffix(title) -> bool:
    return bool(title) and _SUFFIX.search(str(title)) is not None


def display_exam_title(title: str) -> str:
    """Göstəriləcək imtahan adı: açar yanılıdırsa dəyişməz, sönülüdürsə sertifikat sonluğu çıxarılmış."""
    if not has_certificate_suffix(title):
        return title or ""
    if certificates_enabled():
        return title
    return strip_certificate_suffix(title)


def _on_post_init(sender, instance, **kwargs):
    title = instance.__dict__.get("title")  # təxirə salınmış sahəyə toxunmuruq
    if not has_certificate_suffix(title):
        return
    shown = display_exam_title(title)
    if shown != title:
        instance._stored_certificate_title = title
        instance.title = shown


def _on_pre_save(sender, instance, **kwargs):
    stored = getattr(instance, "_stored_certificate_title", None)
    if stored and instance.title == strip_certificate_suffix(stored):
        instance.title = stored


def _on_post_save(sender, instance, **kwargs):
    stored = getattr(instance, "_stored_certificate_title", None)
    if stored and instance.title == stored:
        instance.title = strip_certificate_suffix(stored)


def connect() -> None:
    """``apps.courses.signals``-dan bir dəfə çağırılır (idempotent — ``dispatch_uid``)."""
    from django.db.models.signals import post_init, post_save, pre_save

    from apps.exams.models import Exam

    post_init.connect(_on_post_init, sender=Exam, dispatch_uid="courses.certificate_exam_title.post_init")
    pre_save.connect(_on_pre_save, sender=Exam, dispatch_uid="courses.certificate_exam_title.pre_save")
    post_save.connect(_on_post_save, sender=Exam, dispatch_uid="courses.certificate_exam_title.post_save")


__all__ = ["connect", "display_exam_title", "has_certificate_suffix", "strip_certificate_suffix"]

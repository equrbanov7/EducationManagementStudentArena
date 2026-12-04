"""«Fərdi yaradıcılıq işi» — dizayn fənlərinin qiymətləndirmə qaydası (sahib 2026-12-04).

Sahib: «bax bu fənnlərdə jurnalda fərdi yaradıcılıq işi balı yazma yeri olsun, ora vurub müəllim bunları köçürsün
jurnalda. sərbəst iş deyil də, bunudur, amma ancaq bu fənnlərdə görünsün. Bir də bunu aktiv etmək üçün də yer olsun,
əlavə fənn olarsa əlavə edə bilək. Burda 30 bal midterm, 10 bal davamiyyət, 10 bal da buradan gələcək bu fənnlərdə.»

Siyahıdakı fəndə (yalnız «midterm rejimi» semestrləri, 2026/2027+) imtahana qədər bal = davamiyyət 10 + midterm 30 +
fərdi yaradıcılıq işi 10. Fəallıq (seminar / laboratoriya ortası) bu fənlərdə giriş balına düşmür — üçüncü 10 bal
müəllimin jurnalda yazdığı fərdi yaradıcılıq işi balıdır (hər tələbəyə bir bal, 0–10). Başqa fənlərdə heç nə dəyişmir.

RİM «Sistem tənzimləmələri»:

* ``academic.creative_work_enabled`` — açar (defolt yanılı, :mod:`core.runtime_settings_creative_work`); söndürüləndə
  bütün fənlər əvvəlki qaydaya (davamiyyət + fəallıq + midterm) qayıdır, yazılmış ballar silinmir;
* :data:`SUBJECTS_KEY` — fənn siyahısı (kataloq ``Subject`` id-ləri). ``RuntimeSetting`` cədvəlində ayrıca sətirdir
  (forma açarı deyil — ``Spec`` yoxdur), «Fərdi yaradıcılıq işi fənləri» səhifəsindən əlavə olunur / çıxarılır. Oxu
  ``runtime_settings.overrides()``-in eyni keşindən gedir — hesab yollarına əlavə sorğu düşmür.

Bu modul ``apps``-dan heç nə import etmir — registrar və hesabat yolları buradan oxuyur.
"""

from __future__ import annotations

#: Üçüncü hissənin tavanı (= fəallığın yerinə).
CREATIVE_MAX = 10

#: RİM açarı (:mod:`core.runtime_settings_creative_work`).
SETTING_KEY = "academic.creative_work_enabled"
#: Fənn siyahısının ``RuntimeSetting`` açarı (dəyər: ``{"subjects": ["<uuid>", …]}``).
SUBJECTS_KEY = "academic.creative_work_subjects"

_EMPTY: frozenset = frozenset()
#: ``(saxlanmış dəyər, id-lər)`` — TƏK obyekt kimi əvəzlənir (thread-lər yarımçıq cüt görməsin).
_memo: list = [(None, _EMPTY)]


def enabled() -> bool:
    """RİM açarı — söndürülübsə qayda heç bir fəndə tətbiq olunmur."""
    from core import runtime_settings

    return runtime_settings.get_bool(SETTING_KEY)


def parse_subject_ids(raw) -> frozenset:
    """Saxlanmış dəyər → id-lər (mətn). Yararsız dəyər boş siyahı sayılır (qayda heç yerdə tətbiq olunmur)."""
    if isinstance(raw, dict):
        raw = raw.get("subjects")
    if not isinstance(raw, (list, tuple)):
        return _EMPTY
    return frozenset(str(item).strip().lower() for item in raw if isinstance(item, str) and item.strip())


def listed_subject_ids() -> frozenset:
    """Siyahıdakı fənlər (açardan asılı olmadan — idarə səhifəsi üçün). Testlərdə (``RUNTIME_SETTINGS_ENABLED=False``)
    baza oxunmur — siyahı boşdur, yəni qayda tətbiq olunmur (sorğu büdcələri dəyişmir)."""
    from core import runtime_settings

    if not runtime_settings.enabled():
        return _EMPTY
    stored = runtime_settings.overrides().get(SUBJECTS_KEY)
    src, ids = _memo[0]
    if stored is src:
        return ids
    ids = parse_subject_ids(stored)
    _memo[0] = (stored, ids)
    return ids


def active_subject_ids() -> frozenset:
    """Qaydanın İNDİ tətbiq olunduğu fənlər: açar yanılıdırsa siyahı, söndürülübsə boş."""
    ids = listed_subject_ids()
    if not ids or not enabled():
        return _EMPTY
    return ids


def applies_to_subject(subject_id, active_ids: frozenset | None = None) -> bool:
    """Fənn (id) siyahıdadır və açar yanılıdır (dövr qapısı registrar-dadır — ``apps.registrar.creative_work``)."""
    if not subject_id:
        return False
    ids = active_subject_ids() if active_ids is None else active_ids
    return bool(ids) and str(subject_id).lower() in ids


__all__ = [
    "CREATIVE_MAX",
    "SETTING_KEY",
    "SUBJECTS_KEY",
    "active_subject_ids",
    "applies_to_subject",
    "enabled",
    "listed_subject_ids",
    "parse_subject_ids",
]

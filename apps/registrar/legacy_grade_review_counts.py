"""Dəqiqləşdirmə növbəsinin SAYĞACLARI və SIRASI — hamısı TƏK sorğuda.

NİYƏ AYRI MODUL
---------------
:mod:`apps.registrar.legacy_grade_review` sorğu qatıdır və modul-ölçü büdcəsinə
(600 sətir) yaxındır. Sayğaclar isə öz-özlüyündə bir mövzudur: «növbədə nə qədər
var, neçəsinə baxılıb, hansı çip neçə sətir göstərir».

TARİXÇƏ
-------
* Əvvəl hər sayğac ayrıca ``COUNT`` idi: 16 sorğu, hər biri 169 min faktı oxuyurdu.
* Sonra hamısı bir ``COUNT(*) FILTER (WHERE …)`` aqreqatına yığıldı (1 sorğu). Amma
  hər ``FILTER`` bütün faktlar üzərində bütün şərtləri yenidən hesablayırdı, səhifə
  sorğusu isə eyni şərtlərlə cədvəli İKİNCİ dəfə oxuyub sıralayırdı (prod
  2026-12-22: ilk səhifə 33,7 s).
* İndi (2026-12-22) **bir oxuma**: cədvəl bir dəfə oxunur, YALNIZ növbəyə düşən
  sətirlər (hansısa kateqoriyada olanlar — prod-da ~23 min / 169 min) qayıdır, hər
  biri üçün kateqoriya bayraqları ilə. Sayğaclar, irəliləyiş və sıralanmış ``pk``
  siyahısı bu dar nəticədən Python-da çıxarılır; səhifənin 25 sətri sonra ayrıca
  (``legacy_grade_review_rows.load_page``) yüklənir.

⚠️ DOĞRULUQ: şərtlər burada YENİDƏN YAZILMIR. Hər bayraq ``CategorySpec.condition``-un
ÖZÜDÜR (``CASE WHEN şərt THEN true ELSE false``), yəni ``FILTER (WHERE şərt)`` ilə
eyni üç-qiymətli məntiq: ``NULL`` sayılmır. Sıra da köhnə ``order_by_severity`` ilə
eynidir: əvvəl şiddət dərəcəsi, sonra ``source_table``, ``source_pk`` — mətn sırası
Python-da yox, BAZANIN collation-u ilə (sorğu onları DB-də sıralayır, şiddət
isə üstündən sabit — stable — sıralama ilə tətbiq olunur). Köhnə və yeni yolun
eyni nəticə verdiyi ``test_legacy_grade_review_equivalence``-də sübut olunur.

⚠️ SƏTİR ADLARI MÖVQEYƏ GÖRƏDİR (``f_0``, ``f_1``, …), kateqoriya koduna görə yox:
kateqoriyaların bir hissəsi enum-dan doğulur və enum-a Python identifikatoru kimi
yararsız kod gələn gün kod-əsaslı alias SQL-i səssizcə sındırardı.
"""

from __future__ import annotations

from typing import NamedTuple

from django.db.models import BooleanField, Case, Q, Value, When

from .legacy_grade_review import (
    SEVERITY_LABELS,
    SEVERITY_ORDER,
    annotated_facts,
    apply_filters,
    category_specs,
    reviewed_condition,
    status_condition,
)
from .legacy_grade_review_page import page_specs

_FLAG = "f_"
_REVIEWED = "rv_"
_STATUS = "st_"

#: Heç bir sətri seçməyən neytral şərt (``|=`` üçün başlanğıc dəyər).
_NOTHING = Q(pk__in=())


def _flag(condition):
    return Case(When(condition, then=Value(True)), default=Value(False), output_field=BooleanField())


def counted_base(*, organization, user=None, filters=None):
    """Sayğacların ORTAQ bazası: struktur/fənn/müəllim/dövr/axtarış/görünüş süzgəcləri.

    ``status`` və ``severity`` QƏSDƏN çıxarılır — onlar bazanı deyil, sayğacın ŞƏRTİNİ
    dəyişir. Belə olmasa «baxılmayıb» seçiləndə məxrəc də daralar və faiz həmişə 0
    görünərdi.
    """
    scoped = dict(filters or {})
    scoped.pop("status", None)
    scoped.pop("severity", None)
    return apply_filters(
        annotated_facts(organization=organization, user=user),
        organization=organization,
        filters=scoped,
    )


class QueueSnapshot(NamedTuple):
    """Bir oxumanın nəticəsi: səthin sayğac formatı + süzgəclənmiş növbənin sıralı ``pk``-ları."""

    counts: dict
    ordered_ids: list


def _rank(flags, severity_of) -> int:
    """``order_by_severity``-nin ``CASE``-i: ən ağır uyğun şiddətin sırası, yoxdursa sonuncu."""
    for rank, severity in enumerate(SEVERITY_ORDER):
        if any(flag and severity_of[index] == severity for index, flag in enumerate(flags)):
            return rank
    return len(SEVERITY_ORDER)


def queue_snapshot(*, organization, user=None, filters=None) -> QueueSnapshot:
    """Növbə ekranının sayğacları + sıralı ``pk`` siyahısı — BİR sorğu.

    ``ordered_ids`` ``review_queue`` + ``order_by_severity`` ilə eyni sətirlər, eyni
    sıra (kateqoriya, şiddət və status süzgəci daxil); ``counts`` isə əvvəlki
    ``queue_counts`` formatıdır (status süzgəcindən asılı deyil).
    """
    filters = dict(filters or {})
    all_specs = category_specs(organization)
    shown = page_specs(all_specs, filters.get("view"))
    shown_index = [all_specs.index(spec) for spec in shown]
    severity_of = [spec.severity for spec in all_specs]

    by_code = {spec.code: index for spec, index in zip(shown, shown_index)}
    selected = [by_code[code] for code in (filters.get("categories") or ()) if code in by_code] or shown_index
    severity = str(filters.get("severity") or "").strip()
    severity_index = (
        [index for index in shown_index if severity_of[index] == severity] if severity in SEVERITY_ORDER else None
    )
    status = status_condition(str(filters.get("status") or "").strip(), organization)

    annotations = {f"{_FLAG}{index}": _flag(spec.condition) for index, spec in enumerate(all_specs)}
    annotations[_REVIEWED] = _flag(reviewed_condition(organization))
    if status is not None:
        annotations[_STATUS] = _flag(status)
    # ⚠️ SIRA VACİBDİR: bayraqlar süzgəclərdən ƏVVƏL annotasiya olunur, növbə isə bayraqların
    # özü ilə süzülür. ORM şərtə ``IS NOT NULL`` əlavə edib-etməməsini o anda mövcud join-ların
    # növündən asılı qurur; şərt başqa süzgəcdən SONRA qurulsa, bağlanmamış və ya sxemsiz
    # sətirlər üçün üç-qiymətli nəticə dəyişə bilir (bu, testdə tutulub). ``review_queue``
    # da şərti əvvəl, struktur süzgəclərini sonra tətbiq edir — eyni sıra.
    scoped = dict(filters)
    scoped.pop("status", None)
    scoped.pop("severity", None)
    flagged = apply_filters(
        annotated_facts(organization=organization, user=user).annotate(**annotations),
        organization=organization,
        filters=scoped,
    )
    in_any = _NOTHING
    for index in shown_index:
        in_any |= Q(**{f"{_FLAG}{index}": True})
    rows = (
        # Yalnız HANSISA göstərilən kateqoriyada olan sətirlər qayıdır: hər sayğacın şərti bu
        # birləşmənin alt çoxluğudur, ona görə rəqəmlər dəyişmir.
        flagged.filter(in_any)
        # Mətn sırası DB collation-u ilə; şiddət sırası aşağıda sabit sıralama ilə.
        .order_by("source_table", "source_pk", "pk").values_list("pk", *annotations)
    )

    flag_count = len(all_specs)
    totals = dict.fromkeys(shown_index, 0)
    reviewed = dict.fromkeys(shown_index, 0)
    queue_total = queue_reviewed = 0
    page = []
    for row in rows:
        pk, flags, is_reviewed = row[0], row[1 : flag_count + 1], row[flag_count + 1]
        for index in shown_index:
            if flags[index]:
                totals[index] += 1
                reviewed[index] += int(is_reviewed)
        in_queue = any(flags[index] for index in selected) and (
            severity_index is None or any(flags[index] for index in severity_index)
        )
        if not in_queue:
            continue
        queue_total += 1
        queue_reviewed += int(is_reviewed)
        if status is None or row[flag_count + 2]:
            page.append((_rank(flags, severity_of), pk))
    page.sort(key=lambda item: item[0])  # stable: eyni şiddətdə DB sırası qalır

    counts = {
        "progress": {
            "total": queue_total,
            "reviewed": queue_reviewed,
            "pending": max(queue_total - queue_reviewed, 0),
            "percent": int(round(queue_reviewed * 100 / queue_total)) if queue_total else 0,
        },
        "categories": [
            {
                "code": spec.code,
                "label": str(spec.label),
                "hint": str(spec.hint),
                "severity": spec.severity,
                "severity_label": str(SEVERITY_LABELS[spec.severity]),
                "source": spec.source,
                "total": totals[index],
                "reviewed": reviewed[index],
            }
            for spec, index in zip(shown, shown_index)
        ],
    }
    return QueueSnapshot(counts=counts, ordered_ids=[pk for _rank_value, pk in page])


def queue_counts(*, organization, user=None, filters=None):
    """İrəliləyiş + hər kateqoriyanın (ümumi, baxılmış) cütü — BİR sorğu."""
    return queue_snapshot(organization=organization, user=user, filters=filters).counts


__all__ = ["QueueSnapshot", "counted_base", "queue_counts", "queue_snapshot"]

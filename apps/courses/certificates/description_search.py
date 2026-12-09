"""Kurs axtarışı göstəriləni axtarsın (sahib 2026-12-09): sertifikat sönülüdürsə təsvirin sertifikat cümlələri sayılmır.

``tolerant_q`` (``core.search_text``) təsviri bazadakı kimi yoxlayır. Açar sönülüdürsə kart təsvirin sertifikat
cümlələrini göstərmir (:mod:`.description`), deməli «sertifikat» axtarışı kursu o cümləyə görə TAPMAMALIDIR.

:func:`course_search_q` ``tolerant_q`` ilə eyni məntiqi qurur (tokenlər VƏ, sahələr VƏ YA, kod sahələrində bitişik
şablon), yalnız təsvir şərti dəyişir:

* təsvirində sertifikat sözü OLMAYAN kurs — təsvir bazada olduğu kimi yoxlanır (göstərilən mətn eynidir);
* sertifikat sözü OLAN kurslar (bir neçə seed edilmiş kurs) — təsvir Python-da :func:`strip_certificate_sentences`
  ilə təmizlənir və token şablonu ona tətbiq olunur; uyğun gələnlər ``pk__in`` ilə qoşulur.

Açar yanılıdırsa nəticə ``tolerant_q`` ilə tam eynidir.
"""

from __future__ import annotations

import re

from django.db.models import Q

from core.search_text import fold_regex, tokens_of, tolerant_q

from .description import strip_certificate_sentences
from .switch import certificates_enabled

#: :data:`.description.CERTIFICATE_WORD`-un PostgreSQL ``~*`` şəkli.
CERTIFICATE_WORD_SQL = r"(s[eə]rt[iİıI]f[iİıI]ka|certifica|сертификат|zertifikat)"
#: Python-da yoxlanan namizəd kurs tavanı (sertifikat sözü olan təsvirlər — bir neçə seed kursu).
MAX_CANDIDATES = 500


def course_search_q(query, queryset, *, fields, compact_fields=(), description_field="description"):
    """``tolerant_q(query, fields, compact_fields=...)``-in göstərilən təsvirə görə variantı; sorğu boşdursa ``None``."""
    if certificates_enabled() or description_field not in fields:
        return tolerant_q(query, fields, compact_fields=compact_fields)
    tokens = tokens_of(query)
    others = tuple(field for field in fields if field != description_field)
    coded = tuple(compact_fields or ())
    if not tokens or not (fields or coded):
        return None

    candidates = list(
        queryset.filter(**{f"{description_field}__iregex": CERTIFICATE_WORD_SQL})
        .order_by()
        .values_list("pk", description_field)[:MAX_CANDIDATES]
    )
    shown = [(pk, strip_certificate_sentences(text or "")) for pk, text in candidates]
    plain_description = ~Q(**{f"{description_field}__iregex": CERTIFICATE_WORD_SQL})

    combined = Q()
    for token in tokens:
        pattern = fold_regex(token)
        compiled = re.compile(pattern, re.IGNORECASE)
        matching = [pk for pk, text in shown if compiled.search(text)]
        any_field = Q(**{f"{description_field}__iregex": pattern}) & plain_description
        if matching:
            any_field |= Q(pk__in=matching)
        other = tolerant_q(token, others, compact_fields=coded)
        if other is not None:
            any_field |= other
        combined &= any_field
    if len(tokens) > 1 and coded:
        glued = tolerant_q(query, (), compact_fields=coded)  # kod sahələrində bitişik yazılış («CC 101» → «CC101»)
        if glued is not None:
            combined |= glued
    return combined


__all__ = ["CERTIFICATE_WORD_SQL", "course_search_q"]

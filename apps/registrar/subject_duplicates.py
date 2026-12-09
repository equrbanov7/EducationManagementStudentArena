"""Ehtimal olunan DUBLİKAT fənlər (yalnız OXU) — müəllim rəyi Q1, 2026-10-08.

Sual bankının fənn seçicisində eyni fənn iki dəfə görünürdü: «VoIP sistemlərinin …» və
«Vo İP sistemlərinin …» (ayrı kodlar). Bu modul təşkilat daxilində NORMALLAŞDIRILMIŞ adı
eyni olan fənləri qruplaşdırır ki, admin baxıb hansının saxlanacağına qərar versin.
HEÇ NƏ birləşdirilmir/silinmir — birləşdirmə ayrıca, şüurlu əməliyyatdır.

Normallaşdırma: registr qatlanır (türk «İ/I» qaydası ilə), az hərfləri latın əkizinə
(ə→e, ı→i, ö→o, ü→u, ğ→g, ş→s, ç→c), diakritika atılır, hərf/rəqəmdən başqa hər şey
(boşluq, nöqtə, defis, mötərizə) silinir: «Vo İP sistemlərinin» → «voipsistemlerinin».
"""

from __future__ import annotations

import unicodedata
from collections import defaultdict
from dataclasses import dataclass, field

from django.db.models import Count

_FOLD = str.maketrans(
    {
        "İ": "i",
        "I": "i",
        "ı": "i",
        "Ə": "e",
        "ə": "e",
        "Ö": "o",
        "ö": "o",
        "Ü": "u",
        "ü": "u",
        "Ğ": "g",
        "ğ": "g",
        "Ş": "s",
        "ş": "s",
        "Ç": "c",
        "ç": "c",
    }
)


def normalized_subject_key(name: str) -> str:
    """Müqayisə açarı — boşluq/durğu/registr/az hərfinə dözümlü."""
    text = unicodedata.normalize("NFKD", str(name or "").translate(_FOLD))
    text = "".join(ch for ch in text if not unicodedata.combining(ch)).casefold()
    return "".join(ch for ch in text if ch.isalnum())


def same_subject_name(left, right) -> bool:
    """İki fənn adı dublikatdır (boş ad heç nəyə bərabər deyil) — patok qaydası (``schedule.is_joint_lecture``)."""
    key = normalized_subject_key(left)
    return bool(key) and key == normalized_subject_key(right)


def similar_subject_names(left, right) -> bool:
    """«Bunu nəzərdə tuturdunuz?» ipucu üçün OXŞAR ad (sahib 2026-12-10, imtahan 68/98): biri o birinin içindədir
    («Xarici dil-1» ⊂ «İxtisasyönümlü xarici dil-1») və ya mətn ≥ 75% üst-üstə düşür. Sondakı səviyyə rəqəmi
    fərqlidirsə («… dil-1» ↔ «… dil-3») oxşar DEYİL. Yalnız ipucudur — körpü bunu heç vaxt istifadə etmir."""
    import re
    from difflib import SequenceMatcher

    a, b = normalized_subject_key(left), normalized_subject_key(right)
    if not a or not b or a == b or min(len(a), len(b)) < 5:
        return a == b and bool(a)
    level_a, level_b = re.search(r"\d+$", a), re.search(r"\d+$", b)
    if level_a and level_b and level_a.group() != level_b.group():
        return False
    if a in b or b in a:
        return True
    return SequenceMatcher(None, a, b).ratio() >= 0.75


@dataclass
class DuplicateGroup:
    organization: object
    key: str
    subjects: list = field(default_factory=list)  # [{"id", "code", "name", "is_active", "offerings"}]


def find_duplicate_subject_groups(*, organizations, include_inactive: bool = False) -> list[DuplicateGroup]:
    """Hər təşkilatda normallaşdırılmış adı eyni olan ≥2 fənn — admin baxışı üçün."""
    from apps.registrar.models import Subject

    groups: list[DuplicateGroup] = []
    for organization in organizations:
        queryset = Subject.objects.filter(organization=organization)
        if not include_inactive:
            queryset = queryset.filter(is_active=True)
        rows = queryset.annotate(offering_count=Count("offerings", distinct=True)).order_by("name", "code")
        buckets: dict[str, list] = defaultdict(list)
        for subject in rows:
            key = normalized_subject_key(subject.name)
            if key:
                buckets[key].append(subject)
        for key, subjects in sorted(buckets.items()):
            if len(subjects) < 2:
                continue
            groups.append(
                DuplicateGroup(
                    organization=organization,
                    key=key,
                    subjects=[
                        {
                            "id": str(subject.pk),
                            "code": subject.code,
                            "name": subject.name,
                            "is_active": subject.is_active,
                            "offerings": subject.offering_count,
                        }
                        for subject in subjects
                    ],
                )
            )
    return groups


__all__ = ["DuplicateGroup", "find_duplicate_subject_groups", "normalized_subject_key"]

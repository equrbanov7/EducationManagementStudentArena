"""Yük sətri ədəd sahələrinin yuxarı həddi və modaldakı adları (QA 2026-12-19, ``tasks._coerce`` işlədir)."""

from __future__ import annotations

#: Bir fənnin krediti üçün yuxarı hədd (sahib 2026-12-19: «60-da qalsın»).
MAX_CREDITS = 60

#: Ədəd sahələrinin YUXARI həddi (QA 2026-12-19): yalnız ``< 0`` yoxlanırdı — 70 000 kredit / 99 999 999 999 saat
#: DB sütununu (smallint / int) aşırdı və sətir yaddaşı 500 verirdi. Hədlər real yükdən çox genişdir (prod maks.:
#: 720 saat, 110 tələbə, 60 kredit) — yalnız səhv yazını tutur. Sahə yoxdursa → ``_DEFAULT_MAX``.
INT_MAX = {
    "student_count": 10000,
    "union_count": 500,
    "subgroup_count": 500,
    "lab_group_count": 500,
    # Sahib 2026-12-19: kredit ən çox 60 (intensivdəki ``MAX_CREDITS`` ilə eyni); 0 saatlıq sətir isə qəbul olunur.
    "credits_value": MAX_CREDITS,
    "order": 32767,
    "total_hours": 100000,
}
DEFAULT_MAX = 10000

#: Xəta mesajında daxili açar («lecture_plan») əvəzinə modaldakı ad (QA 2026-12-19).
FIELD_LABELS = {
    "student_count": "Tələbə sayı",
    "union_count": "Axın sayı",
    "subgroup_count": "Qrup / yarımqrup sayı",
    "lab_group_count": "Laboratoriya qrupu sayı",
    "lecture_plan": "Mühazirə (plan)",
    "lecture_total": "Mühazirə (cəmi)",
    "seminar_plan": "Seminar (plan)",
    "seminar_total": "Seminar (cəmi)",
    "lab_plan": "Laboratoriya (plan)",
    "lab_total": "Laboratoriya (cəmi)",
    "official_lecture_hours": "Rəsmi mühazirə saatı",
    "official_seminar_hours": "Rəsmi seminar saatı",
    "official_lab_hours": "Rəsmi laboratoriya saatı",
    "consult_hours": "Məsləhət saatı",
    "exam_hours": "İmtahan saatı",
    "thesis_hours": "Buraxılış işi saatı",
    "postgrad_hours": "Magistr / doktorant saatı",
    "practice_research_hours": "Elmi-tədqiqat təcrübəsi",
    "practice_production_hours": "İstehsalat təcrübəsi",
    "credits_value": "Hesabat üçün əsas kredit",
    "order": "Sıra",
    "total_hours": "Cəmi saat",
}


def field_label(field: str) -> str:
    return FIELD_LABELS.get(field, field)

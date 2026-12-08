"""Profil «exam-score-entry» — seçilmiş açılışın doldurulması (siyahı, KPI, vərəq, idxal URL-ləri).

2026-09-14 (W2 `w2paper`): ``exam_score_entry`` bölmə modulundan (SOFT_CAP=600)
buraya köçürülüb; davranış eynidir. Əlavə: sual şəbəkəsi
(``question_count`` / ``question_max`` — defolt sonuncu vərəqdən), sual sayı
seçimi və idxal sütunlarında S1..Sn.
"""

from django.template.defaultfilters import floatformat
from django.urls import reverse
from django.utils.translation import pgettext

from apps.accounts.views._helpers.formatting import _append_query_params

SECTION = "exam-score-entry"
_CTX = "registrar.exam_score_entry"


def _fill_offering(
    section, offering, period, service, sheets_service, selected_org, is_superadmin, sheet_kind="", assessment="final"
):
    """Seçilmiş açılış: metadata (müəllim, qrup, fənn), siyahı, KPI, partiyalar, idxal URL-ləri.

    ``sheet_kind`` — partiya siyahısının növ çipi (``written`` / ``practical`` / boş = hamısı).
    Formanın defoltları (o cümlədən ``exam_kind``) SÜZÜLMƏMİŞ sonuncu vərəqdən gəlir.

    2026-10-25: ``assessment`` — midterm / final. Midterm siyahısı jurnalın «Midterm» xanasından
    (``exam_score_midterm.roster_for_offering``), vərəqlər və sütun defoltları imtahana görə; fayl
    idxalı yalnız final üçündür.
    """
    from apps.registrar.public import exam_score_import as importer

    is_midterm = assessment == service.exam_score_assessment.MIDTERM
    roster = (
        service.exam_score_midterm.roster_for_offering(offering=offering)
        if is_midterm
        else service.roster_for_offering(offering=offering)
    )
    section["rows"] = roster["rows"]
    # 2026-12-08 (sahib): fəndən azad olunanlar — YALNIZ finalda, ən aşağıda; yekun bal 100 üzərindən (giriş yoxdur).
    section["exempt_rows"] = [] if is_midterm else _exempt_rows(offering)
    section["exempt_accept"] = service.exam_score_period_lock.EVIDENCE_ACCEPT
    section["exam_score_max"] = roster["exam_score_max"]
    section["journal_locked"] = _journal_locked(offering)
    section.update(_roster_kpis(roster["rows"]))
    section["kpi_tiles"] = _kpi_tiles(section)
    section["tabs"] = [{"key": "manual", "label": pgettext(_CTX, "Əl ilə daxil et"), "current": True}]
    if not is_midterm:
        section["tabs"].append(
            {"key": "import", "label": pgettext(_CTX, "Fayldan yüklə (XLSX / CSV)"), "current": False}
        )
    section["offering_meta"] = {
        "subject_code": offering.subject.code,
        "subject_name": offering.subject.name,
        "group_label": service.offering_label(offering),
        "instructor": sheets_service.instructor_label(offering) or "—",
        "period_label": f"{period.season_label} — {period.name}",
    }
    sheets = sheets_service.sheets_for_offering(offering=offering, assessment=assessment)
    section["sheet_defaults"] = sheets_service.latest_sheet_defaults(
        sheets, assessment=assessment, cap=roster["exam_score_max"]
    )
    section["sheets_total"] = len(sheets)
    section["sheets"] = [row for row in sheets if not sheet_kind or row["exam_kind"] == sheet_kind]
    section["sheet_kind"] = sheet_kind
    section["exam_kind_options"] = service.exam_score_changes.exam_kind_options(with_all=False)
    defaults = section["sheet_defaults"]
    defaults["examiner_name"] = defaults["examiner_name"] or sheets_service.instructor_label(offering)
    # 2026-09-14 (sahibin rəyi): yoxlayan / nəzarətçi təşkilatın müəllimlərindən
    # SEÇİLİR; defolt yoxlayan = açılışın müəllimi (əvvəlcədən seçili).
    teachers = service.teachers_for_organization(organization=selected_org)
    teacher_ids = {row["id"] for row in teachers}
    instructor_id = str(offering.instructor_id) if offering.instructor_id else ""
    if instructor_id and instructor_id not in teacher_ids:
        teachers.insert(0, {"id": instructor_id, "name": sheets_service.instructor_label(offering)})
        teacher_ids.add(instructor_id)
    defaults["examiner_id"] = (
        defaults.get("examiner_id") if defaults.get("examiner_id") in teacher_ids else instructor_id
    )
    defaults["invigilator_id"] = defaults.get("invigilator_id") if defaults.get("invigilator_id") in teacher_ids else ""
    section["teachers"] = teachers
    section["exam_kind_label"] = next(
        (o["label"] for o in section["exam_kind_options"] if o["value"] == defaults["exam_kind"]), ""
    )
    section["steps"] = _steps(offering=offering, saved=section["saved_flag"])
    # 2026-10-25: sütun-sütun maksimumlar (cəmi = tavan); köhnə «sual sayı × bir sualın maks» onlardan çıxır.
    maxes = list(section["sheet_defaults"].get("question_maxes") or [])
    section["column_maxes"] = maxes
    section["column_maxes_csv"] = ",".join(str(v) for v in maxes)
    section["question_count"] = len(maxes)
    section["question_max"] = max(maxes) if maxes else service.exam_score_questions.QUESTION_MAX_DEFAULT
    # 2026-11-17 (sahib): imtahan + apellyasiya xanası — apellyasiya varsa imtahan xanası apellyasiyadan əvvəlki bal.
    for row in roster["rows"]:
        service.exam_score_appeal.attach_row(row)
    _attach_question_cells(roster["rows"], service.exam_score_questions.QUESTION_COUNT_MAX, maxes)
    # Təsdiq dialoqu üçün server şkalası (json_script) — hərf/keçid JS-də eyni qayda ilə.
    section["confirm_config"] = {
        "letter_bands": roster["letter_bands"],
        "pass_threshold": roster["pass_threshold"],
        "min_final_exam_score": roster["min_final_exam_score"],
        "exam_score_max": int(roster["exam_score_max"]),
    }
    section["import_columns"] = importer.template_columns(
        roster["exam_score_max"], section["question_count"], section["question_max"]
    )
    section["import_max_rows"] = importer.MAX_ROWS
    section["import_max_upload_mb"] = importer.MAX_UPLOAD_BYTES // (1024 * 1024)
    org_param = {"ese_org": str(selected_org.pk)} if is_superadmin else {}
    section["import_template_url"] = _append_query_params(
        reverse("accounts:exam_score_import_template"), offering=str(offering.pk), **org_param
    )
    section["import_template_csv_url"] = _append_query_params(
        reverse("accounts:exam_score_import_template"), offering=str(offering.pk), format="csv", **org_param
    )
    section["import_preview_url"] = reverse("accounts:exam_score_import_preview")
    section["import_apply_url"] = reverse("accounts:exam_score_import_apply")


def _exempt_rows(offering) -> list:
    from apps.registrar.public import exempt_final

    return exempt_final.offering_rows(offering)


def _attach_question_cells(rows, question_count_max, maxes) -> None:
    """Hər sətrə S1..S10 xanaları (`index`, `label`, `value`, `off`) — şablonda iç-içə döngü əvəzinə hazır siyahı.

    Sual sayından artıq xanalar (`off`) şablonda `hidden` + `disabled` render olunur; JS
    «Sual sayı» dəyişəndə açıb-bağlayır. Sonuncu daxiletmənin bölgüsü dəyər kimi.

    2026-10-08 (tutum testi): xananın 0..max variantları serverdə render OLUNMUR
    (`_roster.html` şərhinə bax) — `question_score_options` siyahısı artıq yoxdur;
    imtahan balının göstərişi (`exam_display`, `floatformat:0` ilə eyni) bir dəfə hesablanır.
    """
    question_count = len(maxes)
    for row in rows:
        values = [str(v) for v in (row.get("question_scores") or [])]
        row["question_cells"] = [
            {
                "index": index,
                "label": f"S{index}",
                "value": values[index - 1] if index <= len(values) else "",
                "off": index > question_count,
                "max": maxes[index - 1] if index <= question_count else "",
            }
            for index in range(1, question_count_max + 1)
        ]
        if row.get("appeal_set") or row.get("concession_set"):  # 2026-12-08: güzəştdən əvvəlki imtahan balı
            row["exam_display"] = row.get("exam_base_display", "")
        else:
            row["exam_display"] = floatformat(row["exam_score"], 0) if row.get("exam_score") is not None else ""
        _mark_test_result(row, values, question_count)


def _mark_test_result(row, values, question_count) -> None:
    """Sahib 2026-11-18: bal bu ekrandan yox, TESTDƏN gəlibsə (onlayn imtahan körpüsü — ekranda imtahan yazısı yoxdur,
    müəllimin jurnalda əl ilə yazdığı midterm deyil) S-xanaları KİLİDLİDİR (`from_test`); tək sütunda S1 yekunu
    göstərir. Düzəliş yalnız «Apellyasiya balı» xanası ilə."""
    exam_entries = [entry for entry in row.get("entries") or () if entry.get("kind") not in ("appeal", "concession")]
    row["from_test"] = bool(row.get("has_score") and not exam_entries and not row.get("teacher_written"))
    if row["from_test"] and question_count == 1 and not values and row["question_cells"]:
        row["question_cells"][0]["value"] = row["exam_display"]


def _steps(*, offering, saved) -> list:
    """«Seç → Yoxla → Yaz» lenti (ems_ui/_stepper). JS yalnız 2↔3 arasını canlı dəyişir."""
    if offering is None:
        return [
            {"label": pgettext(_CTX, "Seç"), "state": "current", "note": pgettext(_CTX, "qrup və fənni seçin")},
            {"label": pgettext(_CTX, "Yoxla"), "state": "todo", "note": ""},
            {"label": pgettext(_CTX, "Yaz"), "state": "todo", "note": ""},
        ]
    return [
        {"label": pgettext(_CTX, "Seç"), "state": "done", "note": ""},
        {
            "label": pgettext(_CTX, "Yoxla"),
            "state": "done" if saved else "current",
            "note": pgettext(_CTX, "balları yazın və ya faylı yoxlayın"),
        },
        {
            "label": pgettext(_CTX, "Yaz"),
            "state": "done" if saved else "todo",
            "note": pgettext(_CTX, "yadda saxlanıldı") if saved else "",
        },
    ]


def _kpi_tiles(section) -> list:
    """ems_ui/_kpi_row kartları — «dəyişdirilib» kartını JS canlı yeniləyir (key=dirty)."""
    avg = section["kpi_avg"]
    return [
        {
            "label": pgettext(_CTX, "Tələbə"),
            "value": section["kpi_students"],
            "note": pgettext(_CTX, "qeydiyyatlı"),
            "key": "students",
        },
        {
            "label": pgettext(_CTX, "Bal yazılıb"),
            "value": section["kpi_recorded"],
            "note": pgettext(_CTX, "sistemə köçürülüb"),
            "tone": "accent-success" if section["kpi_recorded"] else "",
            "key": "recorded",
        },
        {
            "label": pgettext(_CTX, "Gözləyir"),
            "value": section["kpi_pending"],
            "note": pgettext(_CTX, "bal yazılmayıb"),
            "tone": "accent-warning" if section["kpi_pending"] else "",
            "key": "pending",
        },
        {
            "label": pgettext(_CTX, "Orta imtahan balı"),
            "value": avg if avg is not None else "—",
            "note": "%s %s" % (pgettext(_CTX, "maksimum"), section["exam_score_max"]),
            "key": "avg",
        },
        {
            "label": pgettext(_CTX, "Dəyişdirilib"),
            "value": 0,
            "note": pgettext(_CTX, "yadda saxlanmayıb"),
            "key": "dirty",
        },
    ]


def _roster_kpis(rows) -> dict:
    """Bölmə başındakı KPI rəqəmləri — siyahı ARTIQ yaddaşdadır, əlavə sorğu yoxdur."""
    recorded = [row for row in rows if row.get("has_score")]
    scores = [row["exam_score"] for row in recorded if row.get("exam_score") is not None]
    return {
        "kpi_students": len(rows),
        "kpi_recorded": len(recorded),
        "kpi_pending": len(rows) - len(recorded),
        "kpi_avg": round(sum(scores) / len(scores), 1) if scores else None,
    }


def _journal_locked(offering) -> bool:
    """Jurnal bağlıdırmı — səthdə «bal yenə yazılır» izahını göstərmək üçün."""
    from apps.registrar.public import gradebook

    return gradebook.journal_is_locked(offering)

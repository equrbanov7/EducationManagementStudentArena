"""Bal/davamiyyət formaları brauzerin «sahə bərpası»na bağlıdır (sahib 2026-12-25, MR-002428).

«Geri» ilə (və ya boşaldılmış vərəq təzədən açılanda) Chrome seçimləri SIRA ilə qaytarır. Bu arada xanaların bir hissəsi
kilidlənib seçimdən çıxıbsa sıra sürüşür: q/b başqa tələbənin/günün xanasına düşür, 8 bal i/e olur və avtomatik yazılır.
Əsl Chrome-da təkrarlanıb; formada ``autocomplete="off"`` bərpanı tam söndürür.
"""

import re
from pathlib import Path

import pytest

ROOT = Path(__file__).resolve().parents[3]
REGISTRAR = "apps/registrar/templates/registrar/"
SCORES = "apps/accounts/templates/accounts/partials/exam_score_entry/"

FORMS = [
    (REGISTRAR + "partials/_jd_grid.html", "data-jd-marks-form"),
    (REGISTRAR + "partials/_jd_kollokvium.html", "jd-kollokvium-form"),
    (REGISTRAR + "partials/_jd_selfwork.html", 'data-jd-draft="selfwork"'),
    (REGISTRAR + "partials/_jd_coursework.html", "data-jd-cw-form"),
    (REGISTRAR + "partials/_jd_creative_work.html", "jd2-crw-form"),
    (REGISTRAR + "partials/_joint_journal_grid.html", 'id="joint-marks-form"'),
    (REGISTRAR + "partials/_joint_journal_lesson.html", "joint-create"),
    (REGISTRAR + "partials/_jd_lesson_modal.html", "data-jd-lesson-form"),
    (REGISTRAR + "rubric_grade.html", 'method="post"'),
    (SCORES + "_roster.html", 'id="ese-roster-form"'),
    (SCORES + "_chance_body.html", "data-ese-chance-form"),
    (SCORES + "_exempt.html", "data-ese-exempt-form"),
]


@pytest.mark.parametrize(("path", "marker"), FORMS)
def test_mark_form_turns_off_browser_field_restore(path, marker):
    html = (ROOT / path).read_text(encoding="utf-8")
    openings = [chunk.split("\n", 1)[0] for chunk in re.split(r"(?=<form\b)", html) if chunk.startswith("<form")]
    form = [line for line in openings if marker in line]
    assert len(form) == 1, f"{path}: «{marker}» forması tapılmadı"
    assert re.match(r'<form autocomplete="off"', form[0]), f"{path}: brauzer köhnə seçimləri başqa xanalara qaytarar"

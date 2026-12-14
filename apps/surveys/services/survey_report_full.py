"""Ümumi sorğunun «Tam hesabat»ı (XLSX, ``mode=full``) — sahib 2026-12-07.

«Təqribi yox, tam konkret ədədlər: hansı sualda neçə nəfər nəyi seçib, kim nə qədər yazıb — hər şey; açıq
cavablar da; cədvəl səliqəli və rəngli olsun; faizdən əlavə sayın özü də ədəd olaraq görünsün.»

Yalnız canlı nəticəni görənə (RİM rəhbəri / superadmin — ``access.can_view_live_results``) verilir; sorğu davam
edirsə «ARALIQ HESABAT», bağlanıbsa «Yekun hesabat». Rəqəmlər ``question_results(exact=True)`` ilə DƏQİQDİR
(say + 0,1-lik faiz), açıq cavabların HAMISI var (kimliksiz, göndəriş sırası deyil — sabit HMAC sırası).
Qoruma qalır: anonim sorğuda ``< k`` cavablı sual / meyar / qrup xanası «<k», kimlik heç yerdə yoxdur.

Vərəqlər: Xülasə · Suallar · Meyarlar · Bölmələr · Açıq cavablar · İştirak · Orta bal (5 ölçü) ·
Paylanma (5 ölçü; hər qrup üçün «say» və «%» yan-yana).
"""

from __future__ import annotations

from django.utils import timezone
from django.utils.translation import pgettext

from ..constants import CHOICE_KINDS, MATRIX_NA, TEXT_KINDS, QuestionKind
from .answers import matrix_rows
from .survey_breakdown import REPORT_DIMENSIONS, SurveyFilters, attach_breakdowns, dimension_head, order_keys
from .survey_participation import PARTICIPATION_DIMENSIONS, participation_breakdown
from .survey_report import average_pivots, protected_label, protected_note
from .survey_results import participation, question_results

CTX = "surveys.export"
PCT = "0.0%"
AVG = "0.00"
#: Orta bal (1–5) rəng şkalası: qırmızı → sarı → yaşıl.
AVG_SCALE = (3.0, 3.75, 4.5)
AUTO = None  # sütunun öz min / median / max-ı


def _share(part, whole):
    return round(part / whole, 4) if whole else None


def _scored_avg(counts: dict):
    scored = sum(c for score, c in counts.items() if score != MATRIX_NA)
    if not scored:
        return None, 0
    return round(sum(score * c for score, c in counts.items() if score != MATRIX_NA) / scored, 2), scored


def _number(label):
    text = str(label or "").strip()
    return int(text) if text.isdigit() else text


def _hidden(k) -> str:
    return pgettext(CTX, "gizli (%(k)s-dan az cavab)") % {"k": k}


# ── Xülasə ──────────────────────────────────────────────────────────────────


def _criteria(results) -> list:
    """Hər cədvəl sualının hər meyarı: ``{section, label, avg, counts{1..5}, na, scored}``."""
    items = []
    for card in results["questions"]:
        if card["kind"] != QuestionKind.MATRIX or card["hidden"]:
            continue
        for item in card.get("matrix") or []:
            if item["hidden"]:
                continue
            counts = {cell["score"]: cell["count"] or 0 for cell in item["cells"]}
            items.append(
                {
                    "section": card["question"].display_text,
                    "label": item["label"],
                    "avg": item["avg"],
                    "counts": counts,
                    "na": item["na"] or 0,
                    "scored": item["scored"] or 0,
                }
            )
    return items


def _nps_parts(card):
    counts = {bucket["score"]: bucket["count"] or 0 for bucket in card["buckets"]}
    total = sum(counts.values())
    promoters = sum(c for score, c in counts.items() if score >= 9)
    detractors = sum(c for score, c in counts.items() if score <= 6)
    return total, promoters, total - promoters - detractors, detractors


def _summary(survey, results, overall, interim) -> dict:
    kpi = [
        [pgettext(CTX, "Hədəf auditoriya (nəfər)"), {"v": overall["expected"], "fmt": "#,##0"}, ""],
        [pgettext(CTX, "Sorğunu dolduran (nəfər)"), {"v": overall["completed"], "fmt": "#,##0"}, ""],
        [
            pgettext(CTX, "İştirak"),
            {"v": _share(overall["completed"], overall["expected"]), "fmt": PCT},
            pgettext(CTX, "dolduran / hədəf"),
        ],
        [
            pgettext(CTX, "Nəticəyə düşən cavab"),
            {"v": results["n"], "fmt": "#,##0"},
            pgettext(CTX, "anonim sorğuda cavablar ≥ k-lıq partiyalarla köçür — dolduranla fərq bufer növbəsidir"),
        ],
    ]
    for card in results["questions"]:
        if card["hidden"] or card["kind"] in TEXT_KINDS or card["kind"] in CHOICE_KINDS:
            continue
        text = card["question"].display_text
        if card.get("avg") is not None:
            kpi.append([pgettext(CTX, "%(q)s — orta") % {"q": text}, {"v": card["avg"], "fmt": AVG}, ""])
        if card["kind"] == QuestionKind.NPS and card.get("buckets"):
            total, promoters, _passives, detractors = _nps_parts(card)
            if total:
                score = round(100 * (promoters - detractors) / total, 1)
                note = pgettext(CTX, "tövsiyə edən (9–10): %(p)s nəfər · tənqidçi (0–6): %(d)s nəfər") % {
                    "p": promoters,
                    "d": detractors,
                }
                kpi.append([pgettext(CTX, "%(q)s — NPS") % {"q": text}, {"v": score, "fmt": "0.0"}, note])
    blocks = [
        {
            "header": [pgettext(CTX, "Göstərici"), pgettext(CTX, "Dəyər"), pgettext(CTX, "Qeyd")],
            "rows": kpi,
        }
    ]
    sections = []
    for card in results["questions"]:
        if card["kind"] == QuestionKind.MATRIX and not card["hidden"] and card.get("buckets"):
            counts = {bucket["score"]: bucket["count"] or 0 for bucket in card["buckets"]}
            total = sum(counts.values())
            sections.append(
                [
                    card["question"].display_text,
                    card.get("avg"),
                    _share(counts.get(4, 0) + counts.get(5, 0), total),
                    _share(counts.get(1, 0) + counts.get(2, 0), total),
                    total,
                ]
            )
    if sections:
        sections.sort(key=lambda row: -(row[1] or 0))
        blocks.append(
            {
                "caption": pgettext(CTX, "Bölmələr üzrə indeks (meyarların orta balı) — yüksəkdən aşağıya"),
                "header": [
                    pgettext(CTX, "Bölmə"),
                    pgettext(CTX, "Orta (1–5)"),
                    pgettext(CTX, "4–5 bal payı"),
                    pgettext(CTX, "1–2 bal payı"),
                    pgettext(CTX, "Verilən bal sayı"),
                ],
                "rows": sections,
                "formats": {1: AVG, 2: PCT, 3: PCT, 4: "#,##0"},
                "scale": {1: AVG_SCALE},
            }
        )
    criteria = [item for item in _criteria(results) if item["avg"] is not None]
    if criteria:
        ranked = sorted(criteria, key=lambda item: item["avg"])
        for caption, tone, items, low in (
            (pgettext(CTX, "Ən zəif 8 meyar"), "bad", ranked[:8], True),
            (pgettext(CTX, "Ən güclü 8 meyar"), "good", ranked[::-1][:8], False),
        ):
            rows = []
            for item in items:
                c = item["counts"]
                share = (c.get(1, 0) + c.get(2, 0)) if low else (c.get(4, 0) + c.get(5, 0))
                rows.append(
                    [
                        item["label"],
                        item["avg"],
                        share,
                        _share(share, item["scored"]),
                        item["na"],
                        item["section"],
                    ]
                )
            head = pgettext(CTX, "1–2 bal") if low else pgettext(CTX, "4–5 bal")
            blocks.append(
                {
                    "caption": caption,
                    "tone": tone,
                    "header": [
                        pgettext(CTX, "Meyar"),
                        pgettext(CTX, "Orta (1–5)"),
                        f"{head} — {pgettext(CTX, 'say')}",
                        f"{head} — %",
                        pgettext(CTX, "İstifadə etmirəm (say)"),
                        pgettext(CTX, "Bölmə"),
                    ],
                    "rows": rows,
                    "formats": {1: AVG, 3: PCT},
                    "scale": {1: AVG_SCALE},
                }
            )
    state = (
        pgettext(CTX, "ARALIQ HESABAT — sorğu davam edir, rəqəmlər dəyişə bilər (bağlanma: %(day)s)")
        % {"day": survey.closes_on.strftime("%d.%m.%Y") if survey.closes_on else "—"}
        if interim
        else pgettext(CTX, "Yekun nəticə")
    )
    note = pgettext(
        CTX,
        "WCU E-Universitet · %(when)s · %(state)s · dəqiq saylar, kimliksiz; anonimlik həddi k = %(k)s "
        "(k-dan az cavablı xana gizlidir)",
    ) % {"when": timezone.localtime().strftime("%d.%m.%Y %H:%M"), "state": state, "k": results["k"]}
    return {
        "title": pgettext(CTX, "Xülasə"),
        "heading": survey.title,
        "note": note,
        "widths": [58, 16, 16, 16, 14, 50],
        "blocks": blocks,
    }


# ── Suallar / Meyarlar / Bölmələr ────────────────────────────────────────────


def _questions(results) -> dict:
    """Seçim, şkala, bəli/xeyr, NPS sualları: hər variant — say (nəfər) + faiz."""
    rows = []
    k = results["k"]
    for card in results["questions"]:
        if card["kind"] in TEXT_KINDS or card["kind"] == QuestionKind.MATRIX:
            continue
        text, answered = card["question"].display_text, card["answered"]
        if card["hidden"]:
            rows.append([text, _hidden(k), "", "", answered, ""])
            continue
        multi = card["kind"] == QuestionKind.MULTI
        for bucket in card["buckets"]:
            count = bucket["count"] or 0
            rows.append([text, bucket["label"], count, _share(count, answered), answered, ""])
        if card.get("avg") is not None:
            rows.append([text, pgettext(CTX, "Orta"), "", "", answered, card["avg"]])
        if card["kind"] == QuestionKind.NPS and card.get("buckets"):
            total, promoters, passives, detractors = _nps_parts(card)
            for label, count in (
                (pgettext(CTX, "Tövsiyə edən (9–10)"), promoters),
                (pgettext(CTX, "Neytral (7–8)"), passives),
                (pgettext(CTX, "Tənqidçi (0–6)"), detractors),
            ):
                rows.append([text, label, count, _share(count, total), answered, ""])
            if total:
                rows.append([text, "NPS", "", "", answered, round(100 * (promoters - detractors) / total, 1)])
        if multi:
            rows.append([text, pgettext(CTX, "(çox seçim — faiz cavab verənlərə görədir)"), "", "", answered, ""])
    return {
        "title": pgettext(CTX, "Suallar"),
        "heading": pgettext(CTX, "Suallar üzrə cavablar — hər variantı neçə nəfər seçib"),
        "note": pgettext(CTX, "Faiz = variantı seçən / suala cavab verən. Cədvəl sualları «Meyarlar» vərəqindədir."),
        "widths": [60, 34, 12, 12, 14, 10],
        "freeze": "C5",
        "blocks": [
            {
                "header": [
                    pgettext(CTX, "Sual"),
                    pgettext(CTX, "Variant"),
                    pgettext(CTX, "Say (nəfər)"),
                    pgettext(CTX, "Faiz"),
                    pgettext(CTX, "Cavab verən"),
                    pgettext(CTX, "Orta"),
                ],
                "rows": rows,
                "formats": {2: "#,##0", 3: PCT, 4: "#,##0", 5: AVG},
                "scale": {3: AUTO},
                "filter": True,
            }
        ],
    }


def _criteria_sheet(results) -> dict:
    scores = range(1, 6)
    rows = []
    for card in results["questions"]:
        if card["kind"] != QuestionKind.MATRIX:
            continue
        section = card["question"].display_text
        by_label = {item["label"]: item for item in card.get("matrix") or []}
        for row in matrix_rows(card["question"]):
            item = by_label.get(row.get("label", ""))
            if card["hidden"] or item is None or item["hidden"]:
                rows.append([section, row.get("label", ""), _hidden(results["k"])])
                continue
            counts = {cell["score"]: cell["count"] or 0 for cell in item["cells"]}
            scored, na = item["scored"] or 0, item["na"] or 0
            rows.append(
                [
                    section,
                    item["label"],
                    item["avg"],
                    *[counts.get(score, 0) for score in scores],
                    *[_share(counts.get(score, 0), scored) for score in scores],
                    na,
                    _share(na, scored + na),
                    scored,
                    _share(counts.get(4, 0) + counts.get(5, 0), scored),
                ]
            )
    header = [pgettext(CTX, "Bölmə"), pgettext(CTX, "Meyar"), pgettext(CTX, "Orta (1–5)")]
    header += [f"{score} — {pgettext(CTX, 'say')}" for score in scores]
    header += [f"{score} — %" for score in scores]
    header += [
        pgettext(CTX, "İstifadə etmirəm — say"),
        pgettext(CTX, "İstifadə etmirəm — %"),
        pgettext(CTX, "Bal verən"),
        pgettext(CTX, "4–5 bal payı"),
    ]
    formats = {2: AVG, **{col: "#,##0" for col in range(3, 8)}, **{col: PCT for col in range(8, 13)}}
    formats.update({13: "#,##0", 14: PCT, 15: "#,##0", 16: PCT})
    return {
        "title": pgettext(CTX, "Meyarlar"),
        "heading": pgettext(CTX, "Cədvəl sualları — hər meyar üzrə 1–5 bal: say və faiz"),
        "note": pgettext(
            CTX,
            "Faiz 1–5 bal verənlər arasındadır; «İstifadə etmirəm» payı həmin meyara cavab verənlərin hamısına görə.",
        ),
        "widths": [40, 52, 10] + [8] * 10 + [12, 12, 10, 10],
        "freeze": "D5",
        "header_height": 48,
        "blocks": [
            {"header": header, "rows": rows, "formats": formats, "scale": {2: AVG_SCALE, 16: AUTO}, "filter": True}
        ],
    }


def _sections_sheet(results) -> dict:
    rows = []
    for card in results["questions"]:
        if card["kind"] != QuestionKind.MATRIX or card["hidden"] or not card.get("buckets"):
            continue
        counts = {bucket["score"]: bucket["count"] or 0 for bucket in card["buckets"]}
        total = sum(counts.values())
        rows.append(
            [
                card["question"].display_text,
                card.get("avg"),
                *[counts.get(score, 0) for score in range(1, 6)],
                *[_share(counts.get(score, 0), total) for score in range(1, 6)],
                total,
                card["answered"],
            ]
        )
    header = [pgettext(CTX, "Bölmə"), pgettext(CTX, "Orta (1–5)")]
    header += [f"{score} — {pgettext(CTX, 'say')}" for score in range(1, 6)]
    header += [f"{score} — %" for score in range(1, 6)]
    header += [pgettext(CTX, "Verilən bal sayı"), pgettext(CTX, "Cavab verən (nəfər)")]
    formats = {1: AVG, **{col: "#,##0" for col in range(2, 7)}, **{col: PCT for col in range(7, 12)}}
    formats.update({12: "#,##0", 13: "#,##0"})
    return {
        "title": pgettext(CTX, "Bölmələr"),
        "heading": pgettext(CTX, "Bölmə indeksi — bölmənin bütün meyarlarının balları birlikdə"),
        "note": pgettext(
            CTX, "Bal sayı = bölmədəki bütün meyarlar üzrə verilən balların cəmi (bir nəfər bir neçə bal verir)."
        ),
        "widths": [58, 10] + [9] * 10 + [12, 12],
        "freeze": "C5",
        "header_height": 36,
        "blocks": [{"header": header, "rows": rows, "formats": formats, "scale": {1: AVG_SCALE}}],
    }


# ── Açıq cavablar ───────────────────────────────────────────────────────────


def _tone_label(key) -> str:
    return {
        "complaint": pgettext("surveys.builder", "Şikayət"),
        "suggestion": pgettext("surveys.builder", "Təklif"),
        "praise": pgettext("surveys.builder", "Razılıq / tərif"),
    }.get(key, "")


def _texts_sheet(results) -> dict:
    blocks = []
    for card in results["questions"]:
        if card["kind"] not in TEXT_KINDS:
            continue
        text = card["question"].display_text
        if card["hidden"]:
            blocks.append({"caption": f"{text} — {_hidden(results['k'])}", "header": ["№"], "rows": []})
            continue
        items = card["texts"]
        insights = card.get("insights") or {}
        themes = [theme for theme in insights.get("themes") or [] if not theme.get("hidden")]
        if themes:
            blocks.append(
                {
                    "caption": pgettext(CTX, "%(q)s — mövzular (avtomatik təhlil)") % {"q": text},
                    "header": [
                        pgettext(CTX, "Mövzu"),
                        pgettext(CTX, "Cavab sayı"),
                        pgettext(CTX, "Faiz"),
                        pgettext(CTX, "Əsas ton"),
                        pgettext(CTX, "Açar sözlər"),
                    ],
                    "rows": [
                        [
                            theme["label"],
                            _number(theme.get("count_label")),
                            {"v": (theme.get("pct") or 0) / 100, "fmt": PCT},
                            _tone_label(theme.get("tone")),
                            ", ".join(theme.get("terms") or []),
                        ]
                        for theme in themes
                    ],
                }
            )
        blocks.append(
            {
                "caption": pgettext(CTX, "%(q)s — %(n)s nəfər yazıb") % {"q": text, "n": card["answered"]},
                "header": ["№", pgettext(CTX, "Cavab")],
                "rows": [[index, item["text"]] for index, item in enumerate(items, start=1)],
                "bold_first": False,
            }
        )
    return {
        "title": pgettext(CTX, "Açıq cavablar"),
        "heading": pgettext(CTX, "Açıq cavablar — hamısı"),
        "note": pgettext(CTX, "Kimliksiz; sıra göndəriş vaxtı ilə bağlı deyil. Mətn olduğu kimi saxlanıb."),
        "widths": [60, 110, 10, 14, 50],
        "blocks": blocks,
    }


# ── İştirak, Orta bal, Paylanma ─────────────────────────────────────────────


def _participation_sheet(survey, overall) -> dict:
    data = participation_breakdown(survey, PARTICIPATION_DIMENSIONS, exact=True)
    head = [pgettext(CTX, "Hədəf (nəfər)"), pgettext(CTX, "Dolduran (nəfər)"), pgettext(CTX, "İştirak")]

    def block(dimension, rows):
        return {
            "caption": dimension_head(dimension),
            "header": [dimension_head(dimension), *head],
            "rows": [
                [row["label"], row["expected"], row["completed"], _share(row["completed"], row["expected"])]
                for row in rows
            ],
            "formats": {1: "#,##0", 2: "#,##0", 3: PCT},
            "scale": {3: AUTO},
        }

    total = {**overall, "label": pgettext(CTX, "Cəmi")}
    blocks = [block("faculty", [total, *overall["units"]])]
    blocks += [block(dimension, data[dimension]) for dimension in PARTICIPATION_DIMENSIONS]
    return {
        "title": pgettext(CTX, "İştirak"),
        "heading": pgettext(CTX, "İştirak — hədəf auditoriya və dolduranlar (dəqiq say)"),
        "note": pgettext(
            CTX, "Fakültə, ixtisas, kurs, tədris bölməsi və ixtisas × kurs üzrə; qəbzdən, cavabın məzmunu oxunmur."
        ),
        "widths": [62, 14, 16, 12],
        "blocks": blocks,
    }


def _pivot_sheets(survey, results, filters) -> list:
    sheets = []
    for table in average_pivots(survey, results, filters, exact=True):
        width = len(table["header"])
        sheets.append(
            {
                "title": table["title"],
                "heading": table["title"],
                "note": " ".join(
                    (
                        pgettext(CTX, "Sətir = qrup, sütun = sual / meyar, xana = orta bal; «<k» — az cavab."),
                        protected_note(),
                    )
                ),
                "widths": [48, 10] + [14] * (width - 2),
                "freeze": "C5",
                "header_height": 120,
                "blocks": [
                    {
                        "header": table["header"],
                        "rows": table["rows"],
                        "formats": {col: AVG for col in range(2, width)},
                        # sütun öz aralığı ilə (1–5 orta, 0–10 orta və NPS −100…100 qarışıqdır)
                        "scale": {col: AUTO for col in range(2, width)},
                    }
                ],
            }
        )
    return sheets


def distribution_sheet(results, dimension) -> dict:
    key = f"by_{dimension}"
    groups: dict = {}
    for card in results["questions"]:
        for row in (card.get(key) or {}).get("rows", []):
            groups.setdefault(row["key"], row["label"])
    order = order_keys(dimension, list(groups), groups)
    say, pct = pgettext(CTX, "say"), "%"
    protected = protected_label()
    header = [
        pgettext(CTX, "Sual"),
        pgettext(CTX, "Variant"),
        f"{pgettext(CTX, 'Ümumi')} — {say}",
        f"{pgettext(CTX, 'Ümumi')} — %",
    ]
    for group in order:
        header += [f"{groups[group]} — {say}", f"{groups[group]} — {pct}"]
    rows = []
    for card in results["questions"]:
        table = card.get(key)
        if not table:
            continue
        text, by_key = card["question"].display_text, {row["key"]: row for row in table["rows"]}

        def hidden(row, k_label=table["k_label"]):
            return protected if row.get("secondary") else k_label

        answered = card["answered"] or 0
        # Cədvəl sualında bir nəfər hər meyara bal verir: faizin məxrəci verilən balların sayıdır, adam sayı yox
        # (əks halda «3 bal — 136%» çıxırdı; «Bölmələr» vərəqi ilə eyni məxrəc).
        matrix = card["kind"] == QuestionKind.MATRIX
        scores = sum(bucket["count"] or 0 for bucket in card["buckets"])
        base = scores if matrix else answered
        for index, bucket in enumerate(card["buckets"]):
            count = bucket["count"] or 0
            line = [text, bucket["label"], count, _share(count, base)]
            for group in order:
                row = by_key.get(group)
                if row is None:
                    line += ["", ""]
                elif row["suppressed"]:
                    line += [hidden(row), hidden(row)]
                else:
                    value = row["cells"][index]["count"] or 0
                    group_base = sum(cell["count"] or 0 for cell in row["cells"]) if matrix else row["n"]
                    line += [value, _share(value, group_base)]
            rows.append(line)
        if table["has_avg"]:
            line = [text, pgettext(CTX, "Orta"), {"v": card["avg"], "fmt": AVG}, ""]
            for group in order:
                row = by_key.get(group)
                avg = "" if row is None else (hidden(row) if row["suppressed"] else row["avg"])
                line += [{"v": avg, "fmt": AVG}, ""]
            rows.append(line)
        if matrix:
            line = [text, pgettext(CTX, "Verilən bal sayı"), scores, ""]
            for group in order:
                row = by_key.get(group)
                if row is None:
                    line += ["", ""]
                elif row["suppressed"]:
                    line += [hidden(row), ""]
                else:
                    line += [sum(cell["count"] or 0 for cell in row["cells"]), ""]
            rows.append(line)
        line = [text, pgettext(CTX, "Cavab verən (nəfər)"), answered, ""]
        for group in order:
            row = by_key.get(group)
            line += ["" if row is None else (hidden(row) if row["suppressed"] else row["n"]), ""]
        rows.append(line)
    formats = {2: "#,##0", 3: PCT}
    for column in range(4, len(header)):
        formats[column] = "#,##0" if column % 2 == 0 else PCT
    return {
        "title": pgettext(CTX, "Paylanma — %(dim)s") % {"dim": dimension_head(dimension)},
        "heading": pgettext(CTX, "Paylanma — %(dim)s: hər variantı neçə nəfər seçib (say və faiz)")
        % {"dim": dimension_head(dimension)},
        "note": " ".join(
            (
                pgettext(
                    CTX,
                    "Faiz = qrupda variantı seçən / qrupda suala cavab verən; cədvəl sualında — həmin bal / "
                    "qrupda verilən bütün ballar. «<k» — qrupda az cavab (gizli).",
                ),
                protected_note(),
            )
        ),
        "widths": [48, 26, 10, 10] + [11] * (len(header) - 4),
        "freeze": "E5",
        "header_height": 110,
        "blocks": [{"header": header, "rows": rows, "formats": formats}],
    }


def full_report(survey, filters=None, *, interim=False) -> list:
    """«Tam hesabat» vərəqləri (``views.xlsx_styled.styled_xlsx`` üçün)."""
    filters = filters if filters is not None else SurveyFilters()
    results = question_results(survey, filters=filters, exact=True)
    overall = participation(survey, exact=True)
    sheets = [_summary(survey, results, overall, interim)]
    if results["suppressed"]:
        return [*sheets, _participation_sheet(survey, overall)]
    sheets += [_questions(results)]
    if any(card["kind"] == QuestionKind.MATRIX for card in results["questions"]):
        sheets += [_criteria_sheet(results), _sections_sheet(results)]
    if any(card["kind"] in TEXT_KINDS for card in results["questions"]):
        sheets.append(_texts_sheet(results))
    sheets.append(_participation_sheet(survey, overall))
    sheets += _pivot_sheets(survey, results, filters)
    from dataclasses import replace

    attach_breakdowns(survey, results, replace(filters, by=REPORT_DIMENSIONS), exact=True)
    sheets += [distribution_sheet(results, dimension) for dimension in REPORT_DIMENSIONS]
    return sheets

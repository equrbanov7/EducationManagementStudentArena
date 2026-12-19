"""İmtahan mərkəzi «İmtahan statistikaları» — YEKUN imtahan analitikası: A–F hərfləri, forma müqayisəsi, sıralamalar
(sahib 2026-12-18).

Mənbə onlayn ``ExamAttempt`` deyil, registrarın semestr dəstidir (``apps.registrar.public.final_results`` — yazılı /
praktiki kağız nəticələri də orada). Dəst «Yekun imtahan nəticələri» bölməsi kimi yüklənir (köhnəlmiş də olsa dərhal,
olmayan dəst arxa plana verilir — tam qurulma HEÇ VAXT sorğunun içində getmir).

Giriş nöqtəsi :func:`final_analytics` ``(organization, params)`` və **lüğət** qaytarır::

    {"final": <FINAL>, "state": "ready" | "building", "periods": ["2026/2027 — Payız", ...]}

* ``final`` — ümumi brifdəki FINAL forması (:func:`analyze`);
* ``state`` — seçilmiş dövrlərdən birinin dəsti hələ qurulursa ``"building"`` (mövcud dəstlər yenə də analiz olunur);
* ``periods`` — əhatə olunan dövrlərin etiketləri (qurulmaqda olanlar daxil).

Dövr: ``year`` + ``semester`` → ``result_analytics_common.periods_for``; ``semester`` boş — ilin bütün semestrləri
(dəstlər birləşir); ``year`` yoxdur — yalnız cari dövr (``current_selection``).

Saf hissə — :func:`analyze` ``(datasets, params, instructors)`` — sorğusuzdur (dəst lüğətləri + açılış → müəllim
xəritəsi), test üçün ayrıca çağırılır. Qaydalar:

* ``status == "none"`` olan sətir (nəticə yoxdur — imtahan balı hələ yazılmayıb) yalnız ``summary.no_result``-da
  sayılır;
* q/b-dən kəsilən sətir (``reason == "qb"`` — imtahana buraxılmayıb) A–F-ə, keçid faizinə, formalara, hərf
  sıralamalarına və tələbə siyahısına DÜŞMÜR (sahib 2026-12-18: «ayrıca göstər») — yalnız
  ``summary.not_admitted`` və ``rankings.subjects_most_qb`` / ``teachers_most_qb``-də sayılır (pay — fənnin /
  müəllimin bütün yekun sətirlərinə — buraxılmayanlar və nəticəsizlər daxil — görə; «buraxılmayıb» faizi də
  bütün sətirlərə görədir, imtahandan əvvəl süni 100 % çıxmasın);
* ``letters.counts`` hərf filtrindən ƏVVƏL hesablanır (qrafik həmişə bütün hərfləri göstərir); ``summary`` də
  hərf filtrindən əvvəldir. ``forms``, ``rankings`` və ``rows`` isə seçilmiş hərflərin sətirləri üzrədir;
* sıralamalarda ``total`` — həmin fənnin / müəllimin (hərf filtrindən sonrakı) nəticə sayı, ``share`` —
  ``count / total * 100`` (1 onluq); orta bal sıralamaları üçün ən az :data:`MIN_SAMPLE` nəticə lazımdır;
* müəllimsiz açılışın sətirləri müəllim sıralamalarına düşmür; orta / faiz göstəriciləri məlumat yoxdursa ``None``.
"""

from __future__ import annotations

from uuid import UUID

from django.utils.translation import pgettext_lazy

from apps.exams.domain.unit_scope_filters import split_group_filter_values
from apps.exams.services.final_results_warm import online_kinds, schedule_rebuild
from apps.registrar.public import final_results
from apps.registrar.public import result_analytics_common as common

_CTX = "exams.center.stats.results"

LETTERS = ("A", "B", "C", "D", "E", "F")
PAGE_SIZE = 20
RANK_LIMIT = 8
#: Orta bal sıralamasına düşmək üçün minimum nəticə sayı.
MIN_SAMPLE = 10
MAX_SEARCH = 80

FORM_ALL = "all"
#: ``forms`` siyahısının sırası («all» həmişə birinci).
FORM_ORDER = (common.FORM_TEST, common.FORM_WRITTEN, common.FORM_PRACTICAL, common.FORM_UNKNOWN, common.FORM_EXEMPT)
ALL_LABEL = pgettext_lazy(_CTX, "Bütün formalar")

_IDX = final_results.IDX
_I_STUDENT = _IDX["student"]
_I_OFFERING = _IDX["offering"]
_I_ENTRY = _IDX["entry"]
_I_EXAM = _IDX["exam"]
_I_TOTAL = _IDX["total"]
_I_LETTER = _IDX["letter"]
_I_STATUS = _IDX["status"]
_I_KIND = _IDX["kind"]
_I_REASON = _IDX["reason"]
#: ``final_results`` səbəb kodu: davamiyyətdən (q/b) kəsilib — imtahana buraxılmayıb.
REASON_NOT_ADMITTED = "qb"


# ── Parametrlər ─────────────────────────────────────────────────────────────


def _csv(raw) -> list:
    return [piece.strip() for piece in str(raw or "").split(",") if piece.strip()]


def _uuid_set(raw) -> frozenset:
    result = set()
    for piece in _csv(raw)[:500]:
        try:
            result.add(str(UUID(piece)))
        except ValueError:
            continue
    return frozenset(result)


def _int(raw, default=None, *, low=None, high=None):
    try:
        value = int(str(raw).strip())
    except (TypeError, ValueError):
        return default
    if (low is not None and value < low) or (high is not None and value > high):
        return default
    return value


def parse_params(params) -> dict:
    """GET (dict-bənzər) → süzgəc lüğəti. Zibil dəyərlər atılır (filtr yox sayılır)."""
    _cohorts, unit_ids = split_group_filter_values(str(params.get("groups") or ""))
    teachers = frozenset(piece for piece in _csv(params.get("teachers"))[:500] if piece.isdigit())
    letters = []
    for piece in _csv(params.get("letters")):
        letter = piece.upper()
        if letter in LETTERS and letter not in letters:
            letters.append(letter)
    return {
        "subjects": _uuid_set(params.get("subjects")),
        "groups": frozenset(unit_ids),
        "faculties": _uuid_set(params.get("faculties")),
        "departments": _uuid_set(params.get("departments")),
        "teachers": teachers,
        "form": common.FORMAT_TO_FORM.get(str(params.get("format") or "").strip(), ""),
        "q": str(params.get("q") or "").strip()[:MAX_SEARCH],
        "letters": [letter for letter in LETTERS if letter in letters],
        "page": _int(params.get("page"), 1, low=1, high=10**6),
    }


# ── Toplayıcı ───────────────────────────────────────────────────────────────


class _Agg:
    """Nəticə toplayıcısı: say, imtahan / yekun cəmi, keçənlər, hərflər."""

    __slots__ = ("name", "count", "exam_sum", "exam_n", "total_sum", "total_n", "passed", "letters")

    def __init__(self, name=""):
        self.name = name
        self.count = self.exam_n = self.total_n = self.passed = 0
        self.exam_sum = self.total_sum = 0.0
        self.letters = dict.fromkeys(LETTERS, 0)

    def add(self, row):
        self.count += 1
        exam = row[_I_EXAM]
        if exam is not None:
            self.exam_sum += exam
            self.exam_n += 1
        total = row[_I_TOTAL]
        if total is not None:
            self.total_sum += total
            self.total_n += 1
        if row[_I_STATUS] == "passed":
            self.passed += 1
        letter = row[_I_LETTER]
        if letter in self.letters:
            self.letters[letter] += 1

    @property
    def avg_exam(self):
        return _avg(self.exam_sum, self.exam_n)

    @property
    def avg_total(self):
        return _avg(self.total_sum, self.total_n)


class _QbAgg:
    """Buraxılmayanlar sayğacı: ``qb`` — q/b-dən kəsilən, ``total`` — bütün yekun sətirləri (buraxılmayanlar daxil)."""

    __slots__ = ("name", "qb", "total")

    def __init__(self, name=""):
        self.name = name
        self.qb = self.total = 0


def _qb_add(items, key, name, barred):
    agg = items.get(key) or items.setdefault(key, _QbAgg(name))
    agg.total += 1
    if barred:
        agg.qb += 1


def _avg(total, count):
    return round(total / count, 1) if count else None


def _pct(part, whole):
    return round(part * 100.0 / whole, 1) if whole else None


def _form_of(row) -> str:
    return row[_I_KIND] or common.FORM_UNKNOWN


def _form_label(form) -> str:
    return str(ALL_LABEL) if form == FORM_ALL else common.form_label(form)


# ── Süzgəc ──────────────────────────────────────────────────────────────────


def _matcher(query):
    if not query:
        return None
    from core.search_text import tolerant_matcher

    return tolerant_matcher(query)


def _offering_filter(meta, groups, instructor, flt) -> bool:
    """Açılış səviyyəsində süzgəc (fənn, qrup, fakültə, kafedra, müəllim) — sətir başına deyil, açılış başına."""
    subject_id, _subject, group_id, chairs, _online = meta
    if flt["subjects"] and subject_id not in flt["subjects"]:
        return False
    if flt["groups"] and group_id not in flt["groups"]:
        return False
    if flt["faculties"]:
        group = groups.get(group_id)
        if group is None or group[2] not in flt["faculties"]:
            return False
    if flt["departments"] and not flt["departments"].intersection(chairs):
        return False
    return not (flt["teachers"] and (instructor is None or instructor[0] not in flt["teachers"]))


def _iter_rows(datasets, flt, instructors):
    """Filtrdən keçən sətirlər: ``(dəst, sətir, açılış meta, müəllim)`` (hərf filtri hələ YOX)."""
    match = _matcher(flt["q"])
    form = flt["form"]
    for data in datasets:
        offerings, groups, students = data.get("offerings") or {}, data.get("groups") or {}, data.get("students") or {}
        verdicts: dict = {}
        for row in data.get("rows") or ():
            offering_id = row[_I_OFFERING]
            ok = verdicts.get(offering_id)
            if ok is None:
                meta = offerings.get(offering_id)
                ok = verdicts[offering_id] = meta is not None and _offering_filter(
                    meta, groups, instructors.get(offering_id), flt
                )
            if not ok:
                continue
            if form and _form_of(row) != form:
                continue
            if match is not None:
                student = students.get(row[_I_STUDENT])
                if student is None or not match(student[0], student[1], student[2]):
                    continue
            yield data, row, offerings[offering_id], instructors.get(offering_id)


# ── Saf analiz ──────────────────────────────────────────────────────────────


def analyze(datasets, params, instructors) -> dict:
    """FINAL forması — sorğusuz. ``datasets`` — ``final_results`` dəst lüğətləri, ``params`` — GET (dict-bənzər),
    ``instructors`` — ``{açılış_id: (müəllim_id, ad)}``."""
    flt = parse_params(params)
    selected = set(flt["letters"])
    summary = _Agg()
    students: set = set()
    no_result = failed = 0
    not_admitted: set = set()
    not_admitted_count = 0
    qb_subjects: dict = {}
    qb_teachers: dict = {}
    forms: dict = {FORM_ALL: _Agg()}
    all_forms: dict = {}
    subjects: dict = {}
    teachers: dict = {}
    picked: list = []
    for data, row, meta, instructor in _iter_rows(datasets, flt, instructors or {}):
        status = row[_I_STATUS]
        barred = status == "failed" and row[_I_REASON] == REASON_NOT_ADMITTED
        # q/b payının məxrəci — fənnin / müəllimin BÜTÜN yekun sətirləri, nəticəsizlər daxil: imtahandan əvvəl
        # nəticəli sətir demək olar ki, yalnız q/b olur, məxrəc onlarla qalsa pay süni 100 % çıxırdı (2026-12-19).
        _qb_add(qb_subjects, meta[0], meta[1], barred)
        if instructor is not None:
            _qb_add(qb_teachers, instructor[0], instructor[1], barred)
        if status == "none":
            no_result += 1
            continue
        if barred:
            # İmtahana buraxılmayıb — imtahan nəticəsi deyil: A–F / keçid faizi / reytinqlərə düşmür.
            not_admitted_count += 1
            not_admitted.add(row[_I_STUDENT])
            continue
        summary.add(row)
        students.add(row[_I_STUDENT])
        if status == "failed":
            failed += 1
        # Reytinqlər hərf filtrindən əvvəl: «ən çox A» payı fənnin/müəllimin bütün nəticələrinə görədir.
        form = _form_of(row)
        (all_forms.get(form) or all_forms.setdefault(form, _Agg())).add(row)
        subject_id = meta[0]
        (subjects.get(subject_id) or subjects.setdefault(subject_id, _Agg(meta[1]))).add(row)
        if instructor is not None:
            (teachers.get(instructor[0]) or teachers.setdefault(instructor[0], _Agg(instructor[1]))).add(row)
        if selected and row[_I_LETTER] not in selected:
            continue
        forms[FORM_ALL].add(row)
        (forms.get(form) or forms.setdefault(form, _Agg())).add(row)
        picked.append((data, row, meta, instructor))
    rows, pagination = _rows_page(picked, flt["page"])
    return {
        "summary": {
            "count": summary.count,
            "students": len(students),
            "avg_exam": summary.avg_exam,
            "avg_total": summary.avg_total,
            "pass": summary.passed,
            "fail": failed,
            "pass_pct": _pct(summary.passed, summary.count),
            "no_result": no_result,
            "not_admitted": not_admitted_count,
            "not_admitted_students": len(not_admitted),
            "not_admitted_pct": _pct(not_admitted_count, summary.count + not_admitted_count + no_result),
        },
        "letters": {
            "labels": list(LETTERS),
            "counts": [summary.letters[letter] for letter in LETTERS],
            "selected": list(flt["letters"]),
        },
        "forms": _forms_payload(forms),
        "rankings": {
            "subjects_most_a": _count_rank(subjects, "A"),
            "subjects_most_f": _count_rank(subjects, "F"),
            "teachers_most_a": _count_rank(teachers, "A"),
            "teachers_most_f": _count_rank(teachers, "F"),
            "subjects_best_avg": _avg_rank(subjects, best=True),
            "subjects_worst_avg": _avg_rank(subjects, best=False),
            "forms_by_avg": _forms_by_avg(all_forms),
            "subjects_most_qb": _qb_rank(qb_subjects),
            "teachers_most_qb": _qb_rank(qb_teachers),
        },
        "rows": rows,
        "pagination": pagination,
    }


def _forms_payload(forms) -> list:
    result = []
    for form in (FORM_ALL,) + FORM_ORDER + tuple(sorted(set(forms) - set(FORM_ORDER) - {FORM_ALL})):
        agg = forms.get(form)
        if agg is None or (form != FORM_ALL and not agg.count):
            continue
        result.append(
            {
                "form": form,
                "label": _form_label(form),
                "count": agg.count,
                "avg_exam": agg.avg_exam,
                "avg_total": agg.avg_total,
                "pass_pct": _pct(agg.passed, agg.count),
                "letters": dict(agg.letters),
                "a_pct": _pct(agg.letters["A"], agg.count),
                "f_pct": _pct(agg.letters["F"], agg.count),
            }
        )
    return result


def _count_rank(items, letter) -> list:
    """Hərf sayına görə (azalan) — sayı 0 olanlar düşmür."""
    entries = [
        {
            "id": key,
            "name": agg.name,
            "count": agg.letters[letter],
            "total": agg.count,
            "share": _pct(agg.letters[letter], agg.count),
        }
        for key, agg in items.items()
        if agg.letters[letter]
    ]
    entries.sort(key=lambda item: (-item["count"], -(item["share"] or 0), item["name"].casefold()))
    return entries[:RANK_LIMIT]


def _qb_rank(items) -> list:
    """Ən çox q/b-dən kəsilən (azalan) — sayı 0 olanlar düşmür; pay — bütün yekun sətirlərinə görə."""
    entries = [
        {"id": key, "name": agg.name, "count": agg.qb, "total": agg.total, "share": _pct(agg.qb, agg.total)}
        for key, agg in items.items()
        if agg.qb
    ]
    entries.sort(key=lambda item: (-item["count"], -(item["share"] or 0), item["name"].casefold()))
    return entries[:RANK_LIMIT]


def _avg_rank(items, *, best) -> list:
    """Orta yekuna görə — yalnız ən az :data:`MIN_SAMPLE` nəticəsi olanlar."""
    entries = [
        {"id": key, "name": agg.name, "total": agg.total_n, "avg_total": agg.avg_total}
        for key, agg in items.items()
        if agg.total_n >= MIN_SAMPLE
    ]
    sign = -1 if best else 1
    entries.sort(key=lambda item: (sign * item["avg_total"], -item["total"], item["name"].casefold()))
    return entries[:RANK_LIMIT]


def _forms_by_avg(forms) -> list:
    entries = [
        {
            "form": form,
            "label": _form_label(form),
            "total": agg.total_n,
            "avg_total": agg.avg_total,
            "avg_exam": agg.avg_exam,
        }
        for form, agg in forms.items()
        if form != FORM_ALL and agg.total_n
    ]
    entries.sort(key=lambda item: (-item["avg_total"], item["form"]))
    return entries


def _rows_page(picked, page) -> tuple[list, dict]:
    """Tələbə siyahısı: yekun (azalan), sonra ad; :data:`PAGE_SIZE` sətir — yalnız səhifənin sətirləri qurulur."""

    def key(item):
        data, row = item[0], item[1]
        student = (data.get("students") or {}).get(row[_I_STUDENT]) or ("",)
        total = row[_I_TOTAL]
        return (-(total if total is not None else -1), str(student[0] or "").casefold())

    picked.sort(key=key)
    count = len(picked)
    num_pages = max(1, -(-count // PAGE_SIZE))
    page = min(max(1, int(page or 1)), num_pages)
    start = (page - 1) * PAGE_SIZE
    chunk = picked[start : start + PAGE_SIZE]
    rows = [_row_payload(*item) for item in chunk]
    pagination = {
        "page": page,
        "num_pages": num_pages,
        "count": count,
        "start": start + 1 if count else 0,
        "end": start + len(chunk),
    }
    return rows, pagination


def _row_payload(data, row, meta, instructor) -> dict:
    student = (data.get("students") or {}).get(row[_I_STUDENT]) or ("", "", "", "")
    group = (data.get("groups") or {}).get(meta[2]) or ("",)
    form = _form_of(row)
    return {
        "student": student[0],
        "username": student[1],
        "group": group[0],
        "subject": meta[1],
        "teacher": instructor[1] if instructor else "",
        "form": form,
        "form_label": _form_label(form),
        "entry": row[_I_ENTRY],
        "exam": row[_I_EXAM],
        "total": row[_I_TOTAL],
        "letter": row[_I_LETTER],
    }


# ── DB ilə: dövrlər + dəstlər ───────────────────────────────────────────────


def resolve_periods(organization, params) -> list:
    """``year`` + ``semester`` → dövrlər; ``year`` yoxdur — yalnız cari dövr (``current_selection``)."""
    year = _int(params.get("year"), None, low=1990, high=2200)
    semester = str(params.get("semester") or "").strip()
    if semester not in common.SEMESTER_MONTHS:
        semester = ""
    if year is None:
        selection = common.current_selection(organization)
        if not selection.get("year"):
            return []
        year, semester = int(selection["year"]), selection.get("semester") or ""
    return common.periods_for(organization, year_start=year, semester=semester)


def _period_label(period) -> str:
    return f"{period.academic_year} — {period.name}"


def final_analytics(organization, params) -> dict:
    """``{"final": FINAL, "state": "ready" | "building", "periods": [etiket, ...]}`` — modulun sənədinə bax."""
    periods = resolve_periods(organization, params)
    datasets, building = [], False
    for period in periods:
        data = final_results.dataset(
            organization,
            period,
            online_kinds=online_kinds(period),
            stale_ok=True,
            missing="schedule",
            on_rebuild=schedule_rebuild,
        )
        if data is None:
            building = True
        else:
            datasets.append(data)
    offering_ids = {offering_id for data in datasets for offering_id in (data.get("offerings") or {})}
    instructors = common.offering_instructors(offering_ids) if offering_ids else {}
    return {
        "final": analyze(datasets, params, instructors),
        "state": "building" if building else "ready",
        "periods": [_period_label(period) for period in periods],
    }


__all__ = ["analyze", "final_analytics", "parse_params", "resolve_periods"]

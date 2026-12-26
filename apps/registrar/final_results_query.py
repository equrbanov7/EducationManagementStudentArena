"""«Yekun imtahan nəticələri» — semestr dəstindən (``final_results``) filtr, seçimlər, sıralama, xülasə, ÜMG.

Hamısı yaddaşda işləyir (sorğusuz): dəst keşdən gəlir, burada yalnız süzülür / sıralanır. Filtr açarları
(GET): ``faculty``, ``specialty``, ``chair``, ``group``, ``course``, ``form``, ``subject``, ``kind``, ``status``,
``q`` (ad / soyad / ata adı / istifadəçi adı / FİN), ``sort`` + ``dir``.

Seçimlər kaskadlıdır: ixtisas fakültəyə, qrup fakültə / ixtisas / kurs / formaya, fənn seçilmiş qrupa
(qrup yoxdursa digər filtrlərə) görə daralır — sahib: «seçilmiş qrupa görə fənlər görünsün».
"""

from __future__ import annotations

from dataclasses import dataclass, field

from django.utils.translation import gettext, pgettext

from .final_results import EXEMPT_KIND, IDX, KINDS
from .models.catalog_meta import EducationForm

_CTX = "registrar.final_results"

FILTER_KEYS = ("faculty", "specialty", "chair", "group", "course", "form", "subject", "kind", "status")
#: 2026-12-08: «concession» — güzəşt verilənlər, «resit_appeal» — təkrar imtahanın apellyasiyası olanlar.
STATUSES = ("passed", "failed", "qb", "exam25", "none", "appeal", "resit", "concession", "resit_appeal")
LETTERS = ("A", "B", "C", "D", "E", "F")
SORTS = ("name", "group", "subject", "entry", "exam", "appeal", "total", "letter", "status", "fin")
MAX_SEARCH = 80


@dataclass
class Filters:
    faculty: str = ""
    specialty: str = ""
    chair: str = ""
    group: str = ""
    course: int = 0
    form: str = ""
    subject: str = ""
    kind: str = ""
    status: str = ""
    q: str = ""
    sort: str = "name"
    desc: bool = False
    extra: dict = field(default_factory=dict)

    @classmethod
    def from_params(cls, params) -> Filters:
        def text(key, limit=64):
            return str(params.get(key) or "").strip()[:limit]

        try:
            course = int(params.get("course") or 0)
        except (TypeError, ValueError):
            course = 0
        sort = text("sort", 16)
        return cls(
            faculty=text("faculty"),
            specialty=text("specialty"),
            chair=text("chair"),
            group=text("group"),
            course=course if 1 <= course <= 6 else 0,
            form=text("form") if text("form") in EducationForm.values else "",
            subject=text("subject"),
            kind=text("kind") if text("kind") in KINDS else "",
            status=text("status") if text("status") in STATUSES else "",
            q=text("q", MAX_SEARCH),
            sort=sort if sort in SORTS else "name",
            desc=text("dir", 4) == "desc",
        )

    def without(self, *keys) -> Filters:
        clone = Filters(**{**self.__dict__})
        for key in keys:
            setattr(clone, key, 0 if key == "course" else "")
        return clone

    @property
    def active(self) -> bool:
        return any(getattr(self, key) for key in FILTER_KEYS) or bool(self.q)


# ── Süzgəc ──────────────────────────────────────────────────────────────────


def _group_ok(data, group_id, flt: Filters) -> bool:
    if flt.group and group_id != flt.group:
        return False
    group = data["groups"].get(group_id)
    if group is None:
        return not (flt.faculty or flt.specialty or flt.course)
    _name, course, faculty, specialty = group
    if flt.faculty and faculty != flt.faculty:
        return False
    if flt.specialty and specialty != flt.specialty:
        return False
    return not (flt.course and course != flt.course)


def _status_ok(row, status) -> bool:
    if not status:
        return True
    if status in ("passed", "failed", "none"):
        return row[IDX["status"]] == status
    if status in ("qb", "exam25"):
        return row[IDX["reason"]] == status
    if status == "appeal":
        return row[IDX["appeal"]] is not None
    if status == "concession":
        return _has_concession(row)
    if status == "resit_appeal":
        return row[IDX["resit_appeal"]] is not None
    return bool(row[IDX["resit"]])


def _has_concession(row) -> bool:
    return bool(row[IDX["con_entry"]] or row[IDX["con_exam"]] or row[IDX["con_resit"]])


def _matcher(query):
    if not query:
        return None
    from core.search_text import tolerant_matcher

    return tolerant_matcher(query)


def filter_rows(data, flt: Filters) -> list:
    """Filtrə uyğun sətirlər (sırasız)."""
    offerings, students = data["offerings"], data["students"]
    match = _matcher(flt.q)
    group_cache: dict = {}
    result = []
    for row in data["rows"]:
        meta = offerings.get(row[IDX["offering"]])
        if meta is None:
            continue
        subject_id, _subject, group_id, chairs, _online = meta
        if flt.subject and subject_id != flt.subject:
            continue
        if flt.chair and flt.chair not in chairs:
            continue
        if flt.kind and row[IDX["kind"]] != flt.kind:
            continue
        if not _status_ok(row, flt.status):
            continue
        ok = group_cache.get(group_id)
        if ok is None:
            ok = group_cache[group_id] = _group_ok(data, group_id, flt)
        if not ok:
            continue
        student = students.get(row[IDX["student"]])
        if flt.form and (student is None or student[3] != flt.form):
            continue
        if match is not None and (student is None or not match(student[0], student[1], student[2])):
            continue
        result.append(row)
    return result


# ── Sıralama ────────────────────────────────────────────────────────────────

_STATUS_ORDER = {"failed": 0, "none": 1, "passed": 2}


def _key(data, sort):
    students, offerings, groups = data["students"], data["offerings"], data["groups"]

    def name(row):
        return (students.get(row[IDX["student"]]) or ("",))[0].casefold()

    def number(value):
        return -1 if value is None else value

    def subject(row):
        return (offerings.get(row[IDX["offering"]]) or ("", ""))[1].casefold()

    def group(row):
        meta = offerings.get(row[IDX["offering"]]) or ("", "", "")
        return (groups.get(meta[2]) or ("",))[0].casefold()

    keys = {
        "name": lambda row: (name(row), subject(row)),
        "fin": lambda row: ((students.get(row[IDX["student"]]) or ("", "", ""))[2], name(row)),
        "group": lambda row: (group(row), name(row), subject(row)),
        "subject": lambda row: (subject(row), group(row), name(row)),
        "entry": lambda row: (number(row[IDX["entry"]]), name(row)),
        "exam": lambda row: (
            number(row[IDX["exam_before"]] if row[IDX["exam_before"]] is not None else row[IDX["exam"]]),
            name(row),
        ),
        "appeal": lambda row: (number(row[IDX["appeal"]]), name(row)),
        "total": lambda row: (number(row[IDX["total"]]), name(row)),
        "letter": lambda row: (row[IDX["letter"]] or "Z", name(row)),
        "status": lambda row: (_STATUS_ORDER.get(row[IDX["status"]], 3), row[IDX["reason"]], name(row)),
    }
    return keys.get(sort, keys["name"])


def sort_rows(data, rows, flt: Filters) -> list:
    return sorted(rows, key=_key(data, flt.sort), reverse=flt.desc)


def ordered_indices(data, flt: Filters) -> list:
    """``sort_rows(filter_rows(…))`` ilə EYNİ sıra, amma ``data["rows"]`` indeksləri kimi — keşlənə bilsin
    (2026-12-09: səhifə vərəqləmək bütün dəsti yenidən süzüb sıralamasın)."""
    rows = data["rows"]
    keep = {id(row) for row in filter_rows(data, flt)}
    key = _key(data, flt.sort)
    picked = [index for index, row in enumerate(rows) if id(row) in keep]
    picked.sort(key=lambda index: key(rows[index]), reverse=flt.desc)
    return picked


def group_sheets(data, flt: Filters) -> list:
    """Qrup seçiləndə qrupun BÜTÖV «Yekun bal vərəqi» linkləri — qrupun fənləri (fənn seçilibsə yalnız o)."""
    if not flt.group:
        return []
    items = [
        {"offering": offering_id, "subject": subject}
        for offering_id, (subject_id, subject, group_id, _chairs, _online) in data["offerings"].items()
        if group_id == flt.group and (not flt.subject or subject_id == flt.subject)
    ]
    return sorted(items, key=lambda item: item["subject"].casefold())


# ── Göstərmə ────────────────────────────────────────────────────────────────


def _kind_labels() -> dict:
    # Kontekstsiz — şablondakı filtr seçimləri ilə eyni (mövcud) kataloq sətirləri.
    return {
        "test": gettext("Test"),
        "written": gettext("Yazılı"),
        "practical": gettext("Praktiki"),
        EXEMPT_KIND: pgettext(_CTX, "Fəndən azad"),
    }


def status_label(row) -> str:
    status, reason = row[IDX["status"]], row[IDX["reason"]]
    if row[IDX["kind"]] == EXEMPT_KIND:
        from .exempt_final import status_label as exempt_label

        return exempt_label()
    if status == "passed":
        return pgettext(_CTX, "Keçdi")
    if status == "failed":
        if reason == "qb":
            return pgettext(_CTX, "Kəsildi — imtahana buraxılmayıb (q/b)")
        return pgettext(_CTX, "Kəsildi — təkrar imtahan")
    return pgettext(_CTX, "Nəticə yoxdur")


def _delta(new, old):
    return round(new - old, 2) if new is not None and old is not None else None


def _minus(value, part):
    if value is None or not part:
        return value
    result = round(value - part, 2)
    return int(result) if result == int(result) else result


def _score_parts(row) -> dict:
    """Güzəşt + 25 % sahələri (sahib 2026-12-08): xanalar toplansın — giriş / imtahan güzəştdən ƏVVƏL göstərilir.

    ``entry_base`` + (``appeal`` və ya ``main_exam``) + ``con_entry`` + ``con_exam`` = ``total_before`` (və ya
    təkrar imtahan yoxdursa ``total``); təkrar imtahan əsas imtahanı ƏVƏZ edir (yekun = ``total``)."""
    resit_score, resit_appeal = row[IDX["resit_score"]], row[IDX["resit_appeal"]]
    return {
        "entry_base": _minus(row[IDX["entry"]], row[IDX["con_entry"]]),
        "main_exam": row[IDX["exam_before"]],
        "con_entry": row[IDX["con_entry"]],
        "con_exam": row[IDX["con_exam"]],
        "con_resit": row[IDX["con_resit"]],
        "concession": _has_concession(row),
        "resit_score": resit_score,
        "resit_appeal": resit_appeal,
        "resit_appeal_delta": _delta(resit_appeal, resit_score),
        "total_before": row[IDX["total_before"]],
    }


def serialize(data, rows) -> list:
    """JSON sətirləri (səhifə üçün)."""
    students, offerings, groups = data["students"], data["offerings"], data["groups"]
    off_sheet = data.get("off_sheet") or ()
    kinds = _kind_labels()
    out = []
    for row in rows:
        student = students.get(row[IDX["student"]]) or ("—", "", "", "")
        subject_id, subject, group_id, _chairs, _online = offerings.get(row[IDX["offering"]]) or ("", "", "", (), "")
        group = groups.get(group_id) or ("", 0, "", "")
        appeal = row[IDX["appeal"]]
        before = row[IDX["exam_before"]]
        out.append(
            {
                "id": row[IDX["id"]],
                "offering": row[IDX["offering"]],  # «Yekun bal vərəqi» linki (sahib 2026-12-07)
                # Sətrin vərəqi yalnız bu tələbənin (``?student=<User pk>``, 2026-12-09) — daxili heyət ekranı. Vərəqdə
                # olmayan sətir (dondurulmuş / tamamlanmış yazılış) üçün boşdur — link göstərilmir (404 olmasın).
                "student_id": "" if row[IDX["id"]] in off_sheet else row[IDX["student"]],
                "name": student[0],
                "username": student[1],
                "fin": student[2],
                "group": group[0],
                "course": group[1] or "",
                "subject": subject,
                "kind": row[IDX["kind"]],
                "kind_label": kinds.get(row[IDX["kind"]], ""),
                "entry": row[IDX["entry"]],
                # Köhnə açar (RİM müraciəti mətni): apellyasiya varsa apellyasiyadan əvvəlki bal; təkrar imtahan
                # olubsa — effektiv (təkrar) bal. Cədvəl / Excel 2026-12-08-dən ``main_exam`` + 25 % sahələrindədir.
                "exam": before if appeal is not None and not row[IDX["resit"]] else row[IDX["exam"]],
                "appeal": appeal,
                "appeal_delta": _delta(appeal, before),
                "total": row[IDX["total"]],
                "letter": row[IDX["letter"]],
                "status": row[IDX["status"]],
                "reason": row[IDX["reason"]],
                "status_label": status_label(row),
                "resit": row[IDX["resit"]],
                **_score_parts(row),
            }
        )
    return out


def summary(rows) -> dict:
    """Xülasə zolağı: say, keçdi / kəsildi (q/b, təkrar), nəticəsiz, apellyasiya, güzəşt, təkrar imtahan (və onun
    apellyasiyası), orta bal, hərf bölgüsü."""
    letters = {letter: 0 for letter in LETTERS}
    counts = {key: 0 for key in ("passed", "failed", "qb", "exam25", "none", "appeal", "resit")}
    counts.update(concession=0, resit_appeal=0)
    total_sum = graded = 0
    for row in rows:
        status = row[IDX["status"]]
        counts[status] = counts.get(status, 0) + 1
        if row[IDX["reason"]]:
            counts[row[IDX["reason"]]] += 1
        if row[IDX["appeal"]] is not None:
            counts["appeal"] += 1
        if row[IDX["resit"]]:
            counts["resit"] += 1
        if _has_concession(row):
            counts["concession"] += 1
        if row[IDX["resit_appeal"]] is not None:
            counts["resit_appeal"] += 1
        letter = row[IDX["letter"]]
        if letter in letters:
            letters[letter] += 1
        if row[IDX["total"]] is not None:
            total_sum += row[IDX["total"]]
            graded += 1
    count = len(rows)
    lettered = sum(letters.values())
    decided = counts["passed"] + counts["failed"]
    return {
        "count": count,
        **counts,
        "graded": graded,
        "average": round(total_sum / graded, 1) if graded else None,
        "pass_rate": round(100 * counts["passed"] / decided) if decided else None,
        # Məxrəc — hərfi olan sətirlər (balsız q/b da F sayılır), cəm 100%-i keçməsin.
        "letters": [
            {"letter": letter, "count": value, "pct": round(100 * value / lettered) if lettered else 0}
            for letter, value in letters.items()
        ],
    }


# ── ÜMG reytinqi ────────────────────────────────────────────────────────────


def _uomg_totals(datasets, scope: Filters) -> dict:
    """``{tələbə_id: cəmlər}`` — ÜMG-nin TƏK toplayıcısı (reytinq və :func:`uomg_scores` eyni rəqəmi versin)."""
    acc: dict = {}
    for data in datasets:
        for row in filter_rows(data, scope):
            if not row[IDX["uomg"]]:
                continue
            student_id = row[IDX["student"]]
            item = acc.get(student_id)
            if item is None:
                meta = data["offerings"].get(row[IDX["offering"]]) or ("", "", "", (), "")
                group = data["groups"].get(meta[2]) or ("", 0, "", "")
                item = acc[student_id] = {
                    "student": data["students"].get(student_id) or ("—", "", "", ""),
                    "group": group[0],
                    "points": 0,
                    "credits": 0,
                    "subjects": 0,
                    "fails": 0,
                }
            credit = row[IDX["credit"]] or 0
            item["points"] += row[IDX["points"]] * credit
            item["credits"] += credit
            item["subjects"] += 1
            item["fails"] += 1 if row[IDX["status"]] == "failed" else 0
    return acc


def top_uomg(datasets, flt: Filters, *, limit=10) -> list:
    """Ən yüksək ÜMG — tələbə filtrləri (fakültə, ixtisas, qrup, kurs, forma, axtarış) ilə; fənn / növ / status
    filtrləri tələbənin ortalamasını təhrif etməsin deyə NƏZƏRƏ ALINMIR. ÜMG = Σ(yekun × kredit) / Σ(kredit),
    yalnız qiymətlənmiş (keçdi / kəsildi) və ÜMG-yə daxil sətirlər (``exam_eligibility.uomg_from`` düsturu)."""
    ranked = []
    for item in _uomg_totals(datasets, flt.without("subject", "kind", "status", "chair")).values():
        if item["credits"] <= 0:
            continue
        ranked.append(
            {
                "name": item["student"][0],
                "username": item["student"][1],
                "group": item["group"],
                "uomg": round(item["points"] / item["credits"], 2),
                "credits": item["credits"],
                "subjects": item["subjects"],
                "fails": item["fails"],
            }
        )
    ranked.sort(key=lambda entry: (-entry["uomg"], -entry["credits"], entry["name"].casefold()))
    return ranked[:limit]


def uomg_scores(datasets) -> dict:
    """``{tələbə_id: (ÜMG, kredit)}`` — verilən semestr dəstləri üzrə filtrsiz; düstur :func:`top_uomg` ilə EYNİdir."""
    return {
        student_id: (round(item["points"] / item["credits"], 2), item["credits"])
        for student_id, item in _uomg_totals(datasets, Filters()).items()
        if item["credits"] > 0
    }


# ── Seçimlər (kaskad) ───────────────────────────────────────────────────────


def course_label(value) -> str:
    # Sıra şəkilçisi dilə görə fərqlidir — hər kurs ayrıca tərcümə sətridir (yalnız rəqəm ötürmək az-da yanlışdır).
    labels = {
        1: pgettext(_CTX, "1-ci kurs"),
        2: pgettext(_CTX, "2-ci kurs"),
        3: pgettext(_CTX, "3-cü kurs"),
        4: pgettext(_CTX, "4-cü kurs"),
        5: pgettext(_CTX, "5-ci kurs"),
        6: pgettext(_CTX, "6-cı kurs"),
    }
    return labels.get(value, str(value))


def _sorted_options(pairs) -> list:
    return [{"id": key, "text": text} for key, text in sorted(pairs.items(), key=lambda pair: pair[1].casefold())]


def options(data, flt: Filters) -> dict:
    """Filtr seçimləri — hər biri DİGƏR filtrlərə görə daralır (öz dəyəri nəzərə alınmadan)."""
    units, groups, offerings = data["units"], data["groups"], data["offerings"]
    faculties, specialties, group_opts, courses = {}, {}, {}, set()
    for group_id, (name, course, faculty, specialty) in groups.items():
        if faculty:
            faculties[faculty] = units.get(faculty, "")
        if flt.faculty and faculty != flt.faculty:
            continue
        if specialty:
            specialties[specialty] = units.get(specialty, "")
        if flt.specialty and specialty != flt.specialty:
            continue
        if course:
            courses.add(course)
        if flt.course and course != flt.course:
            continue
        group_opts[group_id] = name
    subjects, chairs = {}, {}
    subject_scope = flt.without("subject", "kind", "status", "chair")
    group_ok: dict = {}
    for subject_id, subject, group_id, chair_ids, _online in offerings.values():
        ok = group_ok.get(group_id)
        if ok is None:
            ok = group_ok[group_id] = _group_ok(data, group_id, subject_scope)
        if not ok:
            continue
        for chair in chair_ids:
            chairs[chair] = units.get(chair, "")
        if flt.chair and flt.chair not in chair_ids:
            continue
        subjects[subject_id] = subject
    return {
        "faculty": _sorted_options(faculties),
        "specialty": _sorted_options(specialties),
        "chair": _sorted_options(chairs),
        "group": _sorted_options(group_opts),
        "course": [{"id": str(value), "text": course_label(value)} for value in sorted(courses)],
        "subject": _sorted_options(subjects),
    }


__all__ = [
    "FILTER_KEYS",
    "Filters",
    "LETTERS",
    "SORTS",
    "STATUSES",
    "filter_rows",
    "group_sheets",
    "options",
    "ordered_indices",
    "serialize",
    "sort_rows",
    "status_label",
    "summary",
    "top_uomg",
    "uomg_scores",
]

r"""Plandan ARTIQ dərs saatı yazılmış fənlər (YALNIZ OXU, sahib 2026-12-23).

«Bütün sistemi yoxla: mühazirə və ya hər hansı başqa növ artıq gedibsə, həmin fənləri ardıcıl yaz.»

Dövrün bütün aktiv jurnalları (kollec çıxmaqla) üzrə hər növün planı və yazılmış saatı dərs yaradılmasını bağlayan EYNİ
funksiya ilə hesablanır (``apps.registrar.lesson_hours_state.kind_state``) — siyahıdakı rəqəm müəllimin gördüyü rəqəmdir.
Ölçü akademik saatdır, «Passiv» dərslər sayılmır, alt qruplu növdə hər alt qrup ayrıca yoxlanır.

Parametrlər — ``PROBE_SUBJECTS`` (hər sətirdə bir və ya «;» ilə, hamısı könüllü):
    period=previous            cari yox, ondan əvvəlki semestr
    period=2025/2026 Yaz       tədris ili / semestr adı üzrə
    format=csv                 əlavə olaraq gzip+base64 CSV (``CSV:`` sətirləri; aşağıdakı əmrlə açılır)
``PROBE_ORG`` — təşkilatın slug-ı (susmaya görə universitet). Tranzaksiya READ ONLY-dir, tələbə məlumatı çap olunmur.

CSV-ni açmaq:  grep -o 'CSV:.*' log.txt | cut -c5- | tr -d '\n' | base64 -d | gunzip > artiq_saatlar.csv
"""

import base64
import csv
import gzip
import io
import os
from collections import defaultdict

from django.apps import apps
from django.db import connection, transaction

from apps.registrar.college_journals_hide_2026_11_10 import college_group_ids
from apps.registrar.journal_assignment_sources import cached_group_hours
from apps.registrar.journal_teaching_heading import teacher_plans
from apps.registrar.lesson_hours_cap import planned_kind_hours
from apps.registrar.lesson_hours_state import KINDS, kind_state
from apps.registrar.offering_chairs import offering_chairs
from core.rls import bypass_rls
from core.rls_pooling import rls_worker_atomic

COLUMNS = ("Fakültə", "Kafedra", "Fənn kodu", "Fənn", "Qrup", "Müəllim", "Növ", "Plan", "Yazılıb", "Artıq")
KIND_LABELS = {"lecture": "Mühazirə", "seminar": "Seminar", "lab": "Laboratoriya"}
NO_UNIT = "—"
CHUNK = 900


def _options():
    options = {}
    for line in (os.environ.get("PROBE_SUBJECTS") or "").replace(";", "\n").splitlines():
        key, sep, value = line.partition("=")
        if sep:
            options[key.strip().lower()] = value.strip()
    return options


def _organization():
    model = apps.get_model("organizations", "Organization")
    slug = (os.environ.get("PROBE_ORG") or "").strip()
    found = model.objects.filter(slug=slug).first() if slug else None
    # Workflow-un susmaya görə dəyəri («qerbi-kaspi-universiteti») prod-dakı slug deyil.
    return found or model.objects.filter(slug="qku").first()


def _period(organization, wanted):
    periods = list(
        apps.get_model("organizations", "AcademicPeriod")
        .objects.filter(organization=organization)
        .order_by("-start_date")
    )
    current = next((row for row in periods if row.is_current), periods[0] if periods else None)
    if not wanted or current is None:
        return current
    if wanted.lower() == "previous":
        return next((row for row in periods if row.start_date < current.start_date), None)
    tokens = wanted.casefold().split()
    found = [r for r in periods if all(t in f"{r.academic_year} {r.year_display} {r.name}".casefold() for t in tokens)]
    if len(found) == 1:
        return found[0]
    print(f"Dövr tək tapılmadı ({wanted!r}: {len(found)}). Mövcud dövrlər:")
    for row in periods[:12]:
        print(f"  {row.year_display} {row.name}")
    return None


def _person(user):
    return (user.get_full_name().strip() or user.username) if user else NO_UNIT


def _units(organization, offerings):
    """``{açılış_pk: (fakültə, kafedra)}`` — kafedra jurnal süzgəcləri ilə eyni təyinatla, fakültə onun əcdadıdır."""
    units = {
        str(pk): (name, unit_type, path or "")
        for pk, name, unit_type, path in apps.get_model("organizations", "OrgUnit")
        .objects.filter(organization=organization)
        .values_list("pk", "name", "unit_type", "path")
    }

    def faculty(path):
        for part in reversed([segment for segment in path.strip("/").split("/") if segment]):
            if part in units and units[part][1] == "faculty":
                return units[part][0]
        return ""

    group_paths = dict(offerings.values_list("pk", "group__path"))
    result = {}
    for pk, chairs in offering_chairs(offerings, organization.pk).items():
        known = sorted(units[chair][0] for chair in chairs if chair in units)
        faculties = sorted({faculty(units[chair][2]) for chair in chairs if chair in units} - {""})
        own = " / ".join(faculties) or faculty(group_paths.get(pk) or "") or NO_UNIT
        result[pk] = (own, " / ".join(known) or NO_UNIT)
    return result


def _states(offering, kind, lessons, teachers):
    """Növün yoxlanacaq hesabları ``[(müəllim, KindState)]`` — hər cari yük sahibi üçün bir, sahib yoxdursa fənnin planı."""
    split = any(row.lab_group or row.seminar_group for row in lessons if row.kind == kind)
    found, seen = [], set()
    for teacher in teachers:
        if teacher is None or int(teacher_plans(offering, teacher)[0].get(kind) or 0) <= 0:
            continue
        state = kind_state(offering, kind, teacher, lessons, split=split)
        key = (state.planned, tuple(sorted(str(row.pk) for row in state.lessons)))
        if key not in seen:
            seen.add(key)
            found.append((teacher, state))
    return found or [(None, kind_state(offering, kind, None, lessons, split=split))]


def _check(offering, lessons, shares):
    """``(artıq sətirlər, planda olmayan növlər, plan naməlumdurmu)`` — bir jurnal."""
    over, unplanned, known = [], [], bool(planned_kind_hours(offering))
    for kind in KINDS:
        rows = [row for row in lessons if row.kind == kind]
        if not rows:
            continue
        people = {row.instructor_id: row.instructor for row in rows if row.instructor_id}
        for person in [offering.instructor, *(share.teacher for share in shares)]:
            if person is not None:
                people.setdefault(person.pk, person)
        names = ", ".join(sorted({_person(row.instructor) for row in rows if row.instructor_id}))
        for teacher, state in _states(offering, kind, lessons, people.values()):
            who = _person(teacher) if teacher else (names or _person(offering.instructor))
            if state.planned <= 0:
                unplanned.append((kind, "", who, 0, state.used()))
                continue
            known = True
            for group in (state.groups() if state.by_group else []) or [None]:
                used = state.used(group)
                if used > state.planned:
                    over.append((kind, group or "", who, state.planned, used))
    return over, unplanned, known


def _label(kind, group):
    return f"{KIND_LABELS[kind]}{f' (alt qrup {group})' if group else ''}"


def _print_rows(rows):
    """Sıralı siyahı: fakültə → kafedra başlığı, altında jurnal sətirləri."""
    heading = None
    for number, row in enumerate(rows, 1):
        if row[:2] != heading:
            heading = row[:2]
            print(f"\n## {heading[0]} | {heading[1]}")
        _faculty, _chair, code, subject, group, teacher, kind, planned, used, excess = row
        print(
            f"{number}. {code} {subject} | {group} | {teacher} | {kind}: plan {planned}, yazılıb {used}, artıq {excess}"
        )


def _print_csv(sections):
    buffer = io.StringIO()
    writer = csv.writer(buffer)
    writer.writerow(("Siyahı", *COLUMNS))
    for title, rows in sections:
        writer.writerows((title, *row) for row in rows)
    packed = base64.b64encode(gzip.compress(buffer.getvalue().encode("utf-8-sig"))).decode()
    for start in range(0, len(packed), CHUNK):
        print("CSV:" + packed[start : start + CHUNK])


@rls_worker_atomic()
@bypass_rls()
def main():
    with transaction.atomic(), cached_group_hours():
        with connection.cursor() as cursor:
            cursor.execute("SET TRANSACTION READ ONLY")
        _report(_options())


def _report(options):
    organization = _organization()
    period = _period(organization, options.get("period", "")) if organization else None
    if period is None:
        print("Təşkilat və ya dövr tapılmadı.")
        return
    college = college_group_ids(organization)
    offerings = apps.get_model("registrar", "CourseOffering").objects.filter(
        organization=organization, period=period, is_active=True
    )
    skipped = offerings.filter(group_id__in=college).count() if college else 0
    if college:
        offerings = offerings.exclude(group_id__in=college)
    lessons, shares = defaultdict(list), defaultdict(list)
    Lesson = apps.get_model("registrar", "Lesson")
    for lesson in Lesson.objects.filter(offering__in=offerings, is_passive=False).select_related("instructor"):
        lessons[lesson.offering_id].append(lesson)
    Share = apps.get_model("registrar", "JournalShare")
    for share in Share.objects.filter(offering__in=offerings, is_active=True).select_related("teacher"):
        shares[share.offering_id].append(share)
    units = _units(organization, offerings)

    over, unplanned, unknown, total, over_journals = [], [], [], 0, set()
    for offering in offerings.select_related("organization", "subject", "group", "period", "instructor"):
        total += 1
        rows = lessons.get(offering.pk)
        if not rows:
            continue
        exceeded, missing, known = _check(offering, rows, shares.get(offering.pk, ()))
        place = (
            *units.get(offering.pk, (NO_UNIT, NO_UNIT)),
            offering.subject.code or "",
            offering.subject.name,
            offering.group.name if offering.group_id else NO_UNIT,
        )
        if not known:
            unknown.append(
                (*place, _person(offering.instructor), "Plan naməlum", 0, sum(r.hours or 0 for r in rows), 0)
            )
            continue
        for kind, group, who, planned, used in exceeded:
            over_journals.add(offering.pk)
            over.append((*place, who, _label(kind, group), planned, used, used - planned))
        unplanned.extend((*place, who, _label(kind, g), planned, used, used) for kind, g, who, planned, used in missing)

    def order(row):
        return tuple(str(part).casefold() for part in (row[0], row[1], row[3], row[4], row[6], row[5]))

    over, unplanned, unknown = (sorted(rows, key=order) for rows in (over, unplanned, unknown))
    print(f"DÖVR: {period.year_display} {period.name} | ölçü: akademik saat, «Passiv» dərslər sayılmır")
    print(f"Jurnal: {total} (dərsi olan {len(lessons)}; kollec çıxarılıb: {skipped})")
    print(f"Plandan artıq: {len(over_journals)} jurnal, {len(over)} sətir, cəmi {sum(r[9] for r in over)} saat")
    for label in KIND_LABELS.values():
        rows = [row for row in over if row[6].startswith(label)]
        print(f"  {label}: {len(rows)} sətir, {sum(row[9] for row in rows)} saat")
    print(f"Planda olmayan növdə dərs: {len(unplanned)} sətir")
    print(f"Planı naməlum jurnal (hədd tətbiq olunmur): {len(unknown)}")
    print("\n=== PLANDAN ARTIQ")
    _print_rows(over)
    print("\n=== PLANDA OLMAYAN NÖV")
    _print_rows(unplanned)
    if options.get("format", "").lower() == "csv":
        _print_csv((("Plandan artıq", over), ("Planda olmayan növ", unplanned), ("Plan naməlum", unknown)))


main()

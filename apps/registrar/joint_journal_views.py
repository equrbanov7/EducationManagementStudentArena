"""Teacher's single contact-kind journal over source-proven physical groups."""

import uuid
from urllib.parse import urlencode

from django.contrib import messages
from django.contrib.auth.decorators import login_required
from django.db.models import Count
from django.http import Http404
from django.shortcuts import redirect, render
from django.urls import reverse
from django.utils import timezone
from django.utils.translation import gettext as _

from core import form_drafts

from . import gradebook, joint_journal, joint_journal_cells, journal_autosave, journal_mark_version, schedule
from .audit_write import AuditWriteFailed, audit_failure_message
from .journal_shares import journal_scope
from .models import Lesson, ScheduleSlot
from .practical_label import kind_choices


def _session_key(lesson):
    # Different historical topics/hours/authors remain separate columns. Never
    # reinterpret an imported lesson or manufacture marks for another group.
    return (
        lesson.date,
        lesson.start_time,
        lesson.end_time,
        lesson.topic,
        lesson.hours,
        lesson.instructor_id,
        lesson.room_id,
    )


def _grid(joint, user, *, read_only=False):
    locked = read_only or any(gradebook.journal_is_locked(offering) for offering in joint.offerings)
    fields = ("date", "start_time", "end_time", "topic", "hours", "instructor_id", "room_id")
    # Determine ambiguity over ALL historical lessons, before either member or
    # combined windows. An ordinal among truncated duplicates is not identity.
    ambiguous = {
        tuple(row[field] for field in fields)
        for row in Lesson.objects.filter(offering_id__in=joint.offering_ids, kind=joint.kind)
        .values("offering_id", *fields)
        .annotate(count=Count("pk"))
        .filter(count__gt=1)
    }
    journals = [
        (
            offering,
            gradebook.get_offering_journal(
                offering=offering,
                newest_first=True,
                lesson_limit=None,
                lesson_kind=joint.kind,
                scope=journal_scope(user, offering),
            ),
        )
        for offering in joint.offerings
    ]
    columns = {}
    recorded_groups = {}
    lesson_keys = {}
    for _offering, journal in journals:
        for lesson in journal["lessons"]:
            signature = _session_key(lesson)
            key = (*signature, str(lesson.pk) if signature in ambiguous else "")
            lesson_keys[lesson.pk] = key
            columns.setdefault(key, lesson)
            recorded_groups.setdefault(key, set()).add(_offering.group.name)
    for key, lesson in columns.items():
        lesson.joint_recorded_groups = sorted(recorded_groups[key])
    keys = sorted(columns, key=lambda key: (key[0], str(key[1]), str(key[2]), str(key[3])), reverse=True)
    rows = []
    for offering, journal in journals:
        for row in journal["rows"]:
            for cell in row["cells"]:
                if locked or (
                    cell["mark"]
                    and (
                        cell["mark"].status not in ("present", "absent")
                        or (cell["mark"].score is not None and not cell["allows_score"])
                    )
                ):
                    cell["writable"] = False
            own = {lesson_keys[cell["lesson"].pk]: cell for cell in row["cells"]}
            rows.append({**row, "group": offering.group, "cells": [own.get(key) for key in keys]})
    return [columns[key] for key in keys], rows


def _entries(post):
    entries = []
    for key, status in post.items():
        if not key.startswith("att__"):
            continue
        parts = key.split("__")
        if len(parts) != 3:
            raise joint_journal.JointJournalError("Xana açarı düzgün deyil.")
        lesson_id, enrollment_id = parts[1:]
        score = post.get(f"score__{lesson_id}__{enrollment_id}")
        if status == "":
            if not (score or "").strip():
                continue
            status = "present"
        entry = dict(lesson_id=lesson_id, enrollment_id=enrollment_id, status=status)
        if score is not None:
            entry["score"] = score
        # Audit 2026-12-09: «gördüyüm dəyər» — adi grid kimi (``journal_mark_version``); köhnə vərəq yeni dəyəri silmir.
        expected = post.get(f"orig__{lesson_id}__{enrollment_id}")
        entry.update(expected=expected, expected_sent=post.get(f"origsent__{lesson_id}__{enrollment_id}") or "")
        entry.update(journal_mark_version.timing(post, f"{lesson_id}__{enrollment_id}"))
        if "seen_at" not in entry:
            seen = journal_mark_version.seen_at(post, "joint")
            if seen:
                entry["seen_at"] = seen
        entries.append(entry)
    return entries


@login_required
def detail(request, source_row_id, kind):
    from .joint_journal_ui import enabled

    if request.method != "POST" and not enabled():
        url = reverse("registrar:journal_list")
        teacher = request.GET.get("teacher", "")
        if teacher.isascii() and teacher.isdigit() and 0 < len(teacher) <= 19:
            url += "?" + urlencode({"teacher": teacher})
        return redirect(url)
    if (denied := journal_autosave.wrong_user(request)) is not None:
        return denied
    organization = getattr(request, "organization", None)
    if organization is None:
        raise Http404
    if "teacher" in request.GET:
        from .joint_journal_observation import detail as observed_detail

        return observed_detail(
            request,
            organization=organization,
            source_row_id=source_row_id,
            kind=kind,
            teacher_id=request.GET["teacher"],
        )
    args = dict(organization=organization, user=request.user, source_row_id=source_row_id, kind=kind)
    joint = joint_journal.resolve(**args)
    url = reverse("registrar:joint_journal", args=[source_row_id, kind])
    if request.method == "POST":
        try:
            if request.POST.get("action") == "add_lesson":
                slot = ScheduleSlot.objects.filter(
                    organization=organization,
                    offering_id__in=joint.offering_ids,
                    kind=kind,
                    is_parked=False,
                    pk=uuid.UUID(request.POST.get("slot_id", "")),
                ).first()
                if slot is None:
                    raise joint_journal.JointJournalError("Cədvəl dərsi düzgün seçilməyib.")
                joint_journal.create_lessons(
                    **args,
                    date=request.POST.get("date"),
                    topic=request.POST.get("topic", ""),
                    slot_signature=joint_journal._signature(slot),
                )
                messages.success(request, "Birgə dərs bütün qrupların jurnalına əlavə edildi.")
                form_drafts.mark_saved(request)
            elif request.POST.get("action") == "save_marks":
                from . import journal_sheet

                # Sahib 2026-12-25: birgə jurnal da bir yerdən yazılır — açar mənbə sətri + dərs növüdür.
                target = f"joint:{source_row_id}:{kind}"
                denied = journal_sheet.gate(request, target, back=url, joint=True)
                joint_journal_cells.watch(request, joint)  # yazılmayan qeyd serverdə də qalsın (QA 2026-12-26)
                if denied is not None:
                    return journal_sheet.refused(denied)
                report = joint_journal.save_marks(**args, entries=_entries(request.POST), request=request)
                refused = report["locked_cells"]
                if not (refused or report["conflict_cells"]):
                    form_drafts.mark_saved(request)
                # QA 2026-12-18: heç nə yazılmayıbsa yaşıl «yadda saxlanıldı» yox — xəbərdarlıq + ilk xananın səbəbi.
                if report["written"] or not (refused or report["conflict_cells"]):
                    messages.success(request, f"Birgə jurnal yadda saxlanıldı ({report['written']} xana).")
                elif refused:
                    messages.warning(
                        request, _("Heç bir xana yazılmadı — dərs günü qaydası və ya xana kilidi buna imkan vermədi.")
                    )
                for cell in refused[:1]:  # yazılmayan (kilidli) xana səssiz itmir — səbəb göstərilir
                    if cell.get("message"):
                        messages.warning(request, cell["message"])
                if report["conflict_cells"]:
                    messages.warning(request, journal_mark_version.conflict_message(len(report["conflict_cells"])))
            else:
                raise joint_journal.JointJournalError("Jurnal əməliyyatı düzgün deyil.")
        except gradebook.LessonRuleError as exc:
            messages.error(request, str(exc))
        except (ValueError, TypeError):
            messages.error(request, "Dərsin tarix və cədvəl seçimi düzgün deyil.")
        except AuditWriteFailed:
            messages.error(request, audit_failure_message())
        return redirect(url)
    return _render_detail(request, joint, record_user=request.user)


def _render_detail(request, joint, *, record_user, read_only=False):
    organization, kind = joint.offerings[0].organization, joint.kind
    request.jd_seen_ms = str(int(timezone.now().timestamp() * 1000))
    columns, rows = _grid(joint, request.user, read_only=read_only)
    from .joint_journal_records import summaries

    joint_record = summaries([joint], record_user)[joint.source_row_id, joint.kind]
    slots = (
        []
        if read_only
        else list(
            ScheduleSlot.objects.filter(
                organization=organization,
                offering=joint.offerings[0],
                kind=kind,
                is_parked=False,
            )
        )
    )
    for slot in slots:
        slot.weekday_label = dict(schedule.WEEKDAYS).get(slot.weekday, slot.weekday)
    return render(
        request,
        "registrar/joint_journal.html",
        {
            "joint": joint,
            "offering": joint.offerings[0],
            "columns": columns,
            "rows": rows,
            "joint_record": joint_record,
            "joint_read_only": read_only,
            "joint_observed_teacher": record_user if read_only else None,
            "kind_label": dict(kind_choices(joint.offerings[0]))[kind],
            "slots": slots,
            "today": timezone.localdate(),
            "joint_locked": any(gradebook.journal_is_locked(offering) for offering in joint.offerings),
            "active_main_nav": "journal",
        },
    )

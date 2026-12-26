"""Jurnala yazılmayan xanaların server nüsxəsi — tutma, avtomatik bağlama, RİM bərpası (sahib 2026-12-23).

TUTMA «həqiqət» üzrədir, rədd yolları üzrə YOX: :func:`watch` POST-dakı dəyişən xanaları götürür, view-un
tranzaksiyası bağlandıqdan SONRA (``core.deferred_audit.run_after_view``) bazaya baxılır və göndərilən dəyər orada
deyilsə sətir yazılır. Beləliklə kilid, toqquşma, səbəb tələbi, bağlı jurnal, 403/404, rollback və 500 eyni cür
tutulur; sabah əlavə olunan yeni rədd yolu da öz-özünə əhatə olunur.

Cavab JSON-dursa ``safe: true`` əlavə olunur: göndərilən hər xana ya bazadadır, ya da bu siyahıdadır. Klient seyfi
(``journal_unsent.js``) xananı YALNIZ bu bayraqla silir — bayraq yoxdursa (yazı alınmayıb) dəyər brauzerdə qalır.
``unkept_cells`` — qeydiyyatı silinmiş xanalar: heç yerdə saxlanmayıb, brauzer onları silmir. Xananın təmizlənməsi
(«clear») itə biləcək dəyər deyil və siyahıya düşmür; baş tutmayıbsa ``uncleared_cells``-də deyilir.

Bir müəllimin bir xanaya yazdığı iki FƏRQLİ dəyərin heç biri silinmir: sonra YAZILAN açıq qalır, əvvəlki «replaced»
kimi bağlanır. Sıra çatma vaxtı ilə yox, yazılma vaxtı ilə müəyyən olunur (``age__`` — brauzer seyfindən gec gələn
qeydin yaşı, saniyə): dünən auditoriya kompüterində qalmış dəyər bu gün yazılanı əvəz etmir.
"""

from __future__ import annotations

import hashlib
import json
import logging
import uuid
from datetime import timedelta

from django.db import transaction
from django.utils import timezone
from django.utils.translation import pgettext

from apps.organizations.public import own_scope

from . import journal_mark_version as mark_version
from . import journal_unwritten_notes as notes
from . import kollokvium_version

logger = logging.getLogger(__name__)
_CTX = "registrar.journal_unwritten"
MAX_CELLS = 3000


def _uuid(text):
    try:
        return uuid.UUID(str(text))
    except (TypeError, ValueError):
        return None


def _posted(post, prefix):
    for name, raw in post.items():
        if not name.startswith(prefix):
            continue
        parts = name.split("__", 2)
        if len(parts) != 3:
            continue
        target, enrollment = _uuid(parts[1]), _uuid(parts[2])
        if target is not None and enrollment is not None:
            yield f"{parts[1]}__{parts[2]}", (target, enrollment), (raw or "").strip()


def _mark_cells(post) -> dict:
    """``{(dərs, qeydiyyat): (açar, dəyər, gördüyü)}`` — yalnız vərəqdə DƏYİŞƏN, boş olmayan xanalar."""
    cells = {}
    for key, ids, status in _posted(post, "att__"):
        score = (post.get(f"score__{key}") or "").strip()
        if status not in ("present", "absent"):
            if not score or status:
                continue  # boş xana / «təmizlə» — itə biləcək dəyər yoxdur
            status = "present"  # bal yazılıb — iştirak bəllidir (handle_save_marks ilə eyni)
        value = f"{status}|{'' if status == 'absent' else score}"
        seen = post.get(f"orig__{key}")
        if status == "present" and f"score__{key}" not in post and (seen or "").startswith("present|"):
            value = seen  # Bal sahəsi yoxdursa, save_marks əvvəlki balı qoruyur.
        if seen is not None and _same_mark(value, seen) and not post.get(f"origsent__{key}"):
            continue  # toxunulmayıb; cavabı itmiş öz göndərişi varsa «geri qaytarma»dır — yoxlanılır
        cells[ids] = (key, value[:40], (seen or "")[:40])
    return cells


def _same_mark(value, seen) -> bool:
    status, _sep, score = str(seen).partition("|")
    sent_status, _sep, sent_score = value.partition("|")
    return status == sent_status and mark_version._score(score) == mark_version._score(sent_score)


def _midterm_cells(post) -> dict:
    cells = {}
    for key, ids, raw in _posted(post, "kscore__"):
        seen = post.get(f"korig__{key}")
        if not raw:
            continue
        if seen is not None and kollokvium_version._same_text(raw, seen) and not post.get(f"korigsent__{key}"):
            continue
        cells[ids] = (key, raw[:40], (seen or "")[:40])
    return cells


def _cleared_cells(post, kind) -> dict:
    """``{(hədəf, qeydiyyat): açar}`` — vərəqdə DOLU görünən (və ya cavabsız göndərilmiş) xana boşaldılıb."""
    prefix, seen, sent = ("att__", "orig__", "origsent__") if kind == "mark" else ("kscore__", "korig__", "korigsent__")
    return {
        ids: key
        for key, ids, raw in _posted(post, prefix)
        if raw in ("", "clear")
        and not (kind == "mark" and (post.get(f"score__{key}") or "").strip())
        and (post.get(seen + key) or post.get(sent + key))
    }


def watch(request, offering, kind) -> None:
    """View-un əvvəlində çağırılır; yoxlama view (və tranzaksiyası) bitəndən sonra işləyir."""
    from core.deferred_audit import run_after_view

    if request.method != "POST":
        return
    autosave = request.POST.get("autosave") == "1"
    cells = _mark_cells(request.POST) if kind == "mark" else _midterm_cells(request.POST)
    cleared = _cleared_cells(request.POST, kind)
    if not cells and not autosave:
        return
    if len(cells) > MAX_CELLS:
        logger.error("journal unwritten: too many cells offering=%s n=%s", offering.pk, len(cells))
        return
    # View-as rejimində yazan ƏSL şəxsdir (audit damğası ilə eyni qayda) — sətir təqlid edilən müəllimin adına düşmür.
    author = getattr(request, "real_user", None) if getattr(request, "is_view_as", False) else None
    now = timezone.now()
    typed = {ids: mark_version.written_at(request.POST, cell[0], now) for ids, cell in cells.items()}
    user = author or request.user
    # Birinci göndəriş yolda ikən seçilən ikinci dəyər həqiqi düzəliş ola bilər.
    # Vaxtlar üst-üstə düşəndə onu avtomatik «əvəz edilib» kimi bağlama.
    pending = {ids for ids, cell in cells.items() if request.POST.get(f"origsent__{cell[0]}")}
    run_after_view(lambda response: _settle(user, offering, kind, cells, cleared, typed, response, autosave, pending))


def taught_here(user, offering) -> bool:
    """Bu jurnalı aparmış müəllim: payı olub (indi bağlanıb), təhvil verib və ya öz dərsi / qeydi var.

    Yük bölgüsü dəyişəndə açıq vərəqdəki müəllim jurnaldan səssiz çıxır — yazdıqları siyahıda qalsın (2026-12-24)."""
    from . import journal_own_history as own
    from .models import JournalShare, TeachingHandover

    return own.eligible(user, offering.organization) and (
        offering.instructor_id == user.pk  # açılış ləğv olunub, təyinat qalıb
        or JournalShare.objects.filter(offering=offering, teacher=user).exists()
        or TeachingHandover.objects.filter(offering=offering, from_instructor=user).exists()
        or own.recorded_lessons(user).filter(offering=offering).exists()
    )


def removed_teacher_gate(request, offering):
    """Jurnalı artıq aça bilməyən aktorun POST-u: başqa hesabın vərəqi → rədd; keçmiş müəllimin xanaları saxlanır."""
    from . import journal_autosave

    denied = journal_autosave.denial(request)
    if denied is None and request.POST.get("action") == "save_marks" and taught_here(request.user, offering):
        watch(request, offering, "mark")
    return denied


def midterm_gate(request, offering):
    """Midterm POST-u: başqa hesabın vərəqi → rədd (``JsonResponse``); əks halda :func:`watch`. Hüququ çağıran yoxlayır."""
    from . import journal_autosave

    denied = journal_autosave.denial(request)
    if denied is None:
        watch(request, offering, "midterm")
    return denied


def removed_midterm_gate(request, offering):
    """Jurnala daha yaza bilməyən aktorun Midterm POST-u: yalnız KEÇMİŞ müəllimin balları siyahıda qalır."""
    from .journal_access import staff_self_conflict

    if staff_self_conflict(request.user, offering) or not taught_here(request.user, offering):
        return None
    return midterm_gate(request, offering)


def _reasons(response) -> tuple[dict | None, dict, str, str]:
    """(JSON gövdəsi, {açar: (kod, mətn)}, ümumi kod, ümumi mətn)."""
    status = getattr(response, "status_code", 500)
    body = None
    if "json" in str(getattr(response, "headers", {}).get("Content-Type", "")):
        try:
            parsed = json.loads(response.content)
            body = parsed if isinstance(parsed, dict) else None
        except (ValueError, AttributeError):
            body = None
    if body is None:
        return None, {}, ("not_written" if status < 400 else f"http_{status}"), ""
    each = {}
    for info in body.get("locked_cells") or []:
        each[info.get("key")] = (info.get("code") or "locked", info.get("message") or "")
    for key in body.get("conflict_cells") or []:
        each[key] = ("conflict", "")
    for key in body.get("reason_cells") or []:
        each[key] = ("reason_required", body.get("message") or "")
    default = body.get("code") or ("not_written" if status < 400 else f"http_{status}")
    return body, each, str(default), str(body.get("message") or "")


def _in_db(offering, kind, cells) -> set:
    """Göndərilən dəyəri HAZIRDA bazada olan xanalar."""
    from .models import ComponentScore, LessonMark

    targets, enrollments = {ids[0] for ids in cells}, {ids[1] for ids in cells}
    found = set()
    if kind == "mark":
        rows = LessonMark.objects.filter(
            lesson__offering=offering, lesson_id__in=targets, enrollment_id__in=enrollments
        ).only("lesson_id", "enrollment_id", "status", "score")
        for mark in rows:
            ids = (mark.lesson_id, mark.enrollment_id)
            if ids in cells and mark_version.matches(mark, cells[ids][1]):
                found.add(ids)
        return found
    rows = ComponentScore.objects.filter(
        component__offering=offering, component_id__in=targets, enrollment_id__in=enrollments
    ).only("component_id", "enrollment_id", "score")
    for row in rows:
        ids = (row.component_id, row.enrollment_id)
        if ids in cells and kollokvium_version._same(cells[ids][1], row.score):
            found.add(ids)
    return found


def _uncleared(offering, kind, cleared) -> list:
    """Müəllim boşaldıb, amma bazada hələ qeyd qalan xanaların açarları."""
    from .models import ComponentScore, LessonMark

    targets, enrollments = {ids[0] for ids in cleared}, {ids[1] for ids in cleared}
    if kind == "mark":
        rows = LessonMark.objects.filter(
            lesson__offering=offering, lesson_id__in=targets, enrollment_id__in=enrollments
        ).values_list("lesson_id", "enrollment_id")
    else:
        rows = ComponentScore.objects.filter(
            component__offering=offering, component_id__in=targets, enrollment_id__in=enrollments, score__isnull=False
        ).values_list("component_id", "enrollment_id")
    return [cleared[ids] for ids in rows if ids in cleared]


def _dedupe(kind, ids, user_id) -> str:
    return hashlib.md5(f"{kind}:{ids[0]}:{ids[1]}:{user_id}".encode(), usedforsecurity=False).hexdigest()


def _store(rows, kind) -> None:
    """Açıq sətirləri yazır; eyni müəllimin həmin xanadakı FƏRQLİ dəyəri silinmir (yazılma vaxtına görə bağlanır)."""
    from .models import JournalUnwrittenCell, UnwrittenResolution

    same = _same_mark if kind == "mark" else kollokvium_version._same_text
    older = {
        row.dedupe: row
        for row in JournalUnwrittenCell.objects.filter(dedupe__in=[row.dedupe for row in rows]).only(
            "dedupe", "value", "last_at"
        )
    }
    now = timezone.now()
    replaced, late = [], []
    for row in rows:
        old = older.get(row.dedupe)
        if old is None:
            continue
        if same(old.value, row.value):
            row.last_at = max(row.last_at, old.last_at)
        elif old.last_at <= row.last_at:
            replaced.append(old.pk)
        else:
            row.dedupe, row.resolved_at, row.resolution = None, now, UnwrittenResolution.REPLACED
            late.append(row)
    if replaced:
        close_rows(replaced, by_user=None, resolution=UnwrittenResolution.REPLACED)
    JournalUnwrittenCell.objects.bulk_create(late, batch_size=500)
    JournalUnwrittenCell.objects.bulk_create(
        [row for row in rows if row.dedupe],
        update_conflicts=True,
        unique_fields=["dedupe"],
        update_fields=["value", "seen_value", "target_label", "reason", "reason_text", "last_at"],
        batch_size=500,
    )


def _settle(user, offering, kind, cells, cleared, typed, response, autosave=False, pending=()) -> None:
    from core.rls import bypass_rls

    from .models import CourseOffering, Enrollment, JournalUnwrittenCell, UnwrittenResolution

    gone, stale = [], set()
    body, each, code, text = _reasons(response)
    # Tranzaksiya rejimli RLS-də (pgbouncer) view-dan sonra kontekst yoxdur — sorğular bu açılışla məhdudlaşır.
    with transaction.atomic(), bypass_rls():
        uncleared = _uncleared(offering, kind, cleared) if cleared else []
        done = _in_db(offering, kind, cells) if cells else set()
        if done:
            resolve_written(offering, kind, {ids: cells[ids][1] for ids in done}, author=user, typed=typed)
        lost = [ids for ids in cells if ids not in done]
        if lost:
            # Eyni jurnala paralel iki göndəriş bir-birinin sətrini səssiz əvəz etməsin.
            list(CourseOffering.objects.select_for_update(no_key=True).filter(pk=offering.pk).values_list("pk"))
            # Tələbə arada başqa qrupa / alt qrupa keçirilə bilər (qeydiyyatı başqa jurnaldadır) — qeyd yenə saxlanır.
            known = set(
                Enrollment.objects.filter(
                    offering__organization_id=offering.organization_id, pk__in={ids[1] for ids in lost}
                ).values_list("pk", flat=True)
            )
            gone = [ids for ids in lost if ids[1] not in known]
            if gone:
                logger.warning(
                    "journal unwritten: enrollment is gone offering=%s user=%s cells=%s",
                    offering.pk,
                    user.pk,
                    {cells[ids][0]: cells[ids][1] for ids in gone[:50]},
                )
            labels, deleted = notes.labels(offering, kind, {ids[0] for ids in lost})
            each.update({cells[ids][0]: (notes.LESSON_DELETED, "") for ids in lost if ids[0] in deleted})
            stale = notes.outdated(
                offering,
                kind,
                {ids: cells[ids][1] for ids in lost if ids not in pending},
                typed,
                lambda ids: each.get(cells[ids][0], (code,))[0],
                user,
            )
            rows = []
            for ids in lost:
                if ids[1] not in known:
                    continue  # qeydiyyat silinib / uydurma id — log-da və brauzerdə qalır (``unkept_cells``)
                key, value, seen = cells[ids]
                reason, detail = each.get(key, (code, text))
                rows.append(
                    JournalUnwrittenCell(
                        organization_id=offering.organization_id,
                        offering=offering,
                        enrollment_id=ids[1],
                        kind=kind,
                        target_id=ids[0],
                        target_label=labels.get(ids[0], ""),
                        author=user,
                        value=value,
                        seen_value=seen,
                        reason=str(reason)[:32],
                        reason_text=str(detail)[:300],
                        first_at=typed[ids],
                        last_at=typed[ids],
                        dedupe=_dedupe(kind, ids, user.pk),
                    )
                )
                if ids in stale:  # müəllim sonra başqa qeyd yazıb — nüsxə qalır, amma «yazılmayıb» sayılmır
                    rows[-1].dedupe, rows[-1].resolved_at = None, timezone.now()
                    rows[-1].resolution = UnwrittenResolution.REPLACED
            JournalUnwrittenCell.objects.bulk_create([row for row in rows if not row.dedupe], batch_size=500)
            _store([row for row in rows if row.dedupe], kind)
    if body is None and autosave and response is not None:
        # HTML cavab (404 / 403 / 500 səhifəsi, yönləndirmə): brauzer də bilsin ki, qeyd serverdə saxlanıb.
        body = {"ok": not lost and response.status_code < 400, "code": code, "message": ""}
        response["Content-Type"] = "application/json"
        if 300 <= response.status_code < 400:
            del response["Location"]
            response.status_code = 409 if lost else 200
    if body is not None:
        # Server xətası (5xx) keçicidir: nüsxə siyahıdadır, amma brauzer də xananı saxlayıb təkrar göndərsin (2026-12-24).
        body["safe"] = getattr(response, "status_code", 500) < 500
        shown = [cells[ids][0] for ids in lost if ids not in stale]
        body["unwritten_cells"] = shown
        if shown:
            body["unwritten_notes"] = {key: notes.note(*each.get(key, (code, text))) for key in shown}
        if stale:
            body["outdated_cells"] = [cells[ids][0] for ids in stale]
        body["unkept_cells"] = [cells[ids][0] for ids in gone]
        body["uncleared_cells"] = uncleared
        response.content = json.dumps(body)


def resolve_written(offering, kind, written, *, author=None, typed=None, by_user=None, resolution="written") -> int:
    """``written`` = ``{(hədəf, qeydiyyat): bazadakı dəyər}`` — bu xanaların açıq sətirlərini bağlayır.

    Bağlanır: eyni dəyər (kim yazıbsa) və ya müəllifin ÖZ köhnə sətri (fikrini dəyişib başqa dəyər yazıb — «replaced»).
    Başqa müəllimin fərqli dəyəri və müəllifin DAHA SONRA yazdığı dəyər açıq qalır — onu RİM görməlidir."""
    from .models import JournalUnwrittenCell

    rows = JournalUnwrittenCell.objects.filter(
        offering=offering,
        kind=kind,
        resolved_at__isnull=True,
        target_id__in={ids[0] for ids in written},
        enrollment_id__in={ids[1] for ids in written},
    ).values_list("pk", "target_id", "enrollment_id", "value", "author_id", "last_at")
    same = _same_mark if kind == "mark" else kollokvium_version._same_text
    equal, older = [], []
    for pk, target, enrollment, value, author_id, last_at in rows:
        now = written.get((target, enrollment))
        if now is None:
            continue
        if same(value, now):
            equal.append(pk)
        elif author is not None and author_id == author.pk and last_at <= typed[(target, enrollment)]:
            older.append(pk)
    count = close_rows(equal, by_user=by_user, resolution=resolution) if equal else 0
    return count + (close_rows(older, by_user=by_user, resolution="replaced") if older else 0)


def withdraw(user, organization, offering_id, kind, keys, *, age=0) -> int:
    """Müəllim ləğv etdiyi qeydlərin ÖZ açıq sətirlərini bağlayır (``keys`` — ``"<hədəf>__<qeydiyyat>"``).

    ``age`` — imtinanın yaşı (saniyə): şəbəkə kəsilib imtina gec çatanda ondan SONRA yazılan qeyd bağlanmır."""
    from .models import JournalUnwrittenCell, UnwrittenResolution

    offering_id = _uuid(offering_id)
    pairs = {tuple(_uuid(part) for part in key.split("__")) for key in keys if key.count("__") == 1}
    pairs = {pair for pair in pairs if None not in pair}
    if offering_id is None or not pairs:
        return 0
    rows = JournalUnwrittenCell.objects.filter(
        organization=organization,
        offering_id=offering_id,
        kind=kind,
        author=user,
        resolved_at__isnull=True,
        last_at__lte=timezone.now() - timedelta(seconds=age),
        target_id__in={pair[0] for pair in pairs},
        enrollment_id__in={pair[1] for pair in pairs},
    ).values_list("pk", "target_id", "enrollment_id")
    pks = [pk for pk, target, enrollment in rows if (target, enrollment) in pairs]
    return close_rows(pks, by_user=user, resolution=UnwrittenResolution.WITHDRAWN) if pks else 0


def close_rows(pks, *, by_user, resolution) -> int:
    from .models import JournalUnwrittenCell

    return JournalUnwrittenCell.objects.filter(pk__in=pks, resolved_at__isnull=True).update(
        resolved_at=timezone.now(), resolved_by=by_user, resolution=resolution, dedupe=None
    )


# ── Oxu ───────────────────────────────────────────────────────────────────────


def can_manage(user, organization) -> bool:
    """RİM rəhbəri, RİM işçisi (DƏQİQ ``journal.direct_edit``), superadmin, sahib — ``rim_override`` ilə eyni dairə."""
    if not getattr(user, "is_authenticated", False) or organization is None:
        return False
    if getattr(user, "is_superuser", False) or getattr(user, "is_ikt_rehber", False):
        return True
    if organization.owner_id == user.pk:
        return True
    from apps.organizations.public import journal_direct_edit_key

    return journal_direct_edit_key(user, organization)


def visible_rows(user, organization):
    """RİM — təşkilatın hamısı; müəllim — yalnız öz yazdıqları."""
    from .models import JournalUnwrittenCell

    rows = JournalUnwrittenCell.objects.filter(organization=organization)
    if not can_manage(user, organization):
        return rows.filter(author=user)
    own = own_scope(user, organization)  # tələbə + heyət rolu: öz / öz qrupunun jurnalı görünmür (sahib 2026-11-08)
    if not own:
        return rows
    return rows.exclude(offering_id__in=sorted(own.offering_ids)).exclude(offering__group_id__in=sorted(own.group_ids))


def open_cells(user, offering) -> list[dict]:
    """Jurnalın içində işarələnən xanalar: müəllimə öz yazılmamış qeydləri, RİM-ə hamınınkı.

    Açıq sətri olmayan jurnalda (adi hal) TƏK yüngül sorğu gedir. ``value`` / ``seen`` / ``age`` — müəllimin öz qeydini
    başqa cihazdan səbəblə yenidən göndərməsi üçün (``journal_unwritten_banner.js``)."""
    from .journal_names import journal_student_name
    from .models import JournalUnwrittenCell

    if not JournalUnwrittenCell.objects.filter(offering=offering, resolved_at__isnull=True).exists():
        return []
    rows = list(
        visible_rows(user, offering.organization)
        .filter(offering=offering, resolved_at__isnull=True)
        .select_related("author", "enrollment__student__profile")
        .order_by("last_at")[:500]
    )
    order: dict = {}
    for row in rows:
        order.setdefault((row.target_label, row.target_id), len(order))
    rows.sort(key=lambda row: order[row.target_label, row.target_id])  # zolaqda dərs üzrə qruplaşır
    now = timezone.now()
    return [
        {
            "id": str(row.pk),
            "key": f"{row.target_id}__{row.enrollment_id}",
            "kind": row.kind,
            "text": value_text(row.kind, row.value),
            "author": (row.author.get_full_name() or row.author.username) if row.author else "",
            "reason": reason_label(row),
            "note": notes.listed_note(row.reason, row.reason_text),
            "at": timezone.localtime(row.last_at).strftime("%d.%m.%Y %H:%M"),
            "label": row.target_label,
            "student": journal_student_name(row.enrollment.student),
            "mine": row.author_id == user.pk,
            "value": row.value,
            "seen": row.seen_value,
            "age": max(0, int((now - row.last_at).total_seconds())),
        }
        for row in rows
    ]


def value_text(kind, value) -> str:
    if not value:
        return "—"
    if kind != "mark":
        return value
    status, _sep, score = value.partition("|")
    if status == "absent":
        return "q/b"
    if status == "excused":
        return "üq"
    return score or "i/e"


def reason_label(row) -> str:
    return notes.listed_reason(row.reason, row.reason_text)


# ── RİM bərpası ───────────────────────────────────────────────────────────────


def restore(rows, *, by_user, request) -> dict:
    """Seçilmiş davamiyyət/bal sətirlərini MÖVCUD rəsmi yazı yolu ilə (data bərpası, auditli) jurnala yazır.

    Xanada artıq başqa dəyər varsa üzərinə yazılmır (``occupied``); Midterm balını İmtahan Mərkəzi yazır.
    «Data bərpası» açarı (``journal.teacher_full_edit``) müəllimlər üçündür və söndürülə bilər — RİM-in bu bərpası
    ondan ASILI DEYİL: hüquq ``is_direct_editor`` + ``rim_override``-dır, hər yazı auditdədir."""
    from . import gradebook, journal_access, journal_full_edit
    from .models import LessonMark, UnwrittenKind, UnwrittenResolution

    result = {"restored": 0, "occupied": 0, "refused": 0, "deleted": 0}
    by_offering: dict = {}
    rows = [row for row in rows if row.resolved_at is None and row.kind == UnwrittenKind.MARK]
    deleted = notes.deleted_lessons({row.target_id for row in rows})
    for row in rows:
        if row.target_id in deleted:
            result["deleted"] += 1  # yazılacaq xana yoxdur — sətir açıq qalır
        else:
            by_offering.setdefault(row.offering_id, []).append(row)
    for group in by_offering.values():
        offering = group[0].offering
        if not (
            offering.is_active  # birləşdirilmiş / ləğv olunmuş jurnala yazılan qeyd heç kimə görünməzdi
            and journal_access.is_direct_editor(by_user, offering)
            and journal_full_edit.rim_override(by_user, offering)
        ):
            result["refused"] += len(group)
            continue
        with transaction.atomic():
            type(offering).objects.select_for_update().filter(pk=offering.pk).exists()
            marks = {
                (mark.lesson_id, mark.enrollment_id): mark
                for mark in LessonMark.objects.filter(
                    lesson__offering=offering,
                    lesson_id__in=[row.target_id for row in group],
                    enrollment_id__in=[row.enrollment_id for row in group],
                )
            }
            entries, sent = [], {}
            for row in sorted(group, key=lambda item: item.last_at):  # eyni xana: ən son yazılan qalib gəlir
                ids = (row.target_id, row.enrollment_id)
                mark = marks.get(ids)
                # Boş xana dolu sayılmır: RİM siyahıda «Jurnalda indi: —» görür və sətri özü seçir (sahib 2026-12-26).
                differs = mark is not None and not mark_version.matches(mark, row.value)
                if differs and (mark.updated_at > row.last_at or not mark_version.matches(mark, row.seen_value)):
                    result["occupied"] += 1
                    continue
                status, _sep, score = row.value.partition("|")
                sent[ids] = row.value
                entries.append({"lesson_id": ids[0], "enrollment_id": ids[1], "status": status, "score": score})
            if not entries:
                continue
            names = sorted({row.author.get_full_name() or row.author.username for row in group if row.author})
            reason = pgettext(_CTX, "Yazılmamış qeydin bərpası — müəllim: %(names)s") % {"names": ", ".join(names)}
            gradebook.save_marks(
                offering=offering,
                entries=entries,
                by_user=by_user,
                report=True,
                request=request,
                full_edit=True,
                full_reason=reason[: journal_full_edit.REASON_MAX_LENGTH],
                override_locks=True,
            )
            done = _in_db(offering, "mark", {ids: ("", value, "") for ids, value in sent.items()})
            if done:
                resolve_written(
                    offering,
                    "mark",
                    {ids: sent[ids] for ids in done},
                    by_user=by_user,
                    resolution=UnwrittenResolution.RESTORED,
                )
            result["restored"] += len(done)
            result["refused"] += len(sent) - len(done)
    return result

"""İmtahan Mərkəzi — «İmtahan balının daxil edilməsi» (profil bölməsi).

SAHİBİN QƏRARI (2026-08): yazılı və praktiki imtahan kağız üzərində (praktikidə
kodda) keçir — sistemdən getmir. Balları sonradan İmtahan Mərkəzi köçürür:
dövr (tədris ili + semestr) → QRUP → fənn (açılış) → tələbə siyahısı → formada
bir-bir bal + (opsional) imtahan vərəqinin şəkli/PDF-i və mətn qeydi.

2026-09-12 (sahib: «qrup seçilsin, müəllim, tarix və s. lazımlı nə info varsa»):
hər yadda saxlama bir KÖÇÜRMƏ VƏRƏQİ (``ExamScoreSheet`` partiyası) yaradır —
imtahan tarixi, yoxlayan müəllim, nəzarətçi, protokol №, skan (opsional).
Dəyişdirilən ballar üçün səbəb + qeyd bir dəfə (dialoqda) verilir; sənəd
partiyanın skanıdır (sətir-səviyyə fayl da qəbul olunur — köhnə forma).

POST bölməyə redirect edir; GET ``_render_profile_section`` ilə profil bölməsini
render edir (``journal_close`` / ``kollokvium_windows`` pattern-i). Fayl idxalı
(şablon / quru icra / tətbiq) qardaş modul ``exam_score_import``-dadır.

İcazə qapısı: ``final_score.entry`` (bax ``apps/registrar/exam_score_entry.py``).
Sətir-sətir yazı servis qatındadır — orada ilk daxiletmə sərbəst, SONRAKI
dəyişiklik isə səbəb + qeyd + sənəd tələb edir.

2026-09-26 (sahib): BİTMİŞ dövrdə boş bal yazıla bilər (60 gündən köhnə dövrdə
sənədlə); yazılmış balı dəyişmək yalnız RİM rəhbəri / superadmin, yalnız «Düzəliş
rejimi»ndə (``correction_mode=1``) və tam təqdimatla (səbəb + qeyd + skan; skan
təsdiq dialoqunun fayl sahəsindən və ya vərəq kartından). Qayda
``apps/registrar/exam_score_period_lock.py``-dadır.

2026-09-14 (W2 `w2paper`): sətirdə sual-sual ballar ``q__<enr>__<n>``
(n = 1..sual sayı) — hər hansı biri doludursa imtahan balı onların CƏMİDİR
(server hesablayır, ``score__<enr>`` nəzərə alınmır); vərəqin sual şəbəkəsi
``question_count`` / ``question_max``; dəyişiklik növü ``kind``
(``correction`` | ``appeal``) dialoqdan bir dəfə gəlir.
"""

import logging
from uuid import UUID

from django.contrib import messages
from django.contrib.auth.decorators import login_required
from django.core.exceptions import PermissionDenied, ValidationError
from django.core.validators import ProhibitNullCharactersValidator
from django.db import transaction
from django.http import HttpResponseForbidden
from django.shortcuts import redirect
from django.urls import reverse
from django.utils.cache import add_never_cache_headers
from django.utils.http import url_has_allowed_host_and_scheme
from django.utils.translation import pgettext

from apps.registrar.models import CourseOffering, ExamScoreSheetSource
from apps.registrar.public import exam_score_concession
from apps.registrar.public import exam_score_entry as service
from apps.registrar.public import exam_score_sheets as sheets_service
from apps.registrar.public import exam_score_stale, exempt_final_write
from core import superadmin_waiver

from ._helpers import (
    _append_query_params,
    _get_active_organization,
    _is_superadmin_user,
    _render_profile_section,
    _resolve_next_url,
)

logger = logging.getLogger(__name__)

_CTX = "accounts.exam_score_entry"

SECTION = "exam-score-entry"
EXEMPT_ACTION = exempt_final_write.ACTION
CONCESSION_ACTIONS = (exam_score_concession.GRANT_ACTION, exam_score_concession.REVOKE_ACTION)


class ExamScoreEntryError(Exception):
    """Bölmənin istifadəçi-üzlü xətası (dispatcher-də tutulur)."""


def _can_manage(user, organization):
    """`final_score.entry` icazəsi + superadmin bypass."""
    if not getattr(user, "is_authenticated", False):
        return False
    if _is_superadmin_user(user):
        return True
    if organization is None:
        return False
    return service.can_enter_exam_scores(user, organization)


def _resolve_target_org(request):
    """Bu sorğunun idarə etdiyi təşkilat (superadmin: ?ese_org / POST organization_id)."""
    from apps.organizations.models import Organization

    if _is_superadmin_user(request.user):
        org_id = (request.POST.get("organization_id") or request.GET.get("ese_org") or "").strip()
        if org_id:
            try:
                UUID(org_id)
            except (ValueError, TypeError, AttributeError):
                return None
            return Organization.objects.filter(pk=org_id).first()
        return Organization.objects.filter(is_active=True).order_by("name").first()
    return _get_active_organization(request)


@login_required
def exam_score_entry(request):
    """İmtahan balının daxil edilməsi (profil SPA bölməsi)."""
    organization = _resolve_target_org(request) if request.method == "POST" else _get_active_organization(request)
    if not _can_manage(request.user, organization or _get_active_organization(request)):
        return HttpResponseForbidden(
            pgettext(_CTX, "Bu bölmə yalnız imtahan balı daxil etmə səlahiyyəti olanlar üçündür.")
        )

    fallback_next = _append_query_params(reverse("accounts:profile"), section=SECTION)

    if request.method == "POST":
        next_url = _resolve_next_url(request, fallback_next)
        # `_resolve_next_url` onsuz da same-origin yoxlayır; yoxlama BURADA da
        # təkrarlanır ki, statik analiz (CodeQL `py/url-redirection`) sanitizer-i
        # redirect nöqtəsinin ÖZ funksiyasında görsün. Davranış dəyişmir —
        # `fallback_next` `reverse()`-dən gəlir, yəni həmişə daxili URL-dir.
        if not url_has_allowed_host_and_scheme(
            next_url, allowed_hosts={request.get_host()}, require_https=request.is_secure()
        ):
            next_url = fallback_next
        if organization is None:
            messages.error(request, pgettext(_CTX, "Təşkilat konteksti tapılmadı."))
            return redirect(next_url)
        try:
            reject_null_characters(request.POST)
            next_url = _handle_save(request, organization, next_url)
        except (ExamScoreEntryError, PermissionDenied) as exc:
            messages.error(request, str(exc) or pgettext(_CTX, "Bu əməliyyat üçün icazəniz yoxdur."))
        except ValidationError as exc:
            messages.error(request, " ".join(exc.messages))
        return redirect(next_url)

    response = _render_profile_section(request, SECTION)
    # QA 2026-12-19 (J/B4): «Geri» düyməsi yazıdan ƏVVƏLKİ siyahını brauzer keşindən göstərirdi (boş xana, «0 bal»).
    add_never_cache_headers(response)
    return response


def reject_null_characters(post):
    """NUL simvollu mətn PostgreSQL-də 500 verirdi (QA 2026-12-20) — Django-nun öz (tərcüməli) mesajı ilə rədd."""
    validate = ProhibitNullCharactersValidator()
    for key, values in post.lists():
        for value in (key, *values):
            validate(value)


def _offering_or_error(request, organization, offering_id=None):
    offering_id = (offering_id if offering_id is not None else request.POST.get("offering_id") or "").strip()
    try:
        UUID(offering_id)
    except (ValueError, TypeError, AttributeError):
        raise ExamScoreEntryError(pgettext(_CTX, "Fənn açılışı tapılmadı.")) from None
    offering = (
        CourseOffering.objects.filter(organization=organization, pk=offering_id)
        .select_related("subject", "period", "group", "instructor")
        .first()
        if offering_id
        else None
    )
    if offering is None:
        raise ExamScoreEntryError(pgettext(_CTX, "Fənn açılışı tapılmadı."))
    if not offering.is_active:  # 2026-12-02: ləğv olunmuş təkrar jurnala İM balı düşməsin
        raise ExamScoreEntryError(service.exam_score_assessment.inactive_offering_message())
    return offering


#: Tələbə sətrinin bal xanaları (``<prefiks><qeydiyyat>``) — yazıdan sonra qaralamanın hansı sətirləri silinsin.
_CELL_PREFIXES = ("score__", "q__", "appeal__", "retake__", "retake_appeal__")


def _posted_rows(post, *, filled) -> set:
    """Formadakı qeydiyyatlar; ``filled`` — yalnız xanalarından biri dolu olanlar."""
    return {
        key.split("__")[1]
        for key, value in post.items()
        if key.startswith(_CELL_PREFIXES) and (not filled or str(value).strip())
    }


def _collect_rows(request):
    """POST açarlarından sətir siyahısı: ``score__<enr>`` + eyni sonluqlu köməkçilər.

    2026-09-12: səbəb/qeyd artıq BİR DƏFƏ (dialoqda, ``reason`` / ``note``)
    verilir və hər dəyişən sətrə tətbiq olunur; köhnə sətir-səviyyə
    ``reason__<enr>`` / ``note__<enr>`` / ``evidence__<enr>`` sahələri də
    oxunur (üstünlük sətir-səviyyəyə).
    """
    batch_reason = (request.POST.get("reason") or "").strip()
    batch_note = (request.POST.get("note") or "").strip()
    batch_kind = (request.POST.get("kind") or "").strip()
    question_count = service.exam_score_questions.QUESTION_COUNT_MAX
    rows = []
    for key, raw in request.POST.items():
        if not key.startswith("score__"):
            continue
        enrollment_id = key[len("score__") :]
        rows.append(
            {
                "enrollment_id": enrollment_id,
                "score": raw,
                "question_scores": _question_fields(request, enrollment_id, question_count),
                "kind": batch_kind,
                "orig": exam_score_stale.orig_from_post(request.POST, key),  # köhnə səhifə qoruyucusu
                "orig_questions": exam_score_stale.orig_from_post(request.POST, f"q__{enrollment_id}"),
                "reason": (request.POST.get(f"reason__{enrollment_id}") or "").strip() or batch_reason,
                "note": (request.POST.get(f"note__{enrollment_id}") or "").strip() or batch_note,
                "evidence": request.FILES.get(f"evidence__{enrollment_id}"),
            }
        )
    # 2026-11-17 (sahib): «Apellyasiya balı» xanası — ``appeal__<enr>``; apellyasiya balı əsas götürülür.
    rows.extend(service.exam_score_appeal.appeal_rows(request.POST, reason=batch_reason, note=batch_note))
    return rows


def _question_fields(request, enrollment_id, question_count):
    """``q__<enr>__1..n`` sahələri → xam siyahı (sonuncu dolu sahəyə qədər); heç biri yoxdursa ``None``.

    Sual sayından artıq (JS-in söndürdüyü) sahələr brauzerdən gəlmir; gəlsə
    belə servis vərəqin ``question_count``-u ilə rədd edir (fail-closed).
    """
    values = [request.POST.get(f"q__{enrollment_id}__{index}") for index in range(1, question_count + 1)]
    if all(value is None for value in values):
        return None
    while values and (values[-1] is None or not str(values[-1]).strip()):
        values.pop()
    return [value if value is not None else "" for value in values]


def _handle_save(request, organization, next_url):
    """Toplu yadda saxlama — partiya yaradılır, sətirlər servis qatında bir-bir yazılır."""
    action = (request.POST.get("action") or "").strip()
    if action not in ("save_scores", EXEMPT_ACTION, *CONCESSION_ACTIONS):
        raise ExamScoreEntryError(pgettext(_CTX, "Naməlum əməliyyat."))

    offering = _offering_or_error(request, organization)
    # Unit-scoped aktor (dekan/kafedra müdiri `exam.*` ilə) yalnız öz alt-ağacına
    # yaza bilər — servis qatında fail-closed yoxlanır.
    if not _is_superadmin_user(request.user):
        service.assert_offering_in_actor_scope(request.user, organization, offering)
    if action == EXEMPT_ACTION:  # 2026-12-08: fəndən azad olunanların yekun balı (100 üzərindən)
        from .exam_score_exempt import save_exempt

        return save_exempt(request, offering, next_url)
    if action in CONCESSION_ACTIONS:  # 2026-12-08: güzəşt (midterm / final) — ver / ləğv et
        from .exam_score_concession import handle_concession

        return handle_concession(request, offering, next_url, action=action)

    # 2026-09-26: bitmiş dövr kilidi — partiya (və skan faylı) yaranmazdan ƏVVƏL
    # yoxlanır; servis (`save_roster_scores`) eyni qapını yenidən tətbiq edir.
    correction_mode = _past_period_precheck(request, organization, offering)
    metadata = sheets_service.sheet_metadata_from_post(request.POST, request.FILES, offering=offering)
    rows = _collect_rows(request)
    with transaction.atomic():
        sheet = sheets_service.create_sheet(
            offering=offering,
            by_user=request.user,
            source=ExamScoreSheetSource.MANUAL,
            request=request,
            **metadata,
        )
        result = service.save_roster_scores(
            offering=offering,
            rows=rows,
            by_user=request.user,
            request=request,
            sheet=sheet,
            correction_mode=correction_mode,
        )
        refused = dict(result["failed_by_enrollment"])  # imtahan / apellyasiya xanalarının öz mesajlı rəddi
        from .exam_score_retake import save_retake_cells  # 2026-12-09: «Təkrar imtahan (25%)» + apellyasiyası

        result = save_retake_cells(
            request, offering, result, sheet=sheet, correction_mode=correction_mode, assessment=metadata["assessment"]
        )
        sheet = sheets_service.finalize_sheet(sheet, result, by_user=request.user, request=request)
    # 2026-12-12 (sahib: «100 % əmin olaq ki, bal bazaya yazılıb»): göndərilən = bazadakı? Yoxdursa — zolaq.
    unsaved = _verify_saved(request, offering, metadata["assessment"], rows, refused, sheet, result)

    if not result["errors"] and not unsaved:  # 2026-10-25: hər şey yazıldı — qaralama artıq lazım deyil
        from .exam_score_draft import clear_draft

        clear_draft(
            organization_id=offering.organization_id,
            user_id=request.user.pk,
            offering_id=offering.pk,
            assessment=metadata["assessment"],
            posted=_posted_rows(request.POST, filled=False),
            touched=_posted_rows(request.POST, filled=True),
        )
    if result["written"]:
        messages.success(request, _written_message(result["written"], result["skipped"]))
    elif not result["errors"] and not _success_pending(request):
        # L3 (QA 2026-12-19): cavabı itmiş yazının təkrarı — «N bal yazıldı» hələ göstərilməyibsə ziddiyyətli
        # «Dəyişiklik yoxdur» əlavə olunmur (ikisi bir səhifədə çaşdırırdı).
        messages.info(request, pgettext(_CTX, "Dəyişiklik yoxdur — heç bir bal yenilənmədi."))
    for student_name, problem in result["errors"]:
        messages.error(request, f"{student_name}: {problem}")

    # `next` onsuz da açılışı daşıyırsa parametr təkrarlanmasın (URL təmizliyi).
    return _append_query_params(
        next_url,
        ese_offering="" if f"ese_offering={offering.pk}" in next_url else str(offering.pk),
        # 2026-10-25: səhifə yazılan imtahanda (midterm / final) qalsın.
        ese_assessment="" if "ese_assessment=" in next_url else metadata["assessment"],
        ese_saved="1" if result["written"] else "",
    )


def _verify_saved(request, offering, assessment, rows, refused, sheet, result) -> list:
    """Yazıdan sonra bazadan yoxlama (``registrar.exam_score_verify``) — nəticə növbəti render üçün sessiyada."""
    from apps.registrar.public import exam_score_verify

    from . import exam_score_verify as verify_store

    try:
        unsaved = exam_score_verify.unsaved_rows(
            offering=offering, assessment=assessment, rows=rows, refused=refused, sheet=sheet
        )
    except Exception:  # noqa: BLE001 — yoxlamanın öz xətası yazılmış balı 500 ilə «itmiş» göstərməməlidir
        logger.exception("exam_score_entry: save verification failed (offering=%s)", offering.pk)
        unsaved = []
    if unsaved:
        logger.warning(
            "exam_score_entry: %d row(s) not in the database after save (offering=%s, assessment=%s)",
            len(unsaved),
            offering.pk,
            assessment,
        )
    verify_store.remember(
        request,
        offering_id=offering.pk,
        assessment=assessment,
        unsaved=unsaved,
        refused=result["failed_by_enrollment"],
        problems=_refused_problems(rows, result, request.POST, refused),
    )
    return unsaved


def _refused_problems(rows, result, post, refused) -> list:
    """Rədd olunan sətirlər: ad + yazılan bal + səbəb (QA 2026-12-19 E/B3 — toast 3 s-də itirdi, bal izsiz qalırdı)."""
    from apps.registrar.public import exam_score_labels

    typed = {}
    for row in rows:
        key = str(row.get("enrollment_id") or "")
        if key and str(row.get("score") or "").strip() and (key not in typed or not row.get("appeal_cell")):
            typed[key] = str(row.get("score")).strip()
    failed = result.get("failed_by_enrollment") or {}
    for key in failed:
        if (
            key not in refused
        ):  # rədd 25 % xanasındandır — imtahan balı yox, həmin xananın dəyəri göstərilir (2026-12-26)
            cells = (post.get(f"{prefix}{key}") for prefix in ("retake__", "retake_appeal__"))
            typed[key] = " / ".join(text for text in (str(raw or "").strip() for raw in cells) if text)
    if failed:
        return [
            {"name": exam_score_labels.inactive_label(key), "value": typed.get(str(key), ""), "message": message}
            for key, message in failed.items()
        ]
    return [{"name": name, "value": "", "message": message} for name, message in result.get("errors") or []]


def _past_period_precheck(request, organization, offering) -> bool:
    """Bitmiş dövr qaydası — partiya yaranmazdan ƏVVƏL.

    İcazəsiz aktorun ``correction_mode``-u ``PermissionDenied``; hər yazının
    təqdimatlı olduğu halda (düzəliş rejimi və ya 60 gündən köhnə dövr) səbəb +
    qeyd + skan ƏVVƏLCƏDƏN tələb olunur (yarımçıq partiya yaranmasın). Yazılmış
    balın rejimsiz dəyişdirilməsi sətir-sətir servisdə rədd olunur. Nəticə —
    servisə ötürülən ``correction_mode`` bayrağı; cari dövrdə əlavə sorğu yoxdur.
    """
    lock = service.exam_score_period_lock
    correction_mode = lock.correction_mode_requested(request.POST)
    policy = lock.write_policy(
        user=request.user, organization=organization, offering=offering, correction_mode=correction_mode
    )
    evidence = lock.submission_evidence(request.FILES)
    if policy.every_write_needs_submission and (evidence or not superadmin_waiver.waives(request.user)):
        lock.require_submission(  # superadmin sənədsiz keçir (sahib 2026-10-27)
            reason=(request.POST.get("reason") or "").strip(),
            note=(request.POST.get("note") or "").strip(),
            evidence=evidence,
        )
    return correction_mode


def _success_pending(request) -> bool:
    """Sessiyada hələ GÖSTƏRİLMƏMİŞ «… bal yazıldı» mesajı varmı (mesajlar istehlak olunmur)."""
    storage = messages.get_messages(request)
    head = pgettext(_CTX, "bal yazıldı")
    pending = any(message.level == messages.SUCCESS and head in str(message.message) for message in storage)
    storage.used = False  # iterasiya mesajları «göstərilib» saymasın
    return pending


def _written_message(written, skipped):
    """Nəticə mesajı — msgid-lərdə `%` yoxdur (i18n qapısı tələbi)."""
    head = pgettext(_CTX, "bal yazıldı")
    tail = pgettext(_CTX, "sətir dəyişmədi")
    if not skipped:
        return f"{written} {head}."
    return f"{written} {head} · {skipped} {tail}."


__all__ = ["exam_score_entry", "ExamScoreEntryError", "_can_manage", "_resolve_target_org", "_offering_or_error"]

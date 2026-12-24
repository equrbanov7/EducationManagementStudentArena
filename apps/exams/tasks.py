"""
Celery tasks for the exams app.

Currently hosts the supervision resume-window sweep: any attempt that a teacher
(or an automatic recovery flow) put back into the ``resumed`` state, but where
the student never actually returned within the per-exam resume window, is
auto-finished by the backend so it does not linger in the supervision monitor.
"""

from __future__ import annotations

import logging
from contextlib import contextmanager

from celery import shared_task

logger = logging.getLogger(__name__)


@contextmanager
def _worker_bypass_scope():
    """Celery sweep addımı: öz tranzaksiyası (flaq açıqdırsa) + RLS bypass (EX28-05)."""
    from core.rls import bypass_rls
    from core.rls_pooling import rls_worker_atomic

    with rls_worker_atomic(), bypass_rls():
        yield


_RLS_GUCS = ("app.current_org_id", "app.current_user_id", "app.bypass_rls")


def _snapshot_rls_gucs():
    """Eager rejimdə (testlər/lokal) task çağıranın bağlantısında işləyir — konteksti saxla."""
    from django.db import connection

    if connection.vendor != "postgresql":
        return None
    with connection.cursor() as cursor:
        cursor.execute("SELECT " + ", ".join("current_setting(%s, true)" for _ in _RLS_GUCS), list(_RLS_GUCS))
        return cursor.fetchone()


def _restore_rls_gucs(values):
    from django.db import connection

    if values is None or connection.vendor != "postgresql":
        return
    with connection.cursor() as cursor:
        cursor.execute(
            "SELECT " + ", ".join("set_config(%s, %s, false)" for _ in _RLS_GUCS),
            [item for pair in zip(_RLS_GUCS, [value or "" for value in values]) for item in pair],
        )


def _organization_tenant_scope(organization_id):
    """Hər DB hissəsi: öz tranzaksiyası + imtahanın TƏŞKİLATI (bypass YOX — timetable pattern-i)."""
    from django.db import transaction

    from core.rls import set_rls_bypass, set_rls_tenant
    from core.rls_pooling import rls_worker_atomic

    @contextmanager
    def scope():
        with rls_worker_atomic(), transaction.atomic():
            set_rls_bypass(False)
            set_rls_tenant(organization_id)
            yield

    return scope


@shared_task(name="exams.hash_pending_student_pins", time_limit=900, soft_time_limit=840)
def hash_pending_student_pins(exam_id, organization_id):
    """Tutum testi 2026-10-06: fərdi PIN-lərin PBKDF2 hash-i request-dən kənarda (``heavy`` növbə).

    Provizion sətri şifrəli nüsxə ilə dərhal yaradır; bu task hash-ləri hissə-hissə
    yazır (idempotent, ``SKIP LOCKED`` — paralel task-lar işi bölüşür). RLS: hər
    hissə imtahanın təşkilatına bağlanır — yanlış ``organization_id`` heç bir
    sətir görmür. Qaytarır: hash yazılan sətir sayı.
    """
    from apps.exams.services.student_pin_hashing import hash_pending_student_pins as _run

    previous = _snapshot_rls_gucs()
    try:
        hashed = _run(exam_id, scope=_organization_tenant_scope(organization_id))
    finally:
        try:
            _restore_rls_gucs(previous)
        except Exception:  # pragma: no cover — bağlantı artıq bağlana bilər
            logger.warning("hash_pending_student_pins: RLS konteksti bərpa olunmadı", exc_info=True)
    if hashed:
        logger.info("hash_pending_student_pins: exam=%s, %d PIN hash-i yazıldı", exam_id, hashed)
    return hashed


@shared_task(name="exams.resync_exam_journal", time_limit=900, soft_time_limit=840)
def resync_exam_journal(exam_id, by_user_id=None, change_log_id=None, relink=True, previous=None):
    """Midterm (2026-12-24: və fənni dəyişən final) cəhdlərinin jurnala yenidən yazılması request-dən kənarda (sahib 2026-10-27).

    İmtahanın fənni / bağlı jurnalları dəyişəndə (sehrbazın «Saxla»sı) və ya nəticə açılanda bütün rəsmi
    cəhdlər yenidən yazılır — cəhd başına ~30 sorğu. Hər addım öz qısa ``rls_worker_atomic() + bypass_rls()``
    scope-unda (cəhdin bitməsi sweep-i kimi — jurnal yazısı eyni yoldur); kilidlər bütün imtahan boyu saxlanılmır.
    """
    from apps.exams.services.exam_journal_link import run_resync

    return run_resync(
        exam_id,
        by_user_id=by_user_id,
        change_log_id=change_log_id,
        relink=relink,
        previous=previous,
        scope=_worker_bypass_scope,
    )


@shared_task(name="exams.sync_enrolled_student_results", time_limit=900, soft_time_limit=840)
def sync_enrolled_student_results(organization_id, rows):
    """Tələbə jurnala yazılıb — bitmiş imtahan nəticəsi o jurnala da (sahib 2026-11-16, ``enrollment_result_sync``)."""
    from apps.exams.services.enrollment_result_sync import sync_rows

    return dict(sync_rows(organization_id, rows, scope=_worker_bypass_scope))


@shared_task(name="exams.expire_stale_resumed_attempts")
def expire_stale_resumed_attempts():
    """
    Finish supervised attempts whose resume window has elapsed without the
    student returning.  Runs globally across all organizations; tenant
    isolation is preserved because each finished attempt records its incident
    under its own ``exam.organization``.

    Returns the number of attempts that were auto-finished.
    """
    # Imported lazily so the task module stays import-safe even when the app
    # registry is not fully loaded (e.g. during Celery autodiscovery).
    from apps.exams.services.supervision import sweep_expired_resume_windows

    # Global periodic sweep has no org_id argument; it intentionally scans every
    # tenant and each write records the attempt's own organization.
    # Audit 2026-09-28 EX28-05: xarici tranzaksiya yoxdur — hər cəhd öz scope-unda.
    expired = sweep_expired_resume_windows(scope=_worker_bypass_scope)
    if expired:
        logger.info("expire_stale_resumed_attempts: auto-finished %d attempt(s)", expired)
    return expired


@shared_task(name="exams.expire_overdue_attempts")
def expire_overdue_attempts():
    """
    Auto-finish any draft/in_progress attempt whose exam-duration deadline has
    passed.  Runs globally every minute so a timed exam never lingers "in
    progress / pending" after time is up — in the room monitor, the teacher's
    supervision monitor, or anywhere else — even when the student's browser is
    closed (so its client-side auto-submit never fired).  Answers saved up to
    the deadline are preserved and graded.

    Returns the number of attempts that were auto-finished.
    """
    from apps.exams.services.attempts import sweep_overdue_attempts

    # Global periodic sweep has no org_id argument; each finished attempt is
    # written under its own exam.organization, preserving tenant isolation.
    # Audit 2026-09-28 EX28-05: bütün sweep-i BİR `rls_worker_atomic`-ə sarmırıq —
    # `RLS_TRANSACTION_SCOPED` açıq olanda bu, emal olunan bütün cəhdlərin sətir
    # kilidlərini sweep bitənə qədər saxlayırdı. `scope` hər DB addımını (namizəd
    # sorğusu və hər cəhd) ayrıca real tranzaksiyaya + `SET LOCAL` bypass-a salır.
    expired = sweep_overdue_attempts(scope=_worker_bypass_scope)
    if expired:
        logger.info("expire_overdue_attempts: auto-finished %d attempt(s)", expired)
    return expired


@shared_task(name="exams.close_empty_manual_attempts")
def close_empty_manual_attempts():
    """
    Cavabsız bitmiş yazılı / praktiki cəhdləri 0 balla «yoxlanılıb» bağlayır (sahib 2026-12-05) — onlar
    müəllimin «Yoxlama gözləyənlər» siyahısında əbədi qalmasın. Oflayn təhvil pəncərəsi açıq olan cəhd
    gözləyir. Qlobal sweep; hər cəhd öz imtahanının təşkilatına yazılır.
    """
    from apps.exams.services.empty_attempt_review import close_empty_manual_attempts as sweep

    closed = sweep(scope=_worker_bypass_scope)
    if closed:
        logger.info("close_empty_manual_attempts: closed %d attempt(s)", closed)
    return closed


@shared_task(name="exams.reap_stuck_extraction_jobs")
def reap_stuck_extraction_jobs(lease_seconds: int = 1200):
    """EXAM-P1-15: crash-safe lease reaper.

    Bir ``TextExtractionJob`` PENDING→PROCESSING atomik claim edildikdən sonra
    icraçı (worker və ya inline-fallback) crash edərsə, job əbədi PROCESSING-də
    ilişib qalırdı — istifadəçi status poll edir, heç vaxt nəticə gəlmir. Bu
    task ``started_at`` üstündən ``lease_seconds`` (default task time_limit-dən
    böyük) keçmiş PROCESSING job-ları FAILED-ə keçirir ki, istifadəçi xəta
    görüb yenidən cəhd edə bilsin. Global sweep — tenant izolyasiyası bypass ilə.
    """
    from datetime import timedelta

    from django.utils import timezone

    from apps.exams.models import TextExtractionJob
    from core.rls import bypass_rls
    from core.rls_pooling import rls_worker_atomic

    cutoff = timezone.now() - timedelta(seconds=lease_seconds)
    with rls_worker_atomic(), bypass_rls():
        reaped = TextExtractionJob.objects.filter(
            status=TextExtractionJob.STATUS_PROCESSING,
            started_at__lt=cutoff,
        ).update(
            status=TextExtractionJob.STATUS_FAILED,
            error="İcra vaxtı bitdi (lease). Zəhmət olmasa yenidən cəhd edin.",
            finished_at=timezone.now(),
        )
    if reaped:
        logger.warning("reap_stuck_extraction_jobs: %d ilişmiş job FAILED edildi", reaped)
    return reaped


@shared_task(name="exams.purge_expired_import_stashes")
def purge_expired_import_stashes():
    """İstifadə olunmamış visual-import source/manifest bundle-larını sil."""

    from apps.exams.services.import_retention import purge_expired_import_stashes as _purge
    from core.rls import bypass_rls
    from core.rls_pooling import rls_worker_atomic

    with rls_worker_atomic(), bypass_rls():
        purged = _purge()
    if purged:
        logger.info("purge_expired_import_stashes: %d bundle silindi", purged)
    return purged


@shared_task(name="exams.purge_finished_extraction_jobs", ignore_result=True)
def purge_finished_extraction_jobs():
    """Fon işi tutumu 2026-10-07: bitmiş idxal/AI/export işləri (faylları ilə) saxlama müddətindən sonra.

    Hər 1 000-lik hissə öz ``rls_worker_atomic() + bypass_rls()`` scope-unda (bax
    ``apps/exams/services/import_retention.py``).
    """
    from apps.exams.services.import_retention import purge_finished_extraction_jobs as _purge

    purged = _purge(scope=_worker_bypass_scope)
    if purged:
        logger.info("purge_finished_extraction_jobs: %d iş silindi", purged)
    return purged


@shared_task(name="exams.notify_upcoming_final_exams")
def notify_upcoming_final_exams():
    """
    Final oturumu yaxınlaşan tələbələrə xatırlatma bildirişi göndərir
    ("gəl imtahanı ver"). Dublikat ``reminder_stage`` ilə əngəllənir; global
    sweep bütün təşkilatları gəzir, hər bildiriş biletin öz org-u altındadır.

    Qaytarır: göndərilən bildiriş sayı.
    """
    from apps.exams.services.final_center import notify_upcoming_final_exams as _run

    # Fon işi tutumu 2026-10-07: bütün icra BİR tranzaksiyada deyil — namizəd sorğusu və hər
    # 500-lük hissə öz qısa `rls_worker_atomic() + bypass_rls()` scope-unda (bilet kilidləri dərhal buraxılır).
    sent = _run(scope=_worker_bypass_scope)
    if sent:
        logger.info("notify_upcoming_final_exams: sent %d reminder(s)", sent)
    return sent


@shared_task(name="exams.auto_close_daily_room_sessions")
def auto_close_daily_room_sessions():
    """Gün sonu (22:00 Asia/Baku) təhlükəsizlik süpürgəsi: hələ açıq qalmış zal
    oturumlarını avtomatik bağlayır ki, heç bir imtahan gecəyə qalmasın.

    Aktiv oturumlar bitirilir (cavablar qorunur), giriş açıq amma başlamamış
    oturumlar ləğv olunur. Gələcək tarixli oturumlara toxunulmur. Global sweep —
    tenant izolyasiyası bypass altında, hər yazı öz təşkilatını audit-ə yazır.
    """
    from apps.exams.services.final_center import auto_close_stale_room_sessions
    from core.rls import bypass_rls
    from core.rls_pooling import rls_worker_atomic

    with rls_worker_atomic(), bypass_rls():
        result = auto_close_stale_room_sessions()
    if result.get("ended") or result.get("cancelled"):
        logger.info(
            "auto_close_daily_room_sessions: ended=%d cancelled=%d",
            result.get("ended", 0),
            result.get("cancelled", 0),
        )
    return result


@shared_task(
    name="exams.run_text_extraction_job",
    time_limit=900,
    soft_time_limit=840,
)
def run_text_extraction_job(job_id):
    """P3 (2026-07-02): yüklənmiş fayldan mətn çıxarmanı worker-də icra edir.

    OCR-lı PDF-lər dəqiqələr çəkə bilər — sinxron sorğuda parse etmək əvəzinə
    view job yaradıb bu task-ı növbəyə qoyur, frontend statusu poll edir.
    Fayl nəticə yazılan kimi silinir (müvəqqəti saxlama).
    """
    from django.utils import timezone

    from apps.exams.models import TextExtractionJob
    from apps.exams.services.parsing import extract_text_from_upload
    from core.rls import bypass_rls
    from core.rls_pooling import rls_worker_atomic

    # Sistem worker-i yalnız PK alır — istənilən tenantın job-unu bypass ilə
    # oxumalıdır (warm_session_settings_cache pattern-i).
    with rls_worker_atomic(), bypass_rls():
        # ATOMİK CLAIM (CAS): yalnız PENDING→PROCESSING keçidini qazanan icra
        # edir — worker + inline-fallback paralel işləməsin (Codex finding:
        # broker sağ / worker ölü ssenarisi üçün pickup-watchdog fallback-i).
        claimed = TextExtractionJob.objects.filter(pk=job_id, status=TextExtractionJob.STATUS_PENDING).update(
            status=TextExtractionJob.STATUS_PROCESSING, started_at=timezone.now()
        )
        try:
            job = TextExtractionJob.objects.get(pk=job_id)
        except TextExtractionJob.DoesNotExist:
            logger.warning("run_text_extraction_job: job %s tapılmadı", job_id)
            return "missing"
        if not claimed:
            # Başqa icraçı artıq götürüb (və ya bitirib) — toxunma.
            return job.status

    meta = {}
    try:
        import os as _os

        from django.core.files.base import File

        # Workbench üçün PDF və standalone şəkillər visual-first idxal olunur:
        # canonical manifest həm preview mətnini, həm son render-i verir. Bu
        # branch-də generic extraction-u əvvəlcədən işlətmirik: böyük/OCR PDF
        # iki dəfə parse olunmur.
        visual_name = (job.source_name or "").lower()
        # 2026-09-14: .docx də bura düşür — şəkillər/OMML `import_media_docx` ilə bağlanır.
        visual_import = (job.payload or {}).get("stash_math") and visual_name.endswith(
            (".pdf", ".png", ".jpg", ".jpeg", ".docx")
        )
        if visual_import:
            from apps.exams.services.visual_import_upload import try_visual_import

            with job.file.open("rb") as fh:
                wrapped = File(fh, name=job.source_name)
                visual = try_visual_import(
                    wrapped,
                    owner_id=job.user_id,
                    organization_id=job.organization_id,
                )
            if visual is not None:
                text_value, token = visual
                status, error_value = TextExtractionJob.STATUS_SUCCESS, ""
                meta["math_token"] = token
            else:
                # Vizual layout çıxmadı (məs. bank PDF-ində sual nömrələri
                # ardıcıl deyil) — idxalı dayandırmırıq, adi mətnlə davam edir.
                # Media bağlanmır, mətn isə tam işlək qalır.
                logger.info("run_text_extraction_job: job %s vizual deyil, mətn çıxarışına keçildi", job_id)
                with job.file.open("rb") as fh:
                    wrapped = File(fh, name=job.source_name or _os.path.basename(job.file.name))
                    text_value = extract_text_from_upload(wrapped)
                status, error_value = TextExtractionJob.STATUS_SUCCESS, ""
                meta["visual_import_skipped"] = True
        else:
            with job.file.open("rb") as fh:
                # FieldFile adını dəyişmədən orijinal uzantını wrapper-də saxla.
                wrapped = File(fh, name=job.source_name or _os.path.basename(job.file.name))
                text_value = extract_text_from_upload(wrapped)
            status, error_value = TextExtractionJob.STATUS_SUCCESS, ""
    except ValueError as exc:
        # extract_text_from_upload-un lokalizə olunmuş, istifadəçiyə uyğun xətaları.
        logger.info("run_text_extraction_job: job %s istifadəçi xətası: %s", job_id, exc)
        status, text_value, error_value = TextExtractionJob.STATUS_FAILED, "", str(exc)
    except Exception:
        # Texniki xəta (yol/kod/infra) — istifadəçi RAW mesajı görməməlidir.
        logger.exception("run_text_extraction_job: job %s texniki xəta", job_id)
        from django.utils.translation import pgettext

        status, text_value = TextExtractionJob.STATUS_FAILED, ""
        error_value = pgettext(
            "exams.task.extract.error",
            "Fayl emal edilərkən texniki xəta baş verdi. Yenidən cəhd edin — problem davam edərsə inzibatçıya bildirin.",
        )

    with rls_worker_atomic(), bypass_rls():
        job.refresh_from_db()
        job.status = status
        job.text = text_value
        job.error = error_value
        job.result_meta = meta
        job.finished_at = timezone.now()
        job.save(update_fields=["status", "text", "error", "result_meta", "finished_at"])
        try:
            job.file.delete(save=True)
        except Exception:
            logger.warning("run_text_extraction_job: job %s faylı silinmədi", job_id)

    return status


@shared_task(
    name="exams.run_ai_generation_job",
    time_limit=900,
    soft_time_limit=840,
)
def run_ai_generation_job(job_id):
    """P4 (2026-07-02): AI sual generasiyasını worker-də icra edir.

    Gemini çağırışı (10-60s) + opsional fayl-çıxarma sinxron sorğunu tuturdu.
    View validasiya/icazə yoxlayıb job yaradır; nəticə mətn `text`-də,
    metadata (question_count/remaining/limit/ok) `result_meta`-da saxlanır.

    QEYD: generator view fasadından həll olunur — testlər
    `apps.exams.views.teacher.question_bank.generate_question_bank_text`-i
    patch edir (mövcud konvensiya) və eager rejimdə də təsirli olmalıdır.
    """
    from django.utils import timezone

    from apps.exams.models import TextExtractionJob
    from core.rls import bypass_rls
    from core.rls_pooling import rls_worker_atomic

    with rls_worker_atomic(), bypass_rls():
        # ATOMİK CLAIM (CAS): yalnız PENDING→PROCESSING keçidini qazanan icra
        # edir — worker + inline-fallback paralel işləməsin (Codex finding:
        # broker sağ / worker ölü ssenarisi üçün pickup-watchdog fallback-i).
        claimed = TextExtractionJob.objects.filter(pk=job_id, status=TextExtractionJob.STATUS_PENDING).update(
            status=TextExtractionJob.STATUS_PROCESSING, started_at=timezone.now()
        )
        try:
            job = TextExtractionJob.objects.get(pk=job_id)
        except TextExtractionJob.DoesNotExist:
            logger.warning("run_ai_generation_job: job %s tapılmadı", job_id)
            return "missing"
        if not claimed:
            # Başqa icraçı artıq götürüb (və ya bitirib) — toxunma.
            return job.status

    payload = dict(job.payload or {})
    status = TextExtractionJob.STATUS_SUCCESS
    text_value, error_value, meta = "", "", {}

    # 1) Fayl varsa əvvəl mətn çıxar (extract job-u ilə eyni qayda).
    if job.file:
        try:
            import os as _os

            from django.core.files.base import File

            from apps.exams.services.parsing import extract_text_from_upload

            with job.file.open("rb") as fh:
                wrapped = File(fh, name=job.source_name or _os.path.basename(job.file.name))
                extracted = extract_text_from_upload(wrapped)
            existing = (payload.get("source_text") or "").strip()
            payload["source_text"] = "\n\n".join(part for part in [existing, extracted] if part.strip())
        except ValueError as exc:
            status = TextExtractionJob.STATUS_FAILED
            error_value = str(exc)
        except Exception:
            logger.exception("run_ai_generation_job: job %s fayl-çıxarma texniki xətası", job_id)
            from django.utils.translation import pgettext

            status = TextExtractionJob.STATUS_FAILED
            error_value = pgettext(
                "exams.task.extract.error",
                "Fayl emal edilərkən texniki xəta baş verdi. Yenidən cəhd edin — problem davam edərsə inzibatçıya bildirin.",
            )

    # 2) Generasiya (fasad-rezolyusiya — patch nöqtəsi sabit qalsın).
    if status == TextExtractionJob.STATUS_SUCCESS:
        try:
            from apps.exams.views.teacher import question_bank as _qb_facade

            result = _qb_facade.generate_question_bank_text(**payload)
        except Exception:
            logger.exception("run_ai_generation_job: servis xətası (job %s)", job_id)
            status = TextExtractionJob.STATUS_FAILED
            meta = {"service_exception": True}
        else:
            meta = {k: v for k, v in result.items() if k != "text"}
            if result.get("ok"):
                text_value = result.get("text") or ""
            else:
                status = TextExtractionJob.STATUS_FAILED
                error_value = result.get("error") or ""

    with rls_worker_atomic(), bypass_rls():
        job.refresh_from_db()
        job.status = status
        job.text = text_value
        job.error = error_value
        job.result_meta = meta
        job.finished_at = timezone.now()
        job.save(update_fields=["status", "text", "error", "result_meta", "finished_at"])
        if job.file:
            try:
                job.file.delete(save=True)
            except Exception:
                logger.warning("run_ai_generation_job: job %s faylı silinmədi", job_id)

    return status


@shared_task(
    name="exams.run_export_job",
    time_limit=900,
    soft_time_limit=840,
)
def run_export_job(job_id):
    """C2 (2026-07-03): böyük fayl exportlarını (xlsx/docx) worker-də qurur.

    Nəticə `result_file`-a yazılır; frontend status-poll edib download
    endpointindən götürür. Builder-lər: apps/exams/export_registry.py.
    """
    from django.core.files.base import ContentFile
    from django.utils import timezone

    from apps.exams.export_registry import run_export
    from apps.exams.models import TextExtractionJob
    from core.db_timeouts import long_statement
    from core.rls import bypass_rls
    from core.rls_pooling import rls_worker_atomic

    with rls_worker_atomic(), bypass_rls():
        # ATOMİK CLAIM (CAS): yalnız PENDING→PROCESSING keçidini qazanan icra
        # edir — worker + inline-fallback paralel işləməsin (Codex finding:
        # broker sağ / worker ölü ssenarisi üçün pickup-watchdog fallback-i).
        claimed = TextExtractionJob.objects.filter(pk=job_id, status=TextExtractionJob.STATUS_PENDING).update(
            status=TextExtractionJob.STATUS_PROCESSING, started_at=timezone.now()
        )
        try:
            job = TextExtractionJob.objects.select_related("organization", "user").get(pk=job_id)
        except TextExtractionJob.DoesNotExist:
            logger.warning("run_export_job: job %s tapılmadı", job_id)
            return "missing"
        if not claimed:
            # Başqa icraçı artıq götürüb (və ya bitirib) — toxunma.
            return job.status

        payload = dict(job.payload or {})
        try:
            # Audit 2026-09-28 DB-02: tətbiq rolunun 60 s statement_timeout-u
            # böyük export-u kəsməsin — limit yalnız bu blok üçün task-ın
            # soft_time_limit-inə qədər genişlənir.
            with long_statement(840):
                filename, content_type, data = run_export(
                    payload.get("export", ""),
                    user=job.user,
                    organization=job.organization,
                    params=payload.get("params") or {},
                )
        except ValueError as exc:
            job.status = TextExtractionJob.STATUS_FAILED
            job.error = str(exc)
            job.finished_at = timezone.now()
            job.save(update_fields=["status", "error", "finished_at"])
            return job.status
        except Exception:
            logger.exception("run_export_job: builder xətası (job %s)", job_id)
            job.status = TextExtractionJob.STATUS_FAILED
            job.result_meta = {"service_exception": True}
            job.finished_at = timezone.now()
            job.save(update_fields=["status", "result_meta", "finished_at"])
            return job.status

        job.result_file.save(filename, ContentFile(data), save=False)
        job.status = TextExtractionJob.STATUS_SUCCESS
        job.result_meta = {"filename": filename, "content_type": content_type}
        job.finished_at = timezone.now()
        job.save(update_fields=["result_file", "status", "result_meta", "finished_at"])
        return job.status


@shared_task(name="exams.warm_final_results", ignore_result=True, soft_time_limit=600, time_limit=660)
def warm_final_results(scope: str = "recent") -> str:
    """«Yekun nəticələr» dəstləri: ``recent`` — cari / əvvəlki / illik ÜMG semestrləri, ``all`` — gecə hamısı."""
    from apps.exams.services.final_results_warm import warm_periods

    with _worker_bypass_scope():
        return "; ".join(warm_periods(scope))


@shared_task(name="exams.rebuild_final_results", ignore_result=True, soft_time_limit=600, time_limit=660)
def rebuild_final_results(organization_id: str, period_id: str) -> str:
    """Köhnəlmiş «Yekun nəticələr» dəstini arxa planda yenidən qurur (2026-12-09, ``schedule_rebuild``)."""
    from apps.exams.services.final_results_warm import rebuild_period

    with _worker_bypass_scope():
        return rebuild_period(organization_id, period_id)

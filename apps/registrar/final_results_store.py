"""«Yekun imtahan nəticələri» — dəstin saxlanması və YERİNDƏ yenilənməsi (2026-12-09, sahib: «30 san çox yavaşdır,
heç vaxt 2–3 saniyədən çox çəkməsin»).

Ölçmə (36 000 yazılışlıq sintetik semestr, ``apps/exams/tests/_final_results_bulk.py``): tam qurulma saniyələr çəkir
(prod-da ~30 san) və əvvəl HƏR bal yazısından sonra (versiya dəyişirdi) və hər 30 dəqiqədən bir istifadəçinin
sorğusunun içində təkrarlanırdı. İndi sorğu HEÇ VAXT tam qurulmanı gözləmir:

* **yerində yeniləmə (yamaq)** — bal yazısı (yekun bal, bal sətri — apellyasiya / güzəşt, 25 % təkrar imtahan,
  komponent / kollokvium balı, jurnal işarəsi, sərbəst iş, qayıb saatı) commit-dən sonra yalnız AÇILIŞI «çirkli»
  qeyd edir (:func:`touch_enrollments` / :func:`touch_offerings`; siqnallar + toplu yazı yollarında açıq çağırış).
  Növbəti oxu yalnız o açılışların sətirlərini (``build_dataset(offering_ids=…)`` — eyni riyaziyyat, eyni kod)
  yenidən hesablayıb dəstə calayır və Redis-ə yazır (bir açılış ~0,1 san). Dəst ``applied`` lövhəsində hansı
  qeydləri əks etdirdiyini saxlayır — paralel tam qurulma / yamaq yarışında heç bir yazı itmir (lövhədə olmayan qeyd
  növbəti oxuda yenidən calanır);
* **tam qurulma yalnız arxa planda** — dəst köhnələndə (``CACHE_TTL``), tam etibarsızlaşdırmada (versiya) və ya
  çirkli açılış çox olanda (``PATCH_LIMIT``) ekran əlindəki dəsti dərhal göstərir, qurulma ``heavy`` növbəsinə
  verilir (``on_rebuild``). Dəst ümumiyyətlə yoxdursa (heç açılmamış semestr) ekran uç ``missing="schedule"`` ilə
  dərhal «hazırlanır» cavabı alır; beat (``exams.warm_final_results``) cari / əvvəlki semestri və tədris ilinin
  bütün semestrlərini (illik ÜMG) isti saxlayır, gecə isə bütün semestrləri yenidən qurur;
* **saxlama** — Redis prod-da AOF + ``noeviction``-dır (``docker-compose.prod.yml``), ona görə dəst ``KEEP_TTL``
  ərzində saxlanır (gecə qurulması onu yeniləyir) — ayrıca denormal cədvəl / miqrasiya lazım olmadı.
"""

from __future__ import annotations

import logging
import time
from collections import defaultdict
from contextlib import contextmanager
from operator import itemgetter

from django.core.cache import cache
from django.db import connection, transaction

from . import final_results_cache

logger = logging.getLogger(__name__)

#: Dəstin saxlanma müddəti (gecə qurulması yeniləyir; ``CACHE_TTL``-dən sonra köhnəlmiş sayılır, amma göstərilir).
KEEP_TTL = 8 * 24 * 3600
#: Bir oxuda yerində yenilənən açılış sayı — çoxdursa (toplu idxal) arxa planda tam qurulma.
PATCH_LIMIT = 60
#: Dəst yoxdursa bu qədər yazılışlı semestr sorğunun özündə qurulur (< 1 san); böyüyü arxa plana verilir.
INLINE_BUILD_LIMIT = 2000
PATCH_LOCK_TTL = 60
_MUTEX_WAIT = 2.0


def _fr():
    from . import final_results

    return final_results


def _call(callback, organization, period) -> None:
    if callback is None:
        return
    try:
        callback(organization, period)
    except Exception:  # növbə əlçatmazdır — ekran köhnə dəstlə qalır, beat sonra qurur
        logger.exception("final_results rebuild scheduling failed period=%s", getattr(period, "pk", period))


# ── Çirkli açılışlar ────────────────────────────────────────────────────────


def dirty_key(key: str) -> str:
    return f"{key}:dirty"


@contextmanager
def _mutex(key: str):
    """Çirkli lövhənin oxu-dəyiş-yaz addımı üçün qısa kilid (Redis ``add``) — gözləmə ``_MUTEX_WAIT``-dən çox deyil."""
    lock = f"{dirty_key(key)}:mutex"
    deadline = time.monotonic() + _MUTEX_WAIT
    got = cache.add(lock, 1, 5)
    while not got and time.monotonic() < deadline:
        time.sleep(0.01)
        got = cache.add(lock, 1, 5)
    try:
        yield
    finally:
        if got:
            cache.delete(lock)


def mark(key: str, offering_ids) -> None:
    """Açılışları çirkli qeyd et — ``{açılış: qeyd anı}`` (yenidən qeyd anı dəyişdirir: yarışda itməsin)."""
    now = time.time()
    with _mutex(key):
        board = cache.get(dirty_key(key)) or {}
        for offering_id in offering_ids:
            board[str(offering_id)] = now
        cache.set(dirty_key(key), board, KEEP_TTL)


def dirty(key: str) -> dict:
    return dict(cache.get(dirty_key(key)) or {})


def prune(key: str, snapshot: dict) -> None:
    """Tam qurulmanın əks etdirdiyi qeydləri sil — yalnız arada YENİDƏN qeyd olunmayanları."""
    if not snapshot:
        return
    with _mutex(key):
        board = cache.get(dirty_key(key)) or {}
        for offering_id, marked_at in snapshot.items():
            if board.get(offering_id) == marked_at:
                board.pop(offering_id)
        if board:
            cache.set(dirty_key(key), board, KEEP_TTL)
        else:
            cache.delete(dirty_key(key))


def pending(data, board: dict) -> dict:
    """Dəstin hələ əks etdirmədiyi qeydlər."""
    applied = data.get("applied") or {}
    return {offering_id: marked_at for offering_id, marked_at in board.items() if applied.get(offering_id) != marked_at}


# ── Yazı qarmaqları ─────────────────────────────────────────────────────────


def touch_enrollments(enrollment_ids) -> None:
    """Bu yazılışların açılışlarını commit-dən sonra çirkli qeyd et (bir tranzaksiyada bir sorğu)."""
    _queue("enrollment", enrollment_ids)


def touch_offerings(offering_ids) -> None:
    _queue("offering", offering_ids)


def touch_students(student_ids) -> None:
    """Tələbənin akademik qeydi dəyişdi (hədd, idmançı istisnası, forma) — bütün yazılışlarının açılışları."""
    _queue("student", student_ids)


def _queue(kind: str, ids) -> None:
    """Id-ləri bağlantının ortaq buferinə yaz və commit-ə flush bağla: commit-də İLK flush bütün buferi bir sorğu ilə
    həll edir, qalanları boş keçir. Geri qaytarılan (rollback) yazının id-si buferdə qala bilər — nəticəsi yalnız
    artıq bir açılışın yenidən hesablanmasıdır (zərərsiz), yazı itmir."""
    ids = {str(value) for value in ids if value}
    if not ids:
        return
    buffer = getattr(connection, "_finres_touch", None)
    if buffer is None:
        buffer = connection._finres_touch = {"enrollment": set(), "offering": set(), "student": set()}
    buffer[kind] |= ids
    transaction.on_commit(_flush)


def _flush() -> None:
    buffer = getattr(connection, "_finres_touch", None)
    if not buffer or not any(buffer.values()):
        return
    connection._finres_touch = None
    try:
        _resolve(buffer)
    except Exception:  # qeyd itsə dəst ``CACHE_TTL``-də yenə yenilənir — yazının özü pozulmasın
        logger.exception("final_results touch failed")


def _resolve(buffer) -> None:
    from django.db.models import Q

    from core.rls import bypass_rls

    from .models import Enrollment

    # Yalnız id → (təşkilat, dövr, açılış) xəritəsi (keş açarı üçün): commit-dən sonra tenant GUC-u olmaya bilər.
    # Bir sorğu (yazılış / açılış / tələbə üzrə) — açılışın yazılışı yoxdursa dəstdə sətri də yoxdur.
    wanted = Q(pk__in=list(buffer["enrollment"])) | Q(offering_id__in=list(buffer["offering"]))
    wanted |= Q(student_id__in=list(buffer["student"]))
    with bypass_rls():
        found = set(
            Enrollment.objects.filter(wanted)
            .values_list("organization_id", "offering__period_id", "offering_id")
            .distinct()
        )
    grouped = defaultdict(set)
    for organization_id, period_id, offering_id in found:
        if organization_id and period_id and offering_id:
            grouped[(organization_id, period_id)].add(str(offering_id))
    for (organization_id, period_id), offering_ids in grouped.items():
        mark(_fr().cache_key(organization_id, period_id), offering_ids)


def _touch_from_instance(sender, instance, **kwargs) -> None:
    """``post_save`` / ``post_delete`` qəbuledicisi — yazılış və ya açılış sahəsindən."""
    if sender.__name__ == "StudentAcademicRecord":
        touch_students([instance.student_id])
        return
    enrollment_id = getattr(instance, "enrollment_id", None)
    if enrollment_id:
        touch_enrollments([enrollment_id])
        return
    offering_id = getattr(instance, "offering_id", None)
    if offering_id:
        touch_offerings([offering_id])


def register_signals() -> None:
    """Tək obyekt yazıları (apellyasiya, güzəşt, təkrar imtahan, düzəliş, jurnal xanası …) — ``apps.ready``-dən."""
    from django.apps import apps as django_apps
    from django.db.models.signals import post_delete, post_save

    for name in (
        "FinalGrade",
        "ExamScoreEntry",
        "ResitRecord",
        "ComponentScore",
        "LessonMark",
        "SelfWorkMark",
        "Enrollment",
        "Lesson",
        "AssessmentScheme",
        "JournalHygieneDecision",  # fəndən azad / çıxarılma qərarı (nəticəsiz sətir görünür / gizlənir)
        "StudentAcademicRecord",  # davamiyyət həddi, idmançı istisnası (buraxılış qərarı)
    ):
        model = django_apps.get_model("registrar", name)
        for signal in (post_save, post_delete):
            signal.connect(
                _touch_from_instance, sender=model, dispatch_uid=f"finres_touch_{name}_{signal is post_save}"
            )


# ── Oxu yolu ────────────────────────────────────────────────────────────────


def is_stale(data) -> bool:
    """Dəst ``CACHE_TTL``-dən köhnədir — göstərilə bilər, amma arxa planda yenidən qurulmalıdır."""
    return time.time() - float(data.get("built_at") or 0) >= _fr().CACHE_TTL


def needs_rebuild(data, token: str) -> bool:
    return data.get("token") != token or is_stale(data)


def updating(organization, period, data) -> bool:
    """Ekran üçün: dəst arxa planda yenilənir (köhnəlib, versiya dəyişib və ya calanmamış yazı var)."""
    key = _fr().cache_key(organization.pk, period.pk)
    token, _stamp = final_results_cache.versions(key)
    return needs_rebuild(data, token) or bool(pending(data, dirty(key)))


def cached(key: str, stamp: str):
    """Keşdəki dəst (əvvəl proses yaddaşı, sonra Redis) — versiyasından asılı olmayaraq; yoxdursa ``None``."""
    data = final_results_cache.memo_get(key, stamp)
    if data is None:
        data = cache.get(key)
        if not isinstance(data, dict) or data.get("version") != _fr().CACHE_VERSION:
            return None
        final_results_cache.memo_put(key, data)
    return data


def peek(organization, period):
    """Keşdəki dəst — HEÇ NƏ qurmur və növbəyə vermir (yoxdursa ``None``); köhnəlmiş də qaytarılır. Dəstə yalnız
    ortalama üçün baxan səthlər (laboratoriyanın «Yeni il yolkası») ekranın qurulma yoluna qarışmasın deyə."""
    key = _fr().cache_key(organization.pk, period.pk)
    return cached(key, final_results_cache.versions(key)[1])


def dataset(
    organization, period, *, online_kinds=None, refresh=False, stale_ok=False, missing="build", on_rebuild=None
):
    """Bax :func:`apps.registrar.final_results.dataset`."""
    fr = _fr()
    key = fr.cache_key(organization.pk, period.pk)
    if refresh:
        return build(organization, period, online_kinds=online_kinds, wait=False)
    token, stamp = final_results_cache.versions(key)
    data = cached(key, stamp)
    if data is None:
        if missing == "schedule" and not _small(organization, period):
            _call(on_rebuild, organization, period)
            token, stamp = final_results_cache.versions(key)
            return cached(key, stamp)  # növbə sinxron işləyibsə (eager) dəst artıq var
        return build(organization, period, online_kinds=online_kinds, wait=True)
    if not stale_ok and needs_rebuild(data, token):
        return build(organization, period, online_kinds=online_kinds, wait=True)
    data = patch(organization, period, data, online_kinds=online_kinds, on_rebuild=on_rebuild)
    if needs_rebuild(data, token):
        _call(on_rebuild, organization, period)
    return data


def ensure(organization, period, *, online_kinds=None, max_age=None, schedule=None) -> str:
    """Beat / arxa plan: dəst yoxdursa, versiyası dəyişibsə və ya ``max_age``-dən (defolt ``CACHE_TTL``) köhnədirsə —
    qur (``schedule`` verilibsə növbəyə ver); əks halda calanmamış yazıları cala. İdempotent: təzə dəstə toxunmur,
    kilid başqasındadırsa təkrar qurmur. Nəticə: ``built`` / ``queued`` / ``busy`` / ``patched`` / ``fresh``."""
    fr = _fr()
    key = fr.cache_key(organization.pk, period.pk)
    token, stamp = final_results_cache.versions(key)
    data = cached(key, stamp)
    limit = fr.CACHE_TTL if max_age is None else max_age
    if data is None or data.get("token") != token or time.time() - float(data.get("built_at") or 0) >= limit:
        if schedule is not None:
            _call(schedule, organization, period)
            return "queued"
        before = data.get("built_at") if data else None
        built = build(organization, period, online_kinds=online_kinds, wait=False)
        return "built" if built is not None and built.get("built_at") != before else "busy"
    patched = patch(organization, period, data, online_kinds=online_kinds)
    return "patched" if patched is not data else "fresh"


def _small(organization, period) -> bool:
    """Semestr kiçikdir (yeni açılmış / az yazılışlı) — qurulma sorğuda ucuzdur (bir ``LIMIT`` sorğusu)."""
    from .models import Enrollment

    probe = Enrollment.objects.filter(organization=organization, offering__period=period).values("id")
    return len(probe[: INLINE_BUILD_LIMIT + 1]) <= INLINE_BUILD_LIMIT


def build(organization, period, *, online_kinds=None, wait=False):
    """Tam qurulma (kilidli). ``wait`` — kilid başqasındadırsa onun nəticəsini gözlə (``BUILD_WAIT_SECONDS``);
    əks halda (arxa plan) kilid məşğuldursa təkrar qurma — keşdəki dəsti qaytar (dogpile yox)."""
    fr = _fr()
    key = fr.cache_key(organization.pk, period.pk)
    lock = f"{key}:lock"
    got = cache.add(lock, 1, fr.BUILD_LOCK_TTL)
    if not got:
        deadline = time.monotonic() + (fr.BUILD_WAIT_SECONDS if wait else 0)
        while True:
            token, stamp = final_results_cache.versions(key)
            current = cached(key, stamp)
            if current is not None and (not wait or not needs_rebuild(current, token)):
                return current
            if time.monotonic() >= deadline:
                if wait:  # sahibi ölmüş kilid — götür (öz qurulmamız bitəndə buraxılacaq)
                    cache.set(lock, 1, fr.BUILD_LOCK_TTL)
                    got = True
                break
            time.sleep(0.5)
            got = cache.add(lock, 1, fr.BUILD_LOCK_TTL)
            if got:
                break
    try:
        token = final_results_cache.versions(key)[0]
        board = dirty(key)  # qurulmadan ƏVVƏLKİ qeydlər — commit-ləri qurulmanın oxusundan əvvəldir
        loaded = online_kinds() if callable(online_kinds) else online_kinds
        data = fr.build_dataset(organization, period, online_kinds=loaded)
        data["token"] = token  # arada tam etibarsızlaşdırma olubsa dəst köhnəlmiş sayılacaq
        data["applied"] = board
        final_results_cache.store(key, data, KEEP_TTL)
        prune(key, board)
    finally:
        if got:
            cache.delete(lock)
    return data


def patch(organization, period, data, *, online_kinds=None, on_rebuild=None):
    """Calanmamış yazıları dəstə cala — yalnız toxunulan açılışlar yenidən hesablanır. Xəta ekranı saxlamasın."""
    fr = _fr()
    key = fr.cache_key(organization.pk, period.pk)
    todo = pending(data, dirty(key))
    if not todo:
        return data
    if len(todo) > PATCH_LIMIT:
        _call(on_rebuild, organization, period)
        return data
    lock = f"{key}:patch"
    if not cache.add(lock, 1, PATCH_LOCK_TTL):
        return data  # başqa sorğu calayır — nəticəsi bir neçə yüz ms-də görünəcək
    try:
        _token, stamp = final_results_cache.versions(key)
        current = cached(key, stamp) or data
        todo = pending(current, dirty(key))
        if not todo:
            return current
        loaded = online_kinds() if callable(online_kinds) else online_kinds
        part = fr.build_dataset(organization, period, online_kinds=loaded, offering_ids=list(todo))
        merged = merge(current, part, todo)
        if final_results_cache.versions(key)[1] == stamp:  # arada başqası (tam qurulma) yazmayıbsa
            final_results_cache.store(key, merged, KEEP_TTL)
        return merged
    except Exception:
        logger.exception("final_results patch failed period=%s", period.pk)
        return data
    finally:
        cache.delete(lock)


def merge(data, part, todo: dict) -> dict:
    """``part`` (yalnız ``todo`` açılışlarının dəsti) ilə ``data``-dakı həmin açılışların sətirlərini əvəz et.

    Sətir sırası tam qurulmadakı kimidir (yazılış id-si üzrə) — sıralamada bərabər açarlar eyni qaydada qalır."""
    column = _fr().IDX["offering"]
    ids = set(todo)
    rows, dropped = [], set()
    for row in data["rows"]:
        if row[column] in ids:
            dropped.add(row[0])
        else:
            rows.append(row)
    rows.extend(part["rows"])
    rows.sort(key=itemgetter(0))
    offerings = {offering_id: meta for offering_id, meta in data["offerings"].items() if offering_id not in ids}
    offerings.update(part["offerings"])
    return {
        **data,
        "rows": rows,
        "off_sheet": (set(data.get("off_sheet") or ()) - dropped) | set(part.get("off_sheet") or ()),
        "offerings": offerings,
        "students": {**data["students"], **part["students"]},
        "groups": {**data["groups"], **part["groups"]},
        "units": {**data["units"], **part["units"]},
        "applied": {**(data.get("applied") or {}), **todo},
        "patched_at": time.time(),
    }


def invalidate(organization_id, period_id, offering_ids=None) -> None:
    """Yazıdan sonra: ``offering_ids`` verilibsə yalnız onlar çirkli qeyd olunur (növbəti oxu calayır); verilməyibsə
    versiya dəyişir — dəst köhnəlmiş sayılır, göstərilir və arxa planda yenidən qurulur. Tranzaksiyanın içindən
    çağırılırsa ``on_commit``-də işləyir (geri qayıdan yazı keşi boşuna dəyişməsin)."""
    if not organization_id or not period_id:
        return
    if offering_ids:
        touch_offerings(offering_ids)
        return
    key = _fr().cache_key(organization_id, period_id)
    transaction.on_commit(lambda: final_results_cache.bump(key))


__all__ = [
    "KEEP_TTL",
    "INLINE_BUILD_LIMIT",
    "PATCH_LIMIT",
    "build",
    "cached",
    "dataset",
    "dirty",
    "ensure",
    "invalidate",
    "is_stale",
    "mark",
    "merge",
    "needs_rebuild",
    "patch",
    "peek",
    "pending",
    "register_signals",
    "touch_enrollments",
    "touch_offerings",
    "touch_students",
    "updating",
]

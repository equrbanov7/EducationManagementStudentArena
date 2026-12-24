"""Jurnal vaxt qaydaları (RİM rəhbəri «Sistem tənzimləmələri»ndən dəyişir; sahib 2026-10-03 / 2026-10-15 / 2026-10-25).

SAHİB 2026-10-25: «1 həftəlik aktiv saxlayacağıq ki, müəllim keçən həftədə datanı yazmadıqlarını yaza bilsin …
müəllim kiməsə q/b və ya bal yazıbsa, yazdığından 15 dəqiqə sonra onu geri dəyişə bilməsin, olduğu kimi qalsın.
Bunun üçün RİM-ə müraciət edib təqdimat yazmaq lazım olduğunu qeyd etsin.» Ona görə defoltlar:
``journal.late_entry_days`` = 7 (YAZMA PƏNCƏRƏSİ: dərs tarixindən 7 gün sonrayadək dərs açmaq və boş xanaya
yazmaq olur; gələcək tarix olmaz — :func:`lesson_date_error` / :class:`EntryRule`) və ``journal.mark_edit_minutes``
= 15 (XANA KİLİDİ: ilk yazılışdan — ``LessonMark.created_at`` — 15 dəqiqə sonra xana donur; köçürülmüş xana,
``entered_by`` boş, həmişə kilidlidir — :func:`mark_lock_reason`). Kilidli xananın mesajı :func:`lock_message`.

SAHİB 2026-10-26: «15 dəqiqə sonra i/e-ni dəyişmək olmur — onu dəyişmək olsun; qb-ni və balı dəyişmək olmasın.»
Ona görə kilid YALNIZ q/b (və üzrlü qayıb) və BAL daşıyan xanaya düşür. Balsız i/e xanası (``status=present``,
``score`` boş — :func:`is_open_presence`) pəncərədən sonra da, köçürülmüş olsa da dəyişir, amma YENİ qeyd kimi:
dərsə yeni qeyd yazmaq olursa (:class:`EntryRule` — 7 günlük yazma pəncərəsi, aktivləşdirmə pəncərəsi). Müddəti
bitmiş dərsin i/e xanası ``LOCK_ENTRY`` ilə kilidlidir. Pəncərədən sonra dəyişdirilən i/e xanasının kilid saatı
YENİDƏN başlayır (``created_at`` = dəyişiklik anı): yeni q/b/bal da yazılışından 15 dəqiqə sonra donur.
DB trigger-i (registrar 0106) eyni istisnanı edir — ``registrar_lessonmark``-da köhnə dəyəri balsız i/e olan
sətrin UPDATE-i pəncərədən asılı deyil (yazma pəncərəsi isə yalnız servis qatındadır).

SAHİB 2026-11-21 (RİM rəhbəri): «i/e qoyulandan sonra 1 gün ərzində müəllim onu dəyişə bilsin, sonra q/b kimi
donsun; q/b və bal 15 dəqiqədən sonra donur; əvvəlki olanlarda elə donsun; boş xanalara yazmaq olsun; hamısını
sistem tənzimləmələrindən idarə edim.» 2026-10-26 qaydası bununla ƏVƏZ olunur (açarla geri qaytarılır):
``journal.presence_lock_enabled`` (defolt yanılı) olanda balsız i/e İLK yazılışından (``created_at``)
``journal.presence_edit_minutes`` (defolt 1440 = 1 gün) sonra ``LOCK_PRESENCE`` ilə donur — köçürülmüş
(``entered_by`` boş) i/e də eyni saatla (köhnələr artıq donub; :func:`presence_edit_window`, :func:`mark_lock_reason`).
Müddət ərzində qalan hər şey 2026-10-26 kimidir: 15 dəqiqədən sonrakı i/e dəyişikliyi YENİ qeyddir (yazma müddətinə
tabedir — ``LOCK_ENTRY``; ``created_at`` sıfırlanır, yeni q/b/bal öz 15 dəqiqəsini alır). Açar söndürülüdə i/e
2026-10-26 qaydasındadır. DB trigger-i (registrar 0125) eyni açarları oxuyur. Boş xanaya yazı (:class:`EntryRule`)
və data bərpası rejimi (``journal.teacher_full_edit`` — bütün kilidləri keçir) dəyişmir.

SAHİB 2026-12-07 (müəllim üçün; bax :mod:`apps.registrar.journal_cell_locks`): q/b — YAZILDIĞI andan 15 dəqiqə
(«öz yerində qalır»); bal — DƏRS SONUNA kimi (``LOCK_SCORE``); «—» boş xana — dərsdən sonra 24 saat (``LOCK_EMPTY``,
:class:`EntryRule`); i/e — yazıldığı andan 24 saat (``LOCK_PRESENCE``; yazma müddətindən asılı deyil). ``created_at``
indi xananın HAZIRKI dəyərinin yazılış anıdır (müəllim dəyəri dəyişəndə sıfırlanır — ``gradebook_marks``).

* dərs sətri (tarix/növ/mövzu/saat/silmə) — yaranışdan sonra ``lesson_edit_window()``;
* q/b və bal — yazılışdan sonra ``mark_edit_window()`` (balsız i/e — ``presence_edit_window()`` + yazma pəncərəsi);
  Postgres trigger-i eyni açarları oxuyur
  (registrar 0089: əvvəl ``journal.mark_edit_minutes``, sonra köhnə ``journal.mark_edit_hours``), ona görə
  servis və DB qaydası üst-üstə düşür;
* gecikmiş yazı — ``journal.late_entry_days`` (defolt 7; 0 = yalnız dərs günü): müəllim dərs tarixindən ən çox
  N gün sonra həmin tarixə dərs aça və YENİ qeyd yaza bilər (:class:`EntryRule`);
* keçmiş tarixli dərsin başlanğıc tarixi (sahib 2026-11-04: «müəllimlər sentyabrın 15-dən indiyə dərs əlavə edə
  bilsin») — ``journal.backdate_since_enabled`` yandırılıbsa və ``journal.backdate_since`` adi həddən köhnədirsə
  yazma pəncərəsinin alt həddi o tarixdir (:func:`earliest_entry_date`; oxu — ``core.runtime_settings_journal_backdate``);
  gələcək tarix, dövr sərhədi və xana kilidi dəyişmir;
* aktivləşdirmə pəncərəsi — «Aktivləşdir» yanılıdırsa dərsə YENİ qeyd yalnız aktivləşdirmədən (dərsin
  yaranışından) sonrakı ``journal.activation_write_minutes`` dəqiqədə yazılır. Əvvəlcədən (dərs günündən
  əvvəl) açılmış dərsdə saat dərsin başlama vaxtından sayılır — yoxsa belə dərsə heç vaxt yazmaq olmazdı.

FALLBACK (2026-10-15, sahib «dəqiqə olaraq»): dəqiqə açarı saxlanıbsa o; yoxdursa köhnə saat açarı (×60);
o da yoxdursa açarın defoltu (xana: 15 dəqiqə — sahib 2026-10-25; dərs sətri: 120 dəqiqə). Gecikmiş yazı və aktivləşdirmə qaydaları
YALNIZ servis qatındadır (DB trigger-i yalnız mövcud xananın dəyişməsini qoruyur); ``create_lesson(allow_past=True)``
və ``save_marks(enforce_day=False)`` (RİM/İKT override, seed, backfill) onları keçir.
"""

from __future__ import annotations

import datetime as _dt
from dataclasses import dataclass
from datetime import timedelta

from django.utils import timezone
from django.utils.translation import pgettext

from apps.registrar.journal_cell_locks import (
    LOCK_BACKDATED,
    LOCK_EMPTY,
    LOCK_SCORE,
    backdated_deadline,
    cell_message,
    empty_deadline,
    empty_expired,
    empty_message,
    score_deadline,
    score_message,
)
from apps.registrar.models import AttendanceStatus
from core.runtime_settings_journal_presence import DEFAULT_PRESENCE_MINUTES

_CTX = "registrar.journal_timing"
DEFAULT_WINDOW_MINUTES = 120
DEFAULT_MARK_LOCK_MINUTES = 15  # sahib 2026-10-25: xana ilk yazılışdan 15 dəqiqə sonra donur
DEFAULT_LATE_ENTRY_DAYS = 7  # sahib 2026-10-25: «1 həftəlik aktiv saxlayacağıq»
LESSON_EDIT_WINDOW = timedelta(minutes=DEFAULT_WINDOW_MINUTES)  # dərs sətri yaranışdan sonra (defolt)
MARK_EDIT_WINDOW = timedelta(minutes=DEFAULT_MARK_LOCK_MINUTES)  # iştirak/bal ilk yazılışdan sonra (defolt)

#: Xana kilidinin səbəbi (:func:`mark_lock_reason`).
LOCK_TIME = "time"  # müəllim yazıb, pəncərə bitib
LOCK_LEGACY = "legacy"  # köhnə sistemdən köçürülüb (``entered_by`` boş)
LOCK_CORRECTED = "corrected"  # RİM-in rəsmi (sənədli) düzəlişi var
LOCK_ENTRY = "entry"  # balsız i/e xanası, amma dərsin yazma müddəti bitib (sahib 2026-10-26)
LOCK_PRESENCE = "presence"  # balsız i/e ilk yazılışından ``presence_edit_window()`` sonra (sahib 2026-11-21)
LOCK_UNSUPPORTED_SCORE = "unsupported_score"  # əvvəlki rəqəm növün adi formasında silinə bilməz

#: «RİM-ə müraciət edib təqdimat yazın» keçidinin müraciət növü — müəllimin göndərə bildiyi və RİM-ə gedən
#: YEGANƏ növ «Texniki problem»dir (qeydi: «Sistemə giriş, jurnal, e-poçt»). Ayrıca «Jurnal düzəlişi» növü
#: kataloqa əlavə olunsa yalnız bu sabit dəyişir.
FIX_APPLICATION_KIND = "texniki"


def _window(minutes_key: str, hours_key: str) -> timedelta:
    from core import runtime_settings

    minutes = runtime_settings.override(minutes_key)
    if minutes:
        return timedelta(minutes=int(minutes))
    hours = runtime_settings.override(hours_key)
    if hours:
        return timedelta(hours=int(hours))
    return timedelta(minutes=int(runtime_settings.SPECS[minutes_key].default()))


def lesson_edit_window() -> timedelta:
    return _window("journal.lesson_edit_minutes", "journal.lesson_edit_hours")


def mark_edit_window() -> timedelta:
    return _window("journal.mark_edit_minutes", "journal.mark_edit_hours")


def presence_edit_window() -> timedelta | None:
    """Balsız i/e xanasının dəyişmə müddəti (sahib 2026-11-21); ``journal.presence_lock_enabled`` söndürülüdə ``None``."""
    from core import runtime_settings
    from core.runtime_settings_journal_presence import KEY_PRESENCE_LOCK, KEY_PRESENCE_MINUTES

    if not runtime_settings.get_bool(KEY_PRESENCE_LOCK):
        return None
    return timedelta(minutes=max(1, runtime_settings.get_int(KEY_PRESENCE_MINUTES)))


def empty_edit_window() -> timedelta:
    """«—» boş xananın dərsdən sonrakı yazma müddəti (sahib 2026-12-07: «24 saat») — i/e müddəti ilə eyni açar
    (``journal.presence_edit_minutes``); i/e kilidi söndürülüdə də defolt 24 saat qalır."""
    return presence_edit_window() or timedelta(minutes=DEFAULT_PRESENCE_MINUTES)


def backdated_edit_window() -> timedelta | None:
    """Keçmiş tarixə əlavə olunmuş dərsdə i/e və «—» xananın müddəti (sahib 2026-12-08; ``journal.backdated_edit_minutes``,
    defolt 120 dəq.) — TƏK oxu nöqtəsi; 0 — qayda yoxdur (``None``, i/e və «—» üçün 24 saat qalır)."""
    from core.runtime_settings_journal_backdate import backdated_edit_minutes

    minutes = backdated_edit_minutes()
    return timedelta(minutes=minutes) if minutes > 0 else None


def late_entry_days() -> int:
    from core import runtime_settings

    return max(0, runtime_settings.get_int("journal.late_entry_days"))


def activation_write_window() -> timedelta | None:
    """«Aktivləşdir» söndürülüdə ``None`` (qayda yoxdur)."""
    from core import academic_rules, runtime_settings

    if not academic_rules.lesson_activation_enabled():
        return None
    return timedelta(minutes=runtime_settings.get_int("journal.activation_write_minutes"))


_UNSET = object()


def backdate_since():
    """«Sistem tənzimləmələri»nin keçmiş tarixli dərs başlanğıcı (sahib 2026-11-04); söndürülüdə ``None``."""
    from core.runtime_settings_journal_backdate import backdate_since as read

    return read()


def earliest_entry_date(today=None, *, days=None, since=_UNSET):
    """Müəllimin dərs açıb yeni qeyd yaza biləcəyi ən erkən dərs tarixi (YAZMA PƏNCƏRƏSİNİN TƏK hesabı).

    Adi hədd: bu gün − ``journal.late_entry_days``. Keçmiş tarixli dərs başlanğıcı (:func:`backdate_since`;
    ``since`` ötürülməyibsə tənzimləmədən oxunur) ondan köhnədirsə hədd o tarixdir.
    """
    rolling = (today or timezone.localdate()) - timedelta(days=late_entry_days() if days is None else days)
    since = backdate_since() if since is _UNSET else since
    return since if since is not None and since < rolling else rolling


def _since_applies(earliest, since) -> bool:
    """Hədd keçmiş tarixli dərs başlanğıcından gəlir (mesaj «N gün geriyə» yox, tarixi desin)."""
    return since is not None and earliest == since


def duration_text(window: timedelta) -> str:
    """İstifadəçi mətni: «2 saat», «90 dəqiqə», «2 saat 30 dəqiqə»."""
    minutes = max(0, int(window.total_seconds() // 60))
    hours, rest = divmod(minutes, 60)
    if hours and not rest:
        return pgettext(_CTX, "%(n)s saat") % {"n": hours}
    if hours and minutes > 90:
        return pgettext(_CTX, "%(h)s saat %(m)s dəqiqə") % {"h": hours, "m": rest}
    return pgettext(_CTX, "%(n)s dəqiqə") % {"n": minutes}


def lesson_date_error(parsed, *, today=None) -> str:
    """Müəllimin seçdiyi dərs tarixi yazma pəncərəsindən kənardırsa mesaj, yoxsa «».

    Gələcək tarix olmaz; ən erkən :func:`earliest_entry_date`. Dərs yaratma/redaktə (servis), modalın tarix
    seçicisi (``min``/``max`` — :func:`template_context`) və boş xanaya yazı (:class:`EntryRule`) eyni həddədir.
    """
    today = today or timezone.localdate()
    if parsed > today:
        return pgettext(_CTX, "Gələcək tarixə dərs əlavə etmək olmaz.")
    days = late_entry_days()
    since = backdate_since()
    earliest = earliest_entry_date(today, days=days, since=since)
    if parsed >= earliest:
        return ""
    if _since_applies(earliest, since):
        return pgettext(
            _CTX, "Dərs tarixi %(date)s tarixindən əvvəl ola bilməz. Daha köhnə tarix üçün RİM-ə müraciət edin."
        ) % {"date": earliest.strftime("%d.%m.%Y")}
    if not days:
        return pgettext(_CTX, "Keçmiş tarixə dərs əlavə etmək olmaz.")
    return pgettext(
        _CTX,
        "Dərs tarixi ən çox %(d)s gün geriyə ola bilər — ən erkən %(date)s. Daha köhnə tarix üçün RİM-ə müraciət edin.",
    ) % {"d": days, "date": earliest.strftime("%d.%m.%Y")}


# Köhnə ad (indi gələcək tarixi də yoxlayır).
past_date_error = lesson_date_error


def is_open_presence(mark) -> bool:
    """Balsız i/e xanası (``status=present``, ``score`` boş) — q/b/bal pəncərəsindən sonra da dəyişə bilən YEGANƏ
    dəyər; öz müddəti :func:`presence_edit_window` (sahib 2026-11-21)."""
    return mark is not None and mark.status == AttendanceStatus.PRESENT and mark.score is None


def presence_expired(mark, *, now=None, presence_window=_UNSET) -> bool:
    """Balsız i/e xanasının müddəti bitib: İLK yazılışdan (``created_at``) ``presence_window`` keçib. Köçürülmüş
    (``entered_by`` boş) i/e də eyni saatla. Açar söndürülüdə (``None``) heç vaxt."""
    if not is_open_presence(mark) or mark.created_at is None:
        return False
    window = presence_edit_window() if presence_window is _UNSET else presence_window
    return window is not None and ((now or timezone.now()) - mark.created_at) > window


def _within_window(mark, *, now, window) -> bool:
    """Müəllimin yazdığı xana İLK yazılışından pəncərə ərzindədir (köçürülmüş xana heç vaxt)."""
    if getattr(mark, "entered_by_id", None) is None:
        return False
    return (now - mark.created_at) <= (window if window is not None else mark_edit_window())


def reopens_presence(mark, *, now=None, window=None) -> bool:
    """Pəncərədən kənar (və ya köçürülmüş) balsız i/e xanası — dəyişikliyi YENİ qeyd kimi yazılır
    (:class:`EntryRule`-a tabedir, kilid saatı yenidən başlayır; sahib 2026-10-26)."""
    return is_open_presence(mark) and not _within_window(mark, now=now or timezone.now(), window=window)


def mark_lock_reason(
    mark,
    *,
    now=None,
    window=None,
    entry_open=True,
    unsupported_score=False,
    presence_window=_UNSET,
    lesson=None,
    backdated_window=_UNSET,
) -> str:
    """Müəllim bu xananı DƏYİŞƏ bilmirsə səbəb (``LOCK_TIME`` / ``LOCK_LEGACY`` / ``LOCK_ENTRY`` /
    ``LOCK_PRESENCE``), bilirsə «».

    Boş xana (``None``) kilidli deyil (yeni qeyd :class:`EntryRule`-a tabedir). Kilid İLK yazılışdan
    (``created_at``) sayılır — sonrakı düzəliş saatı uzatmır. Kilid YALNIZ q/b və bal daşıyan xanaya düşür
    (sahib 2026-10-26): balsız i/e xanası pəncərədən sonra da dəyişir, bu dərsə yeni qeyd yazmaq olursa
    (``entry_open`` — çağıran ``EntryRule.allows(lesson)`` ötürür), olmursa ``LOCK_ENTRY``. Rəsmi düzəliş
    kilidi ayrıca yoxlanır (sorğu tələb edir). Sistem yazıları (midterm/imtahan sinxronu, rəsmi düzəliş) bu
    qaydaya tabe deyil.

    Sahib 2026-11-21: balsız i/e öz müddətindən (``presence_window``; ötürülməyibsə :func:`presence_edit_window`,
    açar söndürülüdə ``None`` — 2026-10-26 qaydası) sonra ``LOCK_PRESENCE`` ilə donur, köçürülmüş olsa da.

    Sahib 2026-12-07: i/e öz müddəti ərzində yazma müddətindən asılı olmadan dəyişir; müəllimin balı dərs sonuna
    kimi, q/b yazılışından 15 dəq. — son an TƏK yerdə: :func:`lock_deadline` (grid ``data-jd-lock-at`` də ondan).
    """
    if mark is None:
        return ""
    if unsupported_score:
        return LOCK_UNSUPPORTED_SCORE
    now = now or timezone.now()
    deadline, code = lock_deadline(
        mark, lesson, window=window, presence_window=presence_window, backdated_window=backdated_window
    )
    if deadline is not None:
        return "" if now <= deadline else code
    if is_open_presence(mark):  # i/e kilidi söndürülüdə — 2026-10-26 qaydası
        return "" if (_within_window(mark, now=now, window=window) or entry_open) else LOCK_ENTRY
    return LOCK_LEGACY


def _lesson_of(mark, lesson):
    """Xananın dərsi — ötürülməyibsə yalnız artıq yüklənibsə (əlavə sorğu yox)."""
    if lesson is not None or mark is None:
        return lesson
    try:
        return mark.lesson if type(mark).lesson.is_cached(mark) else None
    except Exception:  # noqa: BLE001 — model deyil (test qoşması) — dərs məlum deyil
        return None


def lock_deadline(
    mark, lesson=None, *, window=None, presence_window=_UNSET, empty_window=None, backdated_window=_UNSET
):
    """``(son an, kilid kodu)`` — müəllimin bu xananı dəyişə / boş xanaya yaza biləcəyi SON an (sahib 2026-12-07).

    Servis yoxlaması (:func:`mark_lock_reason`, :meth:`EntryRule.empty_locked`) və grid-in canlı taymeri
    (``data-jd-lock-at``) eyni hesabdan istifadə edir. Vaxt qaydası yoxdursa (köçürülmüş q/b/bal — həmişə kilidli;
    i/e kilidi söndürülü) ``(None, "")``. ``mark`` boşdursa «—» xananın son anı (``lesson`` vacibdir).

    Keçmiş tarixə əlavə olunmuş dərsdə (sahib 2026-12-08) i/e və «—» xananın son anı — dərsin açılışı +
    :func:`backdated_edit_window` (``LOCK_BACKDATED``, 24 saatın yerinə); q/b və bal öz qaydasındadır."""
    backdated = backdated_edit_window() if backdated_window is _UNSET else backdated_window
    if backdated is not None and (mark is None or is_open_presence(mark)):
        cut = backdated_deadline(_lesson_of(mark, lesson), window=backdated)
        if cut is not None:
            presence = presence_edit_window() if presence_window is _UNSET else presence_window
            if mark is not None and mark.created_at is not None and presence is not None:
                if mark.created_at + presence < cut:  # i/e öz 24 saatından uzun açıq qalmır (DB trigger-i ilə eyni)
                    return mark.created_at + presence, LOCK_PRESENCE
            return cut, LOCK_BACKDATED
    if mark is None:
        return empty_deadline(lesson, window=empty_window or empty_edit_window()), LOCK_EMPTY
    if mark.created_at is None:
        return None, ""
    if is_open_presence(mark):
        presence = presence_edit_window() if presence_window is _UNSET else presence_window
        return (mark.created_at + presence, LOCK_PRESENCE) if presence is not None else (None, "")
    if getattr(mark, "entered_by_id", None) is None:
        return None, ""
    window = window or mark_edit_window()
    if mark.status == AttendanceStatus.PRESENT and mark.score is not None:
        return score_deadline(mark, lesson or mark.lesson, window=window), LOCK_SCORE
    return mark.created_at + window, LOCK_TIME


def grid_lock_reason(mark, lesson, rule, **kwargs) -> str:
    """Grid xanasının kilid səbəbi: mövcud xana — :func:`mark_lock_reason`; boş xana — «—» müddəti bitibsə
    ``LOCK_EMPTY`` (sahib 2026-12-07; ``rule`` — sorğunun :class:`EntryRule`-u)."""
    if mark is None:
        return rule.empty_lock_code(lesson)
    return mark_lock_reason(mark, now=rule.now, lesson=lesson, **kwargs)


def lock_message(reason: str, *, window=None, presence_window=None) -> str:
    """Kilidli xananın istifadəçi mətni (UI dialoqu, forma xəbərdarlığı, avtomatik yadda saxlamanın 409-u)."""
    if reason == LOCK_UNSUPPORTED_SCORE:
        return pgettext(
            _CTX,
            "Bu dərs növündə saxlanmış əvvəlki bal müəllim tərəfindən dəyişdirilə bilməz. Düzəliş üçün RİM-ə müraciət edin.",
        )
    if reason == LOCK_LEGACY:
        return pgettext(
            _CTX,
            "Bu qeyd köhnə sistemdən köçürülüb və dəyişdirilə bilməz. Dəyişiklik üçün RİM-ə müraciət edib "
            "təqdimat yazın.",
        )
    if reason == LOCK_CORRECTED:
        return pgettext(
            _CTX,
            "Bu xanaya rəsmi düzəliş edilib və dəyişdirilə bilməz. Dəyişiklik üçün RİM-ə müraciət edib "
            "təqdimat yazın.",
        )
    if reason == LOCK_PRESENCE:
        presence = presence_window if presence_window is not None else presence_edit_window()
        return pgettext(
            _CTX,
            "Bu i/e qeydi yazılandan %(w)s keçib və artıq dəyişdirilə bilməz. Dəyişiklik üçün RİM-ə müraciət edib "
            "təqdimat yazın.",
        ) % {"w": duration_text(presence or timedelta(minutes=DEFAULT_PRESENCE_MINUTES))}
    if reason == LOCK_SCORE:
        return score_message()
    if reason == LOCK_EMPTY:
        return empty_message(duration_text(presence_window or empty_edit_window()))
    if reason == LOCK_BACKDATED:
        return pgettext(
            _CTX,
            "Bu dərs keçmiş tarixə əlavə olunub — i/e və boş xanalar dərs əlavə olunandan %(w)s ərzində yazılır və "
            "dəyişir, sonra kilidlənir. Düzəliş üçün RİM-ə müraciət edin.",
        ) % {"w": duration_text(backdated_edit_window() or timedelta(0))}
    if reason == LOCK_ENTRY:
        return pgettext(
            _CTX,
            "Bu dərsin yazma müddəti bitib — i/e qeydi artıq dəyişdirilə bilməz. Dəyişiklik üçün RİM-ə müraciət "
            "edib təqdimat yazın.",
        )
    minutes = max(1, int((window if window is not None else mark_edit_window()).total_seconds() // 60))
    return pgettext(
        _CTX,
        "Bu q/b və ya bal %(m)s dəqiqədən çox əvvəl yazılıb və dəyişdirilə bilməz. Dəyişiklik üçün RİM-ə "
        "müraciət edib təqdimat yazın.",
    ) % {"m": minutes}


def fix_request_url() -> str:
    """«RİM-ə müraciət» keçidi — Müraciətlər bölməsi, növ öncədən seçilmiş (``?new_kind=``)."""
    from django.urls import reverse

    return "%s?section=applications&new_kind=%s" % (reverse("accounts:profile"), FIX_APPLICATION_KIND)


def activation_start(lesson):
    """Aktivləşdirmə anı: dərsin yaranışı; dərs günündən ƏVVƏL açılıbsa dərsin başlama vaxtı."""
    created = lesson.created_at
    if created is None or timezone.localtime(created).date() >= lesson.date:
        return created or timezone.now()
    start = _dt.datetime.combine(lesson.date, lesson.start_time or _dt.time.min)
    return timezone.make_aware(start, timezone.get_current_timezone())


@dataclass(frozen=True)
class EntryRule:
    """YENİ qeyd (boş xanaya q/b, i/e, bal) qaydası — sorğu başına bir dəfə qurulur, xana-xana yoxlanır."""

    now: _dt.datetime
    today: _dt.date
    late_days: int
    activation_window: timedelta | None
    #: Keçmiş tarixli dərs başlanğıcı (:func:`backdate_since`; ``None`` — söndürülü). Sorğu başına bir dəfə oxunur.
    backdate_since: _dt.date | None = None
    #: «—» boş xananın dərsdən sonrakı yazma müddəti (sahib 2026-12-07, :func:`empty_edit_window`); ``None`` — qayda yox.
    empty_window: timedelta | None = None
    #: Keçmiş tarixə əlavə olunmuş dərsdə «—» müddəti (sahib 2026-12-08, :func:`backdated_edit_window`); ``None`` — yox.
    backdated_window: timedelta | None = None

    @classmethod
    def current(cls, *, now=None) -> "EntryRule":
        now = now or timezone.now()
        return cls(
            now=now,
            today=timezone.localdate(now),
            late_days=late_entry_days(),
            activation_window=activation_write_window(),
            backdate_since=backdate_since(),
            empty_window=empty_edit_window(),
            backdated_window=backdated_edit_window(),
        )

    @property
    def earliest_date(self):
        return earliest_entry_date(self.today, days=self.late_days, since=self.backdate_since)

    def block_reason(self, lesson) -> str:
        """Bu dərsə yeni qeyd yazmaq olmursa səbəb, olursa «»."""
        if lesson.date > self.today:
            return pgettext(_CTX, "Gələcək tarixli dərsə qeyd hələ yazıla bilməz.")
        earliest = self.earliest_date
        if lesson.date < earliest:
            if _since_applies(earliest, self.backdate_since):
                return pgettext(
                    _CTX,
                    "%(date)s tarixli dərsə yeni qeyd yazmaq olmaz — keçmiş dərslərə yazı %(since)s tarixindən açıqdır.",
                ) % {"date": lesson.date.strftime("%d.%m.%Y"), "since": earliest.strftime("%d.%m.%Y")}
            if not self.late_days:
                return pgettext(_CTX, "Yeni qeyd yalnız dərsin öz günündə yazılır — keçmiş dərsə yazmaq olmaz.")
            return pgettext(
                _CTX, "Dərs tarixindən %(d)s gündən çox keçib — %(date)s tarixli dərsə yeni qeyd yazmaq olmaz."
            ) % {"d": self.late_days, "date": lesson.date.strftime("%d.%m.%Y")}
        if self.activation_window is not None and self.now > activation_start(lesson) + self.activation_window:
            return pgettext(
                _CTX,
                "Dərs aktivləşdiriləndən %(w)s keçib — q/b, i/e və bal yalnız aktivləşdirmədən sonrakı %(w)s ərzində "
                "yazılır.",
            ) % {"w": duration_text(self.activation_window)}
        code = self.empty_lock_code(lesson)
        if code:
            return cell_message(code, lesson=lesson, now=self.now)
        return ""

    def empty_lock_code(self, lesson) -> str:
        """Boş xanaya yazı müddəti bitibsə kod: keçmiş tarixə əlavə olunmuş dərsin sərbəst müddəti (``LOCK_BACKDATED``,
        sahib 2026-12-08) və ya dərsdən sonrakı 24 saat (``LOCK_EMPTY``, sahib 2026-12-07); bitməyibsə «»."""
        cut = backdated_deadline(lesson, window=self.backdated_window)
        if cut is not None:
            return LOCK_BACKDATED if self.now > cut else ""
        return LOCK_EMPTY if empty_expired(lesson, now=self.now, window=self.empty_window) else ""

    def entry_until(self, lesson):
        """Boş xananın sərbəst yazma müddətinin SON anı (hədd yoxdursa ``None``) — səhifə açıq qalıb müddət bitəndə
        səbəb qeyddən əvvəl soruşulsun (sahib 2026-12-24, journal_reason_gate.js). :meth:`block_reason` ilə eyni hədlər.
        """
        cuts = []
        if self.activation_window is not None:
            cuts.append(activation_start(lesson) + self.activation_window)
        backdated = backdated_deadline(lesson, window=self.backdated_window)
        if backdated is not None:
            cuts.append(backdated)
        elif self.empty_window is not None:
            cuts.append(empty_deadline(lesson, window=self.empty_window))
        return min(cuts, default=None)

    def empty_locked(self, lesson) -> bool:
        return bool(self.empty_lock_code(lesson))

    def allows(self, lesson) -> bool:
        return not self.block_reason(lesson)


def template_context(today=None) -> dict:
    """Jurnal şablonlarının mətnləri faktiki tənzimləməni göstərsin («2 saat» sabit yazılmasın)."""
    today = today or timezone.localdate()
    days = late_entry_days()
    since = backdate_since()
    earliest = earliest_entry_date(today, days=days, since=since)
    activation = activation_write_window()
    mark_window = mark_edit_window()
    presence = presence_edit_window()
    return {
        "lesson_edit_window_label": duration_text(lesson_edit_window()),
        "mark_edit_window_label": duration_text(mark_window),
        # i/e xanasının müddəti (sahib 2026-11-21); açar söndürülüdə «» — grid qeydi onu göstərmir.
        "presence_edit_window_label": duration_text(presence) if presence is not None else "",
        "empty_edit_window_label": duration_text(empty_edit_window()),  # «—» xana (sahib 2026-12-07)
        "late_entry_days": days,
        "lesson_date_min": earliest,
        # Hədd keçmiş tarixli dərs başlanğıcından gəlirsə tarix (modal/grid ipucu «N gün geriyə» yox, onu deyir).
        "lesson_backdate_since": earliest if _since_applies(earliest, since) else None,
        "lesson_date_max": today,
        "activation_write_label": duration_text(activation) if activation is not None else "",
        # Kilidli xana dialoqu (journal_mark_lock.js) — mətnlər cədvəlin data-atributlarına bir dəfə yazılır.
        "mark_lock_messages": {
            LOCK_TIME: lock_message(LOCK_TIME, window=mark_window),
            LOCK_LEGACY: lock_message(LOCK_LEGACY),
            LOCK_CORRECTED: lock_message(LOCK_CORRECTED),  # RİM-in yazdığı xana (sahib 2026-12-19, rim_cell_locks)
            LOCK_ENTRY: lock_message(LOCK_ENTRY),
            LOCK_PRESENCE: lock_message(LOCK_PRESENCE, presence_window=presence),
            LOCK_UNSUPPORTED_SCORE: lock_message(LOCK_UNSUPPORTED_SCORE),
            LOCK_SCORE: lock_message(LOCK_SCORE),
            LOCK_EMPTY: lock_message(LOCK_EMPTY),
            LOCK_BACKDATED: lock_message(LOCK_BACKDATED),
        },
        "mark_lock_request_url": fix_request_url(),
    }


__all__ = [
    "DEFAULT_LATE_ENTRY_DAYS",
    "DEFAULT_MARK_LOCK_MINUTES",
    "DEFAULT_PRESENCE_MINUTES",
    "DEFAULT_WINDOW_MINUTES",
    "EntryRule",
    "FIX_APPLICATION_KIND",
    "LESSON_EDIT_WINDOW",
    "LOCK_BACKDATED",
    "LOCK_CORRECTED",
    "LOCK_EMPTY",
    "LOCK_ENTRY",
    "LOCK_LEGACY",
    "LOCK_PRESENCE",
    "LOCK_SCORE",
    "LOCK_TIME",
    "LOCK_UNSUPPORTED_SCORE",
    "MARK_EDIT_WINDOW",
    "activation_start",
    "activation_write_window",
    "backdate_since",
    "backdated_edit_window",
    "duration_text",
    "earliest_entry_date",
    "empty_edit_window",
    "fix_request_url",
    "grid_lock_reason",
    "is_open_presence",
    "late_entry_days",
    "lesson_date_error",
    "lesson_edit_window",
    "lock_deadline",
    "lock_message",
    "mark_edit_window",
    "mark_lock_reason",
    "past_date_error",
    "presence_edit_window",
    "presence_expired",
    "reopens_presence",
    "template_context",
]

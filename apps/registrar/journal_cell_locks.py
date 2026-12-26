"""Müəllimin jurnal xanası kilidləri — sahib 2026-12-07 (``journal_edit_windows``-un davamı, modul büdcəsi).

Sahib: «Müəllim yazdığı q/b 15 dəq sonra düzəldə bilməz — bu öz yerində qalır. Amma müəllim bal yazarsa bunu dərs
sonuna kimi i/e ya da q/b edə bilər; dərs sonundan sonra onu da dəyişə bilməz, əgər bal edibsə. Müəllim «—» qoyub,
nəsə yazmayıbsa 24 saat ərzində dəyişə bilər, daha sonra onu da dəyişə bilməz. i/e də 24 saat sonra dəyişə bilməz.»

Müəllim üçün (RİM / data bərpası / rəsmi düzəliş yolları dəyişmir):

* **q/b** — həmin q/b-nin YAZILDIĞI andan ``mark_edit_window()`` (defolt 15 dəq.): 10:00-da yazılan q/b 10:15-dək,
  10:14-də yazılan 10:29-dək dəyişir (``LOCK_TIME``);
* **bal** — dərsin sonuna (:func:`lesson_end`) qədər dəyişir, sonra ``LOCK_SCORE``. Dərs bitəndən SONRA yazılmış bal
  (məs. keçmiş tarixli dərs) dərhal donmasın deyə ona da q/b-nin pəncərəsi verilir: son hədd
  ``max(dərs sonu, yazılış + 15 dəq.)`` (:func:`score_deadline`);
* **«—»** (boş xana, qeyd yoxdur) — dərs bitəndən (dərs sətri ondan SONRA açılıbsa — açılış anından) 24 saat
  (``journal_edit_windows.empty_edit_window``) ərzində yazılır, sonra ``LOCK_EMPTY`` (:func:`empty_deadline`). Boş
  xananın öz vaxt damğası yoxdur — ona görə dərsə bağlanır; keçmiş tarixli dərs (açılışdan sayılır) belə yazılır;
* **i/e** — həmin i/e-nin yazıldığı andan ``presence_edit_window()`` (defolt 24 saat), sonra ``LOCK_PRESENCE``.

DƏYƏR ANI: ``LessonMark.created_at`` — xananın HAZIRKI dəyərinin yazıldığı an. Müəllim dəyəri dəyişəndə
(``gradebook_marks.save_marks``) ``created_at`` sıfırlanır; eyni dəyərin təkrar göndərilməsi saatı uzatmır (yazı yoxdur).
RİM / data bərpası yazısı saatı sıfırlamır (müəllimə pəncərə açılmasın).

KEÇMİŞ TARİXƏ ƏLAVƏ OLUNMUŞ DƏRS (sahib 2026-12-08: «q/b dəyişmə müddəti, bal dəyişmə müddəti qorunsun … i/e və
«—» 2 saat ərzində dəyişə bilər, sonra o da bloklanır»): dərs sətri dərs günündən SONRAKI gün yaradılıbsa
(:func:`is_backdated`) i/e və «—» (boş xanaya yazı da) 24 saat yox, dərsin açılışından
``journal.backdated_edit_minutes`` (defolt 120 dəq.; 0 — qayda yoxdur, 24 saat qalır) ərzində dəyişir, sonra
``LOCK_BACKDATED`` (:func:`backdated_deadline`). q/b və bal öz qaydasındadır (15 dəq. / dərs sonu + 15 dəq.). Eyni gün
(dərsdən sonra da) açılan dərs yuxarıdakı qaydalardadır. DB trigger-i dəyişmir: pəncərə ərzində i/e-nin 24 saatı onsuz
da açıqdır.

DƏRS SONU: ``Lesson.date`` + ``Lesson.end_time`` (təşkilatın saat qurşağı — ``settings.TIME_ZONE``, Bakı);
``end_time`` boşdursa dərs gününün sonu (növbəti gün 00:00). DB trigger-i (registrar 0133) eyni hesabı edir.
"""

from __future__ import annotations

import datetime as _dt
from decimal import Decimal

from django.utils import timezone, translation
from django.utils.translation import npgettext, pgettext

_CTX = "registrar.journal_timing"
_PLURAL_CTX = "registrar.journal_lock"  # keçən vaxt (cəm formaları; JS kataloqunda da eyni kontekst)

LOCK_SCORE = "score"  # bal — dərs bitib (sahib 2026-12-07)
LOCK_EMPTY = "empty"  # «—» boş xana — dərsdən sonra 24 saat keçib (sahib 2026-12-07)
#: Server qaydası ilə yazılmayan, kilid olmayan xana (başqa lab qrupu, səhv / dəstəklənməyən bal) — sahib 2026-12-18:
#: ekranda müəllimin dəyəri qalmasın, klient bazadakı dəyərə qaytarsın (mətn yox — ümumi «N xana yazılmadı»).
LOCK_REJECTED = "rejected"
LOCK_BACKDATED = (
    "backdated"  # keçmiş tarixə əlavə olunmuş dərsdə i/e və «—» — açılışdan sonrakı müddət bitib (2026-12-08)
)


def lesson_end(lesson) -> _dt.datetime:
    """Dərsin bitmə anı (aware): tarix + ``end_time``; saat yoxdursa dərs gününün sonu."""
    tz = timezone.get_current_timezone()
    if lesson.end_time is not None:
        naive = _dt.datetime.combine(lesson.date, lesson.end_time)
    else:
        naive = _dt.datetime.combine(lesson.date + _dt.timedelta(days=1), _dt.time.min)
    return timezone.make_aware(naive, tz)


def is_backdated(lesson) -> bool:
    """Dərs sətri dərs günündən SONRA (Bakı tarixi ilə sonrakı gün) yaradılıb — «keçmiş tarixə əlavə olunmuş dərs»."""
    created = getattr(lesson, "created_at", None)
    return created is not None and timezone.localtime(created).date() > lesson.date


def backdated_deadline(lesson, *, window):
    """Keçmiş tarixə əlavə olunmuş dərsdə i/e və «—» xananın son anı: açılış + ``window``; tətbiq olunmursa ``None``."""
    if lesson is None or not window or not is_backdated(lesson):
        return None
    return lesson.created_at + window


def score_deadline(mark, lesson, *, window: _dt.timedelta) -> _dt.datetime:
    """Müəllimin yazdığı balın son dəyişmə anı: dərs sonu; dərsdən sonra yazılıbsa yazılış + ``window``."""
    end = lesson_end(lesson)
    if mark.created_at is None:
        return end
    return max(end, mark.created_at + window)


def empty_deadline(lesson, *, window: _dt.timedelta) -> _dt.datetime:
    """Boş xanaya müəllimin son yazı anı: ``max(dərs sonu, dərsin açılışı) + window``."""
    anchor = lesson_end(lesson)
    created = getattr(lesson, "created_at", None)
    if created is not None and created > anchor:
        anchor = created
    return anchor + window


def empty_expired(lesson, *, now, window) -> bool:
    return window is not None and now > empty_deadline(lesson, window=window)


def score_message() -> str:
    return pgettext(
        _CTX,
        "Bu bal yalnız dərs bitənədək dəyişdirilə bilər — dərs artıq bitib. Dəyişiklik üçün RİM-ə müraciət edib "
        "təqdimat yazın.",
    )


def empty_message(window_text: str) -> str:
    return pgettext(
        _CTX,
        "Bu xana dərsdən sonra %(w)s ərzində boş qalıb — artıq yazıla bilməz. Dəyişiklik üçün RİM-ə müraciət edib "
        "təqdimat yazın.",
    ) % {"w": window_text}


# ── Kilid mətni (sahib 2026-12-07): «Bu xana kilidlənib: <səbəb>. Siz bunu <gg.aa.iiii ss:dd>-də yazmısınız,
# <N dəqiqə / N saat> keçib. Düzəliş üçün RİM-ə müraciət edin.» Bal üçün dərsin bitmə anı, «—» üçün dərsin bitmə
# (və ya açılış) anı. Keçən vaxt: < 60 dəq. — dəqiqə, < 48 saat — saat (aşağı yuvarlaq), sonra gün. Bakı vaxtı.
# Grid (journal_cell_lock_timer.js) eyni cümləni canlı qurur: şablon ``{when}`` / ``{elapsed}`` / ``{end}`` tokenləri
# ilə ``data-jd-lock-tpl-<kod>`` atributundadır (:func:`message_templates`); az dilində ``-{when_sfx}`` şəkilçisi.

#: Hecanın son saitinə görə yerlik şəkilçisi (10:14-də, 10:00-da, 12:30-da) — rəqəmin oxunuşunun son sözü.
_NUMBER_WORDS = {
    0: "sıfır", 1: "bir", 2: "iki", 3: "üç", 4: "dörd", 5: "beş", 6: "altı", 7: "yeddi", 8: "səkkiz", 9: "doqquz",
    10: "on", 20: "iyirmi", 30: "otuz", 40: "qırx", 50: "əlli",
}  # fmt: skip


def _number_word(n: int) -> str:
    return _NUMBER_WORDS[n % 10] if n % 10 else _NUMBER_WORDS[n % 60 // 10 * 10] if n else _NUMBER_WORDS[0]


def az_locative(moment) -> str:
    """«də» / «da» — ``ss:dd`` oxunuşunun son sözünün son saitinə görə (dəqiqə 00-dırsa saatın)."""
    local = timezone.localtime(moment)
    word = _number_word(local.minute or local.hour)
    vowel = [ch for ch in word if ch in "aıoueəiöü"][-1]
    return "da" if vowel in "aıou" else "də"


def _is_az() -> bool:
    return (translation.get_language() or "az").startswith("az")


def stamp(moment) -> str:
    """``gg.aa.iiii ss:dd`` (Bakı vaxtı); az dilində yerlik şəkilçisi ilə: «07.12.2026 10:14-də»."""
    text = timezone.localtime(moment).strftime("%d.%m.%Y %H:%M")
    return f"{text}-{az_locative(moment)}" if _is_az() else text


def elapsed_text(delta: _dt.timedelta) -> str:
    """< 60 dəq. — dəqiqə, < 48 saat — saat (aşağı yuvarlaq), sonra gün."""
    minutes = max(0, int(delta.total_seconds() // 60))
    if minutes < 60:
        return npgettext(_PLURAL_CTX, "%(n)s dəqiqə", "%(n)s dəqiqə", minutes) % {"n": minutes}
    hours = minutes // 60
    if hours < 48:
        return npgettext(_PLURAL_CTX, "%(n)s saat", "%(n)s saat", hours) % {"n": hours}
    days = hours // 24
    return npgettext(_PLURAL_CTX, "%(n)s gün", "%(n)s gün", days) % {"n": days}


def _reason(code: str, window_text: str) -> str:
    if code == LOCK_BACKDATED:
        return pgettext(_CTX, "keçmiş tarixə əlavə olunmuş dərsdə i/e və «—» %(w)s sonra kilidlənir") % {
            "w": window_text
        }
    if code == LOCK_SCORE:
        # QA 2026-12-18: bal dərsdən SONRA yazılıbsa 15 dəqiqə açıq qalır — mətn bunu da desin (müəllim çaşmasın).
        return pgettext(_CTX, "bal dərs bitəndə, dərsdən sonra yazılıbsa yazıldıqdan %(w)s sonra kilidlənir") % {
            "w": window_text
        }
    if code == LOCK_EMPTY:
        return pgettext(_CTX, "boş xanaya dərsdən %(w)s sonra yazılmır") % {"w": window_text}
    if code == "presence":
        return pgettext(_CTX, "i/e yazıldıqdan %(w)s sonra dəyişdirilmir") % {"w": window_text}
    return pgettext(_CTX, "q/b yazıldıqdan %(w)s sonra dəyişdirilmir") % {"w": window_text}


def _sentence(code: str, *, reason: str, when: str, elapsed: str = "", end: str = "", opened: bool = False) -> str:
    values = {"reason": reason, "when": when, "elapsed": elapsed, "end": end}
    if code == LOCK_BACKDATED:
        return (
            pgettext(
                _CTX,
                "Bu xana kilidlənib: %(reason)s. Siz bu dərsi %(when)s əlavə etmisiniz, %(elapsed)s keçib. Düzəliş "
                "üçün RİM-ə müraciət edin.",
            )
            % values
        )
    if code == LOCK_SCORE:
        return (
            pgettext(
                _CTX,
                "Bu xana kilidlənib: %(reason)s. Dərs %(end)s bitib, balı %(when)s yazmısınız, %(elapsed)s keçib. "
                "Düzəliş üçün RİM-ə müraciət edin.",
            )
            % values
        )
    if code == LOCK_EMPTY and opened:
        return (
            pgettext(
                _CTX,
                "Bu xana kilidlənib: %(reason)s. Dərs %(when)s açılıb, %(elapsed)s keçib. Düzəliş üçün RİM-ə müraciət edin.",
            )
            % values
        )
    if code == LOCK_EMPTY:
        return (
            pgettext(
                _CTX,
                "Bu xana kilidlənib: %(reason)s. Dərs %(when)s bitib, %(elapsed)s keçib. Düzəliş üçün RİM-ə müraciət edin.",
            )
            % values
        )
    return (
        pgettext(
            _CTX,
            "Bu xana kilidlənib: %(reason)s. Siz bunu %(when)s yazmısınız, %(elapsed)s keçib. Düzəliş üçün RİM-ə "
            "müraciət edin.",
        )
        % values
    )


#: Yazılış anı və saatı olan (müəllim yazısı) kilidlər — qalanları (köçürülmüş, rəsmi düzəliş…) köhnə mətndədir.
TIMED_CODES = ("time", "presence", LOCK_SCORE, LOCK_EMPTY, LOCK_BACKDATED)


def _windows():
    from apps.registrar import journal_edit_windows as windows

    return windows


def _window_text(code: str) -> str:
    windows = _windows()
    if code in ("time", LOCK_SCORE):
        return windows.duration_text(windows.mark_edit_window())
    if code == "presence":
        return windows.duration_text(windows.presence_edit_window() or windows.empty_edit_window())
    if code == LOCK_BACKDATED:
        return windows.duration_text(windows.backdated_edit_window() or _dt.timedelta(0))
    return windows.duration_text(windows.empty_edit_window())


def empty_anchor(lesson):
    """«—» müddətinin başlanğıcı və növü: ``(an, açılıb?)`` — dərs sonu, dərs ondan sonra açılıbsa açılış."""
    end = lesson_end(lesson)
    created = getattr(lesson, "created_at", None)
    return (created, True) if created is not None and created > end else (end, False)


def cell_message(code: str, *, mark=None, lesson=None, now=None) -> str:
    """Kilidli xananın tam mətni (sahibin formatı). Vaxtsız kilid — :func:`journal_edit_windows.lock_message`."""
    windows = _windows()
    now = now or timezone.now()
    if code == LOCK_BACKDATED:
        lesson = lesson or (mark.lesson if mark is not None else None)
        if lesson is None or lesson.created_at is None:
            return windows.lock_message(code)
        reason = _reason(code, _window_text(code))
        created = lesson.created_at
        return _sentence(code, reason=reason, when=stamp(created), elapsed=elapsed_text(now - created))
    if code == LOCK_EMPTY and lesson is not None:
        anchor, opened = empty_anchor(lesson)
        reason = _reason(code, _window_text(code))
        return _sentence(code, reason=reason, when=stamp(anchor), elapsed=elapsed_text(now - anchor), opened=opened)
    teacher = mark is not None and getattr(mark, "entered_by_id", None) is not None and mark.created_at is not None
    if code not in TIMED_CODES or not teacher:
        return windows.lock_message(code)
    reason = _reason(code, _window_text(code))
    if code == LOCK_SCORE:
        return _sentence(
            code,
            reason=reason,
            when=stamp(mark.created_at),
            end=stamp(lesson_end(lesson or mark.lesson)),
            elapsed=elapsed_text(now - mark.created_at),
        )
    return _sentence(code, reason=reason, when=stamp(mark.created_at), elapsed=elapsed_text(now - mark.created_at))


def message_templates() -> dict:
    """Grid-in canlı mətn şablonları (kod → cümlə, tokenlərlə); az dilində şəkilçi də token-dir."""
    sfx = _is_az()
    when = "{when}-{when_sfx}" if sfx else "{when}"
    end = "{end}-{end_sfx}" if sfx else "{end}"
    out = {}
    for code in TIMED_CODES:
        reason = _reason(code, _window_text(code))
        out[code] = _sentence(code, reason=reason, when=when, elapsed="{elapsed}", end=end)
    out["empty_open"] = _sentence(LOCK_EMPTY, reason=_reason(LOCK_EMPTY, _window_text(LOCK_EMPTY)), when=when,
                                  elapsed="{elapsed}", opened=True)  # fmt: skip
    return out


def _iso(moment) -> str:
    return timezone.localtime(moment).replace(microsecond=0).isoformat()


def mark_value(mark) -> str:
    """Bazadakı dəyər ``status|bal`` (grid-in ``orig__`` forması; bal ``floatformat:'-2'`` kimi)."""
    if mark is None:
        return ""
    score = ""
    if mark.score is not None:
        q = Decimal(mark.score).quantize(Decimal("0.01"))  # rəsmi düzəlişdə bal hələ ``int``-dir
        score = str(int(q)) if q == q.to_integral_value() else f"{q:.2f}"
    return f"{mark.status}|{score}"


def grid_cell(mark, lesson, rule, *, markable, corrected, allows_score, window, presence_window) -> dict:
    """Grid xanasının kilid sahələri (``gradebook.get_offering_journal``): səbəb, yazıla bilən, canlı taymer üçün
    ``lock_at`` (ISO son an) + ``lock_next`` (kod) və yazılış anı ``written_ts`` (epoch saniyə)."""
    windows = _windows()
    lock_reason = windows.grid_lock_reason(
        mark,
        lesson,
        rule,
        backdated_window=rule.backdated_window,
        window=window,
        presence_window=presence_window,
        entry_open=markable,
        unsupported_score=mark is not None and mark.score is not None and not allows_score,
    )
    locked = corrected or bool(lock_reason)
    writable = (not corrected) and ((mark is not None and not locked) or (mark is None and markable))
    cell = {
        "lesson": lesson,
        "mark": mark,
        "allows_score": allows_score,
        "locked": locked,
        "lock_reason": "" if corrected else lock_reason,  # time / legacy / entry / presence / score / empty
        "corrected": corrected,  # rəsmi düzəlişli xana müəllim üçün kilidli
        "writable": writable,
    }
    if mark is not None and getattr(mark, "entered_by_id", None) is not None and mark.created_at is not None:
        cell["written_ts"] = int(mark.created_at.timestamp())
    if writable:
        deadline, code = windows.lock_deadline(
            mark,
            lesson,
            window=window,
            presence_window=presence_window,
            empty_window=rule.empty_window,
            backdated_window=rule.backdated_window,
        )
        if deadline is not None:
            cell.update(lock_at=_iso(deadline), lock_next=code)
    return cell


def sent_marks(cells, existing, *, created, cleared, refused_cells, conflict_cells) -> list:
    """Göndərilən və serverdə QALAN xanaların işarələri (yazılmış, dəyişməz təkrar, rədd olunmamış) — :func:`saved_cells`.

    Cavabı itən sorğunun təkrarı (eyni dəyər) «dəyişməz» sayılır; onun da kilid anı qayıtmalıdır, yoxsa vərəq köhnə
    «—» müddətini saxlayır (QA 2026-12-18)."""
    skip = {info["key"] for info in refused_cells} | set(conflict_cells)
    gone = {mark.pk for mark in cleared}
    made = {(mark.lesson_id, mark.enrollment_id): mark for mark in created}
    out = []
    for key in cells:
        mark = made.get(key) or existing.get(key)
        if mark is not None and mark.pk not in gone and f"{key[0]}__{key[1]}" not in skip:
            out.append(mark)
    return out


def reply(cells, existing, lessons, created, cleared, refusals, conflict_cells) -> dict:
    """``save_marks(lock_info=True)`` cavabının ``cell_locks``-u: :func:`sent_marks` → :func:`saved_cells`."""
    windows = _windows()
    kept = sent_marks(
        cells, existing, created=created, cleared=cleared, refused_cells=refusals.cells, conflict_cells=conflict_cells
    )
    return saved_cells(
        kept,
        lessons,
        window=windows.mark_edit_window(),
        presence_window=windows.presence_edit_window(),
        backdated_window=windows.backdated_edit_window(),
    )


def saved_cells(marks, lessons, *, window, presence_window, backdated_window) -> dict:
    """Yazılmış xanaların YENİ kilid anı (sahib 2026-12-18): ``{"<dərs>__<qeydiyyat>": {lock_at, lock_next, written_ts}}``.

    Grid kilid anını səhifə açılanda alır (:func:`grid_cell`). Müəllim həmin səhifədə «—»-ni q/b edəndə vərəq köhnə
    «—» müddətini (24 saat) saxlayırdı — 15 dəq. sonra xana ekranda açıq qalır, server isə rədd edirdi («dəyişmişik,
    düşmədi»). Avtomatik yadda saxlamanın cavabı hər yazılmış xananın serverdəki son anını qaytarır; klient
    (journal_grid_autosave.js) onu xananın ``data-jd-lock-at``-ına yazır və taymer xananı vaxtında bağlayır."""
    out = {}
    for mark in marks:
        lesson = lessons.get(mark.lesson_id) or mark.lesson
        deadline, code = _windows().lock_deadline(
            mark, lesson, window=window, presence_window=presence_window, backdated_window=backdated_window
        )
        info = {"lock_at": _iso(deadline) if deadline is not None else "", "lock_next": code if deadline else ""}
        if getattr(mark, "entered_by_id", None) is not None and mark.created_at is not None:
            info["written_ts"] = int(mark.created_at.timestamp())
        out[f"{mark.lesson_id}__{mark.enrollment_id}"] = info
    return out


def refused_cell(lesson, enrollment, mark, code, *, now, message="") -> dict:
    """Server yazmadığı xana (``save_marks`` ``locked_cells``): klient onu bazadakı dəyərə qaytarır."""
    deadline = None
    if code in TIMED_CODES:
        deadline, _code = _windows().lock_deadline(mark, lesson)
    return {
        "key": f"{lesson.id}__{enrollment.id}",
        "code": code,
        "value": mark_value(mark),
        "written_at": _iso(mark.created_at) if mark is not None and mark.created_at is not None else "",
        "lock_at": _iso(deadline) if deadline is not None else "",
        "message": (
            message if code == LOCK_REJECTED else (message or cell_message(code, mark=mark, lesson=lesson, now=now))
        ),
    }


class Refusals:
    """``save_marks``-in yazmadığı xanalar: klient cavabı (``cells``) + RİM üçün audit sətri (sahib 2026-12-07).

    Audit — ``registrar.grade.mark_refused`` (best-effort, öz SAVEPOINT-ində; yazının özünü sındırmır)."""

    def __init__(self, *, now):
        self.now = now
        self.cells: list = []
        self.changes: list = []

    @staticmethod
    def entry_code(rule, lesson) -> str:
        return rule.empty_lock_code(lesson) or "entry"

    def add(self, lesson, enrollment, mark, entry, code, *, message="") -> str:
        from apps.registrar import grade_audit
        from apps.registrar.models import AttendanceStatus

        info = refused_cell(lesson, enrollment, mark, code, now=self.now, message=message)
        self.cells.append(info)
        status = entry.get("status")
        score = entry.get("score") if status != AttendanceStatus.ABSENT else None
        new = "qb" if status == AttendanceStatus.ABSENT else ("iə %s" % score if score not in (None, "") else "iə")
        self.changes.append(
            {
                "student": grade_audit.student_label(enrollment),
                "item": f"{lesson.date} · {lesson.get_kind_display()}",
                "old": grade_audit.mark_repr(mark.status, mark.score) if mark is not None else "—",
                "new": new,
                "reason": code,
            }
        )
        return info["message"]

    def reject(self, lesson, enrollment, mark, entry) -> int:
        """Kilidsiz rədd (``LOCK_REJECTED``): klient xananı bazadakı dəyərə qaytarır. ``rejected`` sayğacına 1 qaytarır."""
        self.add(lesson, enrollment, mark, entry, LOCK_REJECTED)
        return 1

    def log(self, *, offering, by_user, request=None) -> None:
        if not self.changes:
            return
        from apps.registrar import grade_audit

        grade_audit.log_grade_changes(
            offering=offering, by_user=by_user, kind="mark_refused", changes=self.changes, request=request
        )


__all__ = [
    "LOCK_BACKDATED",
    "LOCK_EMPTY",
    "LOCK_REJECTED",
    "LOCK_SCORE",
    "Refusals",
    "TIMED_CODES",
    "az_locative",
    "backdated_deadline",
    "cell_message",
    "elapsed_text",
    "empty_anchor",
    "empty_deadline",
    "empty_expired",
    "empty_message",
    "grid_cell",
    "is_backdated",
    "lesson_end",
    "mark_value",
    "message_templates",
    "saved_cells",
    "sent_marks",
    "refused_cell",
    "reply",
    "score_deadline",
    "score_message",
    "stamp",
]

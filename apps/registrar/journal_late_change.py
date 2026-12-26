"""Vaxtında seçilib serverə GEC çatan dəyişiklik (sahib 2026-12-24).

Müəllim 12:30-da q/b yazdı, 12:34-də i/e-yə dəyişdi; internet kəsildiyi üçün dəyişiklik 12:47-də çatdı və «15 dəqiqə
keçib» deyə yazılmadı. Kilid indi belə halda çatma anına yox, SEÇİLMƏ anına baxır (``mark_version.typed_at`` — vərəqin
xananı gördüyü server anı ilə məhdudlanır). Seçilmə anını brauzer göndərir, ona görə hədlər var:

* yalnız vaxt kilidi (15 dəq. / dərs sonu / i/e müddəti); RİM düzəlişi, köçürülmüş və bağlı jurnal — əvvəlki kimi;
* yalnız müəllimin ÖZ yazdığı xana və xananın son yazılışından SONRA seçilən dəyər;
* ən çox :data:`LATE_LIMIT` gecikmə; müəllimə yeni 15 dəqiqə açılmır (kilid saatı seçilmə anından sayılır);
* jurnal tarixçəsində «gec çatıb, … seçilib» qeydi qalır.

Kilidi hələ çatmamış gec qeydin də (yeni q/b, dəyişən dəyər) 15 dəqiqəsi SEÇİLMƏ anından sayılır (:func:`backdate`):
ekranda vaxtı bitib bağlanan xana internet qayıdanda yenidən 15 dəqiqəlik açılmasın.
"""

from __future__ import annotations

from dataclasses import replace
from datetime import timedelta

from django.utils import timezone
from django.utils.translation import pgettext

from apps.registrar import journal_edit_windows as windows
from core.rls import journal_unlock

LATE_LIMIT = timedelta(hours=2)
AUDIT_KEY = "chosen_at"
_TIMED = frozenset({"time", "presence", "score", "backdated"})


def check(mark, entry, *, now, actor_id, **rule):
    """``(kilid kodu, an)`` — vaxtında seçilib gec çatıbsa ``("", seçilmə anı)``, yoxsa adi kilid və ``now``."""
    lock = windows.mark_lock_reason(mark, now=now, **rule)
    typed = entry.get("typed_at")
    if typed is not None and not lock and mark.updated_at <= typed <= now:
        return "", typed
    if lock not in _TIMED or typed is None or actor_id is None or mark.entered_by_id != actor_id:
        return lock, now
    if not (now - LATE_LIMIT <= typed <= now) or typed < mark.updated_at:
        return lock, now
    if windows.mark_lock_reason(mark, now=typed, **rule):
        return lock, now
    return "", typed


def fresh(mark, entry, lesson, *, now):
    """Boş xananın seçilmə anı (``mark`` varsa — ``now``): dərs yaranandan əvvəl ola bilməz; vərəqin xananı nə vaxt
    gördüyü deyilməyibsə ən çox :data:`LATE_LIMIT` geri gedir (əl ilə düzəldilmiş sorğu dərsi «vaxtında» göstərməsin).
    """
    typed = entry.get("typed_at")
    if mark is not None or typed is None or typed >= now:
        return now
    if entry.get("seen_at") is None and typed < now - LATE_LIMIT:
        return now
    return min(now, max(typed, lesson.created_at)) if lesson.created_at else typed


def block_reason(rule, lesson, moment) -> str:
    """Boş xananın yazı qadağası SEÇİLMƏ anına görə (QA 2026-12-26): müəllim vaxtında yazıb, internet kəsildiyi üçün
    qeyd müddət bitəndən sonra çatıb. Hədd dolu xanadakı ilə eynidir — ən çox :data:`LATE_LIMIT` gecikmə."""
    reason = rule.block_reason(lesson)
    if not reason or moment >= rule.now or rule.now - moment > LATE_LIMIT:
        return reason
    chosen = replace(rule, now=moment, today=timezone.localdate(moment))
    return reason if chosen.block_reason(lesson) else ""


def backdate(marks, cells, *, now) -> None:
    """Yeni yazılan xanalar: gec çatıbsa ``created_at`` seçilmə anıdır (``auto_now_add`` çatma anını yazır)."""
    late = []
    for mark in marks:
        moment = fresh(None, cells[(mark.lesson_id, mark.enrollment_id)], mark.lesson, now=now)
        if moment < now:
            mark.created_at = moment
            late.append(mark)
    if late:
        with journal_unlock():
            type(late[0]).objects.bulk_update(late, ["created_at"], batch_size=500)


def note(moment, now) -> dict:
    """Audit dəyişikliyinə əlavə: ən azı 1 dəqiqə gec çatan xananın seçilmə anı."""
    return {} if now - moment < timedelta(minutes=1) else {AUDIT_KEY: timezone.localtime(moment).strftime("%H:%M")}


def label(change) -> str:
    """Tarixçə sətri üçün « · gec çatıb, 12:34 seçilib», yoxsa «»."""
    chosen = str(change.get(AUDIT_KEY) or "")
    if not chosen:
        return ""
    return " · " + pgettext("registrar.journal_history", "gec çatıb, %(t)s seçilib") % {"t": chosen}

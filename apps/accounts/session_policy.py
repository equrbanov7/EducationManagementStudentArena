"""Sessiya siyasəti: brauzer bağlananda çıxış, «brauzer açıq deyil» limiti, imtahan istisnası (sahib 2026-10-27).

Sahib: «müəllim brauzeri bağlayıb və ya kompüteri söndürüb yenidən açanda kabinetdən çıxmış olsun». İki qat:

1. **Sessiya kukisi brauzer bağlananda silinir** (``request.session.set_expiry(0)``) — runtime açarı
   ``session.browser_close_scope`` əhatəsindəki istifadəçilər üçün (defolt: müəllim + əməkdaş, tələbə yox).
   Açar dəyişəndə mövcud sessiyalar da növbəti sorğuda yeni qaydaya keçir.
2. **«Brauzer açıq deyil» limiti** (``session.presence_minutes``) — Chrome-un «qaldığım yerdən davam et»
   rejimi sessiya kukisini bərpa edir, yuxu rejimindəki noutbuk isə kukini heç silmir. Ona görə server son
   sorğunun vaxtını (``SEEN_KEY``) saxlayır; açıq səhifə ``static/js/core/session_keepalive.js`` ilə mütəmadi
   «buradayam» pingi göndərir. Bu limit qədər HEÇ BİR sorğu gəlməyibsə sessiya bitir.

«Məni yadda saxla» (sahib 2026-12-08): girişdə qutu işarələnib və istifadəçiyə icazə varsa (``remember_allowed``:
ümumi açar, rol əhatəsi, superadmin HEÇ VAXT) sessiyada :data:`REMEMBER_KEY` qeyd olunur. Belə sessiyaya yuxarıdakı
iki qat tətbiq olunmur; ömrü ``session.remember_days`` (mütləq tarix, sürüşmür), fəaliyyətsizlik limiti
``session.remember_inactivity_hours`` (``SessionTimeoutMiddleware``). Açar söndürüləndə / rol artıq əhatədə deyilsə
qeyd növbəti sorğuda silinir və sessiya adi qaydaya qayıdır. Parol dəyişikliyi (sessiya hash-i), blok və çıxış
yadda saxlanmış sessiyanı da adi sessiya kimi bitirir.

İmtahan istisnası: zal bileti sessiyada, imtahan-verən yol, başlanmış cəhd (``in_progress``, son 12 saat) və ya
aparıcının aktiv canlı imtahanı varsa sessiya HEÇ VAXT bu qatlarla (və fəaliyyətsizlik limiti ilə) bitirilmir.
Yoxlama yalnız çıxış qərarı anında edilir (nadir) — adi sorğuya sorğu (DB) əlavə etmir.
"""

from __future__ import annotations

import logging
from datetime import datetime, timedelta
from types import SimpleNamespace

from django.utils import timezone
from django.utils.translation import pgettext

logger = logging.getLogger(__name__)

_CTX = "accounts.session"

#: Son sorğunun vaxtı (fon pingi daxil) — «brauzer açıqdır» siqnalı (ISO mətn).
SEEN_KEY = "_ems_seen"
#: Sessiya bu qayda ilə bitəndə TƏZƏ anonim sessiyaya yazılan səbəb — giriş səhifəsi bir dəfə göstərir.
ENDED_KEY = "_ems_session_ended"
#: Hesab növü (tələbə / heyət) — sessiyada bir dəfə hesablanır (``{"uid": pk, "kind": ...}``).
KIND_KEY = "_ems_session_kind"
#: «Məni yadda saxla» ilə yaradılmış sessiya (``True``) — yalnız :func:`apply_remember` yazır.
REMEMBER_KEY = "_ems_remember"

REASON_IDLE = "idle"
REASON_PRESENCE = "presence"

_EXAM_ATTEMPT_WINDOW = timedelta(hours=12)
_LIVE_SESSION_WINDOW = timedelta(hours=6)


def parse_stamp(raw):
    if isinstance(raw, datetime):
        return raw
    if isinstance(raw, str):
        try:
            return datetime.fromisoformat(raw)
        except ValueError:
            return None
    return None


def _session_settings():
    from core import runtime_settings_session

    return runtime_settings_session


def session_kind(request, user) -> str:
    """'student' | 'staff' — sessiyada keşlənir (ilk sorğuda bir dəfə üzvlük sorğusu)."""
    session = request.session
    cached = session.get(KIND_KEY)
    if isinstance(cached, dict) and cached.get("uid") == user.pk and cached.get("kind") in ("student", "staff"):
        return cached["kind"]
    from apps.accounts.network_zone import account_kind

    # Hesab növü sessiyanın SAHİBİNƏ aiddir (view-as hədəfinə yox); giriş siqnalında ``request.user`` hələ yoxdur.
    actor = SimpleNamespace(user=user, organization=None, is_view_as=False)
    kind = "student" if account_kind(actor) == "student" else "staff"
    session[KIND_KEY] = {"uid": user.pk, "kind": kind}
    return kind


def remember_at_login(request, user) -> None:
    """``user_logged_in``: hesab növü və brauzer-bağlanma rejimi GİRİŞ anında yazılır — sonrakı sorğular sorğusuz."""
    if request is None or getattr(request, "session", None) is None or user is None:
        return
    try:
        session_kind(request, user)
        apply_browser_close(request, user)
    except Exception:  # noqa: BLE001 — giriş heç vaxt bu optimallaşdırmaya görə pozulmasın (middleware təkrar edir)
        logger.warning("session_policy: login-time kind lookup failed", exc_info=True)


def _is_superadmin(request, user) -> bool:
    """Superadmin faktı: admin 2FA qapısının sessiyaya yazdığı fakt, yoxdursa hesablanır və yazılır (bir dəfə)."""
    from core.access_facts import FACT_SUPERADMIN, cached_access_facts, remember_access_facts
    from core.permissions import is_superadmin_user

    cached = cached_access_facts(request.session, user.pk).get(FACT_SUPERADMIN)
    if isinstance(cached, bool):
        return cached
    value = is_superadmin_user(user)
    remember_access_facts(request, user, **{FACT_SUPERADMIN: value})
    return value


def remember_allowed(request, user) -> bool:
    """«Məni yadda saxla» bu istifadəçiyə icazəlidirmi: ümumi açar + rol əhatəsi; superadmin HEÇ VAXT."""
    rs = _session_settings()
    if not rs.remember_enabled() or _is_superadmin(request, user):
        return False
    scope = rs.remember_scope()
    if scope == rs.REMEMBER_ALL:
        return True
    is_student = session_kind(request, user) == "student"
    return is_student if scope == rs.REMEMBER_STUDENTS else not is_student


def remember_offered(audience: str) -> bool:
    """Giriş səhifəsində qutu göstərilsinmi (portal: «student» / «staff»); son qərar girişdə ``remember_allowed``."""
    rs = _session_settings()
    if not rs.remember_enabled():
        return False
    scope = rs.remember_scope()
    if scope == rs.REMEMBER_STUDENTS:
        return audience == "student"
    if scope == rs.REMEMBER_STAFF:
        return audience != "student"
    return True


def apply_remember(request, user, wanted) -> bool:
    """Girişdən SONRA (``login()`` sessiyanı yeniləyib): seçim + icazə varsa sessiya uzunömürlü olur.

    Ömür mütləq tarixdir (``set_expiry(datetime)``) — sorğular onu uzatmır; kuki ``Secure``/``HttpOnly``/
    ``SameSite`` bayraqları Django-nun sessiya ayarlarından gəlir (dəyişmir).
    """
    session = request.session
    if wanted and remember_allowed(request, user):
        session[REMEMBER_KEY] = True
        session.set_expiry(timezone.now() + timedelta(seconds=_session_settings().remember_seconds()))
        return True
    if session.pop(REMEMBER_KEY, None):
        session.set_expiry(None)
        apply_browser_close(request, user)
    return False


def remembered(request, user) -> bool:
    """Bu sorğuda sessiya yadda saxlanmış sayılırmı; icazə artıq yoxdursa qeyd silinir (adi qaydaya qayıdır)."""
    session = request.session
    if not session.get(REMEMBER_KEY):
        return False
    if remember_allowed(request, user):
        return True
    session.pop(REMEMBER_KEY, None)
    session.set_expiry(None)
    return False


def in_scope(request, user) -> bool:
    """Brauzer-bağlanma + «brauzer açıq deyil» qaydaları bu istifadəçiyə aiddirmi (yadda saxlanmış sessiyaya yox)."""
    if request.session.get(REMEMBER_KEY):
        return False
    rs = _session_settings()
    scope = rs.browser_close_scope()
    if scope == rs.SCOPE_OFF:
        return False
    if scope == rs.SCOPE_ALL:
        return True
    return session_kind(request, user) != "student"


def presence_seconds(request, user) -> int:
    """Bu istifadəçi üçün «brauzer açıq deyil» limiti (saniyə); 0 — tətbiq olunmur."""
    seconds = _session_settings().presence_seconds()
    if not seconds or not in_scope(request, user):
        return 0
    return seconds


def heartbeat_seconds(presence: int) -> int:
    """Açıq səhifənin ping intervalı: limitin ~1/4-i (60…300 san.); limit yoxdursa 10 dəq. (yalnız CSRF/aşkarlama)."""
    if not presence:
        return 600
    return max(60, min(300, presence // 4))


def apply_browser_close(request, user) -> None:
    """Sessiya kukisinin brauzer-bağlanma rejimini runtime açarına uyğunlaşdırır (yalnız fərq olanda yazır)."""
    session = request.session
    wanted = in_scope(request, user)
    if wanted and not session.get_expire_at_browser_close():
        session.set_expiry(0)
    elif not wanted and session.get("_session_expiry") == 0:
        session.set_expiry(None)


def exam_in_progress(request, user) -> bool:
    """İmtahan gedişindədirmi — onda sessiya bu middleware tərəfindən bitirilmir."""
    from apps.accounts.middleware_center_exam import CENTER_SESSION_KEY, is_center_exam_path

    if request.session.get(CENTER_SESSION_KEY):
        return True
    if is_center_exam_path(request, request.path):
        return True
    from django.apps import apps as django_apps

    from core.rls import bypass_rls

    now = timezone.now()
    attempt_model = django_apps.get_model("exams", "ExamAttempt")
    live_model = django_apps.get_model("live_exam", "LiveSession")
    live_states = (live_model.STATE_LOBBY, live_model.STATE_QUESTION, live_model.STATE_REVEAL)
    with bypass_rls():
        # «Qaralama saxla» cəhdi `draft` statusuna keçirir — o da gedən imtahandır (2026-10-27).
        if attempt_model.objects.filter(
            user=user, status__in=("in_progress", "draft"), started_at__gte=now - _EXAM_ATTEMPT_WINDOW
        ).exists():
            return True
        return live_model.objects.filter(
            host_user=user, state__in=live_states, created_at__gte=now - _LIVE_SESSION_WINDOW
        ).exists()


def ended_message(reason: str) -> str:
    if reason == REASON_PRESENCE:
        return pgettext(
            _CTX,
            "Brauzer bağlandığı və ya kompüter söndüyü üçün sessiyanız təhlükəsizlik məqsədilə başa çatdı. "
            "Davam etmək üçün yenidən daxil olun.",
        )
    return pgettext(
        _CTX,
        "Uzun müddət heç bir əməliyyat edilmədiyi üçün sessiyanız başa çatdı. Davam etmək üçün yenidən daxil olun.",
    )


def pop_ended_notice(request) -> str:
    """Giriş səhifəsi üçün: sessiya qayda ilə bitibsə izah mətni (bir dəfə), yoxdursa boş."""
    session = getattr(request, "session", None)
    if session is None:
        return ""
    reason = session.pop(ENDED_KEY, None)
    return ended_message(reason) if reason in (REASON_IDLE, REASON_PRESENCE) else ""


__all__ = [
    "ENDED_KEY",
    "KIND_KEY",
    "REASON_IDLE",
    "REASON_PRESENCE",
    "REMEMBER_KEY",
    "SEEN_KEY",
    "apply_browser_close",
    "apply_remember",
    "ended_message",
    "exam_in_progress",
    "heartbeat_seconds",
    "in_scope",
    "parse_stamp",
    "pop_ended_notice",
    "presence_seconds",
    "remember_allowed",
    "remember_at_login",
    "remember_offered",
    "remembered",
    "session_kind",
]

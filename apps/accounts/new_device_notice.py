"""«Hesabınıza yeni cihazdan giriş edildi» — sistem bildirişi (sahib 2026-12-22; yalnız sistem daxilində, e-poçt yox).

Nə vaxt: parol ilə UĞURLU girişdən sonra (``LoginView.form_valid``), cihaz bu hesab üçün əvvəl görünməyibsə. View-as
başlanğıcı, imtahan zalının PIN girişi, «Məni yadda saxla» ilə bərpa olunan sessiya — giriş deyil, bildiriş yoxdur.

Cihaz necə tanınır (:class:`~apps.accounts.login_device_models.KnownLoginDevice`):

1. Giriş səhifəsinin uzunömürlü imzalı kukisi (``ems_auth_device``) — onun heşi hesabın sətirlərində varsa, tanışdır.
2. Ehtiyat: brauzer ailəsi + əməliyyat sistemi + şəbəkə prefiksi (IPv4 /16, IPv6 /48) heşi — kuki silinsə də eyni
   brauzer eyni şəbəkədən yenə tanış sayılır (yeni kuki səssizcə yadda saxlanır).

Spam olmasın:

* Funksiya işə düşəndən sonra hər hesabın İLK girişi «baza»dır — cihaz yazılır, bildiriş getmir.
* Əvvəlki bildirişdən 1 dəqiqə keçməyibsə yeni bildiriş getmir (cihaz yenə yazılır).
* «Sistem tənzimləmələri»: tələbələr / heyət üçün ayrıca açar (``core.runtime_settings_login_guard``); söndürüləndə
  cihaz yenə yazılır, bildiriş getmir.

Xərc: girişdə hesabın sətirlərinə BİR indeksli sorğu (``user_id`` — unikal indeksin prefiksi), tanış cihazda gündə ən
çox bir ``UPDATE``, yeni cihazda bir ``INSERT`` (+ bildiriş). Xəta girişi heç vaxt pozmur. Saxlama: 180 gün
görünməyən cihaz gecəlik silinir (:func:`purge_stale_devices`).
"""

from __future__ import annotations

import hashlib
import ipaddress
import logging
from datetime import timedelta

from django.db import transaction
from django.urls import reverse
from django.utils import timezone

logger = logging.getLogger(__name__)

CTX = "accounts.new_device"

OUTCOME_SKIPPED = "skipped"
OUTCOME_BASELINE = "baseline"
OUTCOME_KNOWN = "known"
OUTCOME_KNOWN_FINGERPRINT = "known_fingerprint"
OUTCOME_SILENT = "new_silent"
OUTCOME_NOTIFIED = "notified"
OUTCOME_ERROR = "error"

#: Əvvəlki bildirişdən bu müddət keçməyibsə yeni bildiriş getmir.
NOTICE_COOLDOWN = timedelta(minutes=1)
#: Tanış cihazın ``last_seen_at``-i ən çox bu aralıqla yenilənir (hər girişdə UPDATE olmasın).
TOUCH_INTERVAL = timedelta(hours=12)
#: Bir hesabda saxlanan cihaz sayı tavanı — köhnələr silinir.
MAX_DEVICES = 30
#: Saxlama müddəti — bu qədər görünməyən cihaz unudulur.
RETENTION_DAYS = 180
_UA_MAX = 512


def _sha(text: str) -> str:
    return hashlib.sha256(text.encode("utf-8")).hexdigest()


def network_prefix(ip_text: str) -> str:
    """IPv4 /16 və ya IPv6 /48 şəbəkəsi (ehtiyat əlamət üçün); yararsız IP — boş."""
    try:
        address = ipaddress.ip_address((ip_text or "").strip())
    except ValueError:
        return ""
    prefix = 16 if address.version == 4 else 48
    return str(ipaddress.ip_network(f"{address}/{prefix}", strict=False))


def masked_ip(ip_text: str) -> str:
    """«37.61.x.x» / «2a02:4780:…» — tam IP göstərilmir."""
    try:
        address = ipaddress.ip_address((ip_text or "").strip())
    except ValueError:
        return ""
    if address.version == 4:
        first, second, *_rest = str(address).split(".")
        return f"{first}.{second}.x.x"
    groups = address.exploded.split(":")
    return f"{groups[0].lstrip('0') or '0'}:{groups[1].lstrip('0') or '0'}:…"


def device_label(user_agent: str) -> str:
    """«Chrome · Windows» — brauzer və əməliyyat sistemi (tanınmayan hissə «Digər»)."""
    from .services import login_stats_traits as traits

    browsers, systems = traits.browser_labels(), traits.system_labels()
    browser = str(browsers.get(traits.browser_key(user_agent), ""))
    system = str(systems.get(traits.system_key(user_agent), ""))
    return " · ".join(part for part in (browser, system) if part)[:120]


def fingerprint(user_agent: str, ip_text: str) -> str:
    from .services import login_stats_traits as traits

    prefix = network_prefix(ip_text)
    if not prefix and not user_agent:
        return ""
    return _sha("|".join((traits.browser_key(user_agent), traits.system_key(user_agent), prefix)))


def _account_kind(request, user) -> str:
    from .session_policy import session_kind

    try:
        return session_kind(request, user)
    except Exception:  # noqa: BLE001 — növ bilinməsə heyət sayılır (bildiriş açarı)
        return "staff"


def _notice_enabled(request, user) -> bool:
    from core import runtime_settings_login_guard as guard

    return guard.new_device_notice_enabled(_account_kind(request, user))


def on_login(request, user, *, device_id: str) -> str:
    """Uğurlu parol girişindən sonra çağırılır; nəticə kodunu qaytarır (testlər və log üçün). Heç vaxt xəta atmır."""
    if user is None or not getattr(user, "pk", None) or not device_id:
        return OUTCOME_SKIPPED
    if getattr(request, "is_view_as", False):
        return OUTCOME_SKIPPED
    try:
        with transaction.atomic():
            return _record(request, user, device_id)
    except Exception:  # noqa: BLE001 — bildiriş girişi pozmamalıdır
        logger.warning("new_device_notice: record failed", exc_info=True)
        return OUTCOME_ERROR


def _record(request, user, device_id: str) -> str:
    from core.rls import bypass_rls
    from core.utils import get_client_ip

    from .login_device_models import KnownLoginDevice

    now = timezone.now()
    user_agent = (request.META.get("HTTP_USER_AGENT") or "")[:_UA_MAX]
    ip_text = get_client_ip(request) or ""
    device_hash = _sha(device_id)
    print_hash = fingerprint(user_agent, ip_text)
    label = device_label(user_agent)
    with bypass_rls():
        rows = list(
            KnownLoginDevice.objects.filter(user_id=user.pk).values(
                "id", "device_hash", "fingerprint", "last_seen_at", "notified_at"
            )
        )
        if not rows:
            _insert(user, device_hash, print_hash, label, now)
            return OUTCOME_BASELINE
        same = next((row for row in rows if row["device_hash"] == device_hash), None)
        if same is not None:
            if now - same["last_seen_at"] >= TOUCH_INTERVAL or same["fingerprint"] != print_hash:
                KnownLoginDevice.objects.filter(pk=same["id"]).update(
                    last_seen_at=now, fingerprint=print_hash, label=label
                )
            return OUTCOME_KNOWN
        known_print = bool(print_hash) and any(row["fingerprint"] == print_hash for row in rows)
        recent_notice = any(row["notified_at"] and now - row["notified_at"] < NOTICE_COOLDOWN for row in rows)
        notify = not known_print and not recent_notice and _notice_enabled(request, user)
        _insert(user, device_hash, print_hash, label, now, notified=notify)
        _trim(user, rows)
    if known_print:
        return OUTCOME_KNOWN_FINGERPRINT
    if not notify:
        return OUTCOME_SILENT
    _send_notice(request, user, label=label, ip_text=ip_text, now=now)
    return OUTCOME_NOTIFIED


def _insert(user, device_hash, print_hash, label, now, *, notified=False):
    from .login_device_models import KnownLoginDevice

    KnownLoginDevice.objects.bulk_create(
        [
            KnownLoginDevice(
                user_id=user.pk,
                device_hash=device_hash,
                fingerprint=print_hash,
                label=label,
                last_seen_at=now,
                notified_at=now if notified else None,
            )
        ],
        ignore_conflicts=True,  # eyni anda iki giriş (iki tab) — unikal indeks ikincini səssizcə keçir
    )


def _trim(user, rows):
    """Tavanı keçən köhnə cihazları sil (yeni sətir artıq yazılıb)."""
    if len(rows) + 1 <= MAX_DEVICES:
        return
    from .login_device_models import KnownLoginDevice

    oldest = sorted(rows, key=lambda row: row["last_seen_at"])[: len(rows) + 1 - MAX_DEVICES]
    KnownLoginDevice.objects.filter(user_id=user.pk, pk__in=[row["id"] for row in oldest]).delete()


def _network_text(request):
    from apps.notifications.public import LText
    from core.network_zone import ZONE_INTERNAL, request_network_zone

    if request_network_zone(request) == ZONE_INTERNAL:
        return LText("universitet şəbəkəsi", CTX)
    return LText("kənar şəbəkə", CTX)


def _send_notice(request, user, *, label, ip_text, now):
    from apps.notifications.public import LText, create_notification

    when = timezone.localtime(now).strftime("%d.%m.%Y %H:%M")
    message = LText(
        "Tarix: %(when)s. Cihaz: %(device)s. Şəbəkə: %(network)s (%(ip)s). Bu siz deyilsinizsə, dərhal parolunuzu "
        "dəyişin və Rəqəmsal İnkişaf Mərkəzinə müraciət edin.",
        CTX,
        when=when,
        device=label or "—",
        network=_network_text(request),
        ip=masked_ip(ip_text) or "—",
    )
    link = f"{reverse('accounts:profile')}?section=change-password"
    create_notification(
        recipient=user,
        title=LText("Hesabınıza yeni cihazdan giriş edildi", CTX),
        message=message,
        link=link,
        metadata={"kind": "new_device_login", "link_label": LText("Parolu dəyiş", CTX)},
    )


def purge_stale_devices(*, now=None, batch_size=5000, time_budget=180.0, scope=None) -> int:
    """:data:`RETENTION_DAYS` gün görünməyən cihazları sil → silinən say (gecəlik, ``accounts`` retention)."""
    from core.batch_purge import purge_in_batches

    from .login_device_models import KnownLoginDevice

    cutoff = (now or timezone.now()) - timedelta(days=RETENTION_DAYS)
    return purge_in_batches(
        KnownLoginDevice.objects.filter(last_seen_at__lt=cutoff),
        batch_size=batch_size,
        time_budget=time_budget,
        scope=scope,
        label="accounts_knownlogindevice",
    )


__all__ = [
    "MAX_DEVICES",
    "NOTICE_COOLDOWN",
    "OUTCOME_BASELINE",
    "OUTCOME_ERROR",
    "OUTCOME_KNOWN",
    "OUTCOME_KNOWN_FINGERPRINT",
    "OUTCOME_NOTIFIED",
    "OUTCOME_SILENT",
    "OUTCOME_SKIPPED",
    "RETENTION_DAYS",
    "device_label",
    "fingerprint",
    "masked_ip",
    "network_prefix",
    "on_login",
    "purge_stale_devices",
]

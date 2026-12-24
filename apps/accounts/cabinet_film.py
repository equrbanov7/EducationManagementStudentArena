"""Məcburi kabinet videosu — siyasət (sahib 2026-12-21).

Sahib: «hər gün qeyd et; 4 gün içində baxılmasa 5-ci gün davam etmək olmayacaq, ancaq videoya baxdıqdan sonra davam
edə bilərlər; prorektor, rektor — rəhbərlik azaddır, digərlərinə məcbur et».

Bu modul YEGANƏ mənbədir: kimə məcburidir, hansı filmə baxmalıdır, neçə gün qalıb, baxış necə sayılır. Qapı
(``middleware_cabinet_film``), səhifə (``views/cabinet_film``) və RİM siyahısı (``services/cabinet_film_watch``)
buradan oxuyur. Açarlar: ``core.runtime_settings_cabinet_film`` («Sistem tənzimləmələri»).

QAYDALAR

* Hər kəs yalnız ƏSAS rolunun filminə baxır (əsas üzvlük birinci; onun filmi yoxdursa növbəti rolu).
* Tyutor / laborant həm də müəllimdirsə, əsas rolu tyutorluq / laborantlıqdır — hansı üzvlüyün «əsas» qeyd
  olunmasından asılı olmayaraq (sahib 2026-12-22). FAQ pleyeri də eyni sıra ilə qurulur (``desk_role_first``).
* RİM rəhbərinin söndürdüyü iş rolundan BİRİ olan hesab bütövlükdə azaddır — dərs desə də, başqa vəzifəsi olsa da
  (sahib 2026-12-25). Yalnız «Tələbə» və «Müəllim» açarı başqa rolu azad etmir: onlar öz filmini söndürür.
* Rəhbərlik defolt olaraq söndürülüb, yəni eyni qayda ilə azaddır; superuser, QA / quiz test hesabları, ilk-giriş axınındakı
  və aktiv olmayan hesablar da (``profile_completion.is_exempt_user``).
* Film yoxdursa (rolun yeni videosu çəkilməyib və ya fayl serverdə yoxdur) heç kim SAXLANMIR.
* Müddət ilk kabinet açılışından başlayır və həmin gün də sayılır: ``days=4`` → 4 gün açıq, 5-ci gün bağlı.
* Baxışı SERVER sayır: brauzer hər ~15 saniyədən bir mövqe göndərir, server isə keçən real vaxtdan (ən çox ×1,5
  sürət) artığını qəbul etmir. İrəli çəkmək mövqeyi artırmır.

Sorğu büdcəsi: söndürülübsə / azad roldursa SIFIR; əks halda vəziyyət sessiyada qısa müddətə keşlənir.
"""

from __future__ import annotations

import datetime as dt
import time
from dataclasses import dataclass
from functools import lru_cache

from django.db import IntegrityError, transaction
from django.utils import timezone

from core import runtime_settings_cabinet_film as config

from . import profile_completion

#: Yeni formatlı (danışan) filmi olan rollar — ``tools/tutorials/films/install.py`` ``FILM_ROLES`` ilə eyni.
#: Köhnə «düymə-düymə» turlar məcburi edilmir; rolun yeni filmi yüklənəndə açarı bura əlavə olunur.
FILM_ROLES = frozenset(
    {
        "telebe",
        "muellim",
        "lab_assistant",
        "chair_head",
        "teaching_office_head",
        "exam_center_head",
        "dean",
        "vice_dean",
        "dean_office_assistant",
        "tutor",
        "program_coordinator",
        "hr",
        "accountant",
        "student_services",
        "rector",
        "ikt_rehber",
        "monitoring_head",
        "monitoring_staff",
        "admin_unit_head",
        "exam_center_staff",
        "teaching_office_staff",
        "rim_staff",
        "quality_control_head",
        "quality_control_staff",
        "foreign_students_head",
        "foreign_students_staff",
    }
)
#: Üzvlük rolu → tənzimləmə rolu (eyni kabinet, eyni film).
ROLE_ALIASES = {"lead_student": "student", "assistant": "lab_assistant"}
#: Tənzimləmə rolu → film açarı (fərqli olanlar).
FILM_KEYS = {"student": "telebe", "teacher": "muellim"}

#: Müəllimlikdən əvvəl gələn iş rolları (sahib 2026-12-22): «tyutor müəllimdirsə birinci tyutor, laborant
#: müəllimdirsə birinci laborantlığı göstər».
DESK_ROLES = frozenset({"tutor", "lab_assistant", "assistant", "dean_office_assistant"})
TEACHER_ROLES = frozenset({"teacher", "muellim"})
#: Söndürüləndə yalnız öz filmini söndürən kütləvi rollar (tyutor-müəllim tyutor filminə yenə baxır).
OWN_FILM_ONLY = frozenset({"student", "teacher"})

SESSION_STATE = "cabinet_film_state"
SESSION_LATER = "cabinet_film_later"
STATE_TTL = 120
DONE_TTL = 600

MAX_SPEED = 1.5
#: Bir siqnalla sayılan ən uzun fasilə (şəbəkə kəsiləndə bufer oynamağa davam edir). Siqnal 15 saniyədən birdir;
#: böyük hədd (900) bütün filmi tək siqnalla bitirməyə imkan verirdi (review 2026-12-21).
MAX_BEAT_GAP = 120
#: Son saniyələrdə ``ended`` siqnalı itə bilər — film bu qədər qalanda baxılmış sayılır.
END_TOLERANCE = 5


@dataclass(frozen=True)
class FilmState:
    film: str
    done: bool
    started_on: dt.date
    grace_until: dt.datetime | None = None

    @property
    def closes_on(self) -> dt.date:
        return self.started_on + dt.timedelta(days=config.days())

    @property
    def days_left(self) -> int:
        """Bu gün də daxil olmaqla kabinetin açıq qaldığı gün sayı (0 — vaxt bitib)."""
        return max(0, (self.closes_on - timezone.localdate()).days)

    @property
    def overdue(self) -> bool:
        return not self.done and self.days_left == 0

    @property
    def grace_active(self) -> bool:
        return self.grace_until is not None and self.grace_until > timezone.now()

    @property
    def blocked(self) -> bool:
        return self.overdue and not self.grace_active

    @property
    def grace_available(self) -> bool:
        return self.blocked and self.grace_until is None and config.grace_hours() > 0


# ── Film ────────────────────────────────────────────────────────────────────


def guide_for(film: str):
    from .views.profile.faq_catalog import BUILTIN_BY_KEY
    from .views.profile.faq_tours import tour_key

    return BUILTIN_BY_KEY.get(tour_key(film))


@lru_cache(maxsize=64)
def film_duration(film: str) -> float:
    """Filmin uzunluğu; kataloqda və ya diskdə yoxdursa ``0`` (məcburi edilmir)."""
    if film not in FILM_ROLES:
        return 0.0
    from .views.profile.faq_catalog import media_metadata
    from .views.profile.faq_media import BUILTIN_DIR

    guide = guide_for(film)
    if guide is None or not (BUILTIN_DIR / f"{guide.video}.mp4").is_file():
        return 0.0
    return float(media_metadata().get(guide.video, {}).get("duration") or 0)


# ── Kimə ────────────────────────────────────────────────────────────────────


def _role_names(memberships) -> list[str]:
    """Aktiv üzvlüklərin rolları — əsas üzvlük birinci, sonra yüksək səviyyə."""
    rows = []
    for membership in memberships or ():
        role = getattr(membership, "role", None)
        if role is None or not getattr(membership, "is_active", True) or not getattr(role, "is_active", True):
            continue
        rows.append((not membership.is_primary, -(role.level or 0), role.name))
    return film_order(rows)


def film_order(rows) -> list[str]:
    names = []
    for _secondary, _level, name in sorted(rows):
        name = ROLE_ALIASES.get(name, name)
        if name not in names:
            names.append(name)
    return desk_role_first(names)


def desk_role_first(names) -> list[str]:
    """Tyutor / laborant rolu varsa müəllim rolu onların dərhal arxasına keçir; qalan sıra dəyişmir."""
    names = list(names)
    desk = [index for index, name in enumerate(names) if name in DESK_ROLES]
    if not desk:
        return names
    head, tail = names[: desk[-1] + 1], names[desk[-1] + 1 :]
    teaching = [name for name in head if name in TEACHER_ROLES]
    return [name for name in head if name not in TEACHER_ROLES] + teaching + tail


def film_for_roles(names) -> str:
    """Rollar (əsas birinci) → məcburi filmin açarı; azaddırsa ``""``."""
    names = list(names)
    if any(
        name in config.ROLE_LABELS and name not in OWN_FILM_ONLY and not config.role_required(name) for name in names
    ):
        return ""
    for name in names:
        film = FILM_KEYS.get(name, name)
        if config.role_required(name) and film_duration(film):
            return film
    return ""


def required_film(request) -> str:
    """Bu sorğunun istifadəçisi üçün məcburi film (sıfır sorğu: üzvlüklər middleware-dən gəlir)."""
    if getattr(request, "is_view_as", False) or not config.enabled():
        return ""
    organization = getattr(request, "organization", None)
    user = getattr(request, "user", None)
    if organization is None or profile_completion.is_exempt_user(user):
        return ""
    return film_for_roles(_role_names(getattr(request, "org_memberships", None)))


# ── Vəziyyət ────────────────────────────────────────────────────────────────


def _model():
    from .models import CabinetFilmProgress

    return CabinetFilmProgress


def progress_row(request, film: str):
    """Baxış qeydi; yoxdursa yaradır (müddət bu gündən başlayır). Film dəyişibsə mövqe sıfırlanır."""
    Progress = _model()
    lookup = {"organization": request.organization, "user": request.user}
    row = Progress.objects.filter(**lookup).first()
    if row is None:
        try:
            with transaction.atomic():
                row = Progress.objects.create(**lookup, film=film, started_on=timezone.localdate())
        except IntegrityError:  # paralel sorğu — sətir artıq var
            row = Progress.objects.get(**lookup)
    if row.film != film and not is_done(row):
        row.film, row.position, row.last_beat_at = film, 0, None
        row.save(update_fields=["film", "position", "last_beat_at"])
    return row


def is_done(row) -> bool:
    return row.completed_at is not None or row.exempted_at is not None


def state_of(row, film: str) -> FilmState:
    return FilmState(film=film, done=is_done(row), started_on=row.started_on, grace_until=row.grace_until)


def remember(request, state: FilmState) -> None:
    session = getattr(request, "session", None)
    if session is None:
        return
    session[SESSION_STATE] = {
        "u": request.user.pk,
        "o": str(request.organization.pk),
        "f": state.film,
        "d": state.done,
        "s": state.started_on.isoformat(),
        "g": state.grace_until.isoformat() if state.grace_until else "",
        "at": int(time.time()),
    }


def _cached(request, film: str) -> FilmState | None:
    raw = getattr(request, "session", {}).get(SESSION_STATE)
    if not isinstance(raw, dict) or raw.get("u") != request.user.pk or raw.get("o") != str(request.organization.pk):
        return None
    ttl = DONE_TTL if raw.get("d") else STATE_TTL
    if raw.get("f") != film or not 0 <= time.time() - raw.get("at", 0) < ttl:
        return None
    grace = raw.get("g")
    return FilmState(
        film=film,
        done=bool(raw.get("d")),
        started_on=dt.date.fromisoformat(raw["s"]),
        grace_until=dt.datetime.fromisoformat(grace) if grace else None,
    )


def state_for(request) -> FilmState | None:
    """Sorğunun vəziyyəti; ``None`` — bu istifadəçiyə aid deyil. Sorğu ömründə bir dəfə hesablanır."""
    if hasattr(request, "_cabinet_film_state"):
        return request._cabinet_film_state
    film = required_film(request)
    state = None
    if film:
        state = _cached(request, film)
        if state is None:
            state = state_of(progress_row(request, film), film)
            remember(request, state)
    request._cabinet_film_state = state
    return state


# ── Baxış ───────────────────────────────────────────────────────────────────


def record_beat(row, position: float, *, starting: bool = False, now=None) -> bool:
    """Brauzerin mövqe siqnalı. ``True`` — film məhz indi tam baxılıb. Sətir çağıranda kilidlidir.

    ``starting`` (oynatma başladı) yalnız saatı işə salır: fasilədə keçən vaxt baxış sayılmır.
    """
    now = now or timezone.now()
    if is_done(row):
        return False
    duration = film_duration(row.film)
    if not starting and row.last_beat_at is not None and duration:
        elapsed = min(max((now - row.last_beat_at).total_seconds(), 0), MAX_BEAT_GAP)
        allowed = row.position + elapsed * MAX_SPEED + min(2.0, elapsed / 2)
        row.position = max(row.position, min(float(position), allowed, duration))
    row.last_beat_at = now
    finished = bool(duration) and row.position >= duration - END_TOLERANCE
    if finished:
        row.position, row.completed_at = duration, now
    row.save(update_fields=["position", "last_beat_at", "completed_at"])
    return finished


def take_grace(row, now=None) -> bool:
    """Bir dəfəlik möhlət. ``False`` — artıq istifadə edilib və ya kabinet bağlı deyil."""
    state = state_of(row, row.film)
    if not state.grace_available:
        return False
    row.grace_until = (now or timezone.now()) + dt.timedelta(hours=config.grace_hours())
    row.save(update_fields=["grace_until"])
    return True


def postponed_today(request) -> bool:
    return request.session.get(SESSION_LATER) == timezone.localdate().isoformat()


def postpone_today(request) -> None:
    request.session[SESSION_LATER] = timezone.localdate().isoformat()

"""«Məcburi video təlimat» — «Sistem tənzimləmələri» qrupu (sahib 2026-12-21).

Sahib: «4 gün içində baxılmasa 5-ci gün davam etmək olmayacaq, ancaq videoya baxdıqdan sonra; bunu özüm də sistemdə
tənzimləyə bilim; prorektor, rektor — rəhbərlik azaddır, digərlərinə məcbur et».

Qaydalar :mod:`apps.accounts.cabinet_film`-dədir; burada yalnız RİM rəhbərinin dəyişdiyi açarlar və onların OXU
NÖQTƏLƏRİ var (çağıranlar açarları birbaşa oxumur):

* ``cabinet_film.enabled`` — bütün axın (qəza açarı);
* ``cabinet_film.days`` — kabinetin açıq qaldığı gün sayı (defolt 4: 5-ci gün bağlanır);
* ``cabinet_film.grace_hours`` — bağlanandan sonra bir dəfəlik möhlət (0 — möhlət yoxdur);
* ``cabinet_film.role.<rol>`` — bu rola məcburidirmi (rəhbərlik defolt olaraq azaddır). Söndürülmüş iş rolu hesabı
  bütövlükdə azad edir, «Tələbə» / «Müəllim» yalnız öz filmini (qayda: ``apps.accounts.cabinet_film``).

``Spec`` sinfi IMPORT EDİLMİR (dövri import olmasın) — ``runtime_settings`` onu :func:`register`-ə ötürür.
"""

from __future__ import annotations

from django.conf import settings
from django.utils.translation import pgettext_lazy

_CTX = "core.runtime_settings"

GROUP = ("cabinet_film", pgettext_lazy(_CTX, "Məcburi video təlimat"))

KEY_ENABLED = "cabinet_film.enabled"
KEY_DAYS = "cabinet_film.days"
KEY_GRACE_HOURS = "cabinet_film.grace_hours"
ROLE_PREFIX = "cabinet_film.role."

#: Rəhbərlik — bu rolların açarı defolt olaraq söndürülüb.
LEADERSHIP_ROLES = ("rector", "vice_rector", "board_chair", "trustee")

#: Rol → ad. Sıra tənzimləmə səhifəsindəki sıradır.
ROLES = (
    ("student", pgettext_lazy(_CTX, "Tələbə")),
    ("teacher", pgettext_lazy(_CTX, "Müəllim")),
    ("lab_assistant", pgettext_lazy(_CTX, "Laborant və assistent")),
    ("chair_head", pgettext_lazy(_CTX, "Kafedra müdiri")),
    ("dean", pgettext_lazy(_CTX, "Dekan")),
    ("vice_dean", pgettext_lazy(_CTX, "Dekan müavini")),
    ("dean_office_assistant", pgettext_lazy(_CTX, "Dekanlıq laborantı")),
    ("tutor", pgettext_lazy(_CTX, "Tyutor")),
    ("program_coordinator", pgettext_lazy(_CTX, "Proqram koordinatoru")),
    ("teaching_office_head", pgettext_lazy(_CTX, "Tədris şöbəsinin rəhbəri")),
    ("teaching_office_staff", pgettext_lazy(_CTX, "Tədris şöbəsinin əməkdaşı")),
    ("exam_center_head", pgettext_lazy(_CTX, "İmtahan mərkəzinin rəhbəri")),
    ("exam_center_staff", pgettext_lazy(_CTX, "İmtahan mərkəzinin əməkdaşı")),
    ("monitoring_head", pgettext_lazy(_CTX, "Monitorinq şöbəsinin müdiri")),
    ("monitoring_staff", pgettext_lazy(_CTX, "Monitorinq şöbəsinin əməkdaşı")),
    ("quality_control_head", pgettext_lazy(_CTX, "Keyfiyyətə nəzarət şöbəsinin rəhbəri")),
    ("quality_control_staff", pgettext_lazy(_CTX, "Keyfiyyətə nəzarət əməkdaşı")),
    ("ikt_rehber", pgettext_lazy(_CTX, "RİM rəhbəri")),
    ("rim_staff", pgettext_lazy(_CTX, "RİM əməkdaşı")),
    ("hr", pgettext_lazy(_CTX, "İnsan resursları")),
    ("accountant", pgettext_lazy(_CTX, "Mühasib")),
    ("student_services", pgettext_lazy(_CTX, "Tələbə Xidmətləri Mərkəzi")),
    ("foreign_students_head", pgettext_lazy(_CTX, "Əcnəbi tələbələrlə iş şöbəsinin müdiri")),
    ("foreign_students_staff", pgettext_lazy(_CTX, "Əcnəbi tələbələrlə iş şöbəsinin əməkdaşı")),
    ("admin_unit_head", pgettext_lazy(_CTX, "İnzibati şöbə müdiri")),
    ("rector", pgettext_lazy(_CTX, "Rektor")),
    ("vice_rector", pgettext_lazy(_CTX, "Prorektor")),
    ("board_chair", pgettext_lazy(_CTX, "Qəyyumlar Şurasının sədri")),
    ("trustee", pgettext_lazy(_CTX, "Qəyyumlar Şurası üzvü")),
)
ROLE_LABELS = dict(ROLES)


def _role_spec(spec_cls, role, label):
    default = role not in LEADERSHIP_ROLES
    return spec_cls(
        ROLE_PREFIX + role, GROUP[0], "bool", lambda: default, label,
        pgettext_lazy(
            _CTX,
            "Yandırılıbsa bu rolda olanlar öz kabinetinin videosuna tam baxmalıdır. Rolun yeni videosu hələ "
            "yoxdursa, video yüklənənə qədər heç kim saxlanmır.",
        ),
    )  # fmt: skip


def build_specs(spec_cls) -> tuple:
    group = GROUP[0]
    return (
        spec_cls(
            KEY_ENABLED, group, "bool", lambda: bool(getattr(settings, "CABINET_FILM_GATE_ENABLED", True)),
            pgettext_lazy(_CTX, "Kabinet videosuna baxmaq məcburidir"),
            pgettext_lazy(
                _CTX,
                "Yandırılıbsa hər kəs öz kabinetinin videosuna tam baxmalıdır; vaxt bitəndə kabinet yalnız videodan "
                "sonra açılır. Söndürüləndə heç kim saxlanmır, baxış qeydləri isə qalır.",
            ),
        ),
        spec_cls(
            KEY_DAYS, group, "int", lambda: int(getattr(settings, "CABINET_FILM_DAYS", 4)),
            pgettext_lazy(_CTX, "Neçə gün vaxt verilir"),
            pgettext_lazy(
                _CTX,
                "İlk giriş günü də sayılır. Məsələn 4: dörd gün hər gün xatırlatma çıxır, beşinci gün kabinet "
                "yalnız videoya baxandan sonra açılır. Dəyişiklik artıq başlamış müddətlərə də aiddir.",
            ),
            pgettext_lazy(_CTX, "gün"), min=1, max=60,
        ),
        spec_cls(
            KEY_GRACE_HOURS, group, "int", lambda: int(getattr(settings, "CABINET_FILM_GRACE_HOURS", 2)),
            pgettext_lazy(_CTX, "Bir dəfəlik möhlət"),
            pgettext_lazy(
                _CTX,
                "Kabinet bağlananda istifadəçi bir dəfə bu qədər saat vaxt ala bilər (məsələn, dərsin ortasında). "
                "0 — möhlət düyməsi olmur.",
            ),
            pgettext_lazy(_CTX, "saat"), min=0, max=48,
        ),
        *(_role_spec(spec_cls, role, label) for role, label in ROLES),
    )  # fmt: skip


def register(groups: tuple, specs: dict, spec_cls) -> tuple:
    """Qrupu və açarları əlavə edir; yeni ``GROUPS``-u qaytarır (idempotent)."""
    specs.update({spec.key: spec for spec in build_specs(spec_cls)})
    if any(code == GROUP[0] for code, _label in groups):
        return groups
    return groups + (GROUP,)


def _get(key):
    from core import runtime_settings

    return runtime_settings.get(key)


def enabled() -> bool:
    return bool(_get(KEY_ENABLED))


def days() -> int:
    return max(1, int(_get(KEY_DAYS)))


def grace_hours() -> int:
    return max(0, int(_get(KEY_GRACE_HOURS)))


def role_required(role: str) -> bool:
    return role in ROLE_LABELS and bool(_get(ROLE_PREFIX + role))

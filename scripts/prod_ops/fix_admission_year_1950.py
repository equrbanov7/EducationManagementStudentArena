"""Qəbul ili 1950 yer-tutucusunu real illə əvəz edir + Aytac Məmmədovanı bərpa edir (sahib 2026-12-19).

Sahib: «aytac.memmemmedova məzun olub, geri qaytarmaq istəyirəm … 2021 qəbulu tələbədir … 2132 Politologiyaya bərpa
olur» və «1950 qəbul illərini də prod-da düzəlt».

İŞLƏMƏ: ``prod-exam-ops.yml`` → script=fix_admission_year_1950; data faylı (``data/admission_year_1950.py``) bu
skriptin önünə birləşdirilir (``ADMISSION_YEARS_TEXT``). DEFAULT DRY-RUN — ``REPAIR_APPLY=yes`` olmasa heç nə yazılmır.

NƏ EDİR:
1. Siyahıdakı hər qeyd üçün: qeyd HƏLƏ 1950-dirsə → real il; başqa il artıq yazılıbsa TOXUNMUR (idempotent, əl ilə
   düzəldilən qalır). Hər dəyişiklik audit-ə (``rim_student_record_edit`` ilə eyni operation, köhnə/yeni dəyər).
2. Aytac: məzun / xaric / dondurulmuş qeydi varsa — RİM kartının «Bərpa et» servisi ilə 2132P-yə «Oxuyur» (reyestrin
   hərəkət əmri: ledger + audit + giriş + rol); sonra qəbul ili 2021 (RİM «Redaktə et» servisi, səbəb ilə).

Aktor: ``REPAIR_ACTOR`` (boş = təşkilat sahibi); əmr nömrəsi ``REPAIR_ORDER``.
"""

import os

from django.contrib.auth import get_user_model
from django.db import transaction
from django.utils import timezone

from apps.accounts.services.rim import student_record
from apps.accounts.services.rim.policy import RimActor
from apps.organizations.models import Organization
from apps.registrar.models import StudentAcademicRecord
from core.audit import log_actions
from core.constants import AuditAction
from core.rls import bypass_rls, set_rls_tenant, set_rls_user
from core.rls_pooling import rls_worker_atomic

User = get_user_model()
APPLY = (os.environ.get("REPAIR_APPLY") or "").strip().lower() == "yes"
ORG_SLUG = (os.environ.get("REPAIR_ORG") or "qku").strip()
ACTOR_USERNAME = (os.environ.get("REPAIR_ACTOR") or "").strip()
ORDER_NUMBER = (os.environ.get("REPAIR_ORDER") or "").strip()
SENTINEL = 1950
AYTAC_USERNAME = "aytac.memmemmedova"
AYTAC_GROUP = "2132P"
AYTAC_YEAR = 2021
REASON = (
    "Köçürmədə qəbul ili 1950 (yer-tutucu) düşüb — real il qrup kodu və fənn tarixçəsi ilə müəyyən edildi "
    "(sahib 2026-12-19, iki müstəqil təhlil razılaşır)."
)


def _year_map() -> dict:
    """``{username: (qrup_boşluqsuz, il)}`` — qrup da yoxlanır ki, başqa qeyd yazılmasın."""
    text = globals().get("ADMISSION_YEARS_TEXT") or ""
    mapping = {}
    for line in text.split("\n"):
        parts = line.split("\t")
        if len(parts) == 3 and parts[2].strip().isdigit():
            mapping[parts[0].strip()] = (parts[1].strip().casefold(), int(parts[2]))
    return mapping


def _group_key(record) -> str:
    return (getattr(record.group, "name", "") or "").replace(" ", "").casefold()


def _actor(organization):
    user = User.objects.filter(username=ACTOR_USERNAME).first() if ACTOR_USERNAME else organization.owner
    if user is None:
        raise SystemExit(f"Aktor tapılmadı (REPAIR_ACTOR={ACTOR_USERNAME!r})")
    is_owner = organization.owner_id == user.pk
    return RimActor(
        user=user,
        organization=organization,
        level=90 if is_owner else 0,
        is_superadmin=bool(getattr(user, "is_superuser", False)),
        permissions={"*"} if is_owner or getattr(user, "is_superuser", False) else set(),
    )


def fix_years(organization, actor):
    mapping = _year_map()
    candidates = StudentAcademicRecord.objects.filter(
        organization=organization, student__username__in=list(mapping), admission_year=SENTINEL
    ).select_related("student", "group")
    todo, wrong_group = [], 0
    for record in candidates:
        group_key, year = mapping[record.student.username]
        if _group_key(record) != group_key:
            wrong_group += 1
            continue
        todo.append((record, year))
    skipped = len(mapping) - len({record.student.username for record, _ in todo}) - wrong_group
    print(
        f"Siyahı: {len(mapping)} · yazılacaq: {len(todo)} · qrup uyğun deyil: {wrong_group} · 1950 deyil/tapılmadı: {skipped}"
    )
    by_year = {}
    for _record, year in todo:
        by_year[year] = by_year.get(year, 0) + 1
    print("İllər üzrə:", ", ".join(f"{year}: {count}" for year, count in sorted(by_year.items())))
    left = StudentAcademicRecord.objects.filter(organization=organization, admission_year=SENTINEL).count()
    print(f"Təşkilatda 1950 qeyd (indi): {left} → sonra: {left - len(todo)}")
    if not APPLY or not todo:
        return
    with transaction.atomic():
        for year in sorted(by_year):
            ids = [record.pk for record, y in todo if y == year]
            StudentAcademicRecord.objects.filter(pk__in=ids, admission_year=SENTINEL).update(admission_year=year)
        log_actions(
            {
                "action": AuditAction.UPDATE,
                "user": actor.user,
                "organization": organization,
                "obj": record,
                "old_values": {"admission_year": SENTINEL},
                "new_values": {"admission_year": year},
                "reason": REASON,
                "changes": {
                    "operation": "rim_student_record_edit",
                    "fields": ["admission_year"],
                    "batch": "1950-20261219",
                },
            }
            for record, year in todo
        )
    print(f"✓ Yazıldı: {len(todo)}")


def fix_aytac(organization, actor):
    user = User.objects.filter(username=AYTAC_USERNAME).first()
    if user is None:
        print(f"Aytac: {AYTAC_USERNAME} tapılmadı")
        return
    records = list(
        StudentAcademicRecord.objects.filter(organization=organization, student=user).select_related("group")
    )
    for record in records:
        print(f"Aytac qeydi: {getattr(record.group, 'name', '—')} · {record.status} · {record.admission_year}")
    groups = [
        group
        for group in student_record.group_options(actor)
        if (group["name"] or "").replace(" ", "").casefold() == AYTAC_GROUP.casefold()
    ]
    if len(groups) != 1:
        print(f"Aytac: «{AYTAC_GROUP}» qrupu tək deyil ({len(groups)}) — dayandı")
        return
    target = groups[0]
    reinstatable = [record for record in records if record.status in student_record.REINSTATABLE]
    if reinstatable and APPLY:
        if not ORDER_NUMBER and not actor.is_superadmin:
            print("Aytac: bərpa üçün REPAIR_ORDER (əmr nömrəsi) lazımdır — dayandı")
            return
        # Qrup köçürməsi DB funksiyası (0127) sessiyanın aktor + tenant atributunu tələb edir (veb sorğu kimi).
        set_rls_tenant(organization.pk)
        set_rls_user(actor.user.pk)
        student_record.reinstate(
            actor,
            user,
            record_id=str(reinstatable[0].pk),
            target_group_id=target["id"],
            order_number=ORDER_NUMBER,
            order_date=timezone.localdate().isoformat(),
            reason="Sahib 2026-12-19: tələbə səhvən məzun görünür — 2132 Politologiyaya bərpa olunur.",
        )
        print(f"✓ Aytac bərpa olundu → {target['name']}")
    elif reinstatable:
        print(f"Aytac: bərpa olunacaq → {target['name']} (dry-run)")
    record = StudentAcademicRecord.objects.filter(organization=organization, student=user, status="enrolled").first()
    if record is None:
        print("Aytac: «Oxuyur» qeydi yoxdur — il dəyişmədi" + ("" if APPLY else " (dry-run)"))
        return
    if record.admission_year == AYTAC_YEAR:
        print("Aytac: qəbul ili artıq 2021")
        return
    if APPLY:
        student_record.update_record(
            actor,
            user,
            record_id=str(record.pk),
            data={"admission_year": AYTAC_YEAR},
            reason="Sahib 2026-12-19: 2021 qəbulu tələbədir, köçürmədə 1950 düşüb.",
        )
        print("✓ Aytac: qəbul ili → 2021")
    else:
        print(f"Aytac: qəbul ili {record.admission_year} → 2021 (dry-run)")


@rls_worker_atomic()
@bypass_rls()
def main():
    organization = Organization.objects.get(slug=ORG_SLUG)
    actor = _actor(organization)
    print("=" * 78)
    print(
        f"Qəbul ili 1950 düzəlişi · {organization.name} · {'TƏTBİQ' if APPLY else 'DRY-RUN'} · aktor {actor.user.username}"
    )
    print("=" * 78)
    fix_years(organization, actor)
    print("-" * 78)
    fix_aytac(organization, actor)
    if not APPLY:
        print("DRY-RUN — heç nə yazılmadı. Yazmaq üçün: apply")


main()

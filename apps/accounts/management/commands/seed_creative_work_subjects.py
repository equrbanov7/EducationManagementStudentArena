"""«Fərdi yaradıcılıq işi fənləri» siyahısını sahibin göndərdiyi fənlərlə doldurur (sahib 2026-12-04) — idempotent.

Fənlər kataloqda ADLA tapılır (Azərbaycan hərfləri / «-» ətrafındakı boşluq / «Komputer»↔«Kompüter»,
«layihələndirilmə»↔«layihələndirmə» fərqləri qatlanır; sondakı rəqəm DƏQİQ uyğun gəlməlidir — «Rəsm-1» «Rəsm-3»ü
tapmaz). Eyni adlı bir neçə fənn olarsa, sahibin qeyd etdiyi qrupların (633…636) midterm semestrlərindəki
açılışlarına baxılır: həmin qruplarda tədris olunanlar götürülür; heç biri tədris olunmursa «ambiguous» — əlavə
EDİLMİR, hesabatda göstərilir. Mövcud siyahıya yalnız ƏLAVƏ edilir (RİM-in əl ilə əlavə etdikləri silinmir).

Çıxış (prod-data-ops üçün; açarlarda rəqəm yoxdur)::

    creative_subject: idx=3 status=found matches=1 taught=2 code=QKU-469 name=Rəsm -1
    creative_work_subjects: mode=dry_run entries=24 found=20 fuzzy=1 not_found=2 ambiguous=1 added=21 listed=0

İstifadə::

    python manage.py seed_creative_work_subjects --org qku            # quru icra
    python manage.py seed_creative_work_subjects --org qku --apply
"""

from __future__ import annotations

import re
from difflib import SequenceMatcher

from django.apps import apps as django_apps
from django.core.management.base import BaseCommand, CommandError

from core.language_business_rule import fold
from core.rls import bypass_rls
from core.rls_pooling import rls_worker_atomic

#: Sahibin siyahısı (04.12.2026): (fənn, qrup nömrəsi prefiksləri — eyni adlı fənlər arasında seçim üçün).
SUBJECTS: tuple[tuple[str, tuple[str, ...]], ...] = (
    ("Layihələndirmənin əsasları", ("635",)),
    ("Mühit dizaynı-2", ("633",)),
    ("İnteryerdə dekorlaşma", ("634",)),
    ("Kompüter qrafikası-1", ("636",)),
    ("Kompüter layihələndirilməsi", ("635",)),
    ("Qrafik dizaynda layihələndirmənin əsasları", ("635",)),
    ("Rəsm-1", ("636",)),
    ("Rəsm-3", ("635",)),
    ("Rəngkarlıq-1", ("63",)),
    ("Rəngkarlıq-3", ("634",)),
    ("Rəngkarlıq-4", ("63",)),
    ("Perspektiva", ("635",)),
    ("Dizayn əsasları-1", ("636",)),
    ("Texniki rəsmxətt", ("634",)),
    ("Qrafik dizaynda layihələndirmə-2", ("634",)),
    ("Xüsusi qrafika", ("634",)),
    ("Xüsusi rəsm", ("634",)),
    ("Modelləşdirmə", ("634",)),
    ("Konstruktivləşdirmənin əsasları-1", ("63",)),
    ("Qrafik dizayn-2", ("633",)),
    ("Konstruktivləşdirmənin əsasları-2", ("633",)),
    ("Dizaynda konstruktivləşdirmənin əsasları-2", ("633",)),
    ("Fotodizayn", ("633",)),
    ("Portfolio", ("633",)),
)

FUZZY_MIN = 0.9
_ROMAN = {"i": "1", "ii": "2", "iii": "3", "iv": "4", "v": "5", "vi": "6"}
#: Yazılış variantları (qatlanmış formada): uzun forma → qısa forma.
_ALIASES = (("layihelendirilme", "layihelendirme"),)


def name_key(name) -> str:
    """Ad → müqayisə açarı: qatlanmış, «-»/«(…)» boşluğa, Roma rəqəmi → ərəb, variantlar bir formaya."""
    text = fold(name).replace("ü", "u")
    text = re.sub(r"[-–—_/.,;:()]+", " ", text)
    for long, short in _ALIASES:
        text = text.replace(long, short)
    words = [_ROMAN.get(word, word) for word in text.split()]
    return " ".join(words)


def split_key(key: str) -> tuple[str, tuple[str, ...]]:
    """Açar → (mətn hissəsi, rəqəmlər). Rəqəmlər DƏQİQ uyğun gəlməlidir."""
    words = key.split()
    digits = tuple(word for word in words if word.isdigit())
    return " ".join(word for word in words if not word.isdigit()), digits


def match(name: str, catalog: list[tuple]) -> tuple[str, list[tuple]]:
    """``catalog`` — ``(id, code, name, key)``. Qaytarır (``exact`` | ``fuzzy`` | ``none``, uyğun sətirlər)."""
    key = name_key(name)
    exact = [row for row in catalog if row[3] == key]
    if exact:
        return "exact", exact
    text, digits = split_key(key)
    scored = []
    for row in catalog:
        other_text, other_digits = split_key(row[3])
        if other_digits != digits or not other_text:
            continue
        ratio = SequenceMatcher(None, text, other_text).ratio()
        if ratio >= FUZZY_MIN:
            scored.append((ratio, row))
    if not scored:
        return "none", []
    best = max(ratio for ratio, _row in scored)
    return "fuzzy", [row for ratio, row in scored if ratio == best]


class Command(BaseCommand):
    help = "«Fərdi yaradıcılıq işi fənləri» siyahısını sahibin fənləri ilə doldurur (kataloqda adla)."

    def add_arguments(self, parser):
        parser.add_argument("--org", dest="org_slug", required=True, help="Təşkilat (slug)")
        parser.add_argument("--apply", action="store_true", help="Yaz (defolt — quru icra)")

    def handle(self, *args, **options):
        from apps.accounts.services import creative_work_subjects as service

        Organization = django_apps.get_model("organizations", "Organization")
        Subject = django_apps.get_model("registrar", "Subject")
        with rls_worker_atomic(), bypass_rls():
            organization = Organization.objects.filter(slug=options["org_slug"]).first()
            if organization is None:
                raise CommandError("org_not_found")
            catalog = [
                (str(pk), code, name, name_key(name))
                for pk, code, name in Subject.objects.filter(
                    organization=organization, is_active=True, is_archived=False
                ).values_list("pk", "code", "name")
            ]
            taught = _taught_counts(organization)
            chosen: list[str] = []
            totals = {"entries": 0, "found": 0, "fuzzy": 0, "not_found": 0, "ambiguous": 0}
            for idx, (name, prefixes) in enumerate(SUBJECTS, start=1):
                totals["entries"] += 1
                kind, rows = match(name, catalog)
                picked, status = _pick(rows, prefixes, taught)
                if kind == "none":
                    status = "not_found"
                elif status == "found" and kind == "fuzzy":
                    status = "fuzzy"
                totals[status] += 1
                for row in picked:
                    if row[0] not in chosen:
                        chosen.append(row[0])
                detail = " | ".join(f"{row[1]} {row[2]}" for row in (picked or rows)) or "-"
                hits = sum(_taught(taught, row[0], prefixes) for row in picked)
                # Dizayn qruplarından (63…) kənarda da tədris olunursa — qayda fənn səviyyəsindədir, hesabatda görünsün.
                other = sum(len(taught.get(row[0], [])) - _taught(taught, row[0], ("63",)) for row in picked)
                self.stdout.write(
                    f"creative_subject: idx={idx} status={status} matches={len(rows)} taught={hits} other={other} "
                    f"wanted={name} catalog={detail}"
                )
            before = service.stored_ids()
            added = [value for value in chosen if value not in before]
            mode = "apply" if options["apply"] else "dry_run"
            if options["apply"] and added:
                added = service.extend(
                    actor=None,
                    subject_ids=added,
                    organization=organization,
                    reason="creative work subjects seeded (owner list 2026-12-04)",
                )["added"]
            summary = " ".join(f"{key}={value}" for key, value in totals.items())
            self.stdout.write(f"creative_work_subjects: mode={mode} {summary} added={len(added)} listed={len(before)}")
            if not options["apply"]:
                self.stdout.write(self.style.WARNING("Quru icra — heç nə yazılmadı (--apply ilə təkrarlayın)."))


def _taught_counts(organization) -> dict:
    """``{subject_id: [qrup adı, …]}`` — midterm semestrlərindəki (2026/2027+) açılışların qrupları."""
    from apps.registrar.public import entry_standard

    Offering = django_apps.get_model("registrar", "CourseOffering")
    offerings = Offering.objects.filter(organization=organization, group__isnull=False)
    rows = list(offerings.values_list("pk", "subject_id", "group__name"))
    midterm = entry_standard.midterm_offering_ids(offerings.values("id"))
    taught: dict = {}
    for pk, subject_id, group in rows:
        if pk in midterm:
            taught.setdefault(str(subject_id), []).append(re.sub(r"\s+", "", str(group or "")))
    return taught


def _taught(taught: dict, subject_id: str, prefixes) -> int:
    return sum(1 for group in taught.get(subject_id, []) if group.startswith(tuple(prefixes)))


def _pick(rows, prefixes, taught) -> tuple[list, str]:
    """Bir uyğunluq → götürülür. Bir neçəsi → sahibin qruplarında tədris olunanlar; heç biri → ambiguous."""
    if not rows:
        return [], "not_found"
    if len(rows) == 1:
        return list(rows), "found"
    used = [row for row in rows if _taught(taught, row[0], prefixes)]
    if not used:
        return [], "ambiguous"
    return used, "found"

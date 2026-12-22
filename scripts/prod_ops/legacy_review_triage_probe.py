"""Köçürülmüş nəticələr növbəsinin təsnifatı (YALNIZ-OXU, yalnız saylar — şəxs məlumatı yoxdur).

`manage.py shell`-ə STDIN ilə ötürülür (bax prod-exam-ops.yml). Sahib 2026-12-22: «xamdan maksimumu
götürsək düzələrmi?» Növbədəki hər sətrin canlı imtahan balını (``FinalGrade.exam_score``) eyni
qeydiyyatın BÜTÜN köhnə sübutları ilə tutuşdurur:

* rəsmi yekun (``yekun`` cədvəli, ``imtahanda``) ilə eynidir;
* sətrin öz balı ilə eynidir;
* hər hansı başqa köhnə bal (jurnal imtahan/təkrar xanası, giriş/çıxış cəhdi) ilə eynidir;
* yalnız yuvarlaqlaşdırma fərqi (≤ 0.5);
* heç biri ilə üst-üstə düşmür (həqiqi fərq);
* canlı bal yoxdur / sətir qeydiyyata bağlanmayıb.

Əlavə: «maksimum xam balı götür» qaydası tətbiq olunsaydı neçə canlı bal dəyişərdi və hansı istiqamətdə.
Çıxış: ümumi saylar, kateqoriya × sinif cədvəli, hər sinifdən 3 mənbə istinadı (cədvəl:pk).
"""

import os
from collections import Counter, defaultdict
from decimal import Decimal

from django.apps import apps as django_apps

from core.rls import bypass_rls
from core.rls_pooling import rls_worker_atomic

Organization = django_apps.get_model("organizations", "Organization")
LegacyGradeFact = django_apps.get_model("registrar", "LegacyGradeFact")
FinalGrade = django_apps.get_model("registrar", "FinalGrade")

EXACT = Decimal("0.01")
ROUNDING = Decimal("0.5")

CLASS_LABELS = {
    "official": "rəsmi yekunla (köhnə «yekun» cədvəli) eynidir",
    "own": "sətrin öz köhnə balı ilə eynidir",
    "other": "eyni tələbə+fənnin başqa köhnə balı ilə eynidir",
    "rounding": "yalnız yuvarlaqlaşdırma fərqi (≤ 0.5)",
    "differs": "heç bir köhnə balla üst-üstə düşmür",
    "no_live": "indiki sistemdə imtahan balı yoxdur",
    "no_evidence": "müqayisə üçün köhnə imtahan balı yoxdur",
    "unlinked": "tələbənin indiki qeydiyyatına bağlanmayıb",
}
ORDER = list(CLASS_LABELS)


def _exam_values(fact):
    values = []
    for value in (fact["exam_score"], fact["resit_score"]):
        if value is not None:
            values.append(Decimal(value))
    return values


def _same(a, b, tol):
    return abs(Decimal(a) - Decimal(b)) <= tol


with rls_worker_atomic(), bypass_rls():
    from apps.registrar.legacy_grade_review import annotated_facts, category_map

    slug = (os.environ.get("SEED_ORG") or "").strip()
    org = Organization.objects.filter(slug=slug).first() if slug else None
    if org is None:
        org = Organization.objects.filter(is_active=True).order_by("pk").first()
    print(f"org: {org.slug}")

    specs = category_map(org)
    base = annotated_facts(organization=org)
    queue_by_code = {}
    for code, spec in specs.items():
        queue_by_code[code] = set(base.filter(spec.condition).values_list("pk", flat=True))
    queue = set().union(*queue_by_code.values()) if queue_by_code else set()
    print(f"növbədə sətir: {len(queue)}")

    fields = ("pk", "enrollment_id", "source_table", "source_pk", "evidence_kind", "exam_score", "resit_score")
    rows = {}
    pks = list(queue)
    for i in range(0, len(pks), 5000):
        for row in LegacyGradeFact.objects.filter(pk__in=pks[i : i + 5000]).values(*fields):
            rows[row["pk"]] = row
    enrollments = {r["enrollment_id"] for r in rows.values() if r["enrollment_id"]}
    print(f"bağlı qeydiyyat: {len(enrollments)}")

    live = {}
    evidence = defaultdict(list)  # enrollment -> [(kind, table, values)]
    enr = list(enrollments)
    for i in range(0, len(enr), 5000):
        chunk = enr[i : i + 5000]
        for fg in FinalGrade.objects.filter(enrollment_id__in=chunk).values("enrollment_id", "exam_score"):
            if fg["exam_score"] is not None:
                live[fg["enrollment_id"]] = Decimal(fg["exam_score"])
        for fact in LegacyGradeFact.objects.filter(organization=org, enrollment_id__in=chunk).values(*fields):
            evidence[fact["enrollment_id"]].append(fact)

    klass = {}
    max_rule = Counter()
    for pk, row in rows.items():
        enrollment = row["enrollment_id"]
        if not enrollment:
            klass[pk] = "unlinked"
            continue
        value = live.get(enrollment)
        if value is None:
            klass[pk] = "no_live"
            continue
        facts = evidence.get(enrollment, [])
        official = [v for f in facts if f["source_table"] == "yekun" for v in _exam_values(f)[:1]]
        own = _exam_values(row)
        everything = [v for f in facts for v in _exam_values(f)]
        if not everything:
            klass[pk] = "no_evidence"
        elif any(_same(value, v, EXACT) for v in official):
            klass[pk] = "official"
        elif any(_same(value, v, EXACT) for v in own):
            klass[pk] = "own"
        elif any(_same(value, v, EXACT) for v in everything):
            klass[pk] = "other"
        elif any(_same(value, v, ROUNDING) for v in everything):
            klass[pk] = "rounding"
        else:
            klass[pk] = "differs"
        if everything:
            top = max(everything)
            if _same(top, value, EXACT):
                max_rule["eyni qalardı"] += 1
            elif top > value:
                max_rule["artardı"] += 1
            else:
                max_rule["azalardı"] += 1

    totals = Counter(klass.values())
    print("\n== Ümumi təsnifat (növbədəki sətirlər) ==")
    for key in ORDER:
        print(f"{totals.get(key, 0):>7}  {CLASS_LABELS[key]}")

    distinct = defaultdict(set)
    for pk, key in klass.items():
        if rows[pk]["enrollment_id"]:
            distinct[key].add(rows[pk]["enrollment_id"])
    print("\n== Eyni siniflər — fərqli tələbə+fənn (qeydiyyat) sayı ==")
    for key in ORDER:
        if distinct.get(key):
            print(f"{len(distinct[key]):>7}  {CLASS_LABELS[key]}")

    print("\n== «Maksimum xam bal» qaydası tətbiq olunsaydı (canlı balı olan sətirlər) ==")
    for key in ("eyni qalardı", "artardı", "azalardı"):
        print(f"{max_rule.get(key, 0):>7}  {key}")

    print("\n== Kateqoriya × sinif ==")
    header = "kateqoriya".ljust(34) + "".join(k[:9].rjust(10) for k in ORDER)
    print(header)
    for code, pks_in in queue_by_code.items():
        c = Counter(klass[p] for p in pks_in if p in klass)
        label = str(specs[code].label)[:33]
        print(label.ljust(34) + "".join(str(c.get(k, 0)).rjust(10) for k in ORDER))

    print("\n== Növə görə (mənbə cədvəli) × sinif ==")
    by_table = defaultdict(Counter)
    for pk, key in klass.items():
        by_table[rows[pk]["source_table"]][key] += 1
    for table, c in sorted(by_table.items()):
        print(table[:33].ljust(34) + "".join(str(c.get(k, 0)).rjust(10) for k in ORDER))

    print("\n== Nümunələr (cədvəl:pk) ==")
    samples = defaultdict(list)
    for pk in sorted(klass, key=str):
        key = klass[pk]
        if len(samples[key]) < 3:
            samples[key].append(f"{rows[pk]['source_table']}:{rows[pk]['source_pk']}")
    for key in ORDER:
        if samples.get(key):
            print(f"{key}: {', '.join(samples[key])}")

"""İmtahan fənnin «ekvivalent» (dublikat) kartındadır — nəticə tələbənin ÖZ jurnalına (sahib 2026-12-09).

Sahib: «233 K ing-də Aida Heydərovanın fənnində test midterm olub amma görünmür kabinetlərində … böyük ehtimalla
duplicate fənnə görə olub … o fənn olmayan yenə varsa fix olmalıdı». İmtahan «İnformasiya texnologiyaları (İxtisas
üzrə)» kartı ilə yaradılıb, qrupun jurnalı isə «İnformasiya texnologiyaları» (QKU-1047) kartındadır. Körpünün əvvəlki
yolları (``exam_bridge.resolve_enrollment``) bunu tapmırdı: bağlı jurnal yalnız EYNİ fənn və ya təsdiqli əkiz üçün,
fənn üzrə qeydiyyat ``offering.subject == exam.subject``, əkiz kart isə normallaşdırılmış adı TAM eyni olanlar
(«(İxtisas üzrə)» açara daxildir) və ya sahibin ``subject_journal_aliases`` cütləri. Nəticə: ``no_enrollment`` — bal
heç yerə yazılmır, tələbə kabinetdə nəticəni görür, jurnalda Midterm boşdur.

Bu modul körpünün SON ehtiyatıdır (``exam_journal_scope.family_enrollment`` heç nə tapmayanda) və yalnız sübutla işləyir:

* **Ad** — :func:`names_equivalent`: normallaşdırılmış adlar EYNİDİR və ya kartlardan birinin adı mötərizəli
  izahsız («(İxtisas üzrə)», «[ixtisas]») o birinin TAM adına bərabərdir. İzahda rəqəm / rum rəqəmi varsa
  («Fizika (2)», «Riyaziyyat (II)») — ayrı hissədir, ekvivalent DEYİL; iki fərqli izah («Xarici dil (ingilis)» ↔
  «Xarici dil (alman)») da ekvivalent deyil.
* **Hədəf** — tələbənin CARİ dövrdə, AKTİV jurnalda ``enrolled`` qeydiyyatı, fənni imtahanın fənninə ekvivalent və:
  imtahanın AÇIQ bağlandığı jurnaldır (``Exam.journal_offerings``) VƏ YA jurnalın qrupu imtahanın qruplarının
  (``Exam.allowed_units`` + alt / ana qruplar) ailəsindədir VƏ jurnalın müəllimi (sahibi və ya aktiv pay) imtahanın
  müəllimidir (``journal_teacher`` / ``author``).
* **Fail-closed** — jurnalın qrup ailəsində imtahanın ÖZ fənninin aktiv açılışı varsa (tələbə o jurnalda olmalı idi)
  qəbul edilmir; uyğun jurnal BİRDƏN ÇOXDURSA heç nə yazılmır (``ambiguous``), ad uyğun, amma müəllim / qrup
  uyğun deyilsə də (``unmatched``). Hər iki hal WARNING + ``ems_exam_subject_equivalence_total`` sayğacı; audit
  (``exam_result_gaps``) onları ayrıca səbəb kimi göstərir.

Midterm körpüsü bu yolla tapılan jurnalda müəllimin ƏL İLƏ yazdığı Midterm balının üstünə yazmır (``midterm_bridge``:
fənni fərqli, bağlantısız jurnal → ``protect_manual``); «ən son uzaqlaşdırma qalibdir / 2 nəticədə yüksəyi» qaydası
dəyişmir — rəqabət açarı (``resolve_exam_result_target``) eyni resolverdən gəlir. Modul YAZMIR.
"""

from __future__ import annotations

import logging
import re
from dataclasses import dataclass

from django.apps import apps as django_apps

from prometheus_client import Counter

from apps.registrar.models import CourseOffering, Enrollment, JournalShare, Subject
from apps.registrar.subject_duplicates import normalized_subject_key

logger = logging.getLogger("apps.registrar.exam_bridge")

NONE = "none"
UNIQUE = "unique"
AMBIGUOUS = "ambiguous"
UNMATCHED = "unmatched"

equivalence_total = Counter(
    "ems_exam_subject_equivalence_total",
    "İmtahan fənninin ekvivalent kartındakı jurnal axtarışı (nəticə üzrə)",
    ["outcome"],
)

_QUALIFIER = re.compile(r"\(([^()]*)\)|\[([^\[\]]*)\]")
_ROMAN = re.compile(r"^[ivxl]+$")


def _bare_key(name) -> str:
    """Mötərizəli izahsız ad açarı; izah yoxdursa və ya hissə nömrəsidirsə (rəqəm / rum) — boş."""
    text, qualifiers = str(name or ""), []
    while True:
        found = _QUALIFIER.findall(text)
        if not found:
            break
        qualifiers += ["".join(parts) for parts in found]
        text = _QUALIFIER.sub(" ", text)
    for qualifier in qualifiers:
        key = normalized_subject_key(qualifier)
        if any(ch.isdigit() for ch in key) or _ROMAN.match(key):
            return ""
    return normalized_subject_key(text) if qualifiers else ""


def names_equivalent(left, right) -> bool:
    """İki fənn adı eyni fənnin kartlarıdır (bax modulun sənədi)."""
    full_left, full_right = normalized_subject_key(left), normalized_subject_key(right)
    if not full_left or not full_right:
        return False
    if full_left == full_right:
        return True
    return _bare_key(left) == full_right or _bare_key(right) == full_left


@dataclass(frozen=True)
class EquivalenceMatch:
    status: str
    enrollment: object = None
    offering_ids: tuple = ()


def _exam_scope(organization, subject_id, exam_id):
    """→ ``(bağlı jurnallar, qrup ailəsi, müəllimlər, birbaşa qruplar)`` və ya ``None`` (imtahan bu fənnə aid deyil).

    ``birbaşa qruplar`` — imtahanın TƏYİN olunduğu qruplar + onların alt qrupları (ana qrup yox)."""
    if not exam_id:
        return None
    Exam = django_apps.get_model("exams", "Exam")
    exam = (
        Exam.objects.filter(pk=exam_id, organization=organization, subject_id=subject_id)
        .only("pk", "author_id", "journal_teacher_id")
        .first()
    )
    if exam is None:
        return None
    from .exam_journal_scope import unit_families

    linked = set(exam.journal_offerings.values_list("pk", flat=True))
    _units, own, families = unit_families(organization, exam.allowed_units.values_list("pk", flat=True))
    groups = set().union(*families.values()) if families else set()
    direct = set().union(*own.values()) if own else set()
    teachers = {pk for pk in (exam.journal_teacher_id, exam.author_id) if pk}
    return linked, groups, teachers, direct


def _taught_by(offerings, teachers) -> set:
    """Müəllimi (sahibi və ya aktiv bölünmüş pay) ``teachers``-dən olan jurnallar."""
    found = {row.pk for row in offerings if row.instructor_id in teachers}
    rest = [row.pk for row in offerings if row.pk not in found]
    if rest and teachers:
        found |= set(
            JournalShare.objects.filter(offering_id__in=rest, teacher_id__in=teachers, is_active=True).values_list(
                "offering_id", flat=True
            )
        )
    return found


def _own_card_groups(organization, period, subject_id, group_ids, teachers=frozenset()) -> set:
    """Imtahanın ÖZ fənninin aktiv açılışı ekvivalent kartı bloklayan qruplar.

    * qrupun ÖZÜNDƏ öz kartın jurnalı varsa — həmişə (tələbə o jurnalda olmalı idi);
    * qrup AİLƏSİNDƏ (ana / alt qrup) isə yalnız o jurnalı imtahanın ÖZ müəllimi aparırsa.

    Sahib 2026-12-10 (233 K ing / 233 İT ing, imtahan 145): «233 K az» jurnalı QKU-845 kartındadır (Esmira Əhmədova),
    ing qrupları isə QKU-1047 kartında Aida Heydərovada oxuyur — ailədəki başqa müəllimin az jurnalı ing tələbəsinin
    jurnalı deyil, bloklamamalıdır (əvvəl 18 midterm nəticəsi jurnala düşmürdü). Müəllim bilinmirsə köhnə qayda."""
    from .exam_journal_scope import unit_families

    _units, _own, families = unit_families(organization, group_ids)
    if not families:
        return set()
    rows = list(
        CourseOffering.objects.filter(
            organization=organization,
            period=period,
            is_active=True,
            subject_id=subject_id,
            group_id__in=set().union(*families.values()),
        ).only("pk", "group_id", "instructor_id")
    )
    if not rows:
        return set()
    own_groups = {row.group_id for row in rows}
    family_groups = {row.group_id for row in rows if row.pk in _taught_by(rows, teachers)} if teachers else own_groups
    blocked = set()
    for unit, family in families.items():
        if unit in own_groups or family & family_groups:
            blocked.add(unit)
    return blocked


def match_student(organization, *, student_id, subject_id, period, exam_id=None) -> EquivalenceMatch:
    """Tələbənin imtahan fənninə EKVİVALENT kartdakı cari jurnalı → :class:`EquivalenceMatch` (YALNIZ OXU)."""
    if organization is None or not subject_id or period is None or not student_id:
        return EquivalenceMatch(NONE)
    name = Subject.objects.filter(organization=organization, pk=subject_id).values_list("name", flat=True).first()
    if not name:
        return EquivalenceMatch(NONE)
    rows = [
        row
        for row in Enrollment.objects.filter(
            organization=organization,
            student_id=student_id,
            offering__organization=organization,
            offering__period=period,
            offering__is_active=True,
            status=Enrollment.Status.ENROLLED,
        )
        .exclude(offering__subject_id=subject_id)
        .select_related("offering", "offering__period", "offering__subject")
        if names_equivalent(name, row.offering.subject.name)
    ]
    if not rows:
        return EquivalenceMatch(NONE)
    offerings = {row.offering_id: row.offering for row in rows}
    every = tuple(sorted(str(pk) for pk in offerings))
    scope = _exam_scope(organization, subject_id, exam_id)
    if scope is None:
        return EquivalenceMatch(UNMATCHED, offering_ids=every)
    linked, groups, teachers, direct = scope
    taught = _taught_by(offerings.values(), teachers)
    blocked = _own_card_groups(
        organization, period, subject_id, {row.group_id for row in offerings.values()}, teachers=teachers
    )
    # Sübut: açıq bağlantı; və ya qrup ailəsi + imtahanın müəllimi; və ya (sahib 2026-12-10, imtahan 145 — fənn
    # səhv seçilib, imtahanı başqa əməkdaş yaradıb) imtahan BİRBAŞA tələbənin qrupuna təyin olunub.
    accepted = [
        row
        for row in rows
        if (
            row.offering_id in linked
            or (row.offering.group_id in groups and row.offering_id in taught)
            or row.offering.group_id in direct
        )
        and row.offering.group_id not in blocked
    ]
    ids = tuple(sorted({str(row.offering_id) for row in accepted}))
    if not ids:
        return EquivalenceMatch(UNMATCHED, offering_ids=every)
    if len(ids) > 1:
        return EquivalenceMatch(AMBIGUOUS, offering_ids=ids)
    from .exam_bridge import pick_enrollment

    return EquivalenceMatch(UNIQUE, enrollment=pick_enrollment(accepted), offering_ids=ids)


def explain(organization, *, student_id, subject_id, period, exam_id=None) -> str:
    """Audit üçün ŞƏXSSİZ izah: ekvivalent kart namizəd jurnallarının hər şərti (YALNIZ OXU, 2026-12-10).

    ``linked`` — imtahana açıq bağlıdır; ``teacher`` — müəllimi imtahanın müəllimidir; ``group`` — qrupu imtahanın
    qrup ailəsindədir; ``blocked`` — qrupda / ailədə imtahanın öz kartının (müəllimin) jurnalı var."""
    name = Subject.objects.filter(organization=organization, pk=subject_id).values_list("name", flat=True).first()
    if not name or not student_id or period is None:
        return "-"
    offerings = {
        row.offering_id: row.offering
        for row in Enrollment.objects.filter(
            organization=organization,
            student_id=student_id,
            offering__period=period,
            offering__is_active=True,
            status=Enrollment.Status.ENROLLED,
        )
        .exclude(offering__subject_id=subject_id)
        .select_related("offering__subject")
        if names_equivalent(name, row.offering.subject.name)
    }
    scope = _exam_scope(organization, subject_id, exam_id)
    if scope is None or not offerings:
        return f"scope={int(scope is not None)} candidates={len(offerings)}"
    linked, groups, teachers, direct = scope
    taught = _taught_by(offerings.values(), teachers)
    blocked = _own_card_groups(
        organization, period, subject_id, {row.group_id for row in offerings.values()}, teachers=teachers
    )
    return " ".join(
        f"linked={int(pk in linked)} teacher={int(pk in taught)} group={int(row.group_id in groups)} "
        f"direct={int(row.group_id in direct)} blocked={int(row.group_id in blocked)}"
        for pk, row in sorted(offerings.items(), key=lambda item: str(item[0]))
    )


def equivalent_enrollment(student, subject_id, organization, period, *, exam_id=None):
    """Körpünün son ehtiyatı: ekvivalent kartdakı TƏK uyğun jurnal qeydiyyatı (yoxdursa / qeyri-müəyyəndirsə ``None``)."""
    match = match_student(
        organization, student_id=getattr(student, "pk", None), subject_id=subject_id, period=period, exam_id=exam_id
    )
    if match.status == NONE:
        return None
    equivalence_total.labels(outcome=match.status).inc()
    if match.status == UNIQUE:
        logger.warning(
            "exam_bridge: subject %s has no enrollment for student %s — equivalent subject card journal %s used "
            "(exam %s)",
            subject_id,
            student.pk,
            match.enrollment.offering_id,
            exam_id,
        )
        return match.enrollment
    logger.warning(
        "exam_bridge: equivalent subject card journals for student %s, subject %s, exam %s are %s (%s) — not written",
        student.pk,
        subject_id,
        exam_id,
        match.status,
        ",".join(match.offering_ids),
    )
    return None


def equivalent_exam_ids(organization_id, student_id, subject_id) -> set:
    """Tələbənin rəsmi cəhd etdiyi, fənni ``subject_id``-yə EKVİVALENT (başqa kart) imtahanlar — qeydiyyat hook-u üçün.

    Hədəfi yenə də :func:`equivalent_enrollment` seçir (qrup + müəllim + təklik); bu yalnız namizəd siyahısıdır."""
    if not organization_id or not student_id or not subject_id:
        return set()
    name = Subject.objects.filter(organization_id=organization_id, pk=subject_id).values_list("name", flat=True).first()
    if not name:
        return set()
    Attempt = django_apps.get_model("exams", "ExamAttempt")
    rows = (
        Attempt.objects.filter(
            user_id=student_id, exam__organization_id=organization_id, is_trial=False, exam__subject__isnull=False
        )
        .exclude(exam__subject_id=subject_id)
        .values_list("exam_id", "exam__subject__name")
        .distinct()
    )
    return {exam_id for exam_id, other in rows if names_equivalent(name, other)}


__all__ = [
    "AMBIGUOUS",
    "NONE",
    "UNIQUE",
    "UNMATCHED",
    "EquivalenceMatch",
    "equivalent_enrollment",
    "equivalent_exam_ids",
    "explain",
    "match_student",
    "names_equivalent",
]

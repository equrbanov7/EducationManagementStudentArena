"""Oxu tərəfi: siyahı + filtr, təsdiq növbəsi, versiya diff-i, audit xronologiyası.

Bütün sorğular AKTORUN əhatəsinə görə daraldılır (fail-closed): müəllim öz
sillabuslarını, kafedra müdiri yalnız öz kafedrasını, org-səviyyəli rol hamısını
görür. Tenant izolyasiyası əlavə olaraq RLS ilə DB səviyyəsində qorunur.
"""

from __future__ import annotations

from django.apps import apps
from django.db.models import Case, Exists, IntegerField, OuterRef, Q, When

from core.program_codes import PROGRAM_CODE_SEARCH_FIELDS
from core.search_text import tolerant_q

from ..constants import (
    PERM_REVIEW,
    PERM_VIEW,
    QUEUE_STATUSES,
    SECTION_ORDER,
    STATUS_SORT_INDEX,
    SyllabusStatus,
)
from ..models import Syllabus, SyllabusReview, SyllabusShare, SyllabusVersion
from .scoping import group_scope_units

#: Siyahının icazə verilən sıralama açarları (README §3.1 — 4 variant).
SORT_KEYS = {
    "recent": ("-current_version__updated_at", "-updated_at"),
    "subject": ("subject__name",),
    "completion": ("-current_version__completion_percent",),
    "status": ("_status_rank", "subject__name"),
}


def _status_rank_annotation():
    whens = [When(current_version__status=status, then=rank) for status, rank in STATUS_SORT_INDEX.items()]
    return Case(*whens, default=len(STATUS_SORT_INDEX), output_field=IntegerField())


def own_q(actor) -> Q:
    """«Mənim sillabuslarım» — aktorun YAZDIĞI və ya AÇILIŞINI apardığı dosyelər.

    Müəllim siyahısının əsas qaydası budur (``is_author`` ilə eyni); rəhbərin
    «Mənim fənlərim» süzgəci də eyni Q-nu işlədir (sahib 2026-10-08).
    """
    # Sahib 2026-11-15: bölünmüş jurnalın pay sahibi də öz jurnalının sillabusunu siyahıda görür (``is_editor``).
    shares = apps.get_model("registrar", "JournalShare").objects.filter(teacher_id=actor.user_id, is_active=True)
    return (
        Q(author_id=actor.user_id)
        | Q(offering__instructor_id=actor.user_id)
        | Q(offering_id__in=shares.values("offering_id"))
    )


def has_broad_view_scope(actor) -> bool:
    """Aktor siyahıda ÖZÜNDƏN BAŞQASINI da görürmü (kafedra / fakültə / org əhatəsi)."""
    if actor.is_superadmin:
        return True
    if not actor.has(PERM_VIEW):
        return False
    scope = actor.scope_for(PERM_VIEW)
    return bool(scope.is_org_wide or scope.is_unit_scoped)


def current_academic_year(organization) -> str:
    """Cari semestrin (``is_current``) tədris ili, tapılmasa ``""`` — modul ``organizations``-ı idxal etmir."""
    if organization is None:
        return ""
    period_model = Syllabus._meta.get_field("period").related_model
    organization_id = getattr(organization, "pk", organization)
    return (
        period_model.objects.filter(organization_id=organization_id, is_current=True)
        .order_by("-start_date")
        .values_list("academic_year", flat=True)
        .first()
        or ""
    )


def current_year_source_q(organization, actor):
    """Müəllimin (geniş baxış əhatəsi YOX) mənbə qapısı — yalnız CARİ tədris ili + semestrsiz baza dosye.

    Sahib 2026-10-27: «müəllimin köhnə illərdəki yazdığı sillabuslar görünməsin — sistemdə 2025/2026-cı illərdən
    əvvələ aiddir». Siyahı (``accounts`` ``current_year_only``) ilə eyni qayda; köçürmənin baza dosyesi
    (semestrsiz, açılışsız — cari jurnallar üçün gətirilib) görünür qalır. Rəhbər üçün ``None`` (məhdudiyyət yox);
    cari semestr təyin olunmayıbsa da ``None``.
    """
    if actor is None or has_broad_view_scope(actor):
        return None
    year = current_academic_year(organization)
    if not year:
        return None
    return Q(period__academic_year=year) | Q(period__isnull=True, offering__isnull=True)


def in_current_year(syllabus, actor) -> bool:
    """Tək dosye üçün :func:`current_year_source_q` — POST-la göndərilən köhnə il mənbəyi rədd olunur."""
    if syllabus is None or actor is None or has_broad_view_scope(actor):
        return True
    if syllabus.period_id is None:
        return syllabus.offering_id is None
    year = current_academic_year(syllabus.organization_id)
    return not year or syllabus.period.academic_year == year


def group_taught_q(organization, units) -> Q:
    """QRUP kökləri (``units`` — ``OrgUnit``, alt qruplar daxil) üçün: həmin qruplara tədris olunan fənlərin dosyeləri.

    Sahib 2026-12-22 (əcnəbi tələbələr şöbəsi): tələbələr bir çox kafedranın fənnini oxuyur — kafedra ilə
    məhdudlaşmır. Jurnalın dosye axtarışının (``offerings.syllabus_for_offering``) pillələri ilə eyni bağlar, qrupun
    AKTİV açılışları üzrə: açılışın öz dosyesi, ona paylaşılan dosye, fənn + semestr dosyesi (açılışsız), fənn +
    müəllim «baza» dosyesi (açılışsız, semestrsiz). Başqa qrupun açılışına bağlı dosye düşmür.
    """
    group_q = Q(group_id__in=[unit.pk for unit in units])
    for unit in units:
        if unit.path:
            group_q |= Q(group__path__startswith=f"{unit.path}/")
    offerings = (
        apps.get_model("registrar", "CourseOffering")
        .objects.filter(organization_id=getattr(organization, "pk", organization), is_active=True)
        .filter(group_q)
        .order_by()
    )
    shared = SyllabusShare.objects.filter(offering_id__in=offerings.values("pk")).order_by().values("syllabus_id")
    semester = Exists(offerings.filter(subject_id=OuterRef("subject_id"), period_id=OuterRef("period_id")))
    base = Exists(offerings.filter(subject_id=OuterRef("subject_id"), instructor_id=OuterRef("author_id")))
    return (
        Q(offering_id__in=offerings.values("pk"))
        | Q(pk__in=shared)
        | (Q(offering__isnull=True, period__isnull=False) & semester)
        | (Q(offering__isnull=True, period__isnull=True) & base)
    )


def _scope_filter(queryset, actor):
    """Aktorun görə bildiyi sillabuslar (fail-closed)."""
    if actor.is_superadmin:
        return queryset
    own = own_q(actor)
    if not actor.has(PERM_VIEW):
        return queryset.filter(own)
    scope = actor.scope_for(PERM_VIEW)
    if scope.is_org_wide:
        return queryset
    if not scope.is_unit_scoped:
        return queryset.filter(own)
    unit_q = scope.unit_subtree_q(path_field="chair_unit__path", id_field="chair_unit__id")
    # Qrup kökü (sahib 2026-12-22) — kafedra / fakültə kökündə boşdur, filtr əvvəlki kimi qalır.
    groups = group_scope_units(actor, scope)
    if groups:
        unit_q |= group_taught_q(actor.organization, groups)
    return queryset.filter(own | unit_q)


def _hidden_journal_q() -> Q:
    """Jurnalı GİZLƏDİLMİŞ dosye (sahib 2026-11-13, Aytən Heydərli müraciəti).

    Açılışı deaktiv olan (məs. ``hide_college_journals_20261110`` — «Kollec yazılmır») və heç bir AKTİV jurnala
    paylaşılmayan dosye siyahıda «Təsdiqlənib» kimi qalırdı: müəllim təsdiqlənmiş sillabusunun jurnala gəlmədiyini
    düşünürdü. Paylaşılan dosye (birləşdirilmiş ikiz jurnalın sillabusu yaşayan jurnalda görünür) siyahıda qalır."""
    active_share = SyllabusShare.objects.filter(syllabus_id=OuterRef("pk"), offering__is_active=True)
    return Q(offering__isnull=False, offering__is_active=False) & ~Exists(active_share)


def list_syllabi(
    *,
    organization,
    actor,
    period=None,
    academic_year=None,
    chair_unit=None,
    statuses=None,
    search: str = "",
    sort: str = "recent",
    mine: bool = False,
    include_periodless: bool = False,
):
    """Müəllim/kafedra siyahısı — filtr + sıralama tətbiq olunmuş queryset.

    ``mine`` — rəhbərin «Mənim fənlərim» süzgəci: əhatə daxilində yalnız
    ``own_q`` (öz yazdığı / apardığı açılışın dosyesi).

    ``include_periodless`` — il süzgəci SEMESTRSİZ «baza sillabus»u (köçürmə,
    açılışsız) da saxlayır: müəllimin cari il görünüşü (sahib 2026-10-27).
    """
    queryset = Syllabus.objects.filter(organization=organization, is_active=True).select_related(
        "subject", "period", "program", "offering", "current_version", "approved_version"
    )
    queryset = _scope_filter(queryset, actor)
    queryset = queryset.exclude(_hidden_journal_q())
    if mine:
        queryset = queryset.filter(own_q(actor))

    if period is not None:
        queryset = queryset.filter(period=period)
    if academic_year:
        year_q = Q(period__academic_year=academic_year)
        if include_periodless:
            year_q |= Q(period__isnull=True, offering__isnull=True)
        queryset = queryset.filter(year_q)
    if chair_unit is not None:
        queryset = queryset.filter(chair_unit=chair_unit)
    if statuses:
        queryset = queryset.filter(current_version__status__in=list(statuses))
    if search:
        # AXTARIŞ İNVARİANTI: siyahı sətri ixtisası «Ad · şifr» kimi GÖSTƏRİR
        # (`_list_cards.html` / `_list_table.html` → `row.program`), ona görə
        # həmin ad və HƏR İKİ nəsil şifr axtarıla da bilməlidir.
        # Dözümlü (sahib 2026-09-26): adlar az/ing hərfinə, kodlar ayırıcıya dözümlü.
        search_q = tolerant_q(
            search,
            ("subject__name", "program__name"),
            compact_fields=("subject__code", *(f"program__{field}" for field in PROGRAM_CODE_SEARCH_FIELDS)),
        )
        if search_q is not None:
            queryset = queryset.filter(search_q)

    queryset = queryset.annotate(_status_rank=_status_rank_annotation())
    return queryset.order_by(*SORT_KEYS.get(sort, SORT_KEYS["recent"]))


def status_counts(queryset) -> dict:
    """KPI kartları üçün status sayğacları (+ sillabussuz fənn ayrıca hesablanır)."""
    counts = {status.value: 0 for status in SyllabusStatus}
    for row in queryset.values_list("current_version__status", flat=True):
        if row in counts:
            counts[row] += 1
    counts["total"] = sum(counts[status.value] for status in SyllabusStatus)
    return counts


#: Təsdiq növbəsinin icazə verilən sıralama açarları (dizayn §3.3 — 3 variant).
#: ⚠️ «wait» = ən çox gözləyən BAŞDA, yəni ən köhnə ``submitted_at``.
QUEUE_SORT_KEYS = {
    "wait": ("submitted_at",),
    "subject": ("syllabus__subject__name",),
    "completion": ("completion_percent", "submitted_at"),
}


def review_queue(
    *,
    organization,
    actor,
    chair_unit=None,
    program=None,
    statuses=None,
    search: str = "",
    sort: str = "wait",
):
    """Kafedra müdirinin təsdiq növbəsi — ən çox gözləyən başda.

    İcazəsi olmayan və ya struktur əhatəsi tapılmayan aktor üçün BOŞ queryset
    qaytarılır (README §3.3 ``noscope`` vəziyyəti).

    Filtrlər dizayn §3.3-ün panelindəndir: axtarış (fənn adı/kodu/müəllim),
    status, kafedra VƏ YA proqram, sıralama. Hamısı SERVER tərəfdədir — kliyent
    öz süzgəcini qurmur, ona görə əhatə heç bir halda kənara çıxa bilmir.
    """
    if not actor.is_superadmin and not actor.has(PERM_REVIEW):
        return SyllabusVersion.objects.none()

    queryset = SyllabusVersion.objects.filter(
        organization=organization, status__in=sorted(statuses or QUEUE_STATUSES)
    ).select_related(
        "syllabus",
        "syllabus__subject",
        "syllabus__author",
        "syllabus__program",
        "syllabus__period",
        "syllabus__chair_unit",
        "syllabus__approved_version",
        "syllabus__offering__group",
        "submitted_by",
        "reviewer",
    )

    if not actor.is_superadmin:
        scope = actor.scope_for(PERM_REVIEW)
        if scope.is_unit_scoped:
            queryset = queryset.filter(
                scope.unit_subtree_q(path_field="syllabus__chair_unit__path", id_field="syllabus__chair_unit__id")
            )
        elif not scope.is_org_wide:
            return SyllabusVersion.objects.none()

    if chair_unit is not None:
        queryset = queryset.filter(syllabus__chair_unit=chair_unit)
    if program is not None:
        queryset = queryset.filter(syllabus__program=program)
    if search:
        # Təsdiq növbəsi də ixtisası şifrlə göstərir (`_review_queue.html`).
        search_q = tolerant_q(
            search,
            (
                "syllabus__subject__name",
                "syllabus__author__first_name",
                "syllabus__author__last_name",
                "syllabus__program__name",
            ),
            compact_fields=(
                "syllabus__subject__code",
                *(f"syllabus__program__{field}" for field in PROGRAM_CODE_SEARCH_FIELDS),
            ),
        )
        if search_q is not None:
            queryset = queryset.filter(search_q)
    return queryset.order_by(*QUEUE_SORT_KEYS.get(sort, QUEUE_SORT_KEYS["wait"]))


def version_diff(old_version, new_version) -> dict:
    """İki versiyanın bölmə-bölmə fərqi.

    Nəticə: ``{section_id: {"changed": bool, "old": data, "new": data}}`` —
    dizayndakı yanaşı diff kartı bunun üzərində qurulur. ``assess`` bal bölgüsünü sistem
    yazır (standart; sahib 2026-10-10 qaydası onu 20 → 30 dəyişə bilər) — o, «dəyişib» sayılmır.
    """
    from .versioning import comparable_section_data

    old_map = {row.section_id: (row.data or {}) for row in old_version.sections.all()} if old_version else {}
    new_map = {row.section_id: (row.data or {}) for row in new_version.sections.all()} if new_version else {}
    result = {}
    for section_id in SECTION_ORDER:
        old_data = old_map.get(section_id, {})
        new_data = new_map.get(section_id, {})
        result[section_id] = {
            "changed": comparable_section_data(section_id, old_data) != comparable_section_data(section_id, new_data),
            "old": old_data,
            "new": new_data,
        }
    return result


def version_timeline(syllabus) -> list:
    """Dosyenin xronologiyası: versiyalar + qərar qeydləri (yeni → köhnə)."""
    events: list = []
    versions = list(syllabus.versions.select_related("approved_by", "created_by").all())
    by_id = {version.pk: version for version in versions}
    for version in versions:
        events.append(
            {
                "kind": "version",
                "at": version.created_at,
                "version": version.label,
                "status": version.status,
                "actor": version.created_by,
            }
        )
    reviews = SyllabusReview.objects.filter(version__syllabus=syllabus).select_related("actor")
    for review in reviews:
        version = by_id.get(review.version_id)
        events.append(
            {
                "kind": "review",
                "at": review.created_at,
                "version": version.label if version else "",
                "decision": review.decision,
                "reason": review.reason,
                "actor": review.actor,
            }
        )
    events.sort(key=lambda event: event["at"], reverse=True)
    return events


def audit_entries(syllabus, *, limit: int = 100):
    """Dosyeyə aid MÖVCUD audit jurnalı sətirləri (yeni jurnal icad edilmir)."""
    from django.apps import apps as django_apps
    from django.contrib.contenttypes.models import ContentType

    audit_log = django_apps.get_model("audit", "AuditLog")
    content_type = ContentType.objects.get_for_model(SyllabusVersion)
    version_ids = list(syllabus.versions.values_list("pk", flat=True))
    return (
        audit_log.objects.filter(content_type=content_type, object_id__in=[str(pk) for pk in version_ids])
        .select_related("user")
        .order_by("-created_at")[:limit]
    )


__all__ = [
    "QUEUE_SORT_KEYS",
    "current_academic_year",
    "current_year_source_q",
    "in_current_year",
    "SORT_KEYS",
    "audit_entries",
    "has_broad_view_scope",
    "list_syllabi",
    "group_taught_q",
    "own_q",
    "review_queue",
    "status_counts",
    "version_diff",
    "version_timeline",
]

"""«Kafedra materialları» (``unit-subject-folders``) — tyutor / laborantın YALNIZ-OXU qovluq görünüşü.

Sahib 2026-10-27: «özlərinə aid olan kafedra … dərs materialı varsa ona baxmaq olsun». Vəziyyətlər (``state``):
``no_org`` · ``noscope`` (açar / əhatə yoxdur) · ``list`` · ``folder`` (``sf_folder``) · ``missing``.
Əhatə və görünüş qaydası ``services.unit_view``-dadır; bu panel heç bir yazı formu / düyməsi göstərmir.
Sorğu sayı sətir sayından asılı deyil (sayğac subquery-dir, siyahı ``PAGE_SIZE``-lik səhifələrlə).
"""

from __future__ import annotations

from urllib.parse import urlencode

from django.db.models import Count, F, IntegerField, OuterRef, Q, Subquery, Sum, Value
from django.db.models.functions import Coalesce
from django.utils import timezone
from django.utils.translation import pgettext

from core.count_page import count_page

from .. import public
from ..constants import SECTION_UNIT, FolderStatus
from ..models import FolderMaterial, SubjectFolder
from ..services import lookups, unit_filters, unit_view
from ..services.queries import tolerant_q
from . import common

_CTX = "subject_folder.ui"

#: Bir səhifədə qovluq kartı (sahib 2026-12-08: əvvəlki 120-lik tavan əvəzinə səhifələmə).
PAGE_SIZE = 24

#: «Material» süzgəci (sahib 2026-12-08): materialı olan / boş qovluqlar.
_MATERIAL_FILTERS = ("has", "empty")

#: «Sıralama»: boş açar = semestr (yeni → köhnə), fənn, ad.
_SORTS = {
    "": ("-period__start_date", "subject__name", "title"),
    "materials": ("-visible_materials", "subject__name", "title"),
    "few": ("visible_materials", "subject__name", "title"),
    "teacher": ("owner__last_name", "owner__first_name", "subject__name"),
    "subject": ("subject__name", "title", "-period__start_date"),
}

#: «Semestr» süzgəcində bütün semestrləri (arxiv daxil) açan dəyər; boş dəyər = yalnız cari (bitməmiş) semestrlər.
PERIOD_ALL = "all"


def unit_panel(context) -> dict:
    request, organization, user, base = common.resolve(context)
    if organization is None or not lookups.is_authenticated(user):
        return {"state": "no_org"}
    urls = {"list": common.section_url(base, SECTION_UNIT)}
    if not unit_view.has_unit_view(user, organization):
        return {"state": "noscope", "urls": urls}
    folder_id = common.uuid_param(request, "folder")
    if folder_id is not None:
        return _folder_state(organization, user, urls, folder_id)
    return _list_state(request, organization, user, base, urls)


def _period_label(period) -> str:
    """Semestr adı + tədris ili («Payız · 2026/2027») — adlar illər üzrə təkrarlanır, il olmadan seçilmir."""
    name = getattr(period, "name", "") or ""
    if not name:
        return pgettext(_CTX, "Semestrsiz")
    year = str(getattr(period, "academic_year", "") or "").strip()
    return f"{name} · {year}" if year and year not in name else name


def _current_q() -> Q:
    """Cari görünüş (MR-001175, 2026-12-04): aktiv qovluq + semestri bitməyib (və ya semestrsiz).

    Laborant keçmiş illərin «Payız» / «Yaz» qovluqlarını cari olanlardan ayıra bilmirdi; arxiv «Hamısı» seçimindədir.
    """
    today = timezone.localdate()
    return Q(status=FolderStatus.ACTIVE) & (
        Q(period__isnull=True) | Q(period__end_date__isnull=True) | Q(period__end_date__gte=today)
    )


def _visible_material_count():
    rows = (
        FolderMaterial.objects.filter(folder_id=OuterRef("pk"), is_published=True, is_archived=False)
        .filter(Q(topic__isnull=True) | Q(topic__is_archived=False))
        .order_by()
        .values("folder_id")
        .annotate(n=Count("pk"))
        .values("n")
    )
    return Coalesce(Subquery(rows, output_field=IntegerField()), Value(0))


def _int_param(request, name: str):
    value = common.param(request, name, limit=12)
    return int(value) if value.isdigit() else None


def _list_state(request, organization, user, base, urls) -> dict:
    show_all = common.param(request, "period") == PERIOD_ALL
    period_id = None if show_all else common.uuid_param(request, "period")
    faculty_id = common.uuid_param(request, "faculty")
    chair_id = common.uuid_param(request, "chair")
    teacher_id = _int_param(request, "teacher")
    materials_filter = common.param(request, "materials")
    materials_filter = materials_filter if materials_filter in _MATERIAL_FILTERS else ""
    sort = common.param(request, "sort")
    sort = sort if sort in _SORTS else ""
    search = common.param(request, "q", limit=120)
    scoped = unit_view.visible_folders(user, organization)
    period_rows = (
        SubjectFolder._meta.get_field("period")
        .related_model.objects.filter(pk__in=scoped.order_by().exclude(period=None).values("period_id"))
        .order_by(F("start_date").desc(nulls_last=True), "name")
    )
    period_options = [{"value": str(period.pk), "label": _period_label(period)} for period in period_rows]
    if period_id is not None:
        scoped = scoped.filter(period_id=period_id)
    elif not show_all:
        scoped = scoped.filter(_current_q())
    # Sahib 2026-12-08: fakültə / kafedra / müəllim süzgəcləri. Seçim siyahıları semestr süzgəcindən sonrakı
    # qovluqlardan qurulur; kafedra siyahısı seçilmiş fakültəyə, müəllim siyahısı fakültə + kafedraya daralır.
    faculty_choices = unit_filters.faculty_options(organization, scoped)
    chair_choices = unit_filters.chair_options(organization, scoped, faculty_id=faculty_id)
    folders = scoped
    if faculty_id is not None:
        folders = folders.filter(unit_filters.faculty_q(organization, faculty_id))
    if chair_id is not None:
        folders = folders.filter(unit_filters.chair_q(organization, chair_id))
    teacher_choices = unit_filters.teacher_options(folders)
    if teacher_id is not None:
        folders = folders.filter(owner_id=teacher_id)
    clause = tolerant_q(
        search, ("title", "subject__name", "owner__first_name", "owner__last_name"), compact_fields=("subject__code",)
    )
    if clause is not None:
        folders = folders.filter(clause)
    folders = folders.annotate(visible_materials=_visible_material_count())
    # Göstəricilər material süzgəcindən ƏVVƏL: «boş qovluq» sayı hər zaman görünür (bir sorğu).
    totals = folders.order_by().aggregate(
        n=Count("pk"),
        materials=Sum("visible_materials"),
        empty=Count("pk", filter=Q(visible_materials=0)),
        teachers=Count("owner_id", distinct=True),
    )
    if materials_filter == "has":
        folders = folders.filter(visible_materials__gt=0)
    elif materials_filter == "empty":
        folders = folders.filter(visible_materials=0)
    total = folders.order_by().count() if materials_filter else totals["n"] or 0
    ordered = folders.select_related("subject", "period", "owner").order_by(*_SORTS[sort], "pk")
    page = count_page(total, PAGE_SIZE, common.param(request, "page") or 1)
    rows = [
        {
            "folder": folder,
            "url": common.section_url(base, SECTION_UNIT, folder=folder.pk),
            "teacher": common.user_name(folder.owner),
            "period_label": _period_label(folder.period),
            "materials": folder.visible_materials,
        }
        for folder in (ordered[page.start_index() - 1 : page.end_index()] if total else ())
    ]
    everything = [
        {"value": "", "label": pgettext(_CTX, "Cari semestrlər")},
        {"value": PERIOD_ALL, "label": pgettext(_CTX, "Hamısı (arxiv daxil)")},
    ]
    query = {
        "section": SECTION_UNIT,
        "sf_period": PERIOD_ALL if show_all else str(period_id or ""),
        "sf_faculty": str(faculty_id or ""),
        "sf_chair": str(chair_id or ""),
        "sf_teacher": str(teacher_id or ""),
        "sf_materials": materials_filter,
        "sf_sort": sort,
        "sf_q": search,
    }
    return {
        "state": "list",
        "urls": urls,
        "folders": rows,
        "page_obj": page,
        "pagination_query": urlencode({key: value for key, value in query.items() if value}),
        "is_filtered": bool(
            period_id or show_all or search or faculty_id or chair_id or teacher_id or materials_filter
        ),
        "filter_count_label": pgettext(_CTX, "Nəticə: %(count)d qovluq") % {"count": total},
        "filter_fields": [
            {
                "name": "sf_period",
                "label": pgettext(_CTX, "Semestr"),
                "kind": "select",
                "options": everything + period_options,
                "value": PERIOD_ALL if show_all else str(period_id or ""),
            },
            _select(
                "sf_faculty", pgettext(_CTX, "Fakültə"), pgettext(_CTX, "Bütün fakültələr"), faculty_choices, faculty_id
            ),
            _select("sf_chair", pgettext(_CTX, "Kafedra"), pgettext(_CTX, "Bütün kafedralar"), chair_choices, chair_id),
            _select(
                "sf_teacher", pgettext(_CTX, "Müəllim"), pgettext(_CTX, "Bütün müəllimlər"), teacher_choices, teacher_id
            ),
            {
                "name": "sf_materials",
                "label": pgettext(_CTX, "Material"),
                "kind": "select",
                "options": [
                    {"value": "", "label": pgettext(_CTX, "Hamısı")},
                    {"value": "has", "label": pgettext(_CTX, "Materialı olanlar")},
                    {"value": "empty", "label": pgettext(_CTX, "Boş qovluqlar")},
                ],
                "value": materials_filter,
            },
            {
                "name": "sf_sort",
                "label": pgettext(_CTX, "Sıralama"),
                "kind": "select",
                "options": [
                    {"value": "", "label": pgettext(_CTX, "Semestr, fənn")},
                    {"value": "materials", "label": pgettext(_CTX, "Ən çox material")},
                    {"value": "few", "label": pgettext(_CTX, "Ən az material")},
                    {"value": "teacher", "label": pgettext(_CTX, "Müəllim (A–Z)")},
                    {"value": "subject", "label": pgettext(_CTX, "Fənn (A–Z)")},
                ],
                "value": sort,
            },
            {
                "name": "sf_q",
                "label": pgettext(_CTX, "Axtarış"),
                "kind": "search",
                "value": search,
                "placeholder": pgettext(_CTX, "Fənn, qovluq və ya müəllim…"),
                "wide": True,
            },
        ],
        "kpi_tiles": [
            {"label": pgettext(_CTX, "QOVLUQLAR"), "value": total},
            {
                "label": pgettext(_CTX, "MATERİAL"),
                "value": totals["materials"] or 0,
                "note": pgettext(_CTX, "dərc edilmiş"),
            },
            {
                "label": pgettext(_CTX, "BOŞ QOVLUQ"),
                "value": totals["empty"] or 0,
                "tone": "accent-warning" if totals["empty"] else "accent-success",
                "note": pgettext(_CTX, "dərc edilmiş materialı yoxdur"),
            },
            {"label": pgettext(_CTX, "MÜƏLLİM"), "value": totals["teachers"] or 0},
        ],
    }


def _select(name: str, label: str, all_label: str, options: list[dict], value) -> dict:
    return {
        "name": name,
        "label": label,
        "kind": "select",
        "options": [{"value": "", "label": all_label}] + options,
        "value": str(value or ""),
        "searchable": True,
    }


def _folder_state(organization, user, urls, folder_id) -> dict:
    folder = (
        SubjectFolder.objects.filter(organization=organization, pk=folder_id)
        .select_related("organization", "subject", "period", "owner")
        .first()
    )
    if folder is None or not unit_view.covers_folder(user, folder):
        return {"state": "missing", "urls": urls}
    # Sahib 2026-11-19 (Monitorinq şöbəsi: «fənn qovluqlarına FULL baxmaq»): jurnalı oxuya bilən əməkdaş
    # (``unit_view.is_full_viewer``) qovluğu TAM görür: dərc edilməmiş
    # material və tapşırıqlar da (göndəriş sayı ilə). Yalnız ``subject_folder.view_unit`` daşıyan (tyutor /
    # laborant) əvvəlki kimi yalnız dərc edilmiş materialı görür. Yazı əməli heç bir halda yoxdur.
    full = unit_view.is_full_viewer(user, folder)
    topics: dict = {}
    general = {"materials": [], "tasks": []}

    def bucket(item):
        if item.topic_id is None:
            return general
        return topics.setdefault(item.topic_id, {"topic": item.topic, "materials": [], "tasks": []})

    materials = unit_view.all_materials(folder) if full else unit_view.published_materials(folder)
    for material in materials:
        bucket(material)["materials"].append(_material_row(material))
    task_count = 0
    if full:
        for task in unit_view.all_tasks(folder):
            bucket(task)["tasks"].append(_task_row(task))
            task_count += 1
    return {
        "state": "folder",
        "urls": urls,
        "folder": folder,
        "teacher": common.user_name(folder.owner),
        "period_label": _period_label(folder.period),
        "topics": sorted(topics.values(), key=lambda row: (row["topic"].order, row["topic"].week_no or 0)),
        "general": general if (general["materials"] or general["tasks"]) else None,
        "is_full_view": full,
        "task_count": task_count,
    }


def _task_row(task) -> dict:
    return {
        "task": task,
        "kind_label": str(public.TaskKind(task.kind).label),
        "max_points": task.max_points if task.kind == public.TaskKind.SELFWORK else None,
        "hidden": not unit_view.is_visible_item(task),
        "sent": task.sent_count,
    }


def _material_row(material) -> dict:
    return {
        "material": material,
        "hidden": not unit_view.is_visible_item(material),
        "download_url": common.material_download_url(material) if material.file else "",
        "size": common.human_size(material.size) if material.file else "",
        "kind_label": str(public.MaterialKind(material.kind).label),
    }


__all__ = ["PAGE_SIZE", "PERIOD_ALL", "unit_panel"]

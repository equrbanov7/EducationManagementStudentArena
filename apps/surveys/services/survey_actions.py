"""«Siz dediniz — biz etdik» (sahib 2026-12-08) — sorğudan sonra görülən tədbirlər.

Məmnuniyyət sorğusunda «Tələbə səsi» aşağı çıxdı (müraciət və şikayətlərə cavab — 3,6): tələbə rəyinin
nəticə verdiyini görməlidir. Bu modul üç işi görür:

* **İdarə** (qurucunun «Görülən tədbirlər» tab-ı): əlavə et / düzəlt / sil / sıranı dəyiş / dərc et.
  İcazə view-dadır (``survey.manage`` + ``survey_access.can_manage_survey`` — yaradan, RİM, superadmin);
  müəllim qiymətləndirmə dəstinə tədbir bağlanmır (auditoriyası kampaniyadadır).
* **Görünüş** (:func:`visible_action_surveys`): yalnız DƏRC OLUNMUŞ bəndlər; sorğu dərc olunmuş, bağlı
  və ya arxivdədir (bağlı sorğu siyahıda qalır). Görən — sorğunun auditoriyası (``audience.user_in_audience``,
  tələbə üçün ``audience_scope`` qaydası) və nəticəni görə bilən əməkdaş (``survey_access.viewable_surveys``).
  Nəticə, say, kimlik heç vaxt göstərilmir. Sorğu büdcəsi sabitdir: sorğu sayından asılı deyil.
* **Bildiriş** (:func:`notify_published`): «Bildiriş göndər» düyməsi — dərc olunmuş, hələ bildirilməmiş
  bəndlər atomik «iddia» olunur (``UPDATE … WHERE notified_at IS NULL``), auditoriyaya BİR toplu bildiriş
  gedir; təkrar basmaq yeni dərc olunmuş bənd yoxdursa heç nə göndərmir.
"""

from __future__ import annotations

import datetime
import logging

from django.conf import settings
from django.contrib.auth import get_user_model
from django.core.exceptions import ValidationError
from django.db import transaction
from django.db.models import Exists, Max, OuterRef
from django.urls import reverse
from django.utils import timezone, translation
from django.utils.translation import pgettext

from ..constants import SurveyKind, SurveyStatus
from ..models import ActionStatus, Survey, SurveyActionItem
from ..models.actions import DID_MAX_LENGTH, RESPONSIBLE_MAX_LENGTH, SAID_MAX_LENGTH
from .audience import (
    FAMILY_STUDENTS,
    _unit_paths,
    audience_families,
    audience_user_ids,
    normalize_filter,
    role_families,
    user_in_audience,
)

logger = logging.getLogger(__name__)
_CTX = "surveys.actions"
EVENT_ACTIONS_PUBLISHED = "survey_actions_published"
VISIBLE_STATUSES = (SurveyStatus.PUBLISHED, SurveyStatus.CLOSED, SurveyStatus.ARCHIVED)
MAX_ITEMS = 50
LIST_LIMIT = 60
BATCH_SIZE = 1000
#: Tələbənin səhifəsi — «Sorğular» bölməsinin içində (``?sv_actions=1``).
PAGE_PARAM = "sv_actions"


def page_url() -> str:
    return reverse("accounts:profile") + f"?section=surveys-inbox&{PAGE_PARAM}=1"


def supports_actions(survey) -> bool:
    return survey is not None and not survey.is_teacher_evaluation


# ── İdarə ───────────────────────────────────────────────────────────────────


def _date(raw):
    raw = (raw or "").strip()
    if not raw:
        return None
    try:
        return datetime.date.fromisoformat(raw)
    except ValueError as exc:
        raise ValidationError(pgettext(_CTX, "Tarix düzgün formatda deyil.")) from exc


def clean(post) -> dict:
    """Formadan etibarlı dəyərlər (``said`` və ``did`` məcburidir)."""
    said = " ".join(str(post.get("said") or "").split())
    did = str(post.get("did") or "").strip()
    responsible = " ".join(str(post.get("responsible") or "").split())
    status = str(post.get("status") or ActionStatus.PLANNED)
    if not said:
        raise ValidationError(pgettext(_CTX, "«Siz dediniz» sahəsini doldurun."))
    if not did:
        raise ValidationError(pgettext(_CTX, "«Biz etdik» sahəsini doldurun."))
    if len(said) > SAID_MAX_LENGTH or len(did) > DID_MAX_LENGTH or len(responsible) > RESPONSIBLE_MAX_LENGTH:
        raise ValidationError(pgettext(_CTX, "Mətn çox uzundur — qısaldın."))
    if status not in ActionStatus.values:
        raise ValidationError(pgettext(_CTX, "Vəziyyət düzgün seçilməyib."))
    return {
        "said": said,
        "did": did,
        "responsible": responsible,
        "status": status,
        "due_on": _date(post.get("due_on")),
        "is_published": post.get("is_published") == "1",
    }


def _audit(survey, action, *, by_user, request, item=None):
    from .survey_builder import audit

    changes = {"item": item.pk} if item is not None else {}
    audit(survey, by_user=by_user, action=f"actions_{action}", changes=changes, request=request)


def _apply_publish(item, publish: bool) -> None:
    if publish and not item.is_published:
        item.published_at = timezone.now()
    item.is_published = publish


def add_item(survey, post, *, by_user=None, request=None) -> SurveyActionItem:
    values = clean(post)
    with transaction.atomic():
        items = SurveyActionItem.objects.select_for_update().filter(survey=survey)
        if items.count() >= MAX_ITEMS:
            raise ValidationError(
                pgettext(_CTX, "Bir sorğuya ən çox %(n)s tədbir əlavə etmək olar.") % {"n": MAX_ITEMS}
            )
        last = items.aggregate(top=Max("order"))["top"]
        publish = values.pop("is_published")
        item = SurveyActionItem(
            organization_id=survey.organization_id,
            survey=survey,
            order=(last or 0) + 1,
            created_by=by_user if getattr(by_user, "pk", None) else None,
            **values,
        )
        _apply_publish(item, publish)
        item.save()
        _audit(survey, "add", by_user=by_user, request=request, item=item)
    return item


def update_item(survey, item, post, *, by_user=None, request=None) -> SurveyActionItem:
    values = clean(post)
    with transaction.atomic():
        publish = values.pop("is_published")
        for key, value in values.items():
            setattr(item, key, value)
        _apply_publish(item, publish)
        item.save()
        _audit(survey, "update", by_user=by_user, request=request, item=item)
    return item


def delete_item(survey, item, *, by_user=None, request=None) -> None:
    with transaction.atomic():
        _audit(survey, "delete", by_user=by_user, request=request, item=item)
        item.delete()


def move_item(survey, item, direction, *, by_user=None, request=None) -> None:
    with transaction.atomic():
        rows = list(SurveyActionItem.objects.select_for_update().filter(survey=survey).order_by("order", "created_at"))
        index = next((i for i, row in enumerate(rows) if row.pk == item.pk), None)
        target = None if index is None else index + (-1 if direction == "up" else 1)
        if target is None or not 0 <= target < len(rows):
            return
        rows[index], rows[target] = rows[target], rows[index]
        for position, row in enumerate(rows, start=1):
            if row.order != position:
                row.order = position
                row.save(update_fields=["order", "updated_at"])


def item_for(survey, raw_id):
    import uuid

    try:
        pk = uuid.UUID(str(raw_id))
    except (TypeError, ValueError, AttributeError) as exc:
        raise ValidationError(pgettext(_CTX, "Tədbir tapılmadı.")) from exc
    item = SurveyActionItem.objects.filter(survey=survey, pk=pk).first()
    if item is None:
        raise ValidationError(pgettext(_CTX, "Tədbir tapılmadı."))
    return item


def notify_published(survey, *, by_user=None, request=None) -> int:
    """Dərc olunmuş, bildirilməmiş bəndlər üçün auditoriyaya BİR toplu bildiriş; alıcı sayını qaytarır."""
    if survey.status not in VISIBLE_STATUSES:
        raise ValidationError(pgettext(_CTX, "Bildiriş yalnız dərc olunmuş və ya bağlanmış sorğu üçün göndərilir."))
    with transaction.atomic():
        claimed = SurveyActionItem.objects.filter(survey=survey, is_published=True, notified_at__isnull=True).update(
            notified_at=timezone.now()
        )
        if not claimed:
            raise ValidationError(pgettext(_CTX, "Bildiriş göndəriləcək yeni dərc olunmuş tədbir yoxdur."))
        _audit(survey, "notify", by_user=by_user, request=request)
    recipients = sorted(audience_user_ids(survey))
    if recipients:
        _schedule(survey, recipients)
    return len(recipients)


def _schedule(survey, recipients) -> None:
    survey_id, organization, title_value = survey.pk, survey.organization, survey.title
    link = page_url()

    def _send():
        try:
            from apps.notifications.models import NotificationType
            from apps.notifications.public import create_notification_for_users

            User = get_user_model()
            with translation.override(settings.LANGUAGE_CODE):
                title = pgettext(_CTX, "Sorğunuz əsasında görülən tədbirlər dərc olundu")
                message = pgettext(_CTX, "«%(title)s» sorğusunda dediklərinizə əsasən görülən işlərə baxın.") % {
                    "title": title_value[:120]
                }
            for start in range(0, len(recipients), BATCH_SIZE):
                create_notification_for_users(
                    recipients=list(User.objects.filter(pk__in=recipients[start : start + BATCH_SIZE]).only("pk")),
                    title=title,
                    message=message,
                    link=link,
                    notification_type=NotificationType.SYSTEM,
                    organization=organization,
                    metadata={"event": EVENT_ACTIONS_PUBLISHED, "survey_id": str(survey_id)},
                )
        except Exception:  # pragma: no cover — bildiriş əməli bloklamır
            logger.exception("survey actions notification failed (survey=%s)", survey_id)

    transaction.on_commit(_send)


# ── Görünüş ─────────────────────────────────────────────────────────────────


def _memberships(request):
    memberships = getattr(request, "org_memberships", None)
    if memberships is None:
        from .inbox import _memberships as load

        memberships = load(request.user, request.organization)
    return memberships


def _candidates(organization):
    published = SurveyActionItem.objects.filter(survey_id=OuterRef("pk"), is_published=True)
    return list(
        Survey.objects.filter(organization=organization, status__in=VISIBLE_STATUSES)
        .exclude(kind=SurveyKind.TEACHER_EVALUATION)
        .filter(Exists(published))
        .select_related("organization")
        .order_by("-closes_on", "-created_at")[:LIST_LIMIT]
    )


def _audience_surveys(request, surveys) -> list:
    user = request.user
    memberships = _memberships(request)
    families = role_families(memberships)
    surveys = [survey for survey in surveys if audience_families(survey.audience) & families]
    if not surveys:
        return []
    rows = None
    if FAMILY_STUDENTS in families and any(FAMILY_STUDENTS in audience_families(s.audience) for s in surveys):
        from .audience_scope import eligible_student_rows

        rows = eligible_student_rows(request.organization.pk, [user.pk])
    unit_ids = sorted({key for survey in surveys for key in normalize_filter(survey.audience_filter)["units"]})
    paths = _unit_paths(request.organization.pk, unit_ids) if unit_ids else {}
    return [
        survey
        for survey in surveys
        if user_in_audience(survey, user, memberships, student_rows=rows if rows is not None else [], unit_paths=paths)
    ]


def visible_action_surveys(request) -> list:
    """``[{"survey", "title", "closed", "items": [SurveyActionItem]}]`` — istifadəçinin görə bildiyi sorğular."""
    organization = getattr(request, "organization", None)
    user = getattr(request, "user", None)
    if organization is None or user is None or not getattr(user, "is_authenticated", False):
        return []
    if getattr(request, "is_view_as", False):
        return []
    surveys = _candidates(organization)
    if not surveys:
        return []
    visible = {survey.pk for survey in _audience_surveys(request, surveys)}
    rest = [survey for survey in surveys if survey.pk not in visible]
    if rest:
        from .survey_access import may_view_any, viewable_surveys

        if may_view_any(user, request):
            visible |= {survey.pk for survey in viewable_surveys(rest, user, request=request)}
    surveys = [survey for survey in surveys if survey.pk in visible]
    if not surveys:
        return []
    grouped: dict = {survey.pk: [] for survey in surveys}
    for item in SurveyActionItem.objects.filter(survey_id__in=list(grouped), is_published=True).order_by(
        "order", "created_at"
    ):
        grouped[item.survey_id].append(item)
    today = timezone.localdate()
    return [
        {
            "survey": survey,
            "title": survey.display_title,
            "closed": survey.effective_status(today) != SurveyStatus.PUBLISHED,
            "items": grouped[survey.pk],
        }
        for survey in surveys
        if grouped[survey.pk]
    ]


def inbox_block(request) -> dict | None:
    """«Sorğular» bölməsindəki «Siz dediniz — biz etdik» bloku (yalnız görəcəyiniz bir şey varsa)."""
    rows = visible_action_surveys(request)
    if not rows:
        return None
    return {"surveys": len(rows), "items": sum(len(row["items"]) for row in rows), "url": page_url()}


# ── Qurucu tab-ı ────────────────────────────────────────────────────────────


def builder_context(survey) -> dict:
    items = list(SurveyActionItem.objects.filter(survey=survey).order_by("order", "created_at"))
    statuses = [{"value": value, "label": str(label)} for value, label in ActionStatus.choices]
    return {
        "items": items,
        "count": len(items),
        "first_id": items[0].pk if items else None,
        "last_id": items[-1].pk if items else None,
        "statuses": statuses,
        "post_url": reverse("surveys:builder_actions", args=[survey.pk]),
        "next_url": reverse("accounts:profile") + f"?section=surveys-builder&survey={survey.pk}&tab=actions",
        "pending_notice": sum(1 for item in items if item.is_published and item.notified_at is None),
        "can_notify": survey.status in VISIBLE_STATUSES,
        "published": sum(1 for item in items if item.is_published),
        "max_items": MAX_ITEMS,
        "page_url": page_url(),
        "said_max": SAID_MAX_LENGTH,
        "did_max": DID_MAX_LENGTH,
        "responsible_max": RESPONSIBLE_MAX_LENGTH,
    }

"""Sətir modalının törəmə sahələri — fəsil semestrdən, ixtisas qruplardan (sahib 2026-12-01).

Sahib: «Semestr (dövr) və Fəsil eyni şeydir — birini saxla»; «bir fənni patokda müxtəlif ixtisasların qrupları
keçir, tək ixtisas seçimi çaşdırır». Model DƏYİŞMİR (``season`` və tək ``specialty`` FK qalır — kart ailə açarı,
dublikat yoxlaması, plan generatoru, hesabatlar onları oxuyur); modal isə onları artıq istifadəçidən SORUŞMUR:

* **fəsil** — semestr (``period_id``) seçilibsə ondan törədilir (``plan_calendar.season_from_period`` — ay qaydası,
  ``accounts`` mühasibat dövrləri ilə EYNİ). Göndərilən ``season`` bu halda atılır ki, köhnə/gizli dəyər dövrlə
  ziddiyyət yaratmasın. Semestr yoxdursa gizli sahədəki dəyər (sətrin öz fəsli, plan təklifi) qalır;
* **ixtisas** — ``specialty_id`` boşdursa və qruplar seçilibsə, qrupların ixtisas əcdadlarından ƏN ÇOX təkrarlanan
  (bərabərlikdə seçimdəki ilk qrupun ixtisası). Açıq seçilmiş ixtisas («Əlavə sahələr») toxunulmaz qalır.

Yalnız HTTP qatı (``distribution_api.row_save``) işlədir — daxili təmir əmrləri ``save_row``-u birbaşa çağırır və
öz açıq dəyərlərini göndərir.
"""

from __future__ import annotations

from collections import Counter

from django.apps import apps as django_apps

from core.constants import OrgUnitType
from core.http_ids import parse_uuid

from ..constants import Season
from .plan_calendar import season_from_period


def _path_ids(path: str) -> list[str]:
    return [part for part in (path or "").split("/") if part]


def specialty_by_group(groups, specialty_ids) -> dict[str, str]:
    """``{qrup id: ixtisas id}`` — qrupun ``path``-ındakı ən yaxın ixtisas əcdadı (saf funksiya).

    ``groups`` — ``id``/``path`` açarlı lüğətlər və ya obyektlər; ``specialty_ids`` — ixtisas ``OrgUnit`` id-ləri.
    """
    known = {str(pk) for pk in specialty_ids}
    found: dict[str, str] = {}
    for group in groups:
        group_id = str(group["id"] if isinstance(group, dict) else group.pk)
        path = group["path"] if isinstance(group, dict) else group.path
        for part in reversed(_path_ids(path)):  # ``path`` = «əcdad/…/özü» — ən yaxın əcdaddan yuxarı
            if part != group_id and part in known:
                found[group_id] = part
                break
    return found


def specialty_for_groups(organization, group_ids) -> str:
    """Seçilmiş qrupların ən çox təkrarlanan ixtisası (id, mətn); tapılmasa ``""``."""
    if isinstance(group_ids, str):
        group_ids = [group_ids]
    # Pozuq id (``"x"``) ``pk__in``-də ValidationError → 500 verməsin: yalnız UUID-lər (``core.http_ids``).
    wanted = [str(pk) for pk in (parse_uuid(gid) for gid in (group_ids or [])) if pk is not None]
    if not wanted:
        return ""
    OrgUnit = django_apps.get_model("organizations", "OrgUnit")
    groups = list(
        OrgUnit.objects.filter(organization=organization, pk__in=wanted, unit_type=OrgUnitType.GROUP).values(
            "id", "path"
        )
    )
    ancestors = {part for group in groups for part in _path_ids(group["path"])}
    specialty_ids = OrgUnit.objects.filter(
        organization=organization, pk__in=ancestors, unit_type=OrgUnitType.SPECIALTY
    ).values_list("id", flat=True)
    by_group = specialty_by_group(groups, specialty_ids)
    # Bərabərlikdə istifadəçinin seçim sırası həlledicidir (``Counter.most_common`` sabit sıralıdır).
    counts = Counter(by_group[gid] for gid in wanted if gid in by_group)
    return counts.most_common(1)[0][0] if counts else ""


def prepare_row_payload(organization, payload: dict) -> dict:
    """Modalın gövdəsini ``save_row`` üçün hazırlayır (fəsil / ixtisas törəməsi; bax modul docstring-i)."""
    data = dict(payload)
    if data.get("period_id"):
        data.pop("season", None)  # ``save_row`` fəsli dövrdən törədir
    elif "season" in data and not str(data.get("season") or "").strip():
        data.pop("season")  # boş gizli sahə — sətrin mövcud fəsli dəyişmir
    if not data.get("specialty_id") and data.get("group_ids"):
        derived = specialty_for_groups(organization, data.get("group_ids"))
        if derived or "specialty_id" in data:
            data["specialty_id"] = derived
    return data


def period_season(period) -> tuple[str, str]:
    """Açılış siyahısı üçün dövrün fəsli: ``(dəyər, etiket)`` — ``save_row``-un törədəcəyi dəyərin EYNİSİ."""
    season = season_from_period(period)
    return str(season), str(Season(season).label)


__all__ = ["period_season", "prepare_row_payload", "specialty_by_group", "specialty_for_groups"]

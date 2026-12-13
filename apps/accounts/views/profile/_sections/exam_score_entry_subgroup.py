"""«Tələbə balları» — «Alt qrup balı» sütunu (sahib 2026-12-13, 7-ci tələb).

``exam_score_entry`` modulundan ayrılıb (modul ölçüsü büdcəsi): tələbənin host jurnalındakı YEKUN balı rəqəm
kimi, üzərinə kliklə həmin balın yazıldığı (host) ekrana keçid.
"""

from __future__ import annotations

from django.urls import reverse

from apps.accounts.views._helpers.formatting import _append_query_params


def attach_subgroup_links(section, service, offering, *, is_superadmin, section_key, mode_group) -> None:
    """Tələbənin host jurnalındakı YEKUN balı + host ekrana keçid (``ese_q`` ilə tələbə görünən). Yalnız alt qrupu
    olan tələbədə dolur; digərlərində «—». Bal bu ekrandan DƏYİŞMİR — yalnız oxu + keçid. Sütun yalnız ən azı bir
    tələbənin alt qrup balı varsa göstərilir (``has_subgroup_links``) — adi ekranlar dəyişməz qalır."""
    rows = section.get("rows") or []
    links = service.subgroup_result_links(rows, offering=offering)
    section["has_subgroup_links"] = bool(links)
    for row in rows:
        info = links.get(row["enrollment"].student_id)
        row["subgroup_score"] = info["score"] if info else None
        if not info:
            row["subgroup_url"] = ""
            row["subgroup_group_name"] = ""
            continue
        params = {
            **({"ese_org": str(section["selected_org"].pk)} if is_superadmin else {}),
            **({"ese_year": info["academic_year"]} if info["academic_year"] else {}),
            "ese_period": info["period_id"],
            "ese_group": info["group_id"],
            "ese_offering": info["offering_id"],
            "ese_q": row["name"],
        }
        row["subgroup_url"] = _append_query_params(
            reverse("accounts:profile"), section=section_key, ese_mode=mode_group, **params
        )
        row["subgroup_group_name"] = info["group_name"]

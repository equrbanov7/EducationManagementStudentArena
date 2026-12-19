"""«Müəllim — Sillabus redaktoru» bölməsinin CONTEXT MÜQAVİLƏSİ (dizayn §3.2).

10 bölmə (``id``-lər dizayn paketi ilə EYNİ) profil shell-inin içində açılır — SOL SIDEBAR QALIR. Bölmələr bir
dəfə render olunur, sol naviqasiya aktiv bölməni yalnız CSS ilə dəyişir; autosave hər bölmə üçün ayrıca PATCH
göndərir (``.api.syllabus_section_save``). Kredit — qrupun TƏDRİS PLANI (``credit_source``, R01) → kataloq.

CONTEXT MÜQAVİLƏSİ — ``syllabus_editor_section`` (dict)
──────────────────────────────────────────────────────────────────────────────
    view_state   "normal" | "readonly" | "permission" | "missing"
    header       {code,name,meta,status_label,status_tone,version_label}
    nav          [{id,index,label,state,issue_count}]      — 10 addım (sərbəst işsiz qaydada 9)
    panels       [{id,title,hint,is_rule,is_complete,data,revision}]
    completion   {percent,tone,done,total,note}
    issues       [{section,section_title,text}]
    summary      [{label,value,tone}]
    history      [{title,meta,tone}]
    selfwork     {option,options,slots,planned_count,extra_count,archived,total_score} | None
    selfwork_active  bool — sahib 2026-10-10: versiyanın semestrində sərbəst iş varmı
    methods      {catalog:[{label,value,active}], custom:[…], custom_count}
    plan_hours   {lecture,seminar,lab,total}
    week_rows    [{index,topic,lecture,seminar,lab,outcome,cells,extra,is_extra}]
    can_submit   bool
    urls         {save,action,list}
"""

from __future__ import annotations

from django.urls import reverse
from django.utils.translation import pgettext_lazy

from apps.registrar.public import credit_source, offering_is_practical
from apps.syllabus.public import (
    MIN_DESCRIPTION_CHARS,
    MIN_GOAL_CHARS,
    MIN_OUTCOMES,
    WEEK_ROWS,
    SectionKey,
    SyllabusStatus,
    activity_kinds_for_syllabus,
    activity_label,
    activity_note,
    assessment_weights,
    build_syllabus_editor_context,
    formula_rows,
    formula_text,
    is_level_kinds,
    seed_week_hours,
    set_plan_hours,
)

from . import editor_panels as panels_builder
from .labels import HOUR_KIND_LABELS, STATUS_TONES, issue_text
from .plan_hours_source import ensure_plan_hours_tracked, official_pending, override_state
from .preview import build_preview_blocks
from .reuse_context import editor_reuse_state
from .share_context import editor_share_state

_CTX = "accounts.syllabus"

ACCESS_DENIED = pgettext_lazy(_CTX, "Bu sillabusa giriş icazəniz yoxdur.")
NOT_FOUND = pgettext_lazy(_CTX, "Sillabus tapılmadı və ya artıq mövcud deyil.")

#: Qiymətləndirmə siyasəti — universitet səviyyəsində KİLİDLİ çəkilər (dizayn §3.2).
#: Müəllim yalnız `flex` (30 bal) hissəsini aralıq imtahan ↔ semestr layihəsi
#: arasında bölür; cəm HƏMİŞƏ 100 qalır.
# Sahib 2026-09-20: bal bölgüsü universitet STANDARTIDIR — tək mənbə
# apps.syllabus.policy (davamiyyət 10 · midterm 30 · seminar/lab ədədi ortası 10 ·
# yekun 50; RİM ``academic.selfwork_enabled`` yandırılanda midterm 20 + sərbəst iş 10);
# müəllim heç nə bölmür. Aşağıdakı sabit sərbəst işli BAZA cədvəldir — import vaxtı RİM
# tənzimləməsi oxunmur; redaktorun düsturu cari qayda ilə qurulur (``_assessment``,
# sahib 2026-10-10/11 — semestrdən asılı deyil).
ASSESSMENT_POLICY = assessment_weights(None, selfwork=True)

#: Sol naviqasiyanın QISA etiketi + bölmə başlığı + izah mətni (dizayn `SEC`).
SECTION_META = {
    SectionKey.INFO.value: (
        pgettext_lazy(_CTX, "Ümumi məlumat"),
        pgettext_lazy(_CTX, "Ümumi məlumat"),
        pgettext_lazy(
            _CTX,
            "Fənnin pasport məlumatları tədris planından gəlir və kilidlidir. Siz yalnız dərsi aparan müəllim, "
            "məsləhət saatı və prerekvizit sətirlərini doldurursunuz.",
        ),
    ),
    SectionKey.DESC.value: (
        pgettext_lazy(_CTX, "Təsvir və məqsəd"),
        pgettext_lazy(_CTX, "Fənnin təsviri və məqsədi"),
        pgettext_lazy(
            _CTX,
            "Təsvir tələbənin fənn seçimi zamanı gördüyü mətndir. Məqsəd bölməsi kafedra baxışında ilk oxunan "
            "hissədir.",
        ),
    ),
    SectionKey.OUT.value: (
        pgettext_lazy(_CTX, "Təlim nəticələri"),
        pgettext_lazy(_CTX, "Təlim nəticələri"),
        pgettext_lazy(
            _CTX,
            "Tələbə fənni bitirəndə nə bacaracaq. Ən azı 1 təlim nəticəsi yazın; həftəlik mövzuları nəticə ilə "
            "əlaqələndirmək istəyə bağlıdır.",
        ),
    ),
    SectionKey.WEEK.value: (
        pgettext_lazy(_CTX, "Həftəlik mövzular"),
        pgettext_lazy(_CTX, "Həftəlik mövzular"),
        pgettext_lazy(
            _CTX,
            "Auditoriya saatlarının həftələr üzrə bölgüsü. Bu sətirlər təsdiqdən sonra e-jurnalda mövzu siyahısını "
            "yaradır — sonradan jurnaldan dəyişdirilə bilməz.",
        ),
    ),
    SectionKey.METHOD.value: (
        pgettext_lazy(_CTX, "Tədris metodları"),
        pgettext_lazy(_CTX, "Tədris metodları"),
        pgettext_lazy(_CTX, "Fənn üzrə istifadə olunan metodlar. Ən azı 2 metod seçilməlidir."),
    ),
    # Sərbəst iş YANDIRILMIŞ (RİM ``academic.selfwork_enabled``) halın izahı; standart (sərbəst işsiz)
    # qaydada ``ASSESS_HINT_NO_SELFWORK`` (midterm 30) göstərilir — bax ``build_editor_context``.
    SectionKey.ASSESS.value: (
        pgettext_lazy(_CTX, "Qiymətləndirmə"),
        pgettext_lazy(_CTX, "Qiymətləndirmə strukturu"),
        pgettext_lazy(
            _CTX,
            "Bal bölgüsü universitet standartıdır: davamiyyət 10, midterm 20, sərbəst iş 10, seminar/laboratoriya "
            "ədədi ortası 10 (semestr 50) və yekun imtahan 50 — müəllim dəyişmir. Fəaliyyət növü dərs yükündən gəlir.",
        ),
    ),
    SectionKey.SELF.value: (
        pgettext_lazy(_CTX, "Sərbəst iş"),
        pgettext_lazy(_CTX, "Sərbəst iş strukturu"),
        pgettext_lazy(
            _CTX,
            "Universitetin icazə verdiyi üç struktur var və hər birinin cəmi 10 baldır. Struktur seçildikdən sonra "
            "mövzular həmin sayda daxil edilir.",
        ),
    ),
    SectionKey.LIT.value: (
        pgettext_lazy(_CTX, "Ədəbiyyat"),
        pgettext_lazy(_CTX, "Əsas və əlavə ədəbiyyat"),
        pgettext_lazy(
            _CTX,
            "Əsas və əlavə ədəbiyyat sahələrinin hər biri doldurulmalıdır. Mənbələri istənilən formada yaza "
            "bilərsiniz — alt-alta, vergüllə və ya bir sətirdə.",
        ),
    ),
    SectionKey.PREV.value: (
        pgettext_lazy(_CTX, "Yekun görünüş"),
        pgettext_lazy(_CTX, "Yekun görünüş"),
        pgettext_lazy(_CTX, "Sillabusun yekun görünüşü. Bu görünüş tələbə kabinetində və kafedra baxışında eynidir."),
    ),
    SectionKey.SEND.value: (
        pgettext_lazy(_CTX, "Təsdiqə göndərmə"),
        pgettext_lazy(_CTX, "Təsdiqə göndərmə"),
        pgettext_lazy(
            _CTX,
            "Bütün məcburi tələblər ödənildikdən sonra sillabus kafedra müdirinin növbəsinə düşür. Təsdiq "
            "kafedra müdirinin səlahiyyətindədir — dekanlıq baxa bilir, qərarı isə müdir verir. Göndərildikdən "
            "sonra versiya kilidlənir.",
        ),
    ),
}

#: Sahib 2026-10-10: standart (sərbəst işsiz) qaydada `assess` bölməsinin izahı (midterm 30) — sahib
#: 2026-10-11: semestrdən asılı olmayaraq, köhnə (2025/2026) semestrin redaktorunda da.
ASSESS_HINT_NO_SELFWORK = pgettext_lazy(
    _CTX,
    "Bal bölgüsü universitet standartıdır: davamiyyət 10, midterm 30, seminar/laboratoriya balları 10 "
    "(semestr 50) və yekun imtahan 50 — müəllim dəyişmir. Fəaliyyət növü dərs yükündən gəlir.",
)

#: Sərbəst iş variantlarının izah mətni (dizayn §3.2 kart mətnləri).
SELFWORK_NOTES = {
    "1x10": pgettext_lazy(_CTX, "Bir böyük sərbəst iş — semestr layihəsi formatına uyğundur."),
    "2x5": pgettext_lazy(_CTX, "İki tapşırıq — semestrin ortası və sonu üçün balanslı variant."),
    "10x1": pgettext_lazy(_CTX, "Hər həftə kiçik tapşırıq — davamlı iş tələb edir."),
    "3x5": pgettext_lazy(_CTX, "Universitet siyasətinə uyğun deyil — cəmi 15 bal edir."),
}

_SUMMARY_LABELS = {
    "code": pgettext_lazy(_CTX, "Fənn kodu"),
    "credit": pgettext_lazy(_CTX, "Kredit"),
    "hours": pgettext_lazy(_CTX, "Auditoriya saatı"),
    "split": pgettext_lazy(_CTX, "Növ üzrə bölgü"),
    "outcomes": pgettext_lazy(_CTX, "Təlim nəticəsi"),
    "weeks": pgettext_lazy(_CTX, "Doldurulmuş həftə"),
    "methods": pgettext_lazy(_CTX, "Tədris metodu"),
    "selfwork": pgettext_lazy(_CTX, "Sərbəst iş strukturu"),
    "assessment": pgettext_lazy(_CTX, "Qiymətləndirmə cəmi"),
    "literature": pgettext_lazy(_CTX, "Ədəbiyyat"),
    "version": pgettext_lazy(_CTX, "Versiya"),
}

_UNIT_COUNT = pgettext_lazy(_CTX, "%(count)s ədəd")
_UNIT_HOURS = pgettext_lazy(_CTX, "%(count)s saat")
_UNIT_SELECTED = pgettext_lazy(_CTX, "%(count)s seçilib")
_UNIT_SOURCES = pgettext_lazy(_CTX, "%(primary)s əsas · %(additional)s əlavə")
_UNIT_WEEKS = pgettext_lazy(_CTX, "%(have)s / %(total)s")
_UNIT_POINTS = pgettext_lazy(_CTX, "100 bal")
_NOT_SELECTED = pgettext_lazy(_CTX, "seçilməyib")
_COMPLETION_NOTE = pgettext_lazy(_CTX, "%(done)s / %(total)s bölmə biznes qaydalarına uyğundur")


#: Panel qurucuları ayrı moduldadır — bax ``editor_panels`` (mənbə-əsaslı render).
_week_rows = panels_builder.week_rows
_hour_totals = panels_builder.hour_totals
_outcome_tags = panels_builder.outcome_tags
_int = panels_builder.to_int


def _selfwork(data):
    return panels_builder.selfwork(data, SELFWORK_NOTES)


def _assessment(data, syllabus=None, rule=None, organization=None):
    """Standart düstur (müəllim seçmir) + fəaliyyət növü (seminar/lab) dərs yükündən.

    ``rule`` — cari RİM qaydası (sahib 2026-10-10/11, semestrdən asılı deyil: midterm 30, sərbəst iş
    sətri yox, 5 + 5)."""
    kinds = activity_kinds_for_syllabus(syllabus) if syllabus is not None else ("seminar",)
    selfwork, split = (rule.selfwork, rule.split) if rule is not None else (None, None)
    rows = formula_rows(kinds, organization, selfwork=selfwork, split=split)
    semester = sum(row["score"] for row in rows if row["key"] != "final")
    return {
        "rows": rows,
        "semester": semester,
        "total": sum(row["score"] for row in rows),
        "activity_label": activity_label(kinds, split=split),
        "activity_note": activity_note(kinds, split=split),
        "activity_kinds": list(kinds),
        # Xarici dil səviyyə fənni (sahib 2026-11-08): 10 / 10 / 10 / 70 — izah mətni fənnin öz qaydasıdır.
        "level": is_level_kinds(kinds),
        "final": next((row["score"] for row in rows if row["key"] == "final"), 0),
        "formula": formula_text(kinds, organization, selfwork=selfwork, split=split),
        "note": (data.get("note") or "").strip(),
    }


_LOCKED_LABELS = {
    "subject": pgettext_lazy(_CTX, "Fənnin adı və kodu"),
    "chair": pgettext_lazy(_CTX, "Kafedra"),
    "program": pgettext_lazy(_CTX, "Təhsil proqramı"),
    "period": pgettext_lazy(_CTX, "Akademik il / semestr"),
    "credit": pgettext_lazy(_CTX, "Kredit"),
    "split": pgettext_lazy(_CTX, "Saat bölgüsü"),
    "group": pgettext_lazy(_CTX, "Qrup"),
}

_LOCKED_SOURCES = {
    "subject": pgettext_lazy(_CTX, "Fənn kataloqu"),
    "chair": pgettext_lazy(_CTX, "Struktur"),
    "program": pgettext_lazy(_CTX, "İxtisaslar"),
    "period": pgettext_lazy(_CTX, "Semestr açılışı"),
    "credit": pgettext_lazy(_CTX, "Tədris planı"),
    "split": pgettext_lazy(_CTX, "Tədris planı"),
    "group": pgettext_lazy(_CTX, "Qruplar"),
}


#: Əl ilə semestr saatı seçimləri (sahib 2026-09-25: «dropdown olsun, əl ilə yazılmasın»).
#: QA 2026-12-19 (H/B14): 0–60 arası HƏR saat (12/14/22/24 kimi real yük dəyərləri 5-in misli deyil), sonra 75–120.
PLAN_HOUR_OPTIONS = tuple(range(0, 61)) + (75, 90, 105, 120)


def _locked_rows(syllabus, hours):
    """`info` bölməsinin KİLİDLİ sətirləri — tədris planı/strukturdan gələn dəyərlər.

    Sillabusdan redaktə OLUNMUR: dəyişiklik lazımdırsa kafedraya müraciət gedir.
    Boş sahə sətri sadəcə ATILIR — «—» ilə uydurma doldurma yoxdur.
    """
    subject = syllabus.subject
    values = {
        "subject": f"{subject.name} · {subject.code}",
        "chair": syllabus.chair_unit.name if syllabus.chair_unit_id else "",
        # ``display_label`` — «Ad · rəsmi şifr». Kilidli sətir tədris planından
        # gələn RƏSMİ dəyəri göstərir, ona görə şifrsiz ad kifayət etmir.
        "program": syllabus.program.display_label if syllabus.program_id else "",
        "period": (f"{syllabus.period.year_display} · {syllabus.period.name}" if syllabus.period_id else ""),
        "credit": str(hours.get("credit", subject.ects) or ""),
        "split": " · ".join(str(row["planned"]) for row in hours["rows"]) if hours["planned"] else "",
        "group": (syllabus.offering.group.name if syllabus.offering_id and syllabus.offering.group_id else ""),
    }
    return [
        {"label": _LOCKED_LABELS[key], "value": value, "source": _LOCKED_SOURCES[key]}
        for key, value in values.items()
        if value
    ]


def _nav_state(section_id, report_sections, issue_counts):
    if section_id not in report_sections:
        return "check"
    if report_sections.get(section_id):
        return "done"
    return "error" if issue_counts.get(section_id) else "todo"


def _summary(*, syllabus, version, panels, completion, hours, selfwork_view, section_map):
    outcomes = [item for item in (section_map.get(SectionKey.OUT.value, {}).get("outcomes") or []) if str(item).strip()]
    weeks = [row for row in _week_rows(section_map.get(SectionKey.WEEK.value, {})) if row["topic"]]
    methods = [item for item in (section_map.get(SectionKey.METHOD.value, {}).get("methods") or []) if item]
    literature = section_map.get(SectionKey.LIT.value, {})
    primary = [line for line in (literature.get("primary") or []) if str(line).strip()]
    additional = [line for line in (literature.get("additional") or []) if str(line).strip()]
    subject = syllabus.subject
    ok = "success"
    bad = "warning"
    return [
        {"label": _SUMMARY_LABELS["code"], "value": subject.code, "tone": "default"},
        {"label": _SUMMARY_LABELS["credit"], "value": hours.get("credit", subject.ects), "tone": "default"},
        {
            "label": _SUMMARY_LABELS["hours"],
            "value": str(_UNIT_HOURS) % {"count": hours["have"]},
            "tone": ok if hours["ok"] else bad,
        },
        {
            "label": _SUMMARY_LABELS["split"],
            "value": " · ".join(f"{row['have']}/{row['planned']}" for row in hours["rows"]),
            "tone": ok if hours["ok"] else bad,
        },
        {
            "label": _SUMMARY_LABELS["outcomes"],
            "value": str(_UNIT_COUNT) % {"count": len(outcomes)},
            "tone": ok if len(outcomes) >= MIN_OUTCOMES else bad,
        },
        {
            "label": _SUMMARY_LABELS["weeks"],
            "value": str(_UNIT_WEEKS) % {"have": len(weeks), "total": hours.get("expected_rows") or WEEK_ROWS},
            "tone": "default",
        },
        {
            "label": _SUMMARY_LABELS["methods"],
            "value": str(_UNIT_SELECTED) % {"count": len(methods)},
            "tone": "default",
        },
        # Sahib 2026-10-10: sərbəst işsiz qaydada bu sətir yoxdur (``selfwork_view`` None).
        *(
            [
                {
                    "label": _SUMMARY_LABELS["selfwork"],
                    "value": (f"{selfwork_view['option']}" if selfwork_view["option"] else str(_NOT_SELECTED)),
                    "tone": "default" if selfwork_view["option"] else bad,
                }
            ]
            if selfwork_view is not None
            else []
        ),
        {"label": _SUMMARY_LABELS["assessment"], "value": _UNIT_POINTS, "tone": ok},
        {
            "label": _SUMMARY_LABELS["literature"],
            "value": str(_UNIT_SOURCES) % {"primary": len(primary), "additional": len(additional)},
            "tone": "default",
        },
        {"label": _SUMMARY_LABELS["version"], "value": version.label, "tone": "default"},
    ]


def _history(events):
    rows = []
    for event in events:
        if event.get("kind") == "version":
            status = event.get("status") or ""
            rows.append(
                {
                    "title": f"{event.get('version', '')} — {SyllabusStatus(status).label if status else ''}",
                    "meta": event.get("at"),
                    "actor": event.get("actor"),
                    "tone": STATUS_TONES.get(status, "neutral"),
                }
            )
        else:
            rows.append(
                {
                    "title": event.get("version", ""),
                    "meta": event.get("at"),
                    "actor": event.get("actor"),
                    "reason": event.get("reason", ""),
                    "tone": "neutral",
                }
            )
    return rows


def build_syllabus_editor_section(request, *, organization, version) -> dict:
    """Redaktor bölməsinin context-i. ``version`` None → «tapılmadı» vəziyyəti."""
    if organization is None or version is None:
        return {
            "syllabus_editor_section": {
                "view_state": "missing",
                "access_denied_message": NOT_FOUND,
                "nav": [],
                "panels": [],
            }
        }

    context = build_syllabus_editor_context(request, organization=organization, version=version)
    if context.get("view_state") == "permission":
        return {
            "syllabus_editor_section": {
                "view_state": "permission",
                "access_denied_message": ACCESS_DENIED,
                "nav": [],
                "panels": [],
            }
        }

    syllabus = context["syllabus"]
    plan_hours, plan_manual, rewritten = ensure_plan_hours_tracked(syllabus, context, write=set_plan_hours)
    # Sahib 2026-09-21: təzə qaralamada saat bölgüsü plandan ÖZÜ düzülür
    # (2-2-…-qalıq).  Yazıldısa context yenidən qurulur ki, revision/tamamlanma
    # şablona təzə getsin (optimistik kilid köhnə revision ilə qalmasın).
    if (
        plan_hours
        and context.get("view_state") == "normal"
        and context.get("can_edit", context.get("is_author"))
        # Sahib 2026-12-05: plan saatı (fənnin rəsmi saatı) indicə dəyişdisə qaralamanın cədvəli ona uyğunlaşır.
        and seed_week_hours(context["version"], plan_hours, refit=rewritten)
    ):
        context = build_syllabus_editor_context(request, organization=organization, version=version)
    completion = context["completion"]
    section_map = {row["id"]: (row["data"] or {}) for row in context["sections"]}

    issues = []
    issue_counts: dict = {}
    for issue in completion["issues"]:
        section_id = issue["section"]
        issue_counts[section_id] = issue_counts.get(section_id, 0) + 1
        issues.append(
            {
                "section": section_id,
                "section_title": SECTION_META[section_id][1],
                "text": issue_text(issue),
            }
        )

    # `nav` SIRALI siyahıdır (sol addım naviqasiyası), `panels` isə `id` ilə
    # açılan xəritə — şablon bölməni birbaşa `panels.info.data.teacher` kimi
    # oxusun deyə (uzun `{% for %}` + `{% if %}` zənciri olmasın).
    nav, panels = [], {}
    rule = context["rule"]
    for index, row in enumerate(context["sections"], start=1):
        short_label, title, hint = SECTION_META[row["id"]]
        if row["id"] == SectionKey.ASSESS.value and not rule.selfwork:
            hint = ASSESS_HINT_NO_SELFWORK
        nav.append(
            {
                "id": row["id"],
                "index": index,
                "label": short_label,
                "state": _nav_state(row["id"], completion["sections"], issue_counts),
                "issue_count": issue_counts.get(row["id"], 0),
            }
        )
        panels[row["id"]] = {
            "id": row["id"],
            "index": index,
            "title": title,
            "hint": hint,
            "is_rule": row["is_rule_section"],
            "is_complete": row["is_complete"],
            "data": row["data"] or {},
            "revision": row["revision"],
        }

    out_data = section_map.get(SectionKey.OUT.value, {})
    tags = _outcome_tags(out_data)
    # Nəticə sətirləri şablona HAZIR etiketlə gedir: boş sətir TN nömrəsi tutmur,
    # yəni panel həftə cədvəlinin açılış siyahısı ilə eyni nömrələməni göstərir
    # (bax `editor_panels.outcome_rows`).  Şablon `forloop.counter` işlətməməlidir.
    if SectionKey.OUT.value in panels:
        panels[SectionKey.OUT.value]["rows"] = panels_builder.outcome_rows(out_data)
    week_data = section_map.get(SectionKey.WEEK.value, {})
    week_rows = _week_rows(week_data, tags, plan_hours)
    hours = _hour_totals(week_rows, plan_hours)
    week_blank = panels_builder.blank_week_row(tags, plan_hours, week_rows)
    if syllabus.offering_id and offering_is_practical(syllabus.offering):
        panels_builder.relabel_practical(week_rows, hours, week_blank)  # sahib 2026-12-05: yalnız ad
    hours["has_plan"] = bool(plan_hours)
    hours["official_pending"] = official_pending(syllabus, context["version"])
    hours["credit"] = credit_source.syllabus_credit_for_offering(syllabus.offering) or syllabus.subject.ects
    # Əl ilə daxil edilən saat: forma həmişə görünür (seçilmiş dəyərlərlə) — sonradan düzəltmək olur.
    hours["manual"] = plan_manual and context["view_state"] == "normal"
    hours["options"] = PLAN_HOUR_OPTIONS
    hours["manual_fields"] = [
        {"kind": kind, "label": HOUR_KIND_LABELS[kind], "value": int((plan_hours or {}).get(kind) or 0)}
        for kind in ("lecture", "seminar", "lab")
    ]
    # Sahib 2026-10-25: kafedra / tədris şöbəsi plan saatını (BİR qrup üçün) əl ilə düzəldə bilir.
    hours["override"] = override_state(request, organization, syllabus, context["version"], PLAN_HOUR_OPTIONS)
    selfwork_view = _selfwork(section_map.get(SectionKey.SELF.value, {})) if rule.selfwork else None
    assessment_view = _assessment(section_map.get(SectionKey.ASSESS.value, {}), syllabus, rule, organization)
    step = request.GET.get("step") or SectionKey.INFO.value
    readonly = context["view_state"] != "normal"
    version_row = context["version"]

    return {
        "syllabus_editor_section": {
            "view_state": context["view_state"],
            "access_denied_message": "",
            "readonly": readonly,
            "approval_required": context["approval_required"],
            "syllabus_id": str(syllabus.pk),
            "version_id": str(version_row.pk),
            "header": {
                "code": syllabus.subject.code,
                "name": syllabus.subject.name,
                "program": syllabus.program.display_label if syllabus.program_id else "",
                "period": syllabus.period.year_display + " · " + syllabus.period.name if syllabus.period_id else "",
                "credit": hours["credit"],
                "status_key": version_row.status,
                "status_label": SyllabusStatus(version_row.status).label,
                "status_tone": STATUS_TONES.get(version_row.status, "neutral"),
                "version_label": version_row.label,
            },
            "nav": nav,
            "panels": panels,
            # Gizli bölməyə (`?step=self`, sərbəst işsiz qayda) keçid boş redaktor açmasın.
            "active_id": step if step in panels else SectionKey.INFO.value,
            "selfwork_active": rule.selfwork,
            "completion": {
                "percent": completion["percent"],
                "tone": "success" if completion["percent"] >= 100 else "primary",
                "done": sum(1 for key in rule.rule_sections if completion["sections"].get(key)),
                "total": len(rule.rule_sections),
                "note": str(_COMPLETION_NOTE)
                % {
                    "done": sum(1 for key in rule.rule_sections if completion["sections"].get(key)),
                    "total": len(rule.rule_sections),
                },
            },
            "issues": issues,
            "summary": _summary(
                syllabus=syllabus,
                version=version_row,
                panels=panels,
                completion=completion,
                hours=hours,
                selfwork_view=selfwork_view,
                section_map=section_map,
            ),
            "history": _history(context["history"]),
            # `prev` bölməsi tələbənin/kafedranın gördüyü EYNİ mətni göstərir —
            # mənbə `preview.py`-dır, dublikat şablon məntiqi yoxdur.
            "preview_blocks": build_preview_blocks(section_map, assessment_view["activity_kinds"], rule=rule),
            "locked": _locked_rows(syllabus, hours),
            "outcome_tags": tags,
            "week_rows": week_rows,
            # «+ Sətir əlavə et» üçün boş sətir şablonu (nömrə `__N__`, JS əvəz edir).
            "week_blank_row": week_blank,
            # Plandan ARTIQ sətir sayı — şablon xəbərdarlıq qutusunu bununla açır.
            "week_extra_count": sum(1 for row in week_rows if row["is_extra"]),
            "hours": hours,
            "selfwork": selfwork_view,
            "assessment": assessment_view,
            # `catalog` + `custom`: kataloqda olmayan (köçürülmüş) metodlar da
            # render olunur, yoxsa toplayıcı onları ilk autosave-də silərdi.
            "methods": panels_builder.methods(
                context["teaching_methods"], section_map.get(SectionKey.METHOD.value, {})
            ),
            "limits": {
                "description": MIN_DESCRIPTION_CHARS,
                "goal": MIN_GOAL_CHARS,
                "outcomes": MIN_OUTCOMES,
                "weeks": hours["expected_rows"] or WEEK_ROWS,
            },
            "can_submit": (not readonly)
            and version_row.status != SyllabusStatus.APPROVED
            and completion["percent"] >= 100,
            "actions": list(context["actions"]),
            # Kilid banneri «Yeni versiya yarat» (sahib 2026-11-15) — `syllabus_new_version.js`.
            "can_new_version": bool(context.get("can_new_version")),
            "foreign": not context.get("can_edit", True),
            "own_offering_id": str(context["own_offering"].pk) if context.get("own_offering") else "",
            # Təkrar istifadə banneri (bağlı / mənbə / «artıq sillabusu var») — bax `reuse_context`.
            "reuse": editor_reuse_state(
                request, organization, syllabus=syllabus, version=version_row, is_author=bool(context["is_author"])
            ),
            # Bir sillabus — bir neçə jurnal (sahib 2026-10-27) — bax `share_context`.
            "shares": editor_share_state(
                request, organization, syllabus=syllabus, is_author=bool(context["is_author"])
            ),
            "urls": {
                "save": reverse("accounts:syllabus_section_save", kwargs={"version_id": str(version_row.pk)}),
                "action": reverse("accounts:syllabus_action"),
                "reuse_options": reverse("accounts:syllabus_reuse_options"),
                "reuse_action": reverse("accounts:syllabus_reuse_action"),
            },
        }
    }


__all__ = [
    "ACCESS_DENIED",
    "ASSESSMENT_POLICY",
    "ASSESS_HINT_NO_SELFWORK",
    "NOT_FOUND",
    "SECTION_META",
    "SELFWORK_NOTES",
    "build_syllabus_editor_section",
]

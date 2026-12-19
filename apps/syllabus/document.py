"""Sillabus SƏNƏDİNİN oxu-rejimli qurulması — ekran, drawer və PDF üçün BİR mənbə.

Dizayn təhvilinin §3.2 (`prev` bölməsi) tələbi belədir: «tələbə və kafedra ilə
EYNİ görünüş». Bu yalnız tək qurucu ilə saxlanıla bilər — ona görə bloklar
burada, domen modulunda yığılır və ÜÇ istehlakçı onu olduğu kimi işlədir:

* müəllim — redaktorun «Yekun görünüş» bölməsi + siyahının baxış paneli
  (:mod:`apps.accounts.views.syllabus.preview`);
* kafedra müdiri — təsdiq panelinin oxu hissəsi (eyni yerdən);
* jurnal və tələbə kabineti — :mod:`apps.registrar.syllabus_views` (JSON + PDF).

⚠️ Niyə mətn domen modulundadır: ``apps.accounts`` ARTIQ ``apps.registrar``-ı
idxal edir, ona görə ``registrar → accounts`` istiqaməti YENİ DÖVR yaradır və
``scripts/module_deps.py`` qapısını çökdürür. Ortaq qurucunun yeganə dövrsüz
evi ``apps.syllabus``-dur (registrar → syllabus tək istiqamətlidir).
Bölmə başlıqları onsuz da burada — ``constants.SectionKey`` etiketləri kimi —
saxlanılır; STRUKTURLAŞMIŞ kodlar (issue/keçid) isə əvvəlki kimi UI qatında
mətnə çevrilir.

⚠️ Bu qurucu HEÇ NƏ QURAŞDIRMIR — yalnız yazılanı göstərir
=========================================================
Sənəd tələbəyə göstərilir, yəni buradakı hər sətir onun üçün REAL faktdır.
Ona görə blok gövdəsində tətbiqin DEFOLT dəyərindən qurulmuş «sanki data»
sətri OLA BİLMƏZ.  Konkret presedent: qiymətləndirmə bloku əvvəllər bal
bölgüsünü ``10 + 10 + {midterm} + {project} + 50 = 100 bal`` kimi QURURDU və
``note``/``exam_questions`` sahələrini heç oxumurdu — nəticədə köçürülmüş
8,248 sillabusun hamısında tələbə mənbədə OLMAYAN «10 + 10 + 0 + 30 + 50»
bölgüsünü görür, mənbədəki əsl qayda mətni isə (Nazirlər Kabinetinin 348
nömrəli qərarına istinad edən bəndlər) heç yerdə çıxmırdı.  İndi bölgü sətri
yalnız çəkilər DOLDURULANDA yazılır, mətn və suallar isə olduğu kimi göstərilir
(bax :func:`_assessment_body`).  Eyni qayda sərbəst iş balına da aiddir: bal
məlum deyilsə «(0 bal)» YAZILMIR (bax :func:`_selfwork_line`).

Eyni ailədən daha üç qayda (2026-08-31 baxışı)
----------------------------------------------
* **Yarımçıq cütlükdən bölgü çıxarılmır.** ``project`` açarı yoxdursa ikinci
  yarı siyasətdən HESABLANMIR — bu, uydurma cəmin başqa qapısı idi.
* **Mümkün olmayan cəm göstərilmir.** Cəm siyasətin 100-ünə düşmürsə sətir çap
  edilmir və hadisə log-a yazılır (bax :func:`_assessment_weights`).
* **Abzas boşluğu oxucuya çatır.** Köçürmə təmizləyicisi (``legacy_text.
  clean_multiline_text``) abzas fasiləsini QƏSDƏN saxlayır; oxucu onu artıq
  atmır (bax :func:`_prose_lines`).

Sahib 2026-10-10: sənəd cari qayda ilə qurulur (:mod:`apps.syllabus.rules`) — standart (sərbəst
işsiz) qaydada «Sərbəst iş» bloku YOXDUR və düstur midterm 30 göstərir; sahib 2026-10-11: bu, köhnə
(2025/2026) semestrin sənədinə də aiddir — yalnız RİM ``academic.selfwork_enabled`` açarı bloku və
midterm 20-ni geri qaytarır. Hər blok sabit ``key`` daşıyır — istehlakçılar bloku MÖVQEYƏ görə yox,
açara görə tapır.
"""

from __future__ import annotations

import logging

from django.utils.translation import pgettext_lazy

from .constants import SELFWORK_OPTIONS, SectionKey, SyllabusStatus
from .rules import current as current_rule
from .rules import for_syllabus as rule_for_syllabus
from .rules import for_version as rule_for_version

_CTX = "syllabus.document"

logger = logging.getLogger(__name__)

_EMPTY = pgettext_lazy(_CTX, "— doldurulmayıb —")

#: Bağlı (``approval_source = reuse``) versiyanın təsdiq izahı — təsdiqləyən UYDURULMUR.
REUSE_APPROVAL_NOTE = pgettext_lazy(_CTX, "Təsdiq: %(group)s sillabusundan (eyni məzmun, eyni saatlar)")
REUSE_APPROVAL_NOTE_PLAIN = pgettext_lazy(_CTX, "Təsdiq: bağlı sillabusdan (eyni məzmun, eyni saatlar)")
#: ``approval_source = auto`` (sahib 2026-10-25) — kafedra təsdiqi söndürülüb, təsdiqləyən UYDURULMUR.
AUTO_APPROVAL_NOTE = pgettext_lazy(_CTX, "Təsdiq: avtomatik (sistem tənzimləməsi)")


def reuse_approval_note(version) -> str:
    """«Təsdiq: <qrup> sillabusundan …» / «avtomatik» — adi təsdiqdə boş sətir."""
    from .services.reuse_rules import reuse_origin

    if getattr(version, "approval_source", "") == "auto" and getattr(version, "approved_by_id", None) is None:
        return str(AUTO_APPROVAL_NOTE)
    origin = reuse_origin(version)
    if origin is None:
        return ""
    if origin["group"]:
        return str(REUSE_APPROVAL_NOTE) % {"group": origin["group"]}
    return str(REUSE_APPROVAL_NOTE_PLAIN)


#: Sənədin blok başlıqları — ekranda və PDF-də EYNİ ardıcıllıqla göstərilir.
BLOCK_TITLES = {
    "description": pgettext_lazy(_CTX, "Fənnin təsviri"),
    "goal": pgettext_lazy(_CTX, "Fənnin məqsədi"),
    "outcomes": pgettext_lazy(_CTX, "Təlim nəticələri"),
    "weeks": pgettext_lazy(_CTX, "Həftəlik mövzular"),
    "methods": pgettext_lazy(_CTX, "Tədris metodları"),
    "assessment": pgettext_lazy(_CTX, "Qiymətləndirmə strukturu"),
    "selfwork": pgettext_lazy(_CTX, "Sərbəst iş"),
    "literature": pgettext_lazy(_CTX, "Ədəbiyyat"),
}

_HOUR_SHORT = {
    "lecture": pgettext_lazy(_CTX, "mühazirə"),
    "seminar": pgettext_lazy(_CTX, "seminar"),
    "lab": pgettext_lazy(_CTX, "laboratoriya"),
}

_HOURS_SUFFIX = pgettext_lazy(_CTX, "saat")
_NO_HOURS = pgettext_lazy(_CTX, "saat yazılmayıb")
_POINTS = pgettext_lazy(_CTX, "bal")

_EXAM_QUESTIONS_LABEL = pgettext_lazy(_CTX, "İmtahan sualları")


def _text(value) -> str:
    return value.strip() if isinstance(value, str) else ""


def _lines(value) -> list:
    """NÖMRƏLƏNƏN siyahı üçün: hər boş sətir atılır.

    ⚠️ Yalnız ``outcomes`` bu formadadır — orada boş sətir saxlamaq «TN2. »
    kimi boş nömrə yaradardı.  Sərbəst mətn üçün :func:`_prose_lines` var.
    """

    if isinstance(value, (list, tuple)):
        return [_text(item) for item in value if _text(item)]
    return [line for line in (_text(value).split("\n")) if line.strip()]


def _prose_lines(value) -> list:
    """SƏRBƏST MƏTN üçün: abzas boşluğu OXUCUYA ÇATIR.

    ``legacy_text.clean_multiline_text`` köçürmə yolunda abzas boşluğunu QƏSDƏN
    saxlayır (üç ardıcıl ``\r\n`` bir boş sətrə sıxılır, biri isə müəllimin
    yazdığı abzas fasiləsidir).  Oxucu hər boş sətri atanda o iş tamamilə
    itirdi — canlı ölçmədə saxlanılan 588 boşluğun 588-i.  Burada təmizləyici
    ilə EYNİ resept işlədilir: baş/son boşluqlar atılır, daxildəki hər boş
    seriya BİR sətrə sıxılır.  Siyahı gələndə fərq yoxdur — mövqe daşımayan
    boş element onsuz da atılır.
    """

    if isinstance(value, (list, tuple)):
        # ⚠️ Siyahı elementi ARTIQ mövqe daşıya bilər.  Redaktorun toplayıcısı
        # (`syllabus_editor_fields.js::toProseLines`) abzas fasiləsini boş
        # ELEMENT kimi saxlayır; onu burada atmaq itkini oxu tərəfinə köçürərdi.
        # Element daxilindəki `\n` də sətirlərə açılır ki, iki qol eyni resepti
        # işlətsin (nəticə mətn kimi eynidir, struktur isə qorunur).
        raw = []
        for item in value:
            raw.extend(_text(item).split("\n"))
    else:
        raw = _text(value).split("\n")
    kept: list = []
    for line in raw:
        stripped = line.strip()
        if stripped:
            kept.append(stripped)
        elif kept and kept[-1]:
            kept.append("")
    while kept and not kept[-1]:
        kept.pop()
    return kept


def _week_line(index, row) -> str:
    kinds = []
    for kind, label in _HOUR_SHORT.items():
        try:
            hours = int(row.get(kind) or 0)
        except (TypeError, ValueError):
            hours = 0
        if hours:
            kinds.append(f"{label} {hours} {_HOURS_SUFFIX}")
    topic = _text(row.get("topic")) or "—"
    tail = " + ".join(kinds) if kinds else str(_NO_HOURS)
    outcome = _text(row.get("outcome"))
    line = f"{index}. {topic} · {tail}"
    return f"{line} · {outcome}" if outcome else line


def _int_or_zero(value) -> int:
    try:
        return int(value or 0)
    except (TypeError, ValueError):
        return 0


def _assessment_body(assess: dict, activity_kinds=None, rule=None, organization=None) -> str:
    """Qiymətləndirmə bloku — STANDART düstur + qaydanın öz mətni + imtahan sualları.

    Sahib qərarı 2026-09-20: bal bölgüsü universitet standartıdır və müəllim
    tərəfindən doldurulmur, ona görə düstur HƏMİŞƏ çap olunur (uydurma deyil —
    siyasətin özüdür).  Fəaliyyət növü (seminar / laboratoriya / hər ikisi)
    dərs yükündən gəlir (bax :mod:`apps.syllabus.assessment_formula`); düsturun
    özü tətbiq olunan qaydadır (``rule`` — cari RİM qaydası, semestrdən asılı deyil).
    """
    from .assessment_formula import activity_note, formula_text

    rule = rule or current_rule(organization)
    note = _prose_lines(assess.get("note"))
    questions = _prose_lines(assess.get("exam_questions"))
    body: list = [
        formula_text(activity_kinds, organization, selfwork=rule.selfwork, split=rule.split),
        activity_note(activity_kinds, split=rule.split),
    ]
    body.extend(note)
    if questions:
        body.append(f"{_EXAM_QUESTIONS_LABEL}:")
        body.extend(questions)
    return "\n".join(body)


def _selfwork_line(index, row, config) -> str:
    """Sərbəst iş sətri — bal YALNIZ MƏLUM OLANDA yazılır.

    ``config`` yoxdur = variant (1x10/2x5/10x1) seçilməyib, yəni tapşırığın balı
    MƏLUM DEYİL.  Əvvəl bu hal «(0 bal)» kimi çap olunurdu — mənbədə variant
    daşımayan köçürülmüş sillabuslarda tələbə hər mövzunu sıfır ballıq sanırdı.
    """
    title = _text(row.get("title")) or "—"
    if config is None:
        return f"{index}. {title}"
    return f"{index}. {title} ({config['per_score']} {_POINTS})"


def build_preview_blocks(section_map: dict, activity_kinds=None, *, rule=None, organization=None) -> list:
    """``{section_id: data}`` → oxunaqlı bloklar (``key`` + başlıq + çoxsətirli gövdə).

    ``activity_kinds`` — qiymətləndirmə düsturunun seminar/lab sətri üçün
    (bax :mod:`apps.syllabus.assessment_formula`); verilməsə defolt (seminar).
    ``rule`` — tətbiq olunan qayda (``SyllabusRule``); verilməsə CARİ qayda. Sərbəst işsiz
    qaydada ``selfwork`` bloku YOXDUR (sahib 2026-10-10) — bloku açarla axtarın.
    """
    info = section_map.get(SectionKey.DESC.value, {}) or {}
    outcomes = _lines((section_map.get(SectionKey.OUT.value, {}) or {}).get("outcomes"))
    weeks = [
        row for row in ((section_map.get(SectionKey.WEEK.value, {}) or {}).get("rows") or []) if isinstance(row, dict)
    ]
    method = section_map.get(SectionKey.METHOD.value, {}) or {}
    assess = section_map.get(SectionKey.ASSESS.value, {}) or {}
    selfwork = section_map.get(SectionKey.SELF.value, {}) or {}
    literature = section_map.get(SectionKey.LIT.value, {}) or {}

    option = _text(selfwork.get("option"))
    config = SELFWORK_OPTIONS.get(option)
    topics = [row for row in (selfwork.get("topics") or []) if isinstance(row, dict)]
    rule = rule or current_rule(organization)

    blocks = [
        {
            "key": "description",
            "title": BLOCK_TITLES["description"],
            "body": _text(info.get("description")) or str(_EMPTY),
        },
        {"key": "goal", "title": BLOCK_TITLES["goal"], "body": _text(info.get("goal")) or str(_EMPTY)},
        {
            "key": "outcomes",
            "title": BLOCK_TITLES["outcomes"],
            "body": "\n".join(f"TN{index}. {text}" for index, text in enumerate(outcomes, start=1)) or str(_EMPTY),
        },
        {
            "key": "weeks",
            "title": BLOCK_TITLES["weeks"],
            "body": "\n".join(_week_line(index, row) for index, row in enumerate(weeks, start=1)) or str(_EMPTY),
        },
        {
            "key": "methods",
            "title": BLOCK_TITLES["methods"],
            "body": "\n".join(_prose_lines(method.get("methods")) + _prose_lines(method.get("note"))) or str(_EMPTY),
        },
        {
            "key": "assessment",
            "title": BLOCK_TITLES["assessment"],
            "body": _assessment_body(assess, activity_kinds, rule, organization),
        },
    ]
    if rule.selfwork:
        blocks.append(
            {
                "key": "selfwork",
                "title": BLOCK_TITLES["selfwork"],
                "body": "\n".join(_selfwork_line(index, row, config) for index, row in enumerate(topics, start=1))
                or str(_EMPTY),
            }
        )
    blocks.append(
        {
            "key": "literature",
            "title": BLOCK_TITLES["literature"],
            "body": "\n".join(_prose_lines(literature.get("primary")) + _prose_lines(literature.get("additional")))
            or str(_EMPTY),
        }
    )
    return blocks


def blocks_by_key(blocks) -> dict:
    """``{key: body}`` — istehlakçı bloku MÖVQEYƏ görə yox, açara görə götürsün (sahib 2026-10-10)."""
    return {block["key"]: block["body"] for block in blocks}


def build_document(syllabus, version, *, rule=None, activity_kinds=None) -> dict:
    """Bir versiyanın TAM oxu-rejimli sənədi — başlıq bloku + 8 məzmun bloku (sərbəst işsiz qaydada 7).

    ⚠️ ``version`` AÇIQ verilir, ``syllabus.current_version``-dan GÖTÜRÜLMÜR:
    tələbə həmişə ``approved_version``-u görür, müəllim isə üzərində işlədiyi
    cari versiyanı. Mənbəni çağıran tərəf seçir — bu funksiya seçmir.

    ``rule`` — tətbiq olunan qayda (``SyllabusRule``); verilməsə ``rules.for_version`` (sahib
    2026-10-11: cari RİM qaydası — versiyanın semestri cavabı dəyişmir). ``activity_kinds`` verilməsə
    dosyenin açılışından (dərs yükü / cədvəl).
    """
    from .assessment_formula import activity_kinds_for_syllabus
    from .services import section_data_map

    status = version.status if version is not None else SyllabusStatus.DRAFT.value
    section_map = section_data_map(version) if version is not None else {}
    approver = getattr(version, "approved_by", None) if version is not None else None
    if rule is None:
        rule = rule_for_version(version) if version is not None else rule_for_syllabus(syllabus)
    if activity_kinds is None:
        activity_kinds = activity_kinds_for_syllabus(syllabus)

    return {
        "code": syllabus.subject.code,
        "name": syllabus.subject.name,
        "program": syllabus.program.display_label if syllabus.program_id else "",
        "period": (f"{syllabus.period.year_display} · {syllabus.period.name}" if syllabus.period_id else ""),
        "version": version.label if version is not None else "—",
        "status": status,
        "status_label": str(SyllabusStatus(status).label),
        "approved_at": getattr(version, "approved_at", None) if version is not None else None,
        "approved_by": (approver.get_full_name() or approver.username).strip() if approver is not None else "",
        # 2026-10-08: bağlı versiyada şəxs yoxdur — mənbə qrup izahı göstərilir.
        "approval_note": reuse_approval_note(version) if version is not None else "",
        # QA 2026-12-19 (H/B3): PDF-in sonundakı qeyd avtomatik təsdiqdə «kafedra tərəfindən» yazmasın.
        "auto_approved": bool(
            version is not None
            and getattr(version, "approval_source", "") == "auto"
            and getattr(version, "approved_by_id", None) is None
        ),
        "author": _author_name(syllabus),
        "blocks": [
            {"key": block["key"], "title": str(block["title"]), "body": block["body"]}
            for block in build_preview_blocks(section_map, activity_kinds, rule=rule)
        ],
    }


def _author_name(syllabus) -> str:
    author = getattr(syllabus, "author", None)
    if author is None:
        offering = getattr(syllabus, "offering", None)
        author = getattr(offering, "instructor", None) if offering is not None else None
    if author is None:
        return ""
    return (author.get_full_name() or author.username).strip()


__all__ = ["BLOCK_TITLES", "blocks_by_key", "build_document", "build_preview_blocks", "reuse_approval_note"]

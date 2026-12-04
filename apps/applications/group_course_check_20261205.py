"""Qrupların kursunun dəqiqləşdirilməsi — hər məktəbin dekanlığına müraciət + Word cədvəli (sahib 2026-12-05).

Qrupun kursu reyestrdə açıq yazılmayıb; sistem onu qrup adından (qəbul ilindən) hesablayır
(``registrar.services.group_course_year``) və bəzi qruplarda — magistratura («632/5 İ»), 2021/2022 adlı qruplar —
səhv çıxır. Sahib: hər dekanlıq öz qruplarının kursunu təsdiqləsin / düzəltsin.

* Cədvəl CANLI məlumatdandır: aktiv akademik qeydi olan hər qrup — ixtisas, təhsil forması, tələbə sayı, sistemdəki
  kurs; şübhəli (5–6-cı kurs, magistratura) və bilinməyən («?») sətirlər rənglənir.
* Hər məktəbə BİR müraciət: «Digər» növü, hədəf «Dekanlıq», məktəb açıq seçilir (yaratma formasının «dekanlığı seçin»
  yolu) — dekan / müavin / koordinator / tyutor görür, kafedra görmür. Fayl müraciətin əlavəsidir.
* Sahibin qərarı: Lifelong və Kollec göndərilmir; «İngilis dili mərkəzi»nin qrupları Filologiya dekanlığının
  cədvəlindədir; test / «Silinmelidir» / «Xaric olanlar» qrupları siyahıya düşmür.
* Emalçısı olmayan məktəbə GÖNDƏRİLMİR (əks halda müraciət bütün dekanlıqlara açılardı — ``coverage_fallback``).
* Təkrar işə salınsa, həmin göndərənin eyni mövzulu müraciəti olan məktəb ötürülür (idempotent).
"""

from __future__ import annotations

import io
import re
from collections import Counter
from dataclasses import dataclass, field

from django.apps import apps as django_apps

SUBJECT = "Qrupların kursunun dəqiqləşdirilməsi — {school}"
DEADLINE = "12.12.2026"
SYSTEM_NAME = "QKU E-Universitet"
BODY = (
    "Hörmətli dekanlıq!\n\n"
    f"{SYSTEM_NAME} sistemində qrupların kursu hal-hazırda qrupun adından (qəbul ilindən) hesablanır və bəzi "
    "qruplarda səhv ola bilər. Kurs sorğularda, hesabatlarda və semestr açılışında istifadə olunur, ona görə dəqiq "
    "olmalıdır.\n\n"
    "Əlavədəki faylda məktəbinizin qrupları və sistemdə göstərilən kurs var. Zəhmət olmasa hər qrup üçün yoxlayın:\n"
    "– kurs düzgündürsə «Bəli» yazın;\n"
    "– səhvdirsə «Xeyr» yazıb düzgün kursu qeyd edin;\n"
    "– «?» olan qrupların kursunu mütləq yazın;\n"
    "– siyahıda olmayan qrup varsa, əlavə edin.\n\n"
    "Doldurulmuş faylı bu müraciətə cavab olaraq əlavə edin.\n"
    f"Cavabı {DEADLINE} tarixinədək göndərin.\n\n"
    "Hörmətlə,\nRİM"
)

#: Göndərilməyən bölmələr (sahib 2026-12-05: «lifelong heç yerə getməsin»; Kollec sistemdə yazılmır).
SKIP_SCHOOLS = frozenset({"Kollec", "Lifelong", "Lifelong 2"})
#: Dekanlığı olmayan bölmə → cədvəli hansı məktəbin dekanlığına gedir.
REDIRECT_SCHOOLS = {"İngilis dili mərkəzi": "Filologiya və tərcümə məktəbi"}
#: Real olmayan qruplar (test / silinəcək / xaric olunanlar).
JUNK_GROUP = re.compile(r"^(test|silinmelidir|xaric olanlar)", re.IGNORECASE)
#: Magistratura adı: «632/5 İ», «209/6KP» (bakalavrın «3/336 F»-i deyil — orada kəsik ƏVVƏLDƏDİR).
MASTER_GROUP = re.compile(r"^\d{3,4}\s*/\s*\d")

ORDINAL = {1: "1-ci kurs", 2: "2-ci kurs", 3: "3-cü kurs", 4: "4-cü kurs", 5: "5-ci kurs", 6: "6-cı kurs"}
FORM = {"full_time": "Əyani", "part_time": "Qiyabi", "distance": "Distant"}
SHADE = {"head": "D9E2F3", "doubt": "FFF2CC", "unknown": "F8D7DA"}


@dataclass
class Row:
    group: str
    program: str
    form: str
    students: int
    course: int | None
    master: bool
    note: str = ""

    @property
    def status(self) -> str:
        if self.course is None:
            return "unknown"
        return "doubt" if self.course >= 5 or self.master else "ok"


@dataclass
class Target:
    school: object  # OrgUnit (faculty)
    rows: list = field(default_factory=list)
    handlers: int = 0
    already_sent: bool = False

    @property
    def subject(self) -> str:
        return SUBJECT.format(school=self.school.name)


def _model(app_label, name):
    return django_apps.get_model(app_label, name)


def _natural(text: str):
    return [int(part) if part.isdigit() else part.casefold() for part in re.split(r"(\d+)", text or "")]


def collect(organization, *, academic_year: str) -> tuple[dict, Counter]:
    """``({school_name: (school_unit, [Row])}, skipped)`` — aktiv tələbəsi olan qruplar, məktəb üzrə."""
    from apps.registrar.public import services as registrar_services

    OrgUnit = _model("organizations", "OrgUnit")
    Record = _model("registrar", "StudentAcademicRecord")
    Program = _model("registrar", "Program")
    faculties = {str(unit.pk): unit for unit in OrgUnit.objects.filter(organization=organization, unit_type="faculty")}
    by_group: dict = {}
    for group_id, program_id in Record.objects.filter(
        organization=organization, is_active=True, group__isnull=False
    ).values_list("group_id", "program_id"):
        by_group.setdefault(group_id, []).append(program_id)
    groups = OrgUnit.objects.filter(pk__in=list(by_group)).only("pk", "name", "path", "settings")
    programs = {
        pk: (f"{code} · {name}" if code else name)
        for pk, code, name in Program.objects.filter(organization=organization).values_list("pk", "code", "name")
    }
    schools: dict = {}
    skipped: Counter = Counter()
    for group in groups:
        segments = [seg for seg in (group.path or "").strip("/").split("/") if seg]
        school = next((faculties[seg] for seg in reversed(segments) if seg in faculties), None)
        name = (group.name or "").strip()
        if school is None:
            skipped["no_school"] += 1
            continue
        if school.name in SKIP_SCHOOLS:
            skipped["skipped_school"] += 1
            continue
        if JUNK_GROUP.match(name):
            skipped["junk_group"] += 1
            continue
        note = ""
        if school.name in REDIRECT_SCHOOLS:
            note = school.name
            school = next((unit for unit in faculties.values() if unit.name == REDIRECT_SCHOOLS[school.name]), None)
            if school is None:
                skipped["redirect_missing"] += 1
                continue
        settings = group.settings if isinstance(group.settings, dict) else {}
        program_id = Counter(by_group[group.pk]).most_common(1)[0][0]
        course = registrar_services.group_course_year(group, academic_year) or None
        row = Row(
            group=name,
            program=programs.get(program_id, "") or "—",
            form=FORM.get(str(settings.get("education_form") or ""), "—"),
            students=len(by_group[group.pk]),
            course=course,
            master=school.name.startswith("Magistratura") or bool(MASTER_GROUP.match(name)),
            note=note,
        )
        schools.setdefault(school.name, (school, []))[1].append(row)
    for _school, rows in schools.values():
        rows.sort(key=lambda row: (row.course or 99, _natural(row.group)))
    return schools, skipped


def plan(organization, *, actor, academic_year: str) -> tuple[list, Counter]:
    """Hədəflər (emalçı sayı + əvvəl göndərilib-göndərilmədiyi ilə)."""
    from apps.organizations.public import members_covering_unit

    Application = _model("applications", "Application")
    ApplicationUnit = _model("applications", "ApplicationUnit")
    dean_office = ApplicationUnit.objects.get(organization=organization, code="dekan", is_active=True)
    schools, skipped = collect(organization, academic_year=academic_year)
    targets = []
    for name in sorted(schools, key=str.casefold):
        school, rows = schools[name]
        target = Target(school=school, rows=rows)
        target.handlers = (
            members_covering_unit(organization, school, role_names=dean_office.role_names)
            .values("user_id")
            .distinct()
            .count()
        )
        target.already_sent = Application.objects.filter(
            organization=organization, created_by=actor, subject=target.subject, deleted_at__isnull=True
        ).exists()
        targets.append(target)
    return targets, skipped


def send(organization, target, *, actor, date_label: str):
    """Bir məktəbə müraciət (fayl əlavə ilə) — adi yaratma qapılarından keçir."""
    from django.core.files.base import ContentFile

    from .services.submit import submit_application

    ApplicationKind = _model("applications", "ApplicationKind")
    ApplicationUnit = _model("applications", "ApplicationUnit")
    kind = ApplicationKind.objects.get(organization=organization, code="diger", is_active=True)
    dean_office = ApplicationUnit.objects.get(organization=organization, code="dekan", is_active=True)
    filename = "Kurs dəqiqləşdirmə — " + re.sub(r"[\\/:*?\"<>|]+", "-", target.school.name) + ".docx"
    document = ContentFile(build_docx(target.school.name, target.rows, date_label=date_label), name=filename)
    return submit_application(
        organization=organization,
        user=actor,
        kind=kind,
        subject=target.subject,
        body=BODY,
        files=[document],
        unit_override=dean_office,
        scope_id=str(target.school.pk),
    )


# ── Word ────────────────────────────────────────────────────────────────────

_HEAD = ("№", "Qrup", "İxtisas", "Təhsil forması", "Tələbə sayı", "Sistemdəki kurs", "Düzgündür? (Bəli / Xeyr)")
_HEAD_TAIL = ("Düzgün kurs", "Qeyd")
_WIDTHS_CM = (1.0, 2.9, 6.4, 2.0, 1.7, 2.3, 2.3, 2.1, 5.9)


def _shade(cell, fill: str) -> None:
    from docx.oxml import OxmlElement
    from docx.oxml.ns import qn

    shd = OxmlElement("w:shd")
    shd.set(qn("w:val"), "clear")
    shd.set(qn("w:color"), "auto")
    shd.set(qn("w:fill"), fill)
    cell._tc.get_or_add_tcPr().append(shd)


def _cell(cell, text, *, bold=False, center=False, size=9, fill=None) -> None:
    from docx.enum.table import WD_ALIGN_VERTICAL
    from docx.enum.text import WD_ALIGN_PARAGRAPH
    from docx.shared import Pt

    cell.vertical_alignment = WD_ALIGN_VERTICAL.CENTER
    paragraph = cell.paragraphs[0]
    paragraph.alignment = WD_ALIGN_PARAGRAPH.CENTER if center else WD_ALIGN_PARAGRAPH.LEFT
    run = paragraph.add_run(str(text))
    run.bold = bold
    run.font.size = Pt(size)
    if fill:
        _shade(cell, fill)


def _row_flag(row, tag: str) -> None:
    """``w:tblHeader`` (başlıq hər səhifədə) / ``w:cantSplit`` (sətir səhifələr arasında bölünməsin)."""
    from docx.oxml import OxmlElement
    from docx.oxml.ns import qn

    flag = OxmlElement(tag)
    flag.set(qn("w:val"), "true")
    row._tr.get_or_add_trPr().append(flag)


def build_docx(school_name: str, rows, *, date_label: str) -> bytes:
    from docx import Document
    from docx.enum.section import WD_ORIENT
    from docx.shared import Cm, Pt, RGBColor

    document = Document()
    style = document.styles["Normal"]
    style.font.name = "Arial"
    style.font.size = Pt(10.5)
    section = document.sections[0]
    section.orientation = WD_ORIENT.LANDSCAPE
    section.page_width, section.page_height = Cm(29.7), Cm(21.0)
    for side in ("left_margin", "right_margin", "top_margin", "bottom_margin"):
        setattr(section, side, Cm(1.27))

    title = document.add_paragraph()
    run = title.add_run("Qrupların kursunun dəqiqləşdirilməsi — 2026/2027 tədris ili")
    run.bold, run.font.size, run.font.color.rgb = True, Pt(16), RGBColor(0x1F, 0x38, 0x64)
    status = document.add_paragraph()
    status.add_run("Status: ").bold = True
    status.add_run(f"dəqiqləşdirmə üçün dekanlıqlara göndərilib ({date_label}). Cavab gözlənilir.")
    _shade_paragraph(status, "FBE5D6")
    document.add_paragraph(
        f"Hörmətli dekanlıq! {SYSTEM_NAME} sistemində qrupun kursu hazırda qrupun adından (qəbul ilindən) hesablanır "
        "və bəzi qruplarda səhv ola bilər. Zəhmət olmasa cədvəldə hər qrupun bu tədris ilində (2026/2027) neçənci "
        f"kursda oxuduğunu yoxlayın və faylı {DEADLINE} tarixinədək müraciətə cavab olaraq göndərin:"
    )
    for line in (
        "Kurs düzgündürsə — «Düzgündür?» sütununa «Bəli» yazın.",
        "Kurs səhvdirsə — «Xeyr» yazın və «Düzgün kurs» sütununa düzgün kursu yazın.",
        "«?» olan qruplarda sistem kursu bilmir — düzgün kursu mütləq yazın.",
        "Qrup artıq yoxdursa, birləşibsə və ya ixtisas səhvdirsə — «Qeyd» sütununda bildirin.",
        "Siyahıda olmayan qrupunuz varsa — cədvəlin sonuna əlavə edin.",
    ):
        document.add_paragraph(line, style="List Bullet")
    legend = document.add_paragraph()
    legend.add_run("Rənglər: ").bold = True
    legend.add_run("sarı — kurs şübhəlidir (5–6-cı kurs və ya magistratura); qırmızı — kurs bilinmir.")

    heading = document.add_paragraph()
    run = heading.add_run(school_name)
    run.bold, run.font.size, run.font.color.rgb = True, Pt(14), RGBColor(0x1F, 0x38, 0x64)
    doubt = sum(1 for row in rows if row.status == "doubt")
    unknown = sum(1 for row in rows if row.status == "unknown")
    students = sum(row.students for row in rows)
    document.add_paragraph(f"{len(rows)} qrup · {students} tələbə · şübhəli: {doubt} · kursu bilinmir: {unknown}").runs[
        0
    ].font.color.rgb = RGBColor(0x40, 0x40, 0x40)

    table = document.add_table(rows=1, cols=len(_WIDTHS_CM))
    table.style = "Table Grid"
    table.autofit = False
    header = table.rows[0]
    _row_flag(header, "w:tblHeader")
    for index, text in enumerate(_HEAD + _HEAD_TAIL):
        _cell(header.cells[index], text, bold=True, center=True, fill=SHADE["head"])
    for number, row in enumerate(rows, start=1):
        fill = SHADE.get(row.status)
        added = table.add_row()
        _row_flag(added, "w:cantSplit")
        cells = added.cells
        values = (
            (number, False, True),
            (row.group, True, False),
            (row.program, False, False),
            (row.form, False, True),
            (row.students, False, True),
            ("?" if row.course is None else ORDINAL.get(row.course, f"{row.course}-ci kurs"), True, True),
            ("", False, False),
            ("", False, False),
            (row.note, False, False),
        )
        for index, (text, bold, center) in enumerate(values):
            _cell(cells[index], text, bold=bold, center=center, fill=fill)
    for index, width in enumerate(_WIDTHS_CM):  # gridCol (LibreOffice/Word) + hər xana (Word)
        table.columns[index].width = Cm(width)
        for cell in table.columns[index].cells:
            cell.width = Cm(width)

    document.add_paragraph()
    document.add_paragraph(
        "Yoxladı: ______________________________ (ad, soyad, vəzifə)        İmza: ______________        "
        "Tarix: ____.____.2026"
    )
    buffer = io.BytesIO()
    document.save(buffer)
    return buffer.getvalue()


def _shade_paragraph(paragraph, fill: str) -> None:
    from docx.oxml import OxmlElement
    from docx.oxml.ns import qn

    shd = OxmlElement("w:shd")
    shd.set(qn("w:val"), "clear")
    shd.set(qn("w:color"), "auto")
    shd.set(qn("w:fill"), fill)
    paragraph._p.get_or_add_pPr().append(shd)

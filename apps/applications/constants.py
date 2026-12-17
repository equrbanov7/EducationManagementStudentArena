"""Müraciətlər modulunun sabitləri — statuslar, hadisə növləri, icazə açarları.

DİQQƏT — nə BURADA, nə DB-dədir:

* **Burada** = məhsulun dəyişməz qaydaları: status maşınının açarları, hadisə
  növləri, göndərən ailələri, icazə açarları, nişan palitraları.
* **DB-də** (``ApplicationUnit`` / ``ApplicationKind``) = HƏR TƏŞKİLATIN özünə
  görə qura biləcəyi kataloq: hansı şöbələr var, hansı rol onları idarə edir,
  hansı müraciət növü hara gedir, neçə iş günü müddət. Universitetlərin
  strukturu eyni deyil — mərkəzi şöbələr bu kod bazasında OrgUnit deyil, ROLDUR
  (bax ``SCOUT_APPLICATIONS_INTEGRATION.md`` §6c), ona görə marşrut rol adları
  ilə konfiqurasiya olunur, sərt kodlaşdırılmır.

``DEFAULT_UNIT_SEED`` / ``DEFAULT_KIND_SEED`` yalnız İLK doldurma üçün nümunə
dəstidir (``services.catalog.seed_catalog``); sonra tenant onu redaktə edə bilər.
"""

from __future__ import annotations

from django.db import models
from django.utils.translation import pgettext_lazy

from core.constants import OrgUnitType

_CTX = "applications"

# ── İcazə açarları ──────────────────────────────────────────────────────────
PERM_CREATE = "application.create"
PERM_HANDLE = "application.handle"
PERM_MANAGE = "application.manage"
#: «Bütün müraciətlər» tabı — təşkilat üzrə YALNIZ OXU nəzarəti (RİM). `manage` bunu ehtiva edir;
#: əməl (cavab/yönləndirmə) və daxili qeydlər VERMİR (bax ``services.access.can_oversee``).
PERM_VIEW_ALL = "application.view_all"

#: «Hər müraciəti cavablandıran» şöbənin kodu (sahib 2026-10-26: «RİM hər müraciəti cavablandıra
#: bilsin»). Bu şöbənin emalçı ROLLARI (``ApplicationUnit.handler_role_names`` — default
#: ``ikt_rehber`` + ``rim_staff``) təşkilatın HƏR AÇIQ müraciətinə cavab verə, həll edə,
#: yönləndirə bilir — müraciət hansı şöbədə olursa olsun (``services.access.is_universal_responder``).
#: Kataloq redaktəsi ilə idarə olunur: tenant rolu şöbədən çıxarsa səlahiyyət də gedir.
RESPONDER_UNIT_CODE = "rim"

#: Sahib 2026-12-08 (MR-1226 — 11-ci otaqda kompüterlər işləmir): avadanlıq və texniki nasazlıq (kompüter,
#: proyektor, Wi-Fi/internet, printer, turniket/kart oxuyucu, lift, işıq) «İnformasiya Texnologiyaları
#: mərkəzi»nə yönləndirilir. RİM (``rim``) proqram/sistem tərəfidir, avadanlığa baxmır.
IT_CENTER_UNIT_CODE = "it_merkezi"
#: 2026-12-12 (sahib): «Tədris və imtahan prosesinin monitorinqi sektoru» — müraciət ünvanı.
MONITORING_UNIT_CODE = "monitorinq"
MONITORING_KIND_CODE = "monitorinq"
STUDENT_SUPPORT_UNIT_CODE = "destek"  # 2026-12-18 sahib: «Tələbə dəstək mərkəzi» (klub, idman) — transkript YOX

#: Şöbə kodu → struktur vahidinin SABİT açarı (``OrgUnit.settings["structure_key"]``-in son hissəsi —
#: ``apply_org_structure`` planı onu ``"<mənbə>:<açar>"`` kimi yazır, bax ``organizations.structure_plan``).
#: Bu şöbələri ROL ADI yox, həmin vahidin ÜZVLƏRİ emal edir: mərkəzin işçilərinin ayrıca rolu yoxdur
#: (heyət siyahısında müdir ``admin_unit_head``, əməkdaşlar ``member`` alıb — o rollar başqa inzibati
#: şöbələrdə də var, rol adı ilə bağlamaq hamısını emalçı edərdi). Üzvlük vahidin ÖZÜNƏ bağlı olmalıdır.
MEMBER_HANDLED_UNITS = {IT_CENTER_UNIT_CODE: "it_center"}


class SenderFamily(models.TextChoices):
    """Göndərənin ailəsi — hansı növləri yarada biləcəyini müəyyən edir."""

    STUDENT = "student", pgettext_lazy(_CTX, "Tələbə")
    TEACHER = "teacher", pgettext_lazy(_CTX, "Müəllim")
    STAFF = "staff", pgettext_lazy(_CTX, "Əməkdaş")


SENDER_FAMILIES = tuple(choice.value for choice in SenderFamily)


class ApplicationStatus(models.TextChoices):
    """Müraciətin vəziyyəti (dizayn §3.3-ün genişləndirilmiş dəsti)."""

    SUBMITTED = "submitted", pgettext_lazy(_CTX, "Yeni")
    IN_REVIEW = "in_review", pgettext_lazy(_CTX, "Baxılır")
    ASSIGNED = "assigned", pgettext_lazy(_CTX, "Təyin edilib")
    FORWARDED = "forwarded", pgettext_lazy(_CTX, "Yönləndirilib")
    WAITING_INFO = "waiting_info", pgettext_lazy(_CTX, "Məlumat gözlənilir")
    RETURNED = "returned", pgettext_lazy(_CTX, "Düzəliş üçün qaytarılıb")
    RESOLVED = "resolved", pgettext_lazy(_CTX, "Həll olunub")
    REJECTED = "rejected", pgettext_lazy(_CTX, "Rədd edilib")
    CLOSED = "closed", pgettext_lazy(_CTX, "Bağlanıb")
    CANCELLED = "cancelled", pgettext_lazy(_CTX, "Ləğv edilib")


#: Bağlı (terminal) statuslar — «açıq» bunların əksidir.
CLOSED_STATUSES = frozenset(
    {
        ApplicationStatus.RESOLVED.value,
        ApplicationStatus.REJECTED.value,
        ApplicationStatus.CLOSED.value,
        ApplicationStatus.CANCELLED.value,
    }
)
OPEN_STATUSES = frozenset(status.value for status in ApplicationStatus) - CLOSED_STATUSES

#: Emalçının qərar verə biləcəyi mənbə statusları (dizayn §3.4).
HANDLER_ACTION_SOURCES = frozenset(
    {
        ApplicationStatus.IN_REVIEW.value,
        ApplicationStatus.ASSIGNED.value,
        ApplicationStatus.FORWARDED.value,
        ApplicationStatus.WAITING_INFO.value,
    }
)


class EventKind(models.TextChoices):
    """Zaman xəttinin bir sətri — append-only."""

    SUBMITTED = "submitted", pgettext_lazy(_CTX, "Göndərildi")
    SEEN = "seen", pgettext_lazy(_CTX, "Baxışa götürüldü")
    COMMENT = "comment", pgettext_lazy(_CTX, "Qeyd")
    ASSIGNED = "assigned", pgettext_lazy(_CTX, "Məsul şəxsə təyin edildi")
    INFO_REQUESTED = "info_requested", pgettext_lazy(_CTX, "Əlavə məlumat istənildi")
    INFO_PROVIDED = "info_provided", pgettext_lazy(_CTX, "Əlavə məlumat verildi")
    FORWARDED = "forwarded", pgettext_lazy(_CTX, "Başqa şöbəyə yönləndirildi")
    RETURNED = "returned", pgettext_lazy(_CTX, "Düzəliş üçün qaytarıldı")
    RESUBMITTED = "resubmitted", pgettext_lazy(_CTX, "Düzəlişdən sonra yenidən göndərildi")
    RESOLVED = "resolved", pgettext_lazy(_CTX, "Həll olundu")
    REOPENED = "reopened", pgettext_lazy(_CTX, "Cavabdan razı qalmadı — yenidən baxışa göndərdi")
    REJECTED = "rejected", pgettext_lazy(_CTX, "Rədd edildi")
    CLOSED = "closed", pgettext_lazy(_CTX, "Bağlandı")
    CANCELLED = "cancelled", pgettext_lazy(_CTX, "Ləğv edildi")


class ResolveBy(models.TextChoices):
    """Şöbənin AİDİYYƏTİ necə hesablanır (göndərənin hansı əcdadına bağlanır)."""

    ORGANIZATION = "organization", pgettext_lazy(_CTX, "Bütün təşkilat (mərkəzi şöbə)")
    FACULTY = "faculty", pgettext_lazy(_CTX, "Göndərənin fakültəsi")
    CHAIR = "chair", pgettext_lazy(_CTX, "Göndərənin kafedrası")
    SPECIALTY = "specialty", pgettext_lazy(_CTX, "Göndərənin ixtisası")


#: ``ResolveBy`` → ``OrgUnitType`` (əcdad axtarışı üçün).
RESOLVE_BY_UNIT_TYPE = {
    ResolveBy.FACULTY.value: OrgUnitType.FACULTY,
    ResolveBy.CHAIR.value: OrgUnitType.CHAIR,
    ResolveBy.SPECIALTY.value: OrgUnitType.SPECIALTY,
}

#: Kafedra iki tiplə modelləşdirilə bilər (seed-lərdə ``department`` da işlənir).
RESOLVE_BY_FALLBACK_UNIT_TYPES = {
    ResolveBy.CHAIR.value: (OrgUnitType.CHAIR, OrgUnitType.DEPARTMENT),
    ResolveBy.FACULTY.value: (OrgUnitType.FACULTY,),
    ResolveBy.SPECIALTY.value: (OrgUnitType.SPECIALTY, OrgUnitType.FACULTY),
}

#: Nişan palitraları (dizayn §3.2 «badge bg / fg» sütunu) — UI onları belə oxuyur.
BADGE_PALETTES = {
    "primary": {"bg": "#dbeafe", "fg": "#1e40af"},
    "warning": {"bg": "#fef3c7", "fg": "#92400e"},
    "danger": {"bg": "#fee2e2", "fg": "#b91c1c"},
    "neutral": {"bg": "#f1f5f9", "fg": "#334155"},
    "success": {"bg": "#dcfce7", "fg": "#15803d"},
}

#: Status pilləsinin rəngləri (dizayn §3.3) — UI-ya hazır ötürülür.
STATUS_PALETTE = {
    ApplicationStatus.SUBMITTED.value: "primary",
    ApplicationStatus.IN_REVIEW.value: "warning",
    ApplicationStatus.ASSIGNED.value: "primary",
    ApplicationStatus.FORWARDED.value: "neutral",
    ApplicationStatus.WAITING_INFO.value: "warning",
    ApplicationStatus.RETURNED.value: "warning",
    ApplicationStatus.RESOLVED.value: "success",
    ApplicationStatus.REJECTED.value: "danger",
    ApplicationStatus.CLOSED.value: "neutral",
    ApplicationStatus.CANCELLED.value: "neutral",
}

# ── Yükləmə qaydaları ───────────────────────────────────────────────────────
#: ``.zip`` QƏSDƏN buradadır: bir müraciətə çox sənəd lazım olanda (məs. bir
#: neçə skan + arayış) fayl sayı limiti azlıq edir — arxiv bir fayl kimi gedir.
#: Arxivin İÇİ ``services.submit.attach_files``-də zip-bomba yoxlamasından
#: keçir (``core.upload_security.validate_zip_archive``).
#:
#: 2026-11-04 (sahib: «word, pdf, şəkil və s. sənəd göndərmə limitini artır»): köhnə Word (``.doc``) və
#: Excel (``.xls``/``.xlsx``) əlavə olundu — üçü də ``core.upload_security``-nin MƏZMUN İMZASI cədvəlindədir
#: (OLE / ZIP başlığı yoxlanır), endirmədə ağ siyahılı passiv tiplə verilir (``core.download_types``).
#: ``.heic`` və ``.txt`` QƏSDƏN YOXDUR: validator onların məzmununu yoxlamır (imza cədvəlində deyil),
#: yəni istənilən bayt «şəkil»/«mətn» adı ilə keçərdi. Limitlər 10 MB / 5 fayl → 25 MB / 10 fayl;
#: nginx-də bu iki endpoint üçün gövdə tavanı ayrıca qaldırılıb (``docker/nginx/nginx.conf``).
#: 2026-11-10 (sahib: «50 MB-a kimi pdf, excel, şəkil və s. getsin»): 25 → 50 MB; PowerPoint
#: (``.ppt``/``.pptx``), ``.gif`` və ``.jfif`` əlavə olundu — hamısı imza cədvəlindədir.
ALLOWED_ATTACHMENT_EXTENSIONS = frozenset(
    {
        ".pdf",
        ".jpg",
        ".jpeg",
        ".jfif",
        ".png",
        ".gif",
        ".webp",
        ".doc",
        ".docx",
        ".xls",
        ".xlsx",
        ".ppt",
        ".pptx",
        ".zip",
    }
)
MAX_ATTACHMENT_MB = 50
MAX_ATTACHMENTS_PER_ACTION = 10
#: Fayl seçicisinin `accept` atributu + UI mətni üçün sabit sıra (frozenset
#: sırasız olduğu üçün payload hər dəfə eyni görünsün deyə çeşidlənir).
ATTACHMENT_ACCEPT = tuple(sorted(ALLOWED_ATTACHMENT_EXTENSIONS))

# ── Server-side uzunluq qaydaları (dizayn §8.4) ─────────────────────────────
MIN_SUBJECT_LENGTH = 5
MIN_BODY_LENGTH = 20
#: Yuxarı hədlər (QA 2026-09-05 APPLICATIONS-02/03): 2 MB mətn qəbul olunurdu, 255+ mövzu səssiz kəsilirdi.
MAX_SUBJECT_LENGTH = 255
MAX_BODY_LENGTH = 20000
MIN_NOTE_LENGTH = 10
#: «Müraciəti bağla» səbəbinin yuxarı həddi (sahib 2026-12-08).
MAX_CLOSE_REASON_LENGTH = 1000

#: «Həll olundu» statusunda cavabsız qalan müraciət neçə iş günündən sonra
#: avtomatik bağlanır (dizayn §3.4 «tələbə təsdiqləyir və ya avtomatik»).
AUTO_CLOSE_WORKING_DAYS = 5
WAITING_INFO_WORKING_DAYS = 3

#: Siyahı səhifələməsi.
PAGE_SIZE = 30

# ── Kataloq seed-i ──────────────────────────────────────────────────────────
#: (code, name, note, handler_role_names, resolve_by, default_sla_days)
#:
#: ⚠️ ``handler_role_names`` KONFİQURASİYADIR: bu kod bazasında «Tələbə
#: Xidmətləri Mərkəzi», «Maliyyə Şöbəsi» və «Kadrlar şöbəsi» üçün ayrıca rol
#: YOXDUR, ona görə default olaraq ``hr`` (kadr/qeydiyyat funksiyası) verilir.
#: Tenant öz rolunu yaradanda kataloqdan dəyişir — miqrasiya təkrar yazmır.
DEFAULT_UNIT_SEED = (
    {
        "code": "telebe",
        "name": "Tələbə Xidmətləri Mərkəzi",
        # 2026-12-18 (sahib): transkript, arayış, rəsmi sənəd BURA; klub / idman — ``destek`` (mövcud: applications 0023).
        "note": "transkript, arayış, rəsmi tələbə sənədləri",
        # `student_services` — şöbənin ÖZ rolu; 2026-12-05: `hr` fallback-ı çıxarıldı (applications 0016).
        "handler_role_names": ["student_services"],
        "resolve_by": ResolveBy.ORGANIZATION.value,
        "default_sla_days": 5,
    },
    {
        "code": STUDENT_SUPPORT_UNIT_CODE,  # 2026-12-18 sahib; rollar: organizations/default_roles_student_support
        "name": "Tələbə dəstək mərkəzi",
        "note": "tələbə klubları, idman, tələbə həyatı, sosial məsələlər",
        "handler_role_names": ["student_support_head", "student_support_staff"],
        "resolve_by": ResolveBy.ORGANIZATION.value,
        "default_sla_days": 5,
    },
    {
        "code": "tedris",
        # 2026-12-09 (sahib): tələbə də prorektora müraciət edir — 2026-10-28-də (0008) bağlanmışdı,
        # yenidən açıldı (mövcud: applications 0019). Ünvan yenə konkret seçilmiş prorektordur.
        "accepts_students": True,
        "requires_recipient": True,
        "name": "Tədris Şöbəsi",
        "note": "plan, cədvəl, fənn, semestr açılışı",
        "handler_role_names": ["vice_rector"],
        "resolve_by": ResolveBy.ORGANIZATION.value,
        "default_sla_days": 5,
    },
    {
        "code": "dekan",
        "name": "Dekanlıq",
        "note": "tələbə hərəkəti, akademik məsələlər",
        # 2026-11-27: «Dekanlıq laborantı» da emalçıdır (mövcud: organizations/0091).
        "handler_role_names": ["dean", "vice_dean", "program_coordinator", "tutor", "dean_office_assistant"],
        "resolve_by": ResolveBy.SPECIALTY.value,
        "requires_scope": True,
        "default_sla_days": 5,
    },
    {
        "code": "kafedra",
        "name": "Kafedra müdirliyi",
        "note": "müəllim, fənn tədrisi, sillabus",
        "handler_role_names": ["chair_head", "lab_assistant"],
        "requires_scope": True,
        "resolve_by": ResolveBy.CHAIR.value,
        "default_sla_days": 5,
    },
    {
        "code": "koordinator",
        "name": "Proqram koordinatoru",
        "note": "ixtisas, qrup, fərdi tədris planı",
        # 2026-10-14 (sahib): tyutor = proqram koordinatoru — eyni şöbənin emalçısıdır (mövcud: organizations/0064).
        "handler_role_names": ["program_coordinator", "tutor", "dean", "vice_dean"],
        "requires_scope": True,
        "resolve_by": ResolveBy.SPECIALTY.value,
        "default_sla_days": 3,
    },
    {
        "code": "maliyye",
        "name": "Maliyyə Şöbəsi",
        "note": "təhsil haqqı, ödəniş, güzəşt",
        "handler_role_names": ["hr"],
        "resolve_by": ResolveBy.ORGANIZATION.value,
        "default_sla_days": 5,
    },
    {
        "code": "kadrlar",
        "name": "Kadrlar şöbəsi",
        "note": "əmək müqaviləsi, məzuniyyət, kadr sənədi",
        "handler_role_names": ["hr"],
        "resolve_by": ResolveBy.ORGANIZATION.value,
        "default_sla_days": 5,
    },
    {
        "code": "rim",
        "name": "RİM (Rəqəmsal İnkişaf Mərkəzi)",
        # 2026-12-08: «texniki nasazlıq» çıxdı — avadanlıq nasazlığı İT mərkəzinə gedir (applications 0017).
        "note": "sistem girişi, hesab, elektron sistem problemləri",
        # 2026-10-26 (sahib): RİM əməkdaşı da RİM şöbəsinin emalçısıdır — əvvəl yalnız rəhbər
        # cavab verə bilirdi, əməkdaş «Bütün müraciətlər»i yalnız OXUYURDU (mövcud: applications 0007).
        "handler_role_names": ["ikt_rehber", "rim_staff"],
        "resolve_by": ResolveBy.ORGANIZATION.value,
        "default_sla_days": 2,
    },
    {
        "code": "imtahan",
        "name": "İmtahan Mərkəzi",
        "note": "imtahan təşkili, PIN, nəticə",
        # 2026-12-03 (sahib): İmtahan Mərkəzinin işçisi də gələn müraciətə cavab verir (mövcud: applications 0015).
        "handler_role_names": ["exam_center", "exam_center_head", "exam_center_staff"],
        "resolve_by": ResolveBy.ORGANIZATION.value,
        "default_sla_days": 3,
    },
    {
        # 2026-12-08 (sahib): hər cür avadanlıq nasazlığı bura. Emalçı — mərkəzin ÜZVLƏRİ
        # (``MEMBER_HANDLED_UNITS``), rol siyahısı boşdur; tenant istəsə rol da əlavə edə bilər.
        "code": IT_CENTER_UNIT_CODE,
        "name": "İnformasiya Texnologiyaları mərkəzi",
        "note": "avadanlıq və texniki nasazlıq: kompüter, proyektor, Wi-Fi/internet, printer, turniket və kart "
        "oxuyucu, lift, işıq",
        "handler_role_names": [],
        "resolve_by": ResolveBy.ORGANIZATION.value,
        "default_sla_days": 2,
    },
    {
        # 2026-12-12 (sahib): monitorinq sektoruna rəsmi müraciət (dərsin keçirilməsi, davamiyyət, jurnal
        # yoxlaması). Emalçı — sektorun öz rolları (mövcud: applications 0021).
        "code": MONITORING_UNIT_CODE,
        "name": "Tədris və imtahan prosesinin monitorinqi sektoru",
        "note": "dərsin keçirilməsi, davamiyyət və jurnalın aparılmasının yoxlanması",
        "handler_role_names": ["monitoring_head", "monitoring_staff"],
        "resolve_by": ResolveBy.ORGANIZATION.value,
        "default_sla_days": 3,
        "accepts_students": False,
    },
)

#: Rəsmi apellyasiya AYRI moduldadır (``apps.appeals``) — «Qiymətə etiraz»
#: müraciəti onu ƏVƏZ ETMİR, yalnız dekanlığa sual/izah kanalıdır.
GRADE_APPEAL_KIND_CODE = "qiymet"
GRADE_APPEAL_HINT = (
    "Rəsmi apellyasiya «Apellyasiyalarım» bölməsindən verilir — bu müraciət " "yalnız dekanlığa izah/sual kanalıdır."
)

#: Rəsmi sənəd sorğuları — 2026-12-05-də RİM-ə köçmüşdü (0016). 2026-12-18 (sahib): transkript, arayış, sənəd
#: «Tələbə Xidmətləri Mərkəzi»nə (``telebe``, applications 0023); məlumat düzəlişi RİM-də qalır.
DOCUMENT_KIND_CODES = ("transkript", "arayis", "melumat", "senedler")
STUDENT_SERVICES_KIND_CODES = ("transkript", "arayis", "senedler")

#: «Tələbə dəstək mərkəzi»nin (``destek``) növü — klublar, idman, tələbə həyatı (sahib 2026-12-18).
STUDENT_LIFE_KIND_CODE = "telebe_heyati"

#: Sahib 2026-12-08: «Avadanlıq nasazlığı» — göndərilən kimi BİRBAŞA İT mərkəzinə (RİM addımı yoxdur).
#: «Texniki problem» (``texniki``) proqram/sistem məsələsi kimi RİM-də qalır.
EQUIPMENT_KIND_CODE = "avadanliq"

#: (code, label, note, allowed_sender_families, unit_code, sla_days, palette, route_overrides)
DEFAULT_KIND_SEED = (
    {
        "code": "prorektor",
        "label": "Prorektora müraciət",
        "note": "Konkret prorektoru seçərək müraciət göndərin",
        # 2026-12-09 (sahib): tələbə kabinetində də açıqdır (applications 0019).
        "allowed_sender_families": ["student", "teacher", "staff"],
        "unit_code": "tedris",
        "sla_days": 5,
        "badge_palette": "primary",
    },
    {
        "code": "transkript",
        "label": "Transkript sorğusu",
        "note": "Rəsmi transkriptin verilməsi",
        "allowed_sender_families": ["student"],
        "unit_code": "telebe",
        "sla_days": 3,
        "badge_palette": "primary",
    },
    {
        "code": "arayis",
        "label": "Arayış sorğusu",
        "note": "Təhsil, hərbi və ya bank arayışı",
        "allowed_sender_families": ["student"],
        "unit_code": "telebe",
        "sla_days": 2,
        "badge_palette": "primary",
    },
    {
        "code": GRADE_APPEAL_KIND_CODE,
        "label": "Qiymətə etiraz",
        "note": f"İmtahan nəticəsinə apellyasiya. {GRADE_APPEAL_HINT}",
        "allowed_sender_families": ["student"],
        "unit_code": "dekan",
        "sla_days": 5,
        "badge_palette": "warning",
    },
    {
        "code": "sikayet",
        "label": "Şikayət",
        "note": "Tədris prosesi ilə bağlı şikayət",
        "allowed_sender_families": ["student", "teacher", "staff"],
        "unit_code": "dekan",
        "sla_days": 10,
        "badge_palette": "danger",
    },
    {
        "code": "hereket",
        "label": "Tələbə hərəkəti",
        "note": "Köçürmə, akademik məzuniyyət, bərpa",
        "allowed_sender_families": ["student"],
        "unit_code": "dekan",
        "sla_days": 7,
        "badge_palette": "neutral",
    },
    {
        "code": "odenis",
        "label": "Təhsil haqqı",
        "note": "Güzəşt, hissə-hissə ödəniş, qaytarma",
        "allowed_sender_families": ["student"],
        "unit_code": "maliyye",
        "sla_days": 5,
        "badge_palette": "neutral",
    },
    {
        "code": "teqdimat",
        "label": "Təqdimat",
        "note": "Kafedraya rəsmi təklif və ya təqdimat",
        "allowed_sender_families": ["teacher", "staff"],
        "unit_code": "kafedra",
        "sla_days": 10,
        "badge_palette": "primary",
    },
    {
        "code": "texniki",
        "label": "Texniki problem",
        "note": "Sistemə giriş, jurnal, e-poçt",
        "allowed_sender_families": ["student", "teacher", "staff"],
        "unit_code": "rim",
        "sla_days": 2,
        "badge_palette": "neutral",
    },
    {
        "code": "cedvel",
        "label": "Dərs cədvəli",
        "note": "Cədvəl toqquşması, auditoriya və ya saat dəyişikliyi",
        "allowed_sender_families": ["student", "teacher", "staff"],
        "unit_code": "koordinator",
        "sla_days": 3,
        "badge_palette": "neutral",
    },
    {
        "code": "davamiyyet",
        "label": "Davamiyyət düzəlişi",
        "note": "Səhv qeyd olunmuş qayıb və ya üzrlü sənəd",
        "allowed_sender_families": ["student"],
        "unit_code": "dekan",
        "sla_days": 5,
        "badge_palette": "warning",
    },
    {
        "code": "melumat",
        "label": "Tələbə məlumatının düzəlişi",
        "note": "Ad, soyad, əlaqə və ya şəxsiyyət sənədi məlumatı",
        "allowed_sender_families": ["student"],
        "unit_code": "rim",
        "sla_days": 3,
        "badge_palette": "primary",
    },
    {
        "code": "senedler",
        "label": "Sənəd sorğusu",
        "note": "Diplom, diploma əlavə və digər rəsmi sənəd",
        "allowed_sender_families": ["student"],
        "unit_code": "telebe",
        "sla_days": 3,
        "badge_palette": "primary",
    },
    {
        "code": "hr",
        "label": "Kadr məsələsi",
        "note": "Əmək müqaviləsi, məzuniyyət, kadr sənədi",
        "allowed_sender_families": ["teacher", "staff"],
        "unit_code": "kadrlar",
        "sla_days": 5,
        "badge_palette": "neutral",
    },
    {
        "code": "imtahan",
        "label": "İmtahan məsələsi",
        "note": "İmtahan təşkili, PIN, nəticə",
        "allowed_sender_families": ["student", "teacher", "staff"],
        "unit_code": "imtahan",
        "sla_days": 3,
        "badge_palette": "warning",
    },
    {
        "code": STUDENT_LIFE_KIND_CODE,
        "label": "Klublar, idman və tələbə həyatı",
        "note": "Tələbə klubları, idman, tədbirlər, tələbə həyatı və sosial məsələlər — Tələbə dəstək mərkəzinə",
        "allowed_sender_families": ["student"],
        "unit_code": STUDENT_SUPPORT_UNIT_CODE,
        "sla_days": 5,
        "badge_palette": "primary",
    },
    {
        # 2026-12-08 (sahib): otaq/korpus üçün ayrıca sahə yoxdur — mətndə yazılır (mövcud: applications 0018).
        "code": EQUIPMENT_KIND_CODE,
        "label": "Avadanlıq nasazlığı",
        "note": "Kompüter, proyektor, Wi-Fi/internet, printer, turniket/kart oxuyucu, lift, işıq — otağı və "
        "korpusu mətndə yazın",
        "allowed_sender_families": ["student", "teacher", "staff"],
        "unit_code": IT_CENTER_UNIT_CODE,
        "sla_days": 2,
        "badge_palette": "warning",
    },
    {
        # 2026-12-12 (sahib): müəllim/əməkdaş monitorinq sektoruna sənədli müraciət (mövcud: applications 0021).
        "code": MONITORING_KIND_CODE,
        "label": "Monitorinq sektoruna müraciət",
        "note": "Dərsin keçirilməsi, davamiyyət və jurnal qeydləri ilə bağlı yoxlama, siyahı və ya arayış sorğusu",
        "allowed_sender_families": ["teacher", "staff"],
        "unit_code": MONITORING_UNIT_CODE,
        "sla_days": 3,
        "badge_palette": "primary",
    },
    {
        # «Digər» hər ailə üçün AYRI ünvana gedir — ona görə route_overrides.
        "code": "diger",
        "label": "Digər",
        "note": "Yuxarıdakı bölmələrə uyğun gəlməyən müraciət",
        "allowed_sender_families": ["student", "teacher", "staff"],
        "unit_code": "rim",
        "sla_days": 5,
        "badge_palette": "neutral",
        "route_overrides": {"student": "koordinator", "teacher": "kafedra", "staff": "rim"},
    },
)


__all__ = [
    "ALLOWED_ATTACHMENT_EXTENSIONS",
    "ATTACHMENT_ACCEPT",
    "AUTO_CLOSE_WORKING_DAYS",
    "WAITING_INFO_WORKING_DAYS",
    "BADGE_PALETTES",
    "CLOSED_STATUSES",
    "DEFAULT_KIND_SEED",
    "DEFAULT_UNIT_SEED",
    "DOCUMENT_KIND_CODES",
    "EQUIPMENT_KIND_CODE",
    "EventKind",
    "GRADE_APPEAL_HINT",
    "GRADE_APPEAL_KIND_CODE",
    "HANDLER_ACTION_SOURCES",
    "IT_CENTER_UNIT_CODE",
    "MONITORING_KIND_CODE",
    "MONITORING_UNIT_CODE",
    "MEMBER_HANDLED_UNITS",
    "MAX_ATTACHMENTS_PER_ACTION",
    "MAX_ATTACHMENT_MB",
    "MAX_BODY_LENGTH",
    "MAX_CLOSE_REASON_LENGTH",
    "MAX_SUBJECT_LENGTH",
    "MIN_BODY_LENGTH",
    "MIN_NOTE_LENGTH",
    "MIN_SUBJECT_LENGTH",
    "OPEN_STATUSES",
    "PAGE_SIZE",
    "PERM_CREATE",
    "PERM_HANDLE",
    "PERM_MANAGE",
    "PERM_VIEW_ALL",
    "RESOLVE_BY_FALLBACK_UNIT_TYPES",
    "RESPONDER_UNIT_CODE",
    "RESOLVE_BY_UNIT_TYPE",
    "ResolveBy",
    "STATUS_PALETTE",
    "STUDENT_LIFE_KIND_CODE",
    "STUDENT_SERVICES_KIND_CODES",
    "STUDENT_SUPPORT_UNIT_CODE",
    "SENDER_FAMILIES",
    "SenderFamily",
    "ApplicationStatus",
]

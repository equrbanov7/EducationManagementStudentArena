"""«Elanlar» (2026-10-06) — sabitlər, seçimlər və limitlər.

Modulun ümumi müqaviləsi ``public.py``-dadır; burada yalnız DATA saxlanılır.
"""

from __future__ import annotations

from django.db import models
from django.utils.translation import pgettext_lazy

_CTX = "announcements.model"

#: İdarə açarı (icazə redaktorunda «Elanlar» kateqoriyası). Rektor / RİM rəhbəri ``*`` ilə əhatəlidir.
PERM_MANAGE = "announcement.manage"

#: Kabinet bölməsinin açarı (``?section=announcements``).
PROFILE_SECTION = "announcements"

#: ``Organization.settings`` açarı — aktiv elanların sıfır-sorğulu xülasəsi (bax ``services/snapshot``).
SNAPSHOT_KEY = "announcements_snapshot"
#: Xülasədə saxlanılan maksimum elan sayı (xülasə hər sorğuda yüklənən təşkilat sətrinin içindədir).
SNAPSHOT_LIMIT = 200

#: Sessiya açarı — «bu xülasə versiyası üçün gözləyən popup yoxdur» işarəsi (sıfır sorğu).
POPUP_SESSION_KEY = "ann_popup_clear"
#: Bir modalda göstərilən maksimum elan sayı (stepper).
POPUP_MAX_ITEMS = 5
#: Ana səhifədə eyni anda göstərilən maksimum blok (sancılmış → prioritet → yeni birinci).
HOME_MAX_ITEMS = 3

#: Popup heç vaxt göstərilməyən yollar: imtahan axını, canlı imtahan, sorğu formu, giriş/çıxış,
#: elanların öz səhifələri və JSON uçları. Kabinetdə imtahan bölmələri də istisnadır.
POPUP_EXEMPT_PREFIXES = (
    "/exams/",
    "/exmas/",
    "/live/",
    "/sorgu/",
    "/elanlar/",
    "/api/",
    "/accounts/login",
    "/accounts/logout",
    "/accounts/profile/api/",
)
POPUP_EXEMPT_SECTIONS = frozenset(
    # «faq»: məcburi elanın «Videoya bax» düyməsi kabinet filminə aparır — film elanın altında qalmamalıdır.
    {"assigned-exams", "my-exams", "exam-center-pins", "exam-center-stats", "exam-center-results", "faq"}
)

TITLE_MAX = 200
SUMMARY_MAX = 300
BODY_MAX = 20000
APPLY_NOTE_MAX = 2000
APPLY_LABEL_MAX = 60
URL_MAX = 500

ATTACHMENT_EXTENSIONS = frozenset({".pdf", ".jpg", ".jpeg", ".png", ".webp", ".docx", ".xlsx", ".pptx"})
ATTACHMENT_MAX_MB = 10
ATTACHMENTS_PER_ANNOUNCEMENT = 5
ATTACHMENT_ACCEPT = ",".join(sorted(ATTACHMENT_EXTENSIONS))

#: 2026-12-08: şəbəkə görünüşü (2/3/4 sütun) üçün 12 — hər sütun sayına bölünür.
PAGE_SIZE = 12
MANAGE_PAGE_SIZE = 20
#: Elan şəkli (sahib 2026-12-08). Yüklənən şəkil Pillow ilə YENİDƏN kodlanır (EXIF/metadata və
#: «poliqlot» fayllar atılır), uzun tərəfi ``IMAGE_MAX_SIDE``-a qədər kiçildilir, JPEG kimi saxlanılır.
IMAGE_EXTENSIONS = frozenset({".jpg", ".jpeg", ".png", ".webp"})
IMAGE_ACCEPT = ",".join(sorted(IMAGE_EXTENSIONS))
IMAGE_MAX_MB = 8
IMAGE_MAX_SIDE = 1600
#: Pillow «decompression bomb» həddi — bundan böyük piksel sayı rədd olunur.
IMAGE_MAX_PIXELS = 40_000_000

#: Çoxdilli elan (sahib 2026-12-08): az əsas dildir; bunlar əlavə tərcümə dilləridir
#: (sorğu qurucusundakı ``SURVEY_EXTRA_LANGUAGES`` qaydası ilə eyni).
EXTRA_LANGUAGES = ("en", "ru", "tr", "de")
#: Tərcümə olunan sahələr (``Announcement.translations[<dil>]``).
TRANSLATED_FIELDS = ("title", "summary", "body")

#: «Yeni» nişanı yalnız son N gündə dərc olunmuş oxunmamış elanlara (köhnə arxiv «yeni» deyil).
UNREAD_WINDOW_DAYS = 60
#: Unit seçimi: maksimum hədəf bölmə sayı.
MAX_TARGET_UNITS = 50
#: Məcburi elanın «təsdiq edənlər / gözləyənlər» siyahısının səhifə ölçüsü (menecer).
RECIPIENTS_PAGE_SIZE = 20
#: Alıcı siyahısının vəziyyət filtri (klientdən gələn dəyər bu dəstlə süzülür).
RECIPIENT_STATUSES = ("pending", "acked", "all")
#: Auditoriya xülasəsində adı göstərilən maksimum bölmə sayı (qalanı «və daha N»).
SUMMARY_UNIT_NAMES = 3


class Category(models.TextChoices):
    GENERAL = "general", pgettext_lazy(_CTX, "Ümumi")
    ACADEMIC = "academic", pgettext_lazy(_CTX, "Tədris")
    EXAM = "exam", pgettext_lazy(_CTX, "İmtahan")
    EVENT = "event", pgettext_lazy(_CTX, "Tədbir")
    URGENT = "urgent", pgettext_lazy(_CTX, "Təcili")


class Priority(models.IntegerChoices):
    NORMAL = 0, pgettext_lazy(_CTX, "Adi")
    HIGH = 1, pgettext_lazy(_CTX, "Yüksək")
    CRITICAL = 2, pgettext_lazy(_CTX, "Kritik")


class Status(models.TextChoices):
    DRAFT = "draft", pgettext_lazy(_CTX, "Qaralama")
    PUBLISHED = "published", pgettext_lazy(_CTX, "Dərc olunub")
    ARCHIVED = "archived", pgettext_lazy(_CTX, "Arxiv")


class Audience(models.TextChoices):
    """Rol ailələri (``services/audience.family_of``)."""

    STUDENTS = "students", pgettext_lazy(_CTX, "Tələbələr")
    TEACHERS = "teachers", pgettext_lazy(_CTX, "Müəllimlər")
    STAFF = "staff", pgettext_lazy(_CTX, "Əməkdaşlar")


ALL_FAMILIES = frozenset(choice.value for choice in Audience)


class PopupMode(models.TextChoices):
    """Formanın popup seçimi → ``show_as_popup`` / ``requires_ack`` (bax ``forms.AnnouncementForm``).

    ``mandatory`` (2026-10-07, sahib): istifadəçi «Tanış oldum» təsdiqi verənədək HƏR tam səhifə
    açılışında bağlana bilməyən popup görür; təsdiq ``AnnouncementReceipt.acknowledged_at``-dır.
    """

    NONE = "none", pgettext_lazy(_CTX, "Popup yoxdur")
    ONCE = "once", pgettext_lazy(_CTX, "Bir dəfəlik popup")
    MANDATORY = "mandatory", pgettext_lazy(_CTX, "Məcburi popup")


class HomeStyle(models.TextChoices):
    """Ana səhifədəki blokun görünüşü (sahib 2026-12-25: «yolka formasında blok, paneldən idarə olunsun»)."""

    NONE = "none", pgettext_lazy(_CTX, "Göstərilmir")
    BLUE = "blue", pgettext_lazy(_CTX, "Tünd mavi")
    SNOW = "snow", pgettext_lazy(_CTX, "Qarlı")
    GREEN = "green", pgettext_lazy(_CTX, "Yaşıl")
    WARM = "warm", pgettext_lazy(_CTX, "Bayram qırmızısı")


class ApplyMode(models.TextChoices):
    NONE = "none", pgettext_lazy(_CTX, "Müraciət yoxdur")
    INTERNAL = "internal", pgettext_lazy(_CTX, "Daxili müraciət (Müraciətlər modulu)")
    URL = "url", pgettext_lazy(_CTX, "Keçid (link)")


#: Auditoriya seçicisində bölmə tipinin etiketi.
UNIT_TYPE_LABELS = {
    "faculty": pgettext_lazy(_CTX, "Fakültə"),
    "chair": pgettext_lazy(_CTX, "Kafedra"),
    "department": pgettext_lazy(_CTX, "Şöbə"),
    "specialty": pgettext_lazy(_CTX, "İxtisas"),
    "group": pgettext_lazy(_CTX, "Qrup"),
}

#: Elan ailəsi → ``applications.SenderFamily`` dəyəri (növün ailəyə açıq olması yoxlaması).
FAMILY_TO_SENDER = {"students": "student", "teachers": "teacher", "staff": "staff"}

#: Effektiv vəziyyətlər (tarixdən asılı; DB sütunu deyil).
STATE_SCHEDULED = "scheduled"
STATE_ACTIVE = "active"
STATE_EXPIRED = "expired"
#: Yumşaq silinmiş elan (``is_deleted``) — istifadəçi səthlərindən tam çıxarılır, menecer bərpa edə bilər.
STATE_DELETED = "deleted"

#: Kabinet siyahısının filtr/sıralama dəyərləri (klientdən gələn hər şey bu dəstlərlə süzülür).
USER_STATES = ("active", "expired", "all")
#: Kabinet siyahısının əhatəsi (sahib 2026-12-18): «mine» — mənə ünvanlananlar (hamı üçün defolt);
#: «all» — təşkilatdakı bütün dərc olunmuş elanlar (yalnız ``announcement.manage`` sahiblərinə, əhatəsi ilə).
LIST_SCOPES = ("mine", "all")
SORTS = ("new", "deadline", "priority")
MANAGE_STATES = ("all", "draft", "scheduled", "active", "expired", "archived", "deleted")

#: «Elan statistikası» (sahib 2026-11-18): bölgü ölçüləri, şəxs siyahısının vəziyyət filtri, limitlər.
STATS_DIMENSIONS = ("faculty", "chair", "specialty", "group", "role")
STATS_STATUSES = ("all", "seen", "read", "unseen")
STATS_PAGE_SIZE = 25
#: Bölmə filtri (uzaq axtarış) bir cavabda ən çox neçə bölmə qaytarır.
STATS_UNIT_SEARCH_LIMIT = 50
#: Excel ixracında şəxs sətirlərinin yuxarı həddi (bütün universitet ~7 000 nəfərdir).
STATS_EXPORT_LIMIT = 20000
#: Seçicidə göstərilən elan sayı (ən yeniləri).
STATS_PICKER_LIMIT = 100

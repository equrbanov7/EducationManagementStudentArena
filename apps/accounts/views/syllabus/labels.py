"""Sillabus UI-nın MƏTN qatı — domen kodlarının insan dilindəki qarşılığı.

:mod:`apps.syllabus` qəsdən mətn saxlamır: tamamlanma yoxlaması strukturlaşmış
ISSUE KODLARI (16 ədəd), state maşını isə KEÇİD XƏTA KODLARI (15 ədəd) qaytarır.
Onların tərcüməsi UI qatına — bura — aiddir. Beləliklə eyni domen kodu profil
bölməsində, PDF-də və gələcək mobil səthdə fərqli formalarda göstərilə bilər.

⚠️ Rəng burada YOXDUR: status → «ton» adı verilir (``success``/``warning``/…),
CSS isə tonu ``static/css/design-tokens.css``-dəki tokenə bağlayır (dizayn
təhvili §1). Beləliklə şablonda hardcode hex qalmır.
"""

from __future__ import annotations

from django.utils.translation import pgettext_lazy

from apps.syllabus.public import SyllabusStatus

_CTX = "accounts.syllabus"

#: Status → CSS «ton» adı (rəng tokenləri `syllabus.css`-dədir, dizayn §3.1).
STATUS_TONES = {
    SyllabusStatus.DRAFT.value: "neutral",
    SyllabusStatus.SUBMITTED.value: "submitted",
    SyllabusStatus.REVIEW.value: "review",
    SyllabusStatus.REVISION.value: "warning",
    SyllabusStatus.APPROVED.value: "success",
    SyllabusStatus.REJECTED.value: "danger",
    SyllabusStatus.ARCHIVED.value: "archived",
}

#: «Növbəti əməl» sütununun ton seçimi (dizayn: düzəliş/rədd sarı, bitmişlər solğun).
NEXT_STEP_TONES = {
    SyllabusStatus.REVISION.value: "warning",
    SyllabusStatus.REJECTED.value: "warning",
    SyllabusStatus.APPROVED.value: "muted",
    SyllabusStatus.ARCHIVED.value: "muted",
}

#: Auditoriya saatı növünün adı — `week.hours_mismatch` mesajına yerləşdirilir.
HOUR_KIND_LABELS = {
    "lecture": pgettext_lazy(_CTX, "Mühazirə"),
    "seminar": pgettext_lazy(_CTX, "Seminar"),
    "lab": pgettext_lazy(_CTX, "Laboratoriya"),
}

#: ``completion.Issue.code`` → şablon mətni (``%(ad)s`` yer tutucuları ilə).
ISSUE_MESSAGES = {
    "info.teacher_missing": pgettext_lazy(_CTX, "Dərsi aparan müəllim göstərilməyib"),
    "info.office_hours_missing": pgettext_lazy(_CTX, "Məsləhət saatı doldurulmayıb"),
    "desc.description_too_short": pgettext_lazy(
        _CTX, "Fənnin təsviri ən azı %(min)s simvol olmalıdır (hazırda %(have)s)"
    ),
    "desc.goal_too_short": pgettext_lazy(_CTX, "Fənnin məqsədi ən azı %(min)s simvol olmalıdır (hazırda %(have)s)"),
    "out.too_few": pgettext_lazy(_CTX, "Ən azı %(min)s təlim nəticəsi tələb olunur (hazırda %(have)s)"),
    "week.too_few_topics": pgettext_lazy(_CTX, "Ən azı %(min)s həftənin mövzusu yazılmalıdır (hazırda %(have)s)"),
    "week.hours_mismatch": pgettext_lazy(
        _CTX, "%(kind)s saatı tədris planındakı %(expected)s saatla uyğun gəlmir (hazırda %(have)s)"
    ),
    "week.hours_without_topic": pgettext_lazy(_CTX, "%(count)s həftədə saat yazılıb, mövzu boşdur"),
    "week.topic_without_hours": pgettext_lazy(_CTX, "%(count)s mövzuya heç bir dərs növü üzrə saat verilməyib"),
    "assess.split_mismatch": pgettext_lazy(
        _CTX,
        "Sərbəst bölünən %(need)s bal tam paylanmayıb (hazırda %(have)s) — cəm 100 olmalıdır",
    ),
    "assess.negative_weight": pgettext_lazy(_CTX, "Qiymətləndirmə çəkisi mənfi ola bilməz"),
    "method.too_few": pgettext_lazy(_CTX, "Ən azı %(min)s tədris metodu seçilməlidir (hazırda %(have)s)"),
    "self.option_not_allowed": pgettext_lazy(_CTX, "Sərbəst iş strukturu seçilməyib"),
    "self.topic_count_mismatch": pgettext_lazy(
        _CTX, "Sərbəst iş mövzularının sayı seçilmiş struktura uyğun deyil (%(have)s / %(need)s)"
    ),
    "lit.primary_too_few": pgettext_lazy(_CTX, "Əsas ədəbiyyatda ən azı %(min)s mənbə olmalıdır (hazırda %(have)s)"),
    "lit.additional_too_few": pgettext_lazy(
        _CTX, "Əlavə ədəbiyyatda ən azı %(min)s mənbə olmalıdır (hazırda %(have)s)"
    ),
}

#: ``TransitionDenied.code`` → istifadəçiyə göstərilən mətn (API cavabları).
TRANSITION_MESSAGES = {
    "transition.unknown": pgettext_lazy(_CTX, "Bu əməliyyat tanınmır."),
    "transition.invalid_source": pgettext_lazy(_CTX, "Sillabusun cari statusunda bu əməliyyat mümkün deyil."),
    "transition.permission_denied": pgettext_lazy(_CTX, "Bu əməliyyat üçün icazəniz yoxdur."),
    "transition.out_of_scope": pgettext_lazy(_CTX, "Bu sillabus sizin struktur əhatənizdə deyil."),
    "transition.author_only": pgettext_lazy(_CTX, "Sillabusu yalnız onun müəllimi redaktə edə bilər."),
    # Müəllif öz sillabusuna qərar vermir — kafedra müdiri istisnadır (sahib 2026-12-19, QA H/B9: müdir öz
    # sillabusunu özü təsdiqləyir, dekana/rektora eskalasiya YOXDUR).
    "transition.author_forbidden": pgettext_lazy(
        _CTX, "Öz sillabusunuz üzrə qərar verə bilməzsiniz — qərarı kafedra müdiri verir."
    ),
    "transition.reason_required": pgettext_lazy(_CTX, "Səbəb göstərilməlidir."),
    "transition.incomplete": pgettext_lazy(_CTX, "Bütün məcburi tələblər ödənilməyib — çatışmayan bəndlərə baxın."),
    "version.approved_locked": pgettext_lazy(
        _CTX, "Bu versiya təsdiqlənib və dəyişdirilə bilmir — yeni versiya yaradın."
    ),
    "version.locked": pgettext_lazy(_CTX, "Versiya kilidlidir — redaktə bağlıdır."),
    "approved_edit.incomplete": pgettext_lazy(
        _CTX,
        "Təsdiqlənmiş sillabusda bu bölmə tələblərə uyğun qalmalıdır — dəyişiklik saxlanılmadı. Bölməni tam doldurun.",
    ),
    "version.open_version_exists": pgettext_lazy(_CTX, "Bu sillabusda artıq açıq versiya var: %(version)s"),
    # P2-20 — köçürmə mövcud dosyeyə yazır; iş gedirsə və ya təsdiqlənibsə rədd olunur.
    "copy.target_has_open_version": pgettext_lazy(
        _CTX, "Bu fənn/dövr üçün dosyedə açıq qaralama var (%(version)s) — köçürmək əvəzinə onu redaktə edin."
    ),
    "copy.target_approved": pgettext_lazy(
        _CTX, "Bu fənn/dövr üçün təsdiqlənmiş sillabus var — üstünə köçürmək olmaz, yeni versiya açın."
    ),
    "version.source_lineage_invalid": pgettext_lazy(
        _CTX, "Mənbə versiyalarının əlaqəsi etibarsızdır. Məzmun dəyişdirilmədi; RİM-ə müraciət edin."
    ),
    "version.source_lineage_busy": pgettext_lazy(
        _CTX, "Bu təşkilatda başqa sillabus kopyalanır. Bir qədər sonra yenidən cəhd edin."
    ),
    "version.base_missing": pgettext_lazy(_CTX, "Mənbə versiya tapılmadı."),
    "version.kind_unknown": pgettext_lazy(_CTX, "Versiya növü tanınmır."),
    "section.unknown": pgettext_lazy(_CTX, "Bölmə tanınmır."),
    "section.invalid_shape": pgettext_lazy(_CTX, "Bölmə məzmununun formatı düzgün deyil (%(field)s)."),
    "section.too_long": pgettext_lazy(_CTX, "Məzmun həddindən böyükdür — ən çox %(max)s (%(field)s)."),
    "syllabus.exists": pgettext_lazy(_CTX, "Bu açılış üçün sillabus artıq mövcuddur — siyahıdan açın."),
    "section.conflict": pgettext_lazy(_CTX, "Bu bölmə başqa sessiyada dəyişdirilib — dəyişikliklər göndərilmədi."),
    "self.option_not_allowed": pgettext_lazy(_CTX, "Seçilmiş sərbəst iş strukturu universitet siyasətinə uyğun deyil."),
    "assess.split_mismatch": pgettext_lazy(
        _CTX,
        "Qiymətləndirmə bölgüsü siyasətə uyğun deyil: sərbəst bölünən %(need)s bal tam paylanmalıdır.",
    ),
    "version.structural_change_requires_major": pgettext_lazy(
        _CTX,
        "Mövzu, çəki və ya struktur dəyişdiyi üçün versiya avtomatik BÖYÜK versiyaya qaldırıldı — "
        "dəyişiklik növbəti semestrdən qüvvəyə minir.",
    ),
    "import.status_not_allowed": pgettext_lazy(_CTX, "Bu status köçürmə borusu üçün icazəli deyil."),
    # Təkrar istifadə (2026-10-08) — `apps/syllabus/services/reuse_rules.py` kodları.
    "reuse.not_own_source": pgettext_lazy(
        _CTX, "Bağlamaq yalnız öz sillabusunuza mümkündür — başqasının sillabusunu kopyalaya bilərsiniz."
    ),
    "reuse.source_not_approved": pgettext_lazy(
        _CTX, "Mənbə sillabus hələ təsdiqlənməyib — bağlamaq təsdiqdən sonra mümkündür, indi kopyalaya bilərsiniz."
    ),
    "reuse.source_not_human_approved": pgettext_lazy(
        _CTX, "Mənbənin təsdiqi kafedra qərarı deyil (köçürmə və ya bağlama) — yalnız kopyalamaq olar."
    ),
    "reuse.hours_unknown": pgettext_lazy(
        _CTX, "Bu qrupun saat bölgüsü məlum deyil — bağlamaq üçün saatlar eyni olmalıdır."
    ),
    "reuse.hours_differ": pgettext_lazy(_CTX, "Saatlar fərqlidir — kopyalayıb həftəlik planı uyğunlaşdırın."),
    "reuse.chair_differs": pgettext_lazy(
        _CTX, "Sillabuslar fərqli kafedraların təsdiqinə düşür — kopyalayıb ayrıca təsdiqə göndərin."
    ),
    "reuse.target_locked": pgettext_lazy(
        _CTX, "Bu qrupun sillabusu artıq göndərilib və ya təsdiqlənib — üstünə yazmaq olmaz."
    ),
    "reuse.target_linked": pgettext_lazy(_CTX, "Bu qrupun sillabusu artıq bağlıdır."),
    "reuse.not_sibling": pgettext_lazy(_CTX, "Mənbə eyni fənnin eyni semestrinə aid deyil."),
    "reuse.not_previous": pgettext_lazy(_CTX, "Mənbə bu fənnin başqa semestrinə aid deyil."),
    "reuse.copy_out_of_scope": pgettext_lazy(_CTX, "Bu sillabusu kopyalamaq üçün icazəniz yoxdur."),
    "reuse.not_linked": pgettext_lazy(_CTX, "Bu sillabus heç bir sillabusa bağlı deyil."),
    "reuse.up_to_date": pgettext_lazy(_CTX, "Bağlı sillabus artıq mənbənin son təsdiqlənmiş versiyasındadır."),
    "reuse.linked_unlink_first": pgettext_lazy(
        _CTX, "Bu sillabus başqa qrupun sillabusuna bağlıdır — dəyişiklik üçün əvvəlcə «Ayır» düyməsini basın."
    ),
    # Sahib 2026-10-27: keçmiş tədris illərinin sillabusu müəllimə mənbə deyil.
    "reuse.source_old_year": pgettext_lazy(
        _CTX, "Keçmiş tədris illərinin sillabusu mənbə kimi istifadə olunmur — cari ilin sillabusunu seçin."
    ),
    # Bir sillabus — bir neçə jurnal (sahib 2026-10-27) — `apps/syllabus/services/sharing.py` kodları.
    "share.target_has_own": pgettext_lazy(
        _CTX, "Bu qrupun öz sillabusu var — eyni sillabusu yalnız sillabusu olmayan qrupda istifadə etmək olar."
    ),
    "share.target_taken": pgettext_lazy(_CTX, "Bu qrup artıq başqa sillabusu istifadə edir."),
    "share.already": pgettext_lazy(_CTX, "Bu qrup artıq bu sillabusu istifadə edir."),
    "share.not_shared": pgettext_lazy(_CTX, "Bu qrup bu sillabusu istifadə etmir."),
}

#: Sahib 2026-11-25: paylaşımda ``reuse.hours_differ`` (əyani ↔ qiyabi saat fərqi) — «bağla» mətnindən ayrıca, aydın
#: tövsiyə ilə.  Kod eynidir; mətni ``share_context.share_text`` seçir.
SHARE_HOURS_DIFFER = pgettext_lazy(
    _CTX,
    "Bu qrupun dərs saatı sillabusun saatından fərqlidir (məsələn, əyani və qiyabi qrup) — eyni sillabus hər iki "
    "jurnalda istifadə oluna bilməz. «Kopyala və uyğunlaşdır» ilə bu qrup üçün ayrıca sillabus yaradın.",
)

_FALLBACK = pgettext_lazy(_CTX, "Əməliyyat yerinə yetirilmədi.")


def issue_text(issue: dict) -> str:
    """``{"section","code","params"}`` → oxunaqlı AZ mətni."""
    template = ISSUE_MESSAGES.get(issue.get("code"))
    if template is None:
        return issue.get("code", "")
    params = dict(issue.get("params") or {})
    if "kind" in params:
        params["kind"] = HOUR_KIND_LABELS.get(params["kind"], params["kind"])
    try:
        return str(template) % params
    except (KeyError, TypeError, ValueError):
        return str(template)


def transition_text(code: str, params: dict | None = None) -> str:
    """``TransitionDenied.code`` → oxunaqlı AZ mətni."""
    template = TRANSITION_MESSAGES.get(code, _FALLBACK)
    try:
        return str(template) % dict(params or {})
    except (KeyError, TypeError, ValueError):
        return str(template)


__all__ = [
    "HOUR_KIND_LABELS",
    "ISSUE_MESSAGES",
    "NEXT_STEP_TONES",
    "SHARE_HOURS_DIFFER",
    "STATUS_TONES",
    "TRANSITION_MESSAGES",
    "issue_text",
    "transition_text",
]

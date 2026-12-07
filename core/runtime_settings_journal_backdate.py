"""«Müəllimlər müəyyən tarixdən bu günə keçmiş tarixli dərs əlavə edə bilər» — «Sistem tənzimləmələri» açarları.

Sahib 2026-11-04: «sistem tənzimləməsində olmalıdır ki, müəllimlər sentyabrın 15-dən indiyə dərs əlavə edə bilsin;
hələlik bunu sistem idarəetməsindən idarə edim.»

Sahib 2026-12-08: «bir hissədə olsun — neçə gün əvvələ dərs əlavə edə bilər, onun qaydasını qoymaq da mümkün
olsun». Keçmiş tarixli dərsin BÜTÜN qaydaları «Sistem tənzimləmələri»ndə AYRICA qrupdadır — «Jurnal: keçmiş tarixə
dərs əlavə etmə» (``journal_backdate``, «Elektron jurnal»ın ardınca), bu sırada: ``journal.late_entry_days`` (adi
«N gün geriyə» həddi; əvvəl ``core/runtime_settings.py``-də «journal» qrupunda idi), aşağıdakı iki açar və
``journal.backdated_edit_minutes``. Açar adları DƏYİŞMƏYİB (kod və DB trigger-i onları oxuyur) — yalnız forma qrupu.

İki açar:

* ``journal.backdate_since_enabled`` — bayraq, DEFOLT SÖNÜLÜ (``settings.JOURNAL_BACKDATE_SINCE_ENABLED``);
* ``journal.backdate_since`` — başlanğıc tarixi, defolt 2026-09-15 (``settings.JOURNAL_BACKDATE_SINCE``);
  ISO mətni kimi saxlanır — ``kind="date"`` (``runtime_settings.coerce`` →
  :func:`core.runtime_settings_journal_late.coerce_date`).

Yandırılanda müəllimin YAZMA PƏNCƏRƏSİNİN alt həddi bu tarixə enir (əgər bu tarix adi «N gün geriyə» həddindən
köhnədirsə): həmin tarixdən bu günədək dərs açmaq və o dərslərin boş xanalarına q/b, i/e, bal yazmaq olur.
Gələcək tarix, dövr / semestr / intensiv kurs sərhədləri, xana kilidi və bağlı jurnal qaydası dəyişmir. Tətbiq
nöqtəsi YALNIZ ``apps.registrar.journal_edit_windows.earliest_entry_date``; oxu nöqtəsi YALNIZ
:func:`backdate_since`.

Sahib 2026-12-08: «Müəllim əvvəlki tarixə dərs yazarsa … əlavə edibsə, bizim müəyyən vaxtımız var idi — o vaxt
ərzində istədiyini edə bilər, sonra isə olmaz … Sistem tənzimləmələrindən bunu idarə etmək olsun.» Üçüncü açar:

* ``journal.backdated_edit_minutes`` — keçmiş tarixə (dərs günündən sonrakı gün) əlavə olunmuş dərsdə i/e və «—»
  (boş xanaya yazı da) dərsin açılışından bu qədər dəqiqə dəyişir, sonra kilidlənir — 24 saatın yerinə (defolt 120 =
  dərs sətrinin düzəliş müddəti ilə eyni; 0 — 24 saat qalır). q/b və bal öz müddətindədir (sahib 2026-12-08: «q/b
  dəyişmə müddəti, bal dəyişmə müddəti qorunsun»). Oxu nöqtəsi YALNIZ :func:`backdated_edit_minutes`
  (``apps.registrar.journal_edit_windows.backdated_edit_window``).

``Spec`` sinfi IMPORT EDİLMİR (dövri import olmasın) — ``runtime_settings`` onu :func:`register`-ə ötürür.
"""

from __future__ import annotations

import datetime as _dt

from django.conf import settings
from django.utils.translation import pgettext_lazy

from core.runtime_settings_journal_late import parse_date

_CTX = "core.runtime_settings"

GROUP_CODE = "journal_backdate"
GROUP_LABEL = pgettext_lazy(_CTX, "Jurnal: keçmiş tarixə dərs əlavə etmə")
#: Qrup «Sistem tənzimləmələri»ndə bu qrupun DƏRHAL ardınca göstərilir.
_AFTER_GROUP = "journal"
KEY_LATE_ENTRY_DAYS = "journal.late_entry_days"
DEFAULT_LATE_ENTRY_DAYS = 7  # sahib 2026-10-25: «1 həftəlik aktiv saxlayacağıq»
MAX_LATE_ENTRY_DAYS = 120  # sahib 2026-12-08 — bir semestri (≈ 15–18 həftə) əhatə etsin (əvvəl 30)
KEY_BACKDATE_ENABLED = "journal.backdate_since_enabled"
KEY_BACKDATE_SINCE = "journal.backdate_since"
KEY_BACKDATED_EDIT_MINUTES = "journal.backdated_edit_minutes"
DEFAULT_BACKDATED_EDIT_MINUTES = 120  # sahib 2026-12-08 — dərs sətrinin düzəliş müddəti (2 saat) ilə eyni
MAX_BACKDATED_EDIT_MINUTES = 4320

#: Kod defoltu (sahib 2026-11-04: «sentyabrın 15-dən»). ``settings.JOURNAL_BACKDATE_SINCE`` ilə dəyişə bilər.
DEFAULT_BACKDATE_SINCE = "2026-09-15"


def _default_enabled() -> bool:
    return bool(getattr(settings, "JOURNAL_BACKDATE_SINCE_ENABLED", False))


def _default_since() -> str:
    return str(getattr(settings, "JOURNAL_BACKDATE_SINCE", DEFAULT_BACKDATE_SINCE))


def _default_backdated_minutes() -> int:
    return int(getattr(settings, "JOURNAL_BACKDATED_EDIT_MINUTES", DEFAULT_BACKDATED_EDIT_MINUTES))


def _default_late_days() -> int:
    return int(getattr(settings, "JOURNAL_LATE_ENTRY_DAYS", DEFAULT_LATE_ENTRY_DAYS))


def build_specs(spec_cls) -> tuple:
    return (
        spec_cls(
            KEY_LATE_ENTRY_DAYS, GROUP_CODE, "int", _default_late_days,
            pgettext_lazy(_CTX, "Müəllim neçə gün əvvələ dərs əlavə edə bilər"),
            pgettext_lazy(
                _CTX,
                "Adi qayda (defolt 7 gün): müəllim bu gündən ən çox N gün əvvəlki tarixə dərs əlavə edə və həmin "
                "dərsin boş xanalarına q/b, i/e, bal yaza bilər; daha köhnə tarixə olmaz. Gələcək tarixə dərs "
                "açılmır. 0 — yalnız dərsin öz günü. Aşağıdakı «başlanğıc tarixi» yandırılıbsa və bu həddən köhnədirsə, "
                "alt hədd o tarix olur. RİM rəhbərinin rəsmi düzəliş yolu bu həddə tabe deyil.",
            ),
            pgettext_lazy(_CTX, "gün"), min=0, max=MAX_LATE_ENTRY_DAYS,
        ),
        spec_cls(
            KEY_BACKDATE_ENABLED, GROUP_CODE, "bool", _default_enabled,
            pgettext_lazy(_CTX, "Müəllimlər müəyyən tarixdən bu günə keçmiş tarixli dərs əlavə edə bilər"),
            pgettext_lazy(
                _CTX,
                "Yandırılanda müəllim aşağıdakı başlanğıc tarixindən bu günədək istənilən tarixə dərs əlavə edə və "
                "həmin dərslərin boş xanalarına q/b, i/e və bal yaza bilər — yuxarıdakı «N gün» həddindən köhnə olsa "
                "da (hansı daha köhnədirsə, o işləyir). Gələcək tarixə dərs açılmır; semestr sərhədi və bağlı jurnal "
                "qaydası dəyişmir. Söndürüləndə yalnız yuxarıdakı «N gün» qaydası qalır.",
            ),
        ),
        spec_cls(
            KEY_BACKDATE_SINCE, GROUP_CODE, "date", _default_since,
            pgettext_lazy(_CTX, "Keçmiş tarixli dərsin başlanğıc tarixi"),
            pgettext_lazy(
                _CTX,
                "Yuxarıdakı bayraq yandırılıbsa müəllim bu tarixdən (daxil) bu günədək dərs əlavə edə bilər. "
                "Bayraq söndürülüdürsə bu tarix tətbiq olunmur.",
            ),
        ),
        spec_cls(
            KEY_BACKDATED_EDIT_MINUTES, GROUP_CODE, "int", _default_backdated_minutes,
            pgettext_lazy(_CTX, "Keçmiş tarixə əlavə olunmuş dərsdə i/e və boş xananın düzəliş müddəti"),
            pgettext_lazy(
                _CTX,
                "Yuxarıdakı qaydalarla müəllim keçmiş tarixə (dərs günündən sonra) dərs əlavə edibsə, həmin dərsdə "
                "i/e-ni dəyişə və boş xanalara yaza bilər — dərsi əlavə etdiyi andan bu qədər dəqiqə ərzində (adi "
                "dərsdəki 24 saatın yerinə); sonra i/e və boş xanalar da kilidlənir, düzəliş yalnız RİM vasitəsilə. "
                "q/b və balın öz müddəti dəyişmir (yazıldıqdan 15 dəqiqə). Defolt 120 dəqiqə = 2 saat. 0 — bu qayda "
                "işləmir, adi 24 saat qalır.",
            ),
            pgettext_lazy(_CTX, "dəqiqə"), min=0, max=MAX_BACKDATED_EDIT_MINUTES,
        ),
    )  # fmt: skip


def register(groups: tuple, specs: dict, spec_cls) -> tuple:
    """Açarları ``SPECS``-ə (bu sırada) əlavə edir, «Jurnal: keçmiş tarixə dərs əlavə etmə» qrupunu «Elektron
    jurnal»ın ardına qoyur (sahib 2026-12-08: «bir hissədə olsun»)."""
    for spec in build_specs(spec_cls):
        specs.pop(spec.key, None)  # yer dəyişsə də sıra bu modulun sırası olsun
        specs[spec.key] = spec
    if any(code == GROUP_CODE for code, _label in groups):
        return groups
    codes = [code for code, _label in groups]
    at = codes.index(_AFTER_GROUP) + 1 if _AFTER_GROUP in codes else len(groups)
    return groups[:at] + ((GROUP_CODE, GROUP_LABEL),) + groups[at:]


def backdate_since() -> _dt.date | None:
    """Keçmiş tarixli dərsin başlanğıc tarixi; söndürülüdürsə və ya oxunmursa ``None`` (heç vaxt istisna atmır)."""
    try:
        from core import runtime_settings

        if not runtime_settings.get_bool(KEY_BACKDATE_ENABLED):
            return None
        return parse_date(runtime_settings.get(KEY_BACKDATE_SINCE)) or parse_date(_default_since())
    except Exception:  # noqa: BLE001 — oxunmasa adi yazma pəncərəsi qalır (təhlükəsiz tərəf)
        return None


def backdated_edit_minutes() -> int:
    """Keçmiş tarixə əlavə olunmuş dərsin sərbəst müddəti (dəqiqə, 0…4320); oxunmasa defolt (heç vaxt istisna atmır)."""
    try:
        from core import runtime_settings

        value = int(runtime_settings.get_int(KEY_BACKDATED_EDIT_MINUTES))
    except Exception:  # noqa: BLE001 — oxunmasa defolt (DB trigger-i də defoltu götürür)
        value = DEFAULT_BACKDATED_EDIT_MINUTES
    return min(max(value, 0), MAX_BACKDATED_EDIT_MINUTES)


__all__ = [
    "DEFAULT_BACKDATED_EDIT_MINUTES",
    "DEFAULT_BACKDATE_SINCE",
    "DEFAULT_LATE_ENTRY_DAYS",
    "GROUP_CODE",
    "GROUP_LABEL",
    "KEY_BACKDATE_ENABLED",
    "KEY_BACKDATE_SINCE",
    "KEY_BACKDATED_EDIT_MINUTES",
    "KEY_LATE_ENTRY_DAYS",
    "MAX_BACKDATED_EDIT_MINUTES",
    "MAX_LATE_ENTRY_DAYS",
    "backdate_since",
    "backdated_edit_minutes",
    "build_specs",
    "register",
]

"""``core/runtime_settings.py``-in ayrı modullardakı açar qrupları (o fayl 600-sətir tavanındadır).

Hər modulun ``register(groups, specs, spec_cls)`` funksiyası var; yeni qrup üçün yalnız :data:`_MODULES`-a ad
əlavə olunur — ``runtime_settings.py``-ə sətir əlavə etmək lazım deyil.
"""

from __future__ import annotations

import importlib

_MODULES = (
    "core.runtime_settings_hr_contracts",  # «Əmək müqavilələri» (2026-10-19)
    "core.runtime_settings_site",  # «Açıq səhifələr» (2026-10-20)
    "core.runtime_settings_username",  # «profile» qrupuna istifadəçi adı açarları (2026-10-20)
    "core.runtime_settings_appeals",  # «exam» qrupuna «imtahan sonunda» apellyasiya açarı (2026-10-20)
    "core.runtime_settings_midterm",  # «exam» qrupuna «midterm imtahan mərkəzi vasitəsilə» açarı (2026-10-20)
    "core.runtime_settings_exam_center",  # «exam» qrupuna zal kompüteri yoxlaması + sual sayı açarları (2026-10-21)
    "core.runtime_settings_monitoring",  # «Monitorinq» — in-app söndürmə, yükdə avto-pauza, keş intervalı (2026-10-21)
    "core.runtime_settings_journal_late",  # «journal» qrupuna «Gec yazılıb» başlanğıc tarixi (2026-10-25)
    "core.runtime_settings_rim_activation",  # «login» qrupuna «aktivləşdirəndə RİM-ə bildiriş» açarı (2026-10-23)
    "core.runtime_settings_syllabus",  # «Sillabus» — kafedra təsdiqi tələb olunur/avtomatik təsdiq (2026-10-25)
    "core.runtime_settings_push",  # «Bildirişlər» — telefona push (FCM) açarı (2026-10-25)
    "core.runtime_settings_exam_scores",  # «exam» qrupuna kağız bal 15 dəq / tələbəyə 24 saat açarları (2026-10-25)
    "core.runtime_settings_session",  # «session»/«journal»: brauzer bağlananda çıxış, jurnal bağlanması (2026-10-27)
    "core.runtime_settings_journal_full_edit",  # «journal»: müəllimin keçmiş tarixli tam redaktəsi (2026-10-27)
    "core.runtime_settings_journal_backdate",  # «journal»: müəyyən tarixdən bu günə dərs əlavə etmək (2026-11-04)
    "core.runtime_settings_applications",  # «Müraciətlər» — bir istifadəçinin gündəlik müraciət limiti (2026-11-04)
    "core.runtime_settings_journal_off_schedule",  # «journal»: «cədvəldən kənar» işarəsi açarı (2026-11-14)
    "core.runtime_settings_journal_presence",  # «journal»: i/e xanasının 1 günlük dəyişmə müddəti (2026-11-21)
    "core.runtime_settings_university_scope",  # «academic»: Xarici dillər kafedrası — bütün universitet (2026-11-22)
    "core.runtime_settings_language_business",  # «academic»: işgüzar kommunikasiya — sərbəst iş + midterm 10 (2026-11-22)
    "core.runtime_settings_activity",  # «academic»: fəallıq balında ən azı 2 qiymət (2026-12-02)
    "core.runtime_settings_creative_work",  # «academic»: dizayn fənlərində fərdi yaradıcılıq işi 10 (2026-12-04)
    "core.runtime_settings_passive_autofill",  # «journal»: rəsmi saata qədər passiv dərslərin avto-doldurulması (2026-12-05)
    "core.runtime_settings_at_risk",  # «Risk altında olan tələbələr» — q/b / midterm xəbərdarlığı (2026-12-08)
    "core.runtime_settings_courses",  # «Kurslar» — kurslarda sertifikat verilməsi açarı (2026-12-09)
    "core.runtime_settings_kind_hours_cap",  # «journal»: dərs növü üzrə fənnin saat həddi (2026-12-11)
    "core.runtime_settings_surveys",  # «Sorğular»: nəticələrdə qrupları gizlət — anonimlik (2026-12-11)
    "core.runtime_settings_cabinet_film",  # «Məcburi video təlimat» — müddət, möhlət, rollar (2026-12-21)
    "core.runtime_settings_coding",  # «exam»: praktiki (kod) imtahanlar aç/söndür (2026-12-19)
    "core.runtime_settings_records_correction",  # «exam»: Akademik qeydlərdə «Düzəlt» düyməsi (2026-12-25)
    "core.runtime_settings_labs",  # «Laboratoriya otağı»: kod redaktorunda icra açarı (2026-12-25)
    "core.runtime_settings_shield",  # «login»: təkrar avtomatik bloklarda hesaba xəbərdarlıq (2026-12-22)
    "core.runtime_settings_login_guard",  # «login»: yeni cihaz bildirişi; «outside_totp»: bal rolları (2026-12-22)
    "core.runtime_settings_shield_datacenter",  # «login»: data mərkəzi IP-si ilk şübhəli hadisədə blok (2026-12-22)
)


def register(groups: tuple, specs: dict, spec_cls) -> tuple:
    for name in _MODULES:
        groups = importlib.import_module(name).register(groups, specs, spec_cls)
    return groups


__all__ = ["register"]

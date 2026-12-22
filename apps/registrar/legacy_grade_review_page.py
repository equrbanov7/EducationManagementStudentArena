"""«Köçürülmüş nəticələrin dəqiqləşdirilməsi» SƏHİFƏSİNİN iki görünüşü (sahib 2026-12-22).

İKİ GÖRÜNÜŞ
-----------
* **Əsas iş siyahısı** (``main``, defolt) — YALNIZ cari qeydiyyata bağlı faktlar
  (``enrollment`` doludur). Bunlar indiki tələbənin balına təsir edə bilən
  sətirlərdir; baxış işi burada görülür.
* **Arayış üçün** (``reference``) — qeydiyyata bağlanmamış faktlar (köhnə sətrin
  sahibi tapılmayıb və ya tarixi qrupu uyğun gəlmir). Heç bir cari tələbənin balına
  təsir etmirlər; yalnız arayış üçün göstərilir.

Prod analizi (2026-12-22): növbədəki 23 299 sətrin 19 911-i bağlanmamış idi və
əsl iş siyahısını basdırırdı.

GİZLƏDİLƏN STATUS
-----------------
``discarded_source`` («Silinmiş köhnə jurnal») sətirləri səhifənin HEÇ BİR
görünüşündə, sayğacında, çipində göstərilmir (sahib 2026-12-22). Fakt bazadan
SİLİNMİR — sübut qatı append-only qalır; yalnız səhifənin növbəsindən çıxır.

⚠️ Görünüş YALNIZ ``filters["view"]`` verildikdə tətbiq olunur. Səhifə (API) onu
həmişə verir; servis çağıranları (avtomatik təsdiq əmri, testlər) görünüşsüz
çağıranda növbə əvvəlki kimi BÜTÜN faktlar üzərində qurulur.
"""

from __future__ import annotations

from .models import LegacyGradeMappingStatus

VIEW_MAIN = "main"
VIEW_REFERENCE = "reference"
VIEWS = (VIEW_MAIN, VIEW_REFERENCE)

#: Səhifədə heç yerdə göstərilməyən uyğunlaşdırma statusları.
HIDDEN_MAPPING_STATUSES = (LegacyGradeMappingStatus.DISCARDED_SOURCE,)


def normalize_view(value) -> str:
    """Tanınmayan / boş dəyər → əsas siyahı (fail-safe: arayış sətirləri iş siyahısına qarışmır)."""
    value = str(value or "").strip()
    return value if value in VIEWS else VIEW_MAIN


def scope_to_view(queryset, view):
    """Görünüş süzgəci; ``view`` boşdursa queryset DƏYİŞMİR (servis çağıranları üçün)."""
    view = str(view or "").strip()
    if view not in VIEWS:
        return queryset
    queryset = queryset.exclude(mapping_status__in=HIDDEN_MAPPING_STATUSES)
    return queryset.filter(enrollment__isnull=(view == VIEW_REFERENCE))


def page_specs(specs, view):
    """Səhifədə göstərilən kateqoriyalar — gizlədilən statusun çipi yoxdur."""
    if str(view or "").strip() not in VIEWS:
        return tuple(specs)
    hidden = {str(status.value) for status in HIDDEN_MAPPING_STATUSES}
    return tuple(spec for spec in specs if spec.code not in hidden)


__all__ = [
    "HIDDEN_MAPPING_STATUSES",
    "VIEWS",
    "VIEW_MAIN",
    "VIEW_REFERENCE",
    "normalize_view",
    "page_specs",
    "scope_to_view",
]

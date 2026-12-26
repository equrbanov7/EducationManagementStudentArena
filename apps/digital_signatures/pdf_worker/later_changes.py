"""İmzadan SONRA fayla nə əlavə oluna bilər: yalnız görünməyən yeni imzalar.

Kitabxananın standart qaydası bundan yumşaqdır — forma sahəsinin doldurulmasına və görünən imzaya icazə verir. Belə
«imza» isə səhifənin üstünə istənilən şəkil və ya mətn çəkə bilir: özünün etibarlı sertifikatı olan işçi başqasının
imzaladığı sənədi oxucunun gözündə dəyişdirə bilərdi. Ona görə sonrakı imzanın sahəsi ağ siyahı ilə yoxlanılır:
sahəsi sıfır olmalıdır, öz görüntüsü (``/AP``) və hərəkəti (``/A``, ``/AA``) ola bilməz.
"""

from __future__ import annotations

from pyhanko.pdf_utils import generic
from pyhanko.sign.diff_analysis import (
    CatalogModificationRule,
    DocInfoRule,
    DSSCompareRule,
    FormUpdatingRule,
    MetadataUpdateRule,
    ModificationLevel,
    ObjectStreamRule,
    SigFieldCreationRule,
    SigFieldModificationRule,
    StandardDiffPolicy,
    SuspiciousModification,
    XrefStreamRule,
)

_FIELD_KEYS = frozenset({"/Type", "/Subtype", "/FT", "/T", "/V", "/F", "/Ff", "/P", "/Rect"})


def _has_no_area(field) -> bool:
    """``/Rect`` yoxdur və ya açıq-aydın sıfır sahəlidir. Oxunmayan dəyər «görünməyən» SAYILMIR."""
    if "/Rect" not in field:
        return True
    rect = field["/Rect"]
    if not isinstance(rect, generic.ArrayObject) or len(rect) != 4:
        return False
    try:
        x1, y1, x2, y2 = (float(rect[index]) for index in range(4))
    except (TypeError, ValueError):
        return False
    return x1 == x2 and y1 == y2


def _require_plain(name, field):
    if not isinstance(field, generic.DictionaryObject) or not set(field.keys()) <= _FIELD_KEYS:
        raise SuspiciousModification(f"Later signature field {name} carries unexpected entries.")
    if not _has_no_area(field):
        raise SuspiciousModification(f"Later signature field {name} is visible.")


class _InvisibleSignatureCreation(SigFieldCreationRule):
    def apply(self, context):
        for name, spec in context.field_specs.items():
            if spec.old_field_ref is None and spec.new_field_ref is not None:
                _require_plain(name, spec.new_field_ref.get_object())
        yield from super().apply(context)


class _InvisibleSignatureFilling(SigFieldModificationRule):
    """Əvvəldən mövcud boş imza sahəsi də yalnız görünməyən halda doldurula bilər."""

    def check_form_field(self, fq_name, spec, context):
        old, new = spec.old_field, spec.new_field
        if spec.field_type == "/Sig" and old is not None and new is not None and "/V" in new and "/V" not in old:
            _require_plain(fq_name, new)
        yield from super().check_form_field(fq_name, spec, context)


LATER_SIGNATURES_ONLY = StandardDiffPolicy(
    global_rules=[
        CatalogModificationRule(),
        DocInfoRule().as_qualified(ModificationLevel.LTA_UPDATES),
        XrefStreamRule().as_qualified(ModificationLevel.LTA_UPDATES),
        ObjectStreamRule().as_qualified(ModificationLevel.LTA_UPDATES),
        DSSCompareRule().as_qualified(ModificationLevel.LTA_UPDATES),
        MetadataUpdateRule().as_qualified(ModificationLevel.LTA_UPDATES),
    ],
    # Formanın qalan açarları (`/DA`, `/DR`, `/NeedAppearances`) mövcud sahələrin görünüşünü dəyişir — toxunulmazdır.
    form_rule=FormUpdatingRule(
        field_rules=[_InvisibleSignatureCreation(), _InvisibleSignatureFilling()],
        ignored_acroform_keys=frozenset({"/Fields"}),
    ),
)

__all__ = ["LATER_SIGNATURES_ONLY"]

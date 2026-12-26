"""«Elektron imza mərkəzi» icazələri — ``esign.*`` (2026-12-26).

* ``esign.issue`` — şəxsi imza müraciətində şəxsiyyəti üzbəüz yoxlamaq;
* ``esign.approve`` — vəzifəni təsdiqləyib sertifikatı buraxmaq (şəxsiyyəti yoxlayan ŞƏXS olmamalıdır);
* ``esign.revoke`` — sertifikatı ləğv etmək.

Heç bir rola açıq verilmir (məsul şəxsləri sahib hələ təyin etməyib): yalnız ``*`` daşıyanlarda və rol
redaktorundan verilənlərdə olur. Birləşmə ``permissions_role_audit``-dən gedir (``permissions.py`` 600 sətir
sərhədindədir).
"""

from django.utils.translation import pgettext_lazy

_PERM_CTX = "organizations.permission.label"

ESIGN_PERMISSION_LABELS = {
    "esign.issue": pgettext_lazy(_PERM_CTX, "Elektron imza: müraciət edənin şəxsiyyətini yoxlamaq"),
    "esign.approve": pgettext_lazy(_PERM_CTX, "Elektron imza: vəzifəni təsdiqləyib sertifikat vermək"),
    "esign.revoke": pgettext_lazy(_PERM_CTX, "Elektron imza: sertifikatı ləğv etmək"),
}


def merge_esign_permissions(categories: dict, category_labels: dict, permission_labels: dict) -> None:
    """Kataloqu YERİNDƏ genişləndirir (idempotent)."""
    bucket = categories.setdefault("esign", [])
    bucket.extend(key for key in ESIGN_PERMISSION_LABELS if key not in bucket)
    category_labels["esign"] = "Elektron imza mərkəzi"
    permission_labels.update(ESIGN_PERMISSION_LABELS)


__all__ = ["ESIGN_PERMISSION_LABELS", "merge_esign_permissions"]

"""Sənəd növləri kataloqu — ilkin dəst və aktiv növlər."""

from __future__ import annotations

from ..constants import Direction

#: (kod, ad, istiqamət, nömrə prefiksi, imza tələb olunur)
DEFAULT_KINDS = (
    ("xidmeti-yazi", "Xidməti yazı", Direction.INTERNAL.value, "XY", True),
    ("teqdimat", "Təqdimat", Direction.INTERNAL.value, "TQ", True),
    ("erize", "Ərizə", Direction.INTERNAL.value, "ER", True),
    ("emr-layihesi", "Əmr layihəsi", Direction.INTERNAL.value, "EM", True),
    ("daxil-olan-mektub", "Daxil olan məktub", Direction.INCOMING.value, "DM", False),
    ("cixan-mektub", "Çıxan məktub", Direction.OUTGOING.value, "CM", True),
    ("arayis", "Arayış", Direction.INTERNAL.value, "AR", True),
)


def seed_document_kinds(organization, *, model=None) -> int:
    """Çatmayan standart növləri əlavə edir; mövcud (redaktə olunmuş) sətrə toxunmur. Yaradılan sayı qaytarır.

    ``model`` — miqrasiya tarixi modeli ötürür.
    """
    if model is None:
        from ..models import DocumentKind as model  # noqa: N813
    created_count = 0
    for order, (code, name, direction, prefix, signed) in enumerate(DEFAULT_KINDS, start=1):
        _row, created = model.objects.get_or_create(
            organization=organization,
            code=code,
            defaults={
                "name": name,
                "direction": direction,
                "number_prefix": prefix,
                "requires_signature": signed,
                "order": order * 10,
            },
        )
        created_count += int(created)
    return created_count


def active_kinds(organization):
    """Aktiv növlər. Miqrasiyadan sonra yaranmış təşkilatın kataloqu ilk müraciətdə doldurulur."""
    from ..models import DocumentKind

    rows = DocumentKind.objects.filter(organization=organization)
    if not rows.exists():
        seed_document_kinds(organization)
    return rows.filter(is_active=True)


__all__ = ["DEFAULT_KINDS", "active_kinds", "seed_document_kinds"]

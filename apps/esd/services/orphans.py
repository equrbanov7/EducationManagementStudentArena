"""Anbarda heç bir sətrin istinad etmədiyi fayllar (yarımçıq qalmış yükləmələr)."""

from __future__ import annotations

import datetime
from dataclasses import dataclass

from django.core.files.storage import default_storage
from django.utils import timezone

from ..models import DocumentAttachment, DocumentVersion, SignedCopy
from .vault import STORAGE_PREFIX

#: Yeni fayl hələ bitməmiş yükləmənin ola bilər — ona toxunulmur.
MIN_AGE = datetime.timedelta(days=1)


@dataclass(frozen=True)
class Orphan:
    name: str
    size: int
    modified: datetime.datetime


def _walk(folder):
    try:
        folders, files = default_storage.listdir(folder)
    except FileNotFoundError:
        return
    for name in sorted(files):
        yield f"{folder}/{name}"
    for name in sorted(folders):
        yield from _walk(f"{folder}/{name}")


def _models():
    """Anbara istinad edən bütün cədvəllər — yeni model bura əlavə olunmasa, onun faylları istinadsız görünər."""
    return DocumentVersion, DocumentAttachment, SignedCopy


def any_reference() -> bool:
    """Bazada ən azı bir fayl sətri görünürmü (``False`` — ya sistem boşdur, ya da sətirlər bizdən gizlidir)."""
    return any(model.objects.exists() for model in _models())


def is_referenced(name: str) -> bool:
    return any(model.objects.filter(storage_name=name).exists() for model in _models())


def find_orphans(*, min_age: datetime.timedelta = MIN_AGE) -> list[Orphan]:
    """Çağıran RLS-i bütün təşkilatlar üçün açmalıdır, yoxsa başqa təşkilatın faylı istinadsız görünər."""
    limit = timezone.now() - max(min_age, MIN_AGE)
    names = [name for name in _walk(STORAGE_PREFIX.rstrip("/")) if name.endswith(".bin")]
    known = set()
    for model in _models():
        known.update(model.objects.values_list("storage_name", flat=True))
    found = []
    for name in names:
        if name in known:
            continue
        modified = default_storage.get_modified_time(name)
        if modified < limit:
            found.append(Orphan(name, default_storage.size(name), modified))
    return found


def delete_orphan(orphan: Orphan) -> bool:
    """Silməzdən əvvəl istinadı bir də yoxlayır."""
    if is_referenced(orphan.name):
        return False
    default_storage.delete(orphan.name)
    return True


__all__ = ["MIN_AGE", "Orphan", "any_reference", "delete_orphan", "find_orphans", "is_referenced"]

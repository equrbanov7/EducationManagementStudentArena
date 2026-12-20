"""Bir faylda bir neçə kafedranın dərs yükü — oxu və kafedra adının tanınması (DB-siz) (sahib 2026-12-20).

Kafedra iki yolla verilir: «Kafedra» sütunu (boş xana — yuxarıdakı davam edir) və ya hər kafedra ayrıca vərəqdə
(vərəqin adı = kafedranın adı). Sətirlərin özü tək kafedralı şablonla EYNİ qaydada oxunur
(:func:`.load_upload_parsing.parse_rows`).
"""

from __future__ import annotations

import difflib
import io
import re

from .load_upload_parsing import CHAIRS_TITLE, HELP_TITLE, MAX_BYTES, MAX_ROWS, LoadFileError, parse_rows
from .task_workbook_parsing import slug_name

MAX_BULK_ROWS = 10_000
_SIMILAR = 0.9
_SHEET_NAME_LIMIT = 31  # Excel vərəq adını 31 simvolda kəsir


def chair_key(name: str) -> str:
    """«Ekologiya kafedrası» = «EKOLOGİYA» = «Ekologiya kafedrasi»."""
    return re.sub(r"kafedra(si|nin|sinin)?$", "", slug_name(name))


def matches_chair(text: str, chair_name: str) -> bool:
    return match_chair(text, {chair_name: chair_name}) is not None


def match_chair(text: str, chairs: dict):
    """``{ad: obyekt}`` içində kafedra: dəqiq → kəsilmiş vərəq adı → yazı səhvi (yeganə oxşar). Tapılmasa ``None``."""
    wanted = chair_key(text)
    if not wanted:
        return None
    keys: dict = {}
    for name, value in chairs.items():
        keys.setdefault(chair_key(name), []).append(value)
    if wanted in keys:
        return keys[wanted][0] if len(keys[wanted]) == 1 else None
    if len(str(text).strip()) == _SHEET_NAME_LIMIT:
        cut = slug_name(text)
        found = [value for name, value in chairs.items() if slug_name(name).startswith(cut)]
        if len(found) == 1:
            return found[0]
    similar = [values for key, values in keys.items() if difflib.SequenceMatcher(None, wanted, key).ratio() >= _SIMILAR]
    return similar[0][0] if len(similar) == 1 and len(similar[0]) == 1 else None


def parse_bulk_upload(upload) -> tuple[list, list]:
    """Toplu Excel → (yazılar, ötürülənlər); hər ikisi ``sheet`` və kafedra mətni ilə: ``[(vərəq, yazı), …]``."""
    from openpyxl import load_workbook

    name = (getattr(upload, "name", "") or "").lower()
    if (getattr(upload, "size", 0) or 0) > MAX_BYTES:
        raise LoadFileError("file_too_large", "Fayl 10 MB-dan böyükdür.")
    if not name.endswith((".xlsx", ".xlsm")):
        raise LoadFileError(
            "file_type", "Bir neçə kafedra yalnız Excel (.xlsx) ilə yüklənir. Forma 1 (Word) üçün kafedranı seçin."
        )
    try:
        book = load_workbook(io.BytesIO(upload.read()), read_only=True, data_only=True)
        ignored = {slug_name(HELP_TITLE), slug_name(CHAIRS_TITLE)}
        sheets = [
            (sheet.title, list(sheet.iter_rows(values_only=True)))
            for sheet in book.worksheets
            if slug_name(sheet.title) not in ignored
        ]
        book.close()
    except Exception as exc:  # noqa: BLE001 — korlanmış / Excel olmayan fayl
        raise LoadFileError("file_unreadable", "Fayl Excel (.xlsx) kimi oxunmadı.") from exc
    sheets = [(title, rows) for title, rows in sheets if any(any(cell for cell in row) for row in rows)]
    if not sheets:
        raise LoadFileError("no_rows", "Faylda dolu vərəq yoxdur.")
    if sum(len(rows) for _title, rows in sheets) > MAX_BULK_ROWS:
        raise LoadFileError("too_many_rows", f"Faylda {MAX_BULK_ROWS}-dən çox sətir var — iki fayla bölün.")
    entries, skipped = [], []
    for title, rows in sheets:
        has_column = any(slug_name(cell).startswith("kafedra") for row in rows[:10] for cell in row)
        try:
            found, missed = parse_rows(rows, default_chair="" if has_column else title)
        except LoadFileError as exc:
            raise LoadFileError(exc.code, f"«{title}» vərəqi: {exc.message}", line=exc.line) from exc
        entries += [(title, entry) for entry in found]
        skipped += [(title, item) for item in missed]
    return entries, skipped


def split_by_chair(entries: list, skipped: list, chairs: dict) -> tuple[list, list]:
    """Yazıları kafedralara ayırır → (``[{"chair", "entries", "skipped"}]``, kafedrası bilinməyən sətirlər)."""
    cache: dict = {}
    buckets: dict = {}
    sheets_of: dict = {}
    orphans: list = []

    def resolve(text):
        if text not in cache:
            cache[text] = match_chair(text, chairs)
        return cache[text]

    def bucket(chair, title):
        seen = sheets_of.setdefault(chair.pk, title)
        if seen != title:
            # Hesabat sətri (sətir nömrəsi, semestr) ilə tanınır — iki vərəqin 5-ci sətri qarışmasın.
            raise LoadFileError(
                "chair_two_sheets",
                f"«{chair.name}» iki vərəqdə yazılıb («{seen}» və «{title}») — sətirlərini bir vərəqə yığın.",
            )
        return buckets.setdefault(chair.pk, {"chair": chair, "entries": [], "skipped": []})

    for title, entry in entries:
        chair = resolve(entry.chair_text)
        if chair is None:
            orphans.append(
                {
                    "sheet": title,
                    "line": entry.line,
                    "subject": entry.subject_text,
                    "chair": entry.chair_text,
                    "reason": "chair_unknown" if entry.chair_text else "chair_missing",
                }
            )
            continue
        bucket(chair, title)["entries"].append(entry)
    for title, item in skipped:
        if item.get("reason") == "technical_header":
            continue
        chair = resolve(item.get("chair", ""))
        if chair is None or chair.pk not in buckets:
            orphans.append({**item, "sheet": title})
        else:
            bucket(chair, title)["skipped"].append(item)
    for item in buckets.values():
        if len(item["entries"]) > MAX_ROWS:
            raise LoadFileError("too_many_rows", f"«{item['chair'].name}» üçün {MAX_ROWS}-dən çox sətir var.")
    return sorted(buckets.values(), key=lambda item: item["chair"].name), orphans


__all__ = ["chair_key", "match_chair", "matches_chair", "parse_bulk_upload", "split_by_chair"]

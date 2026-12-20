"""Bir faylda bir neçə kafedranın dərs yükü — oxu və kafedra adının tanınması (DB-siz) (sahib 2026-12-20).

Kafedra iki yolla verilir: «Kafedra» sütunu (boş xana — yuxarıdakı davam edir) və ya hər kafedra ayrıca vərəqdə
(vərəqin adı = kafedranın adı). Sətirlərin özü tək kafedralı şablonla EYNİ qaydada oxunur
(:func:`.load_upload_parsing.parse_rows`).
"""

from __future__ import annotations

import difflib
import io
import re
import zipfile

from .load_upload_parsing import CHAIRS_TITLE, HELP_TITLE, MAX_BYTES, MAX_ROWS, LoadFileError, parse_rows
from .task_workbook_parsing import slug_name

MAX_BULK_ROWS = 10_000
#: Açılmış kitabın həddi: 10 000 sətirlik şablon ~10 MB-dır; sıxılmış «bomba» openpyxl-ə çatmamış rədd olunur.
MAX_EXPANDED_BYTES = 60 * 1024 * 1024
_MAX_COLUMNS = 64
_SIMILAR = 0.9
_SHEET_NAME_LIMIT = 31  # Excel vərəq adını 31 simvolda kəsir


def chair_key(name: str) -> str:
    """«Ekologiya kafedrası» = «EKOLOGİYA» = «Ekologiya kafedrasi»."""
    return re.sub(r"kafedra(si|nin|sinin)?$", "", slug_name(name))


def _numbers(text) -> list:
    """Adın rəqəmləri («Riyaziyyat-2», «Xarici dillər II») — fərqlidirsə bu, yazı səhvi yox, başqa kafedradır."""
    return re.findall(r"\d+|\b[IVX]+\b", str(text or ""))


def resolve_chair(text: str, chairs) -> tuple:
    """``[(ad, obyekt)]`` içində kafedra → ``(obyekt, "")`` və ya ``(None, səbəb kodu)``.

    Sıra: dəqiq ad → kəsilmiş vərəq adı → yazı səhvi (yeganə oxşar, rəqəmləri eyni). Bir neçə uyğun kafedra varsa
    heç biri SEÇİLMİR (``chair_ambiguous``). Siyahı təşkilatın BÜTÜN kafedralarıdır; icazə sonra yoxlanır."""
    wanted = chair_key(text)
    if not wanted:
        return None, "chair_missing"
    pairs = list(chairs)
    found = [value for name, value in pairs if chair_key(name) == wanted]
    if not found and len(str(text).strip()) == _SHEET_NAME_LIMIT:
        cut = slug_name(text)
        found = [value for name, value in pairs if slug_name(name).startswith(cut)]
    if not found:
        numbers = _numbers(text)
        found = [
            value
            for name, value in pairs
            if _numbers(name) == numbers and difflib.SequenceMatcher(None, wanted, chair_key(name)).ratio() >= _SIMILAR
        ]
    if len(found) == 1:
        return found[0], ""
    return None, "chair_ambiguous" if found else "chair_unknown"


def match_chair(text: str, chairs: dict):
    """``{ad: obyekt}`` içində kafedra; tapılmasa və ya birmənalı deyilsə ``None``."""
    return resolve_chair(text, chairs.items())[0]


def _sheet_rows(sheet) -> list:
    """Vərəqin sətirləri (nömrələr qalır). Sondakı boş formatlı sətirlər atılır; hədd OXUYARKƏN yoxlanır."""
    rows, blank = [], 0
    for row in sheet.iter_rows(values_only=True, max_col=_MAX_COLUMNS):
        if not any(value is not None and str(value).strip() for value in row):
            blank += 1
            continue
        if len(rows) + blank >= MAX_BULK_ROWS:
            raise _too_many_rows()
        rows.extend([()] * blank)
        blank = 0
        rows.append(row)
    return rows


def _too_many_rows() -> LoadFileError:
    return LoadFileError("too_many_rows", f"Faylda {MAX_BULK_ROWS}-dən çox sətir var — iki fayla bölün.")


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
    data = io.BytesIO(upload.read())
    try:
        with zipfile.ZipFile(data) as archive:
            expanded = sum(item.file_size for item in archive.infolist())
        if expanded > MAX_EXPANDED_BYTES:
            raise _too_many_rows()
        book = load_workbook(data, read_only=True, data_only=True)
        ignored = {slug_name(HELP_TITLE), slug_name(CHAIRS_TITLE)}
        sheets = [
            (sheet.title, _sheet_rows(sheet)) for sheet in book.worksheets if slug_name(sheet.title) not in ignored
        ]
        book.close()
    except LoadFileError:
        raise
    except Exception as exc:  # noqa: BLE001 — korlanmış / Excel olmayan fayl
        raise LoadFileError("file_unreadable", "Fayl Excel (.xlsx) kimi oxunmadı.") from exc
    sheets = [(title, rows) for title, rows in sheets if rows]
    if not sheets:
        raise LoadFileError("no_rows", "Faylda dolu vərəq yoxdur.")
    if sum(len(rows) for _title, rows in sheets) > MAX_BULK_ROWS:
        raise _too_many_rows()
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


def split_by_chair(entries: list, skipped: list, chairs: list, *, allowed) -> tuple[list, list]:
    """Yazıları kafedralara ayırır → (``[{"chair", "entries", "skipped"}]``, yazılmayan sətirlər + ``reason``).

    ``chairs`` — təşkilatın bütün kafedraları; ``allowed`` — aktorun yükləyə bildiyi kafedraların ``pk``-ları."""
    pairs = [(chair.name, chair) for chair in chairs]
    cache: dict = {}
    buckets: dict = {}
    sheets_of: dict = {}
    orphans: list = []

    def resolve(text):
        if text not in cache:
            chair, reason = resolve_chair(text, pairs)
            cache[text] = (None, "chair_denied") if chair is not None and chair.pk not in allowed else (chair, reason)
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
        chair, reason = resolve(entry.chair_text)
        if chair is None:
            orphans.append(
                {
                    "sheet": title,
                    "line": entry.line,
                    "subject": entry.subject_text,
                    "chair": entry.chair_text,
                    "reason": reason,
                }
            )
            continue
        bucket(chair, title)["entries"].append(entry)
    for title, item in skipped:
        if item.get("reason") == "technical_header":
            continue
        chair, _reason = resolve(item.get("chair", ""))
        if chair is None or chair.pk not in buckets:
            orphans.append({**item, "sheet": title})
        else:
            bucket(chair, title)["skipped"].append(item)
    for item in buckets.values():
        if len(item["entries"]) > MAX_ROWS:
            raise LoadFileError("too_many_rows", f"«{item['chair'].name}» üçün {MAX_ROWS}-dən çox sətir var.")
    return sorted(buckets.values(), key=lambda item: item["chair"].name), orphans


__all__ = ["chair_key", "match_chair", "parse_bulk_upload", "resolve_chair", "split_by_chair"]

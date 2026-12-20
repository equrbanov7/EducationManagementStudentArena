"""coding_runtime paketi — Java fayllarının birləşdirilməsi (QA 2026-12-20).

Piston Java-nı «tək mənbə faylı» rejimində (``java Main.java``) işlədir: yanındakı ``Helper.java`` kompilyasiya olunmur
və düzgün, amma iki fayla bölünmüş həll 0 alırdı. Köməkçi fayllar əsas faylın SONUNA əlavə olunur; importları isə
birinci sətrin əvvəlinə yazılır ki, tələbənin sətir nömrələri dəyişməsin.
"""

from __future__ import annotations

import re

_IMPORT = re.compile(r"^[ \t]*import\s+[\w.*\s]+;[ \t]*$", re.MULTILINE)
_PACKAGE = re.compile(r"^[ \t]*package\s+[\w.]+\s*;", re.MULTILINE)
_PUBLIC_TYPE = re.compile(
    r"^public\s+(?=(?:(?:abstract|final|strictfp)\s+)*(?:class|interface|enum|record|@interface)\b)", re.MULTILINE
)


def merge_java_sources(files: list[dict]) -> list[dict]:
    """``files[0]`` — əsas fayl. Digər ``.java`` faylları ona qatılır, qalan fayllar olduğu kimi qalır."""
    helpers = [item for item in files[1:] if item["name"].endswith(".java") and item["content"].strip()]
    if not helpers:
        return files
    imports, bodies = [], []
    for item in helpers:
        source = _PACKAGE.sub("", item["content"])
        imports.extend(" ".join(line.split()) for line in _IMPORT.findall(source))
        bodies.append(_PUBLIC_TYPE.sub("", _IMPORT.sub("", source)))
    main = "".join([*dict.fromkeys(imports), _PACKAGE.sub("", files[0]["content"])])
    merged = {**files[0], "content": "\n".join([main, *bodies])}
    return [merged, *(item for item in files[1:] if item not in helpers)]

"""CVE-2026-137940 istisnası yalnız ImageMath işlədilmədiyi müddətcə etibarlıdır (bax .github/workflows/_security.yml)."""

import re
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
SKIP = {".git", "node_modules", "venv", ".venv", "staticfiles", "media", ".claude"}
PATTERN = re.compile(r"\bImageMath\b")


def test_no_code_uses_pillow_imagemath():
    hits = []
    for path in ROOT.rglob("*.py"):
        if SKIP & set(path.relative_to(ROOT).parts) or path.name == Path(__file__).name:
            continue
        if PATTERN.search(path.read_text("utf-8", errors="ignore")):
            hits.append(str(path.relative_to(ROOT)))
    assert not hits, f"ImageMath işlədilir — CVE-2026-137940 istisnasını yenidən qiymətləndir: {hits}"


def test_waiver_is_scoped_to_this_single_advisory():
    text = (ROOT / ".github/workflows/_security.yml").read_text("utf-8")
    assert re.findall(r"--ignore-vuln ([A-Z0-9-]+)", text) == ["CVE-2026-137940"]

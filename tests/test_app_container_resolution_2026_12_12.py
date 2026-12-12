"""#710 rolling deploy renumbers `app` replicas — ops callers must resolve a
running replica, not hardcode `-app-1` / `--index 1 app`. (`celery_worker` is
not rolled, so `--index 1 celery_worker` stays valid.)"""

import pathlib

ROOT = pathlib.Path(__file__).resolve().parents[1]
WORKFLOWS = ROOT / ".github" / "workflows"
OPS = ROOT / "scripts" / "ops"

# Patterns that assume a fixed app replica and break after a rolling deploy.
FORBIDDEN = (
    "--index 1 app",
    "docker exec educationmanagementstudentarena-app-1",
    "--filter name=educationmanagementstudentarena-app-1",
    "--filter name=app-1",
)


def _targets():
    yield from sorted(WORKFLOWS.glob("*.yml"))
    yield from sorted(OPS.glob("*.sh"))
    yield from sorted(OPS.glob("*.py"))


def test_no_hardcoded_app_replica():
    offenders = []
    for path in _targets():
        text = path.read_text(encoding="utf-8")
        for pattern in FORBIDDEN:
            if pattern in text:
                offenders.append(f"{path.relative_to(ROOT)}: {pattern!r}")
    assert not offenders, (
        "Rolling deploy (#710) renumbers app replicas; resolve a running "
        "replica instead of hardcoding:\n" + "\n".join(offenders)
    )

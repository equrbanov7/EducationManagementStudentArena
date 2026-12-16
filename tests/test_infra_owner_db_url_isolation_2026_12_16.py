"""INFRA-01 (2026-12-16): owner (superuser) DB URL-i yalnız birdəfəlik `release` servisindədir.

App / celery konteyneri ələ keçərsə `env`-dən owner parolu oxunub RLS yan keçilməsin.
"""

from __future__ import annotations

import os
import re
import subprocess
from pathlib import Path

import pytest
import yaml

ROOT = Path(__file__).resolve().parents[1]
RUNTIME = ("app", "celery_worker", "celery_worker_heavy", "celery_beat")
OWNER_URL = "postgres://${POSTGRES_USER}:${POSTGRES_PASSWORD}@"


def _read(path: str) -> str:
    return (ROOT / path).read_text(encoding="utf-8")


def _services() -> dict:
    return yaml.safe_load(_read("docker-compose.prod.yml"))["services"]


@pytest.mark.parametrize("name", RUNTIME)
def test_runtime_containers_do_not_carry_the_owner_url(name):
    env = _services()[name]["environment"]
    assert "MIGRATION_DATABASE_URL" not in env
    assert not {"POSTGRES_USER", "POSTGRES_PASSWORD"} & set(env)
    assert not [key for key, value in env.items() if OWNER_URL in str(value)]
    assert env["DATABASE_URL"].startswith("postgres://${APP_DATABASE_USER:-")


def test_release_is_the_only_app_image_service_with_the_owner_url():
    services = _services()
    holders = [
        name
        for name, svc in services.items()
        if "emsarena-prod" in str(svc.get("image")) and "MIGRATION_DATABASE_URL" in svc.get("environment", {})
    ]
    assert holders == ["release"]
    release = services["release"]
    assert release["profiles"] == ["release"], "adi `up` release-i qaldırmamalıdır"
    assert release["restart"] == "no"
    assert release["image"] == services["app"]["image"]
    assert set(release["volumes"]) == set(services["app"]["volumes"]), "collectstatic eyni volume-a yazmalıdır"


def test_app_never_migrates_on_start_by_default():
    assert _services()["app"]["environment"]["RUN_RELEASE_ON_START"] == "${RUN_RELEASE_ON_START:-false}"
    assert '"${RUN_RELEASE_ON_START:-false}" = "true"' in _read("docker/prod-entrypoint.sh")


@pytest.mark.parametrize("path", ["scripts/deploy/remote_deploy.sh", "scripts/deploy/seed_database.sh"])
def test_deploy_scripts_migrate_through_the_release_service(path):
    text = _read(path)
    assert re.search(r'compose -f "\$COMPOSE_FILE" run --rm -T release /app/docker/release\.sh', text)
    assert not re.search(r"run [^\n]*\bapp /app/docker/release\.sh", text)


@pytest.mark.parametrize("path", [".github/workflows/_prod-smoke.yml", ".github/workflows/_e2e-smoke.yml"])
def test_ci_stack_uses_the_same_release_path(path):
    text = _read(path)
    assert text.index("run --rm -T release") < text.index("up -d --no-build")


def _run_release(tmp_path, **env):
    fake = tmp_path / "python"
    fake.write_text('#!/bin/sh\necho "$DATABASE_URL|${EMS_DB_ROLE_ENFORCE:-}|$*"\n', encoding="utf-8")
    fake.chmod(0o755)
    return subprocess.run(
        ["sh", str(ROOT / "docker/release.sh")],
        capture_output=True,
        text=True,
        check=False,
        env={"PATH": f"{tmp_path}:{os.environ['PATH']}", "DATABASE_URL": "app-url", **env},
    )


def test_release_script_uses_the_owner_url_when_present(tmp_path):
    result = _run_release(tmp_path, MIGRATION_DATABASE_URL="owner-url", EMS_DB_ROLE_ENFORCE="error")
    assert result.returncode == 0, result.stderr
    assert result.stdout.splitlines()[0] == "owner-url|off|manage.py migrate --noinput"


def test_release_script_stops_before_migrating_with_the_restricted_role(tmp_path):
    result = _run_release(tmp_path, EMS_DB_ROLE_ENFORCE="error")
    assert result.returncode == 78
    assert result.stdout == ""
    assert "run --rm -T release" in result.stderr


def test_prod_diag_reports_leaks_without_printing_secrets():
    script = _read("scripts/ops/prod_db_role_diag.sh")
    printed = "\n".join(line for line in script.splitlines() if re.search(r"\b(echo|ok|bad) ", line))
    assert "$OWNER_PW" not in re.sub(r'\[ -n "\$OWNER_PW" \]|\[\[ .*? \]\]', "", printed)
    assert "$vars" not in re.sub(r"\[\[ .*? \]\]", "", printed)
    assert '[ "$FAIL" -eq 0 ]' in script
    workflow = yaml.safe_load(_read(".github/workflows/prod-audit.yml"))
    assert "dbrole" in workflow[True]["workflow_dispatch"]["inputs"]["scope"]["options"]

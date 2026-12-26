"""ESD əsas açarları: compose ötürülməsi, nümunə fayllar, CI, açar skripti, backup əhatəsi (DB-siz)."""

from __future__ import annotations

import os
import re
import stat
import subprocess
import sys
from pathlib import Path

import pytest
import yaml

ROOT = Path(__file__).resolve().parents[1]
SCRIPT = ROOT / "scripts/ops/esd_generate_keys.py"
SECRETS = ("ESD_FILE_KEYS", "ESD_CA_KEYS")
VARIABLES = (
    *SECRETS,
    "ESD_FILE_ACTIVE_KEY_ID",
    "ESD_CA_ACTIVE_KEY_ID",
    "ESD_PDF_SEAL_ENABLED",
    "ESD_PDF_INSPECT_MAX_MB",
)
#: `docker compose run --rm app …` (birdəfəlik əmrlər, deploy yoxlaması) `app` servisinin mühitini işlədir.
HOLDERS = {"release", "app", "celery_worker", "celery_worker_heavy", "celery_beat"}


def _read(path: str) -> str:
    return (ROOT / path).read_text(encoding="utf-8")


def _environment(service: dict) -> dict:
    env = service.get("environment") or {}
    return env if isinstance(env, dict) else dict(item.partition("=")[::2] for item in env)


@pytest.mark.parametrize("variable", VARIABLES)
def test_compose_passes_each_variable_to_the_django_services_only(variable):
    services = yaml.safe_load(_read("docker-compose.prod.yml"))["services"]
    assert {name for name, service in services.items() if variable in _environment(service)} == HOLDERS
    assert not [name for name, service in services.items() if "env_file" in service]


def test_every_setting_the_code_reads_is_wired():
    code = _read("config/settings/components/esd.py") + _read("config/settings/components/digital_signatures.py")
    assert set(re.findall(r'(?:getenv|_setting)\(\s*"(ESD_[A-Z_]+)"', code)) == set(VARIABLES)


@pytest.mark.parametrize("path", [".env.example", ".env.production.example"])
def test_example_files_carry_empty_placeholders(path):
    values = dict(re.findall(r"^(ESD_[A-Z_]+)=(.*)$", _read(path), re.MULTILINE))
    assert set(values) == set(VARIABLES)
    assert not any(values[name] for name in SECRETS)
    assert values["ESD_PDF_SEAL_ENABLED"] == "False"


def test_ci_generates_its_keys_at_run_time():
    text = _read(".github/workflows/_security.yml")
    for name in SECRETS:
        assert f'{name}="ci:$(openssl rand -base64 32)"' in text
    assert text.index("export ESD_FILE_KEYS") < text.index("python manage.py check --deploy --fail-level WARNING ||")


def test_deploy_checks_the_keys_before_migrating():
    text = _read("scripts/deploy/remote_deploy.sh")
    body = text[text.index("docker_deploy() {") :]
    assert body.index("preflight_django_deploy_check") < body.index("run --rm -T release /app/docker/release.sh")
    assert "DEPLOY_CHECK_FAIL_LEVEL:-WARNING" in text


def test_offsite_backup_sends_the_whole_media_volume_but_not_the_env_file():
    code = "\n".join(
        line for line in _read("scripts/ops/offsite_backup.sh").splitlines() if not line.lstrip().startswith("#")
    )
    assert re.search(r"/backup/media\b", code)
    excluded = re.findall(r"--(?:i?exclude(?!-caches)[a-z-]*)\S*", code)
    assert not excluded, "media/esd/ kənar nüsxədən çıxarıla bilməz"
    assert not re.search(r"-v\s+\S*\.env\b|/app/\.env|\$\{?APP_DIR\}?:/", code)


# ── scripts/ops/esd_generate_keys.py ─────────────────────────────────────────


def _run(*args, **kwargs):
    return subprocess.run([sys.executable, "-I", SCRIPT, *map(str, args)], capture_output=True, text=True, **kwargs)


def _values(path: Path) -> dict[str, str]:
    return dict(line.split("=", 1) for line in path.read_text().splitlines())


def _secrets(values: dict[str, str]) -> list[str]:
    return [chunk.split(":", 1)[1] for name in SECRETS for chunk in values.get(name, "").split(",") if chunk]


def test_generator_writes_a_private_file_and_prints_no_key(tmp_path):
    target = tmp_path / "esd.env"
    result = _run("--out", target, "--key-id", "k1", preexec_fn=lambda: os.umask(0))
    assert result.returncode == 0, result.stderr
    assert stat.S_IMODE(target.stat().st_mode) == 0o600
    values = _values(target)
    assert values["ESD_FILE_ACTIVE_KEY_ID"] == values["ESD_CA_ACTIVE_KEY_ID"] == "k1"
    keys = _secrets(values)
    assert len(set(keys)) == 2
    checked = _run("--check", target)
    assert checked.returncode == 0
    for output in (result.stdout + result.stderr, checked.stdout + checked.stderr):
        assert not [key for key in keys if key[:8] in output]


def test_generated_values_satisfy_both_modules(tmp_path, settings):
    from apps.digital_signatures.services import keyvault
    from apps.esd.services import vault

    target = tmp_path / "esd.env"
    assert _run("--out", target).returncode == 0
    values = _values(target)
    settings.ESD_FILE_KEYS = dict([values["ESD_FILE_KEYS"].split(":", 1)])
    settings.ESD_FILE_ACTIVE_KEY_ID = values["ESD_FILE_ACTIVE_KEY_ID"]
    settings.ESD_CA_KEYS, settings.ESD_CA_ACTIVE_KEY_ID = values["ESD_CA_KEYS"], values["ESD_CA_ACTIVE_KEY_ID"]
    assert vault.configured_keys()[1] == keyvault.load_keyring()[1] == values["ESD_CA_ACTIVE_KEY_ID"]


def test_generator_never_overwrites(tmp_path):
    target = tmp_path / "esd.env"
    target.write_text("dəyərli")
    link = tmp_path / "link.env"
    link.symlink_to(tmp_path / "elsewhere")
    assert _run("--out", target).returncode == 1
    assert _run("--out", link).returncode == 1
    assert target.read_text() == "dəyərli" and not (tmp_path / "elsewhere").exists()


def test_rotation_keeps_the_old_key_and_activates_the_new_one(tmp_path):
    env, rotated = tmp_path / ".env", tmp_path / "new.env"
    assert _run("--out", env, "--key-id", "k1").returncode == 0
    before = _values(env)
    assert _run("--out", rotated, "--rotate-from", env, "--only", "ca", "--key-id", "k2").returncode == 0
    after = _values(rotated)
    assert set(after) == {"ESD_CA_KEYS", "ESD_CA_ACTIVE_KEY_ID"}
    assert after["ESD_CA_ACTIVE_KEY_ID"] == "k2"
    assert after["ESD_CA_KEYS"].split(",")[1] == before["ESD_CA_KEYS"]
    assert _run("--out", tmp_path / "x", "--rotate-from", env, "--key-id", "k1").returncode == 1
    assert _values(env) == before


@pytest.mark.parametrize(
    "content",
    ["", "ESD_FILE_KEYS=k1:abc\nESD_FILE_ACTIVE_KEY_ID=k1\n", "ESD_FILE_KEYS=k1:{key}\nESD_FILE_ACTIVE_KEY_ID=k9\n"],
)
def test_check_refuses_a_damaged_copy_without_echoing_it(tmp_path, content):
    key = "QUFB" * 10 + "QUE="  # 32 bayt deyil, amma base64-dür
    target = tmp_path / "copy.env"
    target.write_text(content.format(key=key))
    result = _run("--check", target, "--only", "file")
    assert result.returncode == 1 and result.stderr.startswith("XƏTA")
    assert key not in result.stderr


# ── Yüklənən fayl diskə açıq düşməsin (2026-12-27) ───────────────────────────


def test_app_buffers_uploads_in_a_dedicated_tmpfs():
    services = yaml.safe_load(_read("docker-compose.prod.yml"))["services"]
    app = services["app"]
    assert app["environment"]["TMPDIR"] == "${APP_UPLOAD_TMPDIR:-/upload-tmp}"
    [mount] = app["tmpfs"]
    assert mount.startswith("/upload-tmp:size=${APP_UPLOAD_TMPFS_SIZE:-2048m},")
    assert "noexec" in mount and "mode=1777" in mount
    assert app["deploy"]["resources"]["limits"]["memory"] == "${APP_MEM_LIMIT:-4096M}"
    # Yükləmə yalnız app-a gəlir; başqa servisdə TMPDIR dəyişmir (OCR / ixrac faylları diskdə qalır).
    assert [name for name, service in services.items() if "TMPDIR" in _environment(service)] == ["app"]


def test_nginx_keeps_document_bodies_and_answers_off_the_disk():
    text = _read("docker/nginx/nginx.conf")
    block = text[text.index("location ^~ /sened-dovriyyesi/ {") :]
    block = block[: block.index("\n    }")]
    assert "client_body_temp_path    /var/cache/nginx/esd_body;" in block
    assert "proxy_max_temp_file_size 0;" in block
    from apps.esd.constants import MAX_ATTACHMENT_MB, MAX_MAIN_FILE_MB

    limit = int(re.search(r"client_max_body_size\s+(\d+)m;", block).group(1))
    assert limit > max(MAX_MAIN_FILE_MB, MAX_ATTACHMENT_MB)
    default = text[text.index("    location / {") :]
    for header in re.findall(r"proxy_set_header \S+\s+\S+;", block):
        assert re.sub(r"\s+", " ", header) in re.sub(r"\s+", " ", default)
    [mount] = yaml.safe_load(_read("docker-compose.prod.yml"))["services"]["nginx"]["tmpfs"]
    assert mount.startswith("/var/cache/nginx/esd_body:size=512m,")


@pytest.mark.parametrize(
    ("env", "ok"),
    [
        ("", True),
        ("APP_MEM_LIMIT=2048M\n", False),
        ("APP_MEM_LIMIT=3G\nAPP_UPLOAD_TMPFS_SIZE=1024m\n", True),
        ("APP_MEM_LIMIT=2048M\nAPP_UPLOAD_TMPDIR=/tmp\n", True),
    ],
)
def test_deploy_refuses_a_memory_limit_without_room_for_uploads(tmp_path, env, ok):
    script = _read("scripts/deploy/remote_deploy.sh")
    functions = [
        script[script.index(f"\n{name}() {{") : script.index("\n}\n", script.index(f"\n{name}() {{")) + 3]
        for name in ("dotenv_value", "preflight_env_consistency", "_to_mb")
    ]
    base = "APP_DATABASE_USER=app\nEMS_DB_ROLE_ENFORCE=error\nALLOWED_HOSTS=localhost\n"
    (tmp_path / ".env").write_text(base + env)
    result = subprocess.run(
        ["bash", "-c", "set -euo pipefail\n" + "".join(functions) + "\npreflight_env_consistency"],
        capture_output=True,
        text=True,
        env={**os.environ, "APP_DIR": str(tmp_path)},
    )
    assert (result.returncode == 0) is ok, result.stderr
    assert ok or "APP_MEM_LIMIT (2048M) must be at least" in result.stderr

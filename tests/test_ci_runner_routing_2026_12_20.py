"""Öz CI runner-lərimiz (2026-12-20): job marşrutu və prod serverdəki runner konteynerinin sərhədləri.

* production job-ları yalnız ``ems-prod`` label-inə gedir — ikinci self-hosted runner onları götürə bilməz;
* GitHub-hosted job-lar ``CI_RUNS_ON`` dəyişəninə baxır, fork PR-ı və boş dəyişən → əvvəlki hosted runner;
* kənardan əlçatanlıq yoxlaması həmişə GitHub-dadır;
* runner konteyneri privileged deyil, host docker.sock / şəbəkə / pid / app qovluğunu görmür.
"""

from __future__ import annotations

import re
from pathlib import Path

import pytest
import yaml

ROOT = Path(__file__).resolve().parents[1]
WORKFLOWS = ROOT / ".github/workflows"
INFRA = ROOT / "infra/ci-runner"
PROD = ["self-hosted", "ems-prod"]
HOSTED = re.compile(
    r"\$\{\{ fromJSON\(\(!github\.event\.pull_request \|\| "
    r"github\.event\.pull_request\.head\.repo\.full_name == github\.repository\) "
    r"&& vars\.CI_RUNS_ON \|\| '\"ubuntu-(latest|24\.04)\"'\) \}\}"
)


def _jobs(path):
    return (yaml.safe_load(path.read_text(encoding="utf-8")).get("jobs") or {}).items()


def _code(path):
    lines = path.read_text(encoding="utf-8").splitlines()
    return "\n".join(line for line in lines if not line.lstrip().startswith("#"))


@pytest.mark.parametrize("path", sorted(WORKFLOWS.glob("*.yml")), ids=lambda p: p.name)
def test_every_job_is_routed_explicitly(path):
    for name, job in _jobs(path):
        if "uses" in job:
            continue
        runs_on = job["runs-on"]
        if path.name in ("uptime-external.yml", "license-sign.yml"):
            # Kənardan yoxlama öz şəbəkəmizdə işləyə bilməz; lisenziya imzalama isə nadir əl işidir
            # (pypi-dən cryptography lazımdır) — GitHub-hosted-da ~1 dəq, pulsuz həddə əhəmiyyətsiz.
            assert runs_on == "ubuntu-latest"
        else:
            assert runs_on == PROD or HOSTED.fullmatch(str(runs_on)), f"{path.name}:{name}: {runs_on}"


def test_codeql_and_sarif_are_skipped_on_a_private_repository():
    job = dict(_jobs(WORKFLOWS / "codeql.yml"))["analyze"]
    assert "github.event.repository.private != true" in job["if"]
    gate, *rest = job["steps"]
    assert gate["id"] == "gate"
    assert all("steps.gate.outputs.run == 'true'" in step["if"] for step in rest)
    steps = dict(_jobs(WORKFLOWS / "_container-scan.yml"))["container-scan"]["steps"]
    (upload,) = [s for s in steps if "upload-sarif" in s.get("uses", "")]
    assert "github.event.repository.private != true" in upload["if"]


def test_own_release_assets_are_fetched_through_the_api():
    for path in [*WORKFLOWS.glob("*.yml"), *(ROOT / "scripts").rglob("*.py"), *(ROOT / "scripts").rglob("*.sh")]:
        assert "${GITHUB_REPOSITORY}/releases/download" not in _code(path), path.name


def test_runner_container_is_not_privileged_and_never_sees_the_host():
    script = _code(INFRA / "ci_runner.sh")
    for forbidden in (
        "--privileged",
        "docker.sock:",
        "--network host",
        "--net=host",
        "--pid=",
        "--pid host",
        "seccomp=unconfined",
    ):
        assert forbidden not in script, forbidden
    assert "--cap-drop ALL" in script and "--read-only" in script
    assert set(re.findall(r"--cap-add (\w+)", script)) == {"NET_ADMIN", "SETUID", "SETGID", "SETPCAP"}
    assert set(re.findall(r'-v "?([^: "]+):/', script)) <= {"$n-data", "$n-state", "$1-state"} | {
        "ems-ci-selftest-data",
        "ems-ci-selftest-state",
    }
    assert not re.search(r"docker \w+ prune|system prune", script), "host daemon-da prune qadağandır"


def test_runner_totals_stay_within_the_owner_limits():
    script = _code(INFRA / "ci_runner.sh")
    limits = dict(re.findall(r"^(TOTAL_\w+|MIN_FREE_GB)=(\d+)$", script, re.M))
    assert int(limits["TOTAL_CPU_PCT"]) <= 1200 and int(limits["TOTAL_MEM_MB"]) <= 20480
    assert script.count("--cpuset-cpus") == 2, "runner host-un bütün nüvələrini görməməlidir"
    assert int(limits["TOTAL_DISK_MB"]) <= 40960 and int(limits["MIN_FREE_GB"]) >= 30
    assert '--memory "$mem" --memory-swap "$mem"' in script and "--oom-score-adj 1000" in script


def test_setup_workflow_runs_only_from_main_and_passes_the_token_by_env():
    path = WORKFLOWS / "ci-runner-setup.yml"
    doc = yaml.safe_load(path.read_text(encoding="utf-8"))
    assert set(doc[True]) == {"workflow_dispatch"}
    job = doc["jobs"]["manage"]
    assert job["runs-on"] == PROD and "github.ref == 'refs/heads/main'" in job["if"]
    assert all("secrets." not in step.get("run", "") for step in job["steps"])


def test_merged_pr_cancels_its_own_ci_without_using_a_runner():
    """Qrup adı ci.yml-in `name`-i ilə eyni qalmalıdır — əks halda ləğv səssizcə işləməz."""
    workflows = Path(__file__).resolve().parents[1] / ".github/workflows"
    ci = yaml.safe_load((workflows / "ci.yml").read_text(encoding="utf-8"))
    cancel = yaml.safe_load((workflows / "cancel-merged-pr-ci.yml").read_text(encoding="utf-8"))
    assert ci["concurrency"]["group"] == "${{ github.workflow }}-${{ github.ref }}"
    assert cancel["concurrency"] == {
        "group": ci["name"] + "-refs/pull/${{ github.event.pull_request.number }}/merge",
        "cancel-in-progress": True,
    }
    assert [job["if"] for job in cancel["jobs"].values()] == ["github.event.action == 'never'"]


def test_hosted_uptime_probe_fits_the_free_minutes():
    """Private repoda hər GitHub-hosted işləmə ən azı 1 dəqiqə sayılır; pulsuz hədd ayda 3 000-dir."""
    workflows = Path(__file__).resolve().parents[1] / ".github/workflows"
    probe = yaml.safe_load((workflows / "uptime-external.yml").read_text(encoding="utf-8"))
    crons = [entry["cron"].split() for entry in (probe.get("on") or probe[True])["schedule"]]
    assert all(re.fullmatch(r"\d+(,\d+)*", cron[0]) for cron in crons), "dəqiqələr açıq yazılmalıdır"
    assert sum(len(cron[0].split(",")) for cron in crons) * 24 * 31 <= 2000

#!/bin/bash
# ACTIONS_RUNNER_HOOK_JOB_STARTED — job-un ilk addımından ƏVVƏL. Fork PR-ı workflow faylını özü dəyişib
# `runs-on: ems-ci` yaza bilər, ona görə `runs-on` ifadəsi təkbaşına qoruma deyil: burada da yoxlanır.
# Yad kod → Worker dərhal öldürülür (sadəcə exit 1 olsa `if: always()` addımları yenə işləyərdi).
set -uo pipefail
if ! python3 -I - "${GITHUB_EVENT_PATH:-}" "${GITHUB_REPOSITORY:-}" <<'PY'
import json, sys
path, repo = sys.argv[1:]
with open(path, encoding="utf-8") as fh:
    event = json.load(fh)
heads = []
if event.get("pull_request"):
    heads.append(((event["pull_request"].get("head") or {}).get("repo") or {}).get("full_name"))
if event.get("workflow_run"):
    heads.append((event["workflow_run"].get("head_repository") or {}).get("full_name"))
sys.exit(0 if repo and all((h or "").lower() == repo.lower() for h in heads) else 1)
PY
then
  echo "::error::Fork-dan gələn kod bu runner-də işlədilmir."
  pkill -KILL -x Runner.Worker
  exit 1
fi

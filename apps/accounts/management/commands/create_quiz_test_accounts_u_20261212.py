"""``create_quiz_test_accounts_u_20261212`` — 30 MÜVƏQQƏTİ test tələbə hesabı, dördüncü dəst (sahib 2026-12-12).

``testuseru1`` … ``testuseru30``, qrup ``testqrupu`` (sabitlər: ``apps/accounts/quiz_test_accounts_u.py``). Məntiq
``create_quiz_test_accounts_20261120`` ilə EYNİDİR (idempotent apply, işarəli hesab/qrup/proqram, ``--undo``, defolt
dry-run, stdout-a yalnız ``quiz_test_u:`` saylar — parol çap olunmur): həmin modulun AYRI surəti bu dəstin sabitləri
ilə yüklənir, ona görə digər dəstlərə toxunmur. Filologiyaya bağlama (random real ixtisas) + 4-cü kurs:
``setup_quiz_test_groups_20261212``.

    manage.py create_quiz_test_accounts_u_20261212 --org qku --actor <superadmin> [--apply] [--undo]
"""

from __future__ import annotations

import importlib.util
import secrets
import sys
from pathlib import Path

from django.utils import timezone

from apps.accounts import quiz_test_accounts_u

_BASE = Path(__file__).with_name("create_quiz_test_accounts_20261120.py")
_NAME = "apps.accounts.management.commands._quiz_test_accounts_u_impl"


def _load():
    if _NAME in sys.modules:
        return sys.modules[_NAME]
    loader_spec = importlib.util.spec_from_file_location(_NAME, _BASE)
    module = importlib.util.module_from_spec(loader_spec)
    loader_spec.loader.exec_module(module)
    module.spec = quiz_test_accounts_u
    module.PREFIX = "quiz_test_u:"
    module.RESOURCE = "accounts.quiz_test_accounts_u_batch"
    module.REASON = "Quiz üçün müvəqqəti test hesabları (U dəsti) — sahibin 2026-12-12 tapşırığı"
    module.UNDO_REASON = (
        "Quiz test hesabları (U dəsti) silindi — sahibin 2026-12-12 tapşırığı "
        "(create_quiz_test_accounts_u_20261212 --undo)"
    )
    module.new_batch = lambda: f"quiztestu-{timezone.now():%Y%m%d-%H%M%S}-{secrets.token_hex(2)}"
    sys.modules[_NAME] = module
    return module


Command = _load().Command

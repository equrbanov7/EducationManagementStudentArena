"""``create_quiz_test_accounts_az_20261203`` — quiz üçün 20 MÜVƏQQƏTİ test tələbə hesabı, ikinci dəst (sahib 2026-12-03).

``testuseraz1`` … ``testuseraz20``, qrup ``testqrupaz`` (sabitlər: ``apps/accounts/quiz_test_accounts_az.py``). Məntiq
``create_quiz_test_accounts_20261120`` ilə EYNİDİR (idempotent apply, işarəli hesab/qrup/proqram, ``--undo``, defolt
dry-run, stdout-a yalnız ``quiz_test_az:`` saylar — parol çap olunmur): həmin modulun AYRI surəti bu dəstin sabitləri
ilə yüklənir, ona görə birinci dəstə (``testuserN`` / ``TestQrup``) toxunmur.

    manage.py create_quiz_test_accounts_az_20261203 --org qku --actor <superadmin> [--apply] [--undo]
"""

from __future__ import annotations

import importlib.util
import secrets
import sys
from pathlib import Path

from django.utils import timezone

from apps.accounts import quiz_test_accounts_az

_BASE = Path(__file__).with_name("create_quiz_test_accounts_20261120.py")
_NAME = "apps.accounts.management.commands._quiz_test_accounts_az_impl"


def _load():
    if _NAME in sys.modules:
        return sys.modules[_NAME]
    loader_spec = importlib.util.spec_from_file_location(_NAME, _BASE)
    module = importlib.util.module_from_spec(loader_spec)
    loader_spec.loader.exec_module(module)
    module.spec = quiz_test_accounts_az
    module.PREFIX = "quiz_test_az:"
    module.RESOURCE = "accounts.quiz_test_accounts_az_batch"
    module.REASON = "Quiz üçün müvəqqəti test hesabları (AZ dəsti) — sahibin 2026-12-03 tapşırığı"
    module.UNDO_REASON = "Quiz test hesabları (AZ dəsti) silindi — sahibin 2026-12-03 tapşırığı (create_quiz_test_accounts_az_20261203 --undo)"
    module.new_batch = lambda: f"quiztestaz-{timezone.now():%Y%m%d-%H%M%S}-{secrets.token_hex(2)}"
    sys.modules[_NAME] = module
    return module


Command = _load().Command

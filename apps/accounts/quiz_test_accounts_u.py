"""Müvəqqəti quiz test hesabları — DÖRDÜNCÜ dəst (sahib 2026-12-12) — TƏK MƏNBƏ.

Sahib: «yenə test userlər yarat, testuseru 30 ədəd, yenə eyni kod parol olsun, onlar da Filologiyadan olsun,
hansısa ixtisas, 4-cü kurs tələbələri olsun». Hesablar ``testuseru1`` … ``testuseru30`` (parol digər dəstlərdəki
kimi koddadır — sahibin istəyi), hamısı yeni ``testqrupu`` qrupunda; ilk-giriş / e-poçt / profil tamamlama qapısı
yoxdur. Yaradan / silən əmr: ``create_quiz_test_accounts_u_20261212`` (``--undo --apply`` ilə silinir);
Filologiyaya bağlama (random real ixtisas) və 4-cü kurs: ``setup_quiz_test_groups_20261212``. API digər dəstlərlə eynidir.

«Bizimdir» işarəsi: ad siyahıdadır VƏ e-poçt ``<ad>@quiz-test-u-20261212.invalid``-dır (real ünvan deyil).
"""

from __future__ import annotations

from core.quiz_account_domains import QUIZ_TEST_U_EMAIL_DOMAIN

COUNT = 30
USERNAMES = tuple(f"testuseru{index}" for index in range(1, COUNT + 1))
PASSWORD = "12345678"  # nosec B105 — sahibin açıq istəyi (2026-12-12): digər test dəstləri kimi
GROUP_NAME = "testqrupu"
GROUP_SLUG = "quiz-test-u-20261212-testqrupu"
#: Qrupun ``settings`` açarı — undo yalnız bu işarəli qrupu silir.
GROUP_MARKER_KEY = "quiz_test_accounts_u_20261212"
EMAIL_DOMAIN = QUIZ_TEST_U_EMAIL_DOMAIN
PROGRAM_CODE = "QUIZ-TEST-U-20261212"
PROGRAM_NAME = "Test quiz U (müvəqqəti)"
#: 2026/2027 tədris ilində 4-cü kurs.
ADMISSION_YEAR = 2023
FIRST_NAME = "Test"


def email_for(username: str) -> str:
    return f"{username}@{EMAIL_DOMAIN}"


def last_name_for(username: str) -> str:
    return f"User U {username.removeprefix('testuseru')}"


def is_quiz_test_account(user) -> bool:
    """Bu dəstin test hesabıdır (ad + işarə e-poçtu birlikdə)."""
    username = str(getattr(user, "username", "") or "")
    if username not in USERNAMES:
        return False
    return str(getattr(user, "email", "") or "").lower() == email_for(username)


__all__ = [
    "ADMISSION_YEAR",
    "COUNT",
    "EMAIL_DOMAIN",
    "FIRST_NAME",
    "GROUP_MARKER_KEY",
    "GROUP_NAME",
    "GROUP_SLUG",
    "PASSWORD",
    "PROGRAM_CODE",
    "PROGRAM_NAME",
    "USERNAMES",
    "email_for",
    "is_quiz_test_account",
    "last_name_for",
]

"""Müvəqqəti quiz test hesabları — İKİNCİ dəst (sahib 2026-12-03) — TƏK MƏNBƏ.

Sahib: «20 ədəd test user yarat, adı ``testuseraz``, kod ``12345678``, girişdə heç nə istəməsin, qrupu ``testqrupaz``».
Hesablar ``testuseraz1`` … ``testuseraz20`` (parol sahibin açıq istəyi ilə koddadır), hamısı yeni ``testqrupaz``
qrupunda; ilk-giriş / e-poçt / profil tamamlama qapısı yoxdur. Yaradan / silən əmr:
``create_quiz_test_accounts_az_20261203`` (``--undo --apply`` ilə silinir). API ``quiz_test_accounts`` ilə eynidir.

«Bizimdir» işarəsi: ad siyahıdadır VƏ e-poçt ``<ad>@quiz-test-az-20261203.invalid``-dır (real ünvan deyil).
"""

from __future__ import annotations

from core.quiz_account_domains import QUIZ_TEST_AZ_EMAIL_DOMAIN

COUNT = 20
USERNAMES = tuple(f"testuseraz{index}" for index in range(1, COUNT + 1))
PASSWORD = "12345678"  # nosec B105 — sahibin açıq istəyi (2026-12-03): müvəqqəti quiz hesabları
GROUP_NAME = "testqrupaz"
GROUP_SLUG = "quiz-test-az-20261203-testqrupaz"
#: Qrupun ``settings`` açarı — undo yalnız bu işarəli qrupu silir.
GROUP_MARKER_KEY = "quiz_test_accounts_az_20261203"
EMAIL_DOMAIN = QUIZ_TEST_AZ_EMAIL_DOMAIN
PROGRAM_CODE = "QUIZ-TEST-AZ-20261203"
PROGRAM_NAME = "Test quiz AZ (müvəqqəti)"
ADMISSION_YEAR = 2026
FIRST_NAME = "Test"


def email_for(username: str) -> str:
    return f"{username}@{EMAIL_DOMAIN}"


def last_name_for(username: str) -> str:
    return f"User AZ {username.removeprefix('testuseraz')}"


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

"""Müvəqqəti quiz test hesabları — ÜÇÜNCÜ dəst (sahib 2026-12-12) — TƏK MƏNBƏ.

Sahib: «yenə bir test qrup yarat, Filologiyadan olsun, 25 nəfərdən ibarət, ``testuserw`` … digər test qruplar kimi
olsun, 2-ci kurs olacaqlar». Hesablar ``testuserw1`` … ``testuserw25`` (parol digər dəstlərdəki kimi koddadır —
sahibin istəyi), hamısı yeni ``testqrupw`` qrupunda; ilk-giriş / e-poçt / profil tamamlama qapısı yoxdur. Yaradan /
silən əmr: ``create_quiz_test_accounts_w_20261212`` (``--undo --apply`` ilə silinir); Filologiyaya bağlama və kurs:
``setup_quiz_test_groups_20261212``. API ``quiz_test_accounts`` ilə eynidir.

«Bizimdir» işarəsi: ad siyahıdadır VƏ e-poçt ``<ad>@quiz-test-w-20261212.invalid``-dır (real ünvan deyil).
"""

from __future__ import annotations

from core.quiz_account_domains import QUIZ_TEST_W_EMAIL_DOMAIN

COUNT = 25
USERNAMES = tuple(f"testuserw{index}" for index in range(1, COUNT + 1))
PASSWORD = "12345678"  # nosec B105 — sahibin açıq istəyi (2026-12-12): digər test dəstləri kimi
GROUP_NAME = "testqrupw"
GROUP_SLUG = "quiz-test-w-20261212-testqrupw"
#: Qrupun ``settings`` açarı — undo yalnız bu işarəli qrupu silir.
GROUP_MARKER_KEY = "quiz_test_accounts_w_20261212"
EMAIL_DOMAIN = QUIZ_TEST_W_EMAIL_DOMAIN
PROGRAM_CODE = "QUIZ-TEST-W-20261212"
PROGRAM_NAME = "Test quiz W (müvəqqəti)"
#: 2026/2027 tədris ilində 2-ci kurs.
ADMISSION_YEAR = 2025
FIRST_NAME = "Test"


def email_for(username: str) -> str:
    return f"{username}@{EMAIL_DOMAIN}"


def last_name_for(username: str) -> str:
    return f"User W {username.removeprefix('testuserw')}"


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

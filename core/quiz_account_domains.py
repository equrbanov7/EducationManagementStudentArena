"""Müvəqqəti quiz test hesablarının işarə e-poçt domenləri — bir mənbə.

``accounts.quiz_test_accounts*`` hesabları bu domenlərlə yaradır; sorğu auditoriyası onları real tələbə
saymır (sahib 2026-12-06). ``core``-da durur ki, ``surveys`` → ``accounts`` asılılıq dövrü yaranmasın.
"""

QUIZ_TEST_EMAIL_DOMAIN = "quiz-test-20261120.invalid"
QUIZ_TEST_AZ_EMAIL_DOMAIN = "quiz-test-az-20261203.invalid"
QUIZ_TEST_W_EMAIL_DOMAIN = "quiz-test-w-20261212.invalid"
QUIZ_TEST_U_EMAIL_DOMAIN = "quiz-test-u-20261212.invalid"
QUIZ_TEST_EMAIL_DOMAINS = (
    QUIZ_TEST_EMAIL_DOMAIN,
    QUIZ_TEST_AZ_EMAIL_DOMAIN,
    QUIZ_TEST_W_EMAIL_DOMAIN,
    QUIZ_TEST_U_EMAIL_DOMAIN,
)

__all__ = [
    "QUIZ_TEST_AZ_EMAIL_DOMAIN",
    "QUIZ_TEST_EMAIL_DOMAIN",
    "QUIZ_TEST_EMAIL_DOMAINS",
    "QUIZ_TEST_U_EMAIL_DOMAIN",
    "QUIZ_TEST_W_EMAIL_DOMAIN",
]

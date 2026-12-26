"""Explicit public contracts for cross-module consumers; implementation stays local."""

from . import profile_hooks
from .outside_totp import confirmed_device
from .services import legacy_accounts
from .services.identity_access import IdentityAccessError
from .services.ip_block_person_actions import (
    PersonWarningError,
    account_block_url,
    can_warn_person,
    send_person_warning,
)
from .services.test_account_archive import end_sessions as end_user_sessions
from .views._helpers.formatting import _query_string as query_string

# Əməldən əvvəl yenidən təsdiq (ESD imzası, 2026-12-26): çağıran öz scope-larını verir — giriş sayğaclarına toxunulmur.
from .views.auth.totp import check_device_code
from .views.auth.totp import clear_failures as clear_reauth_failures
from .views.auth.totp import rate_limited as reauth_rate_limited
from .views.auth.totp import record_failure as record_reauth_failure
from .views.profile.search import _normalize_public_profile_query_value as normalize_public_profile_query_value
from .views.profile.search import _parse_public_profile_page_number as parse_public_profile_page_number
from .views.profile.search import _sanitize_public_profile_search_query as sanitize_public_profile_search_query
from .views.profile.search import _validate_public_profile_category as validate_public_profile_category

__all__ = [
    "IdentityAccessError",
    "PersonWarningError",
    "account_block_url",
    "can_warn_person",
    "check_device_code",
    "clear_reauth_failures",
    "confirmed_device",
    "end_user_sessions",
    "send_person_warning",
    "legacy_accounts",
    "normalize_public_profile_query_value",
    "parse_public_profile_page_number",
    "profile_hooks",
    "query_string",
    "reauth_rate_limited",
    "record_reauth_failure",
    "sanitize_public_profile_search_query",
    "validate_public_profile_category",
]

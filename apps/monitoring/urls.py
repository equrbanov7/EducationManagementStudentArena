"""Sistem Monitorinqi URL-ləri — oxu API-ları superadmin + `system.monitoring.view`, insident əməlləri superadmin-only."""

from django.urls import path

from . import journal_watch_views, views, views_shield, views_shield_allow, views_shield_search, views_summary

app_name = "monitoring"

urlpatterns = [
    path("journal-watch/people/", journal_watch_views.people, name="journal_watch_people"),
    path("journal-watch/configure/", journal_watch_views.configure, name="journal_watch_configure"),
    path("journal-watch/confirm/", journal_watch_views.confirm, name="journal_watch_confirm"),
    path("summary/", views_summary.summary_api, name="summary"),
    path("ai-analysis/", views_summary.ai_analysis_api, name="ai_analysis"),
    # WP9a (2026-10-10): `overview/` silindi — panel `summary/`-dən istifadə edir (2026-10-01).
    path("server/", views.server_api, name="server"),
    path("containers/", views.containers_api, name="containers"),
    path("application/", views.application_api, name="application"),
    path("database/", views.database_api, name="database"),
    path("redis-celery/", views.redis_celery_api, name="redis_celery"),
    path("exams/", views.exams_api, name="exams"),
    path("alerts/", views.alerts_api, name="alerts"),
    path("logs/", views.logs_api, name="logs"),
    path("incidents/", views.incidents_api, name="incidents"),
    path("incidents/<int:incident_id>/action/", views.incident_action_api, name="incident_action"),
    path("security-events/", views.security_events_api, name="security_events"),
    path("alertmanager-webhook/", views.alertmanager_webhook, name="alertmanager_webhook"),
    # SOC 2026-12-15: «Sistem idarəetməsi → IP blokları» (yalnız superadmin).
    path("ip-blocks/", views_shield.ip_blocks_api, name="ip_blocks"),
    path("ip-blocks/detail/", views_shield.ip_block_detail_api, name="ip_block_detail"),
    path("ip-blocks/create/", views_shield.ip_block_create_api, name="ip_block_create"),
    path("ip-blocks/<int:rule_id>/revoke/", views_shield.ip_block_revoke_api, name="ip_block_revoke"),
    path("ip-blocks/auto/unblock/", views_shield.ip_block_auto_unblock_api, name="ip_block_auto_unblock"),
    # Sahib 2026-12-22: filtrlər, «Riskli hesablar», bir nəfərə xəbərdarlıq.
    path("ip-blocks/search/", views_shield_search.ip_block_search_api, name="ip_block_search"),
    path("ip-blocks/groups/", views_shield_search.ip_block_groups_api, name="ip_block_groups"),
    path("ip-blocks/warn/", views_shield_search.ip_block_warn_api, name="ip_block_warn"),
    # Sahib 2026-12-23: «İcazəli IP-lər» (sifarişli təhlükəsizlik yoxlaması).
    path("ip-blocks/allow/", views_shield_allow.ip_allow_list_api, name="ip_allow_list"),
    path("ip-blocks/allow/create/", views_shield_allow.ip_allow_create_api, name="ip_allow_create"),
    path("ip-blocks/allow/<int:rule_id>/revoke/", views_shield_allow.ip_allow_revoke_api, name="ip_allow_revoke"),
    path("ip-blocks/allow/<int:rule_id>/activity/", views_shield_allow.ip_allow_activity_api, name="ip_allow_activity"),
]

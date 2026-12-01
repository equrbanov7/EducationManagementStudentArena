"""Rollar-arası ortaq qat (F3 rol-skeleti, 2026-07-02): rol-budaqlı kurs paneli + kurs kataloqu (2026-12-01)."""

from .analytics import CourseAnalyticsView, CourseLikeView, CourseStatsView
from .catalog import CourseCatalogView
from .dashboard import CourseDashboardView

__all__ = ["CourseAnalyticsView", "CourseCatalogView", "CourseDashboardView", "CourseLikeView", "CourseStatsView"]

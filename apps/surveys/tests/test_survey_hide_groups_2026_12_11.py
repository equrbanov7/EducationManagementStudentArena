"""«Sistem tənzimləmələri» → «Sorğular» → qrupları gizlət (sahib 2026-12-11, anonimlik)."""

from __future__ import annotations

import uuid
from unittest import mock

from django.test import SimpleTestCase

from apps.surveys.services import anonymity
from apps.surveys.services.filters import ResultFilters
from apps.surveys.services.survey_breakdown import parse_filters, visible_dimensions
from core import runtime_settings
from core.runtime_settings_surveys import KEY_HIDE_GROUPS

GROUP = str(uuid.uuid4())


class HideGroupsTests(SimpleTestCase):
    def test_spec_is_registered_and_default_off(self):
        self.assertIn(KEY_HIDE_GROUPS, runtime_settings.SPECS)
        self.assertEqual(runtime_settings.SPECS[KEY_HIDE_GROUPS].kind, "bool")
        self.assertFalse(anonymity.groups_hidden())

    def test_hidden_drops_group_dimension_and_filters(self):
        with mock.patch("apps.surveys.services.survey_breakdown.groups_hidden", return_value=True):
            self.assertNotIn("group", visible_dimensions(True))
            filters = parse_filters({"sv_group": GROUP, "sv_by": "group"})
            self.assertIsNone(filters.group_id)
            self.assertNotEqual(filters.by, ("group",))
        with mock.patch("apps.surveys.services.filters.groups_hidden", return_value=True):
            self.assertIsNone(ResultFilters.from_params({"group": GROUP}).group_id)

    def test_shown_keeps_group(self):
        with mock.patch("apps.surveys.services.survey_breakdown.groups_hidden", return_value=False):
            filters = parse_filters({"sv_group": GROUP, "sv_by": "group"})
            self.assertEqual(str(filters.group_id), GROUP)
            self.assertEqual(filters.by, ("group",))

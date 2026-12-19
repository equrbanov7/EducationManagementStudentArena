"""QA 2026-12-19 (brauzerdə A–Z yoxlama) — tapılan xətaların reqressiya testləri."""

from django.test import TestCase

from .test_groups_registry_add_students import _AddStudentsBase

REASON = "Tələbə ərizə ilə başqa qrupa keçir, əmr sonra əlavə olunacaq."


class GroupActionMalformedIdsTest(_AddStudentsBase):
    """Boş / pozuq qrup və tələbə id-si 500 deyil, 400/404 qaytarmalıdır (əvvəl ``ValidationError`` sızırdı)."""

    def test_move_student_with_empty_or_bad_group_id_is_404(self):
        record = self.free[0]
        for bad in ("", "xyz", "123"):
            response = self._action(
                "teaching_office_head",
                {"action": "move_student", "id": bad, "record_id": str(record.id), "reason": REASON},
            )
            self.assertEqual(response.status_code, 404, (bad, response.content))

    def test_move_student_with_bad_record_id_is_404(self):
        response = self._action(
            "teaching_office_head",
            {"action": "move_student", "id": str(self.group_b.id), "record_id": "abc", "reason": REASON},
        )
        self.assertEqual(response.status_code, 404, response.content)

    def test_archive_with_bad_group_id_is_404(self):
        response = self._action("teaching_office_head", {"action": "archive", "id": "xyz"})
        self.assertEqual(response.status_code, 404, response.content)

    def test_add_students_ignores_malformed_ids(self):
        response = self._action(
            "teaching_office_head",
            {"action": "add_students", "id": str(self.group_b.id), "record_ids": "abc,x:def", "reason": REASON},
        )
        self.assertEqual(response.status_code, 400, response.content)
        self.assertEqual(response.json()["error"], "students_required")

    def test_save_group_with_bad_specialty_is_404(self):
        response = self._action(
            "teaching_office_head", {"action": "save_group", "name": "QA-yeni", "specialty": "zz", "capacity": "20"}
        )
        self.assertEqual(response.status_code, 404, response.content)

    def test_save_group_with_bad_id_is_404(self):
        response = self._action("teaching_office_head", {"action": "save_group", "id": "nope", "name": "QA-yeni"})
        self.assertEqual(response.status_code, 404, response.content)


class MovementOrderDateRangeTest(TestCase):
    """QA 2026-12-19: hərəkət əmri 01.01.2099 tarixi ilə yazılırdı (əmr silinmir — il səhvi əbədi qalırdı)."""

    def test_far_future_and_ancient_dates_are_rejected(self):
        import datetime

        from django.utils import timezone

        from apps.accounts.services.people.movements import parse_order_date
        from apps.accounts.services.rim.policy import RimAccessError

        today = timezone.localdate()
        self.assertEqual(parse_order_date(today.strftime("%d.%m.%Y")), today)
        soon = today + datetime.timedelta(days=10)
        self.assertEqual(parse_order_date(soon.isoformat()), soon)
        for raw in ("01.01.2099", "01.01.1899"):
            with self.assertRaises(RimAccessError) as ctx:
                parse_order_date(raw)
            self.assertEqual(ctx.exception.reason_code, "order_date_out_of_range")

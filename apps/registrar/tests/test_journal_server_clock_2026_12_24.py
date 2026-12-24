"""«Kim sonra yazıb» sualını yalnız serverin saatı həll edir (sahib 2026-12-24): iki cihaz, səhv saat, ilişmiş göndəriş."""

from __future__ import annotations

import time

from django.utils import timezone

from apps.registrar.models import LessonMark
from apps.registrar.tests.test_journal_unwritten_2026_12_23 import UnwrittenCellTests as _Base
from core.rls import bypass_rls


def _ms(shift=0):
    return str(int(time.time() * 1000) + shift)


class ServerClockTests(_Base):
    def _key(self, lesson=None):
        return f"{(lesson or self.today).pk}__{self.enrollment.pk}"

    def _seen(self, at):
        return {f"seen__{self._key()}": at}

    def _mark(self):
        with bypass_rls():
            mark = LessonMark.objects.filter(lesson=self.today).first()
        return mark and mark.status

    def test_cell_changed_and_returned_on_another_device_within_seconds(self):
        """A cihazı i/e görür; B onu q/b edib yenidən i/e-yə qaytarır; A-nın köhnə q/b-si üstünə yazılmır."""
        self._post([(self.today, "present", "", "")])
        page_a = _ms(5)
        time.sleep(0.02)
        self._post([(self.today, "absent", "", "present|")])
        self._post([(self.today, "present", "", "absent|")])
        body = self._post([(self.today, "absent", "", "present|")], **self._seen(page_a)).json()
        self.assertEqual(body["conflict"], 1)
        self.assertEqual(self._mark(), "present")
        self.assertEqual(self._open(), ["absent|"])  # itmir — siyahıda qalır

    def test_page_that_saw_the_latest_value_writes_normally(self):
        answer = self._post([(self.today, "present", "", "")], **self._seen(_ms())).json()
        seen = self._seen(str(answer["server_now_ms"]))
        body = self._post([(self.today, "absent", "", "present|")], **seen).json()
        self.assertEqual((body["written"], body["conflict"]), (1, 0))
        self.assertEqual(self._mark(), "absent")

    def test_wrong_computer_clock_does_not_block_a_fresh_entry(self):
        """Saatı 2 saat irəli/geri olan kompüter: ``age__`` səhvdir, vərəqin gördüyü an doğrudur."""
        self._post([(self.today, "present", "", "")])
        extra = self._seen(_ms(5)) | self._age(self.today, 7200)
        self.assertEqual(self._post([(self.today, "absent", "", "present|")], **extra).json()["conflict"], 0)
        self.assertEqual(self._mark(), "absent")

    def test_send_the_page_gave_up_on_is_not_written(self):
        response = self._post([(self.today, "present", "", "")], until_ms=_ms(-1000))
        self.assertEqual((response.status_code, response.json()["code"]), (503, "expired"))
        self.assertNotIn("safe", response.json())  # brauzer qeydi özündə saxlayır
        self.assertIn("server_now_ms", response.json())
        self.assertIsNone(self._mark())
        self.assertEqual(self._rows(), [])
        self.assertEqual(self._post([(self.today, "present", "", "")], until_ms=_ms(20000)).status_code, 200)

    def test_bad_values_are_ignored(self):
        for bad in ("", "abc", "٣", "9" * 40, "-5"):
            self._post([(self.today, "present", "", "")], until_ms=bad, **self._seen(bad))
            self.assertEqual(self._mark(), "present")

    def test_page_carries_the_server_time(self):
        before = int(timezone.now().timestamp() * 1000)
        from django.urls import reverse

        html = self._client(self.teacher).get(reverse("registrar:journal_detail", args=[self.offering.pk])).content
        stamp = int(html.decode().split('data-jd-seen="')[1].split('"')[0])
        self.assertTrue(before <= stamp <= int(timezone.now().timestamp() * 1000))


# Baza sinfinin öz testləri öz faylında işləyir.
for _name in [name for name in dir(_Base) if name.startswith("test_") and name not in vars(ServerClockTests)]:
    setattr(ServerClockTests, _name, None)
del _Base, _name

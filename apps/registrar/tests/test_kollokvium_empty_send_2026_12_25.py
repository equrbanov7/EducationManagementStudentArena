"""2026-12-25: Midterm xanasında cavabı itmiş BOŞ göndəriş (balın silinməsi) — sonrakı yazı itməməlidir.

Ssenari: vərəq 15 görür, müəllim xananı boşaldır (server balı SİLİR), cavab yolda itir, müəllim yenidən bal yazır.
Əvvəl klient boş göndərişi ``korigsent__``-də saxlamırdı: server bazadakı boş xananı «başqası dəyişib» sayır və yeni
balı toqquşma kimi rədd edirdi; əvvəlki bala (15) qayıdış isə heç göndərilmirdi (ekranda 15, bazada boş).

İndi boş göndəriş ``korigsent__``-də ``-`` kimi gəlir və bazada bal YOXDURSA vərəqin öz silməsi kimi tanınır.
``-`` başqasının yazdığı balın üstünə yazmağa və ya onu silməyə icazə vermir.
"""

from __future__ import annotations

from decimal import Decimal

from django.test import TestCase

from apps.registrar import kollokvium_version
from apps.registrar.tests import test_kollokvium_stale_guard_2026_12_09 as stale_guard


class KollokviumEmptySendTest(TestCase):
    # Əsas sinfin qurğusu və köməkçiləri (testləri burada təkrar işləmir).
    _base = stale_guard.KollokviumStaleGuardTest
    _client, _x, _post, _set, _score = _base._client, _base._x, _base._post, _base._set, _base._score

    @classmethod
    def setUpTestData(cls):
        cls._base.setUpTestData.__func__(cls)

    def _send(self, score, seen, sent=None, **extra):
        key = self._x()
        data = {f"kscore__{key}": score, f"korig__{key}": seen}
        if sent is not None:
            data[f"korigsent__{key}"] = sent
        return self._post(data | extra).json()

    def test_matches_any_knows_the_empty_send(self):
        self.assertTrue(kollokvium_version.matches_any(None, "15", "-"))
        self.assertTrue(kollokvium_version.matches_any(None, "15", "12;-"))
        self.assertFalse(kollokvium_version.matches_any(None, "15", ""))
        self.assertFalse(kollokvium_version.matches_any(None, "15", "12"))
        self.assertFalse(kollokvium_version.matches_any(Decimal("18"), "15", "-"))
        self.assertFalse(kollokvium_version.matches_any(Decimal("0"), "15", "-"))  # 0 bal boş deyil

    def test_score_written_after_own_lost_clear_is_saved(self):
        """15 → boş (yazıldı, cavab itdi) → 12: toqquşma deyil, jurnalda 12."""
        self._set(self.enrollment, "15")
        self.assertEqual(self._send("", "15")["conflict_cells"], [])
        self.assertIsNone(self._score(self.enrollment))
        body = self._send("12", "15", "-")
        self.assertEqual((body["conflict_cells"], body["written"]), ([], 1))
        self.assertEqual(self._score(self.enrollment), Decimal("12"))

    def test_without_the_marker_the_same_write_is_a_conflict(self):
        """Köhnə klient (``-`` yoxdur): bazadakı boş xana kimin sildiyi bilinmir — əvvəlki qayda dəyişməyib."""
        self._send("", "15")
        body = self._send("12", "15")
        self.assertEqual(body["conflict_cells"], [self._x()])
        self.assertIsNone(self._score(self.enrollment))

    def test_return_to_the_seen_score_after_own_lost_clear_is_written(self):
        """15 → boş (yazıldı, cavab itdi) → yenə 15: ekranda 15-dir, bazada da 15 olmalıdır."""
        self._set(self.enrollment, "15")
        self._send("", "15")
        self.assertIsNone(self._score(self.enrollment))
        body = self._send("15", "15", "-")
        self.assertEqual((body["conflict_cells"], body["written"]), ([], 1))
        self.assertEqual(self._score(self.enrollment), Decimal("15"))

    def test_clear_that_never_arrived(self):
        """Sorğunun özü itib (bazada hələ 15): yeni bal yazılır, 15-ə qayıdış dəyişiklik deyil, təkrar silmə silir."""
        self._set(self.enrollment, "15")
        body = self._send("15", "15", "-")
        self.assertEqual((body["conflict_cells"], body["written"]), ([], 0))
        self.assertEqual(self._score(self.enrollment), Decimal("15"))
        body = self._send("12", "15", "-")
        self.assertEqual((body["conflict_cells"], body["written"]), ([], 1))
        self.assertEqual(self._score(self.enrollment), Decimal("12"))
        body = self._send("", "12", "-")
        self.assertEqual(body["conflict_cells"], [])
        self.assertIsNone(self._score(self.enrollment))

    def test_retry_of_the_clear_itself_is_success(self):
        self._set(self.enrollment, "15")
        self._send("", "15")
        body = self._send("", "15", "-")
        self.assertEqual((body["conflict_cells"], body["skipped"], body["rejected"]), ([], 0, 0))
        self.assertIsNone(self._score(self.enrollment))

    def test_marker_does_not_overwrite_or_delete_someone_elses_score(self):
        """Mən sildim (cavab itdi), sonra başqa cihaz 18 yazdı: ``-`` 18-in üstünə yazmır və onu silmir."""
        self._set(self.enrollment, "18")
        key = self._x()
        for value in ("12", "15", "", "0"):
            body = self._send(value, "15", "-")
            self.assertEqual((value, body["conflict_cells"], self._score(self.enrollment)), (value, [key], 18))
        # Vərəq xananı BOŞ görüb, toxunmayıb — ``-`` olsa da boş dəyər heç nə silmir.
        body = self._send("", "", "-")
        self.assertEqual((body["conflict_cells"], self._score(self.enrollment)), ([], 18))

    def test_late_old_clear_does_not_delete_the_newer_score(self):
        """Yavaş şəbəkə: silmə sorğusu yeni baldan SONRA çatır — yeni bal qalır."""
        self._set(self.enrollment, "15")
        self._send("12", "15", "-")  # yeni bal əvvəl çatdı
        body = self._send("", "15")  # köhnə silmə sonra
        self.assertEqual(body["conflict_cells"], [self._x()])
        self.assertEqual(self._score(self.enrollment), Decimal("12"))

    def test_clear_after_own_lost_score_then_new_score(self):
        """boş → 12 (cavab itdi) → boş (cavab itdi) → 18: hər addım müəllimin öz yazısıdır."""
        key = self._x()
        self._send("12", "")
        body = self._send("", "", "12", **{f"age__{key}": "0"})
        self.assertEqual(body["conflict_cells"], [])
        self.assertIsNone(self._score(self.enrollment))
        body = self._send("18", "", "12;-")
        self.assertEqual((body["conflict_cells"], body["written"]), ([], 1))
        self.assertEqual(self._score(self.enrollment), Decimal("18"))

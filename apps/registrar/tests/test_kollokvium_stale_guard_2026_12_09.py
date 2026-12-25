"""Audit 2026-12-09 (HIGH): Midterm/kollokvium tabında köhnə vərəq daha yeni balı silməməlidir.

Ssenari: müəllim tabı 10:00-da açır (X boş), 10:05-də başqa cihazdan X=15 yazılır, 10:10-da köhnə vərəqdən Y yadda
saxlananda X="" gedirdi və 15 SİLİNİRDİ. İndi hər xana «gördüyüm dəyər»i (``korig__``) aparır:

* toxunulmamış xana (göndərilən = gördüyüm) yazılmır — boş dəyər yalnız vərəq DOLU dəyər görübsə silir;
* bazadakı bal gördüyümdən fərqlidirsə xana yazılmır, ``conflict_cells``-də qaytarılır (tam POST-da xəbərdarlıq);
* cavabı itmiş sorğunun təkrarı (bazada onsuz da göndərilən dəyər) uğurdur; ``korigsent__`` öz yazımı tanıdır;
* ``korig__`` gəlməyən köhnə klientin boş dəyəri heç nə silmir.
"""

from __future__ import annotations

import datetime
from decimal import Decimal

from django.contrib.messages import get_messages
from django.test import Client, TestCase
from django.urls import reverse
from django.utils import timezone

from apps.organizations.models import Membership
from apps.registrar import journal_extras, kollokvium_version, services
from apps.registrar.models import ComponentScore, KollokviumWindow, StudentAcademicRecord
from apps.registrar.tests.test_journal_rules import User, _setup_offering
from core.rls import bypass_rls


class KollokviumStaleGuardTest(TestCase):
    @classmethod
    def setUpTestData(cls):
        with bypass_rls():
            _setup_offering(cls, "kstale")
            cls.student2 = User.objects.create_user("kstale_s2", "kstale_s2@qku.edu.az", "pw")
            Membership.objects.create(
                user=cls.student2,
                organization=cls.org,
                role=cls.org.roles.get(name="student"),
                is_primary=True,
                is_active=True,
            )
            record = StudentAcademicRecord.objects.create(
                organization=cls.org,
                student=cls.student2,
                program=cls.program,
                curriculum=cls.curriculum,
                group=cls.group,
                admission_year=2026,
            )
            services.enroll_mandatory_subjects(record=record, period=cls.period, semester_number=1)
            cls.enrollment2 = cls.student2.enrollments.get()
            today = timezone.localdate()
            KollokviumWindow.objects.create(
                organization=cls.org,
                period=cls.period,
                k_index=0,
                opens_on=today - datetime.timedelta(days=1),
                closes_on=today + datetime.timedelta(days=5),
                is_active=True,
            )
            cls.midterm = journal_extras.ensure_kollokviums(cls.offering)[0]

    def _client(self):
        client = Client()
        client.force_login(self.teacher)
        session = client.session
        session["active_organization"] = self.org.slug
        session.save()
        return client

    def _x(self):
        return f"{self.midterm.id}__{self.enrollment.id}"

    def _y(self):
        return f"{self.midterm.id}__{self.enrollment2.id}"

    def _post(self, data, autosave=True):
        url = reverse("registrar:journal_kollokvium_save", args=[self.offering.id])
        payload = dict(data, autosave="1") if autosave else dict(data)
        return self._client().post(url, payload)

    def _set(self, enrollment, score):
        with bypass_rls():
            ComponentScore.objects.create(
                organization=self.org, component=self.midterm, enrollment=enrollment, score=Decimal(score)
            )

    def _score(self, enrollment):
        with bypass_rls():
            row = ComponentScore.objects.filter(component=self.midterm, enrollment=enrollment).first()
        return None if row is None else row.score

    def test_stale_full_post_does_not_wipe_newer_score(self):
        """10:00 vərəq (X boş) → 10:05 X=15 başqa cihazdan → 10:10 köhnə vərəqdən Y=12 «Yadda saxla»."""
        self._set(self.enrollment, "15")
        resp = self._post(
            {
                f"kscore__{self._x()}": "",
                f"korig__{self._x()}": "",
                f"kscore__{self._y()}": "12",
                f"korig__{self._y()}": "",
            },
            autosave=False,
        )
        self.assertEqual(resp.status_code, 302)
        self.assertEqual(self._score(self.enrollment), Decimal("15"))
        self.assertEqual(self._score(self.enrollment2), Decimal("12"))

    def test_stale_value_is_refused_as_conflict_cell(self):
        self._set(self.enrollment, "15")
        resp = self._post({f"kscore__{self._x()}": "9", f"korig__{self._x()}": ""})
        body = resp.json()
        self.assertTrue(body["ok"])
        self.assertEqual(body["written"], 0)
        self.assertEqual(body["conflict_cells"], [self._x()])
        self.assertEqual(body["skipped"], 0)
        self.assertEqual(self._score(self.enrollment), Decimal("15"))

    def test_stale_full_post_reports_conflict_message(self):
        self._set(self.enrollment, "15")
        resp = self._post({f"kscore__{self._x()}": "9", f"korig__{self._x()}": ""}, autosave=False)
        texts = [str(m) for m in get_messages(resp.wsgi_request)]
        self.assertTrue(any("başqa vərəqdə və ya cihazda" in text for text in texts), texts)
        self.assertEqual(self._score(self.enrollment), Decimal("15"))

    def test_stale_clear_does_not_delete_newer_score(self):
        self._set(self.enrollment, "15")
        resp = self._post({f"kscore__{self._x()}": "", f"korig__{self._x()}": "10"})
        self.assertEqual(resp.json()["conflict_cells"], [self._x()])
        self.assertEqual(self._score(self.enrollment), Decimal("15"))

    def test_clearing_the_value_i_saw_deletes(self):
        self._set(self.enrollment, "15")
        resp = self._post({f"kscore__{self._x()}": "", f"korig__{self._x()}": "15"})
        self.assertEqual(resp.json()["written"], 0)  # silmə «yazılan bal» sayılmır (əvvəlki kimi)
        self.assertEqual(resp.json()["conflict_cells"], [])
        self.assertIsNone(self._score(self.enrollment))

    def test_matching_orig_writes_and_keeps_audit_path(self):
        self._set(self.enrollment, "15")
        resp = self._post({f"kscore__{self._x()}": "18", f"korig__{self._x()}": "15"})
        self.assertEqual(resp.json()["written"], 1)
        self.assertEqual(self._score(self.enrollment), Decimal("18"))

    def test_retry_after_lost_response_is_success(self):
        """Sorğu serverə çatıb yazılıb, cavab itib; vərəq hələ köhnə orig ilə təkrar göndərir."""
        self._set(self.enrollment, "15")
        resp = self._post({f"kscore__{self._x()}": "15", f"korig__{self._x()}": ""})
        body = resp.json()
        self.assertEqual(body["conflict_cells"], [])
        self.assertEqual(body["skipped"], 0)
        self.assertEqual(self._score(self.enrollment), Decimal("15"))

    def test_own_lost_send_is_not_a_conflict(self):
        self._set(self.enrollment, "15")
        resp = self._post(
            {
                f"kscore__{self._x()}": "18",
                f"korig__{self._x()}": "",
                f"korigsent__{self._x()}": "12;15",
                f"age__{self._x()}": "0",
            }
        )
        self.assertEqual(resp.json()["conflict_cells"], [])
        self.assertEqual(self._score(self.enrollment), Decimal("18"))

    def test_lost_send_cannot_authorize_old_clear_or_overwrite(self):
        self._set(self.enrollment, "15")
        key = self._x()
        for value in ("", "13", "0"):
            for timing in ({}, {f"age__{key}": "60"}):
                data = {f"kscore__{key}": value, f"korig__{key}": "", f"korigsent__{key}": "12;15"}
                body = self._post(data | timing).json()
                self.assertEqual((body["conflict_cells"], self._score(self.enrollment)), ([key], 15))
        self._post({f"kscore__{key}": "14"})
        self.assertEqual(self._score(self.enrollment), 15)

    def test_legacy_client_without_orig_never_clears(self):
        self._set(self.enrollment, "15")
        self._post({f"kscore__{self._x()}": "", f"kscore__{self._y()}": "7"})
        self.assertEqual(self._score(self.enrollment), Decimal("15"))
        self.assertEqual(self._score(self.enrollment2), Decimal("7"))

    def test_page_renders_orig_field_per_editable_cell(self):
        self._set(self.enrollment, "15")
        page = self._client().get(reverse("registrar:journal_detail", args=[self.offering.id]), {"jt": "kollokvium"})
        self.assertContains(page, f'name="korig__{self._x()}"')
        self.assertContains(page, 'value="15" data-jd-orig')

    def test_score_changed_and_returned_elsewhere_after_the_page_saw_it(self):
        """2026-12-24: başqa cihaz balı dəyişib geri qaytarıb — dəyər eynidir, amma vərəq köhnədir (server saatı)."""
        import time

        self._set(self.enrollment, "12")
        key = self._x()
        fresh = str(int(time.time() * 1000) + 5)
        stale = str(int(time.time() * 1000) - 60000)
        body = self._post({f"kscore__{key}": "15", f"korig__{key}": "12", f"kseen__{key}": stale}).json()
        self.assertEqual((body["conflict"], self._score(self.enrollment)), (1, 12))
        body = self._post({f"kscore__{key}": "15", f"korig__{key}": "12", f"kseen__{key}": fresh}).json()
        self.assertEqual((body["conflict"], self._score(self.enrollment)), (0, 15))


class KollokviumVerdictTest(TestCase):
    def test_verdicts(self):
        v = kollokvium_version.verdict
        self.assertEqual(v({"score": "", "expected": ""}, Decimal("15")), "unchanged")
        self.assertEqual(v({"score": "", "expected": "15"}, Decimal("15")), "ok")
        self.assertEqual(v({"score": "", "expected": "15"}, None), "unchanged")
        self.assertEqual(v({"score": "9", "expected": ""}, Decimal("15")), "conflict")
        self.assertEqual(v({"score": "12,5", "expected": "12"}, Decimal("12")), "ok")
        # Sahib 2026-12-23: 15 yazılıb, cavab itib, müəllim «—»-ə qaytarıb — ekranda boş, bazada 15 qalmasın.
        self.assertEqual(v({"score": "", "expected": "", "expected_sent": "15"}, Decimal("15")), "ok")
        self.assertEqual(v({"score": "", "expected": "", "expected_sent": "12"}, Decimal("15")), "unchanged")
        self.assertEqual(v({"score": ""}, Decimal("15")), "unchanged")
        self.assertEqual(v({"score": "7"}, None), "ok")

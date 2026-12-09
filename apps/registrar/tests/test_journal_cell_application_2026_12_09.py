"""Sahib 2026-12-09 — kilidli jurnal xanasından «RİM-ə müraciət yaz» boş gəlməsin.

«kabinetdə kiminsə q/b-ni düzəltdirmək üçün RİM-ə müraciət et edəndə həmin tələbə ya da nəyə vurub edirsə onun
infosu da gəlmiş olsun — belə boş gəlir».

Kilidlənən qaydalar:

* öz jurnalının xanası → mövzu + mətn: tələbə (ad, kod), qrup, jurnal, dərs tarixi + növü, xana, hazırkı qeyd;
* BAŞQA müəllimin jurnalı, səhv / yad id-lər → heç nə doldurulmur (forma adi boş açılır);
* URL-də yalnız id-lər var — ad, kod URL-ə düşmür (mətni server qurur);
* kabinet fraqmenti mətni `data-new-subject` / `data-new-body`-yə yazır; jurnal başqasınındırsa boşdur;
* jurnal forması keçid üçün açılışın id-sini daşıyır (`data-jd-lock-offering`).
"""

from __future__ import annotations

from datetime import timedelta
from decimal import Decimal
from urllib.parse import urlencode

from django.contrib.auth import get_user_model
from django.test import Client, TestCase, override_settings
from django.urls import reverse
from django.utils import timezone

from apps.accounts.models import UserProfile
from apps.organizations.models import Membership
from apps.registrar import gradebook
from apps.registrar.journal_cell_application import cell_application_prefill
from apps.registrar.models import LessonKind, LessonMark
from apps.registrar.tests.test_journal_rules import _setup_offering
from core.rls import bypass_rls

User = get_user_model()


def _params(offering, lesson, enrollment):
    return {"jo": str(offering.id), "jl": str(lesson.id), "je": str(enrollment.id)}


@override_settings(UNIVERSITY_MODE=True)
class CellApplicationPrefillTest(TestCase):
    @classmethod
    def setUpTestData(cls):
        with bypass_rls():
            _setup_offering(cls, "jca")
            cls.student.first_name, cls.student.last_name = "Aysel", "Məmmədova"
            cls.student.save(update_fields=["first_name", "last_name"])
            UserProfile.objects.filter(user=cls.student).update(institutional_identifier="QKU-7788")
            cls.lesson = gradebook.create_lesson(
                offering=cls.offering,
                date=timezone.localdate() - timedelta(days=2),
                created_by=cls.teacher,
                kind=LessonKind.SEMINAR,
            )
            cls.other_lesson = gradebook.create_lesson(
                offering=cls.offering, date=timezone.localdate(), created_by=cls.teacher, kind=LessonKind.LECTURE
            )
            gradebook.save_marks(
                offering=cls.offering,
                entries=[{"lesson_id": cls.lesson.id, "enrollment_id": cls.enrollment.id, "status": "absent"}],
                by_user=cls.teacher,
            )
            cls.stranger = User.objects.create_user("jca_stranger", "jca_stranger@qku.edu.az", "pw")
            Membership.objects.create(
                user=cls.stranger,
                organization=cls.org,
                role=cls.org.roles.get(name="teacher"),
                is_primary=True,
                is_active=True,
            )

    def _prefill(self, user, **override):
        params = _params(self.offering, self.lesson, self.enrollment)
        params.update(override)
        with bypass_rls():
            return cell_application_prefill(user, self.org, params)

    def test_own_journal_cell_fills_subject_and_body(self):
        prefill = self._prefill(self.teacher)
        date = self.lesson.date.strftime("%d.%m.%Y")
        self.assertIn("Məmmədova Aysel", prefill["subject"])
        self.assertIn(self.subject.name, prefill["subject"])
        self.assertIn(date, prefill["subject"])
        body = prefill["body"]
        self.assertIn("Tələbə: Məmmədova Aysel", body)
        self.assertIn("Tələbə kodu: QKU-7788", body)
        self.assertIn("Qrup: JR-101", body)
        self.assertIn(f"Jurnal: {self.subject.name} — JR-101", body)
        self.assertIn(f"Dərs: {date}, {self.lesson.get_kind_display()}", body)
        self.assertIn("davamiyyət və bal", body)
        self.assertIn("Hazırkı qeyd: q/b", body)
        self.assertIn("Düzgün qeyd:", body)
        self.assertGreaterEqual(len(body), 20)  # müraciətin minimum mətn həddi

    def test_score_and_empty_cells_show_their_current_value(self):
        with bypass_rls():
            LessonMark.objects.filter(lesson=self.lesson).update(status="present", score=Decimal("7.50"))
        self.assertIn("Hazırkı qeyd: i/e, 7.5 bal", self._prefill(self.teacher)["body"])
        empty = self._prefill(self.teacher, jl=str(self.other_lesson.id))
        self.assertIn("Hazırkı qeyd: boş (—)", empty["body"])
        self.assertIn("davamiyyət (q/b, i/e)", empty["body"])

    def test_someone_elses_journal_fills_nothing(self):
        self.assertIsNone(self._prefill(self.stranger))
        self.assertIsNone(self._prefill(self.student))

    def test_wrong_or_foreign_ids_fill_nothing(self):
        self.assertIsNone(self._prefill(self.teacher, jo="not-an-id"))
        self.assertIsNone(self._prefill(self.teacher, jl=str(self.enrollment.id)))
        self.assertIsNone(self._prefill(self.teacher, je=str(self.lesson.id)))
        self.assertIsNone(self._prefill(self.teacher, je=""))

    # ── Kabinet: Müraciətlər fraqmenti ─────────────────────────────────────
    def _fragment(self, user, params):
        client = Client()
        client.force_login(user)
        session = client.session
        session["active_organization"] = self.org.slug
        session.save()
        url = reverse("accounts:profile_section_fragment", kwargs={"section": "applications"})
        query = urlencode({"new_kind": "texniki", **params})
        return client.get(f"{url}?{query}", HTTP_X_REQUESTED_WITH="XMLHttpRequest").json()["html"]

    def test_fragment_carries_prefill_only_for_the_journal_owner(self):
        params = _params(self.offering, self.lesson, self.enrollment)
        html = self._fragment(self.teacher, params)
        self.assertIn('data-new-kind="texniki"', html)
        self.assertIn('data-new-subject="Jurnal düzəlişi: Məmmədova Aysel', html)
        self.assertIn("Tələbə kodu: QKU-7788", html)
        stranger = self._fragment(self.stranger, params)
        self.assertIn('data-new-subject=""', stranger)
        self.assertIn('data-new-body=""', stranger)
        self.assertNotIn("Məmmədova", stranger)

    def test_journal_grid_form_carries_the_offering_id_not_names(self):
        with bypass_rls():
            LessonMark.objects.filter(lesson=self.lesson).update(
                created_at=timezone.now() - timedelta(days=3), entered_by=self.teacher
            )
        client = Client()
        client.force_login(self.teacher)
        session = client.session
        session["active_organization"] = self.org.slug
        session.save()
        html = client.get(reverse("registrar:journal_detail", args=[self.offering.id])).content.decode()
        self.assertIn(f'data-jd-lock-offering="{self.offering.id}"', html)
        self.assertIn(f'id="jd-lesson-{self.lesson.id}"', html)
        self.assertIn(f'data-jd-enrollment="{self.enrollment.id}"', html)
        self.assertIn("data-jd-lock=", html)

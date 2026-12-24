"""Jurnal siyahısının «TƏLƏBƏ» seçicisi (sahib 2026-12-24)."""

from django.contrib.auth import get_user_model
from django.urls import reverse

from apps.organizations.models import Membership
from apps.registrar.models import CourseOffering, Enrollment
from core.rls import bypass_rls

from .test_journal_list_teacher_search import JournalListTeacherSearchTest as _Base

User = get_user_model()


class JournalListStudentSearchTest(_Base):
    # Baza sinifdən yalnız məlumat lazımdır — onun testləri öz faylında işləyir.
    for _name in [name for name in dir(_Base) if name.startswith("test_")]:
        locals()[_name] = None
    del _name

    @classmethod
    def setUpTestData(cls):
        super().setUpTestData()
        with bypass_rls():
            cls.student = User.objects.create_user(
                "jls_ramil", "jls_ramil@qku.edu.az", "pw", first_name="Ramilə", last_name="Rüstəmova"
            )
            Membership.objects.create(
                user=cls.student,
                organization=cls.org,
                role=cls.org.roles.get(name="student"),
                is_primary=True,
                is_active=True,
            )
            cls.student.profile.patronymic = "Elçin"
            cls.student.profile.fin = "7ABC1D2"
            cls.student.profile.save()
            offerings = {
                name: CourseOffering.objects.get(organization=cls.org, instructor=teacher)
                for name, teacher in cls.teachers.items()
            }
            cls.own, cls.guest, cls.dropped, cls.foreign = (
                offerings[key] for key in ("jlt_firuze", "jlt_aide", "jlt_shahla", "jlt_other")
            )

            def enroll(offering, **extra):
                Enrollment.objects.create(organization=cls.org, student=cls.student, offering=offering, **extra)

            enroll(cls.own)
            enroll(cls.guest, source_group=cls.own.group)  # alt qrupdan əlavə
            enroll(cls.dropped, status=Enrollment.Status.DROPPED)
            enroll(cls.foreign)  # başqa fakültənin jurnalı

    def _students(self, user, q=""):
        self.client.force_login(user)
        response = self.client.get(reverse("registrar:journal_list_students"), {"q": q})
        self.assertEqual(response.status_code, 200)
        return response.json()["results"]

    def _listed(self, user, student):
        self.client.force_login(user)
        response = self.client.get(reverse("registrar:journal_list"), {"student": student})
        self.assertEqual(response.status_code, 200)
        return response, {offering.pk for offering in response.context["offerings"]}

    def test_found_by_name_patronymic_username_and_full_fin(self):
        for query in ("rustem", "Ramilə Rüstəmova", "elcin", "jls_ramil", "7abc1d2"):
            with self.subTest(query=query):
                rows = self._students(self.corrector, query)
                self.assertEqual([row["text"] for row in rows], ["Rüstəmova Ramilə Elçin · jls_ramil"])
                self.assertEqual(rows[0]["id"], str(self.student.pk))

    def test_partial_fin_never_matches(self):
        self.assertEqual(self._students(self.corrector, "7ABC1D"), [])

    def test_fin_based_username_is_neither_shown_nor_found_by_part(self):
        User.objects.filter(pk=self.student.pk).update(username="st.fin.7abc1d2")
        self.assertEqual(self._students(self.corrector, "st.fin.7ab"), [])
        for query in ("rustem", "st.fin.7abc1d2"):
            with self.subTest(query=query):
                rows = self._students(self.corrector, query)
                self.assertEqual([row["text"] for row in rows], ["Rüstəmova Ramilə Elçin"])

    def test_every_active_journal_of_the_student_is_listed(self):
        response, listed = self._listed(self.corrector, self.student.pk)
        self.assertEqual(listed, {self.own.pk, self.guest.pk, self.foreign.pk})
        self.assertTrue(response.context["journal_has_filters"])
        self.assertContains(response, "Rüstəmova Ramilə Elçin")

    def test_scope_is_the_lists_own_scope(self):
        _response, listed = self._listed(self.coordinator, self.student.pk)
        self.assertEqual(listed, {self.own.pk, self.guest.pk})
        self.assertEqual(self._students(self.teachers["jlt_firuze"], "rustem"), [])

    def test_bad_or_unknown_id_gives_an_empty_list(self):
        for value in ("abc", "999999999"):
            with self.subTest(value=value):
                self.assertEqual(self._listed(self.corrector, value)[1], set())


del _Base

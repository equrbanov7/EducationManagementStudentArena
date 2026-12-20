"""`/jurnal/` geniş görünüşünün «MÜƏLLİM» namizədləri — dərs müəllifləri alt-sorğusu TƏKRARSIZ olmalıdır (2026-12-20).

Hər dərs bir sətirdir: 300 min+ dərsin müəllifi cəmi bir neçə yüz nəfərdir. ``OR`` içindəki alt-sorğu təkrarlı
qalanda PostgreSQL onu ``work_mem``-ə sığdıra bilmir, hash-ləmir və HƏR istifadəçi sətri üçün başdan oxuyur
(QA klonunda bir sorğu 88 s). Sorğu SAYI dəyişmir — ona görə say büdcəsi testi bunu tutmur, burada forma qıfıllanır.
"""

import re

from django.contrib.auth import get_user_model
from django.db import connection
from django.test import RequestFactory, TestCase
from django.test.utils import CaptureQueriesContext
from django.utils import timezone

from apps.registrar.journal_list_lookup import teacher_search
from apps.registrar.journal_teacher_filters import teachers_for
from apps.registrar.models import CourseOffering, Lesson
from apps.registrar.page_contexts import journal_list_context
from apps.workload.tests.factories import TEACHER_PERMS, activate_member, make_org, make_structure

User = get_user_model()

AUTHORS = re.compile(r'SELECT (DISTINCT )?\w+\."instructor_id"[^()]*? FROM "registrar_lesson"')


class JournalListTeacherQueryTests(TestCase):
    @classmethod
    def setUpTestData(cls):
        cls.org = make_org("jl-authors")
        cls.admin = User.objects.create_user("jl-authors-admin", is_superuser=True)
        cls.owner = User.objects.create_user("jl-authors-owner", first_name="Sahib", last_name="Müəllim")
        cls.author = User.objects.create_user("jl-authors-author", first_name="Müəllif", last_name="Müəllim")
        cls.outside = User.objects.create_user("jl-authors-outside")
        cls.idle = User.objects.create_user("jl-authors-idle")
        for user in (cls.owner, cls.author, cls.outside, cls.idle):
            activate_member(cls.org, user, "teacher", permissions=TEACHER_PERMS)
        cls.offering = cls._offering("JA", cls.owner)
        other = cls._offering("JB", None)
        CourseOffering.objects.filter(pk=other.pk).update(is_active=False)
        cls._lessons(cls.offering, cls.author, 6)
        cls._lessons(cls.offering, None, 2)
        cls._lessons(other, cls.outside, 1)

    @classmethod
    def _offering(cls, code, instructor):
        stack = make_structure(cls.org, code=code)
        return CourseOffering.objects.create(
            organization=cls.org,
            subject=stack["subject"],
            group=stack["group"],
            period=stack["period"],
            instructor=instructor,
        )

    @classmethod
    def _lessons(cls, offering, instructor, count):
        for index in range(count):
            Lesson.objects.create(
                organization=cls.org,
                offering=offering,
                date=timezone.localdate() - timezone.timedelta(days=index),
                instructor=instructor,
            )

    def request(self, **params):
        request = RequestFactory().get("/jurnal/", params)
        request.user = self.admin
        request.organization = self.org
        return request

    def assert_authors_distinct(self, queries):
        found = [match for query in queries for match in AUTHORS.finditer(query["sql"])]
        self.assertTrue(found, "dərs müəllifləri alt-sorğusu tapılmadı — test formanı artıq yoxlamır")
        for match in found:
            self.assertTrue(match.group(1), f"təkrarlı müəllif alt-sorğusu: {match.group(0)}")

    def test_list_page_reads_lesson_authors_distinct(self):
        with CaptureQueriesContext(connection) as queries:
            data = journal_list_context(self.admin, self.request(year=""))
        self.assertTrue(data["journal_is_broad"])
        self.assertEqual({row["value"] for row in data["journal_teachers"]}, {str(self.owner.pk), str(self.author.pk)})
        self.assert_authors_distinct(queries.captured_queries)

    def test_teacher_picker_reads_lesson_authors_distinct(self):
        with CaptureQueriesContext(connection) as queries:
            response = teacher_search(self.request(q="müəllif"))
        self.assertContains(response, f'"id": "{self.author.pk}"')
        self.assert_authors_distinct(queries.captured_queries)

    def test_candidates_are_unchanged_and_not_repeated(self):
        scope = CourseOffering.objects.filter(organization=self.org, is_active=True)
        # Müəllif 6 dərslə bir dəfə; müəllifsiz dərs, əhatədən kənar açılışın müəllifi və dərssiz istifadəçi yoxdur.
        self.assertEqual(
            sorted(teachers_for(scope).values_list("pk", flat=True)), sorted([self.owner.pk, self.author.pk])
        )

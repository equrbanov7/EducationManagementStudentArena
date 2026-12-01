"""Kurs statistikası + «Bəyən» (sahib 2026-12-02).

* baxış qeydi: (kurs, istifadəçi, gün) üzrə tək sətir; 30 dəqiqəlik fasilədən qısa təkrar açılış ziyarət saymır;
  sahib, AJAX və view-as sayılmır;
* «Bəyən»: istifadəçi başına bir; sahib öz kursunu bəyənmir; kursu görə bilməyən bəyənə bilmir;
* kartlarda baxan / bəyənmə sayı (kataloq, «Kurslarım», tələbə kursları) — sorğu sayı kart sayından asılı deyil;
* statistika: müəllim yalnız öz kursunu (+ şəxs siyahısı), rəhbərlik əhatəni (yalnız aqreqat), tələbə heç birini.
"""

from __future__ import annotations

from datetime import timedelta

from django.contrib.auth import get_user_model
from django.db import connection
from django.test.utils import CaptureQueriesContext
from django.urls import reverse
from django.utils import timezone

from apps.accounts.models import ProfileRole
from apps.courses.engagement import VISIT_GAP
from apps.courses.models import Course, CourseLike, CourseMembership, CourseViewDay

from .test_subject_share_oversight_2026_12_01 import _CatalogBase

User = get_user_model()


class _EngagementBase(_CatalogBase):
    def setUp(self):
        super().setUp()
        self.course.status = "published"
        self.course.unit = self.chair
        self.course.save()
        CourseMembership.objects.create(course=self.course, user=self.student, role="student", group_name="636/2 az")
        # `self.teacher` təşkilatın sahibidir (bütün təşkilat əhatəsi) — adi müəllim ayrıca.
        self.plain = User.objects.create_user("ce_plain", "ce_plain@example.com", "pw")
        self._join(self.plain, ProfileRole.TEACHER, "teacher")

    def _like(self, course, action=None):
        data = {"action": action} if action else {}
        return self.client.post(reverse("courses:course_like", args=[course.pk]), data)


class ViewTrackingTest(_EngagementBase):
    def test_member_view_is_recorded_once_per_day_and_refresh_is_not_a_visit(self):
        self._login(self.student)
        self.assertEqual(self._dashboard(self.course).status_code, 200)
        self.assertEqual(self._dashboard(self.course).status_code, 200)
        row = CourseViewDay.objects.get(course=self.course, user=self.student)
        self.assertEqual((row.views, row.organization_id, row.day), (1, self.org.pk, timezone.localdate()))

        CourseViewDay.objects.filter(pk=row.pk).update(last_viewed_at=timezone.now() - VISIT_GAP - timedelta(minutes=1))
        self._dashboard(self.course)
        row.refresh_from_db()
        self.assertEqual(row.views, 2)
        self.assertEqual(CourseViewDay.objects.filter(course=self.course).count(), 1)

    def test_owner_and_ajax_requests_are_not_recorded(self):
        self._login(self.teacher)
        self.assertEqual(self._dashboard(self.course).status_code, 200)
        self._login(self.student)
        self.client.get(
            reverse("courses:course_dashboard", args=[self.course.pk]), HTTP_X_REQUESTED_WITH="XMLHttpRequest"
        )
        self.assertFalse(CourseViewDay.objects.filter(course=self.course).exists())

    def test_view_as_is_not_recorded(self):
        from apps.courses.engagement import should_record_view

        request = type(
            "Req", (), {"user": self.student, "method": "GET", "META": {}, "is_view_as": True}
        )()  # view-as: request.user hədəfdir, baxan isə başqa şəxsdir
        self.assertFalse(should_record_view(request, self.course))

    def test_denied_viewer_is_not_recorded(self):
        self._login(self.outsider)
        self.assertEqual(self._dashboard(self.course).status_code, 403)
        self.assertFalse(CourseViewDay.objects.exists())


class LikeTest(_EngagementBase):
    def test_like_is_unique_idempotent_and_reversible(self):
        self._login(self.student)
        self.assertEqual(self._like(self.course, "like").json(), {"ok": True, "liked": True, "like_count": 1})
        self.assertEqual(self._like(self.course, "like").json()["like_count"], 1)
        self.assertEqual(CourseLike.objects.filter(course=self.course).count(), 1)
        self.assertEqual(self._like(self.course).json(), {"ok": True, "liked": False, "like_count": 0})
        self.assertEqual(self._like(self.course).json()["liked"], True)
        like = CourseLike.objects.get(course=self.course, user=self.student)
        self.assertEqual(like.organization_id, self.org.pk)

    def test_owner_cannot_like_own_course(self):
        self._login(self.teacher)
        response = self._like(self.course, "like")
        self.assertEqual(response.status_code, 400)
        self.assertFalse(CourseLike.objects.exists())

    def test_user_who_cannot_see_course_cannot_like(self):
        self._login(self.outsider)
        self.assertEqual(self._like(self.course, "like").status_code, 403)
        self.course.status = "draft"
        self.course.save()
        self._login(self.student)
        self.assertEqual(self._like(self.course, "like").status_code, 403)
        self.assertFalse(CourseLike.objects.exists())

    def test_open_course_visitor_can_like_and_get_is_rejected(self):
        self.course.visibility = Course.VISIBILITY_UNIVERSITY
        self.course.save()
        self._login(self.outsider)
        self.assertEqual(self._like(self.course, "like").json()["like_count"], 1)
        self.assertEqual(self.client.get(reverse("courses:course_like", args=[self.course.pk])).status_code, 405)

    def test_dashboard_header_shows_counts_and_like_button(self):
        CourseLike.objects.create(course=self.course, user=self.plain, organization=self.org)
        self._login(self.student)
        response = self._dashboard(self.course)
        self.assertEqual(response.context["engagement"]["likes"], 1)
        self.assertTrue(response.context["engagement"]["can_like"])
        self.assertFalse(response.context["can_view_stats"])
        html = response.content.decode()
        self.assertIn("data-course-like", html)
        self.assertIn(reverse("courses:course_like", args=[self.course.pk]), html)
        self.assertNotIn(reverse("courses:course_stats", args=[self.course.pk]), html)
        self.assertNotIn("ce_plain", html)  # kim bəyənib — tələbəyə göstərilmir

        self._login(self.teacher)
        owner = self._dashboard(self.course)
        self.assertFalse(owner.context["engagement"]["can_like"])
        self.assertIn(reverse("courses:course_stats", args=[self.course.pk]), owner.content.decode())


class CardCountsTest(_EngagementBase):
    def _seed(self, course, viewers=(), likers=()):
        today = timezone.localdate()
        for user in viewers:
            CourseViewDay.objects.create(organization=self.org, course=course, user=user, day=today)
            CourseViewDay.objects.create(organization=self.org, course=course, user=user, day=today - timedelta(days=1))
        for user in likers:
            CourseLike.objects.create(organization=self.org, course=course, user=user)

    def test_catalog_and_my_courses_cards_have_counts(self):
        self._seed(self.course, viewers=[self.student, self.plain], likers=[self.student])
        response = self.client.get(reverse("courses:catalog"))
        card = next(c for c in response.context["catalog"]["courses"] if c.pk == self.course.pk)
        self.assertEqual((card.card_viewer_count, card.card_like_count), (2, 1))
        self.assertIn('class="crs-eng"', response.content.decode())

        response = self.client.get(reverse("accounts:profile"), {"section": "my-courses"})
        card = next(c for c in response.context["my_courses_section"]["courses"] if c.pk == self.course.pk)
        self.assertEqual((card.card_viewer_count, card.card_like_count), (2, 1))
        self.assertIn(reverse("courses:analytics"), response.content.decode())

    def test_student_course_cards_have_counts(self):
        self._seed(self.course, viewers=[self.student], likers=[self.plain])
        self._login(self.student)
        response = self.client.get(reverse("accounts:profile"), {"section": "assigned-courses"})
        self.assertEqual(response.status_code, 200)
        card = next(c for c in response.context["assigned_courses"] if c.pk == self.course.pk)
        self.assertEqual((card.card_viewer_count, card.card_like_count), (1, 1))

    def _count(self, url, params=None):
        with CaptureQueriesContext(connection) as ctx:
            response = self.client.get(url, params or {})
        self.assertEqual(response.status_code, 200)
        return len(ctx.captured_queries)

    def test_card_lists_do_not_grow_queries_with_card_count(self):
        catalog = reverse("courses:catalog")
        profile = reverse("accounts:profile")
        self._count(catalog)  # isinmə (keşlər)
        self._count(profile, {"section": "my-courses"})
        base_catalog = self._count(catalog)
        base_mine = self._count(profile, {"section": "my-courses"})
        for n in range(4):
            extra = Course.objects.create(
                owner=self.teacher, title=f"Əlavə {n}", organization=self.org, status="published"
            )
            self._seed(extra, viewers=[self.student, self.plain], likers=[self.student])
        self.assertEqual(self._count(catalog), base_catalog)
        self.assertEqual(self._count(profile, {"section": "my-courses"}), base_mine)

        self._login(self.student)
        self._count(profile, {"section": "assigned-courses"})
        base_assigned = self._count(profile, {"section": "assigned-courses"})
        for n in range(3):
            extra = Course.objects.create(
                owner=self.teacher, title=f"Tələbə {n}", organization=self.org, status="published"
            )
            CourseMembership.objects.create(course=extra, user=self.student, role="student")
            self._seed(extra, viewers=[self.plain], likers=[self.plain])
        self.assertEqual(self._count(profile, {"section": "assigned-courses"}), base_assigned)


class StatsAccessTest(_EngagementBase):
    def setUp(self):
        super().setUp()
        self.own = Course.objects.create(owner=self.plain, title="Plain kursu", organization=self.org, status="draft")
        CourseMembership.objects.create(course=self.own, user=self.student, role="student", group_name="636/2 az")
        CourseViewDay.objects.create(
            organization=self.org, course=self.own, user=self.student, day=timezone.localdate(), views=3
        )

    def _stats(self, course, **params):
        return self.client.get(reverse("courses:course_stats", args=[course.pk]), params)

    def test_teacher_sees_own_course_stats_with_people(self):
        self._login(self.plain)
        response = self._stats(self.own)
        self.assertEqual(response.status_code, 200)
        stats = response.context["stats"]
        self.assertTrue(stats["can_see_people"])
        self.assertEqual((stats["students"], stats["opened"]), (1, 1))
        self.assertEqual([m.user_id for m in stats["member_page"].object_list], [self.student.pk])
        self.assertEqual(stats["groups"][0]["reach"], 100)
        self.assertEqual(self._stats(self.own, st_who="not_opened").context["stats"]["member_page"].paginator.count, 0)

    def test_teacher_cannot_open_other_teachers_stats(self):
        self._login(self.plain)
        self.assertEqual(self._stats(self.course).status_code, 403)

    def test_student_cannot_open_stats(self):
        self._login(self.student)
        self.assertEqual(self._stats(self.course).status_code, 403)
        self.course.visibility = Course.VISIBILITY_UNIVERSITY
        self.course.save()
        self._login(self.outsider)
        self.assertEqual(self._stats(self.course).status_code, 403)

    def test_overview_mine_lists_only_own_courses(self):
        self._login(self.plain)
        response = self.client.get(reverse("courses:analytics"))
        self.assertEqual(response.status_code, 200)
        stats = response.context["stats"]
        self.assertFalse(stats["is_scope"])
        self.assertEqual([row["pk"] for row in stats["rows"]], [self.own.pk])
        self.assertEqual(stats["rows"][0]["m_viewers"], 1)
        self.assertEqual(stats["rows"][0]["m_reach"], 100)
        # əhatəsi olmayan «scope» istəsə də öz kurslarını görür
        scoped = self.client.get(reverse("courses:analytics"), {"cs_view": "scope"}).context["stats"]
        self.assertEqual([row["pk"] for row in scoped["rows"]], [self.own.pk])

    def test_student_overview_is_empty(self):
        self._login(self.student)
        response = self.client.get(reverse("courses:analytics"))
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.context["stats"]["rows"], [])


class LeadershipOverviewTest(_EngagementBase):
    def setUp(self):
        super().setUp()
        self.other_course = Course.objects.create(
            owner=self.plain,
            title="Digər kafedra kursu",
            organization=self.org,
            status="published",
            unit=self.other_chair,
        )
        self.draft = Course.objects.create(
            owner=self.plain, title="Qaralama kurs", organization=self.org, status="draft", unit=self.chair
        )
        today = timezone.localdate()
        CourseViewDay.objects.create(organization=self.org, course=self.course, user=self.student, day=today, views=2)
        CourseLike.objects.create(organization=self.org, course=self.course, user=self.student)

    def test_rector_sees_all_published_aggregates(self):
        rector = self._staff("ce_rector", "rector", None)
        self._login(rector)
        response = self.client.get(reverse("courses:analytics"))
        stats = response.context["stats"]
        self.assertTrue(stats["is_scope"])
        ids = {row["pk"] for row in stats["rows"]}
        self.assertEqual(ids, {self.course.pk, self.other_course.pk})
        row = next(row for row in stats["rows"] if row["pk"] == self.course.pk)
        self.assertEqual((row["m_viewers"], row["m_views"], row["m_likes"], row["m_students"]), (1, 2, 1, 1))
        self.assertEqual({unit["name"] for unit in stats["units"]}, {self.chair.name, self.other_chair.name})
        self.assertEqual(stats["teachers"][0]["name"], self.teacher.username)

        course_stats = self.client.get(reverse("courses:course_stats", args=[self.course.pk]))
        self.assertEqual(course_stats.status_code, 200)
        self.assertFalse(course_stats.context["stats"]["can_see_people"])
        self.assertNotIn(self.student.username, course_stats.content.decode())
        self.assertEqual(self.client.get(reverse("courses:course_stats", args=[self.draft.pk])).status_code, 403)

    def test_chair_head_sees_only_own_chair_and_filters(self):
        head = self._staff("ce_head", "chair_head", self.chair)
        self._login(head)
        stats = self.client.get(reverse("courses:analytics")).context["stats"]
        self.assertEqual({row["pk"] for row in stats["rows"]}, {self.course.pk})
        self.assertEqual(self.client.get(reverse("courses:course_stats", args=[self.other_course.pk])).status_code, 403)

    def test_sort_and_csv_export(self):
        rector = self._staff("ce_rector2", "rector", None)
        self._login(rector)
        stats = self.client.get(reverse("courses:analytics"), {"cs_sort": "likes", "cs_dir": "asc"}).context["stats"]
        self.assertEqual(stats["rows"][-1]["pk"], self.course.pk)
        self.other_course.title = "=HYPERLINK(1)"
        self.other_course.save()
        response = self.client.get(reverse("courses:analytics"), {"cs_export": "csv", "cs_period": "all"})
        self.assertEqual(response["Content-Type"], "text/csv; charset=utf-8")
        body = response.content.decode("utf-8-sig")
        self.assertIn(self.course.title, body)
        self.assertIn("'=HYPERLINK(1)", body)

    def test_overview_query_count_independent_of_course_count(self):
        rector = self._staff("ce_rector3", "rector", None)
        self._login(rector)
        url = reverse("courses:analytics")
        self.client.get(url)

        def count():
            with CaptureQueriesContext(connection) as ctx:
                self.assertEqual(self.client.get(url).status_code, 200)
            return len(ctx.captured_queries)

        base = count()
        for n in range(5):
            extra = Course.objects.create(
                owner=self.plain, title=f"Kurs {n}", organization=self.org, status="published", unit=self.chair
            )
            CourseViewDay.objects.create(
                organization=self.org, course=extra, user=self.student, day=timezone.localdate()
            )
        self.assertEqual(count(), base)


class RlsPolicyTest(_EngagementBase):
    def test_new_tables_have_forced_rls_policy(self):
        if connection.vendor != "postgresql":
            self.skipTest("PostgreSQL")
        with connection.cursor() as cursor:
            cursor.execute(
                "SELECT c.relname, c.relrowsecurity, c.relforcerowsecurity, "
                "(SELECT count(*) FROM pg_policy p WHERE p.polrelid = c.oid) "
                "FROM pg_class c WHERE c.relname IN ('courses_courseviewday', 'courses_courselike')"
            )
            rows = {name: (rls, forced, policies) for name, rls, forced, policies in cursor.fetchall()}
        self.assertEqual(rows["courses_courseviewday"], (True, True, 1))
        self.assertEqual(rows["courses_courselike"], (True, True, 1))

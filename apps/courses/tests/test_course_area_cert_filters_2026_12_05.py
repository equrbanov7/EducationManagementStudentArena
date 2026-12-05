"""Kurslar 2026-12-05 (sahib): «Sertifikatlı» süzgəci, kursun «Sahə»si, «Kataloqda hamısı» yeni tabda.

* yaradılışda / redaktədə sahə seçilir (məcburi deyil, boş = «Seçilməyib»); göndərilməyəndə köhnə dəyər qalır;
* «Kurslarım» (``mc_cert`` / ``mc_area``) və kataloq (``cc_cert`` / ``cc_area``) bu iki süzgəclə işləyir;
* kartda sahə çipi görünür; «Kataloqda hamısı» keçidi yeni tabda açılır.
"""

from __future__ import annotations

import importlib

from django.contrib.auth import get_user_model
from django.test import SimpleTestCase
from django.urls import reverse

from apps.accounts.models import ProfileRole
from apps.courses.areas import AREA_KEYS, AREA_NONE
from apps.courses.forms import CourseForm
from apps.courses.models import Course

from .test_subject_share_oversight_2026_12_01 import AJAX, _CatalogBase

User = get_user_model()


class AreaFieldModelTest(SimpleTestCase):
    def test_migration_adds_blank_area_with_same_choices(self):
        migration = importlib.import_module("apps.courses.migrations.0010_course_area").Migration
        (operation,) = migration.operations
        self.assertEqual((operation.model_name, operation.name), ("course", "area"))
        self.assertEqual(operation.field.default, "")
        self.assertTrue(operation.field.blank)
        self.assertEqual(tuple(key for key, _ in operation.field.choices), AREA_KEYS)

    def test_model_field_and_display(self):
        field = Course._meta.get_field("area")
        self.assertEqual(field.default, "")
        course = Course(area="ai")
        self.assertEqual(str(course.area_display), "Süni intellekt və verilənlər")
        self.assertEqual(course.area_icon, "fa-wand-magic-sparkles")
        self.assertEqual(Course(area="").area_display, "")

    def test_form_field_is_optional_with_not_selected_first(self):
        form = CourseForm()
        self.assertIn("area", form.fields)
        self.assertFalse(form.fields["area"].required)
        first_value, first_label = list(form.fields["area"].choices)[0]
        self.assertEqual((first_value, str(first_label)), ("", "Seçilməyib"))
        self.assertIn("data-bootstrap-select", form.fields["area"].widget.attrs)


class AreaCreateEditTest(_CatalogBase):
    URL = reverse("courses:create_course") + "?modal=1"

    def test_modal_renders_area_select(self):
        html = self.client.get(self.URL).content.decode()
        self.assertIn('name="area"', html)
        self.assertIn("Kursun sahəsi", html)
        self.assertIn("Pedaqogika və təhsil", html)

    def test_create_saves_area(self):
        response = self.client.post(self.URL, {"status": "draft", "title": "Sİ kursu", "area": "ai"}, **AJAX)
        self.assertEqual(response.status_code, 200, response.content)
        self.assertEqual(Course.objects.get(title="Sİ kursu").area, "ai")

    def test_create_without_area_is_not_selected(self):
        response = self.client.post(self.URL, {"status": "draft", "title": "Sahəsiz kurs"}, **AJAX)
        self.assertEqual(response.status_code, 200, response.content)
        self.assertEqual(Course.objects.get(title="Sahəsiz kurs").area, "")

    def test_unknown_area_is_rejected(self):
        response = self.client.post(self.URL, {"status": "draft", "title": "Pis sahə", "area": "magic"}, **AJAX)
        self.assertFalse(Course.objects.filter(title="Pis sahə").exists())
        self.assertNotEqual(response.status_code, 302)

    def test_edit_changes_area_and_missing_field_keeps_it(self):
        url = reverse("courses:edit_course", args=[self.course.pk])
        response = self.client.post(url, {"title": "CP Course", "status": "draft", "area": "pedagogy"}, **AJAX)
        self.assertEqual(response.status_code, 200, response.content)
        self.course.refresh_from_db()
        self.assertEqual(self.course.area, "pedagogy")
        # Köhnə forma / API sahəni göndərmir — sahə boşa yazılmır.
        response = self.client.post(url, {"title": "CP Course 2", "status": "draft"}, **AJAX)
        self.assertEqual(response.status_code, 200, response.content)
        self.course.refresh_from_db()
        self.assertEqual((self.course.title, self.course.area), ("CP Course 2", "pedagogy"))
        # Açıq şəkildə «Seçilməyib» seçmək sahəni təmizləyir.
        self.client.post(url, {"title": "CP Course 2", "status": "draft", "area": ""}, **AJAX)
        self.course.refresh_from_db()
        self.assertEqual(self.course.area, "")


class _FilterData(_CatalogBase):
    def setUp(self):
        super().setUp()
        self.course.area = "it"
        self.course.certificate_enabled = True
        self.course.certificate_track = "frontend"
        self.course.status = "published"
        self.course.visibility = Course.VISIBILITY_UNIVERSITY
        self.course.save()
        self.pedagogy = Course.objects.create(
            owner=self.teacher,
            title="Pedaqoji kurs",
            organization=self.org,
            area="pedagogy",
            status="published",
        )
        self.plain = Course.objects.create(
            owner=self.teacher, title="Sahəsiz", organization=self.org, status="published"
        )


class MyCoursesFiltersTest(_FilterData):
    def _ids(self, **params):
        response = self.client.get(reverse("accounts:profile"), {"section": "my-courses", **params})
        self.assertEqual(response.status_code, 200)
        return response, {course.pk for course in response.context["my_courses_section"]["courses"]}

    def test_certificate_filter(self):
        _, ids = self._ids(mc_cert="yes")
        self.assertEqual(ids, {self.course.pk})
        _, ids = self._ids(mc_cert="no")
        self.assertEqual(ids, {self.pedagogy.pk, self.plain.pk})
        _, ids = self._ids(mc_cert="bogus")  # etibarsız dəyər süzgəcsiz siyahı deməkdir
        self.assertEqual(ids, {self.course.pk, self.pedagogy.pk, self.plain.pk})

    def test_area_filter_and_not_selected(self):
        _, ids = self._ids(mc_area="pedagogy")
        self.assertEqual(ids, {self.pedagogy.pk})
        _, ids = self._ids(mc_area=AREA_NONE)
        self.assertEqual(ids, {self.plain.pk})
        _, ids = self._ids(mc_area="it", mc_cert="no")
        self.assertEqual(ids, set())

    def test_filter_fields_state_and_card_chip(self):
        response, _ = self._ids(mc_area="pedagogy", mc_cert="no")
        section = response.context["my_courses_section"]
        fields = {field["name"]: field for field in section["filter_fields"]}
        self.assertEqual(fields["mc_cert"]["value"], "no")
        self.assertEqual(fields["mc_area"]["value"], "pedagogy")
        # Yalnız istifadə olunan sahələr + «Bütün sahələr» + «Seçilməyib».
        self.assertEqual([o["value"] for o in fields["mc_area"]["options"]], ["", "it", "pedagogy", AREA_NONE])
        self.assertTrue(section["is_filtered"])
        self.assertIn("mc_area=pedagogy", section["pagination_query"])
        self.assertIn("mc_cert=no", section["pagination_query"])
        html = response.content.decode()
        self.assertIn('name="mc_cert"', html)
        self.assertIn('name="mc_area"', html)
        self.assertIn('class="crs-area-chip"', html)
        self.assertIn("Pedaqogika və təhsil", html)


class CatalogFiltersTest(_FilterData):
    def test_catalog_certificate_and_area(self):
        self.assertEqual(self._catalog_ids(cc_cert="yes"), {self.course.pk})
        self.assertEqual(self._catalog_ids(cc_cert="no"), {self.pedagogy.pk, self.plain.pk})
        self.assertEqual(self._catalog_ids(cc_area="pedagogy"), {self.pedagogy.pk})
        self.assertEqual(self._catalog_ids(cc_area=AREA_NONE), {self.plain.pk})
        response = self.client.get(reverse("courses:catalog"), {"cc_area": "it"})
        names = {field["name"] for field in response.context["catalog"]["filter_fields"]}
        self.assertTrue({"cc_cert", "cc_area"} <= names)
        self.assertIn('class="crs-area-chip"', response.content.decode())


class CatalogLinkNewTabTest(_FilterData):
    def test_open_courses_catalog_link_opens_in_new_tab(self):
        other = User.objects.create_user("cc_other_t", "cc_other_t@example.com", "pw")
        self._join(other, ProfileRole.TEACHER, "teacher")
        Course.objects.create(
            owner=other,
            title="Başqasının açıq kursu",
            organization=self.org,
            status="published",
            visibility=Course.VISIBILITY_UNIVERSITY,
            area="security",
        )
        html = self.client.get(reverse("accounts:profile"), {"section": "my-courses"}).content.decode()
        self.assertIn("Başqasının açıq kursu", html)
        self.assertRegex(html, r'href="/courses/catalog/\?cc_show=open"[^>]*target="_blank" rel="noopener"')

"""«Cədvəl idarəetməsi» — Excel yükləmə düymələri və «Filtrlə yüklə» pəncərəsi (sahib, 2026-12-23).

Sahib: ixrac hissəsinin görünüşü və davranışı pisdir. Nəyi qoruyur:

* düymələr başlığın əməl yerindədir (`ems-btn`), xam Bootstrap düyməsi və açılan `<details>` yoxdur;
* açıq müəllim / qrup pəncərədə əvvəlcədən seçilidir, link isə məhz onu yükləyir;
* forma skriptsiz də işləyən GET formasıdır, panelin içindədir (AJAX swap onu atmır);
* qrup və müəllim variantları fakültə / kafedra açarlarını serverin süzgəci ilə EYNİ tərifdə daşıyır;
* yalnız-oxu rolu da yükləyə bilir; sorğu sayı qrup / müəllim sayından asılı deyil.
"""

import re

from django.db import connection
from django.test.utils import CaptureQueriesContext
from django.urls import reverse

from apps.accounts.views.profile._sections.schedule_manage import _export_structure
from apps.organizations.models import OrgUnit
from apps.registrar import schedule_manage, services
from core.constants import OrgUnitType
from core.rls import bypass_rls

from .test_schedule_teacher_view_2026_10_14 import TeacherViewBase


def _select(html, name):
    return re.search(r'<select[^>]*\sname="%s"[^>]*>(.*?)</select>' % name, html, re.S).group(1)


def _option(html, name, value):
    return re.search(r'<option value="%s"[^>]*>' % value, _select(html, name)).group(0)


def _tokens(option, attribute):
    return set(re.search(r'data-%s="([^"]*)"' % attribute, option).group(1).split())


class ExportPanelTest(TeacherViewBase):
    @classmethod
    def setUpTestData(cls):
        super().setUpTestData()
        with bypass_rls():
            cls.kafedra = OrgUnit.objects.create(
                organization=cls.org, name="Kompüter kafedrası", slug="exp-panel-cs", unit_type=OrgUnitType.CHAIR
            )
            cls.subject.chair_unit = cls.kafedra
            cls.subject.save(update_fields=["chair_unit"])
            cls.offering.instructor = cls.teacher
            cls.offering.save(update_fields=["instructor"])

    def _panel(self, user, **params):
        html = self._section(user, **params).content.decode()
        start = html.index('data-profile-section-panel="schedule-manage"')
        return html[start : html.index("</section>", html.index('id="seditExport"', start))]

    def test_buttons_live_in_the_header_and_use_the_design_system(self):
        html = self._panel(self.coordinator, sm_group=self.group.pk, w=1)
        header = html[html.index('class="ems-header__actions"') : html.index("data-ems-filters")]
        self.assertIn("Qrupun cədvəlini yüklə", header)
        self.assertIn('data-ems-overlay-open="seditExport"', header)
        self.assertNotIn("btn-outline-primary", html)
        self.assertNotIn("sedit-export mb-3", html)
        link = re.search(r'<a class="ems-btn" href="([^"]+)" download data-sedit-export-link>', header).group(1)
        self.assertTrue(link.startswith(reverse("accounts:schedule_manage_export")))
        self.assertIn("group=%s" % self.group.pk, link)
        self.assertIn("w=1", link)
        self.assertEqual(self._client(self.coordinator).get(link.replace("&amp;", "&")).status_code, 200)

    def test_open_group_is_preselected_and_the_form_works_without_scripts(self):
        html = self._panel(self.coordinator, sm_group=self.group.pk)
        form = re.search(r'<form method="get" action="([^"]+)" id="seditExportForm"', html)
        self.assertEqual(form.group(1), reverse("accounts:schedule_manage_export"))
        self.assertIn('type="submit" form="seditExportForm"', html)
        self.assertIn('name="period" value="%s"' % self.period.pk, html)
        self.assertIn(" selected", _option(html, "group", self.group.pk))
        self.assertEqual(html.count("data-sedit-export-form"), 1)
        self.assertNotIn(" selected", _select(html, "teacher"))

    def test_open_teacher_is_preselected_and_group_is_not(self):
        html = self._panel(self.coordinator, sm_view="teacher", sm_teacher=self.teacher.pk)
        self.assertIn("Müəllimin cədvəlini yüklə", html)
        self.assertIn(" selected", _option(html, "teacher", self.teacher.pk))
        self.assertNotIn(" selected", _select(html, "group"))

    def test_without_a_teacher_only_the_filter_button_is_shown(self):
        html = self._panel(self.coordinator, sm_view="teacher")
        self.assertNotIn("data-sedit-export-link", html)
        self.assertIn('data-ems-overlay-open="seditExport"', html)

    def test_groups_and_teachers_carry_their_faculty_and_chair(self):
        html = self._panel(self.owner, sm_group=self.group.pk)

        def key(name, unit):
            return re.search(r'data-key="(\d+)"', _option(html, name, unit.pk)).group(1)

        home, other = key("faculty", self.faculty), key("faculty", self.other_faculty)
        chair = key("chair", self.kafedra)
        group, outside = _option(html, "group", self.group.pk), _option(html, "group", self.outside_group.pk)
        self.assertEqual(_tokens(group, "faculties"), {home})
        self.assertEqual(_tokens(group, "chairs"), {chair})
        self.assertEqual(_tokens(outside, "faculties"), {other})
        self.assertNotIn(chair, _tokens(outside, "chairs"))
        teacher = _option(html, "teacher", self.teacher.pk)
        self.assertEqual(_tokens(teacher, "faculties"), {home, other})
        self.assertIn(chair, _tokens(teacher, "chairs"))

    def test_teacher_known_only_from_the_workload_gets_the_task_chair(self):
        load = self._teacher_load(self.outside_offering, kinds=("lab",))
        html = self._panel(self.owner)
        option = _option(html, "chair", load.task.chair_id)
        chair = re.search(r'data-key="(\d+)"', option).group(1)
        self.assertIn(chair, _tokens(_option(html, "teacher", self.teacher.pk), "chairs"))

    def test_read_only_role_can_download_and_assets_are_registered(self):
        response = self._section(self.viewer)
        self.assertContains(response, 'id="seditExport"')
        self.assertContains(response, "accounts/js/schedule_export.js")
        self.assertContains(response, "accounts/css/schedule_export.css")

    def test_links_need_a_fixed_number_of_queries(self):
        def measure():
            offerings = schedule_manage.scoped_offerings(self.owner, self.org, period=self.period, widened=True)
            assignments = schedule_manage.scoped_assignments(self.owner, self.org, period=self.period, widened=True)
            groups = list(schedule_manage.scoped_groups(self.owner, self.org).values("id", "name", "path"))
            teachers = [{"id": str(self.teacher.pk), "name": "M"}]
            with CaptureQueriesContext(connection) as queries:
                _export_structure(self.org, offerings, assignments, groups, teachers)
            return len(queries)

        with bypass_rls():
            before = measure()
            for index in range(5):
                group = OrgUnit.objects.create(
                    organization=self.org,
                    parent=self.faculty,
                    name=f"EXP{index}",
                    slug=f"exp-panel-{index}",
                    unit_type=OrgUnitType.GROUP,
                )
                services.get_or_create_offering(
                    organization=self.org, subject=self.subject, period=self.period, group=group
                )
            self.assertEqual(measure(), before)
        self.assertLessEqual(before, 8)

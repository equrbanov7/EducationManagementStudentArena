"""«Fərdi yaradıcılıq işi» — dizayn fənlərində giriş balı = davamiyyət 10 + midterm 30 + yaradıcılıq 10 (sahib 2026-12-04).

* siyahıdakı fəndə (M1) fəallıq (seminar / lab) sayılmır, yerində müəllimin yazdığı 0–10 bal — BÜTÜN oxu yollarında
  (tək / toplu / yekun / qrid / kabinet / analitika / SQL güzgüləri) eyni rəqəm;
* siyahıda olmayan fənn (M2) və köhnə (kollokvium) dövr bayt-bayt dəyişmir;
* RİM açarı söndürüləndə hamısı əvvəlki qaydaya qayıdır;
* jurnal tabı yalnız siyahıdakı fəndə açılır (başqa fəndə POST → 404), xlsx / kabinet bölgüsü yeni sütunu göstərir;
* RİM «Fərdi yaradıcılıq işi fənləri» bölməsi (əlavə et / çıxar, qapı) və kataloq adla axtarışı (seed əmri).
"""

from __future__ import annotations

import io
import json
from decimal import Decimal
from io import StringIO
from unittest import mock

from django.core.management import call_command
from django.test import SimpleTestCase, TestCase, override_settings
from django.urls import reverse

from apps.registrar import creative_work
from apps.registrar.models import AssessmentComponent, ComponentScore
from apps.registrar.tests.entry_standard_fixture import EntryStandardFixture
from apps.registrar.tests.entry_standard_probe import MirrorProbe
from apps.registrar.tests.test_entry_standard_parity import (
    BASELINE,
    ENTRY_SURFACES,
    EXPECTED_NEW,
    FINAL_SURFACES,
)
from core import creative_work_rule as rule
from core.rls import bypass_rls

# M1 (siyahıda) — yaradıcılıq balı fəallığın yerinə:
# s0: 9.33 + 7 + 17 = 33.33 → 33;  s1 (buraxılmayıb): 0 + 10 + 20 = 30;  s2: 10 + 0 + 0 = 10;
# s3 (idmançı): 7.33 + 4 + min(18 + 3, 30) = 32.33 → 32.  M2 siyahıda deyil → EXPECTED_NEW.
CREATIVE_SCORES = {"esd_s0": 7, "esd_s1": 10, "esd_s3": 4}
EXPECTED_CREATIVE = {"M1": (33, 30, 10, 32), "M2": EXPECTED_NEW["M2"]}


def _listing(*subject_ids):
    """Siyahını test üçün verir (``RUNTIME_SETTINGS_ENABLED=False``-da baza oxunmur)."""
    ids = frozenset(str(value).lower() for value in subject_ids)
    return mock.patch.object(rule, "listed_subject_ids", return_value=ids)


class CreativeRuleTests(SimpleTestCase):
    def test_parse_subject_ids(self):
        self.assertEqual(rule.parse_subject_ids({"subjects": ["A ", "", 3, "b"]}), frozenset({"a", "b"}))
        self.assertEqual(rule.parse_subject_ids(["X"]), frozenset({"x"}))
        for raw in (None, "abc", {"subjects": "abc"}, 5):
            self.assertEqual(rule.parse_subject_ids(raw), frozenset())

    def test_switch_and_listing(self):
        from core import runtime_settings

        self.assertIn(rule.SETTING_KEY, runtime_settings.SPECS)
        self.assertEqual(runtime_settings.SPECS[rule.SETTING_KEY].group, "academic")
        self.assertNotIn(rule.SUBJECTS_KEY, runtime_settings.SPECS)  # siyahı formada deyil, ayrıca səhifədədir
        self.assertEqual(rule.listed_subject_ids(), frozenset())  # testlərdə baza oxunmur → qayda heç yerdə yoxdur
        with _listing("ABC"):
            self.assertTrue(rule.applies_to_subject("abc"))
            self.assertFalse(rule.applies_to_subject("other"))
            self.assertFalse(rule.applies_to_subject(None))
            with override_settings(ACADEMIC_CREATIVE_WORK_ENABLED=False):
                self.assertEqual(rule.active_subject_ids(), frozenset())
                self.assertFalse(rule.applies_to_subject("abc"))

    def test_clamp(self):
        self.assertEqual(creative_work.clamp(12), Decimal(10))
        self.assertEqual(creative_work.clamp(-3), Decimal(0))
        self.assertEqual(creative_work.clamp("7.5"), Decimal("7.5"))
        self.assertEqual(creative_work.clamp(None), Decimal(0))

    def test_cabinet_weights(self):
        from types import SimpleNamespace

        from apps.registrar.cabinet_policy import creative_assessment_weights_view

        self.assertIsNone(creative_assessment_weights_view([]))
        plain = {"subject": SimpleNamespace(name="Fizika"), "final": {"entry_parts": SimpleNamespace(creative=False)}}
        self.assertIsNone(creative_assessment_weights_view([plain]))
        art = {"subject": SimpleNamespace(name="Rəsm -1"), "final": {"entry_parts": SimpleNamespace(creative=True)}}
        view = creative_assessment_weights_view([plain, art, art])
        self.assertEqual(view["subjects"], ["Rəsm -1"])
        self.assertEqual((view["attendance"], view["creative"], view["midterm"], view["final"]), (10, 10, 30, 50))


class ScoreGridPickerMarkupTests(SimpleTestCase):
    """Sahib 2026-12-05: `jd2-kselect` (Midterm / kollokvium rəqəm şəbəkəsi) menyusu CSS grid-dir — bootstrap_select.js
    ≥ 6 variantda avto-axtarış qutusu qoşanda o qutu şəbəkənin birinci xanasına düşüb «—» ilə üst-üstə gəlirdi.
    Şəbəkə seçicisi həmişə `data-live-search="false"` daşımalıdır."""

    def test_grid_selects_disable_live_search(self):
        import re
        from pathlib import Path

        root = Path(__file__).resolve().parents[1] / "templates"
        found = 0
        for path in root.rglob("*.html"):
            text = path.read_text(encoding="utf-8")
            for match in re.finditer(r'<div class="[^"]*\bjd2-kselect\b[^"]*"[^>]*>\s*(<select\b[^>]*>)', text):
                found += 1
                with self.subTest(template=path.name):
                    self.assertIn('data-live-search="false"', match.group(1))
        self.assertGreaterEqual(found, 1)


class SeedMatcherTests(SimpleTestCase):
    def test_owner_names_match_catalog_spellings(self):
        from apps.accounts.management.commands import seed_creative_work_subjects as seed

        catalog = [
            (str(index), f"C{index}", name, seed.name_key(name))
            for index, name in enumerate(
                (
                    "Rəsm -1",
                    "Rəsm -3",
                    "Komputer qrafikası -1",
                    "Kompüter qrafikası",
                    "Qrafik dizaynda layihələndirilmə-2",
                    "Xüsusi resm",
                    "Dizaynın əsasları-1",
                    "Konstruktivləşdirmənin əsasları -2",
                    "Dizaynda konstruktivləşdirmənin əsasları -2",
                )
            )
        ]
        cases = {
            "Rəsm-1": ("exact", ["Rəsm -1"]),
            "Rəsm-3": ("exact", ["Rəsm -3"]),
            "Kompüter qrafikası-1": ("exact", ["Komputer qrafikası -1"]),
            "Qrafik dizaynda layihələndirmə-2": ("exact", ["Qrafik dizaynda layihələndirilmə-2"]),
            "Xüsusi rəsm": ("exact", ["Xüsusi resm"]),
            "Dizayn əsasları-1": ("fuzzy", ["Dizaynın əsasları-1"]),
            "Konstruktivləşdirmənin əsasları-2": ("exact", ["Konstruktivləşdirmənin əsasları -2"]),
            "Rəsm-2": ("none", []),  # rəqəm DƏQİQ uyğun gəlməlidir
            "Portfolio": ("none", []),
        }
        for wanted, (kind, names) in cases.items():
            with self.subTest(wanted=wanted):
                got_kind, rows = seed.match(wanted, catalog)
                self.assertEqual((got_kind, [row[2] for row in rows]), (kind, names))

    def test_pick_uses_hinted_groups(self):
        from apps.accounts.management.commands import seed_creative_work_subjects as seed

        rows = [("a", "A", "X", "x"), ("b", "B", "X", "x")]
        taught = {"a": ["231K"], "b": ["636(1)", "636(2)"]}
        self.assertEqual(seed._pick(rows, ("636",), taught), ([rows[1]], "found"))
        self.assertEqual(seed._pick(rows, ("635",), taught), ([], "ambiguous"))
        self.assertEqual(seed._pick(rows[:1], ("635",), taught), ([rows[0]], "found"))


class _CreativeFixture(EntryStandardFixture):
    @classmethod
    def setUpTestData(cls):
        super().setUpTestData()
        with bypass_rls():
            component = creative_work.ensure_component(cls.offerings["M1"])
            cls._component_scores("M1", component, CREATIVE_SCORES)

    def setUp(self):
        super().setUp()
        patcher = _listing(self.offerings["M1"].subject_id)
        patcher.start()
        self.addCleanup(patcher.stop)


class CreativeParityTest(_CreativeFixture, TestCase):
    expected = EXPECTED_CREATIVE

    def test_all_mirrors_agree(self):
        probe = MirrorProbe(self)
        numbers = json.loads(json.dumps(probe.collect()))
        for surface, rows in BASELINE["numbers"].items():  # köhnə dövr dəyişmir
            for key, value in rows.items():
                if key.startswith(("K1/", "K2/")) or key == "old":
                    with self.subTest(legacy_surface=surface, row=key):
                        self.assertEqual(numbers[surface][key], value)
        for offering, entries in self.expected.items():
            for index, entry in enumerate(entries):
                key = f"{offering}/esd_s{index}"
                for surface in ENTRY_SURFACES:
                    with self.subTest(surface=surface, row=key):
                        self.assertEqual(numbers[surface][key], str(entry))
                result = numbers["final_single"][key]
                self.assertEqual(result[0], str(entry))
                for surface in FINAL_SURFACES:
                    self.assertEqual(numbers[surface][key], result, (surface, key))
                self.assertEqual(numbers["analytics_eval"][key], result[1:])
                self.assertEqual(numbers["analytics_eval_for"][key], result[1:3])
                self.assertEqual(numbers["exam_result_summary"][key], result[:2])

    def test_parts_and_breakdown(self):
        from apps.registrar import gradebook_components, journal_extras

        with bypass_rls():
            enrollment = self.enrollments["M1"]["esd_s0"]
            enrollment.refresh_from_db()
            parts = gradebook_components.entry_parts_for(enrollment, 50)
            breakdown = journal_extras.get_final_breakdown(self.fresh_offering("M1"))
            other = journal_extras.get_final_breakdown(self.fresh_offering("M2"))
        self.assertTrue(parts.creative)
        self.assertEqual(parts.activity, Decimal(7))
        self.assertEqual(parts.midterm, Decimal(17))
        self.assertTrue(breakdown["creative"])
        self.assertFalse(other["creative"])

    def test_creative_score_above_component_cap_is_capped(self):
        from apps.registrar import gradebook_components

        with bypass_rls():
            component = AssessmentComponent.objects.get(offering=self.offerings["M1"], kind=creative_work.KIND)
            ComponentScore.objects.filter(component=component, enrollment=self.enrollments["M1"]["esd_s0"]).update(
                score=Decimal(15)
            )
            enrollment = self.enrollments["M1"]["esd_s0"]
            enrollment.refresh_from_db()
            parts = gradebook_components.entry_parts_for(enrollment, 50)
        self.assertEqual(parts.activity, Decimal(10))

    def test_tab_renders_and_saves_only_for_listed_subject(self):
        client = self._client(self.teacher)
        offering = self.offerings["M1"]
        url = reverse("registrar:journal_detail", args=[offering.pk])
        response = client.get(url, {"jt": creative_work.TAB})
        self.assertEqual(response.status_code, 200)
        target = self.enrollments["M1"]["esd_s2"]
        self.assertContains(response, f'name="crscore__{target.pk}"')
        self.assertContains(response, "journal_creative_work.css")
        # Sahib 2026-12-04/05: bal xanası layihənin standart seçicisidir (`bootstrap-single-select--ems`, adi siyahı) —
        # boş input da, Midterm-in `jd2-kselect` rəqəm şəbəkəsi də deyil; 12 bəndə avto-axtarış qutusu qoşulmur.
        self.assertContains(response, f'data-bootstrap-select data-live-search="false" name="crscore__{target.pk}"')
        self.assertContains(response, "bootstrap-single-select bootstrap-single-select--ems jd2-crw-select")
        panel = response.content.decode().split("data-creative-work", 1)[1]
        self.assertNotIn("jd2-kselect", panel)
        self.assertNotContains(response, 'class="ems-input jd2-crw-input"')
        self.assertContains(response, '<option value="10" >10</option>', html=False)
        save = reverse("registrar:journal_creative_work_save", args=[offering.pk])
        response = client.post(save, {f"crscore__{target.pk}": "8,5"})
        self.assertEqual(response.status_code, 302)
        with bypass_rls():
            stored = ComponentScore.objects.get(
                component__offering=offering, component__kind="creative_work", enrollment=target
            )
        self.assertEqual(stored.score, Decimal("8.5"))
        # Köhnə kəsr bal şəbəkədə yoxdur — seçili ayrıca seçim kimi qalır (növbəti «Yadda saxla» onu silməsin).
        response = client.get(url, {"jt": creative_work.TAB})
        # (az lokalında floatformat «8,50» verir — save «,»-u «.»-ya çevirir.)
        self.assertRegex(response.content.decode(), r'<option value="8[.,]50?" selected>8[.,]50?</option>')
        # Siyahıda olmayan fənn: tab yoxdur, POST 404.
        other = self.offerings["M2"]
        response = client.get(reverse("registrar:journal_detail", args=[other.pk]), {"jt": creative_work.TAB})
        self.assertEqual(response.status_code, 200)
        self.assertNotContains(response, "crscore__")
        response = client.post(reverse("registrar:journal_creative_work_save", args=[other.pk]), {})
        self.assertEqual(response.status_code, 404)

    def test_get_does_not_create_component_and_name_clash_is_safe(self):
        offering = self.offerings["M1"]
        with bypass_rls():
            ComponentScore.objects.filter(component__offering=offering, component__kind=creative_work.KIND).delete()
            AssessmentComponent.objects.filter(offering=offering, kind=creative_work.KIND).delete()
            # Eyni adlı BAŞQA növ komponent (köhnə data) — tab 500 verməməlidir.
            AssessmentComponent.objects.create(
                organization=self.org, offering=offering, name=creative_work.COMPONENT_NAME, kind="generic", max_score=5
            )
        client = self._client(self.teacher)
        response = client.get(reverse("registrar:journal_detail", args=[offering.pk]), {"jt": creative_work.TAB})
        self.assertEqual(response.status_code, 200)
        with bypass_rls():
            self.assertFalse(AssessmentComponent.objects.filter(offering=offering, kind=creative_work.KIND).exists())
        target = self.enrollments["M1"]["esd_s0"]
        response = client.post(
            reverse("registrar:journal_creative_work_save", args=[offering.pk]), {f"crscore__{target.pk}": "6"}
        )
        self.assertEqual(response.status_code, 302)
        with bypass_rls():
            component = AssessmentComponent.objects.get(offering=offering, kind=creative_work.KIND)
            self.assertEqual(component.name, f"{creative_work.COMPONENT_NAME} (10)")
            self.assertEqual(ComponentScore.objects.get(component=component, enrollment=target).score, Decimal(6))

    def test_xlsx_has_creative_columns(self):
        from openpyxl import load_workbook

        response = self._client(self.teacher).get(reverse("registrar:journal_xlsx", args=[self.offerings["M1"].pk]))
        self.assertEqual(response.status_code, 200)
        book = load_workbook(io.BytesIO(response.content))
        headers = [cell.value for sheet in book.worksheets for row in sheet.iter_rows(max_row=3) for cell in row]
        self.assertIn("Fərdi yaradıcılıq işi", headers)
        response = self._client(self.teacher).get(reverse("registrar:journal_xlsx", args=[self.offerings["M2"].pk]))
        book = load_workbook(io.BytesIO(response.content))
        headers = [cell.value for sheet in book.worksheets for row in sheet.iter_rows(max_row=3) for cell in row]
        self.assertNotIn("Fərdi yaradıcılıq işi", headers)


@override_settings(ACADEMIC_CREATIVE_WORK_ENABLED=False)
class CreativeSwitchOffParityTest(_CreativeFixture, TestCase):
    """RİM açarı söndürülüb — yazılmış yaradıcılıq balı olsa da hamısı adi yeni qayda ilə (EXPECTED_NEW)."""

    def test_old_rule_everywhere(self):
        probe = MirrorProbe(self)
        numbers = json.loads(json.dumps(probe.collect()))
        for offering, entries in EXPECTED_NEW.items():
            for index, entry in enumerate(entries):
                key = f"{offering}/esd_s{index}"
                for surface in ENTRY_SURFACES:
                    with self.subTest(surface=surface, row=key):
                        self.assertEqual(numbers[surface][key], str(entry))
        self.assertFalse(creative_work.is_creative(self.fresh_offering("M1")))
        response = self._client(self.teacher).post(
            reverse("registrar:journal_creative_work_save", args=[self.offerings["M1"].pk]), {}
        )
        self.assertEqual(response.status_code, 404)


class CreativeLegacyPeriodTest(EntryStandardFixture, TestCase):
    """Köhnə (kollokvium) dövrün fənni siyahıda olsa da qayda tətbiq olunmur."""

    def test_old_period_offering_not_creative(self):
        with _listing(self.offerings["K1"].subject_id), bypass_rls():
            self.assertFalse(creative_work.is_creative(self.fresh_offering("K1")))
            probe = MirrorProbe(self)
            numbers = json.loads(json.dumps(probe.collect()))
        for key, value in BASELINE["numbers"]["entry_single"].items():
            if key.startswith("K1/"):
                self.assertEqual(numbers["entry_single"][key], value)


@override_settings(RUNTIME_SETTINGS_ENABLED=True)
class CreativeSubjectsSectionTest(EntryStandardFixture, TestCase):
    """RİM bölməsi: yalnız RİM rəhbəri / superadmin; əlavə et → qayda dərhal tətbiq olunur; çıxar → adi qayda."""

    def setUp(self):
        from core import runtime_settings

        runtime_settings.invalidate()
        self.addCleanup(runtime_settings.invalidate)

    def test_teacher_forbidden(self):
        client = self._client(self.teacher)
        response = client.post(
            reverse("accounts:creative_work_subjects_action"),
            data=json.dumps({"action": "add", "subject": str(self.offerings["M1"].subject_id)}),
            content_type="application/json",
        )
        self.assertEqual(response.status_code, 403)
        response = client.get(reverse("accounts:creative_work_subjects_candidates"), {"q": "ESD"})
        self.assertEqual(response.status_code, 403)

    def test_superadmin_add_then_remove(self):
        from django.contrib.auth import get_user_model

        from apps.accounts.services import creative_work_subjects as service

        admin = get_user_model().objects.create_superuser("esd_admin", "esd_admin@qku.edu.az", "pw")
        client = self._client(admin)
        subject_id = str(self.offerings["M1"].subject_id)
        response = client.get(reverse("accounts:creative_work_subjects_candidates"), {"q": "ESD201"})
        self.assertEqual(response.status_code, 200)
        self.assertIn(subject_id, [row["id"] for row in response.json()["results"]])
        action = reverse("accounts:creative_work_subjects_action")
        response = client.post(
            action, data=json.dumps({"action": "add", "subject": subject_id}), content_type="application/json"
        )
        self.assertEqual(response.status_code, 200, response.content)
        self.assertEqual(service.stored_ids(), [subject_id.lower()])
        self.assertIn(subject_id.lower(), rule.active_subject_ids())
        with bypass_rls():
            self.assertTrue(creative_work.is_creative(self.fresh_offering("M1")))
        response = client.post(
            action, data=json.dumps({"action": "add", "subject": subject_id}), content_type="application/json"
        )
        self.assertEqual(response.status_code, 409)
        page = client.get(reverse("accounts:profile"), {"section": "creative-work-subjects"})
        self.assertContains(page, "data-cws-root")
        self.assertContains(page, "creative_work_subjects.js")
        response = client.post(
            action, data=json.dumps({"action": "remove", "subject": subject_id}), content_type="application/json"
        )
        self.assertEqual(response.status_code, 200)
        self.assertEqual(service.stored_ids(), [])
        with bypass_rls():
            self.assertFalse(creative_work.is_creative(self.fresh_offering("M1")))

    def test_concurrent_writer_is_not_lost(self):
        """Başqa yazı kilidə qədər siyahıya B əlavə edibsə, bizim «əlavə et» onu silməməlidir."""
        from apps.accounts.models import RuntimeSetting
        from apps.accounts.services import creative_work_subjects as service

        first, second = str(self.offerings["M1"].subject_id).lower(), str(self.offerings["M2"].subject_id).lower()
        original = service._locked_row

        def racing_lock():
            RuntimeSetting.objects.update_or_create(key=rule.SUBJECTS_KEY, defaults={"value": {"subjects": [second]}})
            return original()

        with mock.patch.object(service, "_locked_row", side_effect=racing_lock):
            service.add(actor=None, subject_id=first)
        self.assertEqual(service.stored_ids(), [second, first])

    def test_seed_command_dry_run_then_apply(self):
        from apps.accounts.services import creative_work_subjects as service

        with bypass_rls():
            self.offerings["M1"].subject.__class__.objects.filter(pk=self.offerings["M1"].subject_id).update(
                name="Rəsm -1"
            )
        out = StringIO()
        call_command("seed_creative_work_subjects", "--org", self.org.slug, stdout=out)
        self.assertIn("creative_subject: idx=7 status=found matches=1", out.getvalue())
        self.assertIn("mode=dry_run", out.getvalue())
        self.assertEqual(service.stored_ids(), [])
        call_command("seed_creative_work_subjects", "--org", self.org.slug, "--apply", stdout=StringIO())
        self.assertEqual(service.stored_ids(), [str(self.offerings["M1"].subject_id).lower()])
        out = StringIO()
        call_command("seed_creative_work_subjects", "--org", self.org.slug, "--apply", stdout=out)
        self.assertIn("added=0 listed=1", out.getvalue())

"""Fənn kartı: fənnin öz saatı + «Patok» nişanı (sahib 2026-12-01, «Politologiya» kartı).

Sahib: «45 saat dersin oz sillabus yuku yoxdu burda». 134 P + 134 T bir sətirdədir: mühazirə 30 s (bir axın, yükə
1 dəfə), seminar 15 s hər qrupa (cəm 30) — kart yükü 60 saat göstərir, fənnin öz saatı (45 = 30 + 15) heç yerdə
yox idi. Patok nişanı da yalnız tərəfdaş sətirlərdə (``patok_lecture``) çıxırdı — iki qrupu BİR sətirdə olan patok
heç vaxt etiket almırdı. İndi kart ``subject_hours`` (qrup başına, növ üzrə) və ``patok`` (2+ qrup birgə mühazirə)
verir.
"""

from __future__ import annotations

from apps.registrar.models import Subject
from apps.workload.constants import EducationForm

from .test_subject_cards_2026_11_09 import CardsBase


class OwnHoursAndPatokTests(CardsBase):
    code = "OH"

    @classmethod
    def setUpTestData(cls):
        super().setUpTestData()
        cls.politology = Subject.objects.create(organization=cls.org, code="OH301", name="Politologiya", ects=3)
        cls.g_p, cls.g_t = cls._group("134 P"), cls._group("134 T")
        cls.row_pol = cls._row(
            [cls.g_p, cls.g_t],
            lecture_total=30,
            lecture_plan=30,
            seminar_total=30,
            seminar_plan=15,
            subject=cls.politology,
            credits="3",
            credits_value=3,
        )

    def _card_of(self, row):
        return next(card for card in self._cards()["cards"] if str(row.pk) in card["row_ids"])

    def test_card_shows_subject_own_hours_next_to_load(self):
        card = self._card_of(self.row_pol)
        self.assertEqual(card["total_hours"], 60)  # yük: 30 axın + 2 × 15 seminar
        self.assertEqual(card["subject_hours"], [{"lecture": 30, "seminar": 15, "lab": 0, "total": 45, "form": ""}])

    def test_two_groups_on_one_row_is_patok(self):
        card = self._card_of(self.row_pol)
        self.assertTrue(card["patok"])
        self.assertIsNone(card["rows"][0]["patok_lecture"])  # köhnə nişanın mənbəyi bu sətirdə boşdur

    def test_linked_partner_rows_are_patok_single_group_is_not(self):
        self.assertTrue(self._card_of(self.row_mu)["patok"])
        physics = self._card_of(self.row_physics)
        self.assertFalse(physics["patok"])
        self.assertEqual(physics["subject_hours"], [{"lecture": 30, "seminar": 45, "lab": 0, "total": 75, "form": ""}])

    def test_groups_taught_separately_are_not_patok(self):
        separate = Subject.objects.create(organization=self.org, code="OH302", name="Fəlsəfə", ects=3)
        first = self._row([self.g_p], lecture_total=30, lecture_plan=30, subject=separate, credits="3")
        self._row([self.g_t], lecture_total=30, lecture_plan=30, subject=separate, credits="3")
        card = self._card_of(first)
        self.assertEqual(len(card["lecture"]["streams"]), 2)
        self.assertFalse(card["patok"])
        self.assertEqual(len(card["subject_hours"]), 1)  # eyni saat dəsti bir dəfə

    def test_seminar_only_row_and_odd_row_do_not_split_the_subject_hours(self):
        self._row(
            [self._group("134 X")],
            lecture_total=0,
            lecture_plan=0,
            seminar_total=15,
            seminar_plan=15,
            subject=self.politology,
            credits="3",
        )
        self._row(
            [self._group("134 Y")],
            lecture_total=30,
            lecture_plan=30,
            seminar_total=15,
            seminar_plan=15,
            subject=self.politology,
            credits="3",
        )
        self._row(
            [self._group("134 Z")],
            lecture_total=30,
            lecture_plan=30,
            seminar_total=20,
            seminar_plan=20,
            subject=self.politology,
            credits="3",
        )
        self.assertEqual(
            self._card_of(self.row_pol)["subject_hours"],
            [{"lecture": 30, "seminar": 15, "lab": 0, "total": 45, "form": ""}],
        )

    def test_unlinked_partner_counts_as_patok(self):
        partner = Subject.objects.create(organization=self.org, code="OH303", name="Tarix", ects=3)
        row = self._row([self.g_p], lecture_total=0, lecture_plan=30, subject=partner, credits="3")
        card = self._card_of(row)
        self.assertTrue(card["lecture"]["streams"][0]["orphan"])
        self.assertTrue(card["patok"])

    def test_education_forms_with_different_hours_are_labelled(self):
        self._row(
            [self._group("134 P q")],
            lecture_total=10,
            lecture_plan=10,
            seminar_total=6,
            seminar_plan=6,
            subject=self.politology,
            credits="3",
            education_form=EducationForm.QIYABI,
        )
        own = self._card_of(self.row_pol)["subject_hours"]
        self.assertEqual(
            [(item["form"], item["total"]) for item in own],
            [(str(EducationForm.EYANI.label), 45), (str(EducationForm.QIYABI.label), 16)],
        )

    def test_plan_falls_back_to_total_over_multiplier(self):
        lab = Subject.objects.create(organization=self.org, code="OH304", name="Fizika lab", ects=3)
        row = self._row(
            [self.g_t], lecture_total=0, lecture_plan=0, seminar_total=0, seminar_plan=0, subject=lab, credits="3"
        )
        type(row).objects.filter(pk=row.pk).update(lab_total=30, subgroup_count=2, total_hours=30)
        card = self._card_of(row)
        self.assertEqual(card["subject_hours"], [{"lecture": 0, "seminar": 0, "lab": 15, "total": 15, "form": ""}])

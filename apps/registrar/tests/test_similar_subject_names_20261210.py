"""Sahib 2026-12-10: imtahan yaradılanda «oxşar fənn var — bunu nəzərdə tuturdunuz?» ipucunun ad qaydası."""

from django.test import SimpleTestCase

from apps.registrar.subject_duplicates import similar_subject_names


class SimilarSubjectNamesTests(SimpleTestCase):
    def test_owner_cases_are_similar(self):
        self.assertTrue(similar_subject_names("Xarici dil-1", "İxtisasyönümlü xarici dil-1"))
        self.assertTrue(similar_subject_names("Xarici dil 3", "İxtisasyönümlü xarici dil-3"))
        self.assertTrue(similar_subject_names("İxtisasyönümlü xarici dil-3", "İxtisasyönümlü alman dili-3"))
        self.assertTrue(
            similar_subject_names("İnformasiya texnologiyaları (İxtisas üzrə)", "İnformasiya texnologiyaları")
        )

    def test_different_level_or_unrelated_subject_is_not_similar(self):
        self.assertFalse(similar_subject_names("Xarici dil-1", "Xarici dil-3"))
        self.assertFalse(similar_subject_names("Fizika", "Kimya"))
        self.assertFalse(similar_subject_names("Azərbaycan tarixi", "Dünya tarixi"))
        self.assertFalse(similar_subject_names("", "Fizika"))

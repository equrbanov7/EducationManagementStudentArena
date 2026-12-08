"""Sahib 2026-12-08: «Elanlar» — şəbəkə görünüşü (defolt), səliqəli filtr paneli, elan şəkli, çoxdilli elan.

* Şəkil: yalnız JPG/PNG/WEBP; serverdə JPEG kimi yenidən kodlanır (metadata atılır, ölçü kiçildilir); yalnız
  elanı görən (və ya idarə edən) istifadəçiyə ``image/jpeg`` + ``nosniff`` ilə verilir; şəkil olmayan fayl rədd.
* Dillər: az əsasdır; seçilmiş dildə başlıq məcburidir; səhifə dili tərcümə dilidirsə tərcümə göstərilir,
  boş sahə az qalır; seçilməmiş dilin mətni saxlanmır.
* Kabinet: görünüş açarı (şəbəkə / siyahı) və kateqoriya seqmenti; kartda şəkil.
"""

from __future__ import annotations

import io
import shutil
import tempfile

from django.core.files.uploadedfile import SimpleUploadedFile
from django.test import TestCase, override_settings
from django.urls import reverse
from django.utils import translation

from apps.announcements.forms import AnnouncementForm
from apps.announcements.models import Announcement
from apps.announcements.services import i18n, images
from core.rls import bypass_rls

from .world import build_world, client_for, make_announcement


def _png(size=(2400, 1200), name="cover.png", mode="RGBA"):
    from PIL import Image

    buffer = io.BytesIO()
    Image.new(mode, size, (30, 120, 200, 255) if mode == "RGBA" else (30, 120, 200)).save(buffer, format="PNG")
    return SimpleUploadedFile(name, buffer.getvalue(), content_type="image/png")


class AnnouncementImageTest(TestCase):
    @classmethod
    def setUpTestData(cls):
        cls.w = build_world("annimg")

    def setUp(self):
        self.media = tempfile.mkdtemp(prefix="ann-img-")
        override = override_settings(MEDIA_ROOT=self.media)
        override.enable()
        self.addCleanup(override.disable)
        self.addCleanup(shutil.rmtree, self.media, ignore_errors=True)

    def _with_image(self, **fields):
        item = make_announcement(self.w, **fields)
        with bypass_rls():
            images.replace(item, _png())
            item.refresh_from_db()
        return item

    def test_upload_is_reencoded_as_small_jpeg(self):
        from PIL import Image

        item = self._with_image(title="Şəkilli elan")
        self.assertTrue(item.image.name.endswith(".jpg"))
        with item.image.open("rb") as handle, Image.open(handle) as stored:
            self.assertEqual(stored.format, "JPEG")
            self.assertLessEqual(max(stored.size), 1600)

    def test_non_image_and_wrong_extension_are_rejected(self):
        from django.core.exceptions import ValidationError

        fake = SimpleUploadedFile("cover.png", b"<html><script>alert(1)</script></html>", content_type="image/png")
        with self.assertRaises(ValidationError):
            images.encode(fake)
        with self.assertRaises(ValidationError):
            images.encode(SimpleUploadedFile("cover.svg", b"<svg/>", content_type="image/svg+xml"))

    def test_image_served_only_to_audience(self):
        item = self._with_image(title="Tələbələrə şəkilli elan", units=[self.w["g1"].pk])
        url = reverse("announcements:image", args=[item.pk])
        response = client_for(self.w["org"], self.w["s1"]).get(url)
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response["Content-Type"], "image/jpeg")
        self.assertEqual(response["X-Content-Type-Options"], "nosniff")
        self.assertEqual(client_for(self.w["org"], self.w["s2"]).get(url).status_code, 404)

    def test_card_and_detail_show_image(self):
        item = self._with_image(title="Kartda şəkil")
        client = client_for(self.w["org"], self.w["s1"])
        listing = client.get(reverse("accounts:profile"), {"section": "announcements"}).content.decode()
        self.assertIn(reverse("announcements:image", args=[item.pk]), listing)
        self.assertIn("ann-card__media has-image", listing)
        detail = client.get(reverse("accounts:profile"), {"section": "announcements", "elan": item.pk}).content.decode()
        self.assertIn("ann-detail__hero", detail)

    def test_remove_image(self):
        item = self._with_image(title="Silinən şəkil")
        with bypass_rls():
            self.assertTrue(images.remove(item))
            item.refresh_from_db()
        self.assertFalse(item.image)


class AnnouncementLanguagesTest(TestCase):
    @classmethod
    def setUpTestData(cls):
        cls.w = build_world("annlang")

    def _multilang(self):
        return make_announcement(
            self.w,
            title="Qış sessiyası başlayır",
            summary="Cədvəl dərc olundu",
            languages=["en", "ru"],
            **{"tr-en-title": "Winter session starts", "tr-en-summary": "", "tr-ru-title": "Начинается сессия"},
        )

    def test_translations_saved_only_for_selected_languages(self):
        item = make_announcement(
            self.w, title="Bir dil", languages=["en"], **{"tr-en-title": "One language", "tr-de-title": "Eine Sprache"}
        )
        self.assertEqual(item.languages, ["en"])
        self.assertEqual(item.translations, {"en": {"title": "One language"}})

    def test_selected_language_requires_title(self):
        form = AnnouncementForm(
            {
                "title": "Başlıq",
                "category": "general",
                "priority": "0",
                "audience_families": ["students"],
                "apply_mode": "none",
                "languages": ["en"],
                "tr-en-title": "",
            },
            organization=self.w["org"],
        )
        self.assertFalse(form.is_valid())
        self.assertIn("languages", form.errors)

    def test_list_shows_translation_in_page_language_with_az_fallback(self):
        self._multilang()
        client = client_for(self.w["org"], self.w["s1"])
        with translation.override("en"):
            body = client.get(reverse("announcements:list"), HTTP_ACCEPT_LANGUAGE="en").json()["html"]
        self.assertIn("Winter session starts", body)
        self.assertIn("Cədvəl dərc olundu", body)  # boş tərcümə sahəsi → az
        az = client.get(reverse("announcements:list")).json()["html"]
        self.assertIn("Qış sessiyası başlayır", az)

    def test_localize_does_not_touch_unselected_language(self):
        item = self._multilang()
        item.translations["de"] = {"title": "Nicht gewählt"}
        i18n.localize(item, "de")
        self.assertEqual(item.title, "Qış sessiyası başlayır")
        self.assertEqual(item.display_language, "az")
        i18n.localize(item, "ru")
        self.assertEqual(item.title, "Начинается сессия")

    def test_search_still_uses_az_text(self):
        self._multilang()
        client = client_for(self.w["org"], self.w["s1"])
        body = client.get(reverse("announcements:list"), {"q": "sessiyası"}).json()["html"]
        self.assertIn("ann-card", body)


class CabinetToolbarTest(TestCase):
    @classmethod
    def setUpTestData(cls):
        cls.w = build_world("anngrid")
        make_announcement(cls.w, title="Şəbəkə görünüşü")

    def test_panel_defaults_to_grid_with_view_toggle_and_category_segment(self):
        body = (
            client_for(self.w["org"], self.w["s1"])
            .get(reverse("accounts:profile"), {"section": "announcements"})
            .content.decode()
        )
        self.assertIn('data-ann-view-mode="grid"', body)
        self.assertIn('data-ann-view="grid"', body)
        self.assertIn('data-ann-view="list"', body)
        self.assertIn('data-ann-cat="exam"', body)
        self.assertIn('name="category"', body)
        self.assertIn("announcements_grid.css", body)

    def test_category_filter_via_segment_value(self):
        make_announcement(self.w, title="Tədbir elanı", category="event")
        client = client_for(self.w["org"], self.w["s1"])
        body = client.get(reverse("announcements:list"), {"category": "event"}).json()["html"]
        self.assertIn("Tədbir elanı", body)
        self.assertNotIn("Şəbəkə görünüşü", body)


class ManageFormTest(TestCase):
    @classmethod
    def setUpTestData(cls):
        cls.w = build_world("annform")

    def test_form_has_image_and_language_sections(self):
        html = client_for(self.w["org"], self.w["owner"]).get(reverse("announcements:manage_create")).content.decode()
        self.assertIn('name="image"', html)
        self.assertIn('data-annm-lang-panel="en"', html)
        self.assertIn('name="tr-ru-title"', html)
        self.assertIn("manage_media.css", html)

    def test_create_with_image_and_translation_via_view(self):
        media = tempfile.mkdtemp(prefix="ann-form-")
        self.addCleanup(shutil.rmtree, media, ignore_errors=True)
        data = {
            "title": "Formadan şəkilli elan",
            "category": "event",
            "priority": "0",
            "audience_families": ["students"],
            "apply_mode": "none",
            "popup_mode": "none",
            "languages": ["en"],
            "tr-en-title": "Announcement with image",
            "image": _png(name="banner.png", mode="RGB"),
            "then": "save",
        }
        with override_settings(MEDIA_ROOT=media):
            response = client_for(self.w["org"], self.w["owner"]).post(reverse("announcements:manage_create"), data)
        self.assertEqual(response.status_code, 302)
        with bypass_rls():
            item = Announcement.objects.get(organization=self.w["org"], title="Formadan şəkilli elan")
        self.assertTrue(item.image)
        self.assertEqual(item.translations["en"]["title"], "Announcement with image")

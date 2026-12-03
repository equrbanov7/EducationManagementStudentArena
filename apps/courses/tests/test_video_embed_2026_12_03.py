"""Kurs video dərsləri (2026-12-03): YouTube / Vimeo URL-i yalnız ciddi formatda oynadıcıya çevrilir."""

from django.conf import settings
from django.test import SimpleTestCase

from apps.courses.models import CourseResource
from apps.courses.video_embed import embed_for


class EmbedForTest(SimpleTestCase):
    def test_youtube_variants(self):
        for url in (
            "https://www.youtube.com/watch?v=PkZNo7MFNFg",
            "https://youtu.be/PkZNo7MFNFg",
            "https://www.youtube.com/embed/PkZNo7MFNFg",
            "https://m.youtube.com/watch?v=PkZNo7MFNFg&list=x",
            "https://www.youtube.com/shorts/PkZNo7MFNFg",
        ):
            embed = embed_for(url)
            self.assertIsNotNone(embed, url)
            self.assertEqual(embed.embed_url.split("?")[0], "https://www.youtube-nocookie.com/embed/PkZNo7MFNFg")

    def test_start_time(self):
        self.assertIn("start=90", embed_for("https://youtu.be/PkZNo7MFNFg?t=1m30s").embed_url)

    def test_vimeo(self):
        embed = embed_for("https://vimeo.com/76979871")
        self.assertEqual(embed.embed_url.split("?")[0], "https://player.vimeo.com/video/76979871")

    def test_rejects_untrusted(self):
        for url in (
            "javascript:alert(1)",
            "https://evil.example/watch?v=PkZNo7MFNFg",
            'https://www.youtube.com/watch?v=bad"id<x>',
            "https://www.youtube.com/channel/UC123",
            "https://youtube.com.evil.example/watch?v=PkZNo7MFNFg",
            "",
        ):
            self.assertIsNone(embed_for(url), url)

    def test_resource_property_ignores_files(self):
        self.assertIsNotNone(CourseResource(url="https://youtu.be/PkZNo7MFNFg").video_embed)
        self.assertIsNone(CourseResource(url="https://docs.python.org/3/").video_embed)

    def test_csp_allows_only_player_hosts(self):
        frame_src = settings.CONTENT_SECURITY_POLICY["DIRECTIVES"]["frame-src"]
        self.assertIn("https://www.youtube-nocookie.com", frame_src)
        self.assertNotIn("https://www.youtube.com", frame_src)
        self.assertNotIn("*", frame_src)


class TopicBlocksFilterTest(SimpleTestCase):
    def test_labelled_paragraphs_become_blocks(self):
        from apps.courses.templatetags.course_resources import topic_blocks

        blocks = topic_blocks("Məqsəd: HTML öyrənmək.\n\nPraktiki tapşırıq: səhifə qurun.\n\nAdi abzas: bəli")
        self.assertEqual([block["kind"] for block in blocks], ["goal", "task", "text"])
        self.assertEqual(blocks[1]["text"], "səhifə qurun.")
        self.assertEqual(topic_blocks(""), [])

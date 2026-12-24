"""Laboratoriya otağı şablonları: hər partial kompilyasiya olunur, İT kartları whitelist ilə üst-üstə düşür.

2026-12-04: kartların avtomatik birləşdirilməsi ``_cards_it.html``-də ``{% comment %}`` blokunu qırmışdı — səhifə
500 verirdi, amma heç bir test bu partial-ı render etmirdi. Bu test şablonları DB-siz kompilyasiya edir.
"""

import re
from pathlib import Path

from django.template.loader import get_template
from django.test import SimpleTestCase

from apps.labs.models.science_room import SCIENCE_EXPERIMENTS

TEMPLATES = Path(__file__).resolve().parents[1] / "templates" / "labs" / "science_room"
STATIC = Path(__file__).resolve().parents[1] / "static" / "labs" / "science_room"


class ScienceRoomTemplatesTests(SimpleTestCase):
    def test_every_partial_compiles(self):
        names = sorted(p.relative_to(TEMPLATES.parent.parent).as_posix() for p in TEMPLATES.rglob("*.html"))
        self.assertGreater(len(names), 10)
        for name in names:
            with self.subTest(template=name):
                get_template(name)

    def test_it_cards_match_the_whitelist_and_scenarios(self):
        html = (TEMPLATES / "_cards_it.html").read_text(encoding="utf-8")
        body = re.sub(r"{% comment %}.*?{% endcomment %}", "", html, flags=re.S)
        cards = re.findall(r'data-experiment="(it_[a-z0-9_]+)" data-task-total="(\d+)"', body)
        ids = [card_id for card_id, _ in cards]
        self.assertEqual(len(ids), len(set(ids)), "təkrar kart")
        self.assertEqual(set(ids), {e for e in SCIENCE_EXPERIMENTS if e.startswith("it_")})
        for card_id, total in cards:
            with self.subTest(card=card_id):
                self.assertTrue((STATIC / "experiments" / f"{card_id}.js").is_file())
                scenario = (STATIC / "itlab" / "scenarios" / f"{card_id}.js").read_text(encoding="utf-8")
                tasks = scenario.split("tasks:", 1)[1] if "tasks:" in scenario else ""
                self.assertTrue(tasks, "ssenaridə tasks yoxdur")
                self.assertTrue(4 <= int(total) <= 6, f"data-task-total={total}")

    def test_code_and_ctf_wrappers_repeat_the_server_task_lists(self):
        """Lobbi irəliləyişi sarğıdakı siyahıdan, yoxlama serverdən gəlir — ikisi ayrılsa tapşırıq bağlanmır."""
        from apps.labs.science import code_tasks, ctf

        expected = {
            f"code_{key}": [(t.id, t.title) for t in code_tasks.TASKS if t.set == key] for key in code_tasks.SETS
        }
        expected |= {
            f"ctf_{key}": [(c.id, c.title) for c in ctf.CHALLENGES if c.category == key] for key in ctf.CATEGORIES
        }
        expected["code_free"] = []
        for card_id, tasks in expected.items():
            with self.subTest(card=card_id):
                self.assertIn(card_id, SCIENCE_EXPERIMENTS)
                source = (STATIC / "experiments" / f"{card_id}.js").read_text(encoding="utf-8")
                self.assertEqual(re.findall(r'\{id: "(\w+)", text: "([^"]+)"\}', source), tasks)
                html = (TEMPLATES / f"_cards_{card_id.split('_')[0]}.html").read_text(encoding="utf-8")
                self.assertIn(f'data-experiment="{card_id}" data-task-total="{len(tasks)}"', html)

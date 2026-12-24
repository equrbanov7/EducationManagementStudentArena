"""Kod otağının tapşırıqları (2026-12-25): quruluş, gizli testlərin sızmaması, çıxışın müqayisəsi."""

import json

from django.test import SimpleTestCase

from apps.labs.science import code_tasks as ct


class CodeTasksTests(SimpleTestCase):
    def test_structure(self):
        self.assertEqual(len(ct.TASKS), len(ct.TASKS_BY_ID))
        for task in ct.TASKS:
            with self.subTest(task.id):
                self.assertIn(task.set, ct.SETS)
                self.assertTrue(1 <= len(task.tests) <= 4, "yoxlama icra serverini uzun tutmamalıdır")
                self.assertTrue(task.samples and len(task.hints) == 3)
                for stdin in task.samples + task.tests:
                    answer = task.solve(stdin)
                    self.assertTrue(answer and answer.isascii(), "çıxış ASCII olmalıdır")
                answers = {task.solve(s) for s in task.tests}
                self.assertGreater(len(answers), 1, "sabit cavab bütün testləri keçməməlidir")

    def test_known_answers(self):
        known = {
            "cem_n": ("1000000\n", "500000500000"),
            "sade": ("999950884\n", "MUREKKEB"),
            "qepik": ("6\n1 3 4\n", "2"),
            "artan": ("6\n3 1 4 2 5 9\n", "4"),
            "sezar": ("3\nvdodp\n", "salam"),
            "labirint": ("2 2\n.#\n#.\n", "-1"),
            "moterize": ("([)]\n", "NO"),
        }
        for task_id, (stdin, answer) in known.items():
            self.assertEqual(ct.TASKS_BY_ID[task_id].solve(stdin), answer)

    def test_public_view_hides_tests(self):
        for task in ct.TASKS:
            public = ct.public_task(task)
            self.assertEqual(public["tests"], len(task.tests))
            hidden = [s for s in task.tests if s not in task.samples and len(s) > 12]
            text = json.dumps(public)
            for stdin in hidden:
                self.assertNotIn(json.dumps(stdin)[1:-1], text)

    def test_output_comparison_ignores_only_trailing_space(self):
        task = ct.TASKS_BY_ID["fizzbuzz"]
        self.assertTrue(ct.output_matches(task, "3\n", "1 \r\n2\nFizz\n\n"))
        self.assertFalse(ct.output_matches(task, "3\n", "1\n\n2\nFizz"))
        self.assertFalse(ct.output_matches(task, "3\n", "1 2 Fizz"))

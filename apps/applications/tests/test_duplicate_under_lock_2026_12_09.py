"""Audit 2026-12-09 (LOW): eyni anlı iki klik iki müraciət yaratmamalıdır.

Dublikat yoxlaması əvvəl sayğac kilidindən (``next_number``) ƏVVƏL, kilidsiz gedirdi: iki paralel sorğu hər ikisi
«dublikat yoxdur» görür, sonra növbə ilə kilidi alıb hər biri müraciət yaradırdı. İndi yoxlama kilid ALINANDAN
SONRA gedir. Test yarışı deterministik canlandırır: ikinci sorğu sayğac kilidini gözləyərkən birincinin müraciəti
commit olunur (``next_number`` daxilində yaradılır) — ikinci sorğu onu görməli və ``duplicate.recent`` ilə rədd
olunmalıdır (tranzaksiya geri qayıdır, nömrə sərf olunmur).
"""

from __future__ import annotations

from unittest.mock import patch

from django.test import TestCase

from apps.applications.services import submit as submit_module
from apps.applications.state_machine import TransitionDenied
from apps.applications.tests.factories import kind_of, make_world


class DuplicateUnderCounterLockTest(TestCase):
    def test_click_committed_while_waiting_for_the_counter_lock_is_seen(self):
        world = make_world("app-dup-lock")
        payload = {
            "organization": world["organization"],
            "user": world["student"],
            "kind": kind_of(world, "diger"),
            "subject": "QA- eyni anlı iki klik",
            "body": "Eyni anda iki dəfə basılan göndər düyməsinin mətni.",
        }
        real_next_number = submit_module.next_number
        state = {"raced": False}

        def next_number_with_concurrent_commit(organization):
            if not state["raced"]:
                state["raced"] = True
                submit_module.submit_application(**payload)  # «birinci klik» bu anda commit olunur
            return real_next_number(organization)

        with patch.object(submit_module, "next_number", side_effect=next_number_with_concurrent_commit):
            with self.assertRaises(TransitionDenied) as ctx:
                submit_module.submit_application(**payload)
        # Köhnə kodda yoxlama kilidsiz, ``next_number``-dan ƏVVƏL gedirdi — rədd olmur, ikinci müraciət yaranırdı.
        # (Canlandırma eyni tranzaksiyadadır: rədd «birinci klik»i də geri qaytarır, ona görə say yoxlanmır.)
        self.assertEqual(ctx.exception.code, "duplicate.recent")

"""«×4 və ya sıfır» güc rejimi (sahib 2026-12-08) — server qaydaları.

Sahib: «live examda kimsə cavab verməsə sıfırlanır nəticəsi, amma düz cavab verənin nəticəsi eyni zamanda
4x kimi hesablansın». Bir sual üçün (bomba / ×2 kimi):

* düzgün (və qismən düzgün) cavabın xalı ×4; səhv cavab — adi qayda (0), sıfırlama yoxdur;
* cavabsız qalan oyunçunun bu oyundakı ÜMUMİ balı reveal anında 0 olur (gec qoşulan / çıxarılan istisna,
  neytral sualda yoxdur);
* ×4 ×2-ni əvəz edir (×8 yoxdur), bomba ilə birgə işləyir; nəşrdə istehlak olunur; ədalət qapısı eynidir.
"""

from __future__ import annotations

import json
from unittest.mock import patch

from django.test import TestCase
from django.utils import timezone

from apps.live_exam.domain.question_config import resolve_question_config
from apps.live_exam.domain.session import question_points
from apps.live_exam.models import LiveAnswer, LivePlayer, LiveSession
from apps.live_exam.power_modes import (
    DOUBLE_MULTIPLIER,
    QUAD_MULTIPLIER,
    QUAD_RESETS_KEY,
    apply_power_points,
    points_multiplier,
    quad_resets_for,
)
from apps.live_exam.reveal import build_reveal_bundle
from apps.live_exam.scoring import save_answer_and_score
from apps.live_exam.services import (
    publish_question,
    reveal_current,
    update_host_settings,
    update_host_settings_with_modifiers,
)
from apps.live_exam.session_settings import default_session_settings, get_session_settings
from apps.live_exam.tests import test_scoring as fixtures


class _Config:
    def __init__(self, *, is_double=False, is_quad=False):
        self.is_double = is_double
        self.is_quad = is_quad


class QuadModeUnitTests(TestCase):
    def test_default_is_off_and_public(self):
        self.assertFalse(default_session_settings()["quad_mode"])

    def test_quad_multiplies_positive_points_and_replaces_double(self):
        score = apply_power_points(_Config(is_quad=True), {"awarded_points": 350})
        self.assertEqual((score["awarded_points"], score["points_multiplier"]), (1400, QUAD_MULTIPLIER))
        both = apply_power_points(_Config(is_double=True, is_quad=True), {"awarded_points": 350})
        self.assertEqual((both["awarded_points"], both["points_multiplier"]), (1400, QUAD_MULTIPLIER))
        zero = apply_power_points(_Config(is_quad=True), {"awarded_points": 0})
        self.assertEqual(zero["awarded_points"], 0)
        self.assertEqual(points_multiplier(_Config(is_double=True)), DOUBLE_MULTIPLIER)
        self.assertEqual(points_multiplier(_Config()), 1)

    def test_ledger_reader_ignores_other_questions_and_garbage(self):
        class Session:
            host_settings = {QUAD_RESETS_KEY: {"5": {"7": 900, "x": 1, "8": -3}, "6": "garbage"}}

        self.assertEqual(quad_resets_for(Session(), 5), {7: 900, 8: 0})
        self.assertEqual(quad_resets_for(Session(), 6), {})
        self.assertEqual(quad_resets_for(Session(), 7), {})


class QuadModeRoundTests(TestCase):
    """Fikstür: test_scoring-in sessiyası (1 sual, 1 düzgün + 1 səhv variant). Oyunçular: player (1000), other (500)."""

    def setUp(self):
        fixtures.LiveExamSaveAnswerDuplicateTest.setUp(self)
        self.session.state = LiveSession.STATE_LOBBY
        self.session.save(update_fields=["state"])
        LivePlayer.objects.filter(pk=self.player.pk).update(score=1000, streak=2)
        self.other = LivePlayer.objects.create(session=self.session, nickname="Other", client_id="other", score=500)
        self.wrong = self.question.options.filter(is_correct=False).get()

    def publish(self, **flags):
        """Ayarı silahlandırır və sualı nəşr edir (qayda dondurulur, bayraq istehlak olunur)."""
        if flags:
            update_host_settings(self.session, flags, max_participants_cap=200)
        payload = publish_question(self.session, self.question, idx=0, total=1)
        # Cavab pəncərəsi açıq olsun (nəşr oxunma/giriş fazası qoyur).
        now = timezone.now()
        self.session.question_started_at = now - timezone.timedelta(seconds=60)
        self.session.question_ends_at = now + timezone.timedelta(seconds=15)
        self.session.save(update_fields=["question_started_at", "question_ends_at"])
        return payload

    def submit(self, option, player=None):
        player = player or self.player
        with patch("apps.live_exam.scoring._kahoot_time_factor", return_value=1.0):
            return save_answer_and_score(
                pin=self.session.pin,
                player_id=player.pk,
                client_id=player.client_id,
                question_id=self.question.pk,
                option_ids=[option.pk],
                answer_ms=0,
            )

    def reveal(self):
        result = reveal_current(self.session)
        self.assertTrue(result["ok"], result)
        self.session.refresh_from_db()
        return build_reveal_bundle(self.session, self.question.pk)

    def scores(self):
        return {p.nickname: p.score for p in LivePlayer.all_objects.filter(session=self.session)}

    # ── Bal ──────────────────────────────────────────────────────────

    def test_correct_answer_gets_four_times_the_points(self):
        self.publish(quad_mode=True)
        ok, result = self.submit(self.correct_option)
        self.assertTrue(ok)
        base = question_points(self.session, self.question)
        answer = LiveAnswer.objects.get(player=self.player)
        self.assertEqual(answer.awarded_points, base * QUAD_MULTIPLIER)
        self.assertEqual(result["answer"]["points_multiplier"], QUAD_MULTIPLIER)
        self.player.refresh_from_db()
        self.assertEqual(self.player.score, 1000 + base * QUAD_MULTIPLIER)

    def test_wrong_answer_is_zero_but_not_reset(self):
        self.publish(quad_mode=True)
        self.submit(self.wrong)
        self.submit(self.wrong, player=self.other)  # hamı cavab verdi → avtomatik reveal
        self.session.refresh_from_db()
        self.assertEqual(self.session.state, LiveSession.STATE_REVEAL)
        bundle = build_reveal_bundle(self.session, self.question.pk)
        self.assertEqual(self.scores(), {"DupPlayer": 1000, "Other": 500})
        self.assertEqual(bundle.host["quad_reset_count"], 0)
        self.assertNotIn(QUAD_RESETS_KEY, self.session.host_settings)

    def test_no_answer_resets_total_score_at_reveal(self):
        # Son sual deyil — reveal paketində liderlik (previous_top) olsun.
        extra = self.question.__class__.objects.create(exam=self.exam, text="Next", order=2, points=1000)
        self.session.selected_question_ids = [self.question.pk, extra.pk]
        self.session.save(update_fields=["selected_question_ids"])
        self.publish(quad_mode=True)
        self.submit(self.correct_option, player=self.other)
        bundle = self.reveal()
        base = question_points(self.session, self.question)
        self.assertEqual(self.scores(), {"DupPlayer": 0, "Other": 500 + base * QUAD_MULTIPLIER})
        self.assertEqual(
            self.session.host_settings[QUAD_RESETS_KEY],
            {str(self.question.pk): {str(self.player.pk): 1000}},
        )
        for payload in (bundle.host, bundle.players):
            self.assertTrue(payload["is_quad"])
            self.assertFalse(payload["is_double"])
            self.assertEqual(payload["points_multiplier"], QUAD_MULTIPLIER)
            self.assertEqual(payload["quad_reset_count"], 1)
        self.assertEqual(bundle.host["quad_resets"][0]["player_id"], self.player.pk)
        self.assertEqual(bundle.host["quad_resets"][0]["score_reset_amount"], 1000)
        self.assertNotIn("quad_resets", bundle.players)  # adlar yalnız aparıcıya
        missed = json.loads(bundle.personal[str(self.player.pk)])
        self.assertEqual((missed["quad_missed"], missed["quad_reset_amount"], missed["total_score"]), (True, 1000, 0))
        self.assertNotIn("player_answer", missed)
        winner = json.loads(bundle.personal[str(self.other.pk)])
        self.assertNotIn("quad_missed", winner)
        self.assertEqual(winner["player_answer"]["points_multiplier"], QUAD_MULTIPLIER)
        # Liderlik animasiyası: sualdan əvvəlki bal sıfırlanmadan əvvəlki baldır.
        before = {row["player_id"]: row["score"] for row in bundle.host["previous_top"]}
        self.assertEqual(before[self.player.pk], 1000)
        # Seriya da sıfırlanır (köhnə qayda).
        self.player.refresh_from_db()
        self.assertEqual(self.player.streak, 0)

    def test_reset_scope_skips_late_joiners_and_removed_but_includes_disconnected(self):
        self.publish(quad_mode=True)
        late = LivePlayer.objects.create(
            session=self.session, nickname="Late", client_id="late", score=300, active_from_index=1
        )
        removed = LivePlayer.objects.create(
            session=self.session, nickname="Gone", client_id="gone", score=400, removed_at=timezone.now()
        )
        LivePlayer.objects.filter(pk=self.other.pk).update(is_connected=False)
        bundle = self.reveal()
        self.assertEqual(self.scores(), {"DupPlayer": 0, "Other": 0, "Late": 300, "Gone": 400})
        self.assertEqual(bundle.host["quad_reset_count"], 2)
        late_view = json.loads(bundle.personal[str(late.pk)])
        self.assertTrue(late_view["late_join_pending"])
        self.assertNotIn("quad_missed", late_view)
        self.assertNotIn(str(removed.pk), bundle.personal)

    def test_neutral_question_never_resets(self):
        self.question.options.update(is_correct=False)
        self.publish(quad_mode=True)
        bundle = self.reveal()
        self.assertEqual(self.scores(), {"DupPlayer": 1000, "Other": 500})
        self.assertEqual(bundle.host["quad_reset_count"], 0)

    def test_plain_question_does_not_reset_and_keeps_earlier_history(self):
        raw = dict(self.session.host_settings or {})
        raw[QUAD_RESETS_KEY] = {"999": {str(self.player.pk): 5}}
        self.session.host_settings = raw
        self.session.save(update_fields=["host_settings"])
        self.publish()
        bundle = self.reveal()
        self.assertEqual(self.scores(), {"DupPlayer": 1000, "Other": 500})
        self.assertFalse(bundle.host["is_quad"])
        self.assertEqual(bundle.host["quad_reset_count"], 0)
        # Əvvəlki ×4 sualının qeydi oyun boyu qalır (kimin balının niyə sıfırlandığı sonradan da görünür).
        self.assertEqual(self.session.host_settings[QUAD_RESETS_KEY], {"999": {str(self.player.pk): 5}})

    def test_all_answered_auto_reveal_resets_nobody(self):
        self.publish(quad_mode=True)
        self.submit(self.wrong)
        self.submit(self.correct_option, player=self.other)  # hamı cavab verdi → avtomatik reveal
        self.session.refresh_from_db()
        self.assertEqual(self.session.state, LiveSession.STATE_REVEAL)
        self.assertEqual(self.scores()["DupPlayer"], 1000)
        self.assertNotIn(QUAD_RESETS_KEY, self.session.host_settings)

    def test_reveal_twice_does_not_reset_again(self):
        self.publish(quad_mode=True)
        self.reveal()
        self.assertFalse(reveal_current(self.session)["ok"])  # artıq REVEAL — keçid bir dəfədir
        self.session.refresh_from_db()
        self.assertEqual(quad_resets_for(self.session, self.question.pk), {self.player.pk: 1000, self.other.pk: 500})

    # ── Birləşmələr ─────────────────────────────────────────────────

    def test_quad_with_bomb_correct_times_four_wrong_bomb_missed_reset(self):
        third = LivePlayer.objects.create(session=self.session, nickname="Third", client_id="third", score=700)
        self.publish(quad_mode=True, bomb_mode=True)
        config = resolve_question_config(self.session, self.question)
        self.assertTrue(config.is_quad and config.is_bomb)
        self.submit(self.correct_option, player=self.other)
        self.submit(self.wrong, player=third)
        bundle = self.reveal()
        base = question_points(self.session, self.question)
        self.assertEqual(self.scores(), {"DupPlayer": 0, "Other": 500 + base * QUAD_MULTIPLIER, "Third": 0})
        self.assertTrue(LiveAnswer.objects.get(player=third).bomb_triggered)
        self.assertEqual((bundle.host["bomb_count"], bundle.host["quad_reset_count"]), (1, 1))

    def test_quad_replaces_double_and_both_flags_are_consumed(self):
        payload = self.publish(quad_mode=True, double_mode=True)
        self.session.refresh_from_db()
        config = resolve_question_config(self.session, self.question)
        self.assertTrue(config.is_quad)
        self.assertFalse(config.is_double)
        self.assertTrue(payload["question"]["is_quad"])
        self.assertFalse(payload["question"]["is_double"])
        self.assertFalse(payload["settings"]["quad_mode"])
        self.assertFalse(payload["settings"]["double_mode"])
        self.submit(self.correct_option)
        answer = LiveAnswer.objects.get(player=self.player)
        self.assertEqual(answer.awarded_points, question_points(self.session, self.question) * QUAD_MULTIPLIER)

    # ── Bir-sual qaydası + ədalət qapısı ───────────────────────────

    def test_publish_consumes_quad_flag_but_keeps_frozen_rule(self):
        payload = self.publish(quad_mode=True)
        self.session.refresh_from_db()
        self.assertFalse(self.session.host_settings["quad_mode"])
        self.assertFalse(get_session_settings(self.session)["quad_mode"])
        self.assertTrue(payload["question"]["is_quad"])
        self.assertTrue(resolve_question_config(self.session, self.question).is_quad)

    def test_toggle_on_unanswered_question_applies_now(self):
        self.publish()
        settings, modifiers = update_host_settings_with_modifiers(
            self.session, {"quad_mode": True}, max_participants_cap=200
        )
        self.assertTrue(modifiers["applied"])
        self.assertTrue(modifiers["is_quad"])
        self.assertEqual(modifiers["points_multiplier"], QUAD_MULTIPLIER)
        self.assertFalse(settings["quad_mode"])  # cari suala xərcləndi
        self.assertTrue(resolve_question_config(self.session, self.question).is_quad)
        self.reveal()
        self.assertEqual(self.scores(), {"DupPlayer": 0, "Other": 0})

    def test_toggle_after_an_answer_is_deferred(self):
        self.publish()
        self.submit(self.correct_option)
        settings, modifiers = update_host_settings_with_modifiers(
            self.session, {"quad_mode": True}, max_participants_cap=200
        )
        self.assertFalse(modifiers["applied"])
        self.assertFalse(modifiers["is_quad"])
        self.assertTrue(settings["quad_mode"])  # növbəti sual üçün silahlı qalır
        self.assertFalse(resolve_question_config(self.session, self.question).is_quad)
        self.reveal()
        self.assertEqual(self.scores()["Other"], 500)  # cari sual ×4 deyildi — sıfırlama yoxdur

    def test_quad_on_while_double_frozen_is_a_rule_change(self):
        self.publish(double_mode=True)
        _settings, modifiers = update_host_settings_with_modifiers(
            self.session, {"quad_mode": True}, max_participants_cap=200
        )
        self.assertTrue(modifiers["applied"])
        config = resolve_question_config(self.session, self.question)
        self.assertTrue(config.is_quad)
        self.assertFalse(config.is_double)


class QuadModeReviewFixTests(QuadModeRoundTests):
    """2026-12-08 kod yoxlaması: vaxtdan sonra basılma, bomba + ×4 birgə, sual ortasında bitirmə."""

    def _toggle(self, **flags):
        return update_host_settings_with_modifiers(self.session, flags, max_participants_cap=200)

    def test_quad_pressed_after_time_is_up_does_not_reset_everyone(self):
        self.publish()
        self.session.question_ends_at = timezone.now() - timezone.timedelta(seconds=5)
        self.session.save(update_fields=["question_ends_at"])
        settings, modifiers = self._toggle(quad_mode=True)
        self.assertFalse(modifiers["applied"])
        self.assertTrue(settings["quad_mode"])  # növbəti sual üçün silahlı qalır
        self.assertFalse(resolve_question_config(self.session, self.question).is_quad)
        self.reveal()
        self.assertEqual(self.scores(), {"DupPlayer": 1000, "Other": 500})

    def test_bomb_pressed_on_a_quad_question_keeps_quad(self):
        self.publish(quad_mode=True)
        _settings, modifiers = self._toggle(bomb_mode=True)
        self.assertTrue(modifiers["applied"])
        config = resolve_question_config(self.session, self.question)
        self.assertEqual((config.is_bomb, config.is_quad), (True, True))

    def test_quad_pressed_on_a_bomb_question_keeps_bomb(self):
        self.publish(bomb_mode=True)
        _settings, modifiers = self._toggle(quad_mode=True)
        self.assertTrue(modifiers["applied"])
        config = resolve_question_config(self.session, self.question)
        self.assertEqual((config.is_bomb, config.is_quad), (True, True))
        self.submit(self.wrong)  # bomba: səhv → sıfır
        self.reveal()
        self.assertEqual(self.scores(), {"DupPlayer": 0, "Other": 0})  # Other cavabsız → ×4 sıfırlaması

    def test_finishing_during_a_quad_question_applies_the_reset(self):
        from apps.live_exam.services import finish_session

        self.publish(quad_mode=True)
        self.submit(self.correct_option, player=self.other)
        finish_session(self.session)
        self.session.refresh_from_db()
        self.assertEqual(self.session.state, LiveSession.STATE_FINISHED)
        base = question_points(self.session, self.question)
        self.assertEqual(self.scores(), {"DupPlayer": 0, "Other": 500 + base * QUAD_MULTIPLIER})
        self.assertEqual(quad_resets_for(self.session, self.question.pk), {self.player.pk: 1000})

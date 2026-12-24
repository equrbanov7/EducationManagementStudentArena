"""Kod və CTF otağının irəliləyişi (2026-12-25): istifadəçi hansı tapşırığı həll edib, neçə cəhd və ipucu işlədib.

Bu, qiymət DEYİL — jurnala və imtahana getmir. Cavabın düzgünlüyünü yalnız server müəyyən edir
(``apps.labs.science``); ``wrong_streak`` / ``locked_until`` cavabı sadalamaqla tapmağın qarşısını alır.
"""

from django.conf import settings
from django.db import models


class ScienceChallengeProgress(models.Model):
    user = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name="science_challenges",
    )
    #: ``code:<id>`` və ya ``ctf:<id>``.
    challenge = models.CharField(max_length=48)
    attempts = models.PositiveIntegerField(default=0)
    wrong_streak = models.PositiveSmallIntegerField(default=0)
    locked_until = models.DateTimeField(null=True, blank=True)
    hints_used = models.PositiveSmallIntegerField(default=0)
    points = models.PositiveSmallIntegerField(default=0)
    solved_at = models.DateTimeField(null=True, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ("challenge",)
        constraints = [
            models.UniqueConstraint(fields=["user", "challenge"], name="labs_challenge_one_per_user"),
        ]

    def __str__(self):
        return f"{self.user_id}:{self.challenge}:{'solved' if self.solved_at else self.attempts}"

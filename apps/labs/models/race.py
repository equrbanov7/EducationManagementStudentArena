"""Laboratoriya yarışı (2026-12-25): tələbənin xalı, təcrübə nəticəsi və günün viktorinası.

Bu, OYUNDUR — qiymət deyil: jurnala, imtahana və reytinq balına heç yerdə bağlanmır. Laboratoriya tapşırıqlarını
brauzer bildirir, ona görə xal sübut sayılmır (qaydalar: ``apps.labs.race``).

* :class:`RacePlayer` — bir tələbənin yarışdakı sətri. ``joined_at`` boşdursa reytinqdə GÖRÜNMÜR (iştirak könüllüdür);
* :class:`RaceResult` — tələbənin bir təcrübədəki nəticəsi; təşkilat üzrə hər təcrübədə 1–3-cü yer TƏKDİR;
* :class:`RaceAward` — xal jurnalı: hər səbəb (``key``) bir oyunçuya bir dəfə yazılır;
* :class:`RaceQuiz` — günün viktorinası: bir oyunçuya gündə bir cəhd.

Hamısında ``organization_id`` var və RLS ilə qorunur (miqrasiya 0011).
"""

from django.conf import settings
from django.db import models
from django.db.models import Q
from django.db.models.functions import Lower

from core.models import TimeStampedModel, UUIDModel

NICKNAME_MAX = 20


class RacePlayer(UUIDModel, TimeStampedModel):
    class Display(models.TextChoices):
        NAME = "name", "name"
        NICK = "nick", "nick"

    organization = models.ForeignKey("organizations.Organization", on_delete=models.CASCADE, related_name="+")
    user = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name="lab_race_players")
    #: Qrup və fakültə akademik qeyddən götürülür və hər xalda təzələnir — reytinq sorğusu reyestrə müraciət etmir.
    group = models.ForeignKey(
        "organizations.OrgUnit", null=True, blank=True, on_delete=models.SET_NULL, related_name="+"
    )
    faculty = models.ForeignKey(
        "organizations.OrgUnit", null=True, blank=True, on_delete=models.SET_NULL, related_name="+"
    )
    joined_at = models.DateTimeField(null=True, blank=True)
    display = models.CharField(max_length=4, choices=Display.choices, default=Display.NAME, db_default="name")
    nickname = models.CharField(max_length=NICKNAME_MAX, blank=True, default="", db_default="")
    points = models.PositiveIntegerField(default=0, db_default=0)

    class Meta:
        ordering = ("-points", "created_at")
        constraints = [
            models.UniqueConstraint(fields=["organization", "user"], name="labs_race_one_player"),
            models.UniqueConstraint(
                "organization", Lower("nickname"), condition=~Q(nickname=""), name="labs_race_nickname"
            ),
        ]

    def __str__(self):
        return f"{self.user_id}:{self.points}"


class RaceResult(UUIDModel, TimeStampedModel):
    organization = models.ForeignKey(
        "organizations.Organization", on_delete=models.CASCADE, related_name="+", db_index=False
    )
    player = models.ForeignKey(RacePlayer, on_delete=models.CASCADE, related_name="results", db_index=False)
    experiment = models.CharField(max_length=40)
    room = models.CharField(max_length=20)
    tasks_done = models.PositiveSmallIntegerField(default=0, db_default=0)
    started_at = models.DateTimeField()
    finished_at = models.DateTimeField(null=True, blank=True)
    place = models.PositiveSmallIntegerField(null=True, blank=True)

    class Meta:
        ordering = ("experiment",)
        constraints = [
            models.UniqueConstraint(fields=["player", "experiment"], name="labs_race_one_result"),
            # Eyni anda bitirən iki tələbədən yalnız biri birinci olur: qərarı baza verir.
            models.UniqueConstraint(fields=["organization", "experiment", "place"], name="labs_race_one_place"),
            models.CheckConstraint(
                condition=Q(place__isnull=True) | Q(place__gte=1, place__lte=3), name="labs_race_place_1_3"
            ),
        ]

    def __str__(self):
        return f"{self.player_id}:{self.experiment}:{self.tasks_done}"


class RaceAward(models.Model):
    class Kind(models.TextChoices):
        TASK = "task", "task"
        FINISH = "finish", "finish"
        PLACE = "place", "place"
        QUIZ = "quiz", "quiz"

    organization = models.ForeignKey(
        "organizations.Organization", on_delete=models.CASCADE, related_name="+", db_index=False
    )
    player = models.ForeignKey(RacePlayer, on_delete=models.CASCADE, related_name="awards", db_index=False)
    kind = models.CharField(max_length=8, choices=Kind.choices)
    key = models.CharField(max_length=64)
    #: Viktorina xalında boşdur.
    room = models.CharField(max_length=20, blank=True, default="", db_default="")
    points = models.PositiveSmallIntegerField(default=0, db_default=0)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ("-created_at",)
        indexes = [
            models.Index(fields=["organization", "created_at"], name="labs_race_award_time"),
            models.Index(fields=["organization", "room", "created_at"], name="labs_race_award_room"),
        ]
        constraints = [models.UniqueConstraint(fields=["player", "key"], name="labs_race_award_once")]

    def __str__(self):
        return f"{self.player_id}:{self.key}:{self.points}"


class RaceQuiz(UUIDModel, TimeStampedModel):
    organization = models.ForeignKey(
        "organizations.Organization", on_delete=models.CASCADE, related_name="+", db_index=False
    )
    player = models.ForeignKey(RacePlayer, on_delete=models.CASCADE, related_name="quizzes", db_index=False)
    day = models.DateField()
    #: Sualların bank id-ləri — başlayanda dondurulur ki, bank yenilənəndə cəhd dəyişməsin.
    questions = models.JSONField(default=list)
    #: ``[{"pick": <bankdakı variantın nömrəsi>, "ok": bool, "ms": int, "points": int}]``.
    answers = models.JSONField(default=list)
    #: Cari sualın göstərildiyi an (server vaxtı); cavabdan sonra boşalır.
    shown_at = models.DateTimeField(null=True, blank=True)
    correct = models.PositiveSmallIntegerField(default=0, db_default=0)
    points = models.PositiveSmallIntegerField(default=0, db_default=0)
    finished_at = models.DateTimeField(null=True, blank=True)

    class Meta:
        ordering = ("-day",)
        indexes = [models.Index(fields=["organization", "day"], name="labs_race_quiz_day")]
        constraints = [models.UniqueConstraint(fields=["player", "day"], name="labs_race_quiz_once")]

    def __str__(self):
        return f"{self.player_id}:{self.day}:{self.points}"


__all__ = ["NICKNAME_MAX", "RaceAward", "RacePlayer", "RaceQuiz", "RaceResult"]

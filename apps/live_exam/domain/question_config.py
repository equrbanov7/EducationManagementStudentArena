"""
Bir sualın canlı oyun konfiqurasiyası (cavab növü, multi, bal rejimi, qəbul cavablar).

Konfiqurasiya sual NƏŞR olunanda ``host_settings["_question_config"]``-da
DONDURULUR (Audit 2026-09-28 LX-BE): müəllim oyun gedərkən yazılı cavab / multi
bal ayarlarını dəyişsə belə aktiv sualın qaydası dəyişmir — raund daxilində bütün
oyunçular eyni qayda ilə qiymətləndirilir. Dondurulmuş snapshot yoxdursa (köhnə
sessiya, testlər) canlı ayarlardan hesablanır.
"""

from __future__ import annotations

from dataclasses import dataclass
from typing import Any

from apps.live_exam.domain.session import configured_time_limit, safe_int, selection_limits
from apps.live_exam.session_settings import (
    MULTI_SCORING_KEYS,
    MULTI_SCORING_PARTIAL,
    normalize_session_settings,
)
from apps.live_exam.typed_answers import TEXT_MAX_LENGTH, dedupe_accepted, typed_eligibility

ANSWER_INPUT_CHOICE = "choice"
ANSWER_INPUT_TEXT = "text"
QUESTION_CONFIG_KEY = "_question_config"


@dataclass(frozen=True)
class QuestionConfig:
    question_id: int
    answer_input: str
    is_multi: bool
    max_select: int
    correct_ids: tuple[int, ...]
    accepted: tuple[str, ...]
    typo_tolerance: bool
    multi_scoring: str
    is_bomb: bool = False
    # 2026-11-10: «×2 Xal» rejimi nəşrdə dondurulur (power_modes.py).
    is_double: bool = False
    # 2026-12-08: «×4 və ya sıfır» — düzgün ×4, cavabsız → bal sıfırlanır (power_modes.py). ×2-ni əvəz edir.
    is_quad: bool = False

    @property
    def is_text(self) -> bool:
        return self.answer_input == ANSWER_INPUT_TEXT

    @property
    def is_neutral(self) -> bool:
        """Düzgün variantı olmayan choice sualı — heç kim düz ola bilməz (seriyaya təsirsiz)."""
        return not self.is_text and not self.correct_ids

    def to_payload_fields(self) -> dict[str, Any]:
        fields: dict[str, Any] = {
            "answer_input": self.answer_input,
            "is_bomb": self.is_bomb,
            "is_double": self.is_double,
            "is_quad": self.is_quad,
        }
        if self.is_text:
            fields["text_max_length"] = TEXT_MAX_LENGTH
        return fields


def _frozen_snapshot(session, question_id: int) -> dict[str, Any] | None:
    raw = getattr(session, "host_settings", None) or {}
    snapshot = raw.get(QUESTION_CONFIG_KEY) if isinstance(raw, dict) else None
    if not isinstance(snapshot, dict) or safe_int(snapshot.get("question_id"), 0) != int(question_id):
        return None
    return snapshot


def _bomb_key(exam_question) -> dict[str, Any]:
    correct_ids = [option.id for option in exam_question.options.all() if option.is_correct]
    is_multi, max_select = selection_limits(exam_question, len(correct_ids))
    return {"correct_ids": correct_ids, "is_multi": is_multi, "max_select": max_select}


def _live_rules(session, exam_question) -> dict[str, Any]:
    settings = normalize_session_settings(getattr(session, "host_settings", None) or {})
    typed_entry = (settings.get("typed_questions") or {}).get(str(exam_question.id))
    answer_input = ANSWER_INPUT_CHOICE
    accepted: list[str] = []
    if typed_entry is not None:
        eligible, defaults = typed_eligibility(exam_question)
        if eligible:
            answer_input = ANSWER_INPUT_TEXT
            accepted = dedupe_accepted(typed_entry.get("accepted") or []) or defaults
    # 2026-11-10: per-sual siyahı VƏ YA «Bomba rejimi» açarı (hər nəşr olunan sual bomba).
    is_bomb = int(exam_question.id) in settings.get("bomb_questions", []) or bool(settings.get("bomb_mode"))
    # Bomb penalties must retain the published answer key/selection limits.
    bomb_key = _bomb_key(exam_question) if is_bomb else None
    return {
        "bomb_key": bomb_key,
        "answer_input": answer_input,
        "accepted": accepted,
        "typo_tolerance": bool(settings.get("typed_typo_tolerance", True)),
        "multi_scoring": settings.get("multi_scoring") or MULTI_SCORING_PARTIAL,
        "is_bomb": is_bomb,
        # 2026-12-08: ×4 ×2-ni əvəz edir (×8 yoxdur) — hər ikisi basılıbsa sual yalnız ×4-dür.
        "is_double": bool(settings.get("double_mode")) and not bool(settings.get("quad_mode")),
        "is_quad": bool(settings.get("quad_mode")),
    }


def resolve_question_config(session, exam_question) -> QuestionConfig:
    """Sualın effektiv qaydası (dondurulmuş snapshot → canlı ayarlar)."""
    rules = _frozen_snapshot(session, exam_question.id) or _live_rules(session, exam_question)
    correct_ids = tuple(option.id for option in exam_question.options.all() if option.is_correct)
    bomb_key = rules.get("bomb_key") if rules.get("is_bomb") is True else None
    if isinstance(bomb_key, dict):
        correct_ids = tuple(int(value) for value in bomb_key.get("correct_ids", []))
    answer_input = rules.get("answer_input")
    if answer_input != ANSWER_INPUT_TEXT:
        answer_input = ANSWER_INPUT_CHOICE
    multi_scoring = rules.get("multi_scoring")
    if multi_scoring not in MULTI_SCORING_KEYS:
        multi_scoring = MULTI_SCORING_PARTIAL
    if answer_input == ANSWER_INPUT_TEXT:
        is_multi, max_select = False, 1
    else:
        is_multi, max_select = selection_limits(exam_question, len(correct_ids))
        if isinstance(bomb_key, dict):
            is_multi, max_select = bool(bomb_key["is_multi"]), max(1, safe_int(bomb_key["max_select"], 1))
    return QuestionConfig(
        question_id=int(exam_question.id),
        answer_input=answer_input,
        is_multi=is_multi,
        max_select=max_select,
        correct_ids=correct_ids,
        accepted=tuple(str(value) for value in (rules.get("accepted") or []) if str(value).strip()),
        typo_tolerance=bool(rules.get("typo_tolerance", True)),
        multi_scoring=multi_scoring,
        is_bomb=rules.get("is_bomb") is True,
        is_double=rules.get("is_double") is True and rules.get("is_quad") is not True,
        is_quad=rules.get("is_quad") is True,
    )


def freeze_question_config(session, exam_question) -> None:
    """Nəşr anında aktiv sualın qaydasını ``host_settings``-ə yazır (save çağıran edir)."""
    rules = _live_rules(session, exam_question)
    # 2026-10-08 (L2): sualın vaxtı da dondurulur — aparıcı vaxtı sual gedərkən dəyişsə
    # cari raundun pəncərəsi/«time_limit»-i dəyişmir, yeni dəyər növbəti sualdan keçərlidir.
    rules["time_limit"] = configured_time_limit(session, exam_question)
    raw = dict(getattr(session, "host_settings", None) or {})
    raw[QUESTION_CONFIG_KEY] = {"question_id": int(exam_question.id), **rules}
    session.host_settings = raw


def live_modifier_flags(session, exam_question) -> tuple[bool, bool, bool]:
    """CANLI ayarlardan ``(is_bomb, is_double, is_quad)`` — dondurulmuş snapshot nəzərə alınmır (2026-11-10)."""
    rules = _live_rules(session, exam_question)
    return bool(rules.get("is_bomb")), bool(rules.get("is_double")), bool(rules.get("is_quad"))


#: Ayar açarı → dondurulmuş qayda bayrağı.
MODE_FLAG = {"bomb_mode": "is_bomb", "double_mode": "is_double", "quad_mode": "is_quad"}


def requested_modifier_flags(frozen, requested: dict) -> tuple[bool, bool, bool]:
    """Dondurulmuş qayda + YALNIZ sorğuda gələn rejim açarları → ``(is_bomb, is_double, is_quad)`` (2026-12-08).

    Bir-sual rejimləri nəşrdə istehlak olunur (canlı ayarda artıq ``False``), ona görə sorğuda olmayan rejim
    dondurulmuş qaydada OLDUĞU KİMİ qalır: ×4 sualında 💣 basmaq ×4-ü silmir (bomba + ×4 birgə). Sorğuda açıq
    ``False`` gələn rejim (eyni ikona təkrar basmaq) cari sualdan götürülür. ×4 ×2-ni əvəz edir (×8 yoxdur).
    """
    flags = {flag: bool(getattr(frozen, flag, False)) for flag in MODE_FLAG.values()}
    for key, flag in MODE_FLAG.items():
        if key in requested:
            flags[flag] = bool(requested[key])
    if flags["is_quad"]:
        flags["is_double"] = False
    return flags["is_bomb"], flags["is_double"], flags["is_quad"]


def refreeze_question_modifiers(session, exam_question, flags: tuple[bool, bool, bool] | None = None) -> None:
    """Cari sualın dondurulmuş qaydasını CANLI ayarlarla yenidən qurur, VAXTI isə saxlayır.

    2026-11-10 (güc rejimləri): aparıcı bomba / ×2 / ×4 rejimini sual gedərkən dəyişəndə — hələ cavab
    yoxdursa — qayda yenilənir. Sualın dondurulmuş ``time_limit``-i dəyişmir (vaxt ayarı həmişə
    növbəti sualdan keçərlidir). Çağıran kilid altındadır və ``save`` edir.
    """
    previous = _frozen_snapshot(session, exam_question.id) or {}
    rules = _live_rules(session, exam_question)
    rules["time_limit"] = previous.get("time_limit") or configured_time_limit(session, exam_question)
    if flags is not None:
        # 2026-12-08: yalnız basılan rejim dəyişir, dondurulmuş digərləri qalır (``requested_modifier_flags``).
        rules["is_bomb"], rules["is_double"], rules["is_quad"] = flags
        rules["bomb_key"] = (previous.get("bomb_key") or _bomb_key(exam_question)) if flags[0] else None
    raw = dict(getattr(session, "host_settings", None) or {})
    raw[QUESTION_CONFIG_KEY] = {"question_id": int(exam_question.id), **rules}
    session.host_settings = raw

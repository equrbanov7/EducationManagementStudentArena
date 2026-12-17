"""Sorğu qurucusu (2026-09-30) — ümumi sorğunun nəticələri, iştirak, respondentlər.

AÇIQLAMA NƏZARƏTİ (anonim sorğu; müəllim qiymətləndirməsinin M-1/M-2 qaydaları ilə eyni ruh):

* Tam nəticə yalnız ilk dərcdən sonra (``results_published_at`` — bağlanma / ``closes_on``
  keçəndən sonra ilk baxış).
* CANLI ÜMUMİ NƏTİCƏ (sahib 2026-12-02, ``question_results(live=True)``): davam edən anonim
  sorğuda cəmi cavab ``≥ live_min`` (:func:`live_min_of` — ``LIVE_RESULTS_MIN_RESPONSES`` = 30,
  tenant artıra bilər, sorğunun k-həddi böyükdürsə o) olanda yalnız BÜTÜN sorğu üzrə aqreqat
  göstərilir: hər sualın həddi də ``live_min``-dir, kimlik yoxdur, ixrac / bölgü yoxdur, mətn
  cavabları sabit «təsadüfi» sırada (HMAC açarı ilə — göndəriş sırasını açmır, yükləmələr arasında
  da sıra dəyişmir). Cavablar buferdən ≥ k-lıq partiyalarla köçdüyü üçün iki baxış arasındakı
  fərq tək cavabı açmır; faizlər 5-ə, orta 0,1-ə yuvarlaqdır.
* ``n < k`` → bütün nəticə gizli; sualın özünün cavab sayı ``< k`` (məcburi olmayan sual) → o sual
  gizli. Paylanmalar yalnız FAİZLƏ (xam say yoxdur), saylar səbətlə (``count_bucket``), iştirak
  faizi 5-ə yuvarlaq (``round5``).
* Mətn cavabları yalnız sualın cavab sayı ``≥ k`` olanda, identifikatorsuz, TƏSADÜFİ sırada.
* Respondentlər (ad, tarix) YALNIZ şəxsli sorğuda və yalnız ``survey.manage`` daşıyana.
"""

from __future__ import annotations

import hashlib
import hmac
import random
from collections import Counter, defaultdict

from django.conf import settings
from django.contrib.auth import get_user_model
from django.db.models import Count
from django.utils import timezone
from django.utils.translation import pgettext

from ..constants import (
    CHOICE_KINDS,
    DEFAULT_MIN_GROUP_SIZE,
    MATRIX_NA,
    MATRIX_SCALE,
    TEXT_KINDS,
    QuestionKind,
    SurveyKind,
    SurveyStatus,
)
from ..defaults import LIKERT_LABELS
from ..models import Survey, SurveyParticipation, SurveySubmission, SurveySubmissionAnswer
from .access import can_view_live_results
from .analytics_guard import complement_ok, count_bucket, round5
from .audience import audience_user_ids, normalize_filter, unit_rows, user_locations
from .config import survey_config
from .survey_buffer import publish_if_due
from .survey_text_insights import text_insights

_RANDOM = random.SystemRandom()
TEXT_LIMIT = 300


def k_of(survey) -> int:
    if not survey.anonymous:
        return 1
    return max(int(survey.min_group_size or DEFAULT_MIN_GROUP_SIZE), DEFAULT_MIN_GROUP_SIZE)


def live_min_of(survey) -> int:
    """Canlı ümumi nəticənin həddi: ``max(tenant live_results_min (≥ 30), sorğunun k-həddi)``."""
    return max(survey_config(survey.organization).live_results_min, k_of(survey))


def _stable_order_key(survey, answer_id) -> str:
    """Mətn cavabının sabit «təsadüfi» sıra açarı — gizli açarlı HMAC, göndəriş sırasından asılı deyil."""
    message = f"{survey.pk}:{answer_id}".encode()
    return hmac.new(settings.SECRET_KEY.encode(), message, hashlib.sha256).hexdigest()


def results_state(survey, today=None) -> str:
    """``ready`` | ``live`` (anonim, dərc gözləyir) | ``draft``."""
    today = today or timezone.localdate()
    if survey.status == "draft":
        return "draft"
    if not survey.anonymous:
        return "ready"
    publish_if_due(survey, today)
    return "ready" if survey.results_published_at else "live"


def is_finished(survey, today=None) -> bool:
    """Sorğu bitibmi: nəticə dərc olunub və ya effektiv status bağlı / arxiv."""
    if survey.results_published_at:
        return True
    today = today or timezone.localdate()
    return survey.effective_status(today) in (SurveyStatus.CLOSED, SurveyStatus.ARCHIVED)


def visible_results_state(survey, user, request=None, today=None) -> str:
    """İstifadəçiyə görə nəticə vəziyyəti: ``draft`` | ``locked`` | ``live`` | ``ready``.

    Sahib 2026-12-02: BİTMƏMİŞ sorğunun nəticəsini (anonim canlı aqreqat da, şəxsli sorğunun
    canlı nəticəsi də) RİM görür (``access.can_view_live_results``) və — sahib 2026-12-08 — ayarlarda
    nəticəyə baxmaq icazəsi verilən şəxs / vahid üzvü (``survey_access.is_granted_viewer``); digərlərinə
    sorğu bağlanana qədər ``locked`` — yalnız iştirak. Anonimlik hədləri hamıya qalır.
    """
    today = today or timezone.localdate()
    state = results_state(survey, today)
    if state == "draft" or is_finished(survey, today):
        return state
    if can_view_live_results(user, survey.organization, request=request):
        return state
    # Sahib 2026-12-08: «icazə verdim, amma aktiv olmadı» — ayarlarda AÇIQ seçilmiş şəxs / vahid
    # (``results_viewers``) sorğu davam edərkən də aqreqatı görür (k-həddi qalır); yaradan və digər idarəçi
    # üçün 2026-12-02 qaydası (yalnız iştirak) dəyişmir.
    from .survey_access import is_granted_viewer

    if is_granted_viewer(survey, user, request=request):
        return state
    return "locked"


def open_general_surveys(organization, today=None, limit=20) -> list:
    """Davam edən (dərc olunmuş, bitməmiş) ümumi sorğular — RİM rəhbərinin «canlı nəticə» keçidləri üçün."""
    if organization is None:
        return []
    today = today or timezone.localdate()
    rows = (
        Survey.objects.filter(
            organization=organization, status=SurveyStatus.PUBLISHED, results_published_at__isnull=True
        )
        .exclude(kind=SurveyKind.TEACHER_EVALUATION)
        .order_by("-published_at", "-created_at")[:limit]
    )
    return [survey for survey in rows if survey.effective_status(today) == SurveyStatus.PUBLISHED]


def finished_general_surveys(organization, today=None, limit=30) -> list:
    """BİTMİŞ ümumi (qurucu) sorğular — nəticəyə baxmaq icazəsi olan hər kəs üçün (sahib 2026-12-02:
    «sorğu keçirilibsə onun nəticələrini görmək icazəsi olan hər kəs görə bilsin»). Yeni bitən birinci."""
    if organization is None:
        return []
    today = today or timezone.localdate()
    rows = (
        Survey.objects.filter(organization=organization)
        .exclude(status=SurveyStatus.DRAFT)
        .exclude(kind=SurveyKind.TEACHER_EVALUATION)
        .order_by("-closes_on", "-published_at", "-created_at")[: limit * 3]
    )
    return [survey for survey in rows if is_finished(survey, today)][:limit]


def _pct(part, whole, anonymous=False):
    """Faiz — anonim sorğuda 5-ə yuvarlaq (Audit 2026-09-28 SV-4: tam faizlər ``n``-i açırdı)."""
    if not whole:
        return 0
    return round5(part / whole) if anonymous else round(100.0 * part / whole)


def likert_labels(question) -> list:
    options = question.options if isinstance(question.options, dict) else {}
    custom = options.get("labels") or []
    return [
        (custom[index] if index < len(custom) and custom[index] else pgettext("surveys.scale", label))
        for index, (_score, label) in enumerate(LIKERT_LABELS)
    ]


def number_card(question, counts, n, anonymous):
    low, high = {
        QuestionKind.LIKERT5: (1, 5),
        QuestionKind.MATRIX: (1, 5),
        QuestionKind.NPS: (0, 10),
        QuestionKind.YESNO: (0, 1),
    }.get(question.kind, (1, 10))
    total = sum(counts.values())
    labels = {}
    if question.kind == QuestionKind.LIKERT5:
        labels = dict(zip(range(1, 6), likert_labels(question), strict=True))
    elif question.kind == QuestionKind.YESNO:
        labels = {1: pgettext("surveys.respond", "Bəli"), 0: pgettext("surveys.respond", "Xeyr")}
    order = [1, 0] if question.kind == QuestionKind.YESNO else list(range(low, high + 1))
    buckets = [
        {
            "label": labels.get(score, str(score)),
            "score": score,
            "pct": _pct(counts.get(score, 0), total, anonymous),
            "count": None if anonymous else counts.get(score, 0),
        }
        for score in order
    ]
    card = {"buckets": buckets}
    if total and question.kind in (QuestionKind.LIKERT5, QuestionKind.MATRIX, QuestionKind.NPS, QuestionKind.SCALE10):
        card["avg"] = round(sum(score * c for score, c in counts.items()) / total, 1 if anonymous else 2)
    if total and question.kind == QuestionKind.NPS:
        promoters = sum(c for score, c in counts.items() if score >= 9)
        detractors = sum(c for score, c in counts.items() if score <= 6)
        promoters_pct, detractors_pct = _pct(promoters, total, anonymous), _pct(detractors, total, anonymous)
        card["nps"] = {
            "score": promoters_pct - detractors_pct,
            "promoters": promoters_pct,
            "passives": max(100 - promoters_pct - detractors_pct, 0),
            "detractors": detractors_pct,
        }
    return card


def choice_card(question, choice_counts, respondents, anonymous):
    options = question.options if isinstance(question.options, dict) else {}
    rows = []
    for item in options.get("choices") or []:
        count = choice_counts.get(item.get("key"), 0)
        rows.append(
            {
                "label": item.get("label", ""),
                "pct": _pct(count, respondents, anonymous),
                "count": None if anonymous else count,
            }
        )
    return {"buckets": rows}


def matrix_counts(answer_rows) -> dict:
    """``[(question_id, choices)]`` → ``{question_id: {row_key: Counter(1..5 | "na")}}``."""
    from .answers import decode_matrix

    result: dict = defaultdict(lambda: defaultdict(Counter))
    for question_id, choices in answer_rows:
        for row_key, value in decode_matrix(choices).items():
            result[question_id][row_key][value] += 1
    return result


def matrix_card(question, per_row, n, anonymous, k, *, hide=None):
    """Cədvəl sualının kartı (sahib 2026-12-03): ümumi paylanma (bütün meyarların balları birlikdə —
    «indeks») + hər meyar üzrə orta, 1–5 faizləri və «İstifadə etmirəm» payı. Anonim sorğuda balla
    cavablanmış sayı ``< k`` olan meyar gizlidir (``hide`` — dəqiq rejimdə yuvarlaqlaşdırma olmadan da gizlətmə)."""
    from .answers import matrix_allows_na, matrix_rows

    combined: Counter = Counter()
    rows = []
    criteria = 0
    for item in matrix_rows(question):
        counts = per_row.get(item["key"], Counter())
        na = counts.get(MATRIX_NA, 0)
        scores = Counter({score: c for score, c in counts.items() if score != MATRIX_NA})
        scored = sum(scores.values())
        combined.update(scores)
        criteria += 1 if scored else 0
        hidden = (anonymous if hide is None else hide) and scored < k
        rows.append(
            {
                "label": item.get("label", ""),
                "hidden": hidden,
                "avg": (
                    None
                    if hidden or not scored
                    else round(sum(score * c for score, c in scores.items()) / scored, 1 if anonymous else 2)
                ),
                "cells": (
                    []
                    if hidden
                    else [
                        {
                            "score": score,
                            "pct": _pct(scores.get(score, 0), scored, anonymous),
                            "count": None if anonymous else scores.get(score, 0),
                        }
                        for score in range(MATRIX_SCALE[0], MATRIX_SCALE[1] + 1)
                    ]
                ),
                "na_pct": None if hidden else _pct(na, scored + na, anonymous),
                "scored": None if anonymous else scored,
                "na": None if anonymous else na,
            }
        )
    card = number_card(question, combined, n, anonymous)
    card["matrix"] = rows
    card["matrix_na"] = matrix_allows_na(question)
    card["matrix_scale"] = list(range(MATRIX_SCALE[0], MATRIX_SCALE[1] + 1))
    # Sahib 2026-12-17: ümumi zolaq bütün meyarların QİYMƏTLƏRİNİ birləşdirir (bir nəfər hər meyara bal verir),
    # ona görə zolaqdakı say «N cavab»la (nəfər) qarışmasın — cəmi qiymət və meyar sayı açıq yazılır.
    card["matrix_total"] = None if anonymous else sum(combined.values())
    card["matrix_criteria"] = criteria
    return card


def question_results(survey, *, with_identity=False, live=False, filters=None, exact=False) -> dict:
    """``{"k", "n", "n_label", "suppressed", "live", "filtered", "questions": [...]}`` — bax modul sənədi.

    ``live=True`` — davam edən anonim sorğunun canlı, YALNIZ ümumi (aqreqat) rejimi: hədd
    ``live_min_of`` (sorğu və hər sual üçün), kimlik yoxdur, mətnlər sabit HMAC sırasında.
    ``filters`` (``survey_breakdown.SurveyFilters``, sahib 2026-12-03) — cavabın struktur
    snapshot-u üzrə süzgəc; canlı rejimdə nəzərə alınmır. Anonim sorğuda süzülmüş say (və hər
    sualın sayı) ümumidən 0 və ya ``≥ k`` fərqlənməlidir (``complement_ok``), əks halda gizlidir.

    ``exact=True`` (sahib 2026-12-07, yalnız RİM rəhbərinin XLSX hesabatı): anonim sorğuda da DƏQİQ saylar və
    faizlər (səbət / 5-lik yuvarlaq yox) və BÜTÜN açıq cavablar (sabit HMAC sırasında, 300 həddi yox). Gizlətmə
    qaydaları (``n < k``, sualın ``< k`` cavabı, ``complement_ok``) dəyişmir; kimlik yenə yoxdur.
    """
    anonymous = survey.anonymous
    exact = bool(exact and not live)
    rounded = anonymous and not exact
    live = bool(live and anonymous)
    k = live_min_of(survey) if live else k_of(survey)
    with_identity = with_identity and not live
    filtered = bool(filters is not None and filters.active and not live)
    submissions = SurveySubmission.objects.filter(survey=survey)
    answers = SurveySubmissionAnswer.objects.filter(submission__survey=survey)
    totals = {}
    unfiltered_answers = answers
    if filtered:
        base_n = submissions.count()
        totals = dict(answers.values("question_id").annotate(c=Count("id")).values_list("question_id", "c"))
        submissions = submissions.filter(**filters.lookup(survey=survey))
        answers = answers.filter(**filters.lookup("submission__", survey))
    n = submissions.count()
    suppressed = anonymous and (n < k or (filtered and not complement_ok(n, k, base_n)))
    questions = list(survey.template.questions.select_related("page").order_by("order", "code"))
    result = {
        "k": k,
        "n": None if rounded else n,
        "n_label": count_bucket(n),
        "suppressed": suppressed,
        "live": live,
        "filtered": filtered,
    }
    if suppressed:
        result["questions"] = []
        return result
    answered = dict(answers.values("question_id").annotate(c=Count("id")).values_list("question_id", "c"))
    numbers: dict = defaultdict(Counter)
    for question_id, number, count in (
        answers.filter(number__isnull=False)
        .values("question_id", "number")
        .annotate(c=Count("id"))
        .values_list("question_id", "number", "c")
    ):
        numbers[question_id][number] = count
    choice_ids = [q.pk for q in questions if q.kind in CHOICE_KINDS]
    choices: dict = defaultdict(Counter)
    for question_id, keys in answers.filter(question_id__in=choice_ids).values_list("question_id", "choices"):
        choices[question_id].update(keys or [])
    matrix_ids = [q.pk for q in questions if q.kind == QuestionKind.MATRIX]
    matrices = (
        matrix_counts(answers.filter(question_id__in=matrix_ids).values_list("question_id", "choices"))
        if matrix_ids
        else {}
    )
    text_ids = [q.pk for q in questions if q.kind in TEXT_KINDS]
    texts: dict = defaultdict(list)
    text_rows = answers.filter(question_id__in=text_ids).exclude(text="")
    if with_identity and not anonymous:
        user_model = get_user_model()
        for question_id, text, first, last, username in text_rows.values_list(
            "question_id",
            "text",
            "submission__respondent__first_name",
            "submission__respondent__last_name",
            "submission__respondent__" + user_model.USERNAME_FIELD,
        ):
            texts[question_id].append({"text": text, "who": f"{first or ''} {last or ''}".strip() or username or ""})
    else:
        # Sahib 2026-12-13: HƏR rejimdə qarışıq sıra — əvvəl adi baxış yazılma sırası ilə idi (bir nəfərin cavabları
        # hər sualda eyni yerdə düşürdü → anonimlik). Açar hər cavab üçün ayrıdır, suallar arası sıra əlaqəsizdir.
        keyed: dict = defaultdict(list)
        for question_id, text, answer_id in text_rows.values_list("question_id", "text", "pk"):
            keyed[question_id].append((_stable_order_key(survey, answer_id), text))
        for question_id, items in keyed.items():
            texts[question_id] = [{"text": text, "who": ""} for _key, text in sorted(items)]
    # Sahib 2026-12-05: açıq cavabların avtomatik təhlili (``survey_text_insights``). Anonim sorğuda
    # süzgəc aktivdirsə, mövzu / ton xanaları süzülməmiş saydan tamamlayıcı fərqlə yoxlanır.
    baseline: dict = defaultdict(list)
    if filtered and anonymous and text_ids:
        for question_id, text in (
            unfiltered_answers.filter(question_id__in=text_ids).exclude(text="").values_list("question_id", "text")
        ):
            baseline[question_id].append(text)
    cards = []
    for question in questions:
        count = answered.get(question.pk, 0)
        card = {
            "question": question,
            "kind": question.kind,
            "answered_label": count_bucket(count),
            "answered": None if rounded else count,
            "hidden": anonymous
            and (count < k or (filtered and not complement_ok(count, k, totals.get(question.pk, 0)))),
            "is_text": question.kind in TEXT_KINDS,
            "avg": None,
            "nps": None,
            "buckets": [],
            "texts": [],
            "texts_more": 0,
            "insights": None,
        }
        if not card["hidden"]:
            if question.kind in TEXT_KINDS:
                items = texts.get(question.pk, [])
                card["insights"] = text_insights(
                    [item["text"] for item in items],
                    k=k,
                    anonymous=rounded,
                    baseline_texts=baseline.get(question.pk, []) if filtered and anonymous else None,
                    salt=f"{survey.pk}:{question.pk}",
                )
                if anonymous and not live and not exact:
                    _RANDOM.shuffle(items)
                limit = len(items) if exact else TEXT_LIMIT
                card["texts"] = items[:limit]
                card["texts_more"] = max(len(items) - limit, 0)
            elif question.kind in CHOICE_KINDS:
                card.update(choice_card(question, choices.get(question.pk, Counter()), count, rounded))
            elif question.kind == QuestionKind.MATRIX:
                card.update(matrix_card(question, matrices.get(question.pk, {}), count, rounded, k, hide=anonymous))
            else:
                card.update(number_card(question, numbers.get(question.pk, Counter()), count, rounded))
        cards.append(card)
    result["questions"] = cards
    return result


def respondents(survey) -> list:
    """Şəxsli sorğunun respondentləri (ad, istifadəçi adı, tarix) — çağıran icazəni yoxlayır."""
    if survey.anonymous:
        return []
    user_model = get_user_model()
    rows = (
        SurveySubmission.objects.filter(survey=survey, respondent__isnull=False)
        .order_by("-submitted_at")
        .values_list(
            "respondent__first_name",
            "respondent__last_name",
            "respondent__" + user_model.USERNAME_FIELD,
            "submitted_at",
        )
    )
    return [
        {"name": f"{first or ''} {last or ''}".strip() or username, "username": username, "at": at}
        for first, last, username, at in rows[:2000]
    ]


def participation(survey, *, exact=False) -> dict:
    """Gözlənilən / tamamlayan / faiz + vahidlər üzrə (anonim sorğuda səbət və 5-lik faiz; ``exact`` —
    RİM hesabatında dəqiq say və 0,1-lik faiz: iştirak qəbzdən gəlir, cavabın məzmunu deyil)."""
    anonymous = survey.anonymous and not exact
    audience = audience_user_ids(survey)
    done = set(SurveyParticipation.objects.filter(survey=survey).values_list("user_id", flat=True)) & audience
    total = {"expected": len(audience), "completed": len(done)}
    units = unit_rows(survey.organization_id, normalize_filter(survey.audience_filter)["units"] or None)
    located = user_locations(survey.organization_id, audience) if units else {}
    rows = []
    for unit in units:
        members = {
            user_id
            for user_id, places in located.items()
            if any(
                str(unit_id) == str(unit["id"]) or (path or "").startswith(f"{unit['path']}/")
                for unit_id, path in places
            )
        }
        if not members:
            continue
        rows.append(rate_row(unit["name"], len(members), len(members & done), anonymous, exact=exact))
    return {**rate_row("", total["expected"], total["completed"], anonymous, exact=exact), "units": rows}


def rate_row(label, expected, completed, anonymous, *, exact=False) -> dict:
    rate = (100.0 * completed / expected) if expected else None
    if anonymous:
        return {
            "label": label,
            "expected": count_bucket(expected),
            "completed": count_bucket(completed),
            "rate": round5(rate / 100.0) if rate is not None else None,
        }
    return {
        "label": label,
        "expected": expected,
        "completed": completed,
        "rate": (round(rate, 1) if exact else round(rate)) if rate is not None else None,
    }

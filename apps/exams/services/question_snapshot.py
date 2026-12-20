"""Delivered-question snapshot (EXAM-P0-03 tam versiya, re-audit §5.4).

Tələbəyə çatdırılan an sualın TAM görünüşü dondurulur — mətn, media referensi,
düzgün cavab, variant mətni/sırası/düzgünlüyü. Sonradan müəllif sualı redaktə
etsə də keçmiş cəhdin nəticəsi/appeal sübutu dəyişməz qalır. Nəticə/appeal
render-i mümkün olduqda bu snapshot-dan oxumalıdır.

Format v2 (geriyə-uyğun — v1 ``points/answer_mode/options[id,is_correct]``
oxuyan kod işləməyə davam edir; v2 həmin açarları saxlayır və üstünə əlavə
edir).

2026-12-18 (sahib, apellyasiya «seçmədiyim variant seçilib»): imtahanda variantlar hər cəhd üçün
qarışdırılır və hərf MÖVQEYƏ görə verilir (``randomizer.build_shuffled_options``), nəticə / apellyasiya /
müəllim baxışı isə variantları yaradılma sırası və bazadakı hərflə göstərirdi — tələbə «A»-nı basıb
nəticədə öz cavabını «C» sətrində görürdü. İndi bütün sonrakı ekranlar ``exam_order_options`` ilə
TƏLƏBƏNİN İMTAHANDA GÖRDÜYÜ sıranı və hərfləri göstərir (eyni toxum: ``"{attempt_id}:{question_id}"``).
"""

import random

from apps.exams.constants import LABELS


def exam_letter(index) -> str:
    """İmtahan ekranındakı mövqe hərfi (A..E; 5-dən sonra boş — ``build_shuffled_options`` kimi)."""
    return LABELS[index] if index < len(LABELS) else ""


def _exam_sort_key(option_id):
    try:
        return (0, int(option_id))
    except (TypeError, ValueError):
        return (1, 0)


def exam_order_options(attempt_id, question_id, options, *, option_id=lambda option: option.id):
    """Variantları tələbənin imtahanda gördüyü sıra ilə qaytar.

    ``build_shuffled_options`` / ``safe_delivered_question`` ilə EYNİ alqoritm: id-yə görə sıralanmış siyahı
    ``"{attempt_id}:{question_id}"`` toxumu ilə qarışdırılır. Cəhd/sual bilinmirsə sıra dəyişmir.
    """
    ordered = sorted(options, key=lambda option: _exam_sort_key(option_id(option)))
    if attempt_id is None or question_id is None:
        return ordered
    random.Random(f"{attempt_id}:{question_id}").shuffle(ordered)  # nosec B311 — imtahan ekranı ilə eyni toxum
    return ordered


def _option_snapshot(opt):
    image = getattr(opt, "image", None)
    return {
        "id": opt.id,
        "is_correct": bool(getattr(opt, "is_correct", False)),
        "text": getattr(opt, "text", "") or "",
        "label": getattr(opt, "label", "") or "",
        "image": image.name if image else "",
        "image_replaces_text": bool(getattr(opt, "image_replaces_text", False)),
    }


def build_question_snapshot(question, options=None):
    """Bir sualın tam çatdırılma snapshot-u (dict)."""
    if options is None:
        options = sorted(question.options.all(), key=lambda option: option.pk)
    image = getattr(question, "image", None)
    video = getattr(question, "video", None)
    return {
        "v": 2,
        "points": int(getattr(question, "points", 1) or 1),
        "answer_mode": getattr(question, "answer_mode", "") or "",
        "text": getattr(question, "text", "") or "",
        "correct_answer": getattr(question, "correct_answer", "") or "",
        "auto_grade_text": bool(getattr(question, "auto_grade_text", False)),
        "image": image.name if image else "",
        "image_replaces_text": bool(getattr(question, "image_replaces_text", False)),
        "video": video.name if video else "",
        "options": [
            {
                "id": opt["id"] if isinstance(opt, dict) else opt.id,
                "is_correct": bool(opt["is_correct"]) if isinstance(opt, dict) else bool(opt.is_correct),
                **(
                    {
                        "text": opt.get("text", ""),
                        "label": opt.get("label", ""),
                        "image": opt.get("image", ""),
                        "image_replaces_text": bool(opt.get("image_replaces_text", False)),
                    }
                    if isinstance(opt, dict)
                    else {
                        "text": getattr(opt, "text", "") or "",
                        "label": getattr(opt, "label", "") or "",
                        "image": opt.image.name if getattr(opt, "image", None) else "",
                        "image_replaces_text": bool(getattr(opt, "image_replaces_text", False)),
                    }
                ),
            }
            for opt in options
        ],
    }


def delivered_question_view(answer):
    """Cavabın çatdırılma anındakı sual görünüşü (snapshot varsa ondan).

    Snapshot v2-dirsə mətn/media/variantlar dondurulmuş dəyərdən qaytarılır;
    əks halda (v1 və ya boş) canlı suala düşülür (geriyə-uyğunluq).
    """
    snapshot = getattr(answer, "question_snapshot", None)
    question = answer.question
    if isinstance(snapshot, dict) and snapshot.get("v") == 2:
        return {
            "text": snapshot.get("text", ""),
            "correct_answer": snapshot.get("correct_answer", ""),
            "image": snapshot.get("image", ""),
            "image_replaces_text": bool(snapshot.get("image_replaces_text", False)),
            "video": snapshot.get("video", ""),
            "points": snapshot.get("points", getattr(question, "points", 1)),
            "answer_mode": snapshot.get("answer_mode", getattr(question, "answer_mode", "")),
            "options": snapshot.get("options", []),
            "from_snapshot": True,
        }
    return {
        "text": getattr(question, "text", "") or "",
        "correct_answer": getattr(question, "correct_answer", "") or "",
        "image": question.image.name if getattr(question, "image", None) else "",
        "image_replaces_text": bool(getattr(question, "image_replaces_text", False)),
        "video": question.video.name if getattr(question, "video", None) else "",
        "points": getattr(question, "points", 1),
        "answer_mode": getattr(question, "answer_mode", "") or "",
        "options": [_option_snapshot(o) for o in sorted(question.options.all(), key=lambda option: option.pk)],
        "from_snapshot": False,
    }


def _media_url(name):
    """Storage-relativ ad → tətbiqin auth/RBAC media route-u."""
    from core.media_urls import protected_media_url

    return protected_media_url(name)


def delivered_question_render(answer, selected_ids):
    """Nəticə/appeal template-i üçün dondurulmuş sual görünüşü.

    ``delivered_question_view``-nin üstünə media URL-lərini və hər variant üçün
    ``is_selected`` bayrağını (dondurulmuş seçimdən) əlavə edir ki, template
    canlı ``q.text``/``opt in ans.selected_options.all`` əvəzinə çatdırılma
    anındakı görünüşü render etsin. ``selected_ids`` — dondurulmuş (yoxdursa
    canlı) seçilmiş variant id-ləri.

    Variantlar tələbənin imtahanda gördüyü SIRA və HƏRFLƏ qayıdır (``exam_order_options``);
    bazadakı (müəllif) hərf ``source_label``-də qalır.
    """
    from types import SimpleNamespace

    view = delivered_question_view(answer)
    ordered = exam_order_options(
        getattr(answer, "attempt_id", None),
        getattr(answer, "question_id", None),
        view["options"],
        option_id=lambda opt: opt["id"],
    )
    options = [
        SimpleNamespace(
            id=opt["id"],
            text=opt.get("text", ""),
            label=exam_letter(index),
            source_label=opt.get("label", ""),
            image_url=_media_url(opt.get("image", "")),
            image_replaces_text=bool(opt.get("image_replaces_text", False)),
            is_correct=bool(opt.get("is_correct")),
            is_selected=opt["id"] in selected_ids,
        )
        for index, opt in enumerate(ordered)
    ]
    return SimpleNamespace(
        text=view["text"],
        correct_answer=view["correct_answer"],
        image_url=_media_url(view["image"]),
        image_replaces_text=view["image_replaces_text"],
        video_url=_media_url(view["video"]),
        points=view["points"],
        answer_mode=view["answer_mode"],
        options=options,
        from_snapshot=view["from_snapshot"],
    )


__all__ = [
    "build_question_snapshot",
    "delivered_question_view",
    "delivered_question_render",
    "exam_letter",
    "exam_order_options",
]

"""Rebuild the tutor's recorded work in a synthetic timetable, in narrated order."""

import json
from functools import lru_cache
from pathlib import Path


@lru_cache(maxsize=1)
def schedule_steps():
    source = Path(__file__).resolve().parents[1] / "scenarios" / "tutor-schedule-steps.json"
    return json.loads(source.read_text(encoding="utf-8"))


def _editor_steps():
    return [step for step in schedule_steps() if "permission" not in step]


def schedule_titles():
    first, *rest = [step["title"] for step in _editor_steps()]
    return [first, *(first + " · " + label for label in rest)]


def schedule_scenes(record, group):
    frames = set(record.get("scheduleFrames", ()))
    steps = _editor_steps()
    if any(step[key] not in frames for step in steps for key in ("before", "after")):
        return []
    directory = group / "schedule-detail"
    return [
        dict(
            section="schedule-manage",
            title=title,
            text=step["text"],
            guide="section-schedule-manage",
            scheduleEditable=True,
            menu=index == 0,
            before=str(directory / (step["before"] + ".jpg")),
            after=str(directory / (step["after"] + ".jpg")),
        )
        for index, (title, step) in enumerate(zip(schedule_titles(), steps))
    ]


def supplemental_lessons(editor, records):
    record = next(r for r in records if r["key"] == "schedule-manage" and r.get("ok") and r.get("scheduleEditable"))
    steps = [step for step in schedule_steps() if step.get("permission") == "faq_export_schedule"]
    frames = set(record.get("scheduleFrames", ()))
    if not steps or any(step[key] not in frames for step in steps for key in ("before", "after")):
        raise ValueError("Tyutorun Excel ixracını və nəticə vərəqini sınaq qrupunda yenidən çəkin.")
    folder = Path(record.get("frameFolder", record["id"])) / "schedule-detail"
    export = [
        dict(
            section="schedule-manage",
            title=schedule_titles()[0] + " · " + step["title"],
            guide="tutor-schedule-excel",
            scheduleEditable=True,
            text=step["text"],
            before=str(folder / (step["before"] + ".jpg")),
            after=str(folder / (step["after"] + ".jpg")),
        )
        for step in steps
    ]
    common = dict(audience="Tyutor üçün", section="01 Cədvəl idarəetməsi", shortGuide=True)
    focused = dict(
        **common,
        name="tutor-schedule-editor",
        order="01.01",
        title="Tyutor qrupun dərs cədvəlini necə qurur və dəyişir?",
        summary="Qrup seçimi, dərsin yerləşdirilməsi, vaxt və otaq dəyişikliyi, toqquşmanın aradan qaldırılması.",
    )
    excel = dict(
        **common,
        name="tutor-schedule-excel",
        order="01.02",
        title="Tyutor qrupun dərs cədvəlini Excel-ə necə yükləyir?",
        summary="Öz qrupunuzun seçilmiş həftə üzrə cədvəlini Excel faylı kimi endirin.",
    )
    return [(editor, focused), (export, excel)]

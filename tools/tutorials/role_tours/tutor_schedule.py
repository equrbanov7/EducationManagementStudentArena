"""Rebuild the tutor's recorded work in a synthetic timetable, in narrated order."""

import json
from functools import lru_cache
from pathlib import Path


@lru_cache(maxsize=1)
def schedule_steps():
    source = Path(__file__).resolve().parents[1] / "scenarios" / "tutor-schedule-steps.json"
    return json.loads(source.read_text(encoding="utf-8"))


def schedule_titles():
    first, *rest = [step["title"] for step in schedule_steps()]
    return [first, *(first + " · " + label for label in rest)]


def schedule_scenes(record, group):
    frames = set(record.get("scheduleFrames", ()))
    steps = schedule_steps()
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

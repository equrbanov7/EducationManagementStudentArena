"""Peşəkar sertifikatlı kurslar kataloqu (sahib 2026-12-08: «Kurslarımda Coursera səviyyəli 3 yeni sertifikatlı kurs —
imtahanlı və qiymətləndirilən tapşırıqlı»).

Hər modul bir ``COURSE`` lüğəti verir — sxem ``apps.courses.it_catalog`` kurslarınınkı ilədir (ad, təsvir, sertifikat
istiqaməti, mövzular: məqsəd + praktiki tapşırıq + YouTube video dərsləri + sənəd keçidləri; TEST imtahanı üçün sual
bankı ``<modul>_questions.py``-da), üstəlik:

* ``area`` — kursun sahəsi (``apps.courses.areas`` açarı, «Kurslarım» / kataloq süzgəci);
* hər mövzuda ``deliverable`` (tələbənin təhvil verdiyi iş) və ``rubric`` — ``[(meyar, bal)]``, cəmi 10 bal.
  Seed hər mövzu üçün 10 ballıq qiymətləndirilən tapşırıq (``assignments.Assignment``) yaradır.

``COVER_ART`` — kursun açarı → (motiv, palitra) üçün mətnsiz örtük (``apps.courses.cover_art``).
Yaradan: ``manage.py seed_pro_certified_courses_20261208``.
"""

from . import pm, python, ux

COURSES = (pm.COURSE, ux.COURSE, python.COURSE)

COVER_ART = {
    pm.COURSE["key"]: ("kanban", "amber"),
    ux.COURSE["key"]: ("wireframe", "rose"),
    python.COURSE["key"]: ("notebook", "emerald"),
}

__all__ = ["COURSES", "COVER_ART"]

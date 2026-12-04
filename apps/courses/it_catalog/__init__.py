"""Sertifikatlı IT kursları kataloqu (sahib 2026-12-03: «IT sektorundan 5–6 sertifikatlı kurs yarat»).

Hər modul bir ``COURSE`` lüğəti verir: ad, təsvir, sertifikat istiqaməti, mövzular (məqsəd + praktiki tapşırıq +
YouTube video dərsləri + rəsmi sənədləşmə keçidləri) və TEST imtahanı üçün sual bankı (hər cəhddə təsadüfi
``random_question_count`` sual). Video ID-ləri 2026-12-03-də YouTube oEmbed ilə yoxlanılıb.
Yaradan: ``manage.py seed_certified_it_courses_20261203``.
"""

from . import ai_ml, backend, cyber, data, frontend, fullstack, infra

COURSES = (frontend.COURSE, backend.COURSE, fullstack.COURSE, data.COURSE, ai_ml.COURSE, cyber.COURSE)

#: 2026-12-04: «Şəbəkə və Server İnfrastrukturu» — ayrıca seed (``seed_infra_course_20261204``); ``COURSES``-a
#: DAXİL DEYİL ki, 2026-12-03 seed-i və onun ``--undo``-su bu kursa toxunmasın.
INFRA_COURSE = infra.COURSE

__all__ = ["COURSES", "INFRA_COURSE"]

"""MR-001010 (2026-12-01): səviyyə qrupunun saatını düzəltmək üçün dar, TRANZAKSİYA-LOKAL keçid.

0111-in trigger-ləri səviyyə qrupunun saatlarını dəyişilməz saxlayır və jurnalın ``lesson_hours``-u qrupun saat
cəminə bərabər olmalıdır — ona görə nə qrup, nə jurnal ayrıca dəyişə bilmir. Yalnız ``app.language_cohort_hours_fix``
= ``on`` (``set_config(…, true)``, tranzaksiya bitəndə sönür) olanda:

* qrupun ``lecture/seminar/lab_hours`` dəyişə bilər (qalan kimlik sahələri yenə dəyişilməzdir);
* jurnalın ``lesson_hours``-u qrupun KÖHNƏ cəmindən fərqlənə bilər (qrup/semestr/fənn/format yoxlaması qalır).

Qrupun yenilənməsindəki uyğunluq yoxlaması (``o.lesson_hours = cəm``) dəyişmir — yəni tranzaksiyanın sonunda jurnal
və qrup yenə uyğun olmalıdır. Keçidi yalnız ``apps.registrar.level_cohort_hours_2026_12_01`` qoşur.
"""

from django.db import migrations

_SQL = r"""
CREATE OR REPLACE FUNCTION registrar_language_cohort_guard() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF TG_OP='UPDATE' AND (NEW.organization_id,NEW.department_id,NEW.group_id,NEW.offering_id,NEW.period_id,NEW.family,NEW.level,NEW.source_offering_id)
  IS DISTINCT FROM (OLD.organization_id,OLD.department_id,OLD.group_id,OLD.offering_id,OLD.period_id,OLD.family,OLD.level,OLD.source_offering_id) THEN
  RAISE EXCEPTION 'language cohort identity is immutable' USING ERRCODE='23514';
 END IF;
 IF TG_OP='UPDATE' AND (NEW.lecture_hours,NEW.seminar_hours,NEW.lab_hours)
  IS DISTINCT FROM (OLD.lecture_hours,OLD.seminar_hours,OLD.lab_hours)
  AND coalesce(current_setting('app.language_cohort_hours_fix', true),'')<>'on' THEN
  RAISE EXCEPTION 'language cohort identity is immutable' USING ERRCODE='23514';
 END IF;
 IF NOT EXISTS (
  SELECT 1 FROM organizations_orgunit g JOIN organizations_orgunit d ON d.id=NEW.department_id
  JOIN registrar_courseoffering o ON o.id=NEW.offering_id
  JOIN organizations_academicperiod p ON p.id=NEW.period_id
  JOIN registrar_subject s ON s.id=o.subject_id
  WHERE g.id=NEW.group_id AND g.organization_id=NEW.organization_id AND g.parent_id=d.id
  AND g.unit_type='group' AND g.settings->>'language_level_cohort'='true'
  AND d.organization_id=NEW.organization_id AND d.unit_type IN ('chair','department')
  AND o.organization_id=NEW.organization_id AND o.group_id=g.id AND o.period_id=p.id
  AND p.organization_id=NEW.organization_id AND s.organization_id=NEW.organization_id
  AND o.lesson_hours=NEW.lecture_hours+NEW.seminar_hours+NEW.lab_hours AND o.lesson_hours>0
  AND (NEW.source_offering_id IS NULL OR EXISTS (SELECT 1 FROM registrar_courseoffering src
    WHERE src.id=NEW.source_offering_id AND src.organization_id=NEW.organization_id
    AND src.subject_id=o.subject_id AND src.period_id=o.period_id AND src.instructor_id=o.instructor_id))
  AND length(trim(NEW.family))>0 AND length(trim(NEW.level))>0
 ) THEN RAISE EXCEPTION 'language cohort identity mismatch' USING ERRCODE='23514'; END IF;
 RETURN NEW;
END $$;
CREATE OR REPLACE FUNCTION registrar_language_offering_guard() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE c registrar_languagelevelcohort;
BEGIN
 SELECT * INTO c FROM registrar_languagelevelcohort WHERE offering_id=OLD.id;
 IF FOUND AND (NEW.organization_id<>c.organization_id OR NEW.group_id IS DISTINCT FROM c.group_id
  OR NEW.period_id<>c.period_id OR NEW.subject_id<>OLD.subject_id
  OR (NEW.lesson_hours<>c.lecture_hours+c.seminar_hours+c.lab_hours
      AND coalesce(current_setting('app.language_cohort_hours_fix', true),'')<>'on')
  OR NEW.course_format<>'regular') THEN
  RAISE EXCEPTION 'language cohort offering identity/contact hours mismatch' USING ERRCODE='23514'; END IF;
 RETURN NEW;
END $$;
"""

_REVERSE = r"""
CREATE OR REPLACE FUNCTION registrar_language_cohort_guard() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF TG_OP='UPDATE' AND (NEW.organization_id,NEW.department_id,NEW.group_id,NEW.offering_id,NEW.period_id,NEW.family,NEW.level,NEW.lecture_hours,NEW.seminar_hours,NEW.lab_hours,NEW.source_offering_id)
  IS DISTINCT FROM (OLD.organization_id,OLD.department_id,OLD.group_id,OLD.offering_id,OLD.period_id,OLD.family,OLD.level,OLD.lecture_hours,OLD.seminar_hours,OLD.lab_hours,OLD.source_offering_id) THEN
  RAISE EXCEPTION 'language cohort identity is immutable' USING ERRCODE='23514';
 END IF;
 IF NOT EXISTS (
  SELECT 1 FROM organizations_orgunit g JOIN organizations_orgunit d ON d.id=NEW.department_id
  JOIN registrar_courseoffering o ON o.id=NEW.offering_id
  JOIN organizations_academicperiod p ON p.id=NEW.period_id
  JOIN registrar_subject s ON s.id=o.subject_id
  WHERE g.id=NEW.group_id AND g.organization_id=NEW.organization_id AND g.parent_id=d.id
  AND g.unit_type='group' AND g.settings->>'language_level_cohort'='true'
  AND d.organization_id=NEW.organization_id AND d.unit_type IN ('chair','department')
  AND o.organization_id=NEW.organization_id AND o.group_id=g.id AND o.period_id=p.id
  AND p.organization_id=NEW.organization_id AND s.organization_id=NEW.organization_id
  AND o.lesson_hours=NEW.lecture_hours+NEW.seminar_hours+NEW.lab_hours AND o.lesson_hours>0
  AND (NEW.source_offering_id IS NULL OR EXISTS (SELECT 1 FROM registrar_courseoffering src
    WHERE src.id=NEW.source_offering_id AND src.organization_id=NEW.organization_id
    AND src.subject_id=o.subject_id AND src.period_id=o.period_id AND src.instructor_id=o.instructor_id))
  AND length(trim(NEW.family))>0 AND length(trim(NEW.level))>0
 ) THEN RAISE EXCEPTION 'language cohort identity mismatch' USING ERRCODE='23514'; END IF;
 RETURN NEW;
END $$;
CREATE OR REPLACE FUNCTION registrar_language_offering_guard() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE c registrar_languagelevelcohort;
BEGIN
 SELECT * INTO c FROM registrar_languagelevelcohort WHERE offering_id=OLD.id;
 IF FOUND AND (NEW.organization_id<>c.organization_id OR NEW.group_id IS DISTINCT FROM c.group_id
  OR NEW.period_id<>c.period_id OR NEW.subject_id<>OLD.subject_id
  OR NEW.lesson_hours<>c.lecture_hours+c.seminar_hours+c.lab_hours OR NEW.course_format<>'regular') THEN
  RAISE EXCEPTION 'language cohort offering identity/contact hours mismatch' USING ERRCODE='23514'; END IF;
 RETURN NEW;
END $$;
"""


class Migration(migrations.Migration):

    dependencies = [
        ("registrar", "0128_external_recognition_simple_reasons"),
    ]

    operations = [
        migrations.RunSQL(_SQL, _REVERSE),
    ]

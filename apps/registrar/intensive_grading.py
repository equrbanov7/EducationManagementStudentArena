"""İntensiv tədris olunan ADİ (qrup) jurnalları — fəallıqda 1 qiymət kifayətdir (sahib 2026-12-14, MR-001690).

Qayda (:mod:`apps.registrar.part_time`): intensiv kurs jurnalında (``course_format = intensive``) fəallıq
ortası üçün 1 qiymət bəs edir. Bəzi fənlər isə adi qrup jurnalında, dərs yükündə adi sətir kimi qalaraq intensiv
formada tədris olunur. Onları intensiv açılışa çevirmək olmur (qrup jurnalı yük sətrindən və cədvəldən qopar),
ona görə eyni «1 qiymət» qaydası bu jurnallara açılış id-si ilə, sahibin təsdiqi əsasında verilir.

Siyahıya yalnız sahibin (RİM rəhbəri) təsdiqlədiyi jurnallar əlavə olunur — saat, passiv dərs, sillabus və yük
hesabı DƏYİŞMİR (onlar ``CourseOffering.is_intensive``-dən oxuyur), yalnız fəallığın minimum qiymət sayı.
"""

from __future__ import annotations

#: MR-001690 (Fəlsəfə kafedrası, sahib təsdiqi 2026-12-14): «Məntiq» 035 ing, «Fəlsəfə» 036 P ing,
#: «Etika və estetika» 235 K İNG.
OFFERING_IDS: frozenset[str] = frozenset(
    {
        "c6149003-2fde-48dd-8cde-0abd86f032c0",
        "0df8dabb-20e6-43a5-a0ee-bae1f79ee97c",
        "b48f11ab-8fd2-498e-bc06-25dca118fc41",
    }
)


def is_listed(offering_id) -> bool:
    """Açılış sahibin təsdiqlədiyi «intensiv tədris olunan» jurnaldır."""
    return offering_id is not None and str(offering_id) in OFFERING_IDS

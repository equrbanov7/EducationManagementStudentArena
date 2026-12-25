"""«Jurnallarım» sorğusunun vaxtı və planı — YALNIZ OXU (2026-12-25).

Səbəb: RİM rəhbərinin ana səhifəsi canlıda 6 s açılırdı, lokal nüsxə isə eyni planı seçmirdi. Skript həmin hesab
üçün ``dashboard_data.teacher_offerings``-i tətbiqin öz DB rolu və RLS konteksti ilə işlədir, ən yavaş sorğuların
``EXPLAIN (ANALYZE)`` ağacından yalnız düyün sətirlərini çap edir. Şərt sətirləri, id, ad və SQL mətni çap olunmur.
"""

import re
import time

from django.db import connection, transaction
from django.test.utils import CaptureQueriesContext

from apps.organizations.models import Membership
from apps.registrar import dashboard_data
from apps.registrar.models import CourseOffering
from core.rls import apply_rls_request_context, bypass_rls

NODE = re.compile(r"actual time=[\d.]+\.\.([\d.]+) rows=\d+ loops=(\d+)")

with bypass_rls():
    member = (
        Membership.objects.filter(role__name="ikt_rehber", is_active=True, user__is_active=True)
        .exclude(user__is_superuser=True)
        .select_related("user", "organization")
        .order_by("pk")
        .first()
    )
if member is None:
    print("uyğun hesab yoxdur")
else:
    with transaction.atomic(), connection.cursor() as cur:
        cur.execute("SET TRANSACTION READ ONLY")
        cur.execute("SET LOCAL statement_timeout = '30s'")
        apply_rls_request_context(user_id=member.user_id, org_id=member.organization_id)
        period = dashboard_data.current_period(member.organization)
        print("dövrün jurnalı:", CourseOffering.objects.filter(period=period, is_active=True).count())
        with CaptureQueriesContext(connection) as captured:
            start = time.monotonic()
            board = dashboard_data.teacher_offerings(
                organization=member.organization, teacher=member.user, period=period
            )
            print("cəmi: %.2f s, jurnal: %d, sorğu: %d" % (time.monotonic() - start, board["total"], len(captured)))
        slowest = sorted(captured.captured_queries, key=lambda q: -float(q["time"]))[:3]
        for number, query in enumerate(slowest, 1):
            tables = re.findall(r'FROM "(\w+)"', query["sql"])
            print("\n#%d %s s · %s" % (number, query["time"], ", ".join(dict.fromkeys(tables))[:160]))
            if float(query["time"]) < 0.2 or not query["sql"].lstrip(" (").startswith("SELECT"):
                continue
            cur.execute("EXPLAIN (ANALYZE, BUFFERS OFF) " + query["sql"].replace("%", "%%"), ())
            for (line,) in cur.fetchall():
                found = NODE.search(line)
                if found and float(found[1]) * int(found[2]) >= 100:
                    print("%7.0f ms %s" % (float(found[1]) * int(found[2]), line[:150]))

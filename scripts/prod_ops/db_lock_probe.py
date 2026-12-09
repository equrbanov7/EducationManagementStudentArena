"""İlişib qalmış uzun əməliyyat / kilid yoxlaması (2026-12-09).

Səbəb: ``audit_exam_results_20261116`` dry-run bütün işi BİR əməliyyatda edib sonda geri qaytarır. GitHub işi
ləğv olunanda ``docker exec`` içindəki proses dayanmır, ona görə yazdığı jurnal sətirləri kilidli qalır və
müəllimin «Yeni dərs» yazısı gözləyib 500 alır.

Defolt — YALNIZ OXU: 2 dəqiqədən uzun açıq əməliyyatlar (pid, vəziyyət, yaş, gözləmə) və kilid gözləyənlərin
sayı, konteynerdə işləyən ``manage.py`` əmrləri (yalnız əmr adı). Şəxs məlumatı çap edilmir (SQL mətni yox).
``REPAIR_APPLY=yes``: konteynerdəki ``audit_exam_results_20261116`` proseslərinə SIGTERM, sonra 10 dəqiqədən
uzun açıq qalan əməliyyatların backend-inə ``pg_terminate_backend`` (bu skriptin öz bağlantısı xaric).
"""

import os
import signal
import time

from django.db import connection

APPLY = os.environ.get("REPAIR_APPLY", "") == "yes"
TARGET = "audit_exam_results_20261116"


def manage_processes():
    found = []
    for pid in os.listdir("/proc"):
        if not pid.isdigit() or int(pid) == os.getpid():
            continue
        try:
            with open(f"/proc/{pid}/cmdline", "rb") as fh:
                parts = [p.decode(errors="replace") for p in fh.read().split(b"\0") if p]
        except OSError:
            continue
        if "manage.py" in " ".join(parts):
            idx = next((i for i, p in enumerate(parts) if p.endswith("manage.py")), -1)
            command = parts[idx + 1] if 0 <= idx < len(parts) - 1 else "?"
            found.append((int(pid), command))
    return found


def long_transactions(min_seconds):
    with connection.cursor() as cur:
        cur.execute(
            "SELECT pid, state, extract(epoch FROM now()-xact_start)::int, coalesce(wait_event_type,''), "
            "coalesce(wait_event,''), left(coalesce(application_name,''),24) FROM pg_stat_activity "
            "WHERE backend_type='client backend' AND xact_start IS NOT NULL AND pid <> pg_backend_pid() "
            "AND now()-xact_start > make_interval(secs => %s) ORDER BY xact_start",
            [min_seconds],
        )
        return cur.fetchall()


def waiting_count():
    with connection.cursor() as cur:
        cur.execute("SELECT count(*) FROM pg_stat_activity WHERE wait_event_type='Lock'")
        return cur.fetchone()[0]


print(f"db_lock: mode={'apply' if APPLY else 'dry_run'}")
for pid, command in manage_processes():
    print(f"db_lock: process pid={pid} command={command}")
for row in long_transactions(120):
    print("db_lock: tx pid={} state={} age_s={} wait={}/{} app={}".format(*row))
print(f"db_lock: lock_waiters={waiting_count()}")

if APPLY:
    for pid, command in manage_processes():
        if command == TARGET:
            os.kill(pid, signal.SIGTERM)
            print(f"db_lock: sigterm pid={pid}")
    time.sleep(5)
    for row in long_transactions(600):
        with connection.cursor() as cur:
            cur.execute("SELECT pg_terminate_backend(%s)", [row[0]])
            print(f"db_lock: terminated pid={row[0]} ok={cur.fetchone()[0]}")
    time.sleep(2)
    print(f"db_lock: after long_tx={len(long_transactions(120))} lock_waiters={waiting_count()}")

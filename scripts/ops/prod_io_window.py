#!/usr/bin/env python3
"""Verilən UTC aralığında sayt niyə ləngiyib? — OXU-YALNIZ (prod-audit.yml, scope=iowindow).

Prometheus-dan disk/CPU gözləməsi, nginx jurnalından YALNIZ ləng sorğuların sayı və müddəti çıxarılır:
ünvan, istifadəçi, IP və sorğu yolu heç vaxt çap olunmur.
"""

import json
import re
import subprocess
import sys
import urllib.parse
import urllib.request
from collections import defaultdict
from datetime import UTC, datetime

PROM = "http://127.0.0.1:9090/api/v1/query_range"
DISK = 'device=~"(sd|vd|nvme|dm-).*"'
WINDOW = re.compile(r"^(\d{4}-\d\d-\d\dT\d\d:\d\d:\d\dZ)/(\d{4}-\d\d-\d\dT\d\d:\d\d:\d\dZ)$")
QUERIES = {
    "CPU iowait %": '100*avg(rate(node_cpu_seconds_total{mode="iowait"}[1m]))',
    "CPU məşğul %": '100*(1-avg(rate(node_cpu_seconds_total{mode="idle"}[1m])))',
    "disk məşğul % ": f"100*max by (device)(rate(node_disk_io_time_seconds_total{{{DISK}}}[1m]))",
    "yazı gözləməsi ms": f"1000*max by (device)(rate(node_disk_write_time_seconds_total{{{DISK}}}[1m])"
    f"/(rate(node_disk_writes_completed_total{{{DISK}}}[1m])>0))",
    "oxu gözləməsi ms": f"1000*max by (device)(rate(node_disk_read_time_seconds_total{{{DISK}}}[1m])"
    f"/(rate(node_disk_reads_completed_total{{{DISK}}}[1m])>0))",
    "yazı MB/s": f"max by (device)(rate(node_disk_written_bytes_total{{{DISK}}}[1m]))/1e6",
    "oxu MB/s": f"max by (device)(rate(node_disk_read_bytes_total{{{DISK}}}[1m]))/1e6",
    "Dirty MB": "node_memory_Dirty_bytes/1e6",
    "Writeback MB": "node_memory_Writeback_bytes/1e6",
    "boş yaddaş GB": "node_memory_MemAvailable_bytes/1e9",
    "IO PSI full %": "100*rate(node_pressure_io_stalled_seconds_total[1m])",
    "PG aktiv": 'sum(pg_stat_activity_count{state="active"})',
}


def prom(expr: str, start: str, end: str) -> list:
    url = f"{PROM}?{urllib.parse.urlencode({'query': expr, 'start': start, 'end': end, 'step': '30s'})}"
    with urllib.request.urlopen(url, timeout=30) as response:  # nosec B310 — yalnız lokal Prometheus
        return json.load(response)["data"]["result"]


def slow_requests(start: str, end: str) -> None:
    out = subprocess.run(
        ["docker", "logs", "--since", start, "--until", end, "emsarena-nginx"], capture_output=True, text=True
    ).stdout
    total, slow = defaultdict(int), defaultdict(list)
    for line in out.splitlines():
        rt, at = re.search(r"\brt=([\d.]+)", line), re.search(r"\[\d+/\w+/\d+:(\d\d:\d\d:\d\d)", line)
        if rt and at:
            total[at[1][:5]] += 1
            if float(rt[1]) >= 2:
                slow[at[1][:5]].append((float(rt[1]), at[1]))
    print(f"\n### Sorğular: {sum(total.values())}, 2 s-dən ləng: {sum(map(len, slow.values()))}")
    for minute in sorted(slow):
        worst = max(slow[minute])
        print(f"- {minute}: ləng {len(slow[minute])} / {total[minute]}, ən uzun {worst[0]:.1f} s ({worst[1]} bitib)")


def main() -> int:
    match = WINDOW.match(sys.argv[1] if len(sys.argv) > 1 else "")
    if not match:
        print("aralıq formatı: 2026-12-20T19:15:00Z/2026-12-20T19:50:00Z")
        return 2
    start, end = match.groups()
    print(f"# Disk/CPU gözləməsi {start} → {end} (UTC)")
    for title, expr in QUERIES.items():
        try:
            series = prom(expr, start, end)
        except (OSError, ValueError, KeyError) as error:
            print(f"- {title}: oxunmadı ({type(error).__name__})")
            continue
        for item in series or [{"metric": {}, "values": []}]:
            points = [(float(v), int(float(t))) for t, v in item["values"] if v != "NaN"]
            label = item["metric"].get("device", "")
            if not points:
                print(f"- {title} {label}: məlumat yoxdur")
                continue
            top = sorted(points, reverse=True)[:4]
            mean = sum(v for v, _ in points) / len(points)
            peaks = ", ".join(f"{v:.1f} ({datetime.fromtimestamp(t, UTC):%H:%M:%S})" for v, t in top)
            print(f"- {title} {label}: orta {mean:.1f}, ən yüksək {peaks}")
    slow_requests(start, end)
    return 0


if __name__ == "__main__":
    sys.exit(main())

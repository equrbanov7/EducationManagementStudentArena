"""CTF — şəbəkə paketləri: açıq HTTP girişi, port yoxlaması, DNS ilə məlumat çıxarılması. Paketlər uydurmadır."""

from __future__ import annotations

import base64
import random

from .base import Challenge, Puzzle

_SITES = ("kitabxana.example", "xeberler.example", "poct.example", "xerite.example", "video.example")


class _Capture:
    """Paket siyahısı qurucusu: vaxt özü irəliləyir."""

    def __init__(self, rng: random.Random):
        self.rng, self.clock, self.rows = rng, 0.0, []

    def add(self, src: str, dst: str, proto: str, info: str, data: str = "", length: int | None = None) -> None:
        self.clock += self.rng.uniform(0.004, 0.31)
        self.rows.append(
            {
                "time": f"{self.clock:.3f}",
                "src": src,
                "dst": dst,
                "proto": proto,
                "length": length or 60 + len(data.encode()),
                "info": info,
                "data": data,
            }
        )

    def part(self) -> list[dict]:
        rows = [{"no": n, **row} for n, row in enumerate(self.rows, 1)]
        return [{"kind": "packets", "label": "tutma.pcap", "rows": rows}]


def _dns(cap: _Capture, client: str, name: str) -> None:
    cap.add(client, "10.30.0.2", "DNS", f"Sorğu A {name}", f"Sual: {name}  tip A")
    cap.add("10.30.0.2", client, "DNS", f"Cavab A {name}", f"{name} → 192.0.2.{cap.rng.randrange(2, 250)}")


def _noise(cap: _Capture, client: str, count: int) -> None:
    for _ in range(count):
        site = cap.rng.choice(_SITES)
        if cap.rng.random() < 0.5:
            _dns(cap, client, site)
        else:
            cap.add(
                client,
                "192.0.2.80",
                "TLS",
                f"Application Data ({site})",
                "…şifrələnmiş məlumat…",
                cap.rng.randrange(120, 1400),
            )


def _http(p: Puzzle) -> list[dict]:
    rng = p.rng()
    cap, client = _Capture(rng), f"10.30.4.{rng.randrange(20, 200)}"
    _noise(cap, client, 5)
    _dns(cap, client, "anbar.example")
    server, port = "192.0.2.44", rng.randrange(49200, 60000)
    cap.add(client, server, "TCP", f"{port} → 80 [SYN]")
    cap.add(server, client, "TCP", f"80 → {port} [SYN, ACK]")
    cap.add(client, server, "TCP", f"{port} → 80 [ACK]")
    token = base64.b64encode(f"anbarci:{p.flag}".encode()).decode()
    cap.add(client, server, "HTTP", "GET /siyahi HTTP/1.1",
            f"GET /siyahi HTTP/1.1\nHost: anbar.example\nAuthorization: Basic {token}\nAccept: text/html")  # fmt: skip
    cap.add(
        server, client, "HTTP", "HTTP/1.1 200 OK", "HTTP/1.1 200 OK\nContent-Type: text/html\n\n<h1>Anbar siyahısı</h1>"
    )
    _noise(cap, client, 5)
    return cap.part()


def _scan_facts(p: Puzzle) -> tuple[str, int]:
    rng = p.rng()
    return f"10.30.9.{rng.randrange(20, 200)}", rng.choice((2222, 3389, 5900, 8080, 8443, 9200))


def _scan(p: Puzzle) -> list[dict]:
    scanner, open_port = _scan_facts(p)
    rng = random.Random(f"{scanner}:{open_port}")  # noqa: S311 # nosec B311 — material variantı
    cap, target, client = _Capture(rng), "10.30.0.15", f"10.30.4.{rng.randrange(20, 200)}"
    ports = [21, 22, 23, 25, 80, 110, 139, 143, 443, 445, 1433, 2222, 3306, 3389, 5432, 5900, 8080, 8443, 9200]
    rng.shuffle(ports)
    for index, port in enumerate(ports):
        source = 40000 + index
        cap.add(scanner, target, "TCP", f"{source} → {port} [SYN]")
        if port == open_port:
            cap.add(target, scanner, "TCP", f"{port} → {source} [SYN, ACK]")
            cap.add(scanner, target, "TCP", f"{source} → {port} [RST]")
        else:
            cap.add(target, scanner, "TCP", f"{port} → {source} [RST, ACK]")
        if index % 5 == 2:  # adi istifadəçinin normal bağlantısı — yanıltmaq üçün
            normal = rng.randrange(49200, 60000)
            cap.add(client, "10.30.0.20", "TCP", f"{normal} → 443 [SYN]")
            cap.add("10.30.0.20", client, "TCP", f"443 → {normal} [SYN, ACK]")
            cap.add(client, "10.30.0.20", "TCP", f"{normal} → 443 [ACK]")
    return cap.part()


def _dns_leak(p: Puzzle) -> list[dict]:
    rng = p.rng()
    cap, infected, other = _Capture(rng), f"10.30.4.{rng.randrange(20, 110)}", f"10.30.4.{rng.randrange(120, 200)}"
    data = p.flag.encode().hex()
    for start in range(0, len(data), 8):
        _noise(cap, rng.choice((infected, other)), rng.randrange(1, 3))
        _dns(cap, infected, f"{data[start:start + 8]}.{start // 8}.yenileme.example")
    _noise(cap, other, 3)
    return cap.part()


CHALLENGES = (
    Challenge(
        id="http", category="network", level=1, title="Kilidsiz qapı", word="http",
        story="Anbar proqramı köhnədir və HTTP ilə işləyir. Şəbəkə yazısında işçinin parolu qalıb. Parolu tapın.",
        hints=("Süzgəcə http yazın: şifrələnməyən sorğular azdır.",
               "GET /siyahi paketini açın və Authorization başlığına baxın.",
               "«Basic» sözündən sonrakı hissə Base64-dür: istifadəçi:parol."),
        why="HTTP-də hər şey açıq gedir. Basic girişi parolu şifrələmir, yalnız Base64 ilə yazır — eyni şəbəkədəki hər kəs "
            "oxuya bilər.",
        protect="Bütün giriş səhifələri HTTPS (TLS) ilə işləməlidir; ictimai Wi-Fi-da HTTP sayta parol yazmayın.",
        parts=_http,
    ),
    Challenge(
        id="scan", category="network", level=2, title="Qapıları döyən kim", word="scan",
        story="Bir kompüter serverin portlarını ardıcıl yoxlayıb. Yoxlayanın IP-sini və onun tapdığı açıq portu yazın.",
        hints=("Bir ünvandan eyni serverə, hər dəfə başqa porta gedən [SYN] paketlərini axtarın.",
               "Bağlı port [RST, ACK], açıq port [SYN, ACK] ilə cavab verir.",
               "443-ə qoşulan adi istifadəçini qarışdırmayın: onun bağlantısı [ACK] ilə davam edir."),
        why="TCP açıq port haqqında özü xəbər verir: [SYN, ACK]. Portları yoxlamaq çox vaxt hücumun ilk addımıdır.",
        protect="Lazımsız xidmətləri söndürün, firewall-da yalnız lazım olan portları açın, ardıcıl [SYN]-lərə xəbərdarlıq qurun.",
        parts=_scan, answer=lambda p: "WCU{%s:%d}" % _scan_facts(p),
        answer_format="WCU{IP:port}, məsələn WCU{192.0.2.15:22}",
    ),
    Challenge(
        id="dnsleak", category="network", level=3, title="DNS-in pıçıltısı", word="dns",
        story="Yoluxmuş kompüter faylı bayıra çıxarır, amma nə HTTP, nə poçt var. Yalnız DNS sorğuları.",
        hints=("Süzgəcə dns yazın və adlara baxın: hansı ünvan normal sayta oxşamır?",
               "yenileme.example adlarının əvvəlində 0–9 və a–f simvolları var. Yanındakı rəqəm sıra nömrəsidir.",
               "Parçaları sıra ilə birləşdirin və hex-dən mətnə çevirin."),
        why="DNS demək olar hər yerdə açıqdır və az yoxlanılır. Məlumatı ad kimi sorğulamaq onu bayıra «pıçıldamaq» deməkdir.",
        protect="DNS-i yalnız öz serverinizdən buraxın, uzun və təsadüfi görünən adları jurnalda izləyin.",
        parts=_dns_leak,
    ),
)  # fmt: skip

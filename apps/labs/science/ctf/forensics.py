"""CTF — rəqəmsal ekspertiza: fayl imzası, giriş jurnalı, şəklin arxasına yapışdırılmış arxiv."""

from __future__ import annotations

import base64
import io
import zipfile

from PIL import ImageDraw

from .base import Challenge, Puzzle
from .stego import draw_campus, png_bytes, write_flag


def _broken_file(p: Puzzle):
    image = draw_campus(p.rng())
    draw = ImageDraw.Draw(image)
    draw.rounded_rectangle([40, 44, 344, 138], 10, fill=(255, 255, 255))
    write_flag(draw, p.flag, fill=(20, 40, 70), y=72)
    return "skan_042.dat", "application/octet-stream", bytes(8) + png_bytes(image)[8:]


def _carve_file(p: Puzzle):
    archive = io.BytesIO()
    entry = zipfile.ZipInfo("oxu_meni.txt", date_time=(2026, 5, 4, 9, 30, 0))
    with zipfile.ZipFile(archive, "w", zipfile.ZIP_STORED) as handle:
        handle.writestr(entry, "Arxivin kodu (Base64): " + base64.b64encode(p.flag.encode()).decode())
    return "tetil_sekli.png", "image/png", png_bytes(draw_campus(p.rng())) + archive.getvalue()


def _attacker(p: Puzzle) -> str:
    rng = p.rng()
    return f"203.0.113.{rng.randrange(20, 250)}"


def _log(p: Puzzle) -> list[dict]:
    rng = p.rng()
    attacker = _attacker(p)
    rng.randrange(20, 250)
    decoy = f"198.51.100.{rng.randrange(20, 250)}"
    clock, lines = 8 * 3600, []

    def add(ip: str, request: str, status: int, size: int, gap: tuple[int, int]) -> None:
        nonlocal clock
        clock += rng.randrange(*gap)
        stamp = f"{clock // 3600:02d}:{clock // 60 % 60:02d}:{clock % 60:02d}"
        lines.append(f'{ip} - [04/May/2026:{stamp}] "{request}" {status} {size}')

    pages = ("/", "/cedvel", "/jurnal", "/elanlar", "/css/esas.css", "/profil")
    staff = [f"10.20.{rng.randrange(1, 9)}.{rng.randrange(10, 240)}" for _ in range(6)]

    def normal(count: int) -> None:
        for _ in range(count):
            add(rng.choice(staff), f"GET {rng.choice(pages)}", 200, rng.randrange(900, 9000), (5, 90))

    normal(8)
    add(staff[0], "POST /giris", 401, 312, (3, 9))
    add(staff[0], "POST /giris", 302, 0, (6, 15))
    for _ in range(9):
        add(decoy, "POST /giris", 401, 312, (1, 4))
        if rng.random() < 0.3:
            normal(1)
    normal(6)
    for _ in range(14):
        add(attacker, "POST /giris", 401, 312, (1, 3))
        if rng.random() < 0.25:
            normal(1)
    add(attacker, "POST /giris", 302, 0, (1, 3))
    add(attacker, "GET /hesabatlar/2026.zip", 200, 4_812_330, (4, 9))
    add(staff[1], "POST /giris", 302, 0, (5, 20))
    normal(7)
    return [{"kind": "text", "label": "giris.log", "body": "\n".join(lines), "wide": True}]


CHALLENGES = (
    Challenge(
        id="signature", category="forensics", level=1, title="Adsız fayl", word="imza",
        story="Diskdən bərpa olunan fayl açılmır: adında növü yoxdur, ilk 8 baytı isə sıfırlanıb. Bu fayl əslində nədir?",
        hints=("Hər formatın əvvəlində sabit «imza» olur. Burada o silinib, amma faylın qalan hissəsi yerindədir.",
               "Hex görünüşünə baxın: IHDR və IDAT sözləri hansı formatda işlənir?",
               "Bu PNG-dir. «İmzanı bərpa et» siyahısından PNG seçin — şəkil açılacaq."),
        why="Proqramlar faylın növünü adına yox, ilk baytlarına («sehrli ədəd») görə tanıyır. İmza pozulanda sağlam fayl "
            "da açılmır.",
        protect="Yüklənən faylı yalnız uzantısına görə qəbul etməyin: məzmunun imzasını serverdə yoxlayın.",
        parts=lambda p: [{"kind": "hex", "repair": True}], file=_broken_file,
    ),
    Challenge(
        id="log", category="forensics", level=2, title="Gecə növbəsinin jurnalı", word="jurnal",
        story="Kimsə parolu sadalayaraq hesaba girib və hesabatları yükləyib. Hansı IP ünvandan? "
              "Kod 401 — parol səhvdir, 302 — giriş alındı.",
        hints=("Çoxlu 401 olan ünvanları tapın. Onlar birdən çoxdur — hamısı uğurlu olmayıb.",
               "Bir dəfə səhv yazıb sonra girən işçi hücumçu deyil: sayına və sürətinə baxın.",
               "Ardıcıl 401-lərdən sonra 302 alan və dərhal .zip faylını yükləyən ünvanı yazın."),
        why="Giriş cəhdlərinə hədd qoyulmayıb: saniyədə bir parol yoxlamaq mümkün olub.",
        protect="Cəhd həddi, ikinci amil (birdəfəlik kod) və jurnalda «çoxlu 401 → 302» üçün avtomatik xəbərdarlıq qurun.",
        parts=_log, answer=lambda p: f"WCU{{{_attacker(p)}}}", answer_format="WCU{IP ünvan}, məsələn WCU{192.0.2.15}",
    ),
    Challenge(
        id="carve", category="forensics", level=3, title="Şəklin quyruğu", word="quyruq",
        story="Şəkil normal açılır, amma faylın sonunda ona aid olmayan baytlar var.",
        hints=("PNG faylı IEND bloku ilə bitir. Ondan sonra gələn hər şey artıqdır.",
               "IEND-dən sonra «PK» hərfləri gəlir — bu, ZIP arxivinin imzasıdır.",
               "Arxiv sıxılmayıb: «Mətnlər» tabında sonuncu sətirlərə baxın və Base64 hissəni açın."),
        why="Şəkil proqramı IEND-ə çatanda dayanır, ZIP proqramı isə faylı sondan oxuyur — bir fayl hər ikisi kimi açılır.",
        protect="Qəbul olunan şəkilləri serverdə yenidən kodlaşdırın: əlavə olunmuş quyruq itir.",
        parts=lambda p: [{"kind": "image"}, {"kind": "hex"}], file=_carve_file,
    ),
)  # fmt: skip

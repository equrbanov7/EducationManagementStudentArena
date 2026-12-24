"""CTF — steqanoqrafiya: şəklin metaməlumatı, rəngin son biti, görünməz simvollar."""

from __future__ import annotations

import base64
import io
import random

from PIL import Image, ImageDraw, ImageFont
from PIL.PngImagePlugin import PngInfo

from .base import Challenge, Puzzle

SIZE = (384, 216)
ZERO, ONE = "\u200b", "\u200c"


def draw_campus(rng: random.Random) -> Image.Image:
    """Proqramla çəkilən kampus mənzərəsi — hər istifadəçidə bir az fərqli."""
    width, height = SIZE
    image = Image.new("RGB", SIZE)
    draw = ImageDraw.Draw(image)
    top, low = (rng.randrange(40, 90), 120, 190), (250, rng.randrange(190, 225), 170)
    for y in range(height):
        k = y / height
        draw.line([(0, y), (width, y)], fill=tuple(round(a + (b - a) * k) for a, b in zip(top, low, strict=True)))
    sun = rng.randrange(60, 320)
    draw.ellipse([sun, 40, sun + 34, 74], fill=(255, 236, 170))
    x = -10
    while x < width:
        w, h = rng.randrange(34, 62), rng.randrange(50, 118)
        draw.rectangle([x, height - 30 - h, x + w, height - 30], fill=(48 + h // 3, 66 + h // 4, 96 + h // 5))
        for wy in range(height - 22 - h, height - 42, 13):
            for wx in range(x + 6, x + w - 7, 11):
                draw.rectangle([wx, wy, wx + 5, wy + 6], fill=(255, 224, 140) if rng.random() < 0.55 else (70, 88, 118))
        x += w + rng.randrange(3, 12)
    draw.rectangle([0, height - 30, width, height], fill=(66, 104, 74))
    return image


def png_bytes(image: Image.Image, info: PngInfo | None = None) -> bytes:
    buffer = io.BytesIO()
    image.save(buffer, "PNG", pnginfo=info)
    return buffer.getvalue()


def write_flag(draw: ImageDraw.ImageDraw, flag: str, *, fill, y: int = 72) -> None:
    font = ImageFont.load_default(26)
    head, tail = flag.split("_", 1)
    for index, line in enumerate((f"{head}_", tail)):
        draw.text((SIZE[0] / 2, y + index * 38), line, font=font, fill=fill, anchor="mm")


def _meta_file(p: Puzzle):
    info = PngInfo()
    info.add_text("Title", "Kampus, axsam")
    info.add_text("Software", "FotoRedaktor 3.1")
    info.add_text("Comment", base64.b64encode(p.flag.encode()).decode())
    return "kampus.png", "image/png", png_bytes(draw_campus(p.rng()), info)


def _bits_file(p: Puzzle):
    image = draw_campus(p.rng())
    mask = Image.new("1", SIZE, 0)
    write_flag(ImageDraw.Draw(mask), p.flag, fill=1, y=88)
    red, green, blue = image.split()
    # Mavi kanalın son biti silinir, yerinə yazının «var / yox» naxışı qoyulur — rəng ən çox 1 vahid dəyişir.
    hidden = mask.convert("L").point(lambda v: 1 if v else 0)
    blue = Image.frombytes(
        "L", SIZE, bytes((b & 254) | m for b, m in zip(blue.tobytes(), hidden.tobytes(), strict=True))
    )
    return "gun_batimi.png", "image/png", png_bytes(Image.merge("RGB", (red, green, blue)))


def _zero_width(p: Puzzle) -> list[dict]:
    bits = "".join(f"{byte:08b}" for byte in p.flag.encode())
    hidden = "".join(ONE if bit == "1" else ZERO for bit in bits)
    first, rest = "Sabahkı seminar saat 10:00-da", " 304-cü otaqda olacaq. Noutbuklarınızı götürməyi unutmayın."
    return [{"kind": "text", "label": "elan.txt", "body": first + hidden + rest, "invisible": True}]


CHALLENGES = (
    Challenge(
        id="meta", category="stego", level=1, title="Şəklin arxa üzü", word="meta",
        story="Fotonun özündə qeyri-adi heç nə yoxdur. Amma şəkil faylı yalnız piksellərdən ibarət deyil.",
        hints=("PNG faylında şəkildən başqa mətn qeydləri də olur: başlıq, proqram, şərh.",
               "«Fayl» görünüşündə «Mətnlər» tabını açın və Comment sözünü axtarın.",
               "Comment-dən sonrakı sətir Base64-dür — «Alətlər»də açın."),
        why="Fayl formatları metaməlumat saxlayır: müəllif, cihaz, bəzən çəkiliş yerinin koordinatları. Çox adam bundan "
            "xəbərsizdir.",
        protect="Fotonu paylaşmazdan əvvəl metaməlumatı silin; telefonda kamera üçün yerin yazılmasını söndürün.",
        parts=lambda p: [{"kind": "image"}, {"kind": "hex"}], file=_meta_file,
    ),
    Challenge(
        id="bits", category="stego", level=2, title="Günbatımının son biti", word="lsb",
        story="Bu şəkildə yazı var, amma gözlə görünmür: hər pikselin rəngi ən çox bir vahid dəyişdirilib.",
        hints=("Rəng 0–255 arası ədəddir. Son biti dəyişəndə göz fərqi seçmir.",
               "Şəklin altındakı «Bit qatı» seçimi ilə hər kanalın ayrıca bitini göstərə bilərsiniz.",
               "Mavi kanalın 0-cı (son) bitinə baxın."),
        why="Ən kiçik bit rəngə demək olar təsir etmir, ona görə orada görünmədən məlumat daşımaq olur (LSB üsulu).",
        protect="Məxfi sənədlərlə işləyən yerdə şəkilləri yenidən sıxmaq (məsələn JPEG) belə gizli qatı məhv edir.",
        parts=lambda p: [{"kind": "image", "planes": True}], file=_bits_file,
    ),
    Challenge(
        id="invisible", category="stego", level=3, title="Boş görünən yer", word="boshluq",
        story="Adi elandır. Amma faylın ölçüsü görünən mətndən xeyli böyükdür.",
        hints=("Unicode-da eni sıfır olan simvollar var: onlar mətndədir, amma ekranda yer tutmur.",
               "Burada iki cür görünməz simvol var — deməli 0 və 1 yazmaq olar. «Alətlər» → «Görünməz simvollar».",
               "U+200B = 0, U+200C = 1. Hər 8 bit bir hərfdir."),
        why="Görünməz simvollar mətni kopyalayanda da qalır. Belə «su nişanı» ilə sənədi kimin sızdırdığını tapırlar.",
        protect="Mənbəsi bilinməyən mətni düz mətn kimi yapışdırın və görünməz simvolları süzən redaktor işlədin.",
        parts=_zero_width,
    ),
)  # fmt: skip

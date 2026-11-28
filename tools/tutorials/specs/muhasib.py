META = dict(
    name="MH00-00-muhasib-icmal",
    dir="MH00-muhasib",
    file="00-muhasib-icmal.json",
    section="00 Mühasibatlıq",
    order="00.01",
    audience="Mühasib üçün",
    user="video.muhasib",
    kicker="Mühasib üçün · Rol icmalı",
    title="Mühasib kabineti",
    sub="Dərs saatlarının ödənişi və 25% qəbzləri",
    summary="Mühasib üçün: müəllim saatları (plan və faktiki), dərs saatının ödəniş dərəcələri, Excel hesabatı, 25% müraciətlərində qəbzin yoxlanması, rədd və geri qaytarma.",
    toc=[
        "Müəllim saatlarını izləmək — plan və faktiki",
        "Dərs saatının ödəniş dərəcələri",
        "Excel hesabatı",
        "25% qəbzlərini yoxlamaq",
        "Ödənişin qaytarılması",
    ],
    intro_say="[warmly] Salam! Bu videoda mühasibin kabinetini göstərəcəyik: müəllimlərin dərs saatları, ödəniş dərəcələri və 25% təkrar imtahanının ödənişləri.",
    intro_ms=12000,
    outro_say="Bu qədər! Uğurlar!",
    summary_bullets=[
        "Mühasibatlıq — plan və faktiki saat",
        "Ödəniş dərəcələri — AZN / saat",
        "Excel-ə ixrac",
        "25% — qəbzə bax, təsdiqlə və ya rədd et",
        "Qaytarılma — məbləğ və status",
    ],
    allow=["Zaur Demoyev", "2026/2027", "Payız"],
)
STEPS = [
    dict(
        id="acc",
        chapter="1 · Mühasibatlıq",
        nav={"group": "Dərs yükü", "section": "accounting"},
        say="«Mühasibatlıq» bölməsində müəllimin plan saatları ilə jurnalda keçirilmiş saatları müqayisə edin. İlkin məbləğ keçirilmiş saatlar və uyğun ödəniş dərəcəsi üzrə hesablanır.",
    ),
    dict(
        id="rates",
        say="«Dərs saatının ödəniş dərəcələri»ndə bir saatın qiymətini AZN ilə əlavə edir və ya dəyişirsiniz. Hesabatı «Excel-ə ixrac» ilə yükləyirsiniz.",
        extra=[
            {"hover": {"sel": "text=/ödəniş dərəcə/i >> nth=0", "ms": 2500}, "optional": True},
            {"scroll": 400},
            {"wait": 2000},
            {"scrollTop": True},
        ],
    ),
    dict(
        id="retake",
        chapter="2 · 25% ödənişləri",
        nav={"group": "Tədris şöbəsi", "section": "retake-desk"},
        say="«25% müraciətləri»ndə tələbənin yüklədiyi qəbz sizə gəlir. «Qəbzə bax» ilə yoxlayın: düzdürsə ödənişi təsdiqləyin, səhvdirsə «Qəbzi rədd et» və səbəbini yazın. Tələbə imtahana yalnız ödəniş təsdiqləndikdən sonra buraxılır.",
    ),
    dict(
        id="refund",
        say="Ödənişin qaytarılması üçün ayrıca rəsmi qərar lazımdır. Məbləği qaytardıqdan sonra «Qaytarıldı» seçin, tarixi və istinad nömrəsini yazın.",
    ),
]

META = dict(
    name="TX00-00-xidmet-icmal",
    dir="TX00-xidmet",
    file="00-xidmet-icmal.json",
    section="00 Tələbə xidmətləri",
    order="00.01",
    audience="Tələbə xidmətləri üçün",
    user="video.xidmet",
    users=["video.telebe1"],
    kicker="Tələbə xidmətləri üçün · Rol icmalı",
    title="Tələbə xidmətləri kabineti",
    sub="Qəbul, tələbə kartı, hərəkət əmrləri və sənədlər",
    summary="Tələbə xidmətləri üçün: tələbə qəbulu (ATİS / Excel), tələbə reyestri və kart, hərəkət əmrləri (dondurma, bərpa, xaric, qrup dəyişmə), qruplar, sənəd yoxlaması və transkript.",
    toc=[
        "Tələbə qəbulu — fayldan toplu",
        "Tələbə reyestri və kart",
        "Hərəkət əmrləri: dondur, bərpa, xaric",
        "Qrupların tələbə siyahısı",
        "Sənəd yoxlaması",
        "Rəsmi transkript",
    ],
    intro_say="[warmly] Salam! Bu videoda Tələbə xidmətləri mərkəzinin kabinetini göstərəcəyik: yeni tələbələrin qəbulu, tələbə reyestri, hərəkət əmrləri və sənədlər.",
    intro_ms=13000,
    outro_say="Bu qədər! Tələbə hərəkətinin ətraflı videosu da kitabxanadadır. Uğurlar!",
    summary_bullets=[
        "Tələbə qəbulu — yoxla, «Tətbiq et»",
        "Tələbə reyestri — kart, tarixçə, əmr",
        "Dondur / bərpa / xaric — əmr nömrəsi və tarixi",
        "Qruplar — «Tələbələr» siyahısı",
        "Sənəd yoxlaması",
    ],
    allow=["Demo", "Nigar Demoyeva", "2026/2027", "Payız"],
)
STEPS = [
    dict(
        id="admission",
        chapter="1 · Tələbə qəbulu",
        nav={"group": "Tələbə və heyət", "section": "student-admission"},
        say="«Tələbə qəbulu»nda yeni qəbul olunan tələbələri ATİS və ya Excel faylından toplu yükləyirsiniz. Əvvəl yoxlama göstərilir: qrup, ixtisas və təkrar hesablar. Hər şey düzdürsə «Tətbiq et» basılır, hesablar və qruplar yaranır; ilk giriş parolları faylla verilir.",
    ),
    dict(
        id="registry",
        chapter="2 · Tələbə reyestri",
        nav={"group": "Tələbə və heyət", "section": "student-registry"},
        say="«Tələbə reyestri» bütün tələbələrin siyahısıdır: ixtisas, qrup, kurs, forma, maliyyələşmə və status. Yuxarıdakı kartlar oxuyanları, məzuniyyətdə olanları və arxivdəkiləri sayır. Sətirdəki «Kart» tələbənin tam məlumatını və hərəkət tarixçəsini açır.",
    ),
    dict(
        id="order",
        say="«Hərəkət əmri» düyməsi ilə rəsmi əmr yazırsınız: qrup dəyişmə, akademik məzuniyyət, bərpa və xaric. Əmrin nömrəsi və tarixi məcburidir. Bərpa zamanı tələbənin qayıdacağı qrup seçilir.",
        extra=[
            {
                "hover": {"sel": "button:has-text('Hərəkət əmri') >> nth=0, [data-sr-move] >> nth=0", "ms": 2500},
                "optional": True,
            }
        ],
    ),
    dict(
        id="groups",
        chapter="3 · Qruplar",
        nav={"group": "Tədris şöbəsi", "section": "groups-registry", "wait": 3000},
        say="Eyni əməliyyatları «Qruplar» bölməsində qrupun «Tələbələr» siyahısından da edə bilərsiniz: dondur, bərpa et, uzaqlaşdır, qrupu dəyiş.",
    ),
    dict(
        id="docs",
        chapter="4 · Sənədlər",
        goto="/sened-yoxlamasi/",
        extra=[{"highlight": {"sel": "#dvs-q", "ms": 2400}}],
        say="«Sənəd yoxlaması» bölməsində kodu axtarın. Siyahıdakı kodun üzərinə basanda sənədin qüvvədə olub-olmadığını görə bilərsiniz.",
    ),
    dict(
        id="transcript",
        extra=[
            {"switchUser": {"user": "video.telebe1", "goto": "/accounts/profile/?section=my-results"}},
            {"highlight": {"sel": "a:has-text('Transkript sorğusu göndər')", "ms": 2600}},
        ],
        say="Rəsmi möhürlü transkript tələbənin müraciəti əsasında verilir: tələbə kabinetdə «Transkript sorğusu göndər» basır, sorğu sizə gəlir və adətən üç iş günü ərzində hazırlanır.",
    ),
]

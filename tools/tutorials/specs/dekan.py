META = dict(
    name="D00-00-dekanliq-icmal",
    dir="D00-dekanliq",
    file="00-dekanliq-icmal.json",
    section="00 Dekanlıq",
    order="00.01",
    audience="Dekanlıq üçün",
    user="video.dekan",
    kicker="Dekanlıq üçün · Rol icmalı",
    title="Dekanlıq kabineti",
    sub="Dekan, dekan müavini və dekanlıq laborantı",
    summary="Dekanlıq üçün: qruplar və tələbə hərəkəti (qrup dəyişmə, dondurma, xaric, bərpa), jurnalda tələbə siyahısı, alt qrup və 25%, fəndən azad etmə, yük təsdiqi, sillabus və sual təsdiqi, cədvəl, fənn təhvili, tələbə reyestri, akademik qeydlər və analitika; dekan müavini və dekanlıq laborantının fərqləri.",
    toc=[
        "Qruplar: tələbə əlavə, starosta, alt qrup",
        "Tələbə hərəkəti: qrup dəyiş, dondur, xaric, bərpa",
        "Jurnalda tələbə siyahısı və alt qrup",
        "Fəndən azad etmə",
        "25% müraciətləri",
        "Yük təsdiqi",
        "Sillabus və sual təsdiqi",
        "Cədvəl və fənn təhvili",
    ],
    intro_say="[warmly] Salam! Bu videoda dekanlığın kabinetini göstərəcəyik. Dekan, dekan müavini və dekanlıq laborantı öz fakültəsinin qruplarını və tələbələrini idarə edir. Artıq dekanlıq tələbəni dondura, xaric edə və bərpa edə bilir.",
    intro_ms=16000,
    outro_say="Bu qədər! Tələbə hərəkəti və fəndən azad etmə üçün ətraflı videolar da kitabxanadadır. Uğurlar!",
    summary_bullets=[
        "Qruplar — tələbə, starosta, hərəkət əmrləri",
        "Bərpada qrupu siz seçirsiniz",
        "Fəndən azad etmə, alt qrup, 25%",
        "Yük təsdiqi — dekan",
        "Dekan müavini — təsdiq yoxdur, gündəlik iş var",
        "Dekanlıq laborantı — qruplar, hərəkət, cədvəl, müraciət",
    ],
    allow=["Demo", "Ramil Demoyev", "2026/2027", "Payız", "Yüksək texnologiyalar"],
)
STEPS = [
    dict(
        id="home",
        chapter="1 · Ana səhifə",
        nav="dashboard",
        say="Ana səhifədə fakültənin qısa vəziyyəti və sizə gələn müraciətlər var. Dekanlığa tələbə şikayətləri və tədris prosesi müraciətləri gəlir.",
    ),
    dict(
        id="groups",
        chapter="2 · Qruplar və tələbələr",
        nav={"group": "Tədris şöbəsi", "section": "groups-registry"},
        say="«Qruplar»da fakültənizin qrupları var. «Tələbələr» düyməsi siyahını açır: tələbə əlavə edir, starosta təyin edir, qrupu alt qruplara bölür, qrupu dəyişir, dondurur, xaric edir və bərpa edirsiniz. Hər hərəkət əmr nömrəsi və tarixi ilə yazılır.",
        extra=[
            {"type": {"sel": "#f-gr_q", "text": "Demo-24", "delay": 70}, "optional": True},
            {"key": "Enter"},
            {"wait": 2800},
            {
                "click": {"sel": "tbody tr:has-text('Demo-24 İT') [data-tof-students-open] >> nth=0", "ring": True},
                "optional": True,
            },
            {"wait": 2500},
            {"key": "Escape"},
            {"wait": 500},
        ],
    ),
    dict(
        id="registry",
        nav={"group": "Tələbə və heyət", "section": "student-registry"},
        say="«Tələbə reyestri» hər tələbənin kartıdır: statusu, qrupu, hərəkət tarixçəsi, transkripti. «Akademik qeydlər»də qiymətlər, «Tələbələr»də isə hesablar görünür.",
    ),
    dict(
        id="sub",
        chapter="3 · Alt qrup, 25%, azad etmə",
        nav={"group": "Tədris şöbəsi", "section": "subgroup-placement"},
        say="«Alt qrupa tələbə əlavə et» fəndən kəsilən tələbəni başqa qrupun jurnalına yerləşdirir: tələbə, fənn, jurnal və sənəd seçilir. «Alt qrup tələbələri» siyahısından yerləşdirmə geri götürülür.",
    ),
    dict(
        id="retake",
        nav={"group": "Tədris şöbəsi", "section": "retake-desk"},
        say="«25% müraciətləri» masasında ödənişi təsdiqlənmiş müraciətlər görünür: tələbəni 25% imtahana buraxırsınız və ya qərarla rədd edirsiniz.",
    ),
    dict(
        id="credit",
        nav={"group": "Tədris şöbəsi", "section": "credit-recognition"},
        say="«Fəndən azad etmə»də tələbəni kurs, kollec və ya başqa universitetin nəticəsi ilə fəndən azad edirsiniz: səbəb, yekun bal və sənəd məcburidir, jurnalda «Azad» sətri görünür.",
    ),
    dict(
        id="wl",
        chapter="4 · Yük və təsdiqlər",
        nav={"group": "Dərs yükü", "section": "workload-approval"},
        say="«Yük təsdiqi»ndə kafedraların göndərdiyi yük bölgüsünü təsdiqləyir və ya səbəb yazıb geri qaytarırsınız. Bunu yalnız dekan edir.",
    ),
    dict(
        id="syl",
        nav={"group": "Sillabus və sual", "section": "syllabus-review"},
        say="«Sillabus təsdiqi» və «Sual təsdiqi» kafedra müdiri olmayan hallarda dekanlığa gəlir. Sual dəsti dekan təsdiqləyəndən sonra İmtahan Mərkəzinə gedir.",
    ),
    dict(
        id="sched",
        chapter="5 · Cədvəl və təhvil",
        nav={"group": "Dərs və cədvəl", "section": "schedule-manage"},
        say="«Cədvəl idarəetməsi»ndə qrupların həftəlik cədvəlini qurursunuz. «Fənn təhvili» ilə fənnin jurnalını başqa müəllimə verirsiniz; yazılmış ballar silinmir.",
    ),
    dict(
        id="journal",
        nav={"group": "Dərs və cədvəl", "section": "lessons-log"},
        say="«Keçilmiş dərslər» fakültədə hansı dərslərin yazıldığını və hansıların jurnala düşmədiyini göstərir. Jurnalın özündə də «Alt qrupdan tələbə əlavə et» və «Fəndən azad et» düymələri var.",
    ),
    dict(
        id="roles",
        chapter="6 · Dekanlığın rolları",
        say="Fərqlər belədir. Dekan hər şeyi edir, yükü də təsdiqləyir. Dekan müavini gündəlik işi görür: qruplar, tələbə hərəkəti, alt qrup, cədvəl, amma yükü təsdiqləmir və fənn təhvil vermir. Dekanlıq laborantı qruplar, tələbə hərəkəti, cədvəl və dekanlığa gələn müraciətlərlə işləyir.",
        extra=[
            {
                "card": {
                    "kicker": "Dekanlığın rolları",
                    "title": "Kim nə edir?",
                    "rows": [
                        ["Dekan", "hamısı + yük təsdiqi, fənn təhvili"],
                        ["Dekan müavini", "qruplar, hərəkət, alt qrup, 25%, azad etmə, cədvəl"],
                        ["Dekanlıq laborantı", "qruplar, hərəkət, cədvəl, müraciətlər"],
                    ],
                }
            },
            {"wait": 14000},
            {"card": None},
        ],
    ),
]

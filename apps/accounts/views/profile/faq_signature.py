"""Şəxsi elektron imza və imza mərkəzi təlimatları (ayrıca film hələ yoxdur)."""

#: Öz filmi olmayan bölmələr: başlıqdakı «Bölmənin videosu» və FAQ-dakı «Videoya bax» göstərilmir, çünki
#: başqa bölmənin filmini açardı. Film hazır olanda bölmə buradan çıxarılır.
SECTIONS_WITHOUT_FILM = ("my-esign", "esign-centre", "esd-documents")

_MINE = ("Mənim elektron imzam", "my-esign", "Elektron imzamı aç", "section-my-contracts")
_CENTRE = ("Elektron imza mərkəzi", "esign-centre", "İmza mərkəzini aç", "section-my-contracts")

SIGNATURE_ROWS = (
    (
        "section-my-esign",
        "Şəxsi elektron imzanı necə alım?",
        *_MINE,
        (
            "Hesabınıza telefondakı Authenticator tətbiqini qoşun. «Mənim elektron imzam»da ən azı 12 simvolluq imza "
            "parolu seçin: o, hesab parolunuzdan fərqli olmalıdır.",
            "Hesab parolunu və Authenticator kodunu yazıb «Müraciəti göndər» düyməsini basın.",
            "Şəxsiyyət vəsiqənizlə elektron imza mərkəzinə yaxınlaşın və ekranınızdakı müqayisə kodunu göstərin. "
            "Müraciəti iki fərqli əməkdaş təsdiqləyir.",
            "Bildiriş gələndə bölməni açın və «Nümunə sənədi imzala» ilə imzanın işlədiyini yoxlayın.",
        ),
        "elektron imza almaq müraciət imza parolu authenticator müqayisə kodu şəxsiyyət vəsiqəsi",
        (),
    ),
    (
        "esign-forgotten-password",
        "İmza parolunu unutmuşam, nə edim?",
        *_MINE,
        (
            "İmza parolunu nə sistem, nə də RİM bərpa edə bilir: onu sizdən başqa heç kim bilmir.",
            "«Mənim elektron imzam»da «Parolumu unutdum» düyməsini basın. Köhnə imza dərhal dayandırılır.",
            "Yeni parol seçib təzədən müraciət edin. Əvvəl imzaladığınız sənədlər qüvvədə qalır.",
        ),
        "imza parolu yadımdan çıxıb unutdum bərpa yeni imza",
        (),
    ),
    (
        "esign-someone-else",
        "İmza parolumu başqası bilir və ya imzamı işlədə bilər, nə edim?",
        *_MINE,
        (
            "Dərhal «Mənim elektron imzam»da «Başqası istifadə edə bilər» düyməsini basın və nə vaxtdan "
            "şübhələndiyinizi yazın. Tarixi dəqiq bilmirsinizsə, boş saxlayın.",
            "İmza o andan işləmir. Şübhəli tarixdən sonrakı imzalar barədə qərarı elektron imza mərkəzi verir və "
            "sizə bildiriş gəlir.",
            "Hesab parolunuzu da dəyişin, sonra yeni imza üçün müraciət edin. İmza parolunu heç kimə, o cümlədən "
            "RİM əməkdaşına deməyin.",
        ),
        "parolumu bilirlər oğurlanıb telefon itib imzanı dayandır şübhə təhlükə",
        (),
    ),
    (
        "esign-where-valid",
        "Şəxsi elektron imzam harada qüvvədədir?",
        *_MINE,
        (
            "İmza universitetin daxilində, rektorun əmri ilə qüvvədədir. Onunla «Sənəd dövriyyəsi»ndə sizdən "
            "imza gözləyən sənədləri imzalayırsınız.",
            "Dövlət qurumlarına və başqa təşkilatlara verilən sənədlər üçün bu imza nəzərdə tutulmayıb: orada "
            "həmin qurumun tələb etdiyi imza lazımdır.",
            "Etibarlılıq müddəti «Mənim elektron imzam»da yazılıb. Bitməsinə 30 gün qalmış bildiriş gəlir.",
        ),
        "hüquqi qüvvə etibarlı daxili imza əmr müddət asan imza dövlət",
        (),
    ),
    (
        "section-esign-centre",
        "İşçinin elektron imza müraciətinə necə baxım?",
        *_CENTRE,
        (
            "«Gözləyənlər»də müraciəti açın. Birinci əməkdaş şəxsiyyət vəsiqəsinə üzbəüz baxır, işçinin öz "
            "ekranındakı müqayisə kodunu yazır və «Şəxsiyyəti yoxladım» düyməsini basır.",
            "Telefonla və ya mesajla deyilən kodu qəbul etməyin.",
            "İkinci, başqa əməkdaş işçinin vəzifəsini yoxlayır, kodu özü də yazır və «Vəzifəni təsdiqlə və "
            "imzanı ver» düyməsini basır. Heç kim öz müraciətini təsdiqləyə bilməz.",
            "Məlumat uyğun gəlmirsə, «İmtina et» seçib səbəbi yazın: işçi onu bildirişdə görəcək.",
        ),
        "elektron imza mərkəzi təsdiq müraciət müqayisə kodu imtina iki əməkdaş",
        (),
    ),
    (
        "esign-centre-revoke",
        "İşçi ayrılanda və ya imza təhlükədə olanda onu necə ləğv edim?",
        *_CENTRE,
        (
            "İşçinin özünün dayandırdığı imza «Dayandırılanlar»dadır, qalanları «Qüvvədə olanlar»dan tapın və "
            "«Ləğv et» düyməsini basın.",
            "İşdən ayrılma, vəzifə dəyişikliyi və unudulmuş parol adi ləğvdir: əvvəlki imzalar qüvvədə qalır.",
            "İmzanı başqası istifadə edə bilərdisə, bunu seçib şübhəli tarixi yazın: həmin tarixdən sonrakı "
            "imzalar etibarsız olur. Tarix yazılmasa, bu imza ilə imzalanmış bütün sənədlər etibarsız sayılır.",
            "Ləğv geri qaytarılmır. İşçiyə bildiriş gedir, qeydiniz jurnalda qalır.",
        ),
        "imzanı ləğv etmək işdən çıxan işçi dayandırılıb şübhəli tarix jurnal",
        (),
    ),
)

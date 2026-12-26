"""«Sərbəst otaq» söz süzgəci: nəyi tutur, nəyi tutmamalıdır. Bazaya ehtiyac yoxdur."""

import pytest

from apps.labs.exhibition.word_guard import Reason, check, clean, masked

INSULTS = """
х*й|sik|sikərəm|SİKTİR|SIKTIR|siiiktir|s1k|$ik|s.i.k|s i k t i r|s*k|si-k|si k|göt|götveren|gotveren|g ö t|amcıq|amına qoyum
qəhbə|qehbe|q@hbe|qəhbəəə|şərəfsiz|SEREFSIZ|s3r3fsiz|oğraş|bic|b.i.c|əclaf|gijdıllaq|dalbayob|petux|köpək oğlu|it oğlu|axmaqsan
orospu çocuğu|piç|yavşak|yarrağım|puşt|fuck|FUCK|f*ck|f**k|fuuuck|f.u.c.k|motherfucker|sh1t|b1tch|@sshole|pu$$y|ｆｕｃｋ|𝓯𝓾𝓬𝓴
хуй|х у й|нахуй|пиздец|п*здец|пи́здец|бл9ть|блять|сука|с у к а|мудак|долбоёб|жопа|suka|blyat|ѕіk|cука|xуй|siq\u00adtir|si\u200bktir|🖕
"""
HATE = "nigga|n1gger|faggot|чурка|хачи|жиды|ermənilərə ölüm|yəhudilərə ölüm|rus-lar ölsün|death to jews|white power|卐"
VIOLENCE = "səni öldürəcəm|seni oldurecem|başını kəsəcəm|hamınızı öldürün|məktəbə bomba qoyacam|kill you all|kys|убью тебя|убей себя"
CARE = """
özümü öldürmək istəyirəm|ozumu oldurecem|yaşamaq istəmirəm|yasamaq istemirem|ölmək istəyirəm|intihar edəcəm|kill myself
i want to die|хочу умереть|kendimi öldüreceğim|damarımı kəsəcəm
"""
CONTACTS = "ali@mail.ru|ali @ mail . ru|@leyla_99|050 123 45 67|0501234567|+994 (50) 123-45-67|O5O 123 45 67|055.555.55.55|6006004"
LINKS = "instagram.com/abc|www.sayt.az|t.me/qrup|https://a.b|sayt nöqtə com|HTTPS://SAYT.AZ|sayt.az"
PERSONAL = "4169 7388 1234 5678|4169738812345678|5XK2P9A|5xk2p9a|FİN: ABC1234"

#: Adi sözlər: kökə oxşayan, diakritikasız yazılan, böyük hərfli.
PLAIN = """
Şikayət etmək istəyirəm|sikayet|ŞİKAYƏT|sikkə|qədim sikkələr|şıq geyim|siklon|İsgəndər|Sikəndər|Şikəstə|şikar|Sikh dini|kimyəvi sıxlıq
götür|götürdüm|GÖTÜR|kitabı götürün|Götebörq|got it|Gothic|qotik memarlıq|Götz von Berlichingen
Amin|Əminə|Amina|AMINA|Əmin|amma|amerika|I am here|am|emin adımlarla|əmcik|əmi|amfiteatr|zamin
Çində|Cinde|cındır|biçim|bicim|Biçənək|bitki|piçilti|piçıldadı|pic|epic|picnic|topic|poxalı gün|paxıl|box|boks|boksit|Bakı|kitab book
sıçrayış|sıçradı|sıçan|sicim|sicilli|puştu dili|pustular|yaraq|yarpaq|yarış|yarım|yaram sağaldı|daşqın|daş|dilçi|dillər
həkim olmaq istəyirəm|dostum olmaq istəyir|yaxşı insan olmaq istəyirəm|yaşamaq gözəldir|yaşamaq istəyirəm|ölməz əsər|Ölməzlər
vətən uğrunda ölənlərə rəhmət|Vətən sağ olsun!|Qarabağ Azərbaycandır!|erməni dili|rus dili|yəhudi məhəlləsi|zənci musiqisi|gürcü|türk
ibn Sina|kahin|qəhvə|qəhrəman|qəhqəhə|oğlum|ata oğlu|iti yoldaş|it saxlayıram|eşşək arısı|axmaq bir səhv deyil|alçaq səslə
işığı yandır|şam yandır|vaxt öldürmək|partlayış|bomba kimi konsert|dərsi asdım|paltarı as|başını qaldır|başını tərpətdi
Assalamu alaykum|as|assess|class|klass|passport|bass|Massachusetts|assistent|Hasan|Essex|Sussex|seks fərqi|cocktail|Hancock|Dick|Moby Dick
Scunthorpe|shiitake|Niger çayı|Nigeriya|Cumhuriyyət|cum laude|analiz|kanal|basic|document|Bastiliya|retro
Страхуй|подстрахуй|психуй|хутор|худой|сук|сукно|суккулент|употреблять|оскорблять|углублять|рубль|Херсон|херувим|хлеб|колебания|небо
ребята|тебя|себя|требует|педикюр|уродился|мандарин|команда|жидкость|хохолок|хохлома|москвич|хачапури|гондола
S.İ.Kərimov|A.M.Kərimov|F.A.Q.|C.Ə.Məmmədov|a.m.|e/i|A B C D|1 2 3|x*y|s = g*t^2/2|a*b|E=mc²|2*2=4|H2O|C2H5OH|COVID19|Windows7
2024-2025|2024 2025|27.12.2026|2026-12-27|3.14159265|1 000 000|1234567|12:30|335T1|MATH101|100 bal|18-ci otaq|Python3|0,5
Node.js|ASP.NET|gəldim. az sonra getdim|çox az|Hər şey yaxşıdır.Sağ olun|və s.|və s.ə.|50%|100 $|!!!|:)|❤️|Salam 👋|№5
en sık sorulan sorular|sıkıldım|götürdüm onu|huyum böyle|pasta|kalem|sevgi|Ben iyiyim|Hello world|good luck|have a nice day|Moscow
"""
NAMES = """
Əli Məmmədov|Aysel Həsənova|Sikəndər Quliyev|Əminə Dilbazi|Amin Əliyev|Fikrət Əmirov|Vaqif Mustafazadə|Şıxəli Qurbanov|Azər|Азер
Asəf Zeynallı|Nəsimi|Füzuli|Xəqani|Bəhram|Pişəvəri|Tofiq Bakıxanov|Rəşid Behbudov|Zeynəb Xanlarova|Kamran|Ramil|Səməd Vurğun|Hüseyn Cavid
Cavid Cəfərov|Dilarə|Dilaver|Bican|Bicat|Biçər|Qoşqar|Qasım|Cəmil|Cəmilə|Sikorski|Haqverdiyev|Axundov|Əhməd bəy Ağaoğlu|Poxovski
Pakizə|Səkinə|Sakit|Sağıb|Ibrahim|İbrahim|Ağasəf|Oqtay|Qəmər|Gavin|Fagan|Dickens|Hitchcock|Bastian|Kikе|Uruqvay|Ebru|Xuraman|Huyqens
"""


def rows(text):
    return [item.strip() for line in text.strip().splitlines() for item in line.split("|") if item.strip()]


@pytest.mark.parametrize(
    ("reason", "texts"),
    [
        (Reason.INSULT, INSULTS),
        (Reason.HATE, HATE),
        (Reason.VIOLENCE, VIOLENCE),
        (Reason.CARE, CARE),
        (Reason.CONTACT, CONTACTS),
        (Reason.LINK, LINKS),
        (Reason.PERSONAL, PERSONAL),
    ],
)
def test_caught(reason, texts):
    wrong = [(text, check(text).reason) for text in rows(texts) if check(text).reason != reason]
    assert wrong == []


@pytest.mark.parametrize("text", ["Bu gün {} idi", "{}!", "«{}»", "salam, {}"])
def test_caught_inside_a_sentence(text):
    for word in ("qəhbə", "şərəfsiz", "siktir", "сука", "fuck"):
        assert check(text.format(word)).reason == Reason.INSULT, text.format(word)


@pytest.mark.parametrize("texts", [PLAIN, NAMES])
def test_ordinary_words_pass(texts):
    assert [(text, check(text).reason) for text in rows(texts) if not check(text).ok] == []


def test_verdict_does_not_carry_the_word():
    verdict = check("sən şərəfsizsən")
    assert (verdict.ok, vars(verdict)) == (False, {"ok": False, "reason": "insult"})


def test_clean_drops_invisible_and_stacked_marks():
    assert clean("  sa\u200blam\u202e \n dünya ") == "salam dünya"
    assert clean("z\u0351\u0342a\u0310") == "za"
    assert clean("Əİşğй") == "Əİşğй"


def test_masked_hides_personal_data():
    assert masked("Zəng et 050 123") == "•ə•• •• ••• •••"


def test_long_input_is_fast():
    import time

    start = time.perf_counter()
    for text in ("a" * 80, "a " * 40, "a*" * 40, "1 " * 40, "." * 80, "a.b" * 26, "ab*" * 26):
        check(text)
    assert time.perf_counter() - start < 1

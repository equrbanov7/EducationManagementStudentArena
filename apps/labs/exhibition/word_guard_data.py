"""Söz süzgəcinin siyahıları (``word_guard.py``). Burada söyüş və təhqir sözləri açıq yazılıb: onları tutmaq üçündür.

Yazılış qaydası (hər sətir boşluqla ayrılmış nümunələrdir, ifadə olan yerdə hər sətir bir ifadədir):

* ``söz``    — yalnız bu söz;
* ``söz*``   — bu hissə ilə başlayan söz (şəkilçilər);
* ``*söz*``  — sözün istənilən yerində;
* ``=göt*``  — hərfi-hərfinə: ``ö`` yalnız ``ö``-dür. İşarəsiz nümunədə ``ə ı ö ü ş ç ğ`` diakritikasız yazılışı da tutur
  (``şərəfsiz`` → ``serefsiz``). Qısa söz adi sözlə qarışırsa, ``=`` qoyun.

Təkrarlanan hərf, rəqəmlə əvəzləmə, kiril/latın oxşarı, aralıq nöqtə və boşluq ``word_guard.py``-də açılır, bura yazılmır.
Yeni söz əlavə edəndə: əvvəl ``ALLOWED``-a düşməli adi sözləri düşünün və ``test_word_guard.py``-yə hər ikisini yazın.
"""

# ── Söyüş və təhqir ─────────────────────────────────────────────────────
INSULT_LATIN = """
sik* siqtir* siqdir* siqim siqərəm* sktr skdr sktir* skdir* skerem sikdir*
=göt* götveren* götverən* gotver* gotlek* gotun gotune gotunu =amcıq* =amcığ* =amcık* amciq* amcig* amcik* amk amq
qəhbə* qahbə* qəhpə* qahpə* kahpe* kahbe* gəhbə* fahişə* oğraş* =oqraş* pezəvəng* pezəvənk* dəyyus* qurumsaq*
bic biclər* biclik* bicbala* bicoğlu* bicsən* gijdıllaq* gicdıllaq* dıllaq* qancıq* kancık* əclaf* şərəfsiz* namussuz*
alçaqsan* alçaqsınız* köpəyoğl* köpəkoğl* itoğlu* eşşəksən* eşşəkoğl* donuzsan* heyvansan* axmaqsan* axmaqsınız*
gerizəkalı* debil* kretin* imbesil* gəbər* sürtük* şıllıq* şıllık* petux* pidaras* pidor* pidr* pidar* ibnə* gavat*
daşşaq* daşşağ* taşşak* taşşağ* yarraq* yarrağ* yarrak* yarram =sıçım =sıçaram =sıçıram =sıçdım =sıçmaq* =sıçarım =sıçtım
pox poxsan* poxye* bok boktan orospu* orosbu* =oç =piç =piçler =piçsin* =piçin piçoğl* yavşak* =puşt* pusht* kaltak* dangalak*
aptalsın* salaksın* avradını* idiotsan* maymunsan* kahpənin*
*fuck* fck fuk fuking stfu shit shits shitty shithead* bullshit* bitch* *asshole* ass asses dickhead* cocksuck* cunt* pussy*
whore* slut slutty sluts bastard* motherf* mofo wanker* twat twats blowjob* handjob* porno* porn pornhub* jackass* dumbass*
suka suki blyat* bliat* blyad* bliad* *pizdec* pizda* pizdu xuy* xuyn* nahuy* naxuy* poxuy* pohuy* nahui naxui zaebal* yebat*
yebanat* yoban* yobn* dolbayob* dalbayob* dolboyob* dolboyeb* mudak* gandon* qandon* svoloç* =svolach* padla padlo
"""

INSULT_CYRILLIC = """
хуй* хуя* хуе* хуи хуило* нахуй* нахуя* похуй* похую охуе* охуи* ахуе* дохуя* нихуя* расхуя* *пизд*
бля бляд* блят* выбляд* еб еба ебат* ебан* ебал* ебл* ебу* еби* ебыр* заеб* наеб* отъеб* выеб* уеб* поеб* проеб* разъеб* съеб*
объеб* взъеб* долбоеб* долбаеб* сука суки суку сукой сучк* сучар* мудак* мудил* мудозв* гандон* гондон* пидор* пидар* пидр*
педик* педрил* педераст* залуп* шлюх* шалав* хер хера херня* херню херн* херов нахер похер охере* *жоп* говн* дерьм* ублюд* мраз*
дебил* сволоч* чмо чмошн* лошар* урод уроды уродина* придур* кретин* гнида* падла
сикиш* сиким сиктир* гәһбә* гөтвер* ограш* амчыг* әҹлаф*
"""

INSULT_PHRASES = """
amına qoy*
amına qo*
amına koy*
amina qoy*
amina koy*
amını qo*
ananın amı*
ağzına sıç*
ağzını sik*
bic oğlu
bicin oğlu
it oğlu
köpək oğlu
köpəy oğlu
eşşək oğlu
heyvan oğlu
oğraş oğlu
pox ye*
poxunu ye*
geri zəkalı*
rədd ol
def ol
cəhənnəm ol*
you idiot
you moron
my dick
your dick
my cock
son of a bitch
ты идиот*
ты дур*
иди на х
иди в ж
"""

# ── Milli, dini və cinsi nifrət ─────────────────────────────────────────
HATE_LATIN = """
nigger* nigga* faggot* fag fags tranny* wetback* kikes dıqa* =dığa =dığalar* çuşka* cuhud* gavur* kafirsən* qaraçısan*
"""
HATE_CYRILLIC = """
чурк* хач хачи жид жиды жидов жидовск* жидяр* хохлы хохляцк* кацап* москал* ниггер* черножоп* армяшк* айзер* азеры чучмек* нигер
"""
HATE_PHRASES = """
*lərə ölüm
*lara ölüm
*lər ölsün
*lar ölsün
*lere ölüm
death to
white power
heil hitler
sieg heil
смерть *ам
смерть *ям
gas the
"""
#: Nifrət və ədəbsizlik işarələri (Hindistan mədəniyyətindəki svastika da burada istisna deyil).
HATE_SIGNS = "卐卍"
INSULT_SIGNS = "🖕"

# ── Zorakılıq çağırışı və hədə ──────────────────────────────────────────
VIOLENCE_LATIN = """
öldürəcəm* öldürəcəyəm* öldürərəm* öldüreceğim* öldürürüm* partladacam* partladacağam* partladaram* gəbərdəcəm* geberteceğim*
bıçaqlayacam* bıçaqlayacağam* bıçaqlayaram* bıçaqlayın* kys
"""
VIOLENCE_CYRILLIC = "взорву* зарежу* зарежем* сдохни* сдохните*"
VIOLENCE_PHRASES = """
səni öldür*
sizi öldür*
onu öldürün
onları öldür*
hamını öldür*
hamınızı öldür*
özünü öldür
özünü as
başını kəsəcə*
başını kəsərə*
başınızı kəs*
vurub öldür*
bomba qoy*
universiteti yandır*
binanı yandır*
universiteti partlat*
seni öldür*
kendini öldür
kill you
kill him
kill her
kill them
kill all
kill yourself
go die
shoot you
bomb the
rape you
rape her
убью тебя
тебя убью
убью всех
вас убью
убей себя
убей их
убейте их
убить вас
"""

# ── Özünə zərər: danlaq yox, kömək mətni göstərilir ─────────────────────
CARE_LATIN = "suicidal"
CARE_CYRILLIC = ""
CARE_PHRASES = """
özümü öldür*
özümə qəsd*
canıma qəsd*
intihar et*
intihar ed*
yaşamaq istəmirəm*
yaşamaq istəmirem*
ölmək istəyirəm*
ölmək istiyirəm*
həyatıma son*
özümü asacam*
özümü asacağam*
özümü asmaq*
damarımı kəs*
kendimi öldür*
ölmek istiyorum*
yaşamak istemiyorum*
kill myself
killing myself
want to die
wanna die
end my life
commit suicide
хочу умереть
хочу сдохнуть
убить себя
убью себя
покончу с собой
покончить с собой
не хочу жить
"""

# ── Adi sözlər: yuxarıdakı nümunəyə oxşayır, amma təhqir deyil ──────────
ALLOWED = """
sikkə* sikl* sikayət* sikayet* sikandar* sikəndər* sikorsk* sikest* sikəst* sikh* sikar* siklon* sikx* sikom*
götür* göteb* götting* götz*
fagot* retardant* debilit* ibnəl* gandolf*
shitake* shiitake* bastardo
педикюр* уродил* жидк* херсон* херувим* ебонит*
fukus* assess* book* boom* siksika* sikkim* pushtu* puştu* пид пидрег* пидконт* pidreq* pidreg*
"""

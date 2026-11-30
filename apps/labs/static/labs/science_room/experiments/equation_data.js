// Kimya · Reaksiya konstruktoru — reaksiyalar bazası, hazır nümayişlər və reagent palitrası.
// Hər yazı: eq (əmsalsız tənlik — əmsalları kit.chem.balance tapır), t (növ), dH (kJ, tarazlanmış
// tənlik üçün, 298 K; null — etibarlı qiymət verilmir, s — yalnız işarə), müşahidə məlumatı
// (flame — alovun rəngi, smoke, sparks, glow, boom — partlayış gücü 0…3, light, foam, T — alovun/ərintinin
// temperaturu °C, dur — müddət s), show/setup — səhnə, cat — oxun üstündəki şərt, keys — başqa yazılış
// (katalizatorla), note — müşahidə, safe — təhlükəsizlik qeydi. selfCheck() bütün bazanı tarazlayıb yoxlayır.
const Y = "#ffc61a", BL = "#5b8cff", W = "#ffffff", OR = "#ff9a2e", LI = "#b58cf2";
const DEMO = "Yalnız müəllim nümayişi: qoruyucu eynək və şüşə arxasında, az miqdarda.";
const HOOD = "Zəhərli qaz ayrılır — yalnız sorucu şkafda aparılır.";
const ACID = "Turşu və qələvi ilə işləyərkən qoruyucu eynək və əlcək taxın.";

export const TYPES = {
    comb: "birləşmə", decomp: "parçalanma", sub: "əvəzetmə", exch: "mübadilə", neut: "neytrallaşma", burn: "yanma",
    redox: "oksidləşmə-reduksiya", none: "reaksiya getmir", flame: "alov sınağı",
};

export const REACTIONS = [
    // ── möhtəşəm nümayişlər ────────────────────────────────────────────────
    {eq: "Na + H2O -> NaOH + H2", t: "sub", dH: -368, show: "alkali", flame: Y, boom: 0.7, dur: 9, note: "Natrium əriyib parlaq kürəcik olur, suyun üzündə fışıltı ilə qaçır; fenolftalein moruğu rəngə boyanır (qələvi əmələ gəlir)", safe: "Yalnız müəllim nümayişi: noxud boyda parça, qoruyucu şüşə arxasında. İri parça partlayır."},
    {eq: "K + H2O -> KOH + H2", t: "sub", dH: -393, show: "alkali", flame: LI, boom: 1.3, dur: 6, note: "Kalium suya dəyən kimi bənövşəyi alovla alışır və partlayışla qurtarır — natriumdan aktivdir", safe: "Yalnız müəllim nümayişi: düyü boyda parça, qoruyucu şüşə arxasında. Sıçrayan qələvi gözü yandırır."},
    {eq: "Li + H2O -> LiOH + H2", t: "sub", dH: -445, show: "alkali", dur: 12, note: "Litium sakit fışıldayır, ərimir və alışmır — qələvi metallar arasında ən yavaş reaksiya", safe: ACID},
    {eq: "Ca + H2O -> Ca(OH)2 + H2", t: "sub", dH: -431, dur: 8, note: "Kalsium dibə çökür, hidrogen qabarcıqları ayrılır, məhlul ağ bulanır (az həll olan Ca(OH)₂)"},
    {eq: "H2 + O2 -> H2O", t: "comb", dH: -572, show: "balloon", boom: 2.4, flame: OR, T: 2800, dur: 3, note: "«Guruldayan qaz» alovdan güclü partlayışla yanır; yeganə məhsul su buxarıdır", safe: "Yalnız müəllim nümayişi: kiçik şar, uzun çubuqdakı şam, qulaqlıq və eynək. Tamaşaçılar 3 m aralıda."},
    {eq: "Fe2O3 + Al -> Al2O3 + Fe", t: "sub", dH: -852, show: "thermite", cat: "t°", boom: 0.6, T: 2500, dur: 8, light: 2, note: "Termit: gözqamaşdıran qığılcım fəvvarəsi, ərimiş dəmir qabın dibindən quma axır (≈ 2500 °C)", safe: "Yalnız müəllim nümayişi: açıq havada və ya sorucu şkafda, qum üzərində, 4 m məsafədən. Su ilə söndürmək olmaz."},
    {eq: "Mg + O2 -> MgO", t: "comb", dH: -1203, show: "mgburn", flame: W, light: 3, smoke: "#ffffff", T: 3100, dur: 5, note: "Maqnezium gözqamaşdıran ağ alovla yanır, ağ toz (MgO) qalır", safe: "Alova birbaşa baxmayın — parlaq işıq gözə zərərlidir. Maşa ilə tutulur."},
    {eq: "H2O2 -> H2O + O2", keys: ["H2O2 + KI"], t: "decomp", dH: -196, show: "elephant", cat: "KI", foam: 1, dur: 7, note: "«Fil diş pastası»: katalizator peroksidi sürətlə parçalayır, oksigen sabunlu məhlulu isti köpük sütunu kimi qabdan atır", safe: "30 %-li peroksid dərini yandırır — əlcək və eynək; köpük istidir."},
    {eq: "H2O2 -> H2O + O2", keys: ["H2O2 + MnO2", "H2O2"], t: "decomp", dH: -196, cat: "MnO₂", dur: 7, note: "Manqan(IV) oksid katalizatordur: peroksid şiddətlə «qaynayır», közərən çöp oksigendə alışır"},
    {eq: "(NH4)2Cr2O7 -> Cr2O3 + N2 + H2O", t: "decomp", dH: -300, show: "volcano", cat: "t°", flame: OR, sparks: 1, dur: 8, T: 800, note: "«Vulkan»: narıncı kristallar qığılcım saçaraq yanır, yerində həcmi qat-qat böyük tünd-yaşıl «kül» (Cr₂O₃) qalır", safe: "Xrom(VI) birləşmələri zəhərlidir — yalnız müəllim nümayişi, sorucu şkafda."},
    {eq: "C12H22O11 -> C + H2O", keys: ["C12H22O11 + H2SO4"], t: "decomp", dH: null, s: -1, show: "snake", cat: "H₂SO₄ (qatı)", T: 140, dur: 10, note: "Qatı sulfat turşusu şəkərdən suyu alır: şəkər saralır, qaralır və qabdan qara məsaməli kömür «ilanı» qalxır; buxar çıxır", safe: "Qatı sulfat turşusu ağır yanıq verir, kükürd qazı ayrılır — yalnız müəllim nümayişi, sorucu şkafda."},
    {eq: "CH4 + O2 -> CO2 + H2O", t: "burn", dH: -890, show: "bubbles", flame: BL, T: 1950, dur: 8, note: "Metanla doldurulmuş sabun köpükləri yüngüldür — yuxarı qalxır və alovda od kürəsi kimi yanır", safe: "Yalnız müəllim nümayişi: qaz balonu alovdan uzaq, saçlar yığılı, köpük əldə yandırılmır."},
    {eq: "Pb(NO3)2 + KI -> PbI2 + KNO3", t: "exch", dH: -63, glitter: "#f5c518", dur: 7, note: "«Qızıl yağışı»: məhlulda parıldayan qızılı-sarı PbI₂ kristalları yağış kimi çökür", safe: "Qurğuşun duzları zəhərlidir — əlcək, sonra əllər yuyulur."},
    {eq: "Cu + AgNO3 -> Cu(NO3)2 + Ag", t: "sub", dH: -146, tree: "#e9edf2", dur: 10, note: "Mis məftilin üstündə gümüş kristalları «ağac» kimi böyüyür, məhlul mavi rəngə boyanır (Cu²⁺)", safe: "Gümüş nitrat dəridə qara ləkə qoyur — əlcək taxın."},
    {eq: "Ca(OH)2 + CO2 -> CaCO3 + H2O", t: "exch", dH: -96, dur: 7, note: "Şəffaf əhəng suyu karbon qazından süd kimi bulanır — CO₂-nin tanınma reaksiyası"},
    {eq: "H2 + Cl2 -> HCl", t: "comb", dH: -185, setup: "jar", cat: "hν", boom: 1.3, flame: "#eaffc0", smoke: "#f4f6f4", dur: 3, note: "Qarışıq parlaq işıqdan (hν) partlayışla reaksiyaya girir; ağ duman — hidrogen-xlorid", safe: "Yalnız müəllim nümayişi: xlor zəhərlidir, qarışıq işıqdan partlayır — sorucu şkaf, qoruyucu ekran."},
    {eq: "NH3 + HCl -> NH4Cl", t: "comb", dH: -176, setup: "jar", smoke: "#ffffff", dur: 6, note: "İki rəngsiz qaz görüşən yerdə qatı ağ «tüstü» — ammonium xlorid kristalları yaranır", safe: HOOD},
    {eq: "KMnO4 + HCl -> KCl + MnCl2 + Cl2 + H2O", t: "redox", dH: null, setup: "flask", liq: ["#8a1fa8", "#f1e3ea"], dur: 8, note: "Bənövşəyi məhlul rəngsizləşir, sarı-yaşıl xlor qazı ayrılır (Mn⁺⁷ → Mn⁺², Cl⁻ → Cl₂⁰)", safe: HOOD},
    {eq: "Cu + HNO3 -> Cu(NO3)2 + NO2 + H2O", t: "redox", dH: null, s: -1, setup: "flask", cat: "qatı", dur: 8, note: "Qatı turşuda mis həll olur: qonur «tülkü quyruğu» (NO₂) qalxır, məhlul yaşıl-mavi olur. Duru turşu ilə NO ayrılır", safe: HOOD},
    {eq: "Cu + H2SO4 -> CuSO4 + SO2 + H2O", t: "redox", dH: null, setup: "flask", cat: "qatı, t°", dur: 8, note: "Mis yalnız qatı sulfat turşusu ilə qızdırıldıqda reaksiyaya girir (SO₂ ayrılır, məhlul mavi olur); duru turşu ilə reaksiya GETMİR", safe: HOOD},
    {eq: "Fe + S -> FeS", t: "comb", dH: -100, setup: "dish", cat: "t°", glow: 1, T: 950, dur: 7, note: "Qarışıq bir ucdan qızdırılır — közərmə dalğası özü bütün kütlədən keçir; qara FeS maqnitə çəkilmir"},
    {eq: "Al + I2 -> AlI3", t: "comb", dH: null, s: -1, setup: "dish", cat: "H₂O", flame: "#c98cff", smoke: "#7d3bb5", dur: 7, note: "Bir damcı su reaksiyanı başladır: bənövşəyi yod buxarı buludu və alov", safe: HOOD},
    {eq: "Zn + S -> ZnS", t: "comb", dH: -206, setup: "dish", cat: "t°", flame: "#c9ffd0", boom: 0.5, light: 2, smoke: "#f1f1e6", T: 1500, dur: 4, note: "Toz qarışığı parlaq yaşılımtıl-ağ alovla birdən alışır, ağ ZnS tüstüsü qalxır", safe: DEMO},
    {eq: "Fe + O2 -> Fe3O4", t: "comb", dH: -1118, setup: "jar", sparks: 2, glow: 1, T: 1500, dur: 7, note: "Közərmiş polad məftil oksigendə ulduz kimi qığılcım saçaraq yanır; qara dəmir yanığı damcıları düşür", safe: "Bankanın dibinə qum və ya su tökülür — közərmiş damcılar şüşəni çatladır."},
    {eq: "Mg + CO2 -> MgO + C", t: "sub", dH: -810, setup: "jar", flame: W, light: 2, smoke: "#f4f4f4", T: 2500, dur: 6, note: "Yanan maqnezium karbon qazında da sönmür: ağ MgO və qara his (karbon) əmələ gəlir", safe: "Maqnezium yanğını CO₂ və su ilə söndürülmür — qumla örtülür."},
    {eq: "Na + Cl2 -> NaCl", t: "comb", dH: -822, setup: "jar", flame: Y, smoke: "#ffffff", T: 900, dur: 6, note: "Ərimiş natrium xlorda parlaq sarı alovla yanır, bankanı ağ duz tüstüsü — xörək duzu doldurur", safe: HOOD},
    {eq: "Fe + Cl2 -> FeCl3", t: "comb", dH: -799, setup: "jar", glow: 1, smoke: "#8a4a22", T: 700, dur: 6, note: "Közərmiş dəmir xlorda yanır, qonur FeCl₃ tüstüsü qalxır", safe: HOOD},
    {eq: "P + O2 -> P2O5", t: "comb", dH: -2984, setup: "jar", flame: "#fff3c4", light: 1, smoke: "#ffffff", T: 1300, dur: 6, note: "Fosfor parlaq alovla yanır, bankanı qatı ağ tüstü (P₂O₅) doldurur", safe: HOOD},
    {eq: "S + O2 -> SO2", t: "comb", dH: -297, setup: "jar", flame: "#4f6dff", T: 1100, dur: 6, note: "Kükürd oksigendə parlaq göy-bənövşəyi alovla yanır; kəskin iyli SO₂ əmələ gəlir", safe: HOOD},
    {eq: "C + O2 -> CO2", t: "comb", dH: -394, setup: "jar", glow: 1, sparks: 1, T: 1100, dur: 6, note: "Közərmiş kömür oksigendə alovsuz, parlaq közərərək yanır"},
    {eq: "Al + O2 -> Al2O3", t: "comb", dH: -3351, setup: "jar", flame: W, sparks: 2, light: 1, T: 2500, dur: 5, note: "Alüminium tozu alovda parlaq ağ qığılcımlarla yanır"},
    {eq: "Cu + O2 -> CuO", t: "comb", dH: -315, setup: "dish", cat: "t°", dur: 7, note: "Qızdırılan qırmızı mis lövhənin üzü qaralır — mis(II) oksid təbəqəsi"},
    {eq: "Na + O2 -> Na2O2", t: "comb", dH: -511, setup: "jar", flame: Y, smoke: "#f4efc9", T: 900, dur: 6, note: "Natrium oksigendə sarı alovla yanır; əsas məhsul oksid yox, natrium-peroksiddir (Na₂O₂)", safe: DEMO},
    {eq: "K + O2 -> KO2", t: "comb", dH: -285, setup: "jar", flame: LI, smoke: "#f0e08a", T: 800, dur: 6, note: "Kalium bənövşəyi alovla yanır və sarı superoksid (KO₂) verir", safe: DEMO},
    {eq: "N2 + O2 -> NO", t: "comb", dH: 181, setup: "jar", cat: "3000 °C", sparks: 1, dur: 6, note: "Azot yalnız elektrik qövsündə (ildırımda) oksigenlə birləşir — endotermik reaksiya"},
    {eq: "N2 + H2 -> NH3", t: "comb", dH: -92, rev: true, setup: "jar", cat: "Fe, t°, p", dur: 6, note: "Ammonyakın sintezi (Haber prosesi): dönər reaksiya, dəmir katalizatoru, 450 °C, yüksək təzyiq"},
    {eq: "SO2 + O2 -> SO3", t: "comb", dH: -198, rev: true, setup: "jar", cat: "V₂O₅, t°", dur: 6, note: "Sulfat turşusu istehsalının əsas mərhələsi (kontakt üsulu)"},
    {eq: "NO + O2 -> NO2", t: "comb", dH: -114, setup: "jar", smoke: "#a8571d", dur: 6, note: "Rəngsiz NO havaya çıxan kimi qonur NO₂-yə çevrilir", safe: HOOD},
    {eq: "CO + O2 -> CO2", t: "comb", dH: -566, setup: "jet", flame: "#5d7bff", T: 2100, dur: 6, note: "Dəm qazı göy alovla yanır", safe: HOOD},
    // ── yanma ───────────────────────────────────────────────────────────────
    {eq: "C2H5OH + O2 -> CO2 + H2O", t: "burn", dH: -1367, setup: "dish", flame: "#6b8cff", T: 1900, dur: 7, note: "Spirt demək olar ki görünməyən göyümtül alovla, hissiz yanır"},
    {eq: "C3H8 + O2 -> CO2 + H2O", t: "burn", dH: -2220, setup: "jet", flame: BL, T: 1980, dur: 6, note: "Propan (balon qazı) göy alovla yanır; soyuq şüşədə su damcıları yığılır"},
    {eq: "C4H10 + O2 -> CO2 + H2O", t: "burn", dH: -5754, setup: "jet", flame: BL, T: 1970, dur: 6, note: "Butan (alışqan qazı) göy-sarı alovla yanır"},
    {eq: "C2H2 + O2 -> CO2 + H2O", t: "burn", dH: -2600, setup: "jet", flame: "#fff2c2", light: 1, smoke: "#2a2a2a", T: 3100, dur: 6, note: "Asetilen çox isti, parlaq alovla yanır (qaynaq alovu ≈ 3100 °C); havada hisli olur"},
    {eq: "C6H12O6 + O2 -> CO2 + H2O", t: "burn", dH: -2803, setup: "dish", cat: "t°", flame: OR, smoke: "#3a3a3a", T: 900, dur: 7, note: "Qlükoza yanır; canlı hüceyrədə eyni reaksiya pilləli gedir (tənəffüs) və eyni qədər enerji verir"},
    {eq: "H2S + O2 -> SO2 + H2O", t: "burn", dH: -1124, setup: "jet", flame: "#6a7dff", T: 1500, dur: 6, note: "Hidrogen-sulfid göy alovla yanır, kükürd qazı əmələ gəlir", safe: HOOD},
    {eq: "NH3 + O2 -> N2 + H2O", t: "burn", dH: -1531, setup: "jet", flame: "#e8e36a", T: 1500, dur: 6, note: "Ammonyak təmiz oksigendə sarımtıl-yaşıl alovla yanır (havada yanmır)", safe: HOOD},
    // ── qaz ayrılır ─────────────────────────────────────────────────────────
    {eq: "Zn + HCl -> ZnCl2 + H2", t: "sub", dH: -154, setup: "flask", dur: 8, note: "Sink dənəcikləri qabarcıqlarla örtülür və tədricən həll olur; hidrogen «pop» səsi ilə yanır", safe: ACID},
    {eq: "Mg + HCl -> MgCl2 + H2", t: "sub", dH: -467, setup: "flask", dur: 5, note: "Maqnezium lenti şiddətli fışıltı ilə bir neçə saniyəyə həll olur, qab hiss olunacaq qədər qızır", safe: ACID},
    {eq: "Fe + HCl -> FeCl2 + H2", t: "sub", dH: -89, setup: "flask", dur: 10, note: "Dəmir yavaş həll olur, məhlul açıq-yaşıl olur (Fe²⁺)", safe: ACID},
    {eq: "Al + HCl -> AlCl3 + H2", t: "sub", dH: -1062, setup: "flask", dur: 7, note: "Əvvəlcə oksid təbəqəsi həll olur, sonra reaksiya birdən sürətlənir və məhlul qaynayacaq qədər qızır", safe: ACID},
    {eq: "Zn + H2SO4 -> ZnSO4 + H2", t: "sub", dH: -154, setup: "flask", dur: 8, note: "Laboratoriyada hidrogen almağın klassik üsulu (Kipp aparatı)", safe: ACID},
    {eq: "CaCO3 + HCl -> CaCl2 + H2O + CO2", t: "exch", dH: -15, setup: "flask", dur: 7, note: "Mərmər «qaynayır»: CO₂ qabarcıqları; yanan çöp qabın ağzında sönür", safe: ACID},
    {eq: "Na2CO3 + HCl -> NaCl + H2O + CO2", t: "exch", dH: -2, dur: 5, note: "Şiddətli köpüklənmə — karbonatların tanınma reaksiyası", safe: ACID},
    {eq: "NaHCO3 + HCl -> NaCl + H2O + CO2", t: "exch", dH: 13, dur: 5, note: "Köpüklənir və qab bir az soyuyur (endotermik)", safe: ACID},
    {eq: "NaHCO3 + CH3COOH -> CH3COONa + H2O + CO2", t: "exch", dH: 13, foam: 0.5, dur: 6, note: "Soda + sirkə: köpük qabdan daşır, qab soyuyur — mətbəx kimyası"},
    {eq: "NH4Cl + NaOH -> NaCl + NH3 + H2O", t: "exch", dH: null, cat: "t°", dur: 7, note: "Kəskin iyli ammonyak ayrılır — yaş lakmus kağızı göyərir (ammonium ionunun tanınması)", safe: HOOD},
    {eq: "FeS + HCl -> FeCl2 + H2S", t: "exch", dH: -10, setup: "flask", dur: 7, note: "Lax yumurta iyli hidrogen-sulfid qazı ayrılır", safe: HOOD},
    {eq: "CaC2 + H2O -> Ca(OH)2 + C2H2", t: "exch", dH: -126, setup: "flask", dur: 7, note: "Karbid suda fışıldayır — asetilen qazı ayrılır (köhnə karbid lampaları)", safe: "Asetilen hava ilə partlayıcı qarışıq verir — alovdan uzaq."},
    {eq: "Na2S2O3 + HCl -> NaCl + S + SO2 + H2O", t: "redox", dH: null, dur: 9, note: "Şəffaf məhlul tədricən sarımtıl bulanır — kolloid kükürd; qabın altındakı xaç işarəsi «itir»", safe: HOOD},
    // ── çöküntü və rəng ─────────────────────────────────────────────────────
    {eq: "AgNO3 + NaCl -> AgCl + NaNO3", t: "exch", dH: -65, dur: 6, note: "Dərhal ağ kəsmikvari çöküntü — xlorid ionunun tanınma reaksiyası; işıqda çöküntü tündləşir", safe: "Gümüş nitrat dəridə qara ləkə qoyur — əlcək taxın."},
    {eq: "BaCl2 + Na2SO4 -> BaSO4 + NaCl", t: "exch", dH: -26, dur: 6, note: "Ağ, turşularda həll olmayan çöküntü — sulfat ionunun tanınma reaksiyası", safe: "Həll olan barium duzları zəhərlidir."},
    {eq: "BaCl2 + H2SO4 -> BaSO4 + HCl", t: "exch", dH: -26, dur: 6, note: "Ağ BaSO₄ çöküntüsü — sulfat turşusunun tanınması", safe: ACID},
    {eq: "CuSO4 + NaOH -> Cu(OH)2 + Na2SO4", t: "exch", dH: -55, dur: 6, note: "Mavi həlməşik çöküntü — mis(II) hidroksid", safe: ACID},
    {eq: "FeCl3 + NaOH -> Fe(OH)3 + NaCl", t: "exch", dH: -85, dur: 6, note: "Qonur (pas rəngli) çöküntü — dəmir(III) ionunun tanınması", safe: ACID},
    {eq: "FeSO4 + NaOH -> Fe(OH)2 + Na2SO4", t: "exch", dH: -20, dur: 6, note: "Bozumtul-yaşıl çöküntü; havada tədricən qonurlaşır (Fe(OH)₃-ə oksidləşir)", safe: ACID},
    {eq: "AlCl3 + NaOH -> Al(OH)3 + NaCl", t: "exch", dH: -55, dur: 6, note: "Ağ həlməşik çöküntü; qələvinin artığında yenidən həll olur (amfoterlik)", safe: ACID},
    {eq: "CaCl2 + Na2CO3 -> CaCO3 + NaCl", t: "exch", dH: 13, dur: 6, note: "Ağ çöküntü — təbaşirin, mərmərin tərkibi"},
    {eq: "AgNO3 + KI -> AgI + KNO3", t: "exch", dH: -112, dur: 6, note: "Sarı çöküntü — yodid ionunun tanınması"},
    {eq: "Pb(NO3)2 + Na2S -> PbS + NaNO3", t: "exch", dH: -132, dur: 6, note: "Qara çöküntü — qurğuşun(II) sulfid", safe: "Qurğuşun duzları zəhərlidir — əlcək, sonra əllər yuyulur."},
    {eq: "K2CrO4 + AgNO3 -> Ag2CrO4 + KNO3", t: "exch", dH: -62, dur: 6, note: "Sarı məhluldan kərpici-qırmızı çöküntü düşür", safe: "Xromatlar zəhərlidir — əlcək taxın."},
    {eq: "FeCl3 + KSCN -> Fe(SCN)3 + KCl", t: "exch", dH: null, liq: ["#e8c36a", "#a1121a"], dur: 5, note: "Məhlul dərhal qan-qırmızı olur — Fe³⁺ ionunun ən həssas tanınma reaksiyası («süni qan»)"},
    // ── neytrallaşma ────────────────────────────────────────────────────────
    {eq: "NaOH + HCl -> NaCl + H2O", t: "neut", dH: -56, ind: true, dur: 5, note: "Fenolftaleinli moruğu qələvi məhlulu turşudan rəngsizləşir; qab isinir. Əslində: H⁺ + OH⁻ → H₂O", safe: ACID},
    {eq: "NaOH + H2SO4 -> Na2SO4 + H2O", t: "neut", dH: -112, ind: true, dur: 5, note: "Moruğu rəng itir, məhlul isinir; 1 mol turşuya 2 mol qələvi sərf olunur", safe: ACID},
    {eq: "KOH + HNO3 -> KNO3 + H2O", t: "neut", dH: -56, ind: true, dur: 5, note: "Hər mol su üçün eyni istilik (≈ 56 kJ) — bütün güclü turşu və qələvilər üçün", safe: ACID},
    {eq: "Ca(OH)2 + HCl -> CaCl2 + H2O", t: "neut", dH: -112, ind: true, dur: 5, note: "Əhəng suyu turşu ilə neytrallaşır, indikatorun rəngi itir", safe: ACID},
    {eq: "Cu(OH)2 + H2SO4 -> CuSO4 + H2O", t: "neut", dH: -57, dur: 7, note: "Mavi çöküntü turşuda həll olur — şəffaf mavi məhlul (həll olmayan əsaslar da turşu ilə neytrallaşır)", safe: ACID},
    {eq: "Ba(OH)2 + H2SO4 -> BaSO4 + H2O", t: "neut", dH: -138, dur: 6, note: "Neytrallaşma ilə birlikdə ağ BaSO₄ çöküntüsü düşür; məhlul cərəyanı keçirməz olur", safe: ACID},
    {eq: "CH3COOH + NaOH -> CH3COONa + H2O", t: "neut", dH: -55, ind: true, dur: 5, note: "Zəif turşu da qələvi ilə neytrallaşır; moruğu rəng itir"},
    // ── əvəzetmə ────────────────────────────────────────────────────────────
    {eq: "Fe + CuSO4 -> FeSO4 + Cu", t: "sub", dH: -154, tree: "#b8693a", dur: 9, note: "Dəmir mismarın üstü qırmızı mislə örtülür, mavi məhlul açıq-yaşıla çevrilir"},
    {eq: "Zn + CuSO4 -> ZnSO4 + Cu", t: "sub", dH: -219, tree: "#b8693a", dur: 8, note: "Sinkin üstünə yumşaq qırmızı-qonur mis çökür, mavi rəng itir"},
    {eq: "KI + Cl2 -> KCl + I2", t: "sub", dH: -224, liq: [null, "#8a5a2b"], dur: 6, note: "Rəngsiz məhlul qonur olur — sərbəst yod ayrılır (nişasta göyərir)", safe: HOOD},
    {eq: "KBr + Cl2 -> KCl + Br2", t: "sub", dH: -91, liq: [null, "#e0962e"], dur: 6, note: "Məhlul sarı-narıncı olur — sərbəst brom", safe: HOOD},
    // ── oksidlər ────────────────────────────────────────────────────────────
    {eq: "CaO + H2O -> Ca(OH)2", t: "comb", dH: -65, dur: 6, steam: 1, note: "Əhəngin söndürülməsi: parçalar fışıldayıb dağılır, su qaynayacaq qədər qızır", safe: "Sönməmiş əhəng gözə düşərsə ağır yanıq verir — eynək."},
    {eq: "CO2 + H2O -> H2CO3", t: "comb", dH: -20, rev: true, dur: 6, note: "Karbon qazı suda az həll olur və zəif, davamsız karbonat turşusu verir (qazlı su)"},
    {eq: "NH3 + H2O -> NH4OH", t: "comb", dH: -34, rev: true, dur: 6, note: "Ammonyak suda çox yaxşı həll olur («fəvvarə» təcrübəsi); məhlul zəif əsasdır — fenolftalein moruğu olur", safe: HOOD},
    {eq: "SO3 + H2O -> H2SO4", t: "comb", dH: -132, steam: 1, dur: 6, note: "Şiddətli ekzotermik reaksiya — sulfat turşusunun alınması", safe: ACID},
    {eq: "P2O5 + H2O -> H3PO4", t: "comb", dH: -227, steam: 1, dur: 6, note: "Ağ toz fışıltı ilə suda həll olur — fosfat turşusu", safe: ACID},
    {eq: "Na2O + H2O -> NaOH", t: "comb", dH: -240, dur: 5, note: "Əsasi oksid suda həll olub qələvi verir (fenolftalein moruğu olur)", safe: ACID},
    {eq: "CuO + H2SO4 -> CuSO4 + H2O", t: "exch", dH: -64, cat: "t°", dur: 7, note: "Qara toz isti turşuda həll olur, məhlul mavi olur", safe: ACID},
    {eq: "Fe2O3 + HCl -> FeCl3 + H2O", t: "exch", dH: -130, dur: 8, note: "Pas turşuda həll olur, məhlul sarı-qəhvəyi olur — pasın təmizlənməsi", safe: ACID},
    {eq: "CuO + H2 -> Cu + H2O", t: "sub", dH: -129, setup: "tube", cat: "t°", dur: 8, note: "Qara toz hidrogen axınında qızdırıldıqda qırmızı misə çevrilir, borunun soyuq yerində su damcıları yığılır", safe: "Hidrogen əvvəlcə havanı borudan sıxışdırmalıdır — əks halda qarışıq partlayır."},
    {eq: "Fe2O3 + CO -> Fe + CO2", t: "redox", dH: -25, setup: "tube", cat: "t°", dur: 8, note: "Domna prosesi: dəm qazı dəmiri filizdən reduksiya edir", safe: HOOD},
    {eq: "CuO + C -> Cu + CO2", t: "sub", dH: -79, setup: "tube", cat: "t°", dur: 8, note: "Qara qarışıq qızdırıldıqda qırmızı mis dənəcikləri görünür, CO₂ əhəng suyunu bulandırır"},
    // ── parçalanma ──────────────────────────────────────────────────────────
    {eq: "CaCO3 -> CaO + CO2", t: "decomp", dH: 178, cat: "900 °C", dur: 8, note: "Əhəngdaşının yandırılması: sönməmiş əhəng və karbon qazı (endotermik)"},
    {eq: "NaHCO3 -> Na2CO3 + H2O + CO2", t: "decomp", dH: 135, cat: "t°", dur: 8, note: "Çay sodası qızdırıldıqda CO₂ və su buxarı ayrılır — xəmiri qabardan budur"},
    {eq: "Cu(OH)2 -> CuO + H2O", t: "decomp", dH: null, s: 1, cat: "t°", dur: 7, note: "Mavi çöküntü qızdırıldıqda qaralır (CuO), su buxarı ayrılır"},
    {eq: "H2O -> H2 + O2", t: "decomp", dH: 572, setup: "flask", cat: "elektrik cərəyanı", dur: 8, note: "Suyun elektrolizi: hidrogenin həcmi oksigendən düz 2 dəfə çoxdur (2 : 1)"},
    {eq: "HgO -> Hg + O2", t: "decomp", dH: 182, cat: "t°", dur: 8, note: "Lavuazye təcrübəsi: narıncı toz parçalanır, sınaq şüşəsinin divarında civə damcıları, közərən çöp alışır", safe: "Civə buxarı çox zəhərlidir — məktəbdə aparılmır, yalnız video/simulyasiya."},
    {eq: "NH4Cl -> NH3 + HCl", t: "decomp", dH: 176, cat: "t°", smoke: "#ffffff", dur: 8, note: "Naşatır «sublimasiya edir»: qızdırıldıqda parçalanır, borunun soyuq yerində yenidən ağ duz kimi birləşir", safe: HOOD},
    {eq: "KClO3 -> KCl + O2", t: "decomp", dH: -78, cat: "MnO₂, t°", dur: 8, note: "Bertole duzu oksigen verir: közərən çöp sınaq şüşəsinin ağzında parlaq alışır", safe: "Bertole duzu yanar maddələrlə partlayır — təmiz qab, az miqdar."},
    {eq: "KMnO4 -> K2MnO4 + MnO2 + O2", t: "decomp", dH: null, cat: "t°", dur: 8, note: "Bənövşəyi kristallar çırtıldayaraq qaralır; oksigen ayrılır — közərən çöp alışır"},
    {eq: "Cu2(OH)2CO3 -> CuO + H2O + CO2", t: "decomp", dH: null, s: 1, cat: "t°", dur: 8, note: "Yaşıl malaxit qaralır (CuO), divarda su damcıları, CO₂ əhəng suyunu bulandırır"},
    {eq: "Cu(NO3)2 -> CuO + NO2 + O2", t: "decomp", dH: null, s: 1, cat: "t°", dur: 8, note: "Mavi kristallar qaralır, qonur NO₂ qazı və oksigen ayrılır", safe: HOOD},
    {eq: "KNO3 -> KNO2 + O2", t: "decomp", dH: 250, cat: "t°", dur: 8, note: "Ərimiş şora oksigen verir — atılan kömür parçası onun üzərində «rəqs edərək» yanır"},
    {eq: "C6H12O6 -> C2H5OH + CO2", t: "decomp", dH: -69, setup: "flask", cat: "maya", dur: 9, note: "Spirt qıcqırması: maya fermentləri qlükozanı etanola və CO₂-yə parçalayır (xəmir, şərab)"},
    // ── digər ───────────────────────────────────────────────────────────────
    {eq: "Ba(OH)2 + NH4Cl -> BaCl2 + NH3 + H2O", t: "exch", dH: null, s: 1, dur: 7, cold: 1, note: "Güclü endotermik reaksiya: iki bərk maddə qarışdırılır, kolba −20 °C-yə qədər soyuyur və yaş taxtaya donub yapışır", safe: HOOD},
    {eq: "Cl2 + NaOH -> NaCl + NaClO + H2O", t: "redox", dH: -100, dur: 6, note: "Xlor soyuq qələvidə həll olur — ağardıcı («Javel suyu») alınır; sarı-yaşıl rəng itir", safe: HOOD},
    {eq: "NO2 + H2O -> HNO3 + NO", t: "redox", dH: -137, dur: 6, note: "Qonur qaz suda həll olub nitrat turşusu verir — turşu yağışlarının bir səbəbi", safe: HOOD},
    {eq: "CO2 + H2O -> C6H12O6 + O2", t: "redox", dH: 2803, setup: "jar", cat: "işıq, xlorofil", dur: 7, note: "Fotosintez: bitki işıq enerjisi hesabına qlükoza sintez edir və oksigen ayırır (endotermik)"},
];

// Hazır nümayişlər: bir kliklə.
export const PRESETS = [
    {group: "Möhtəşəm", items: ["Na + H2O", "K + H2O", "H2 + O2", "Fe2O3 + Al", "Mg + O2", "H2O2 + KI", "(NH4)2Cr2O7", "C12H22O11 + H2SO4", "CH4 + O2", "Cu + AgNO3", "Pb(NO3)2 + KI", "Zn + S"]},
    {group: "Qaz ayrılır", items: ["Zn + HCl", "CaCO3 + HCl", "NaHCO3 + CH3COOH", "KMnO4 + HCl", "Cu + HNO3", "H2O2 + MnO2", "NH4Cl + NaOH"]},
    {group: "Çöküntü və rəng", items: ["AgNO3 + NaCl", "BaCl2 + Na2SO4", "CuSO4 + NaOH", "FeCl3 + NaOH", "Ca(OH)2 + CO2", "FeCl3 + KSCN", "Fe + CuSO4"]},
    {group: "Yanma", items: ["C2H5OH + O2", "C3H8 + O2", "S + O2", "P + O2", "Fe + O2", "C + O2", "Mg + CO2"]},
    {group: "Neytrallaşma", items: ["NaOH + HCl", "KOH + HNO3", "Ca(OH)2 + HCl", "Cu(OH)2 + H2SO4", "Ba(OH)2 + H2SO4"]},
    {group: "Parçalanma", items: ["CaCO3", "KMnO4", "NaHCO3", "H2O", "Cu(OH)2"]},
    {group: "Alov sınağı", items: ["LiCl", "NaCl", "KCl", "CaCl2", "SrCl2", "BaCl2", "CuCl2"]},
    {group: "Getmir — niyə?", items: ["Cu + HCl", "NaCl + KNO3", "Ag + CuSO4", "Na2CO3"]},
];

// Reagent palitrası (toxunmaqla «A + B» qurmaq üçün).
export const PALETTE = [
    "H2O", "HCl", "H2SO4", "HNO3", "CH3COOH", "NaOH", "KOH", "Ca(OH)2", "NH3", "H2O2",
    "Na", "K", "Mg", "Al", "Zn", "Fe", "Cu", "Ag", "S", "C",
    "O2", "H2", "Cl2", "CO2", "CH4", "C2H5OH",
    "NaCl", "KI", "AgNO3", "BaCl2", "Na2SO4", "CuSO4", "FeCl3", "Pb(NO3)2", "Na2CO3", "CaCO3", "NaHCO3", "KMnO4",
    "CuO", "Fe2O3", "CaO", "KNO3",
];

/** Bazanın özünüyoxlaması: hər tənlik oxunmalı və yeganə şəkildə tarazlanmalıdır. → {total, failures} */
export function selfCheck(chem) {
    const failures = [];
    for (const r of REACTIONS) {
        const eq = chem.parseEquation(r.eq);
        if (!eq.ok || !eq.right.length) { failures.push(`${r.eq}: oxunmadı (${eq.error || "məhsul yoxdur"})`); continue; }
        const b = chem.balance(eq.left, eq.right);
        if (!b.ok) { failures.push(`${r.eq}: tarazlanmadı (${b.reason})`); continue; }
        if (!chem.isBalanced(eq.left, eq.right, b.coefs)) failures.push(`${r.eq}: əmsallar səhvdir`);
        if (!TYPES[r.t]) failures.push(`${r.eq}: növ yoxdur`);
        if (r.dH !== null && typeof r.dH !== "number") failures.push(`${r.eq}: ΔH yoxdur`);
        const mL = eq.left.reduce((s, f, i) => s + f.mass * b.coefs[i], 0), mR = eq.right.reduce((s, f, i) => s + f.mass * b.coefs[eq.left.length + i], 0);
        if (Math.abs(mL - mR) > 1e-6) failures.push(`${r.eq}: kütlə balansı pozulub`);
        for (const k of r.keys || []) if (!chem.parseEquation(k).ok) failures.push(`${r.eq}: «${k}» açarı oxunmadı`);
    }
    return {total: REACTIONS.length, failures};
}

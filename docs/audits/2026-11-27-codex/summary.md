# EMSArena üzrə buraxılış qərarı

[Auditdən sonrakı lokal düzəlişlər və təkrar sınaqlar](remediation.md)

**27 noyabr 2026 · Buraxılışı saxlayın.** Jurnalda davamiyyət yanlış dərsə yazıla bilir. Laboratoriya modulunda isə tələbənin yazdığı cavab təhvil zamanı kənarda qala və ya qiymətləndirmədən sonra silinə bilir. Bu nəticələri təcrid olunmuş mühitdə sintetik məlumatla gördük. Məhsul kodu dəyişdirilməyib. Audit edilən budaq `fix/group-drawer-row-buttons-20261125`, commit `cda2acadcdf97bb21edbb5fe65430e49a495b4ef`.

### Buraxılışı bloklayan nəticələr

| ID | Nə baş verdi | Düzəlişin qəbul şərti |
| --- | --- | --- |
| **B-01** | Müəllim eyni saatdakı üç dərsdən laboratoriyanı seçdi. Ekran mühazirəni açdı. Davamiyyət yazılanda bazada yalnız mühazirə dəyişdi. | Seçilmiş növ, slot və alt qrup üzrə düzgün sütun açılmalı, yalnız həmin dərsin qeydi dəyişməlidir. |
| **UI-06** | Tələbə iki cavab yazıb dərhal işi bitirdi. Sistem təhvili qəbul etdi, birinci cəhdə **0/2** cavab bağlandı. Cavablar 832 və 1 204 ms sonra icazə verilməyən ikinci cəhdə qaralama kimi yazıldı. Eyni laboratoriyada avtosaxlamanı gözləyən tələbənin **2/2** cavabı birinci cəhdə bağlandı. | Yekun təhvil cavabları həmin cəhdə birlikdə bağlamalıdır. Hər iki ssenaridə nəticə 2/2 olmalıdır. |
| **B-02, B-03** | Müəllim sual sayını dəyişmədən saxlayanda tələbənin başladığı sual dəyişdi. Başqa sınaqda əvvəldən qiymətləndirilmiş sual silinəndə cavab sayı 1-dən 0-a düşdü, **7/10** yekun bal qaldı. | Başlanmış işdə sual və qaralama, qiymətləndirilmiş işdə isə cavab və balın əsası yenidən açılmalıdır. |
| **REL-01, SEC-01** | Təzə Celery worker-i elan edilmiş 33 işdən 29-nu tanıdı. Növbəyə verilən sınaq məktubunu atdı və xəta loqunda sintetik alıcı və məktub konteksti göründü. | Dörd məktub işi qeydiyyata düşməli, sınaq məktubu çatmalı və xəta loqunda alıcı, məzmun və həssas kontekst görünməməlidir. |

**Əlavə buraxılış şərti.** SEC-04 yüksək prioritetli ehtimaldır. Deaktiv rolun hüquqları bəzi server və fon əməliyyatlarında qüvvədə qala bilər. Kod yolları müəyyən edilib. Buraxılışdan əvvəl rolun normal inzibati qaydada söndürülməsindən sonra kabinet və ixrac üzrə mövcud hüquqların dayandığını reqressiya testi ilə təsdiqləmək lazımdır.

**Tapıntılar.** 24 tapıntıdan 22-si təsdiqlənib, 2-si ehtimaldır. 7 yüksək, 12 orta, 5 aşağı prioritetlidir. Kritik səviyyədə təsdiqlənmiş tapıntı qeydə alınmayıb. Bloklayıcılardan sonra bildiriş itkisi, çoxpəncərəli imtahan monitoru, asılılıq istisnaları və media daxil olmaqla bərpa sınağına üstünlük verilməlidir. [Tapıntılar və qəbul meyarları](findings.md)

### Saxlanması təsdiqlənən akademik məlumatlar

Qrup bölünəndə üç tələbədən ikisinin rəsmi qrupu dəyişdi. Hər üçünün əvvəlki jurnal qeydiyyatı, davamiyyəti, qiyməti, müəllimi və iki seminar saatı qorundu. Fərqli saatlı hədəfə köçürülən sillabus öz saat bölgüsünü aldı, mövzuların sırası və ədəbiyyat məzmunu saxlandı. Yoxlanmış siyahı qaydasında boş səviyyə jurnalı müəllimdən gizləndi, əhatəsi uyğun koordinator onu gördü. [Akademik ssenarilər](evidence/akademik-ssenariler.md) · [DB müqayisələri](evidence/melumat-butovluyu.tsv) · [Laboratoriya təhvilinin vaxtları](evidence/lab-tehvil.tsv)

### Əhatə və ölçmə sərhədləri

- **1 134 HTTP marşrutu** üzrə Chrome və ya sintetik tətbiq sorğusu var. Əsas brauzer cədvəlində 3 113 naviqasiya və 750 fərqli marşrut qeyd edilib. Kabinetin 117 bölməsindən 116-sında gözlənən panel görünüb. Tələbənin birbaşa transkript bölməsi konfiqurasiyada bağlı idi və keçid alternativ paneli göstərdi. [Marşrut, rol və status cədvəli](coverage.md)
- **4 746 şablon idarəsi** inventarlaşdırıldı, 1 177 şablon kompilyasiya edildi. 541 JavaScript testi keçdi. 89 idarə üçün mənbə sətri konkret brauzer hərəkəti ilə əlaqələndirildi. Ayrı sahə inventarında 2 021 elementin 45-i üçün fərdi brauzer sübutu var. Hər düymənin hər rolda, dildə, ekran ölçüsündə və paralel klik şəraitində davranışı təsdiqlənməyib. [Klik və mənbə uyğunluğu](evidence/klik-uygunlugu.tsv) · [Tədris əməliyyatları](evidence/ui-emeliyyatlari.tsv)
- **Performans.** 12 və 1 000 sintetik tələbə ilə ölçüldü. Üzvlük ixracı 14 və 1 002 üzvlük sətrini hər iki həcmdə 9 SQL sorğusu ilə verdi. Jurnal detalının yerli təkrar ölçmələrinin medianı 240 ms və 1 727 ms idi, hər iki halda 47 SQL sorğusu işlədi. Ayrı idarəetmə sınağında 120 əlavə rol eyni siyahıya 120 əlavə təşkilat sorğusu gətirdi. Canlı gecikmə və pik paralel imtahan yükü ölçülməyib. [Səhifə və ixrac](evidence/performans.tsv) · [İmtahan təhvili](evidence/imtahan-olcusu.tsv)
- **Etibarlılıq.** Lokal PostgreSQL nüsxəsindən 243 cədvəl 7 saniyəyə bərpa olundu. Uzaq nüsxədən media ilə tam bərpa, istehsalat xidmətləri, həqiqi məktub/push çatdırılması və canlı deploy yoxlanılmayıb. 322 idarəetmə əmrindən layihəyə aid 290 əmrin parseri quruldu, 9 əmrin gövdəsi testdə izləndi. [Müdafiə və bərpa](evidence/mudafie.md) · [Əməliyyat üzrə qalan şərtlər](evidence/qalan-marsrutlar.tsv)

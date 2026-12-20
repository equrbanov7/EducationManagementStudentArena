# Səsli video dərslər (tools/tutorials)

Hər dərs bir JSON ssenaridir. Alət diktor mətnini səsə çevirir (edge-tts), brauzeri
Playwright ilə yazır, hər addımı səsi bitənə qədər saxlayır və ffmpeg ilə
mp4 + subtitr (.srt, mp4 içində soft subtitr) hazırlayır.

**Yalnız QA klon bazasında işləyin** (`emsarena-dev-clone-qa`, `http://qa.localhost:8023`,
baza `emsarena_rehearsal_*` @ :55433). Ssenarilər real yazı yaradır (müraciət göndərir,
cavab yazır, bağlayır). Produksiyaya heç vaxt qoşulmayın.

## Qurulum (bir dəfə)

```bash
cd tools/tutorials
python3 -m venv .venv && .venv/bin/pip install edge-tts
npm install            # playwright-core (brauzer yükləmir — Google Chrome işlədilir)
brew install ffmpeg    # libx264 + aac
```

Klonda demo hesablar: `video.muellim` (Leyla Həsənova, müəllim) və `video.rim`
(Rəşad Məmmədov, RİM əməkdaşı). Parol yalnız mühit dəyişənində verilir.

Tyutorun cədvəl çəkilişi üçün ayrıca lokal sınaq bazasında `/preview/tutor` keçidini
`faq.tutor` hesabına bağlayın. Hesabı `Nümunə-26` qrupuna təyin edin. Semestrdə
qrupun cədvəli boş olmalı, `Müəllim Nümunə` üçün `FAQ-NUM101 — İnformasiya
sistemlərinə giriş` açılışı mövcud olmalıdır. Çəkiliş real interfeysdə dərs yazır,
otağı dəyişir, kartı köçürür, toqquşmanı yoxlayır və Excel faylını endirir.
Təkrar çəkilişi sınaq bazasının təmiz nüsxəsində başladın.

1. `tools/tutorials` qovluğunda `node role_tours/capture.cjs "$LOCAL_BASE" "$SESSIONS" "$CAPTURES" tutor` işlədin.
2. Reponun kökündə `python -m tools.tutorials.role_tours.render "$CAPTURES" "$VOICE_CACHE" --roles tutor` işlədin.
3. `tools/tutorials/out` daxilində üç master yaranır. `tour-tutor` tam kabineti və cədvəlin 17 redaktə addımını göstərir. `tutor-schedule-editor` eyni addımları sıfırdan başlayan vaxtlarla təqdim edir. `tutor-schedule-excel` faylın endirilməsini və endirilmiş cədvəlin ilk vərəqini ayrı fəsillərdə göstərir. Vərəqin çəkilişi üçün LibreOffice (soffice) və Poppler (pdftotext, pdftoppm) tələb olunur. Hər master öz MP4, SRT, VTT və fəsil metadata fayllarını saxlayır. Excel videosunun yayımı `faq_export_schedule` icazəsinə bağlıdır.

## Kabinet filmləri (rol üzrə tam təqdimat, `films/`)

Hər rolun kabinetini danışan adam kimi gəzdirən film. Şəkil adi işləyən lokal saytdan çəkilir:
sol menyu, nişanlar, saytın öz seçim sahələri və brauzer çərçivəsi hər kadrda yerindədir
(1920×1080, 30 kadr/san). Köhnə `role_tours/` yolu statik faylların bir hissəsini kəsdiyi üçün
menyu və nişanlar kadrdan itirdi; yeni film üçün onu işlətməyin.

1. **Baza.** Təmiz `ems_tourvid_*` bazasında ardıcıl işə salın (`manage.py shell < fayl`):
   `role_tours/demo_university.py`, sonra `role_tours/demo_activity.py`. Bütün adlar uydurmadır.
   Canlı zal tez köhnəlir — hər çəkilişdən əvvəl `manage.py seed_room_monitor_demo --room Z-101`.
2. **Ssenari** `films/scripts/<rol>.json`: fəsil = bölmə, `say` = danışılan abzas, `{a}` = hərəkətin
   üstünə düşməli söz, `do.a` = həmin sözdəki əməllər (siyahı `capture.cjs`-də «Ssenari əməlləri»).
   Axıcılıq üçün: abzas əvvəlki fikrin davamı olsun, hər 3–4 saniyədə bir işarə qoyun.
   `{menu:"Qrup"}` qrupu açmadan göstərir, `{read:px}` səhifəni oxunaqlı sürətlə aşağı aparır,
   `"@seçici"` yalnız açıq bölmənin içində axtarır. Abzasa `"gap": 0.8` yazanda ondan sonra nəfəs fasiləsi olur.
3. **Çəkiliş** (parol yalnız mühitdən):
   `FILM_BASE=http://kabinet.localhost:8047 node films/capture.cjs films/scripts/ikt_rehber.json "$SHOTS"`.
   Əvvəl `FILM_DRY=1` ilə yoxlayın (kadrsız, bütün səhvləri bir dəfəyə göstərir); `FILM_ONLY=jurnal,audit` yalnız həmin fəsilləri çəkir.
   Alət hər kadrda menyunu, nişanları və açılmayan şəkilləri yoxlayır, nəticə `problems.txt`-dədir.
4. **Yığım:** `python3 films/render.py films/scripts/ikt_rehber.json "$SHOTS" out/kabinet-film --engine edge`.
   Qaralama üçün `edge` (pulsuz), yekun üçün `eleven`. Səs bütöv fəsil kimi bir dəfəyə yazılır ki,
   intonasiya abzaslar arasında qırılmasın, `out/film-voice`-da saxlanılır: şəkil və ya `{a}`
   işarəsinin yeri dəyişəndə kredit getmir, bir söz dəyişəndə isə bütün fəsil yenidən alınır
   (təxminən 0,44 kredit/hərf) — mətni əvvəl `edge` ilə bitirin.
   «yubanma» sətri kliklə sözün arası 2,2 saniyədən çox açılan yeri göstərir.
5. **Qaydalar (sahibinin tələbi, 2026-12):** hər film slayd kimi «bu kabinetdə nələr edə bilərsiniz»
   girişi ilə başlayır; danışıqda deyilən hər iş ekranda həqiqətən edilir, boş bölmə qalmır.
   Yük bölgüsü (fənn təhvili, yarımqrup, patok, intensiv, təcili cədvəl düzəlişi) laborant,
   kafedra müdiri və bütün dekanlıq filmlərində addım-addım göstərilir. Formaya FİN və başqa
   şəxsiyyət nömrəsi yazılmır; ona görə yeni tələbə yaradılmır, yalnız forma izah olunur.
   Birdəfəlik parol (`[data-rimc-done-password]`, `[data-rim-password-value]`) çəkilişdə avtomatik bulanıqlaşır.
   `{"wait": N}` saniyədir. `{"innerScroll":{"sel":…,"axis":"x"}}` enli cədvəli (jurnal) yana sürüşdürür.
   Filmin profil fəsli rol istifadəçisinin parolunu dəyişir: təkrar çəkilişdən əvvəl bazanı yenidən klonlayın.

## İşlətmə

```bash
source env.sh
export TUTORIAL_PASSWORD='…'                 # QA klon hesablarının parolu
./reset-demo.sh [muraciet|sillabus|jurnal]   # demo məlumatı ilkin vəziyyətə (yalnız klon; arqumentsiz: muraciet+sillabus)
node make-video.cjs scenarios/01-muraciet/01-muraciet-gonder.json
./sheet.sh out/01-01-muraciet-gonder/01-01-muraciet-gonder.mp4   # 12 kadrlıq yoxlama vərəqi
node build-library.cjs                       # ~/Movies/WCU video dərslər/
```

Hamısını birdən: `./make-all.sh` (ardıcıl, log `out/logs/`). Ssenari yazmaq üçün səhifə
«rentgeni»: `node inspect.cjs "/accounts/profile/?section=applications@[data-apx-open-create]"`
(`USER_NAME=video.rim` ilə başqa hesab).

## Ssenari formatı

```json
{ "name": "01-01-…", "section": "01 Müraciətlər", "order": "01.01", "title": "…", "summary": "…",
  "start": "/accounts/profile/", "user": "video.muellim", "users": ["video.rim"],
  "steps": [ { "id": "…", "say": "TTS mətni", "caption": "subtitr (boşdursa say)", "gap": 0.5,
               "actions": [ { "click": "[data-apx-open-create]" } ] } ] }
```

Hər hərəkətə `pause` (ms, defolt 250) və `optional: true` (tapılmasa 2,5 s gözləyib keçir) verilə bilər.

| Hərəkət | Nə edir |
|---|---|
| `goto` | səhifəyə keçir, yüklənməni gözləyir |
| `card` / `card: null` | tam ekran başlıq kartı (`kicker`, `title`, `sub`, `rows` cədvəl, `bullets`, `ms`) |
| `chapter` | sağ altda fəsil nişanı (`""` gizlədir), yeni səhifədə bərpa olunur |
| `hover` / `highlight` | kursoru aparıb narıncı halqa ilə vurğulayır / yalnız halqa |
| `click` | kursor + klik dalğası (`ring: true` əvvəl vurğulayır) |
| `type` | sahəyə klik, hamısını seç, hərf-hərf yaz (`delay`) |
| `upload` | gizli `input[type=file]`-a `assets/` faylı |
| `scrollInto` | modal/siyahı içində elementə yumşaq sürüşdürmə |
| `callout` | elementin yanında izah balonu; `from` ilə mətni ekrandakı elementdən oxuyur |
| `switchUser` | başqa demo hesaba keçid (kukilər dəyişir, giriş ekranı videoda görünmür) |
| `fill` | sahəni hərf-hərf yazmadan doldurur (uzun siyahının qalan sətirləri) |
| `reload` | səhifəni yeniləyir (serverdə render olunan yoxlama siyahısı təzələnsin) |
| `select` / `drag` | gizli native `<select>` dəyəri / elementi sürüşdürüb atmaq |
| `livePin` | canlı sessiyanın PIN-ini ünvandan oxuyur → `{{pin}}` (`goto`/selektorlarda) |
| `players` | `{join:[adlar]}` — girişsiz arxa plan «telefonları» PIN ilə qoşulur (videoya yazılmır); `{answer:[1,0,…], correct:[düzgün mətnlər], q:N}` — proyektor N-ci suala keçəndə cavab verirlər |
| `phone` / `phone: null` | birinci (və ya `player`) oyunçunun ekran şəklini telefon çərçivəsində göstərir (`side: left`) |
| `waitFor` / `wait` / `key` / `scroll` / `scrollTop` | köməkçilər |

Ssenari səviyyəsində: `hide` (videoda gizlədilən selektorlar, məs. `#ai-fab`) və `css`
(overlay düzəlişi, məs. fəsil nişanını yuxarı qaldırmaq).

Selektorlar həmişə görünən elementlər arasından seçilir; `sel >> nth=N` (və `nth=-1` sonuncu).

## Ardıcıllıq

`02.01` (sillabus) klondakı demo jurnalda işləyir: qrup «Demo-24 İT», fənn «Verilənlərin strukturu və
alqoritmlər», müəllim `video.muellim`, 6 uydurma tələbə (`video.telebe1..6`), ayrıca yük sətri.
`reset-demo.sh sillabus` sillabusu silir ki, jurnal yenə «Sillabus yarat» ilə başlasın.
`03.01` (jurnal) təsdiqlənmiş sillabus tələb edir: `reset-demo.sh jurnal` demo dərsləri silir və 7 gün əvvələ kilidli
qeydləri olan bir mühazirə yazır; cədvəl: çərşənbə axşamı 15:15 mühazirə, cümə axşamı 11:50 seminar.

Reset rejimləri: `muraciet sillabus jurnal cedvel tehvil yuk yukduz qrup altqrup retake midterm patok lab seminar
intensiv quiz canli`. `intensiv` köçürülmüş adi jurnal qeydiyyatını da bərpa edir. `quiz` videoda yaradılan
«Diskret riyaziyyat — Quiz …» imtahanlarını silir; `canli` aktiv 5 suallı «Diskret riyaziyyat — Canlı test»
hazırlayır (canlı oyunda variantlar qarışdırılır, ona görə düzgün variant mətnləri bir-birini təkrarlamır).
Canlı sessiyada «Avto» rejimi defolt açıqdır — statistikadan sonra növbəti sual özü gəlir. QA klon serveri
`LIVE_EXAM_PUBLIC_HOST=ems.wcu.edu.az` ilə işləyir ki, proyektorda real ünvan görünsün.

`01.01` dərsi özü müraciət göndərir, RİM adından cavab yazır və müəllim adından bağlayır.
Yenidən yazmazdan əvvəl `reset-demo.sh` işlədin ki, siyahı boş başlasın.

## Yoxlama (hər video)

1. Logda `skipped optional` sətirləri — hansı element tapılmadı?
2. `sheet.sh` vərəqinə gözlə baxın.
3. Son kadr: `ffmpeg -sseof -2 -i video.mp4 -frames:v 1 son.png` — əməliyyat bitibmi?

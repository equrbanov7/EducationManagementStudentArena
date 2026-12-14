# Canlı viktorina mühərriki (live_exam) — vəziyyət maşını, axınlar, bal qaydaları

Audit 2026-09-28 LX-BE. Kod: `apps/live_exam/{services,scoring,reveal,transport,serializers,consumers,consumer_support,session_settings,typed_answers}.py`, `domain/{session,question_config}.py`.
Testlər: `apps/live_exam/tests/test_lx_be_*.py`. Yük testi: [LOAD_TEST.md](LOAD_TEST.md).

## 1. Vəziyyət maşını

```
            start (host, yalnız LOBBY)            reveal (host) | hamı cavab verdi | server auto-reveal
  LOBBY ───────────────────────────► QUESTION ───────────────────────────────────────────────► REVEAL
    │                                   ▲                                                          │
    │ finish (host)                     └────────────── next (host, YALNIZ REVEAL-dən) ────────────┤
    ▼                                                                                              │
 FINISHED ◄──────────── finish (host, istənilən vəziyyət) / next (son sualdan sonra) ──────────────┘
```

| Keçid | Kim | Qoruyucu (kilid altında) | Yayım |
|---|---|---|---|
| LOBBY → QUESTION(0) | `POST /live/host/<pin>/start/` | `state == lobby` (ikiqat «Başla» → 409) | lobby: `game_started`; play: `question_published` |
| QUESTION → REVEAL | `POST …/reveal/` | `state == question` (ikiqat → 409) | host: tam reveal; oyunçular: ümumi reveal + şəxsi sətir |
| QUESTION → REVEAL | sonuncu cavab (`scoring`) | commit-dən SONRA say + kilid altında təkrar say → tək dəfə | eyni |
| QUESTION → REVEAL | server (autoplay açıq, `ends_at + 2 s`) | `state == question`, sual eyni, vaxt keçib | eyni |
| REVEAL → QUESTION(i+1) | `POST …/next/` | `state == reveal` — QUESTION-dan **409** (əvvəl eyni sualı yeni taymerlə yenidən nəşr edirdi) | `question_published` |
| REVEAL → FINISHED | `next` son sualdan sonra | — | `finished` (host tam, oyunçu + `my_stats`) |
| * → FINISHED | `POST …/finish/` | `state != finished` | `finished` |

Kilid modeli (`services.lock_session`, `scoring._lock_session_for_answer`):

* **Keçidlər** sessiya sətrini `SELECT … FOR UPDATE OF live_exam_livesession` ilə tutur (imtahan sətri kilidlənmir).
* **Cavablar** sessiya sətrini `FOR SHARE` (cavablar bir-birini gözləmir) + oyunçu sətrini `FOR UPDATE` tutur.
* Nəticə: hər qəbul olunmuş cavab keçiddən ƏVVƏL commit olunur və reveal paketinə düşür; keçiddən sonra gələn cavab
  yeni vəziyyəti görür və rədd olunur. «Arada qalan» cavab yoxdur (testlə sübut: `test_lx_be_concurrency`, raund 2).
* Xarici tranzaksiya varsa (`RLS_TRANSACTION_SCOPED` / `ATOMIC_REQUESTS`) «hamı cavab verdi» yoxlaması `FOR UPDATE SKIP
  LOCKED` ilə edilir, alınmasa `on_commit`-ə təxirə salınır — kilid yüksəltmə deadlock-u olmur.
* Yayımlar `transaction.on_commit` ilə göndərilir (klient heç vaxt commit olunmamış vəziyyəti görmür).

## 2. Sual fazaları (server vaxtı)

`started_at = nəşr + 1 s` → get-ready (yalnız 1-ci sual, 4 s) → intro 5 s → **cavab pəncərəsi** `[answer_starts_at, ends_at]`
(`time_limit`) → reveal → nəticə 3.5 s → liderlik 5 s → `next_question_at` (host autoplay növbəti sualı açır).
`skip-intro` pəncərəni dərhal açır (`_question_phase_override`).

**`time_limit` (2026-10-08, L2):** aparıcının «Hər sual üçün vaxt» seçimi (`host_settings.question_time_seconds`,
5–300 s, HƏR suala) → sualın öz vaxtı → imtahanın «Hər sual üçün standart vaxt»-ı → **30 s** (əvvəl 15 s idi və
aparıcı seçimi yox idi). Vaxt nəşrdə `_question_config.time_limit`-də dondurulur: oyun gedərkən dəyişiklik
NÖVBƏTİ sualdan tətbiq olunur (cari pəncərə, skip-intro, state JSON dəyişmir).

## 3. Kim reveal edir (vaxt bitəndə)?

1. **Host JS** (autoMode açıq, idarə pəncərəsi): `ends_at + 0.18 s`-də `POST reveal`.
2. **Hamı cavab verdi** — server özü (sonuncu cavabın commit-indən sonra).
3. **Server təhlükəsizlik toru (YENİ)** — autoplay açıqdırsa: hər play consumer `question_published` alanda taymer qurur
   (`ends_at + SERVER_AUTO_REVEAL_GRACE_SECONDS` (2 s) + 0–0.75 s səpələnmə); keş «claim» (`cache.add`) ilə klaster
   üzrə tək cəhd; DB-də şərtli keçid. Əlavə olaraq `GET /live/state/<pin>/` vaxtı keçmiş sualı tənbəl (lazy) reveal edir.
   Host tabı bağlansa / yuxuya getsə / POST 503 alsa belə oyunçular «vaxt bitdi» ekranında qalmır.
   Autoplay SÖNÜKdürsə reveal yalnız hostun əlindədir (müəllim tempi idarə edir). «Next» həmişə host-dadır.

## 4. Axınlar və kənar hallar

| Hal | Davranış |
|---|---|
| Gec qoşulma (2026-10-08, L3) | `late_join_enabled` (default açıq): yeni oyunçunun `active_from_index` = cari sual + 1 — cari suala cavab vermir, cari/keçən sualın məzmunu və cavabı ona getmir (state `late_join_pending`, reveal `personal` ört-basdırı), «hamı cavab verdi» sayına düşmür (`roster.py`). Sönülüdürsə yalnız LOBBY + qəbul olunmuş klientin qayıdışı. Kilid, limit, kick, oxşar ad qaydaları eynidir |
| Kilidli sessiya | Yeni qoşulma 403 (mövcud oyunçu token-lə davam edir) |
| Oyunçu çıxarıldı (kick) | LOBBY: `remember_kicked_client` + sətir silinir. QUESTION/REVEAL (L6): `removed_at` (soft) — liderlik/say/paylanmadan gizlənir (`LivePlayer.objects`, `LiveAnswer…in_game()`), müəllim nəticəsində «Çıxarıldı»; hər iki halda **açıq lobby/play socket-lərinə `{"type":"kicked"}` + close 4403**, eyni klient/ad qayıtmır, audit qeydi. FINISHED: 409 |
| Oyunçu yenidən qoşulur (refresh / Wi-Fi) | Play WS yenidən qoşulur, `GET state` — sual/pre-reveal «saved»/reveal (şəxsi)/final (`my_stats`) snapshot-u |
| Host refresh / qopma | State snapshot (host: `results`, `fastest_correct`, `typed_summary`, tam ayarlar); autoplay taymerləri yenidən qurulur; server toru |
| İkiqat göndəriş (WS + HTTP eyni an) | Oyunçu sətri `FOR UPDATE` → ikinci «already answered» (idempotent `answer_saved`), bir sətir |
| Aktiv olmayan sual | `question_not_active` / başqa imtahanın sualı `question_not_found` |
| Pəncərədən əvvəl | rədd (`submission_outside_active_window`) |
| Vaxtdan sonra | `ends_at + 0.5 s`-ə qədər (şəbəkə gecikməsi) qəbul, əmsal 0.5; sonra rədd |
| Çox seçimli | `max_select` = düzgün variant sayı (min 2); `multi_scoring` partial/strict |
| `answer_mode="multiple"`, 1 düzgün | İndi multi kimi (əvvəl tək-seçim kimi ilk toxunuşda göndərilirdi) |
| Düzgün variantı olmayan sual | Cavab qəbul olunur, 0 bal, seriyaya təsirsiz (neytral); əvvəl heç kim cavab verə bilmirdi |
| Bütün variantlar düzgün | Multi; hamısını seçən tam bal |
| 0 oyunçu | Erkən reveal yoxdur; vaxtla reveal (host/server) |
| Pause / resume | Mühərrikdə YOXDUR (endpoint yoxdur) |

## 5. Bal qaydaları

* **Vaxt əmsalı** (Kahoot): `tf = max(0.5, 1 − 0.5 · t / T)`, `T = ends_at − answer_starts_at`.
* **t = max(server_elapsed, client_answer_ms)**, `[0, T]`. `server_elapsed` — mesajın serverə **çatdığı** an (WS `receive`
  anı / HTTP view girişi), DB növbəsindən əvvəl. Müştəri dəyəri balı yalnız AZALDA bilər (əvvəl 2.5 s üstünlük verirdi).
* **Tək seçim**: düz → `round_half_up(base · tf)`, səhv → 0.
* **Çox seçim**: `partial` (default) → `base · tf · max(0, (düz − səhv) / cəmi_düz)`; `strict` → yalnız dəqiq dəst.
  `is_correct` = dəqiq dəst.
* **Yazılı cavab**: düz → `base · tf`; səhv/boş → 0. Uyğunluq: NFKC + az/tr qatlanması (ə→e, ı/İ/I→i, ö→o, ü→u, ş→s,
  ç→c, ğ→g) + casefold; durğu → boşluq, boşluqlar sıxılır; rəqəm ekvivalentliyi (`3,0 = 3.0 = 3`, səhv tolerantlığı
  YOX); qəbul cavabı ≥ 6 simvoldursa Damerau–Levenshtein ≤ 1 (`typed_typo_tolerance`, default açıq).
* **base** = `question.points` (> 1), yoxsa `exam.default_question_points` (> 1), yoxsa 1000.
* **Seriya (streak)**: dəqiq düz → +1 (`best_streak` = maks); digər cavab → 0; reveal-də cavabsız qalan → 0; neytral
  sual → dəyişmir. **Bonus bal yoxdur** (`bonus = 0`) — yalnız göstərici.
* Oyunçu balı cavabla EYNİ tranzaksiyada, kilidli sətirdə artır → `score == Σ LiveAnswer.awarded_points` (invariant).

## 6. Liderlik sırası (tie qaydası)

`score ↓, created_at (qoşulma) ↑, id ↑` — canlı `top`, `previous_top`, reveal `rank`, final `top` və nəticə səhifəsi
(`views/results.py`: `-score, created_at`) eyni qaydadır. Sürət sırası (`answer_rank`, `fastest_correct`): `answer_ms ↑, id ↑`.

## 7. Yazılı cavab konfiqurasiyası

`host_settings.typed_questions = {"<qid>": {"accepted": [...]}}` (tam əvəzləmə, `POST …/settings/`). Uyğunluq:
tək düzgün variantlı (mətn ≤ 60) tək-seçimli sual və ya variantsız sual (`correct_answer`: 1–10 sətir, hər biri ≤ 60).
Boş `accepted` → default. Yararsız → 400 (aydın mesaj). Sualın qaydası **nəşr anında dondurulur**
(`host_settings._question_config`) — oyun gedərkən ayar dəyişsə aktiv sual dəyişmir. `typed_questions` (qəbul cavabları)
**heç vaxt** oyunçuya getmir: `get_session_settings` ictimai görünüşdür, tam görünüş `get_host_session_settings`.

## 8. Protokol — ƏLAVƏ olunan sahələr (heç nə silinməyib / adı dəyişməyib)

| Yer | Sahə |
|---|---|
| `question` (nəşr + state) | `answer_input` (`choice`/`text`), `text_max_length` (text), `answer_grace_ms`; text-də `options: []` |
| `settings` (hamı) | `typed_typo_tolerance`, `multi_scoring`; host-da əlavə `typed_questions` |
| `game_started` | `redirect_jitter_ms` (1500 — yönləndirməni səpələmək üçün) |
| reveal (hamı) | `answer_input`; text: `accepted_answers`; multi: `multi_scoring`, `total_correct` |
| reveal (host) | `fastest_correct` {player_id, nickname, avatar_key, accessory_key, answer_ms}\|null, `total_players`; text: `typed_summary` [{text,count,correct}] (≤ 8), `typed_total`, `typed_correct`; `results[].text_answer` (text) |
| reveal (hər oyunçuya ŞƏXSİ) | `rank`, `gap_to_next`, `next_nickname`; `player_answer.streak`; text: `your_text`; multi: `correct_selected`, `wrong_selected`, `total_correct` (həm üst səviyyədə, həm `player_answer`-da) |
| `finished` (hamı) | `total_players`, `stats` {total_players, total_questions, answer_count, correct_rate, avg_answer_ms}; `top[]`: `correct_count`, `answered_count`, `best_streak`, `avg_answer_ms` |
| `finished` (hər oyunçuya ŞƏXSİ) | `my_stats` {correct, total, answered, best_streak, avg_answer_ms}, `rank`, `gap_to_next`, `next_nickname` |
| state (oyunçu) | reveal-də yuxarıdakı şəxsi sahələr; finished-də `my_stats`, `rank`; host: `stats`, `fastest_correct`, … |
| yeni WS mesajı | `{"type":"kicked"}` (sonra close 4403) |
| cavab mesajı (klient → server) | yazılı: `{"type":"answer","question_id",…,"text": "..."}` (variant sahəsi əvəzinə); HTTP fallback da `text` qəbul edir |

Şəxsi sahələr kanal-qatında `personal` xəritəsi (oyunçu id → JSON sətri) ilə gəlir; hər consumer yalnız ÖZ sətrini
klientə qoşur, `personal` açarı heç vaxt klientə getmir.

## 9. WebSocket təhlükəsizliyi

* Origin: `config/asgi.py` — `AllowedHostsOriginValidator` (Origin başlığı yoxdursa da rədd).
* Anonim socket (imzalı oyunçu token-i və ya daxil olmuş host yoxdur) **DB-yə toxunmadan 4401** — real və uydurma PIN eyni
  cavab alır (PIN oracle yoxdur; anonim ad siyahısı yoxdur). Pin-entry/join səhifələrinin «tema» socket-ləri artıq qoşulmur.
* Oyunçu socket-i host qrupuna qoşula bilməz (rol token-dən); klientdən yalnız `answer` qəbul olunur, yalnız ÖZ oyunçusu
  üçün (token-dəki player_id/client_id) və yalnız aktiv sual üçün.
* Qoşulma limiti: kimlik (oyunçu client_id / istifadəçi) üzrə `LIVE_WS_CONNECT_RATE_LIMIT` + (PIN, İP) üzrə geniş tavan
  `LIVE_WS_CONNECT_IP_RATE_LIMIT` (default `1000/1m`) — bir NAT arxasında 150 tələbə yenidən qoşularkən bloklanmır.
* Mesaj: > 4096 simvol → close 1009; binar kadr/yararsız JSON/dict olmayan → atılır; mesaj və cavab limitləri.

## 10. Miqyas (50–90, ehtiyatla 150)

* Consumer DB işi `database_sync_to_async(thread_sensitive=False)` → ASGI thread hovuzu (`ASGI_THREADS`). Default
  `thread_sensitive=True` prosesin BÜTÜN socket-lərinin DB işini TƏK thread-də növbəyə düzürdü.
* Reveal: 1 cavab sorğusu + 1 oyunçu sorğusu; consumer başına DB sorğusu yoxdur (əvvəl 150 × ~6 sorğu).
* Lobby `lobby_state` socket başına ≤ 4/s (ön + son kənar birləşdirmə).
* State endpoint ~8 sorğu (əvvəl ~15+).
* Ops tövsiyələri: bax LOAD_TEST.md «Tövsiyələr».

## Zəif şəbəkə: sualın çatması, ədalət və bağlantı (LXNET, 2026-10-02)

- **Çatma sübutu** (`apps/live_exam/delivery.py`): serverin öz saatı ilə, ilk qeyd qalib — play socket-in
  ötürdüyü sual üçün klientin `seen` təsdiqi və ya `GET /live/state/<pin>/` sualı oyunçuya verdiyi an
  (keşdə, `live_exam:seen:*`). Klient saatına etibar edilmir.
- **Fərdi anker**: sual `answer_starts_at`-dan GEC çatıbsa, sürət balı `answer_starts_at + min(gecikmə, tavan)`-dan
  ölçülür; tavan = `min(3 s, 0.2 × pəncərə)`. Pəncərə, reveal vaxtı, düzgün cavabın gizliliyi dəyişmir; maksimal
  bal eynidir. Keş əlçatmazdırsa köhnə qayda.
- **Yeni mesajlar**: `ping` / `pong` (6 s heartbeat; cavab gəlməsə klient yeni bağlantı açıb vəziyyəti HTTP ilə
  çəkir), `seen` (klient → server), `delivery_progress` + `received_count` (yalnız HOST-a: «N/M aldı»).
  Oyunçunun yeni sual mesajında `previous_top` artıq yoxdur (yalnız host alır).
- **Klient saatı** (`static/js/player/clock.js`): server vaxtı round-trip ölçmələri ilə sinxronlanır; cavab
  düymələri dəqiq anda açılır. State/answer sorğularının 6 s timeout-u var; WS ilişəndə cavab dərhal HTTP ilə.
- Ölçmə (4 telefon, proksi ilə gecikmə/kəsinti): yavaş 3G-də düymələrin gecikməsi 457 → 10 ms, ilk sual
  5.9 → 2.9 s; 8 s kəsintidə itən cavab 2/6 → 0.

## Təqdimat üslubu: «Rəsmi» / «Qeyri-rəsmi» (2026-10-19)

Sahib: «müəllimlər ciddi mühitdə ikonlar olaraq uşaq əyləncəli olanlar yox, rəsmilər görünsün».

* **Harada saxlanır:** `LiveSession.presentation_style` (`formal` | `playful`), miqrasiya `0006`. `host_settings`
  JSON-da DEYİL — `get_host_session_settings` / `get_session_settings` onu `presentation_style` açarı ilə əlavə edir,
  ona görə state JSON, `lobby_state`, `session_settings` WS və səhifə kontekstləri (səhnə, telefon, qoşulma, gözləmə
  otağı) onu avtomatik daşıyır. Açar yoxdursa (köhnə keş / klient) müştəri oyunbaz götürür.
* **Defolt:** YENİ sessiya imtahanın SON sessiyasının seçimini götürür; imtahanın heç sessiyası yoxdursa — **«Rəsmi»**
  (`session_settings.default_style_for_exam`). Miqrasiyadan əvvəlki bütün sessiyalar `playful` doldurulub, yəni
  əvvəl canlı keçirilmiş imtahanlar dəyişdirilməyənə qədər əvvəlki görünüşdə qalır.
* **Harada seçilir:** sessiya yaratma təsdiqi (`create_session_confirm.html`, radio kartlar), lobbidə aparıcının idarə
  paneli və «Tənzimləmələr» çekməcəsi (`data-setting-choice="presentation_style"`). Yalnız sessiyanın host-u
  (host RBAC — `_host_session_or_404`) və yalnız **lobbidə** dəyişir; oyun başlayandan sonra fərqli dəyər → 400
  (eyni dəyər zərərsizdir), yararsız dəyər → 400.
* **«Rəsmi» nə edir:** `body[data-lx-style="formal"]` + `css/live_formal/*.css` qatı (universitet tokenləri, sakit
  tünd-göy fon, eyni rəngli plitələr); JS keçidləri `host_lobby/style_mode.js`-dədir (host və telefon qrafı paylaşır):
  variantlar A/B/C/D hərfləri, xətti ikonlar (`icons.js` FORMAL_SWAP), avatar əvəzinə baş hərflər
  (`LiveAvatarRenderer.setFormal`), konfetti/fişəng/rəqs/pərdə yoxdur, bütün səs effektləri və musiqi susur, emoji
  reaksiyaları göstərilmir və server onları qəbul etmir (403), qoşulmada avatar seçilmir, tərcümə mətnlərindəki emoji
  çıxarılır, liderlik sətirləri sürüşmür, final — sakit sıralama cədvəli (`formal_stage.js`), telefonda — yer, xal,
  statistika və ilk 5. Kod nümunələrinin göstərilməsi (`code_text.js`, `live_code_text.css`) dəyişmir.
* **«Qeyri-rəsmi»:** əvvəlki davranış dəyişməyib.

## Güc rejimləri: 💣 Bomba, ×2 Xal, ×4 və ya sıfır, final rəqs şousu (2026-11-10, 2026-12-08)

Sahib: «oyun ekranında bombanı aktivləşdir deyə bir şey olsun, sual gedərkən dayandırmaq da olsun… ikiqat nəticə
verən ikon olsun… settings-də yandırıb-söndürmək olsun… final səhnəsində ikonlar viral rəqslər etsin».

* **Ayarlar** (`session_settings.DEFAULT_SESSION_SETTINGS`, ictimai): `bomb_mode` (False), `double_mode` (False),
  `finale_dance` (True). Üçü də aparıcının sol panelindəki «Oyun effektləri» blokunda və «Tənzimləmələr» çekməcəsində
  keçiddir; bomba və ×2 həm də **səhnənin öz ikonlarıdır** (`.hx-power-dock`, `host_lobby/powerups.js`; lobbidə aşağı sağ
  künc, sual / reveal vaxtı — 2026-12-14 — üst sırada ortada kompakt «həb»lər, `host_lobby/_hud_top.css`):
  klik → yandır/söndür (fitil alışması / sikkə çevrilməsi + səs). Per-sual `bomb_questions` siyahısı qalır və
  `bomb_mode` ilə «və ya» birləşir.
* **Bir sual üçün** (sahib 2026-11-10 axşam: «hər sualda tək-tək aktivləşməlidir»): `bomb_mode` / `double_mode`
  «silahlanma»dır — nəşrdə qayda dondurulur və bayraq `power_modes.consume_power_modes` ilə SÖNDÜRÜLÜR (nəşr
  payload-ında `settings` ictimai görünüşü gedir, klientlər ayrıca sorğusuz görür); 2-ci sual üçün ikona yenidən
  basılır. Sual gedərkən cavabsız suala tətbiq olunanda da bayraq istehlak olunur; cavab varsa silahlı qalır və
  növbəti nəşrdə xərclənir. Səhnə ikonu sual gedərkən CARİ sualın dondurulmuş bayrağını, lobbi/reveal-də növbəti
  sual üçün silahlanmanı göstərir (`effectiveOn`); «növbəti sual» nişanı — cavablı sualda sonrakı üçün silahlanıb.
* **Dondurma.** Hər iki rejim sual NƏŞR olunanda `_question_config`-a yazılır (`is_bomb`, `is_double`) və raund boyu
  dəyişmir. Aparıcı rejimi oyun gedərkən dəyişsə (`services.update_host_settings_with_modifiers` →
  `_sync_question_modifiers`): cari suala **cavab yoxdursa** qayda yenidən dondurulur (vaxt saxlanır,
  `refreeze_question_modifiers`) və `question_modifiers {applied: true, is_bomb, is_double}` host + oyunçu play
  qruplarına gedir (səhnə/telefon nişanları dərhal dəyişir); **cavab varsa** qayda dəyişmir, HTTP cavabında
  `modifiers.applied=false` qayıdır — aparıcıya «növbəti sualdan» bildirişi. Bu, bir raund içində hamının eyni qayda ilə
  qiymətləndirilməsini qoruyur.
* **Bal.** `power_modes.apply_double_points`: dondurulmuş `is_double`-da müsbət `awarded_points` × 2 (sürət əmsalı
  saxlanılır, qismən bal da ikiqat), səhv cavab 0; sonra bomba qaydası (`bombs.bomb_score_effect`). Bomba + ×2 birgə:
  düzgün → ×2, səhv → sıfırlanma. `LiveAnswer` sxemi dəyişmir (0007 CHECK qüvvədə).
* **Protokol — əlavə sahələr:** `question.is_double` (sual paketi, `to_payload_fields`), reveal paketində
  `is_bomb`, `is_double`, `points_multiplier` (1|2), `bomb_count`; şəxsi nəticədə `points_multiplier`
  (`question_mode_fields`); yeni hadisə `question_modifiers`; `host_update_settings` cavabında `modifiers`.
* **Təqdimat.** Səhnə: bomba sualında qırmızı nəbz vinyeti + üzən fitilli bomba + ürək döyüntüsü (`audio.js`
  `startHeartbeat`, 64 → 96 → 128 bpm son 10/5 s-də), ×2-də qızıl sikkə aurası; reveal-də `bomb_count > 0` →
  partlayış (flaş, dalğa, qırıntılar, titrəyiş, səs). Telefon: eyni nişanlar, vinyet, ürək döyüntüsü, `bombs.js`
  partlayışı + ağır vibrasiya, nəticədə «×2 xal!» çipi. «Rəsmi» üslubda effektlər gizlənir, nişanlar (qayda) qalır.
* **Final rəqsi.** `stage_logic.js`: `VIRAL_DANCES` (floss, griddy, dab, moonwalk, robot, shuffle, woah, hype,
  macarena, gangnam, orange, worm), `SIGNATURE_DANCES` (avatar_1…16 → tailspin, roll, roar, pounce, snooze, wiggle,
  leap, tentacle, swing, prance, hophop, wheel, howl, slide, handstand), `danceFor(place, phrase, avatarKey)` — cüt
  frazada imza, tək frazada viral (yerlər fərqli), `audienceDance(index, phrase)`. CSS `live_avatar.css`
  `data-dance` qaydaları (34 ad; test: tests/js/live_stage.test.js). `finale_dance=false` → avatarlar `idle`, ritm yox.
* **Testlər:** `apps/live_exam/tests/test_power_modes.py`, `tests/js/live_stage.test.js`, `tests/js/live_bomb.test.js`.

### Üst sıra + dinozavr / əjdaha (2026-12-14)

Sahib: «Bomba, 2x, 4x — yuxarıda, sualın üstündə, ortada olsun»; «PİN-i yığışdır, ya az yer tutsun»; «soldakı səs,
menyu iç-içə girib»; «dinozavr, əjdaha əlavə et, animasiya ver, alov falan».

* **Üst sıra** (`host_lobby/_hud_top.css`): y = 16…64 px — solda panel düyməsi (48×48, əvvəl 66 px idi → səs
  düymələrinin altına girirdi) + səs, ortada güc dok-u (yalnız `body[data-session-state=question|reveal]`), sağda
  «Cavabı göstər / Növbəti». Sual başlığı `--hx-top`-dan (≥ 72 px) başlayır. Dar səhnədə (≤ 1100 px, panel açıq)
  dok-da yalnız ikon + vəziyyət, ≤ 760 px — yalnız ikon. Gec qoşulma PIN-i başlığın sağında kiçik çipdir
  (`.hx-pin-chip`). Sol paneldə «Oyun effektləri» sətirləri: `host_lobby_shell` sütun qaydası ikonu mətnin üstünə
  salırdı — `.control-power .control-power__item` ilə düzəldi.
* **Personajlar** (`host_lobby/creatures.js`, rəsm `creature_art.js` — orijinal inline SVG; CSS
  `_creatures.css` + `_creatures_fx.css`): body-də `.hx-creatures` qatı (pointer-events yoxdur).
  Lobbi: ~24 s-dən bir növbə ilə dinozavr döşəmə boyu yeriyir (ortada ayaq döyür + nərə, yüngül titrəyiş, toz),
  əjdaha orta zolaqdan uçur və alov püskürür. Reveal: tək nömrəli sualda əjdaha uçub alov şırnağı buraxır, cüt
  nömrəlidə dinozavr aşağı sol küncdən boylanıb nərə çəkir; bomba partlayıbsa çıxmır; açar `question_id:revealed_at`
  (idempotent). Cavab pəncərəsində (`question`) keçici personaj dərhal yığışdırılır. Final: podium rəqsi
  (`stage.js startParty/applyStatic`) başlayanda dinozavr sol aşağıda rəqs edir (6 s-dən bir nərə), əjdaha sağda
  süzür (5 s-dən bir göyə alov). Səs: `audio.js playRoar / playFireBreath`.
* **Ayar** `creature_show` (True, ictimai, `BOOLEAN_SETTING_KEYS`) — sol panel `controlCreatureShow` və çekməcə
  `settingCreatureShow`. «Rəsmi» üslubda və `prefers-reduced-motion`-da keçici səhnə yoxdur (finalda statik).
  Bal / protokol dəyişmir. Əl ilə nümayiş: `EMSLiveCreatures.play("dragon"|"dino", "flyby"|"peek"|"walk")`.
* **Testlər:** `tests/js/live_creatures.test.js`.

### Yeni avatarlar + iki kəsişmə düzəlişi (2026-12-15)

Sahib: «Yeni ikonlar əlavə et live exam-ə. Dinozavr olsun, tısbağa və s., bu əjdaha və s. — userlərin seçdiyi ikon
üçün»; «Yes, fix them» (bomba sayğacı örtür, finalda panel düyməsi podiumun altında).

* **Avatarlar** `avatar_17…avatar_22` = dinozavr, əjdaha, tısbağa, bayquş, pinqvin, köpək balığı (`constants.AVATARS`,
  `live_avatar_catalog.js` eyni sıra; `LivePlayer.avatar_key` CharField — miqrasiya yoxdur). Rəsm
  `live_avatar_species.js` (`window.LiveAvatarSpeciesMore`, renderer köməkçiləri ötürür); hərəkət
  `live_avatar_species.css` (hər səhifədə renderer-dən sonra: host, oyunçu `views/player/assets.py`, join, wait_room).
  Növə xas hissələr: `.lva-roar` / `.lva-spikes` (dinozavr), `.lva-wing` / `.lva-flame` (əjdaha), `.lva-shell`
  (tısbağa), `.lva-tuft` (bayquş), `.lva-fin` (köpək balığı). İmza rəqsləri (`SIGNATURE_DANCES`): stomp, firebreath,
  shellpop, hoot, waddle, chomp — podium / final (host + telefon), liderlər lövhəsinin 1-ci yeri (canlı avatar), lobbiyə
  yeni giriş (pop zamanı ~3.6 s, eyni anda ≤ 6). Adlar `wait_room.html` i18n-də (az msgid, 5 dil).
* **Bomba / ×2 / ×4 rəsmləri** artıq səhnədə üzmür: cavab vaxtı `.hx-qrow`-un yan sütununda halqanın / sayğacın
  üstündə (ölçü sətirdəki boş yerə görə; ≤ 680 px hündürlükdə gizli — qayda nişanda və dok-da görünür), oxuma vaxtı
  oxuma zolağının uclarında (`_powerups_fx.css`).
* **Finalda idarə**: `.host-container` finalda z 56 (podium 50, personajlar 52), `pointer-events: none`; panel düyməsi,
  sol panel, fon və sürətli düymələr klik qəbul edir (`_hud_top.css`).
* **Testlər:** `apps/live_exam/tests/test_new_avatars_2026_12_15.py`, `tests/js/live_new_avatars.test.js`,
  `tests/js/live_host_overlaps.test.js`, `tests/js/live_stage.test.js` (22 avatar).

### «×4 və ya sıfır» (2026-12-08)

Sahib: «live examda kimsə cavab verməsə sıfırlanır nəticəsi, amma düz cavab verənin nəticəsi eyni zamanda 4x kimi
hesablansın, bunu da göstər».

* **Ayar** `quad_mode` (False, ictimai, `BOOLEAN_SETTING_KEYS`) — bomba / ×2 kimi BİR sual üçün silahlanma:
  `POWER_MODE_SETTING_KEYS`-dədir, nəşrdə `consume_power_modes` ilə sönür; dondurulmuş qaydada `is_quad`
  (`QuestionConfig.is_quad`, `to_payload_fields` → `question.is_quad`). Ədalət qapısı eynidir:
  `_sync_question_modifiers` `(is_bomb, is_double, is_quad)` üçlüyünü müqayisə edir — cavabsız cari suala dərhal,
  cavab varsa növbəti sualdan.
* **Bal qaydası** (`power_modes.py`):
  - düzgün / qismən düzgün → müsbət xal ×4 (`apply_power_points`, `QUAD_MULTIPLIER`; sürət əmsalı saxlanılır);
  - səhv → adi qayda, 0 xal, sıfırlama YOXDUR (bomba sualı deyilsə);
  - **cavabsız** → reveal keçidində (`services._apply_reveal` → `reset_missed_players`, sessiya `FOR UPDATE` kilidi
    altında, bir dəfə) oyunçunun bu oyundakı ÜMUMİ balı 0 olur. «Cavabsız» = sual nəşr olunanda oyunda olan
    (`active_from_index ≤ current_index`), çıxarılmamış (`removed_at IS NULL`) və bu suala `LiveAnswer`-i olmayan
    oyunçu. **Bağlantısı qopmuş oyunçu da daxildir** (`is_connected` etibarlı siqnal deyil, aparıcı onu oyunda görür);
    gec qoşulan (növbəti sualdan oynayan) və çıxarılan oyunçuya toxunulmur. Neytral sualda (düzgün variant yoxdur)
    sıfırlama yoxdur. Hamı cavab verib avtomatik reveal olubsa heç kim sıfırlanmır.
  - Cavab sətri olmadığı üçün dəftər `host_settings["_quad_resets"] = {question_id, players: {id: silinən bal}}`-dədir
    (cari ×4 sualı üçün; ×4 olmayan reveal onu silir). `LiveAnswer` sxemi dəyişmir, miqrasiya yoxdur. Qeyd: müəllimin
    nəticə səhifəsindəki `total_points` annotasiyası (istifadə olunmur) bu sıfırlamanı görmür — həqiqət `LivePlayer.score`.
* **Birləşmələr:** ×4 ×2-ni ƏVƏZ EDİR (×8 yoxdur — hər ikisi basılıbsa `is_double=False`, `is_quad=True`, ikisi də
  istehlak olunur). Bomba ilə: düzgün → ×4, səhv / qismən → bomba sıfırlaması, cavabsız → ×4 sıfırlaması.
* **Protokol:** reveal paketində `is_quad`, `points_multiplier` (1|2|4), `quad_reset_count`; yalnız host paketində
  `quad_resets` (`[{player_id, nickname, avatar_key, accessory_key, score, score_reset_amount}]`, ≤ 50); şəxsi
  nəticədə `points_multiplier: 4` və ya (cavab verməyənə) `quad_missed: true`, `quad_reset_amount`, `total_score: 0`.
  `previous_top` sıfırlananın əvvəlki balını göstərir. HTTP snapshot (`state/<pin>/`) da bu sahələri daşıyır.
* **Təqdimat.** Səhnə dok-unun 3-cü ikonu (`.hx-power--quad`: qum saatı + «×4», `power_art.QUAD_SVG`), sol panel
  (`controlQuadMode`) və çekməcə (`settingQuadMode`) keçidi; sual səhnəsində qum saatı + qayda banneri
  («Bu sualda: düz cavab ×4, cavabsız qalan — bal sıfırlanır», `power_markup.quadBannerMarkup`) və başlıq nişanı;
  reveal-də «×4» statistikası + «N oyunçu cavab vermədi — balları sıfırlandı» (ilk 3 ad) və sıfırlanan varsa «qum
  bitdi» effekti. Telefon: nişan + qayda sətri, nəticədə «×4 xal!» çipi və ya «Cavab vermədiniz — balınız
  sıfırlandı» (−N xal, bal 0-a enir). CSS: `host_lobby/_powerups_quad.css`, `player/_quad.css`. «Rəsmi» üslubda
  rəsmlər gizlənir, nişan/banner (qayda) qalır.
* **Testlər:** `apps/live_exam/tests/test_quad_mode.py`, `tests/js/live_quad_mode.test.js`.

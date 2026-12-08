"""Canlı oyunun «güc rejimləri» (sahib 2026-11-10): 💣 Bomba rejimi, ×2 Xal rejimi, final rəqs şousu.

* ``bomb_mode`` — BİR SUAL ÜÇÜN «silahlanma» (sahib 2026-11-10: «hər sualda tək-tək aktivləşməlidir»):
  aparıcı ikona basır → növbəti nəşr olunan sual bomba sualıdır və bayraq nəşrdə İSTEHLAK olunur
  (``consume_power_modes``) — 2-ci sual üçün yenidən basılmalıdır. Per-sual ``bomb_questions`` siyahısı
  ilə «və ya» birləşir. Səhv / qismən cavab bu oyundakı xalı sıfırlayır (bax :mod:`apps.live_exam.bombs`).
* ``double_mode`` — eyni bir-sual qaydası: növbəti sualda qazanılan xal ``DOUBLE_MULTIPLIER`` dəfə artır
  (düzgün və qismən düzgün cavab; səhv cavab onsuz da 0 xaldır), nəşrdə istehlak olunur. Bomba ilə
  birlikdə işləyə bilər: düzgün → 2×, səhv → sıfırlanma.
* ``quad_mode`` (sahib 2026-12-08: «kimsə cavab verməsə sıfırlanır nəticəsi, amma düz cavab verənin nəticəsi
  eyni zamanda 4x kimi hesablansın») — eyni bir-sual qaydası. Bu sualda:

  - qazanılan xal ``QUAD_MULTIPLIER`` (×4) dəfə artır (düzgün və qismən düzgün; səhv onsuz da 0);
  - CAVABSIZ qalan oyunçunun bu oyundakı ÜMUMİ balı reveal anında 0-a enir (``reset_missed_players``).
    «Cavabsız» = sual nəşr olunanda oyunda olan (``active_from_index`` ≤ sual indeksi), çıxarılmamış
    (``removed_at`` boş) və bu suala qəbul olunmuş cavabı olmayan oyunçu — bağlantısı qopmuş da daxil
    (qoşulu olub-olmaması etibarlı deyil, aparıcı onu oyunda görür). Gec qoşulan (növbəti sualdan oynayan)
    və çıxarılan oyunçuya toxunulmur. Düzgün variantı olmayan (neytral) sualda sıfırlama YOXDUR;
  - səhv cavab: adi qayda (0 xal), sıfırlama yoxdur (bomba sualı deyilsə).

  Birləşmə: ×4 ×2-ni ƏVƏZ EDİR (×8 olmur; hər iki bayraq basılıbsa sual ×4-dür, ikisi də istehlak olunur);
  bomba ilə birgə: düzgün → ×4, səhv / qismən → bomba sıfırlaması, cavabsız → ×4 sıfırlaması.
  Sıfırlama dəftəri ``host_settings["_quad_resets"]``-də — oyunun BÜTÜN ×4 sualları üzrə
  ``{"<sual id>": {"<oyunçu id>": silinən bal}}`` (oyun boyu saxlanır: kimin balının niyə sıfırlandığı sonradan da
  görünür; ölçüsü sual × oyunçu sayı ilə məhduddur). Reveal paketi ``quad_reset_count`` / şəxsi ``quad_missed``
  sahələrini ondan qurur. Miqrasiya yoxdur.
* ``finale_dance`` — final səhnəsində avatarların rəqs şousu (yalnız təqdimat qatı, bal yoxdur).

ƏDALƏT QAYDASI. Rejim bayraqları sual NƏŞR olunanda digər qaydalarla birgə ``_question_config``-da
dondurulur (``domain.question_config``). Aparıcı rejimi oyun gedərkən dəyişsə:

* cari suala HƏLƏ heç bir cavab qəbul olunmayıbsa (giriş sayı, oxunma vaxtı, pəncərənin ilk anları) —
  dondurulmuş qayda yenilənir, bayraq istehlak olunur və hamıya ``question_modifiers`` hadisəsi gedir
  (ekranlar dərhal dəyişir);
* ən azı bir cavab varsa — cari sualın qaydası DƏYİŞMİR (hamı eyni qayda ilə qiymətləndirilir), yeni
  dəyər növbəti sualdan keçərlidir; aparıcıya «növbəti sualdan» bildirişi qaytarılır.

Rəsmi imtahan / nəticə modelləri burada oxunmur və yazılmır.
"""

from __future__ import annotations

from typing import Any

DOUBLE_MULTIPLIER = 2
QUAD_MULTIPLIER = 4

#: Ayarlar → dondurulan qayda açarları.
POWER_MODE_SETTING_KEYS = ("bomb_mode", "double_mode", "quad_mode")

#: ×4 suallarının «cavabsız → sıfırlandı» dəftəri — ``{sual id: {oyunçu id: bal}}`` (``host_settings`` gizli açarı).
QUAD_RESETS_KEY = "_quad_resets"


def points_multiplier(config) -> int:
    """Dondurulmuş qaydanın xal çarpanı: ×4 (``is_quad``) ×2-ni əvəz edir — 4 | 2 | 1."""
    if getattr(config, "is_quad", False):
        return QUAD_MULTIPLIER
    return DOUBLE_MULTIPLIER if getattr(config, "is_double", False) else 1


def apply_power_points(config, score: dict[str, Any]) -> dict[str, Any]:
    """×2 / ×4 dondurulmuşsa qazanılan xalı çarpır (yerində), ``points_multiplier`` yazır.

    Yalnız müsbət xal çarpılır — səhv cavab 0 qalır, bomba sıfırlanması sonra tətbiq olunur.
    """
    multiplier = points_multiplier(config)
    score["points_multiplier"] = multiplier
    if multiplier > 1:
        awarded = int(score.get("awarded_points") or 0)
        score["awarded_points"] = awarded * multiplier if awarded > 0 else 0
    return score


#: Köhnə ad (2026-11-10) — eyni funksiya.
apply_double_points = apply_power_points


def modifier_fields(config) -> dict[str, Any]:
    """Reveal / nəticə paketlərinə əlavə olunan rejim sahələri."""
    return {
        "is_bomb": bool(getattr(config, "is_bomb", False)),
        "is_double": bool(getattr(config, "is_double", False)),
        "is_quad": bool(getattr(config, "is_quad", False)),
        "points_multiplier": points_multiplier(config),
    }


def reset_missed_players(locked, exam_question, config) -> dict[str, int]:
    """(Kilid altında, reveal keçidində) ×4 sualında cavabsız qalanların ümumi balını 0-a endirir.

    Sessiya sətri ``FOR UPDATE`` ilə kilidlidir — cavablar (``FOR SHARE``) bu anda yazıla bilməz, keçid
    bir dəfə baş verir. Dəftəri ``host_settings``-ə yazır (``save``-i çağıran edir) və qaytarır:
    ``{"<oyunçu id>": silinən bal}``. ×4 deyil / neytral sual → heç kim sıfırlanmır (əvvəlki sualların qeydi qalır).
    """
    from apps.live_exam.models import LiveAnswer, LivePlayer

    resets: dict[str, int] = {}
    if getattr(config, "is_quad", False) and not config.is_neutral:
        answered = LiveAnswer.objects.filter(session_id=locked.id, question_id=exam_question.id).values("player_id")
        missed = (
            LivePlayer.objects.select_for_update()
            .filter(session_id=locked.id, active_from_index__lte=int(locked.current_index or 0))
            .exclude(id__in=answered)
            .order_by("id")
        )
        resets = {str(player_id): max(0, int(score or 0)) for player_id, score in missed.values_list("id", "score")}
        if resets:
            LivePlayer.objects.filter(id__in=[int(key) for key in resets]).update(score=0)
    if resets:
        raw = dict(getattr(locked, "host_settings", None) or {})
        history = raw.get(QUAD_RESETS_KEY)
        history = dict(history) if isinstance(history, dict) else {}
        history[str(int(exam_question.id))] = resets
        raw[QUAD_RESETS_KEY] = history
        locked.host_settings = raw
    return resets


def quad_resets_for(session, question_id) -> dict[int, int]:
    """Reveal paketi üçün: bu sualda «cavabsız → sıfırlandı» oyunçular ``{id: silinən bal}``."""
    raw = getattr(session, "host_settings", None) or {}
    ledger = raw.get(QUAD_RESETS_KEY) if isinstance(raw, dict) else None
    players = ledger.get(str(question_id)) if isinstance(ledger, dict) else None
    if not isinstance(players, dict):
        return {}
    result: dict[int, int] = {}
    for key, value in players.items():
        try:
            result[int(key)] = max(0, int(value))
        except (TypeError, ValueError):
            continue
    return result


def build_question_modifiers_payload(question_id: int, config, *, applied: bool) -> dict[str, Any]:
    """``question_modifiers`` hadisəsi (host + oyunçu play qrupları və HTTP cavabı).

    ``applied=False`` — cari suala cavab var, qayda dəyişmədi (dəyər növbəti sualdan).
    """
    from django.utils import timezone

    return {
        "type": "question_modifiers",
        "server_time": timezone.now().isoformat(),
        "question_id": int(question_id),
        "applied": bool(applied),
        **modifier_fields(config),
    }


def consume_power_modes(session) -> bool:
    """Bir-sual bayraqlarını söndürür (nəşrdə / cari suala tətbiqdə). ``True`` — nəsə dəyişdi.

    Çağıran kilid altındadır və ``host_settings``-i özü saxlayır. Dondurulmuş ``_question_config``
    toxunulmur — cari sualın qaydası artıq oradadır.
    """
    raw = getattr(session, "host_settings", None)
    if not isinstance(raw, dict):
        return False
    changed = False
    for key in POWER_MODE_SETTING_KEYS:
        if raw.get(key):
            raw[key] = False
            changed = True
    return changed

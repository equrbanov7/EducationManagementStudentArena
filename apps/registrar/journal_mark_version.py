"""Jurnal xanasının «gördüyüm dəyər» yoxlaması (sahib 2026-12-02: «qiymət yazmışam itib», «q/b yazmışam i/e olub»).

Səbəb (prod izi, 235 İ-1 az, 01.12): müəllim 16:17–16:20-də 7 bal yazdı, 16:24-də BAŞQA (köhnə) vərəq / cihaz və ya
brauzer qaralaması həmin xanaları balsız göndərdi və server üzərinə yazdı — versiya yoxlaması yox idi.

Qayda: grid hər yazıla bilən xanada serverin render etdiyi dəyəri gizli ``orig__<dərs>__<qeydiyyat>`` sahəsində
saxlayır (``"status|bal"``, xana boşdursa ``""``); göndəriş onu da aparır. Server bazadakı dəyər HƏMİN deyilsə xananı
YAZMIR (``conflict``) — başqa yerdə edilmiş daha yeni dəyişiklik köhnə vərəqlə silinmir. Versiyasız jurnal forması mövcud balı əvəz edə bilməz.
"""

from __future__ import annotations

from datetime import datetime, timedelta
from datetime import timezone as dt_timezone
from decimal import Decimal, InvalidOperation

from django.utils import timezone
from django.utils.translation import gettext as _

FIELD_PREFIX = "orig__"
SENT_PREFIX = "origsent__"  # bu vərəqin cavabı gəlməmiş göndərişi (matches_any)
SENT_LIMIT = 5
CHOSEN_PREFIX = "chosen__"  # seçilmə anı, server saatı ilə (ms) — yolda keçən vaxt yaşa düşmür (sahib 2026-12-24)
AGE_PREFIX = "age__"  # brauzer seyfindən gec gələn qeydin yaşı (typed_at)
SEEN_PREFIX = "seen__"  # vərəqin xananın dəyərini serverdən aldığı an (seen_at)
PICKED_PREFIX = "picked__"  # müəllimin xananı ÖZ əli ilə seçdiyi an, server saatı ilə (picked_at; sahib 2026-12-25)
MAX_AGE_SECONDS = 180 * 86400
SLOW_LIMIT = timedelta(seconds=45)  # brauzer cavabı ən çox bu qədər gözləyir (journal_unsent.js ``TIMEOUT_MS``)


def field_name(lesson_id, enrollment_id) -> str:
    return f"{FIELD_PREFIX}{lesson_id}__{enrollment_id}"


def _score(raw):
    raw = (raw or "").strip().replace(",", ".")
    if not raw:
        return None
    try:
        return Decimal(raw)
    except (InvalidOperation, ValueError):
        return "invalid"


def matches(mark, expected) -> bool:
    """Bazadakı xana (``mark`` və ya ``None``) vərəqin gördüyü ``expected`` dəyəri ilədirmi."""
    expected = str(expected or "").strip()
    if not expected:
        return mark is None
    if expected.startswith("clear"):
        return mark is None  # QA 2026-12-19 (I/B2): «təmizlə» göndərişindən sonra xana bazada boşdur
    if mark is None:
        return False
    status, _sep, raw_score = expected.partition("|")
    if status != mark.status:
        return False
    score = _score(raw_score)
    if score == "invalid":
        return False
    if score is None or mark.score is None:
        return score is None and mark.score is None
    return Decimal(mark.score) == score


def matches_any(mark, expected, sent=None) -> bool:
    """:func:`matches` + vərəqin ÖZ təsdiqlənməmiş göndərişi (``origsent__``, sahib 2026-12-08).

    İnternet kəsiləndə sorğu serverə çatıb yazıla, cavabı isə itə bilər. Klient o anda göndərdiyi dəyəri
    ``origsent__<dərs>__<qeydiyyat>`` sahəsində saxlayır (bir neçə cavabsız göndəriş ``;`` ilə, ən çox 5); bazada
    onlardan biri varsa bu, başqa vərəqin yox, bu vərəqin öz yazısıdır — sonrakı düzəliş toqquşma sayılmır. Boş
    dəyər nəzərə alınmır (göndərilən xana heç vaxt boş deyil).
    """
    if matches(mark, expected):
        return True
    candidates = [part.strip() for part in str(sent or "").split(";")[:SENT_LIMIT]]
    return any(part and matches(mark, part) for part in candidates)


def typed_at(post, key):
    """Brauzer seyfindən GEC gələn qeydin yazıldığı an (``age__<xana>`` — yaşı, saniyə); yoxdursa ``None``."""
    raw = (post.get(f"{AGE_PREFIX}{key}") or "").strip()
    if not (raw.isascii() and raw.isdigit() and len(raw) < 12):
        return None
    typed = timezone.now() - timedelta(seconds=min(int(raw), MAX_AGE_SECONDS))
    chosen = seen_at(post, key, prefix=CHOSEN_PREFIX)
    if chosen is not None:
        typed = max(min(chosen, timezone.now()), timezone.now() - timedelta(seconds=MAX_AGE_SECONDS))
    seen = seen_at(post, key)  # qeyd vərəq xananı görəndən ƏVVƏL yazıla bilməz (kompüterin saatı səhv olsa da)
    return max(typed, min(seen, timezone.now())) if seen else typed


def seen_at(post, key, prefix=SEEN_PREFIX):
    """Vərəqin xanadakı dəyəri serverdən aldığı an — SERVERİN öz saatı ilə (``seen__<xana>``, ms); yoxdursa ``None``.

    2026-12-24: kompüterin saatından asılı deyil — «kim sonra yazıb» sualı ``updated_at`` ilə birbaşa müqayisə olunur.
    """
    raw = (post.get(f"{prefix}{key}") or post.get(f"k{prefix}{key}") or "").strip()
    if not (raw.isascii() and raw.isdigit() and 10 < len(raw) < 15):
        return None
    return datetime.fromtimestamp(int(raw) / 1000, tz=dt_timezone.utc)


def timing(post, key) -> dict:
    """Göndərişin zaman sahələri (``typed_at``, ``seen_at``) — yalnız gələnlər."""
    picked = seen_at(post, key, prefix=PICKED_PREFIX)
    found = {"typed_at": typed_at(post, key), "seen_at": seen_at(post, key)}
    found["picked_at"] = min(picked, timezone.now()) if picked else None
    return {name: value for name, value in found.items() if value}


def written_at(post, key, now):
    """Qeydin yazıldığı an — «sonra kim yazıb» sualı üçün. Açıq vərəqin yolda gecikən sorğusunda ``age__`` yoxdur: onda
    seçilmə anı (``picked__``) götürülür (QA 2026-12-26); heç biri yoxdursa ``now``."""
    found = timing(post, key)
    return found.get("typed_at") or found.get("picked_at") or now


def unversioned(entry, mark, rim_override):
    # Forma həmişə «expected» açarını verir. Versiyasız köhnə forma mövcud
    # qeydi (i/e, q/b, 0 daxil) dəyişə bilməz. Daxili servis və ayrıca RİM bərpası öz qaydalarını tətbiq edir.
    return "expected" in entry and entry["expected"] is None and mark is not None and not rim_override


def later_pick(mark, entry, actor_id) -> bool:
    """Köhnə vərəqdən gələn, amma müəllimin ÖZ əvvəlki qeydindən SONRA əl ilə seçdiyi dəyər (sahib 2026-12-25).

    «Yazılmamış qeydlər»də eyni xananın iki dəyəri qalırdı: jurnalda i/e, müəllimin sonra yazdığı q/b / bal isə siyahıda.
    İndi belə qeyd toqquşma sayılmır və jurnala yazılır — yalnız bu şərtlərlə:

    * bazadakı qeydi HƏMİN müəllim yazıb və orada BAL YOXDUR (bal köhnə vərəqdən heç vaxt əvəz olunmur);
    * gələn dəyər q/b və ya baldır (balsız i/e heç nəyi əvəz etmir — o, toplu doldurmanın və köhnə nüsxənin dəyəridir);
    * seçilmə anı (``picked__`` — yalnız müəllimin öz kliki / klaviaturası, server saatı) bazadakı yazıdan sonradır.
    Kilid qaydaları (15 dəq., 24 saat, RİM yazısı) bundan sonra əvvəlki kimi yoxlanılır."""
    picked = entry.get("picked_at")
    if mark is None or picked is None or actor_id is None or mark.entered_by_id != actor_id:
        return False
    if mark.score is not None or picked <= mark.updated_at:
        return False
    return entry.get("status") == "absent" or str(entry.get("score") or "").strip() != ""


def accepts(mark, entry, actor_id=None) -> bool:
    """Xana yazıla bilərmi: vərəqin gördüyü dəyər bazadadır və qeyd bazadakından SONRA yazılıb.

    Sahib 2026-12-23: auditoriya kompüterində seyfdə qalmış köhnə q/b, müəllim telefonda i/e-yə qaytarandan sonra
    gəlirdi — «gördüyüm dəyər» yenə üst-üstə düşür. Yazılma vaxtı köhnədirsə toqquşmadır (siyahıda qalır)."""
    if not matches_any(mark, entry.get("expected"), entry.get("expected_sent")):
        return later_pick(mark, entry, actor_id)
    # Cavabsız göndərişin dəyəri sonradan başqa cihazda da seçilə bilər.
    sent = entry.get("expected_sent")
    own = bool(sent) and any(part.strip() and matches(mark, part) for part in str(sent).split(";")[:SENT_LIMIT])
    if own and not matches(mark, entry.get("expected")) and entry.get("picked_at") is not None:
        # Yavaş şəbəkə: A göndərilib (cavabı gəlməyib), müəllim B seçib; A gec çatıb yazıldı (``updated_at`` B-dən sonra).
        # B-ni həmin vərəqdə, A-nı göndərəndən SONRA müəllim öz əli ilə seçib — son seçim odur (2026-12-25).
        # QA 2026-12-26: A yalnız sorğunun ömrü (``SLOW_LIMIT``) qədər gecikə bilər; bazadakı yazı ondan da sonradırsa
        # müəllim həmin dəyəri başqa cihazda YENİDƏN seçib — seyfdə qalmış B onu əvəz etmir.
        in_flight = mark.updated_at <= entry["picked_at"] + SLOW_LIMIT
        if in_flight and actor_id is not None and mark.entered_by_id == actor_id:
            return True
    picked = entry.get("picked_at")
    if picked is not None and actor_id is not None and mark is not None and mark.entered_by_id == actor_id:
        # Vərəq məhz bazadakı dəyəri göstərir və müəllim yeni dəyəri öz yazısından SONRA əl ilə seçib: görmədiyi heç
        # nə yoxdur (səhifə yenilənərkən çıxış göndərişinin `seen`-dən sonra yazılması yalançı toqquşma verirdi).
        if picked > mark.updated_at and matches(mark, entry.get("expected")):
            return True
    return not stale(entry, mark, own=own)


def stale(entry, row, *, own=False) -> bool:
    """Dəyər vərəqin gördüyü ilə eynidir, amma xana ondan SONRA yenidən yazılıb (başqa cihazda dəyişib və qayıdıb).

    ``own`` — bazadakı dəyər vərəqin öz cavabsız göndərişlərindəndir: yazan o özü ola bilər, yaş qaydası həll edir."""
    seen = entry.get("seen_at")
    if row is None:
        return False
    if own:
        # Təkcə dəyər uyğunluğu balı əvəz etmək üçün kifayət deyil.
        # Vaxtı naməlum nüsxəni konflikt kimi saxla, təkrar eyni yazı ayrıca tanınır.
        if entry.get("typed_at") is None:
            return True
        return _older(entry, row)
    if seen is None:
        return _older(entry, row)
    return row.updated_at > seen + timedelta(milliseconds=1)  # brauzerə ms gedir — kəsilən hissə


def _older(entry, row) -> bool:
    typed = entry.get("typed_at")
    return bool(typed and row is not None and row.updated_at > typed)


def conflict_message(count) -> str:
    """Köhnə vərəqin yazılmayan xanaları üçün mətn (grid, Midterm tabı, birgə jurnal — tərcümə ortaqdır)."""
    return _(
        "%(n)s xana başqa vərəqdə və ya cihazda artıq dəyişdirilib — köhnə dəyər üzərinə yazılmadı. "
        "Jurnal yenidən açıldı, xanaları yoxlayın."
    ) % {"n": count}


__all__ = ["FIELD_PREFIX", "SENT_PREFIX", "conflict_message", "field_name", "matches", "matches_any"]

"""
Shared live exam avatar, accessory, and reaction constants.
"""

from __future__ import annotations

PLAYER_GET_READY_SECONDS = 4.0
PLAYER_QUESTION_INTRO_SECONDS = 5.0
PLAYER_QUESTION_PUBLISH_GRACE_SECONDS = 1.0
PLAYER_RESULT_SECONDS = 3.5
PLAYER_LEADERBOARD_SECONDS = 5.0
PLAYER_REVEAL_TRANSITION_SECONDS = PLAYER_RESULT_SECONDS + PLAYER_LEADERBOARD_SECONDS
# Sahib 2026-09-30: SON sualdan sonra liderlər lövhəsi göstərilmir — nəticə fazasından sonra
# qısa «Nəticələr…» gərginlik fazası, sonra final səhnəsi (yerlər orada sürpriz kimi açılır).
PLAYER_FINAL_SUSPENSE_SECONDS = 2.5

# Audit 2026-09-28 LX-BE — server tərəfi vaxt qaydaları:
# * son saniyədə basılıb şəbəkə gecikməsi ilə ``ends_at``-dən az sonra ÇATAN cavab
#   hələ qəbul olunur (vaxt əmsalı onsuz da minimumdadır, 0.5);
# * ``autoplay`` açıqdırsa və host tabı reveal etməyibsə (bağlanıb/yuxudadır/POST
#   uğursuz oldu), server ``ends_at + SERVER_AUTO_REVEAL_GRACE_SECONDS``-də özü reveal edir;
# * lobby siyahısı (lobby_state) hər socket-ə ən çox bu intervalda bir dəfə göndərilir.
ANSWER_LATENCY_GRACE_SECONDS = 0.5
SERVER_AUTO_REVEAL_GRACE_SECONDS = 2.0
LOBBY_STATE_COALESCE_SECONDS = 0.25

# 2026-10-08 (L2): sual vaxtı. Əvvəl sualın / imtahanın vaxtı boş olanda oyun SƏSSİZCƏ 15 s
# götürürdü (müəllim «Hər sual üçün standart vaxt»-ı boş saxlayıb placeholder-i «Məs: 60» dəyər
# sanırdı), aparıcının isə vaxtı dəyişmək üçün heç bir yeri yox idi. İndi: aparıcının seçimi
# (``question_time_seconds``) → sualın öz vaxtı → imtahanın standart vaxtı → 30 s.
DEFAULT_QUESTION_SECONDS = 30
QUESTION_SECONDS_MIN = 5
QUESTION_SECONDS_MAX = 300
QUESTION_SECONDS_PRESETS = (10, 20, 30, 60, 90, 120)

# 2026-10-19: təqdimat üslubu (sahib: «ciddi mühitdə ikonlar uşaq əyləncəli yox, rəsmi görünsün»).
# «formal» (Rəsmi) — A/B/C/D plitələri, xətti ikonlar, baş hərflər, konfetti/səs/emoji yoxdur, sakit
# sıralama cədvəli; «playful» (Qeyri-rəsmi) — əvvəlki görünüş. YENİ sessiyanın defoltu «formal»-dır;
# miqrasiyadan (0006) əvvəlki sessiyalar «playful» qalır (bax docs/live_exam/ENGINE.md «Təqdimat üslubu»).
PRESENTATION_FORMAL = "formal"
PRESENTATION_PLAYFUL = "playful"
PRESENTATION_STYLE_KEYS = (PRESENTATION_FORMAL, PRESENTATION_PLAYFUL)
DEFAULT_PRESENTATION_STYLE = PRESENTATION_FORMAL

DEFAULT_AVATAR_KEY = "avatar_1"
DEFAULT_ACCESSORY_KEY = "accessory_none"

AVATARS = [
    ("avatar_1", "fox"),
    ("avatar_2", "panda"),
    ("avatar_3", "lion"),
    ("avatar_4", "tiger"),
    ("avatar_5", "koala"),
    ("avatar_6", "pig"),
    ("avatar_7", "frog"),
    ("avatar_8", "octopus"),
    ("avatar_9", "monkey"),
    ("avatar_10", "unicorn"),
    ("avatar_11", "rabbit"),
    ("avatar_12", "hamster"),
    ("avatar_13", "wolf"),
    ("avatar_14", "polar_bear"),
    ("avatar_15", "red_panda"),
    ("avatar_16", "mint_rabbit"),
    # 2026-12-15 (sahib): «yeni ikonlar əlavə et — dinozavr, tısbağa, əjdaha…» (rəsm: live_avatar_species.js).
    ("avatar_17", "dinosaur"),
    ("avatar_18", "dragon"),
    ("avatar_19", "turtle"),
    ("avatar_20", "owl"),
    ("avatar_21", "penguin"),
    ("avatar_22", "shark"),
]

ACCESSORIES = [
    (DEFAULT_ACCESSORY_KEY, "none"),
    ("glasses", "glasses"),
    ("cap", "cap"),
    ("crown", "crown"),
    ("mask", "mask"),
    ("sparkles", "sparkles"),
    ("bowtie", "bowtie"),
    ("headphones", "headphones"),
    ("flower", "flower"),
    ("pirate_patch", "pirate_patch"),
    ("halo", "halo"),
]

REACTIONS = [
    ("like", "👍"),
    ("clap", "👏"),
    ("love", "❤️"),
    ("laugh", "😂"),
    ("think", "🤔"),
]

AVATAR_KEYS = [key for key, _ in AVATARS]
ACCESSORY_KEYS = [key for key, _ in ACCESSORIES]
REACTION_KEYS = [key for key, _ in REACTIONS]


def build_wait_room_catalog() -> dict[str, object]:
    return {
        "defaultAvatarKey": DEFAULT_AVATAR_KEY,
        "defaultAccessoryKey": DEFAULT_ACCESSORY_KEY,
        "avatarKeys": AVATAR_KEYS,
        "accessoryKeys": ACCESSORY_KEYS,
        "reactionKeys": REACTION_KEYS,
    }

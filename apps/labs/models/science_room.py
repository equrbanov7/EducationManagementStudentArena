"""Laboratoriya otağı (`?section=science-room`) — istifadəçinin saxladığı təcrübə vəziyyətləri.

Hər sətir bir istifadəçinin bir təcrübədəki işidir: masadakı avadanlıq, parametrlər,
ölçmə jurnalı və qeydlər ``state`` JSON-unda saxlanılır (formatı təcrübənin öz JS
modulu müəyyən edir). İki növ var:

* adlı saxlama (``is_autosave=False``) — istifadəçi «Yadda saxla» ilə yaradır;
* avtomatik saxlama (``is_autosave=True``) — hər təcrübə üçün TƏK sətir, otaq
  bağlananda / dəyişiklikdən bir az sonra yazılır və növbəti açılışda bərpa olunur.

Cədvəldə ``organization_id`` yoxdur: məlumat yalnız sahibinə görünür (sorğular
həmişə ``user=request.user`` ilə süzülür), tenant RLS əhatəsinə düşmür.
"""

from django.conf import settings
from django.db import models
from django.db.models import Q

#: Kataloqdakı təcrübələrin identifikatorları — JS modullarının adları ilə eynidir.
SCIENCE_EXPERIMENTS = (
    "photoelectric",
    "pendulum",
    "indicator",
    "bubbles",
    "reactions",
    "linear",
    "probability",
    "photosynthesis",
    "transpiration",
    "moonphase",
    "seasons",
    # v3, 2026-11-29: yeddi yeni təcrübə
    "circuit",
    "optics",
    "projectile",
    "titration",
    "unitcircle",
    "population",
    "kepler",
    # v4, 2026-11-29: beş yeni təcrübə
    "motion",
    "collision",
    "heating",
    "equation",
    "grapher",
    # İT laboratoriyası, 2026-12-04: ssenarilər — kurs sırası ilə
    "it_rack",
    "it_cabling",
    "it_lan",
    "it_vlan",
    "it_subnets",
    "it_routing",
    "it_redundancy",
    "it_dhcp_dns",
    "it_internet",
    "it_firewall",
    "it_server_install",
    "it_linux_services",
    "it_virtualization",
    "it_pbx",
    "it_wifi",
    "it_tshoot_l1",
    "it_tshoot_net",
    "it_tshoot_server",
    "it_backup",
    "it_incident",
    "it_campus",
    "it_oncall",
    "it_sandbox",
    # Kod otağı və CTF otağı, 2026-12-25
    "code_free",
    "code_start",
    "code_middle",
    "code_advanced",
    "ctf_crypto",
    "ctf_stego",
    "ctf_web",
    "ctf_forensics",
    "ctf_network",
    "ctf_reverse",
    "ctf_logic",
    # v5, 2026-12-25: universitet səviyyəsi — bütün fənlər üzrə 21 təcrübə
    "waves",
    "cyclotron",
    "engine",
    "transit",
    "spectro",
    "distill",
    "fourier",
    "descent",
    "gel",
    "neuron",
    "truss",
    "logicgates",
    "pid",
    "airfoil",
    "market",
    "macro",
    "portfolio",
    "stroop",
    "memspan",
    "phonetics",
    "corpus",
    # v6, 2026-12-25: tədris planındakı fənlərə uyğun təcrübələr və Dizayn otağı
    "design_gallery",
    "design_color",
    "design_brush",
    "design_perspective",
    "design_interior",
    "design_poster",
    "design_ornament",
    "design_type",
    "design_layout",
    "design_mobile",
    "design_access",
    "design_brand",
    "design_chart",
    "design_repeat",
    "design_fix",
    "design_sculpt",
    "eco_plume",
    "eco_river",
    "eco_climate",
    "rob_rlc",
    "rob_arm",
    "rob_micro",
    "med_heart",
    "med_genetics",
    "med_microbe",
    "tensile",
    "beam",
    "linkage",
    "hydraulics",
    "ode",
    "clt",
    "matrix",
    "kinetics",
    "galvanic",
    # Memarlıq otağı, 2026-12-25
    "arch_sun",
    "arch_dome",
    "arch_plan",
    "arch_quake",
    "arch_acoustic",
    "arch_wall",
    # Detektiv otağı, 2026-12-25
    "det_museum",
    "det_prints",
    "det_document",
    "det_tracks",
    "det_alibi",
    "det_escape",
    # Tarix və siyasət otağı, 2026-12-25
    "hist_dig",
    "hist_talks",
    "hist_votes",
    "hist_map",
    "hist_world",
    # Turizm və coğrafiya otağı, 2026-12-25
    "tour_route",
    "tour_hotel",
    "tour_map",
    "geo_compass",
    "geo_globe",
    "biz_ledger",
    "biz_breakeven",
    "biz_project",
    "biz_funnel",
    "pol_budget",
    "pol_game",
    "pol_coalition",
    "phil_syllogism",
    "phil_truth",
    "phil_fallacy",
    "lit_meter",
    "lit_translate",
    "lit_syntax",
    "agro_tree",
    "agro_forest",
    "agro_pond",
    "ai_kmeans",
    "ai_tree",
    "ai_perceptron",
    "soc_sociogram",
    "soc_survey",
    "soc_case",
)

#: Dəhlizdəki qapılar — kartların ``data-subject`` dəyərləri ilə eynidir (dərin keçid: ``?room=<fənn>``).
SCIENCE_ROOMS = (
    "physics",
    "chemistry",
    "mathematics",
    "biology",
    "astronomy",
    "it",
    "code",
    "ctf",
    "engineering",
    "economics",
    "psychology",
    "linguistics",
    "design",
    "ecology",
    "robotics",
    "medicine",
    "architecture",
    "detective",
    "history",
    "tourism",
    "business",
    "politics",
    "philosophy",
    "literature",
    "agro",
    "ai",
    "social",
)


def science_deep_link(params) -> dict[str, str]:
    """``?room=<fənn>&open=<təcrübə>`` dərin keçidinin YALNIZ tanınan dəyərləri (naməlum → boş sətir)."""
    room = params.get("room", "") if params is not None else ""
    experiment = params.get("open", "") if params is not None else ""
    return {
        "room": room if room in SCIENCE_ROOMS else "",
        "open": experiment if experiment in SCIENCE_EXPERIMENTS else "",
    }


#: Bir saxlamanın JSON ölçüsü (bayt) — jurnal + qeydlər üçün kifayətdir.
SCIENCE_SAVE_MAX_BYTES = 256 * 1024
#: Bir istifadəçinin adlı saxlamalarının ümumi limiti.
SCIENCE_SAVE_MAX_PER_USER = 120


class ScienceRoomSave(models.Model):
    user = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name="science_room_saves",
    )
    experiment = models.CharField(max_length=40)
    title = models.CharField(max_length=120, blank=True, default="")
    is_autosave = models.BooleanField(default=False)
    state = models.JSONField(default=dict)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ("-updated_at",)
        indexes = [
            models.Index(fields=["user", "experiment", "-updated_at"], name="labs_sr_user_exp_idx"),
        ]
        constraints = [
            models.UniqueConstraint(
                fields=["user", "experiment"],
                condition=Q(is_autosave=True),
                name="labs_sr_one_autosave",
            ),
        ]

    def __str__(self):
        kind = "auto" if self.is_autosave else "save"
        return f"{self.user_id}:{self.experiment}:{kind}:{self.title}"

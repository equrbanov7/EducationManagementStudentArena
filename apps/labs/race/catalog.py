"""Yarışın qaydaları: otaq → təcrübə → tapşırıqların sayı, xallar və söndürmə açarı.

Tapşırıq sayının server tərəfdəki TƏK mənbəyi buradır: brauzerin bildirdiyi say bununla məhdudlaşır. Kartlardakı
``data-task-total`` ilə eyniliyini ``test_science_room_race_2026_12_25`` yoxlayır — kart dəyişəndə bura da yazın.
"""

from __future__ import annotations

from core import runtime_settings
from core.runtime_settings_labs import KEY_RACE_ENABLED

from ..models.science_room import SCIENCE_EXPERIMENTS

CTX = "labs.science_room"

_TOTALS: dict[str, dict[str, int]] = {
    "physics": {
        "photoelectric": 5,
        "pendulum": 6,
        "circuit": 6,
        "optics": 6,
        "projectile": 6,
        "motion": 6,
        "collision": 6,
        "heating": 6,
        "waves": 6,
        "cyclotron": 6,
        "engine": 6,
    },
    "chemistry": {
        "indicator": 6,
        "bubbles": 6,
        "reactions": 6,
        "titration": 6,
        "equation": 6,
        "spectro": 6,
        "distill": 6,
        "kinetics": 6,
        "galvanic": 6,
    },
    "mathematics": {
        "linear": 6,
        "probability": 6,
        "unitcircle": 6,
        "grapher": 6,
        "fourier": 6,
        "descent": 6,
        "ode": 6,
        "clt": 6,
        "matrix": 6,
    },
    "biology": {"photosynthesis": 6, "transpiration": 6, "population": 6, "gel": 6, "neuron": 6},
    "astronomy": {"moonphase": 6, "seasons": 6, "kepler": 6, "transit": 6},
    "it": {
        "it_rack": 6,
        "it_cabling": 5,
        "it_lan": 6,
        "it_vlan": 6,
        "it_subnets": 6,
        "it_routing": 6,
        "it_redundancy": 6,
        "it_dhcp_dns": 6,
        "it_internet": 6,
        "it_firewall": 6,
        "it_server_install": 6,
        "it_linux_services": 5,
        "it_virtualization": 6,
        "it_pbx": 6,
        "it_wifi": 6,
        "it_tshoot_l1": 6,
        "it_tshoot_net": 6,
        "it_tshoot_server": 6,
        "it_backup": 6,
        "it_incident": 6,
        "it_campus": 6,
        "it_oncall": 6,
        "it_sandbox": 5,
    },
    "code": {"code_free": 0, "code_start": 6, "code_middle": 6, "code_advanced": 5},
    "ctf": {
        "ctf_crypto": 5,
        "ctf_stego": 3,
        "ctf_web": 4,
        "ctf_forensics": 3,
        "ctf_network": 3,
        "ctf_reverse": 3,
        "ctf_logic": 3,
    },
    "engineering": {
        "truss": 6,
        "logicgates": 6,
        "pid": 6,
        "airfoil": 6,
        "tensile": 6,
        "beam": 6,
        "linkage": 6,
        "hydraulics": 6,
    },
    "economics": {"market": 6, "macro": 6, "portfolio": 6},
    "psychology": {"stroop": 6, "memspan": 6},
    "linguistics": {"phonetics": 6, "corpus": 6},
    "design": {
        "design_gallery": 0,
        "design_color": 6,
        "design_brush": 6,
        "design_perspective": 6,
        "design_interior": 6,
        "design_poster": 6,
        "design_ornament": 6,
        "design_type": 6,
        "design_layout": 6,
        "design_mobile": 6,
        "design_access": 6,
        "design_brand": 6,
        "design_chart": 6,
        "design_repeat": 6,
        "design_fix": 6,
        "design_sculpt": 6,
    },
    "ecology": {"eco_plume": 6, "eco_river": 6, "eco_climate": 6},
    "robotics": {"rob_rlc": 6, "rob_arm": 6, "rob_micro": 6},
    "medicine": {"med_heart": 6, "med_genetics": 6, "med_microbe": 6},
    "architecture": {
        "arch_sun": 6,
        "arch_dome": 6,
        "arch_plan": 6,
        "arch_quake": 6,
        "arch_acoustic": 6,
        "arch_wall": 6,
    },
    "detective": {
        "det_museum": 6,
        "det_prints": 6,
        "det_document": 6,
        "det_tracks": 6,
        "det_alibi": 6,
        "det_escape": 6,
    },
    "history": {"hist_dig": 6, "hist_talks": 6, "hist_votes": 6, "hist_map": 6, "hist_world": 4},
    "tourism": {"tour_route": 6, "tour_hotel": 6, "tour_map": 6, "geo_compass": 6, "geo_globe": 6},
    "business": {"biz_ledger": 6, "biz_breakeven": 6, "biz_project": 6, "biz_funnel": 6},
    "politics": {"pol_budget": 6, "pol_game": 6, "pol_coalition": 6},
    "philosophy": {"phil_syllogism": 6, "phil_truth": 6, "phil_fallacy": 6},
    "literature": {"lit_meter": 6, "lit_translate": 6, "lit_syntax": 6},
    "agro": {"agro_tree": 6, "agro_forest": 6, "agro_pond": 6},
    "ai": {"ai_kmeans": 6, "ai_tree": 6, "ai_perceptron": 6},
    "social": {"soc_sociogram": 6, "soc_survey": 6, "soc_case": 6},
}
#: Yalnız açıq təcrübələr: ``SCIENCE_EXPERIMENTS``-dən çıxarılan (gizlədilən) təcrübə yarışdan da özü çıxır.
ROOMS = {
    room: {experiment: total for experiment, total in items.items() if total and experiment in SCIENCE_EXPERIMENTS}
    for room, items in _TOTALS.items()
}
#: təcrübə → (otaq, tapşırıqların sayı); tapşırığı olmayan təcrübə xal vermir.
EXPERIMENTS: dict[str, tuple[str, int]] = {
    experiment: (room, total) for room, items in ROOMS.items() for experiment, total in items.items()
}
#: otaq → xal verən təcrübələrin sayı.
ROOM_SIZES = {room: len(items) for room, items in ROOMS.items() if items}

TASK_POINTS = 10
FINISH_POINTS = 40
PLACE_POINTS = {1: 50, 2: 30, 3: 20}
#: Bütün tapşırıqlar bundan tez bitirsə (tapşırıq başına saniyə), «ilk tapan» yeri verilmir.
MIN_SECONDS_PER_TASK = 5
#: Say brauzerin sözüdür: bir nəfər skriptlə bütün yerləri tutmasın deyə saatda ən çox bu qədər yer verilir.
PLACES_PER_HOUR = 3


def enabled() -> bool:
    return runtime_settings.get_bool(KEY_RACE_ENABLED)


__all__ = [
    "CTX",
    "EXPERIMENTS",
    "FINISH_POINTS",
    "MIN_SECONDS_PER_TASK",
    "PLACES_PER_HOUR",
    "PLACE_POINTS",
    "ROOMS",
    "ROOM_SIZES",
    "TASK_POINTS",
    "enabled",
]

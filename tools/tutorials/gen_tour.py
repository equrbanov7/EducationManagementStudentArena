"""Rol icmalı ssenarisi generatoru: python3 gen_tour.py specs/<rol>.py → scenarios/...json
Spec modulu META (dict) və STEPS (list) verir. STEP: id, say, nav (section | {group, section|href}), chapter?, extra? (actions).
"""

import json
import os
import runpy
import sys

spec = runpy.run_path(sys.argv[1])
M, STEPS = spec["META"], spec["STEPS"]
PRIV = [
    "video.",
    "Demo",
    "Leyla Həsənova",
    "Həsənova Leyla",
    "Samir Quliyev",
    "Quliyev Samir",
    "Həsənli Tural",
    "Məmmədova Aysel",
    "Quliyeva Nərmin",
    "Rahimov",
    "İsmayılova Günay",
    "Əliyev Murad",
    "Seçin",
    "Hamısı",
] + M.get("allow", [])
steps = [
    {
        "id": "intro",
        "say": M["intro_say"],
        "actions": [
            {
                "card": {
                    "kicker": M["kicker"],
                    "title": M["title"],
                    "sub": M.get("sub", ""),
                    "toc": M["toc"],
                    "tocTitle": "Əsas məsuliyyətlər",
                }
            },
            {"wait": M.get("intro_ms", 14000)},
            {"card": None},
        ],
    }
]
for st in STEPS:
    acts = []
    if st.get("chapter") is not None:
        acts.append({"chapter": st["chapter"]})
    if st.get("goto"):
        acts.append({"goto": st["goto"]})
        acts.append({"wait": 1500})
    if st.get("nav"):
        acts.append({"nav": st["nav"]})
    acts += st.get("extra", [])
    steps.append({"id": st["id"], "say": st["say"], "actions": acts})
steps.append(
    {
        "id": "outro",
        "say": M["outro_say"],
        "actions": [
            {"chapter": ""},
            {"card": {"kicker": "Xülasə", "title": M["title"], "bullets": M["summary_bullets"]}},
            {"wait": 8000},
        ],
    }
)
sc = {
    "name": M["name"],
    "section": M["section"],
    "order": M["order"],
    "audience": M["audience"],
    "title": M["title"],
    "summary": M["summary"],
    "start": M.get("start", "/accounts/profile/"),
    "user": M["user"],
    "hide": ["#ai-fab", "#ai-bot-btn"],
    "css": "#__tut_chapter{top:86px!important;bottom:auto!important}",
    "privacy": {"selectors": M.get("privacy_selectors", ["tbody tr"]), "allow": PRIV},
    "steps": steps,
}
if M.get("users"):
    sc["users"] = M["users"]
out = os.path.join("scenarios", M["dir"], M["file"])
os.makedirs(os.path.dirname(out), exist_ok=True)
json.dump(sc, open(out, "w"), ensure_ascii=False, indent=1)
print(out, len(steps), "addım,", sum(len(s["say"]) for s in steps), "simvol")

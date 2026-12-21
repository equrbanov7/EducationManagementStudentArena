"""Kabinet filmlərini (tools/tutorials/out/kabinet-film) FAQ kataloquna rol videosu kimi yerləşdirir.

    python3 -m tools.tutorials.films.install            # yoxla və yaz
    python3 -m tools.tutorials.films.install --check    # yalnız fərqləri göstər

Film adı → kabinetin rol açarı. Video `apps/accounts/guide_media/tour-<rol>.mp4|vtt` adı ilə
kopyalanır, fəsillər `faq_media.json`-a, menyu bölmələri və icazə bayraqları `faq_tours.json`-a yazılır.
Bayraqlar köhnə quraşdırıcının qaydası ilədir (`role_tours/install.py`); istinad hesabında olmayan
bayraq atılır, çünki o halda videonu həmin rolun real işçisi heç görməzdi.
"""

import argparse
import json
import shutil
import subprocess
from pathlib import Path

from ..role_tours.install import replace_json, required_flags
from ..role_tours.recorded_permissions import chapter_flags
from ..role_tours.related import linked_lessons

ROOT = Path(__file__).resolve().parents[3]
FILMS = ROOT / "tools/tutorials/out/kabinet-film"
MODEL = Path("/Users/elvin/Developer/EMSArena/tools/tutorials/out/faq-model.json")
PROFILE = ROOT / "apps/accounts/views/profile"
MEDIA = ROOT / "apps/accounts/guide_media"

FILM_ROLES = {
    "telebe": "telebe",
    "muellim": "muellim",
    "laborant": "lab_assistant",
    "kafedra-mudiri": "chair_head",
    "tedris-rehberi": "teaching_office_head",
    "imtahan-rehberi": "exam_center_head",
    "dekan": "dean",
    "dekan-muavini": "vice_dean",
    "dekanliq-laboranti": "dean_office_assistant",
    "tyutor": "tutor",
    "koordinator": "program_coordinator",
    "kadrlar": "hr",
    "muhasib": "accountant",
    "telebe-xidmeti": "student_services",
    "rektor": "rector",
    "ikt-rehber": "ikt_rehber",
    "monitorinq": "monitoring_head",
    "monitorinq-emekdasi": "monitoring_staff",
    "imtahan-emekdasi": "exam_center_staff",
    "tedris-emekdasi": "teaching_office_staff",
    "rim-emekdasi": "rim_staff",
    "keyfiyyet-rehberi": "quality_control_head",
    "keyfiyyet-emekdasi": "quality_control_staff",
    "ecnebi-rehberi": "foreign_students_head",
    "ecnebi-emekdasi": "foreign_students_staff",
    "sobe-mudiri": "admin_unit_head",
}
LABELS = {"dean_office_assistant": "Dekanlıq laborantı"}
# Filmdə kabinetdən kənar səhifələr: kataloqda onların kabinet bölməsinin adı, yoxdursa menyu fəsli deyil.
OUTSIDE = {"journal": "external-journal", "exam-rooms": "external-rooms", "login": None}


def stamp(start):
    seconds = int(start)
    return f"{seconds // 60}:{seconds % 60:02d}"


def site_copy(source, target):
    """Sayt nüsxəsi: 1080p qalır, axın ~3 dəfə yüngüldür (videonu Django özü ötürür)."""
    if target.exists() and target.stat().st_mtime >= source.stat().st_mtime:
        return
    part = target.with_suffix(".part.mp4")
    command = ["nice", "-n", "15", "ffmpeg", "-v", "error", "-y", "-i", str(source), "-map", "0:v", "-map", "0:a",
               "-map", "0:s?", "-map_chapters", "0", "-c:v", "libx264", "-preset", "slow", "-crf", "28",
               "-tune", "animation", "-g", "150", "-pix_fmt", "yuv420p", "-threads", "5", "-c:a", "aac", "-b:a", "72k",
               "-c:s", "copy", "-movflags", "+faststart", str(part)]  # fmt: skip
    subprocess.run(command, check=True)
    part.replace(target)


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--check", action="store_true")
    parser.add_argument("--only", nargs="*", default=None)
    args = parser.parse_args()
    examples = json.loads((ROOT / "tools/tutorials/scenarios/faq-role-examples.json").read_text())
    model = json.loads(MODEL.read_text()) if MODEL.is_file() else {"roles": {}, "guides": []}
    tours = json.loads((PROFILE / "faq_tours.json").read_text())
    media = json.loads((PROFILE / "faq_media.json").read_text())
    for film, role in FILM_ROLES.items():
        if args.only is not None and film not in args.only:
            continue
        meta_path = FILMS / f"tour-{film}.meta.json"
        if not meta_path.is_file():
            print(f"{film}: film yoxdur, keçirəm")
            continue
        meta = json.loads(meta_path.read_text())
        key = "tour-" + role.replace("_", "-")
        chapters, sections = [], {}
        for chapter in meta["chapters"]:
            row = {k: chapter[k] for k in ("start", "title", "section", "menu") if k in chapter}
            if row["section"] in OUTSIDE:
                row["section"] = OUTSIDE[row["section"]] or row["section"]
                row["menu"] = row["menu"] and OUTSIDE[chapter["section"]] is not None
            row["time"] = stamp(chapter["start"])
            if row.get("menu"):
                sections[row["section"]] = chapter["title"]
                related = linked_lessons(role, row, model)
                if related:
                    row["related"], row["guide"] = related, related[0]["key"]
            chapters.append(row)
        example = examples.get(role)
        if example:
            flags = set(required_flags(role, sections, model, example, chapters)) if role in model["roles"] else set()
            flags |= chapter_flags(chapters)
            # RİM və imtahan mərkəzi heyətində bu ünvan mərkəzin öz qutusudur; dərs deyənlər filmi yenə görməlidir.
            flags.discard("faq_submit_own_questions")
            dropped = sorted(flags - set(example["capabilities"]))
            flags -= set(dropped)
            extra = sorted(set(sections) - set(example["sections"]) - {"faq", "dashboard"})
        else:
            flags, dropped, extra = set(), [], sorted(sections)
        old = tours.get(role, {})
        print(f"{film} → {key}: {len(chapters)} fəsil, {meta['duration']:.0f} s, bölmə {len(sections)}"
              f" (köhnə {len(old.get('sections', {}))}), bayraq {len(flags)}"
              + (f"\n   atılan bayraq: {dropped}" if dropped else "")
              + (f"\n   istinadda olmayan bölmə: {extra}" if extra else ""))  # fmt: skip
        tours[role] = {"label": old.get("label") or LABELS[role], "sections": sections, "required_flags": sorted(flags)}
        media[key] = {"duration": meta["duration"], "chapters": chapters}
        if not args.check:
            MEDIA.mkdir(exist_ok=True)
            site_copy(FILMS / f"tour-{film}.mp4", MEDIA / f"{key}.mp4")
            shutil.copy2(FILMS / f"tour-{film}.vtt", MEDIA / f"{key}.vtt")
    if not args.check:
        replace_json(PROFILE / "faq_tours.json", tours)
        replace_json(PROFILE / "faq_media.json", media)
        print(len(tours), "rol videosu,", len(media), "FAQ media açarı yazıldı")


if __name__ == "__main__":
    main()

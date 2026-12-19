"""«🧑‍💻 Kod icra serveri» workflow-unun seçimləri sətir olmalıdır (2026-12-19).

YAML 1.1-də çılpaq ``on``/``off`` boolean-a çevrilir; GitHub dispatch-i ``action=on``-u «siyahıda yoxdur» deyə rədd edirdi.
"""

from pathlib import Path

import yaml

WORKFLOW = Path(__file__).resolve().parents[1] / ".github" / "workflows" / "prod-coding-runner.yml"


def test_action_options_are_strings_matching_the_script():
    data = yaml.safe_load(WORKFLOW.read_text())
    dispatch = data[True]["workflow_dispatch"]  # «on:» açarının özü də YAML 1.1-də True-dur
    options = dispatch["inputs"]["action"]["options"]
    assert options == ["status", "on", "off", "smoke"]
    assert all(isinstance(option, str) for option in options)

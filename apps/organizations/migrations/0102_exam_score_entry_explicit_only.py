"""İmtahan balını YALNIZ İmtahan Mərkəzi (rəhbər + işçi) və RİM rəhbəri daxil edir — sahib 2026-12-20.

Sahib: «rektor, prorektor daxil edə bilməsin, ancaq İM mərkəzi və RİM rəhbəri edə bilsin». ``final_score.entry``
artıq ``*`` ilə VERİLMİR (``core.permissions.EXPLICIT_ONLY_PERMISSIONS``), ona görə:

* ``ikt_rehber`` (RİM rəhbəri) — açar ``*``-dan əlavə AÇIQ yazılır (əks halda bal ekranını itirərdi);
* ``rector`` / ``vice_rector`` / ``board_chair`` — açar və ``final_score.*`` açıq yazılıbsa (permission-editordan)
  çıxarılır; ``*`` toxunulmur (digər hər şey qalır);
* ``exam_center_head`` / ``exam_center_staff`` — açar onsuz da açıqdır (0101), toxunulmur.

İdempotentdir. Geri alma QƏSDƏN boşdur (sahib qərarı; lazım olsa permission-editordan).
"""

from django.db import migrations

_KEY = "final_score.entry"
_WILDCARD = "final_score.*"
_RIM_HEAD = "ikt_rehber"
_DENIED_ROLES = ("rector", "vice_rector", "board_chair")


def _roles(apps, schema_editor, *names):
    if schema_editor is not None and schema_editor.connection.vendor == "postgresql":
        schema_editor.execute("SELECT set_config('app.bypass_rls', 'on', true)")
    return apps.get_model("organizations", "Role").objects.filter(name__in=names)


def forward(apps, schema_editor):
    for role in _roles(apps, schema_editor, _RIM_HEAD).iterator():
        permissions = list(role.permissions or [])
        if _KEY in permissions or _WILDCARD in permissions:
            continue
        role.permissions = permissions + [_KEY]
        role.save(update_fields=["permissions"])
    for role in _roles(apps, schema_editor, *_DENIED_ROLES).iterator():
        permissions = list(role.permissions or [])
        remaining = [key for key in permissions if key not in (_KEY, _WILDCARD)]
        if len(remaining) != len(permissions):
            role.permissions = remaining
            role.save(update_fields=["permissions"])


class Migration(migrations.Migration):
    dependencies = [("organizations", "0101_rim_staff_no_exam_score_entry")]
    operations = [migrations.RunPython(forward, migrations.RunPython.noop)]

"""RİM əməkdaşı (``rim_staff``) imtahan balını daxil edə BİLMƏZ — sahib 2026-12-19.

Sahib: «RİM əməkdaşı imtahan balı daxil edə bilməsin. Ancaq imtahan mərkəzi rəhbəri, işçi (indi olduğu kimi), bir də
RİM rəhbəri edə bilsin.» «İmtahan balının daxil edilməsi» səthi (və eyni açarla qapılı yekun bal / təkrar bal /
köçürülmüş nəticələr) ``final_score.entry`` açarına baxır. ``exam.*`` bu açarı ƏHATƏ ETMİR (ayrıca prefiks,
``organizations.permissions``), ona görə RİM əməkdaşına açar yalnız AÇIQ yazılmış ``final_score.entry`` və ya
``final_score.*`` ilə keçə bilərdi (default şablonda heç vaxt olmayıb; permission-editordan verilmiş ola bilər).

* ``rim_staff`` — ``final_score.entry`` və ``final_score.*`` çıxarılır; digər açarlar (``exam.view/create/…``) qalır;
* ``ikt_rehber`` (RİM rəhbəri), ``exam_center_head`` (İM rəhbəri), ``exam_center_staff`` (İM işçisi) — açar ``*`` /
  ``final_score.*`` ilə əhatə olunmursa əlavə olunur (0031 / 0052 / 0084 ilə eyni; sahib: «İM rəhbəri və işçisi HƏR
  İKİSİ bal yaza bilməlidir» — permission-editordan təsadüfən çıxarılıbsa bərpa olunur). Hər üç rol ORGANIZATION
  əhatəlidir (bütün açılışlar); rolun digər açarlarına toxunulmur.

İdempotentdir. Geri alma QƏSDƏN boşdur: köhnə vəziyyət (açarın rolda olub-olmaması) tenantdan asılı idi və sahibin
qərarını geri qaytarmaq üçün açarı kor-koranə hamıya vermək olmaz — lazım olsa permission-editordan verilir.
"""

from django.db import migrations

_STAFF_ROLE = "rim_staff"
#: Açarı MÜTLƏQ daşımalı rollar — RİM rəhbəri + İmtahan Mərkəzinin rəhbəri və işçisi.
_ALLOWED_ROLES = ("ikt_rehber", "exam_center_head", "exam_center_staff")
_KEY = "final_score.entry"
_WILDCARD = "final_score.*"


def _roles(apps, schema_editor, *names):
    if schema_editor is not None and schema_editor.connection.vendor == "postgresql":
        schema_editor.execute("SELECT set_config('app.bypass_rls', 'on', true)")
    return apps.get_model("organizations", "Role").objects.filter(name__in=names)


def forward(apps, schema_editor):
    for role in _roles(apps, schema_editor, _STAFF_ROLE).iterator():
        permissions = list(role.permissions or [])
        remaining = [key for key in permissions if key not in (_KEY, _WILDCARD)]
        if len(remaining) != len(permissions):
            role.permissions = remaining
            role.save(update_fields=["permissions"])
    for role in _roles(apps, schema_editor, *_ALLOWED_ROLES).iterator():
        permissions = list(role.permissions or [])
        if _KEY in permissions or _WILDCARD in permissions or "*" in permissions:
            continue
        role.permissions = permissions + [_KEY]
        role.save(update_fields=["permissions"])


class Migration(migrations.Migration):
    dependencies = [("organizations", "0100_rim_staff_manage_academic")]
    operations = [migrations.RunPython(forward, migrations.RunPython.noop)]

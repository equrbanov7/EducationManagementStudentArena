from django.db import migrations, models


class Migration(migrations.Migration):

    dependencies = [
        ("applications", "0021_monitoring_unit_and_kind_20261212"),
    ]

    operations = [
        migrations.AddField(
            model_name="application",
            name="personal",
            field=models.BooleanField(default=False, editable=False),
        ),
    ]

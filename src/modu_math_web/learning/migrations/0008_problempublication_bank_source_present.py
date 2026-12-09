from django.db import migrations, models


class Migration(migrations.Migration):
    dependencies = [("learning", "0007_explicit_legacy_publications")]
    operations = [
        migrations.AddField(
            model_name="problempublication",
            name="bank_source_present",
            field=models.BooleanField(default=None, editable=False, null=True),
        ),
    ]

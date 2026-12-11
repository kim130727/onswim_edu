from django.db import migrations, models


class Migration(migrations.Migration):
    dependencies = [("learning", "0008_problempublication_bank_source_present")]
    operations = [
        migrations.AddField(
            model_name="problem",
            name="bank_sync_signature",
            field=models.CharField(blank=True, editable=False, max_length=64),
        ),
    ]

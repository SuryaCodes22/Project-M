from django.db import migrations


def delete_old_results(apps, schema_editor):
    """Remove analyses made by the old analyzer (they have no analyzer_version and an old result format)."""
    RepoAnalysis = apps.get_model('projects', 'RepoAnalysis')
    RepoAnalysis.objects.filter(analyzer_version='').delete()


class Migration(migrations.Migration):

    dependencies = [
        ('projects', '0004_repoanalysis_verdict'),
    ]

    operations = [
        migrations.RunPython(delete_old_results, migrations.RunPython.noop),
    ]

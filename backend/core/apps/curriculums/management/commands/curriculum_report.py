import json

from django.core.management.base import BaseCommand, CommandError

from apps.curriculums.builder.quality import format_report, report
from apps.curriculums.models import Curriculum


class Command(BaseCommand):
    help = "Quality report for a built curriculum (no AI). Pass a curriculum id, or --latest."

    def add_arguments(self, parser):
        parser.add_argument("curriculum_id", nargs="?")
        parser.add_argument("--latest", action="store_true", help="the most recent AI-built curriculum")
        parser.add_argument("--json", action="store_true")

    def handle(self, *args, **opts):
        qs = Curriculum.objects.filter(user_project__isnull=False).exclude(cache_key="")
        if opts["latest"]:
            curriculum = qs.order_by("-builds__created_at").first()
        elif opts["curriculum_id"]:
            curriculum = qs.filter(id=opts["curriculum_id"]).first()
        else:
            raise CommandError("Give a curriculum id or --latest.")
        if curriculum is None:
            raise CommandError("No built curriculum found.")
        result = report(curriculum)
        self.stdout.write(json.dumps(result, indent=2) if opts["json"] else format_report(result))

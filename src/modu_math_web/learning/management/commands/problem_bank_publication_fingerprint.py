"""Identify changes requiring a problem-bank publication without downloading problems."""

import os

from django.core.management.base import BaseCommand, CommandError
from django.db.models import Count, Max

from modu_math_web.learning.models import Problem
from modu_math_web.learning.services.problem_access import public_condition
from modu_math_web.problem_bank.pg_repository import PostgresRepository


class Command(BaseCommand):
    help = "Print the problem bank and public catalog change fingerprint."

    def handle(self, *args, **options):
        database_url = os.environ.get("PROBLEM_BANK_DATABASE_URL")
        if not database_url:
            raise CommandError("PROBLEM_BANK_DATABASE_URL is required.")
        bank = PostgresRepository(database_url).publication_fingerprint()
        public = Problem.objects.filter(public_condition()).aggregate(
            count=Count("pk"), latest=Max("publication__updated_at"),
        )
        latest = public["latest"].isoformat() if public["latest"] else ""
        self.stdout.write(f"{bank}/{public['count']}/{latest}")

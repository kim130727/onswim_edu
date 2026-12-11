"""Check that the review database can authorize protected Worker assets."""

from django.core.management import BaseCommand, CommandError

from modu_math_web.learning.services.review_store import ReviewStoreUnavailable, review_store


class Command(BaseCommand):
    help = "Verify the review detail authorization function and its role grants before deployment."

    def handle(self, *args, **options):
        try:
            with review_store() as cursor:
                cursor.execute("""
                    select
                        prosecdef and has_function_privilege('authenticated', oid, 'execute')
                        and not has_function_privilege('anon', oid, 'execute') as ready
                    from pg_catalog.pg_proc
                    where oid = to_regprocedure('public.review_can_read_detail(text,bigint,text)')
                """)
                row = cursor.fetchone()
        except ReviewStoreUnavailable as exc:
            raise CommandError(str(exc)) from exc
        if not row or not row["ready"]:
            raise CommandError("The review database is missing the protected detail function or role grants.")
        self.stdout.write("The review detail authorization function and role grants are ready.")

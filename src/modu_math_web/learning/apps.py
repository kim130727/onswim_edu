from django.apps import AppConfig


class LearningConfig(AppConfig):
    default_auto_field = "django.db.models.BigAutoField"
    name = "modu_math_web.learning"

    def ready(self) -> None:
        from django.db.models.signals import post_save
        from modu_math_web.learning.models import Problem, ProblemPublication
        from modu_math_web.learning.services.student_supabase_sync import (
            schedule_student_supabase_sync,
        )

        def _on_problem_saved(sender, instance, **kwargs):
            if getattr(instance, "pk", None):
                schedule_student_supabase_sync(int(instance.pk))

        def _on_publication_saved(sender, instance, **kwargs):
            pid = getattr(instance, "problem_id", None)
            if pid:
                schedule_student_supabase_sync(int(pid))

        post_save.connect(
            _on_problem_saved,
            sender=Problem,
            dispatch_uid="learning_problem_student_supabase_sync",
        )
        post_save.connect(
            _on_publication_saved,
            sender=ProblemPublication,
            dispatch_uid="learning_publication_student_supabase_sync",
        )

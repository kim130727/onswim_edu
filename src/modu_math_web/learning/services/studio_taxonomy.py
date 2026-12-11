"""Resolve scope keys from the same catalog fields used for practice units."""

from django.db.models import Case, CharField, F, IntegerField, Value, When
from django.db.models.fields.json import KeyTextTransform
from django.db.models.functions import Cast, Coalesce, Concat, NullIf, StrIndex, Substr, Trim


def _catalog_text(key):
    value = Trim(KeyTextTransform(key, "problem__catalog_data"), output_field=CharField())
    return NullIf(NullIf(value, Value("")), Value("null"))


def with_studio_taxonomy(queryset):
    course_id = r"^P[0-9]+_[12]_[0-9]{2}_"
    first_separator = StrIndex("problem__problem_id", Value("_"))
    semester_from_id = Case(
        When(problem__problem_id__regex=course_id, then=Substr("problem__problem_id", first_separator + 1, 1)),
        output_field=CharField(),
    )
    number_from_id = Case(
        When(problem__problem_id__regex=course_id, then=Substr("problem__problem_id", first_separator + 3, 2)),
        output_field=CharField(),
    )
    return queryset.alias(
        studio_subject=Coalesce(_catalog_text("subject"), Value("math"), output_field=CharField()),
        studio_unit_title=Coalesce(
            *(_catalog_text(key) for key in ("unit_topic", "unitTopic", "unit", "topic")),
            Value(""), output_field=CharField(),
        ),
        studio_semester=Substr(Coalesce(_catalog_text("semester"), semester_from_id), 1, 1),
        studio_unit_digits=Coalesce(_catalog_text("unitNumber"), _catalog_text("unit_number"), number_from_id),
    ).alias(
        studio_unit_number=Case(
            When(studio_unit_digits__regex=r"^[0-9]{1,8}$", then=Cast("studio_unit_digits", IntegerField())),
            output_field=IntegerField(),
        ),
    ).alias(
        studio_unit_key=Case(
            When(studio_unit_title="", then=Value("")),
            When(
                studio_semester__in=("1", "2"), studio_unit_number__isnull=False,
                then=Concat(
                    Value("unit:"), "studio_semester", Value(":"),
                    Case(
                        When(
                            studio_unit_number__lt=10,
                            then=Concat(Value("0"), Cast("studio_unit_number", CharField())),
                        ),
                        default=Cast("studio_unit_number", CharField()), output_field=CharField(),
                    ),
                    Value(":"), "studio_unit_title",
                ),
            ),
            When(
                studio_semester__in=("1", "2"),
                then=Concat(Value("unit:term:"), "studio_semester", Value(":"), "studio_unit_title"),
            ),
            default=Concat(Value("unit:other:"), "studio_unit_title"),
            output_field=CharField(),
        ),
    )

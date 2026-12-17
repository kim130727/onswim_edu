"""Management records live separately from authored DSL/problem contracts."""

import secrets

from django.conf import settings
from django.core.validators import MaxValueValidator, MinValueValidator
from django.db import models


def invite_code():
    return secrets.token_urlsafe(18)


class StudentProfile(models.Model):
    user = models.OneToOneField(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name="student_profile",
    )
    created_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        null=True,
        blank=True,
        on_delete=models.SET_NULL,
        related_name="registered_students",
    )
    created_at = models.DateTimeField(auto_now_add=True)


class Classroom(models.Model):
    teacher = models.ForeignKey(
        settings.AUTH_USER_MODEL, on_delete=models.PROTECT, related_name="classrooms"
    )
    name = models.CharField(max_length=120)
    invite_code = models.CharField(
        max_length=64, unique=True, default=invite_code, editable=False
    )
    archived = models.BooleanField(default=False)
    created_at = models.DateTimeField(auto_now_add=True)


class Enrollment(models.Model):
    classroom = models.ForeignKey(
        Classroom, on_delete=models.PROTECT, related_name="enrollments"
    )
    student = models.ForeignKey(
        StudentProfile, on_delete=models.PROTECT, related_name="enrollments"
    )
    status = models.CharField(
        max_length=16,
        choices=[
            ("pending", "승인 대기"),
            ("approved", "승인"),
            ("inactive", "비활성"),
        ],
        default="pending",
    )
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        constraints = [
            models.UniqueConstraint(
                fields=("classroom", "student"), name="enrollment_class_student_uniq"
            )
        ]
        indexes = [
            models.Index(
                fields=("student", "status"), name="enrollment_student_status_idx"
            )
        ]


class ProblemPublication(models.Model):
    problem = models.OneToOneField(
        "learning.Problem", on_delete=models.CASCADE, related_name="publication"
    )
    owner = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        null=True,
        blank=True,
        on_delete=models.PROTECT,
        related_name="authored_problems",
    )
    source_path = models.CharField(max_length=512, null=True, blank=True, unique=True)
    bank_source_present = models.BooleanField(null=True, default=None, editable=False)
    visibility = models.CharField(
        max_length=16,
        default="private",
        choices=[
            ("private", "나만 보기"),
            ("class", "선택한 클래스"),
            ("public", "모두에게 공개"),
        ],
    )
    classrooms = models.ManyToManyField(
        Classroom, blank=True, related_name="shared_problems"
    )
    allow_classroom_use = models.BooleanField(default=False)
    source_credit = models.CharField(max_length=500, blank=True)
    rights_note = models.CharField(max_length=1000, blank=True)
    rights_confirmed = models.BooleanField(default=False)
    status = models.CharField(
        max_length=16,
        choices=[
            ("draft", "초안"),
            ("review", "검수 중"),
            ("published", "사용 가능"),
            ("archived", "보관"),
        ],
        default="draft",
    )
    difficulty = models.PositiveSmallIntegerField(
        default=1, validators=[MinValueValidator(1), MaxValueValidator(5)]
    )
    updated_by = models.ForeignKey(
        settings.AUTH_USER_MODEL, null=True, on_delete=models.SET_NULL
    )
    updated_at = models.DateTimeField(auto_now=True)


class StudioProblemAssignment(models.Model):
    class Role(models.TextChoices):
        EDITOR = "editor", "Editor"
        REVIEWER = "reviewer", "Reviewer"

    publication = models.ForeignKey(ProblemPublication, on_delete=models.CASCADE, related_name="studio_assignments")
    user = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name="studio_problem_assignments")
    role = models.CharField(max_length=12, choices=Role.choices)
    active = models.BooleanField(default=True)
    updated_by = models.ForeignKey(settings.AUTH_USER_MODEL, null=True, on_delete=models.SET_NULL, related_name="+")
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        constraints = [
            models.UniqueConstraint(fields=("publication", "user", "role"), name="studio_unique_problem_role"),
        ]
        indexes = [models.Index(fields=("user", "role", "active"), name="studio_user_role_active_idx")]


class StudioProblemGroup(models.Model):
    name = models.CharField(max_length=120, unique=True)
    publications = models.ManyToManyField(ProblemPublication, related_name="studio_groups", blank=True)
    active = models.BooleanField(default=True)
    updated_by = models.ForeignKey(settings.AUTH_USER_MODEL, null=True, on_delete=models.SET_NULL, related_name="+")
    updated_at = models.DateTimeField(auto_now=True)


class StudioScopeAssignment(models.Model):
    user = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name="studio_scope_assignments")
    role = models.CharField(max_length=12, choices=StudioProblemAssignment.Role.choices)
    subject = models.CharField(max_length=32, blank=True, default="")
    grade = models.PositiveSmallIntegerField(default=0)
    language = models.CharField(max_length=16, blank=True, default="")
    unit = models.CharField(max_length=255, blank=True, default="")
    group = models.ForeignKey(StudioProblemGroup, on_delete=models.PROTECT, null=True, blank=True)
    active = models.BooleanField(default=True)
    updated_by = models.ForeignKey(settings.AUTH_USER_MODEL, null=True, on_delete=models.SET_NULL, related_name="+")
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        constraints = [
            models.UniqueConstraint(
                fields=("user", "role", "subject", "grade", "language", "unit"),
                condition=models.Q(group__isnull=True), name="studio_unique_scope_role",
            ),
            models.UniqueConstraint(
                fields=("user", "role", "subject", "grade", "language", "unit", "group"),
                condition=models.Q(group__isnull=False), name="studio_unique_group_scope_role",
            ),
            models.CheckConstraint(
                check=(~models.Q(subject="") | models.Q(grade__gt=0) | ~models.Q(language="") | models.Q(group__isnull=False))
                & models.Q(grade__lte=12)
                & (models.Q(unit="") | (~models.Q(subject="") & models.Q(grade__gt=0))),
                name="studio_scope_has_filter",
            ),
        ]


class StudioTranslationLink(models.Model):
    source = models.ForeignKey(ProblemPublication, on_delete=models.CASCADE, related_name="studio_translations")
    translation = models.OneToOneField(ProblemPublication, on_delete=models.CASCADE, related_name="studio_translation")
    source_revision = models.PositiveBigIntegerField(null=True, blank=True)
    translation_revision = models.PositiveBigIntegerField(null=True, blank=True)
    reviewed_by = models.ForeignKey(settings.AUTH_USER_MODEL, null=True, on_delete=models.SET_NULL, related_name="+")
    updated_at = models.DateTimeField(auto_now=True)


class StudioEditLease(models.Model):
    publication = models.OneToOneField(ProblemPublication, on_delete=models.CASCADE, related_name="studio_edit_lease")
    user = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name="+")
    session = models.UUIDField()
    expires_at = models.DateTimeField()
    updated_at = models.DateTimeField(auto_now=True)


class StudioReleaseRecord(models.Model):
    build_id = models.CharField(max_length=100, unique=True)
    manifest_version = models.CharField(max_length=64)
    restores_build_id = models.CharField(max_length=100, blank=True)
    problem_count = models.PositiveIntegerField()
    review_problem_count = models.PositiveIntegerField()
    prepared_at = models.DateTimeField()
    web_prepared_at = models.DateTimeField(null=True)
    student_applied_at = models.DateTimeField(null=True)
    student_web_verified_at = models.DateTimeField(null=True)
    student_web_url = models.URLField(blank=True)
    review_registered_at = models.DateTimeField(null=True)

    class Meta:
        ordering = ("-prepared_at", "-pk")


class StudioSettings(models.Model):
    max_revisions_per_problem = models.PositiveSmallIntegerField(
        default=10, validators=[MinValueValidator(1), MaxValueValidator(100)]
    )
    snapshot_interval = models.PositiveSmallIntegerField(
        default=5, validators=[MinValueValidator(1), MaxValueValidator(50)]
    )
    rejected_retention_days = models.PositiveSmallIntegerField(
        default=90, validators=[MinValueValidator(1), MaxValueValidator(3650)]
    )
    autosave_interval_seconds = models.PositiveSmallIntegerField(
        default=30, validators=[MinValueValidator(10), MaxValueValidator(600)]
    )
    edit_lease_seconds = models.PositiveSmallIntegerField(
        default=90, validators=[MinValueValidator(30), MaxValueValidator(1800)]
    )
    allow_self_approval = models.BooleanField(default=True)
    db_warning_threshold_mb = models.PositiveIntegerField(
        default=500, validators=[MinValueValidator(1), MaxValueValidator(100000)]
    )
    updated_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        null=True,
        blank=True,
        on_delete=models.SET_NULL,
        related_name="+",
    )
    updated_at = models.DateTimeField(auto_now=True)

    @classmethod
    def current(cls):
        obj, _ = cls.objects.select_related("updated_by").get_or_create(pk=1)
        return obj


class StudioAuditLog(models.Model):
    actor = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        null=True,
        blank=True,
        on_delete=models.SET_NULL,
        related_name="+",
    )
    action = models.CharField(max_length=64)
    editor_id = models.CharField(max_length=255, blank=True, default="")
    revision = models.PositiveBigIntegerField(null=True, blank=True)
    detail = models.JSONField(default=dict, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ("-created_at", "-pk")
        indexes = [
            models.Index(fields=("-created_at",), name="studio_audit_recent_idx"),
            models.Index(fields=("action", "-created_at"), name="studio_audit_action_idx"),
        ]


class ReviewTeacherIdentity(models.Model):
    reviewer_id = models.UUIDField(primary_key=True, editable=False)
    user = models.OneToOneField(settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name="review_teacher_identity")


class ProblemSet(models.Model):
    owner = models.ForeignKey(
        settings.AUTH_USER_MODEL, on_delete=models.PROTECT, related_name="problem_sets"
    )
    title = models.CharField(max_length=160)
    description = models.TextField(blank=True)
    version = models.PositiveIntegerField(default=1)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)


class ProblemSetItem(models.Model):
    problem_set = models.ForeignKey(
        ProblemSet, on_delete=models.CASCADE, related_name="items"
    )
    problem = models.ForeignKey("learning.Problem", on_delete=models.PROTECT)
    position = models.PositiveIntegerField()

    class Meta:
        ordering = ("position",)
        constraints = [
            models.UniqueConstraint(
                fields=("problem_set", "position"), name="set_item_position_uniq"
            )
        ]


class Assignment(models.Model):
    owner = models.ForeignKey(
        settings.AUTH_USER_MODEL, on_delete=models.PROTECT, related_name="assignments"
    )
    problem_set = models.ForeignKey(
        ProblemSet, on_delete=models.PROTECT, related_name="assignments"
    )
    source_version = models.PositiveIntegerField()
    title = models.CharField(max_length=160)
    starts_at = models.DateTimeField(null=True, blank=True)
    due_at = models.DateTimeField(null=True, blank=True)
    max_attempts = models.PositiveSmallIntegerField(
        default=1, validators=[MinValueValidator(1), MaxValueValidator(20)]
    )
    release_policy = models.CharField(
        max_length=24,
        default="after_submission",
        choices=[
            ("immediate", "풀이 후"),
            ("after_submission", "과제 제출 후"),
            ("after_due", "마감 후"),
            ("never", "비공개"),
        ],
    )
    status = models.CharField(
        max_length=16,
        default="active",
        choices=[("active", "진행"), ("closed", "종료"), ("cancelled", "취소")],
    )
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        constraints = [
            models.CheckConstraint(
                check=models.Q(max_attempts__gte=1, max_attempts__lte=20),
                name="assignment_attempt_range",
            ),
            models.CheckConstraint(
                check=models.Q(starts_at__isnull=True)
                | models.Q(due_at__isnull=True)
                | models.Q(due_at__gt=models.F("starts_at")),
                name="assignment_date_order",
            ),
        ]
        indexes = [
            models.Index(
                fields=("owner", "status", "due_at"), name="assignment_owner_status_idx"
            )
        ]


class AssignmentItem(models.Model):
    assignment = models.ForeignKey(
        Assignment, on_delete=models.PROTECT, related_name="items"
    )
    problem = models.ForeignKey("learning.Problem", on_delete=models.PROTECT)
    position = models.PositiveIntegerField()
    # Immutable after creation; never exposed through a writable serializer.
    public_content = models.JSONField(default=dict)
    answer = models.JSONField(default=dict)
    solution = models.JSONField(default=dict)
    hints = models.JSONField(default=list)
    concepts = models.JSONField(default=list)

    class Meta:
        ordering = ("position",)
        constraints = [
            models.UniqueConstraint(
                fields=("assignment", "position"), name="assignment_item_position_uniq"
            )
        ]


class AssignmentRecipient(models.Model):
    assignment = models.ForeignKey(
        Assignment, on_delete=models.PROTECT, related_name="recipients"
    )
    student = models.ForeignKey(
        StudentProfile, on_delete=models.PROTECT, related_name="assignment_recipients"
    )
    submitted_at = models.DateTimeField(null=True, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        constraints = [
            models.UniqueConstraint(
                fields=("assignment", "student"), name="assignment_recipient_uniq"
            )
        ]
        indexes = [
            models.Index(
                fields=("student", "submitted_at"), name="recipient_student_submit_idx"
            )
        ]


class AssignmentProgress(models.Model):
    hint_count = models.PositiveSmallIntegerField(
        default=0, validators=[MaxValueValidator(10)]
    )
    recipient = models.ForeignKey(
        AssignmentRecipient, on_delete=models.PROTECT, related_name="progress"
    )
    item = models.ForeignKey(AssignmentItem, on_delete=models.PROTECT)
    answer = models.JSONField(null=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        constraints = [
            models.CheckConstraint(
                check=models.Q(hint_count__lte=10), name="assignment_hint_count_range"
            ),
            models.UniqueConstraint(
                fields=("recipient", "item"), name="assignment_progress_item_uniq"
            ),
        ]


class StudioSourceProblem(models.Model):
    """Pre-authoring source image record linked to an authored problem after creation."""

    AUTHORING_STATUSES = [
        ("unwritten", "미작성"),
        ("unreviewed", "미검토"),
        ("needs_fix", "수정"),
        ("done", "완료"),
    ]
    WORK_STATES = [
        ("idle", "Idle"),
        ("claimed", "Claimed"),
        ("in_progress", "In Progress"),
        ("mcp_running", "MCP Running"),
        ("build_failed", "Build Failed"),
    ]
    LICENSE_STATUSES = [
        ("unverified", "Unverified"),
        ("internal", "Internal"),
        ("licensed", "Licensed"),
        ("public", "Public"),
        ("restricted", "Restricted"),
    ]

    editor_id = models.CharField(max_length=512, null=True, blank=True, db_index=True)
    title = models.CharField(max_length=255, default="", blank=True)
    subject = models.CharField(max_length=64, default="수학", blank=True)
    grade = models.CharField(max_length=64, default="", blank=True)
    semester = models.CharField(max_length=32, default="", blank=True)
    unit = models.CharField(max_length=128, default="", blank=True)
    language = models.CharField(max_length=16, default="ko")

    image_key = models.CharField(max_length=256)
    thumbnail_key = models.CharField(max_length=256)
    image_hash = models.CharField(max_length=64, unique=True)
    thumbnail_hash = models.CharField(max_length=64, default="", blank=True)
    original_hash = models.CharField(max_length=64, default="", blank=True, db_index=True)
    compression_mode = models.CharField(max_length=16, default="lossless")
    image_width = models.PositiveIntegerField(default=0)
    image_height = models.PositiveIntegerField(default=0)
    image_size = models.PositiveIntegerField(default=0)
    thumbnail_size = models.PositiveIntegerField(default=0)

    source_reference = models.CharField(max_length=512, default="", blank=True)
    license_status = models.CharField(max_length=32, choices=LICENSE_STATUSES, default="unverified")
    authoring_status = models.CharField(max_length=24, choices=AUTHORING_STATUSES, default="unwritten")
    work_state = models.CharField(max_length=24, choices=WORK_STATES, default="idle")

    assigned_to = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        null=True,
        blank=True,
        on_delete=models.SET_NULL,
        related_name="assigned_source_problems",
    )
    claimed_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        null=True,
        blank=True,
        on_delete=models.SET_NULL,
        related_name="claimed_source_problems",
    )
    claimed_at = models.DateTimeField(null=True, blank=True)
    claim_expires_at = models.DateTimeField(null=True, blank=True)

    # Reserved for multi-problem page splitting without future schema migrations.
    parent_source = models.ForeignKey(
        "self",
        null=True,
        blank=True,
        on_delete=models.SET_NULL,
        related_name="cropped_children",
    )
    crop_box = models.JSONField(null=True, blank=True)

    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        indexes = [
            models.Index(
                fields=("authoring_status", "grade", "unit", "id"),
                name="studio_src_status_filter_idx",
            ),
            models.Index(
                fields=("language", "authoring_status", "-id"),
                name="studio_src_lang_status_idx",
            ),
            models.Index(
                fields=("subject", "grade", "semester", "unit"),
                name="studio_src_curriculum_idx",
            ),
        ]
        ordering = ("-id",)

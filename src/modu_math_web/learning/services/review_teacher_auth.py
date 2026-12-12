"""Link active review-app identities to separate, limited Django teacher accounts."""

import json
import os
from urllib.error import HTTPError, URLError
from urllib.parse import urlsplit
from urllib.request import HTTPRedirectHandler, Request, build_opener
from uuid import UUID, uuid4

from django.contrib.auth import get_user_model
from django.contrib.auth.models import Group
from django.core.cache import cache
from django.db import IntegrityError, transaction

from ..models import ReviewTeacherIdentity
from .review_store import LATEST_BUILD, review_store


class ReviewLoginRejected(Exception):
    pass


class ReviewLoginUnavailable(Exception):
    pass


class _NoRedirect(HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        return None


def verify_review_credentials(email, password):
    origin = os.environ.get("REVIEW_SUPABASE_URL", "").strip().rstrip("/")
    key = os.environ.get("REVIEW_SUPABASE_PUBLISHABLE_KEY", "").strip()
    try:
        host = urlsplit(origin)
        if host.scheme != "https" or not host.hostname or host.username or host.password or host.path or host.query or host.fragment or not key:
            raise ReviewLoginUnavailable
        request = Request(
            f"{origin}/auth/v1/token?grant_type=password",
            data=json.dumps({"email": email, "password": password}).encode(),
            headers={"apikey": key, "Content-Type": "application/json", "Accept": "application/json"},
        )
        with build_opener(_NoRedirect()).open(request, timeout=8) as response:
            verified = json.loads(response.read(65536))
        identity = verified["user"]
        if (
            not verified.get("access_token") or not identity.get("email") or not identity.get("email_confirmed_at")
            or identity.get("is_anonymous")
            or any(factor.get("status") == "verified" for factor in (identity.get("factors") or ()))
        ):
            raise ReviewLoginRejected
        return UUID(identity["id"]), identity["email"]
    except HTTPError as exc:
        if exc.code in (400, 401, 403, 422):
            raise ReviewLoginRejected from exc
        raise ReviewLoginUnavailable from exc
    except (OSError, URLError, ValueError, KeyError, TypeError, AttributeError) as exc:
        raise ReviewLoginUnavailable from exc


def active_reviewer(reviewer_id, *, fresh=False):
    key = f"editor-reviewer-profile:v1:{reviewer_id}"
    profile = None if fresh else cache.get(key)
    if profile is None:
        with review_store() as db:
            db.execute("select display_name from public.review_reviewers where id = %s and active", (reviewer_id,))
            profile = db.fetchone() or False
        cache.set(key, profile, timeout=60)
    return profile


def reviewable_problem_keys(reviewer_id, *, db=None):
    if db is None:
        with review_store() as cursor:
            return reviewable_problem_keys(reviewer_id, db=cursor)
    db.execute(
        f"""
        select item.problem_key, item.language
        from public.review_build_items item
        join public.review_reviewers reviewer on reviewer.id = %s and reviewer.active
        where item.build_id = ({LATEST_BUILD})
          and (reviewer.can_review_all or exists (
              select 1 from public.review_assignments assignment
              where assignment.reviewer_id = reviewer.id
                and assignment.problem_key = item.problem_key
                and assignment.language = item.language
                and assignment.version = item.version
          ))
        """,
        (reviewer_id,),
    )
    return {(row["problem_key"], row["language"]) for row in db.fetchall()}


def linked_teacher(reviewer_id, email, display_name):
    identities = ReviewTeacherIdentity.objects.select_related("user")
    existing = identities.filter(pk=reviewer_id).first()
    if existing:
        return existing.user
    try:
        with transaction.atomic():
            user = get_user_model().objects.create_user(
                username=f"reviewer_{uuid4().hex}", email=email, first_name=display_name[:150],
            )
            teachers, _ = Group.objects.get_or_create(name="modu_teachers")
            user.groups.add(teachers)
            ReviewTeacherIdentity.objects.create(reviewer_id=reviewer_id, user=user)
            return user
    except IntegrityError:
        existing = identities.filter(pk=reviewer_id).first()
        if existing:
            return existing.user
        raise

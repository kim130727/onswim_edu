from datetime import timedelta

from django.utils import timezone
from rest_framework.authentication import TokenAuthentication
from rest_framework.exceptions import AuthenticationFailed

from .services.review_store import ReviewStoreUnavailable
from .services.review_teacher_auth import active_reviewer

REVIEW_TEACHER_TOKEN_LIFETIME = timedelta(hours=1)


class EditorTokenAuthentication(TokenAuthentication):
    def authenticate_credentials(self, key):
        model = self.get_model()
        try:
            token = model.objects.select_related("user", "user__review_teacher_identity").get(key=key)
        except model.DoesNotExist as exc:
            raise AuthenticationFailed("Invalid token.") from exc
        if not token.user.is_active:
            raise AuthenticationFailed("User inactive or deleted.")
        identity = getattr(token.user, "review_teacher_identity", None)
        if identity:
            if token.user.is_staff or token.user.is_superuser:
                raise AuthenticationFailed("Invalid linked review teacher role.")
            if token.created + REVIEW_TEACHER_TOKEN_LIFETIME <= timezone.now():
                raise AuthenticationFailed("Review teacher session expired.")
            try:
                if not active_reviewer(identity.reviewer_id):
                    raise AuthenticationFailed("Review teacher access is inactive.")
            except ReviewStoreUnavailable as exc:
                raise AuthenticationFailed("Review teacher access could not be confirmed.") from exc
        return token.user, token

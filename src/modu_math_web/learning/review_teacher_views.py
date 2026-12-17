from django.contrib.auth import get_user_model
from django.db import transaction
from django.utils import timezone
from rest_framework import permissions
from rest_framework.authtoken.models import Token
from rest_framework.response import Response
from rest_framework.throttling import AnonRateThrottle
from rest_framework.views import APIView

from .authentication import REVIEW_TEACHER_TOKEN_LIFETIME
from .platform_permissions import is_manager
from .serializers import ReviewTeacherLoginSerializer
from .services.review_store import ReviewStoreUnavailable
from .services.review_teacher_auth import (
    ReviewLoginRejected, ReviewLoginUnavailable, active_reviewer, linked_teacher, verify_review_credentials,
)


class ReviewTeacherLoginThrottle(AnonRateThrottle):
    scope = "review_teacher_login"
    rate = "10/min"


class ReviewTeacherLoginView(APIView):
    authentication_classes = ()
    permission_classes = (permissions.AllowAny,)
    throttle_classes = (ReviewTeacherLoginThrottle,)

    def post(self, request):
        values = ReviewTeacherLoginSerializer(data=request.data)
        values.is_valid(raise_exception=True)
        try:
            reviewer_id, email = verify_review_credentials(**values.validated_data)
            reviewer = active_reviewer(reviewer_id, fresh=True)
        except ReviewLoginRejected:
            return Response({"detail": "검토앱 이메일과 비밀번호를 확인해 주세요."}, status=400)
        except (ReviewLoginUnavailable, ReviewStoreUnavailable):
            return Response({"detail": "검토앱 로그인을 확인할 수 없습니다. 잠시 후 다시 시도해 주세요."}, status=503)
        if not reviewer:
            return Response({"detail": "활성 검토자 계정이 필요합니다."}, status=403)

        user = linked_teacher(reviewer_id, email, reviewer["display_name"])
        with transaction.atomic():
            user = get_user_model().objects.select_for_update().get(pk=user.pk)
            if not is_manager(user) or user.is_staff or user.is_superuser:
                return Response({"detail": "연동된 교사 계정의 권한을 확인해 주세요."}, status=403)
            token, _ = Token.objects.get_or_create(user=user)
            if token.created + (REVIEW_TEACHER_TOKEN_LIFETIME / 2) <= timezone.now():
                token.delete()
                token = Token.objects.create(user=user)
        response = Response({"token": token.key, "user": {
            "id": user.pk, "username": user.username, "email": user.email, "is_staff": False, "role": "teacher",
        }})
        response["Cache-Control"] = "no-store"
        return response

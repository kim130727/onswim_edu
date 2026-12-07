import re

import pytest
from django.contrib.auth import get_user_model
from django.test import Client, override_settings
from rest_framework.authtoken.models import Token


@pytest.mark.django_db
@override_settings(DEBUG=True, ALLOWED_HOSTS=["*"])
def test_local_editor_login_requires_local_configuration_and_manager(monkeypatch):
    login_path = "/editor-konva/local-login/"
    origin = "http://localhost:8080"
    client = Client(enforce_csrf_checks=True, HTTP_HOST="localhost:8080")
    user = get_user_model().objects.create_user(
        "editor", password="test-editor-password", is_staff=True
    )
    monkeypatch.setenv("MODU_WEB_PORT", "8080")
    monkeypatch.setenv("MODU_LOCAL_EDITOR_USERNAME", user.username)
    monkeypatch.setenv("MODU_LOCAL_EDITOR_PASSWORD", "test-editor-password")
    monkeypatch.delenv("MODU_LOCAL_EDITOR_LOGIN", raising=False)
    assert b"data-local-login-csrf" not in client.get("/editor-konva/").content

    monkeypatch.setenv("MODU_LOCAL_EDITOR_LOGIN", "true")
    page = client.get("/editor-konva/")
    csrf = re.search(rb'data-local-login-csrf="([^"]+)"', page.content).group(1).decode()
    assert client.post(login_path, HTTP_ORIGIN=origin).status_code == 403
    assert client.post(login_path, HTTP_ORIGIN="https://example.com", HTTP_X_CSRFTOKEN=csrf).status_code == 403
    assert client.post(
        login_path, HTTP_HOST="192.0.2.10:8080",
        HTTP_ORIGIN="http://192.0.2.10:8080", HTTP_X_CSRFTOKEN=csrf,
    ).status_code == 404

    response = client.post(login_path, HTTP_ORIGIN=origin, HTTP_X_CSRFTOKEN=csrf)
    assert response.status_code == 200
    assert response.json() == {"token": Token.objects.get(user=user).key}
    assert "no-store" in response.headers["Cache-Control"]

    user.is_staff = False
    user.save(update_fields=["is_staff"])
    assert client.post(login_path, HTTP_ORIGIN=origin, HTTP_X_CSRFTOKEN=csrf).status_code == 403

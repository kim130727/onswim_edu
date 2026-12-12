from contextlib import nullcontext
from types import SimpleNamespace

import pytest
from django.contrib.auth.models import Group, User
from rest_framework.test import APIClient

from modu_math.dsl.localization import localize_grouped_review
from modu_math_web.problem_bank import studio_locales as locales
from modu_math_web.problem_bank.repository import Conflict
from tools.studio_uk_catalog import answer_ids, editable, source_unit


def test_only_korean_prose_can_be_edited():
    module = SimpleNamespace(SEMANTIC_OVERRIDE={
        "metadata": {"question": "새 문제", "instruction": "2 × 3"},
        "answer": {"text": "정답"},
    })
    key = "semantic.metadata.question"
    rows = editable(module, {key: {"source": "이전 문제", "translation": "Старе"}})
    assert rows == {key: {"source": "새 문제", "translation": ""}}
    for invalid in ({"semantic.answer.text": "X"}, {key: ""}, {key: 1}, {}):
        with pytest.raises(ValueError):
            locales.edit_strings(rows, invalid)
    assert locales.edit_strings(rows, {key: "Нове"})[key]["translation"] == "Нове"
    assert rows[key]["translation"] == ""


def test_source_unit_and_answer_identity():
    unit = source_unit("ko/초등학교 3학년/2학기_03단원_원/p.dsl.py")
    assert unit == dict(grade=3, semester=2, number=3, topic="원", label="Коло")
    assert answer_ids({"answer_key": [], "value": 2}) == [2]
    assert answer_ids({"answer_key": ["23"]}) != answer_ids({"answer_key": ["24"]})
    review = {"mode": "grouped_choice", "groups": [
        {"id": "g", "choices": ["가", "나"], "correct_index": 1, "label": "문제"},
    ]}
    entries = {
        "semantic.domain.objects.a.label": {"source": "가", "translation": "А"},
        "semantic.domain.objects.b.label": {"source": "나", "translation": "Б"},
        "review.groups.g.label": {"source": "문제", "translation": "Завдання"},
    }
    result = localize_grouped_review(review, entries)
    assert result["groups"][0] == dict(id="g", choices=["А", "Б"], correct_index=1, label="Завдання")
    assert review["groups"][0]["choices"] == ["가", "나"]
    entries["semantic.domain.objects.b.label"]["translation"] = "А"
    with pytest.raises(ValueError):
        localize_grouped_review(review, entries)


def test_stale_source_and_concurrent_update_are_rejected(monkeypatch):
    db = SimpleNamespace(execute=lambda *args: SimpleNamespace(
        fetchall=lambda: [{"source_revision": 2}], fetchone=lambda: {"source_revision": 1},
    ))
    with pytest.raises(Conflict):
        locales.read_draft(db, "uk/p")
    repo = SimpleNamespace(connection=lambda **kwargs: nullcontext(db))
    monkeypatch.setattr(locales, "read_draft", lambda *a, **kw: ({}, {"id": 2}))
    with pytest.raises(Conflict):
        locales.catalog(repo, "uk/p", "admin", {"version": 1})


@pytest.mark.django_db
def test_hosted_admin_only(settings, monkeypatch):
    settings.STUDIO_HOSTED_WORKFLOW = True
    monkeypatch.setenv("PROBLEM_BANK_DATABASE_URL", "postgresql://localhost:1/test")
    monkeypatch.setattr(locales, "catalog", lambda repo, key, user, update: {"id": key, "patch": update})
    url = "/api/editor/studio/problems/uk/p.dsl.py/locale/"
    client = APIClient()
    teacher = User.objects.create_user("teacher")
    teacher.groups.add(Group.objects.get_or_create(name="modu_teachers")[0])
    client.force_authenticate(teacher)
    assert client.get(url).status_code == 403
    client.force_authenticate(User.objects.create_user("admin", is_staff=True))
    assert client.get(url).data["id"] == "uk/p.dsl.py"
    assert client.patch(url, {"version": 2}, format="json").data["patch"] == {"version": 2}
    assert client.get(url.replace("/uk/", "/ko/")).status_code == 404
    settings.STUDIO_HOSTED_WORKFLOW = False
    assert client.get(url).status_code == 404

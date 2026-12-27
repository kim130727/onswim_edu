from __future__ import annotations

import pytest
from django.contrib.auth import get_user_model
from rest_framework.test import APIClient

from modu_math_web.problem_bank.editor_core import compile_author_spec
from modu_math_web.problem_bank.studio_revisions import StudioRevisionStore


def _pattern_block_spec() -> dict:
    return {
        "title": "모양 조각으로 다각형 만들기 (O/X)",
        "prompt": "모양 조각을 여러 번 사용하여 다음 모양을 만들 수 있으면 ○, 그렇지 않으면 ×를 선택하세요.",
        "problem_type": "ox_choice",
        "canvas": {"width": 900, "height": 620},
        "slots": [
            {
                "id": "slot.question",
                "kind": "text_box",
                "text": "모양 조각을 여러 번 사용하여 다음 모양을 만들 수 있으면 ○, 그렇지 않으면 ×를 선택하세요.",
                "semantic_role": "question",
                "x": 40,
                "y": 24,
                "width": 820,
                "height": 68,
                "font_size": 24,
                "line_height": 1.35,
            },
            {
                "id": "slot.pieces_box",
                "kind": "rect",
                "x": 40,
                "y": 110,
                "width": 820,
                "height": 132,
                "rx": 10,
                "ry": 10,
                "fill": "#FFFFFF",
                "stroke": "#F59E0B",
                "stroke_width": 2.0,
            },
            {
                "id": "slot.piece_ga",
                "kind": "polygon",
                "points": [[74, 176], [96, 138], [140, 138], [162, 176], [140, 214], [96, 214]],
                "fill": "#FDE047",
                "stroke": "#A16207",
                "stroke_width": 1.6,
            },
            {
                "id": "slot.label_ga",
                "kind": "text",
                "text": "가",
                "x": 118,
                "y": 183,
                "font_size": 20,
                "align": "center",
                "anchor": "middle",
                "fill": "#1E293B",
            },
            {
                "id": "slot.target_area",
                "kind": "rect",
                "x": 220,
                "y": 260,
                "width": 460,
                "height": 240,
                "fill": "none",
                "stroke": "none",
            },
            {
                "id": "slot.target_silhouette",
                "kind": "polygon",
                "points": [[320, 382], [414, 328], [441, 281], [495, 281], [468, 328], [515, 355], [562, 328], [562, 436], [515, 409], [468, 436], [495, 483], [441, 483], [414, 436]],
                "fill": "#FFFFFF",
                "stroke": "#1E293B",
                "stroke_width": 2.2,
            },
            {
                "id": "slot.choices",
                "kind": "choice",
                "choices": ["○", "×"],
                "answer_key": ["○"],
                "multiple_select": False,
            },
        ],
        "answer": {
            "value": "○",
            "choices": [
                {"id": "choice.O", "label": "○", "text": "○"},
                {"id": "choice.X", "label": "×", "text": "×"},
            ],
            "answer_key": [{"blank_id": "slot.choices", "value": "○", "unit": ""}],
        },
    }


def test_compile_author_spec_builds_valid_artifacts_and_svg():
    artifacts = compile_author_spec("S3_초등_4_007866", _pattern_block_spec())
    assert artifacts["layout"]["problem_id"] == "S3_초등_4_007866"
    # Duplicate OX choice slot is suppressed from canvas by default while answer contract is preserved
    assert len(artifacts["layout"]["slots"]) == 6
    assert not any(s["kind"] == "choice" for s in artifacts["layout"]["slots"])
    assert "<svg" in artifacts["svg"]
    assert "<polygon" in artifacts["svg"]
    assert artifacts["semantic"]["answer"]["value"] == "○"
    assert artifacts["solvable"]["target"]["type"] == "multiple_choice"

    # Explicit opt-in still renders choice slot on canvas
    explicit = compile_author_spec(
        "S3_초등_4_007866", {**_pattern_block_spec(), "render_choices_on_canvas": True}
    )
    assert len(explicit["layout"]["slots"]) == 7
    assert any(s["kind"] == "choice" for s in explicit["layout"]["slots"])


@pytest.mark.django_db
def test_studio_author_draft_endpoint_saves_draft_and_enforces_version(tmp_path, monkeypatch):
    User = get_user_model()
    admin = User.objects.create_superuser("studio_author_admin", "admin@example.com", "pass1234")
    client = APIClient()
    client.force_authenticate(user=admin)

    store = StudioRevisionStore(tmp_path / "studio.sqlite", initialize=True)
    editor_id = "ko/drafts/S3_초등_4_007866.dsl.py"
    baseline = compile_author_spec("S3_초등_4_007866", _pattern_block_spec())
    store.seed_approved(editor_id, baseline, actor="seed", reason="initial")

    from modu_math_web.editor.studio_views import StudioSource

    monkeypatch.setattr("modu_math_web.editor.studio_views._store", lambda hosted=True: store)
    monkeypatch.setattr(
        "modu_math_web.editor.studio_views._workflow_source",
        lambda request, eid, edit=True: (
            editor_id,
            StudioSource(path=editor_id, problem_id="S3_초등_4_007866", language="ko", publication=None),
            True,
        ),
    )
    monkeypatch.setattr("modu_math_web.editor.studio_views._can_write_draft", lambda request, pub: None)
    monkeypatch.setattr("modu_math_web.editor.studio_views._ensure_hosted_baseline", lambda s, eid: None)

    res = client.post(
        f"/api/editor/studio/problems/{editor_id}/author/",
        {"spec": _pattern_block_spec()},
        format="json",
    )
    assert res.status_code == 200
    assert res.data["editor_id"] == editor_id
    assert res.data["slot_count"] == 6
    assert isinstance(res.data["version"], str) and len(res.data["version"]) == 32
    assert "auto_score" in res.data["draft_score"]

    # Stale expected_version returns 409 Conflict
    conflict = client.post(
        f"/api/editor/studio/problems/{editor_id}/author/",
        {"expected_version": "0" * 32, "spec": _pattern_block_spec()},
        format="json",
    )
    assert conflict.status_code == 409


@pytest.mark.django_db
def test_studio_author_rejects_stale_version_after_manual_layout_edit(tmp_path, monkeypatch):
    """ED-10: manual draft edit increments version so re-authoring with stale version returns 409 and preserves edit."""
    User = get_user_model()
    admin = User.objects.create_superuser("studio_ed10_admin", "ed10@example.com", "pass1234")
    client = APIClient()
    client.force_authenticate(user=admin)

    store = StudioRevisionStore(tmp_path / "studio.sqlite", initialize=True)
    editor_id = "ko/drafts/S3_초등_4_007866.dsl.py"
    baseline = compile_author_spec("S3_초등_4_007866", _pattern_block_spec())
    store.seed_approved(editor_id, baseline, actor="seed", reason="initial")

    from modu_math_web.editor.studio_views import StudioSource

    monkeypatch.setattr("modu_math_web.editor.studio_views._store", lambda hosted=True: store)
    monkeypatch.setattr(
        "modu_math_web.editor.studio_views._workflow_source",
        lambda request, eid, edit=True: (
            editor_id,
            StudioSource(path=editor_id, problem_id="S3_초등_4_007866", language="ko", publication=None),
            True,
        ),
    )
    monkeypatch.setattr("modu_math_web.editor.studio_views._can_write_draft", lambda request, pub: None)
    monkeypatch.setattr("modu_math_web.editor.studio_views._ensure_hosted_baseline", lambda s, eid: None)

    authored = client.post(
        f"/api/editor/studio/problems/{editor_id}/author/",
        {"spec": _pattern_block_spec()},
        format="json",
    )
    assert authored.status_code == 200
    v1 = authored.data["version"]
    parent_rev = authored.data["parent_revision"]

    manual = client.patch(
        f"/api/editor/studio/problems/{editor_id}/draft/",
        {
            "parent_revision": parent_rev,
            "expected_version": v1,
            "patches": [{"op": "update", "target": "slot.question", "value": {"x": 88}}],
        },
        format="json",
    )
    assert manual.status_code == 200
    v2 = manual.data["version"]
    assert v2 != v1

    stale = client.post(
        f"/api/editor/studio/problems/{editor_id}/author/",
        {"expected_version": v1, "spec": _pattern_block_spec()},
        format="json",
    )
    assert stale.status_code == 409

    fetched = client.get(f"/api/editor/studio/problems/{editor_id}/draft/")
    assert fetched.status_code == 200
    draft_data = fetched.data["draft"]
    assert draft_data["version"] == v2
    q_slot = next(s for s in draft_data["artifacts"]["layout"]["slots"] if s["id"] == "slot.question")
    assert q_slot["content"]["x"] == 88


def _mixed_fraction_cards_spec() -> dict:
    return {
        "title": "대분수 크기 비교",
        "prompt": "가장 큰 대분수를 선택하세요.",
        "problem_type": "multiple_choice",
        "canvas": {"width": 900, "height": 520},
        "slots": [
            {
                "id": "slot.question",
                "kind": "text_box",
                "text": "가장 큰 대분수를 선택하세요.",
                "semantic_role": "question",
                "x": 40,
                "y": 24,
                "width": 820,
                "height": 56,
                "font_size": 24,
            },
            {
                "id": "slot.card_1",
                "kind": "choice_card",
                "label": "①",
                "x": 40,
                "y": 120,
                "width": 190,
                "height": 130,
                "mixed_fraction": {"whole": "2", "num": "1", "den": "7"},
            },
            {
                "id": "slot.card_2",
                "kind": "choice_card",
                "label": "②",
                "x": 250,
                "y": 120,
                "width": 190,
                "height": 130,
                "mixed_fraction": {"whole": "2", "num": "5", "den": "7"},
            },
            {
                "id": "slot.card_3",
                "kind": "choice_card",
                "label": "③",
                "x": 460,
                "y": 120,
                "width": 190,
                "height": 130,
                "fraction": {"num": "15", "den": "7"},
            },
            {
                "id": "slot.card_4",
                "kind": "choice_card",
                "label": "④",
                "x": 670,
                "y": 120,
                "width": 190,
                "height": 130,
                "text": "2",
            },
            {
                "id": "slot.nline",
                "kind": "number_line",
                "x1": 80,
                "x2": 820,
                "y": 330,
                "divisions": 7,
                "labels": {"0": "2", "7": "3"},
            },
            {
                "id": "slot.choices",
                "kind": "choice",
                "choices": ["①", "②", "③", "④"],
                "answer_key": ["②"],
                "multiple_select": False,
            },
        ],
        "answer": {
            "value": "②",
            "choices": [
                {"id": "c1", "label": "①", "text": "2와 1/7"},
                {"id": "c2", "label": "②", "text": "2와 5/7"},
                {"id": "c3", "label": "③", "text": "15/7"},
                {"id": "c4", "label": "④", "text": "2"},
            ],
            "answer_key": [{"blank_id": "slot.choices", "value": "②", "unit": ""}],
        },
    }


def test_compile_author_spec_presets_expand_cleanly_with_100_auto_score():
    from modu_math_web.problem_bank.scoring import score_artifacts

    artifacts = compile_author_spec("S3_초등_4_007331", _mixed_fraction_cards_spec())
    slot_ids = {s["id"] for s in artifacts["layout"]["slots"]}
    # mixed_fraction expanded into whole + num + bar + den inside choice_card
    assert {"slot.card_1.box", "slot.card_1.label", "slot.card_1.mf.whole", "slot.card_1.mf.num", "slot.card_1.mf.bar", "slot.card_1.mf.den"} <= slot_ids
    # fraction expanded inside choice_card
    assert {"slot.card_3.box", "slot.card_3.frac.num", "slot.card_3.frac.bar", "slot.card_3.frac.den"} <= slot_ids
    # number_line expanded into axis + ticks + labels
    assert {"slot.nline.axis", "slot.nline.tick_0", "slot.nline.tick_7", "slot.nline.label_0", "slot.nline.label_7"} <= slot_ids
    assert "<svg" in artifacts["svg"]

    scored = score_artifacts(artifacts)
    assert scored["auto_score"] == 100, scored["deductions"]
    assert scored["metrics"]["overlap_count"] == 0


def test_compile_author_spec_pattern_block_preset():
    spec = {
        "title": "모양 조각 프리셋",
        "canvas": {"width": 900, "height": 500},
        "slots": [
            {"id": "slot.q", "kind": "text_box", "text": "모양 조각을 확인하세요.", "semantic_role": "question", "x": 40, "y": 24, "width": 820, "height": 56},
            {"id": "slot.pb_hex", "kind": "pattern_block", "shape": "hexagon", "cx": 150, "cy": 220, "size": 44, "label": "가"},
            {"id": "slot.pb_tri", "kind": "pattern_block", "shape": "triangle", "cx": 320, "cy": 220, "size": 44, "rotation": 60, "label": "나"},
            {"id": "slot.pb_trap", "kind": "pattern_block", "shape": "trapezoid", "cx": 500, "cy": 220, "size": 44},
            {"id": "slot.ans", "kind": "blank", "answer_key": "가"},
        ],
        "answer": {"value": "가", "answer_key": [{"blank_id": "slot.ans", "value": "가", "unit": ""}]},
    }
    artifacts = compile_author_spec("S3_PB_PRESET", spec)
    slot_ids = {s["id"] for s in artifacts["layout"]["slots"]}
    assert {"slot.pb_hex.shape", "slot.pb_hex.label", "slot.pb_tri.shape", "slot.pb_tri.label", "slot.pb_trap.shape"} <= slot_ids
    assert "<polygon" in artifacts["svg"]


@pytest.mark.django_db
def test_studio_author_revision_one_click_and_guards(tmp_path, monkeypatch):
    from datetime import timedelta
    from django.utils import timezone
    from modu_math_web.learning.models import Problem, ProblemPublication, StudioSourceProblem
    from modu_math_web.problem_bank.repository import Repository

    User = get_user_model()
    admin = User.objects.create_superuser("auto_rev_admin", "admin@example.com", "pass1234")
    other = User.objects.create_user("other_editor", "other@example.com", "pass1234", is_staff=True)
    client = APIClient()
    client.force_authenticate(user=admin)

    repo = Repository(tmp_path / "bank.sqlite", initialize=True)
    studio_store = StudioRevisionStore(tmp_path / "studio.sqlite", initialize=True)
    monkeypatch.setattr("modu_math_web.editor.studio_views._problem_bank_repository", lambda: repo)
    monkeypatch.setattr("modu_math_web.editor.studio_views._try_optional_studio_store", lambda: studio_store)

    source = StudioSourceProblem.objects.create(
        title="S3_초등_4_007331",
        grade="4",
        language="ko",
        image_key="sources/a.webp",
        thumbnail_key="thumbs/a.webp",
        image_hash="a" * 64,
        authoring_status="unwritten",
    )

    # 1. One-click create (rev 1) from unwritten source
    res1 = client.post(
        "/api/editor/studio/author-revision/",
        {"source_id": source.pk, "spec": _mixed_fraction_cards_spec(), "reason": "Initial preset author"},
        format="json",
    )
    assert res1.status_code == 201, res1.data
    assert res1.data["created"] is True
    assert res1.data["revision"] == 1
    assert res1.data["draft_score"]["auto_score"] == 100
    assert res1.data["needs_visual_check"] is False
    assert res1.data["published_to_students"] is False
    editor_id = res1.data["editor_id"]
    rev1_digest = res1.data["digest"]

    source.refresh_from_db()
    assert source.editor_id == editor_id
    assert source.authoring_status == "unreviewed"

    # 2. One-click update to rev 2 with expected_revision + expected_digest
    spec_v2 = _mixed_fraction_cards_spec()
    spec_v2["slots"][0]["text"] = "가장 큰 대분수를 골라 보세요."
    res2 = client.post(
        "/api/editor/studio/author-revision/",
        {
            "source_id": source.pk,
            "expected_revision": 1,
            "expected_digest": rev1_digest,
            "spec": spec_v2,
            "reason": "Refine prompt wording",
        },
        format="json",
    )
    assert res2.status_code == 200, res2.data
    assert res2.data["created"] is False
    assert res2.data["previous_revision"] == 1
    assert res2.data["revision"] == 2
    # rev 1 is preserved in problem_bank.revisions history
    assert len(repo.history(editor_id)) == 2

    # 3. Guard 2 (Optimistic lock): stale expected_digest -> 409 Conflict
    stale = client.post(
        "/api/editor/studio/author-revision/",
        {
            "editor_id": editor_id,
            "expected_revision": 2,
            "expected_digest": rev1_digest,
            "spec": spec_v2,
        },
        format="json",
    )
    assert stale.status_code == 409

    # 4. Guard 2 (Claim lock): claimed by another user -> 409 Conflict
    source.claimed_by = other
    source.claim_expires_at = timezone.now() + timedelta(minutes=20)
    source.save(update_fields=("claimed_by", "claim_expires_at"))
    claimed_conflict = client.post(
        "/api/editor/studio/author-revision/",
        {"source_id": source.pk, "spec": spec_v2},
        format="json",
    )
    assert claimed_conflict.status_code == 409

    # Release claim back to admin
    source.claimed_by = admin
    source.save(update_fields=("claimed_by",))

    # 5. Guard 1 (Approved block): authoring_status == "done" -> 409 Conflict
    source.authoring_status = "done"
    source.save(update_fields=("authoring_status",))
    done_blocked = client.post(
        "/api/editor/studio/author-revision/",
        {"source_id": source.pk, "spec": spec_v2},
        format="json",
    )
    assert done_blocked.status_code == 409

    # 6. Guard 1 (Published block): ProblemPublication.status == "published" blocks unless needs_fix
    source.authoring_status = "unreviewed"
    source.save(update_fields=("authoring_status",))
    prob = Problem.objects.create(
        problem_id="S3_초등_4_007331_pub",
        language="ko",
        problem_type="multiple_choice",
        grade=4,
    )
    ProblemPublication.objects.create(
        problem=prob,
        owner=admin,
        source_path=editor_id,
        status="published",
    )
    pub_blocked = client.post(
        "/api/editor/studio/author-revision/",
        {"source_id": source.pk, "spec": spec_v2},
        format="json",
    )
    assert pub_blocked.status_code == 409

    # When reviewer explicitly marks needs_fix, auto-update is allowed again (rev 3)
    source.authoring_status = "needs_fix"
    source.save(update_fields=("authoring_status",))
    spec_v3 = _mixed_fraction_cards_spec()
    spec_v3["slots"][0]["text"] = "가장 큰 대분수를 찾아보세요."
    res3 = client.post(
        "/api/editor/studio/author-revision/",
        {"source_id": source.pk, "spec": spec_v3, "reason": "Fix after review"},
        format="json",
    )
    assert res3.status_code == 200, res3.data
    assert res3.data["revision"] == 3


@pytest.mark.parametrize("slots", [
    [],
    [{"kind": "text", "id": "slot.question", "text": "기호를 고르세요."}],
    [{"kind": "text_box", "id": "custom", "semantic_role": "stem", "text": "기호를 고르세요."}],
])
def test_prompt_is_editable_exactly_once(slots):
    spec = {"prompt": "기호를 고르세요.", "slots": slots, "answer": {"value": "가"}}
    layout = compile_author_spec("prompt_only", spec)["layout"]
    question, = layout["slots"]
    assert question["content"]["semantic_role"] == "question"
    assert question["content"]["text"] == spec["prompt"]


@pytest.mark.parametrize("custom_regions", [False, True])
def test_manual_diagram_has_an_editable_prompt(custom_regions):
    from modu_math_web.problem_bank.scoring import score_artifacts

    spec = {
        "prompt": "각뿔을 모두 찾아 기호를 써 보세요.",
        "auto_fit": False,
        "slots": [{"kind": "text_box", "text": "가", "x": 39, "y": 53, "width": 43, "height": 47}],
        "answer": {"value": "가"},
    }
    if custom_regions:
        spec["regions"] = [{"id": "diagram", "role": "diagram", "slot_ids": ["slot.text_box_0"]}]
    artifacts = compile_author_spec("manual", spec)
    prompt, label = artifacts["layout"]["slots"]
    assert prompt["content"]["semantic_role"] == "question"
    assert prompt["content"]["text"] == spec["prompt"]
    stem = next(r for r in artifacts["layout"]["regions"] if r["role"] == "stem")
    assert stem["slot_ids"] == [prompt["id"]]
    assert label["id"] == "slot.text_box_0"
    assert label["content"]["y"] == 53
    assert score_artifacts(artifacts)["auto_score"] == 100
    artifacts["layout"]["slots"].remove(prompt)
    score = score_artifacts(artifacts)
    assert not score["passed"]
    assert any(item["code"] == "missing_prompt_slot" for item in score["deductions"])


def test_stage1_auto_fit_scales_small_diagram_and_tightens_height():
    from modu_math_web.problem_bank.scoring import score_artifacts

    small_spec = {
        "title": "작은 도형 자동 확대",
        "prompt": "도형을 확인하세요.",
        "canvas": {"width": 900, "height": 800},
        "slots": [
            {"id": "slot.box", "kind": "rect", "x": 200, "y": 240, "width": 400, "height": 200, "fill": "#FFF", "stroke": "#333", "stroke_width": 2},
            {"id": "slot.lbl", "kind": "text", "text": "도형", "x": 400, "y": 345, "font_size": 14, "anchor": "middle", "fill": "#111"},
        ],
        "answer": {"value": "1"},
    }
    artifacts = compile_author_spec("S3_AUTO_FIT", small_spec)
    layout = artifacts["layout"]
    box = next(s for s in layout["slots"] if s["id"] == "slot.box")["content"]
    lbl = next(s for s in layout["slots"] if s["id"] == "slot.lbl")["content"]
    # Scaled up from 400px wide toward full canvas (capped at max_scale=1.55 -> 620px)
    assert box["width"] > 580
    prompt = next(s for s in layout["slots"] if s["id"] == "slot.question")["content"]
    assert 18 <= box["y"] - prompt["y"] - prompt["height"] <= 20
    # Canvas height tightened from 800 to fit tightly around scaled content
    assert layout["canvas"]["height"] < 420
    # Minimum font size enforced
    assert lbl["font_size"] >= 20
    scored = score_artifacts(artifacts)
    assert scored["auto_score"] == 100, scored["deductions"]


def test_stage2_pattern_block_showcase_layout_preset():
    from modu_math_web.problem_bank.scoring import score_artifacts

    spec = {
        "layout_preset": "pattern_block_showcase",
        "title": "모양 조각으로 비행기 만들기 (O/X)",
        "prompt": "모양 조각을 여러 번 사용하여 다음 모양을 만들 수 있으면 ○, 그렇지 않으면 ×를 선택하세요.",
        "problem_type": "ox_choice",
        "pieces": [
            {"shape": "hexagon", "label": "가"},
            {"shape": "trapezoid", "label": "나"},
            {"shape": "rhombus", "label": "다"},
            {"shape": "triangle", "label": "라"},
            {"shape": "square", "label": "마"},
            {"shape": "thin_rhombus", "label": "바"},
        ],
        "target_slots": [
            {
                "id": "slot.target_plane",
                "kind": "polygon",
                "points": [[320, 382], [414, 328], [441, 281], [495, 281], [468, 328], [515, 355], [562, 328], [562, 436], [515, 409], [468, 436], [495, 483], [441, 483], [414, 436]],
            }
        ],
        "answer": {
            "value": "○",
            "choices": [
                {"id": "choice.O", "label": "○", "text": "○"},
                {"id": "choice.X", "label": "×", "text": "×"},
            ],
        },
    }
    artifacts = compile_author_spec("S3_PB_SHOWCASE", spec)
    slots = {s["id"]: s for s in artifacts["layout"]["slots"]}
    # No duplicate OX choice radio on canvas
    assert not any(s["kind"] == "choice" for s in artifacts["layout"]["slots"])
    # Narrow shapes ('라' triangle, '바' thin_rhombus) have labels placed below their polygon max_y
    tri_max_y = max(pt[1] for pt in slots["slot.piece_4.shape"]["content"]["points"])
    assert slots["slot.piece_4.label"]["content"]["y"] > tri_max_y
    thin_max_y = max(pt[1] for pt in slots["slot.piece_6.shape"]["content"]["points"])
    assert slots["slot.piece_6.label"]["content"]["y"] > thin_max_y
    # Target polygon scaled generously inside target card
    plane_pts = slots["slot.target_plane"]["content"]["points"]
    plane_w = max(p[0] for p in plane_pts) - min(p[0] for p in plane_pts)
    assert plane_w > 240
    scored = score_artifacts(artifacts)
    assert scored["auto_score"] == 100, scored["deductions"]
    assert scored["metrics"]["overlap_count"] == 0


def test_stage2_choice_grid_2x2_and_diagram_stack_presets():
    from modu_math_web.problem_bank.scoring import score_artifacts

    grid_spec = {
        "layout_preset": "choice_grid_2x2",
        "title": "대분수 2x2 그리드",
        "prompt": "가장 큰 분수를 고르세요.",
        "problem_type": "multiple_choice",
        "cards": [
            {"label": "①", "mixed_fraction": {"whole": "2", "num": "1", "den": "7"}},
            {"label": "②", "mixed_fraction": {"whole": "2", "num": "5", "den": "7"}},
            {"label": "③", "fraction": {"num": "15", "den": "7"}},
            {"label": "④", "text": "2"},
        ],
        "number_line": {"divisions": 7, "labels": {"0": "2", "7": "3"}},
        "answer": {
            "value": "②",
            "choices": [{"id": f"c{i}", "label": lbl, "text": lbl} for i, lbl in enumerate(["①", "②", "③", "④"], 1)],
        },
    }
    grid_art = compile_author_spec("S3_GRID_2X2", grid_spec)
    grid_score = score_artifacts(grid_art)
    assert grid_score["auto_score"] == 100, grid_score["deductions"]
    assert grid_score["metrics"]["overlap_count"] == 0

    stack_spec = {
        "layout_preset": "diagram_stack",
        "title": "스택 레이아웃",
        "prompt": "조건을 보고 답하세요.",
        "sections": [
            {"title": "보기", "tone": "warm", "height": 140, "slots": [{"kind": "number_line", "x1": 80, "x2": 820, "y": 100, "divisions": 5, "labels": {"0": "0", "5": "1"}}]},
            {"title": "도형", "tone": "neutral", "height": 200, "slots": [{"kind": "polygon", "points": [[0, 0], [120, 0], [60, 100]]}]},
        ],
        "answer": {"value": "1"},
    }
    stack_art = compile_author_spec("S3_STACK", stack_spec)
    stack_score = score_artifacts(stack_art)
    assert stack_score["auto_score"] == 100, stack_score["deductions"]

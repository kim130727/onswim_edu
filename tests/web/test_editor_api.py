from __future__ import annotations

import importlib.util
import json
import os
from pathlib import Path
from urllib.parse import quote

import django
import pytest
from django.conf import settings
from django.test import Client

pytestmark = pytest.mark.django_db

from modu_math.layout.editor_overrides import (
    apply_editor_overrides,
    prune_deleted_legacy_answer_slots,
    prune_editor_overrides,
    prune_legacy_answer_blank_slots,
)
from modu_math.pipeline.answer_contracts import (
    normalize_answer_for_deleted_slots,
    normalize_answer_for_submit_slots,
    normalize_answer_value_units,
    validate_answer_slot_contract,
)


def _setup_django(tmp_path: Path) -> Client:
    os.environ.setdefault("DJANGO_SETTINGS_MODULE", "modu_math_web.settings")
    os.environ["MODU_PROBLEMS_ROOT"] = str(tmp_path / "examples" / "problems")
    os.environ["MODU_GOLDEN_PROBLEMS_ROOT"] = str(tmp_path / "examples" / "golden")
    django.setup()
    settings.PROBLEMS_ROOT = Path(os.environ["MODU_PROBLEMS_ROOT"])
    settings.GOLDEN_PROBLEMS_ROOT = Path(os.environ["MODU_GOLDEN_PROBLEMS_ROOT"])
    from modu_math_web.editor.services.problems import invalidate_problem_list_cache

    invalidate_problem_list_cache()
    return Client()


def _write_problem(base: Path, problem_id: str, dsl: str) -> Path:
    p = base / "examples" / "problems" / problem_id
    p.mkdir(parents=True, exist_ok=True)
    (p / "problem.dsl.py").write_text(dsl, encoding="utf-8")
    return p


def _write_golden_dsl(base: Path, problem_id: str, dsl: str) -> Path:
    p = base / "examples" / "golden"
    p.mkdir(parents=True, exist_ok=True)
    dsl_path = p / f"{problem_id}.dsl.py"
    dsl_path.write_text(dsl, encoding="utf-8")
    return dsl_path


def test_path_traversal_rejected(tmp_path: Path) -> None:
    client = _setup_django(tmp_path)
    response = client.get("/api/editor/problems/..%2fsecret/")
    assert response.status_code in (400, 404)


def _placement_sync_problem(tmp_path: Path, language: str, *, extra=True) -> Path:
    text = "안내" if language == "ko" else "Локалізована інструкція"
    slots = f'TextSlot(id="slot.caption", text={text!r}, x=45, y=70, font_size=17, semantic_role="diagram_label"),'
    if extra:
        slots += 'TextSlot(id="slot.extra", text="Extra", x=120, y=130),'
    return _write_problem(tmp_path, f"{language}/shared", f'''
from modu_math.dsl import Canvas, ProblemTemplate, Region, TextSlot
PROBLEM_TEMPLATE = ProblemTemplate(
    id="shared", title="Placement sync", canvas=Canvas(width=300, height=220),
    regions=(Region(id="region.diagram", role="diagram", flow="absolute", slot_ids=("slot.caption", { '"slot.extra",' if extra else '' })),),
    slots=({slots}),
)
''')


@pytest.mark.parametrize("role", ["question", "answer_prompt"])
def test_placement_sync_preserves_ukrainian_translation(tmp_path: Path, role: str) -> None:
    client = _setup_django(tmp_path)
    paths = {lang: _placement_sync_problem(tmp_path, lang) for lang in ("ko", "uk")}
    for lang in paths:
        assert client.post(f"/api/editor/problems/{lang}/shared/build/").json()["ok"]

    ukrainian_before = json.loads(
        (paths["uk"] / "problem.layout.json").read_text(encoding="utf-8")
    )
    response = client.post(
        "/api/editor/problems/ko/shared/placement-sync/",
        data=json.dumps({
            "languages": ["uk"],
            "placements": [
                {"id": "slot.caption", "role": role},
                {"id": "slot.extra", "role": "choice"},
            ],
        }),
        content_type="application/json",
    )

    assert response.status_code == 200
    assert response.json()["results"][0]["status"] == "success"
    assert client.post("/api/editor/problems/uk/shared/build/").json()["ok"]
    layout = json.loads(
        (paths["uk"] / "problem.layout.json").read_text(encoding="utf-8")
    )
    content = next(
        slot["content"] for slot in layout["slots"] if slot["id"] == "slot.caption"
    )
    original = next(
        slot["content"]
        for slot in ukrainian_before["slots"]
        if slot["id"] == "slot.caption"
    )
    assert content["semantic_role"] == role
    assert {k: v for k, v in content.items() if k != "semantic_role"} == {
        k: v for k, v in original.items() if k != "semantic_role"
    }
    assert not (paths["ko"] / "problem.editor_overrides.json").exists()


def test_placement_sync_rejects_unsupported_or_source_targets(tmp_path: Path) -> None:
    client = _setup_django(tmp_path)
    _placement_sync_problem(tmp_path, "ko")
    target = _placement_sync_problem(tmp_path, "uk")
    for languages, placements in [
        (["ko"], [{"id": "slot.caption", "role": "choice"}]),
        (["unsupported"], [{"id": "slot.caption", "role": "choice"}]),
        (["uk"], [{"id": "slot.caption", "role": "bad"}]),
        (["uk"], [{"id": "slot.not_present", "role": "choice"}]),
    ]:
        response = client.post(
            "/api/editor/problems/ko/shared/placement-sync/",
            data=json.dumps({"languages": languages, "placements": placements}),
            content_type="application/json",
        )
        assert response.status_code == 400
        assert not (target / "problem.editor_overrides.json").exists()


def test_answer_review_sync_preserves_ukrainian_choice_text(tmp_path: Path) -> None:
    from modu_math_web.editor.services.answer_review import save_answer_review

    client = _setup_django(tmp_path)
    paths = {lang: _placement_sync_problem(tmp_path, lang) for lang in ("ko", "uk")}
    for lang in paths:
        assert client.post(f"/api/editor/problems/{lang}/shared/build/").json()["ok"]

    source = {
        "mode": "choice",
        "status": "verified",
        "note": "한국어 메모",
        "answers": [],
        "choices": [
            {"id": "slot.caption", "label": "1", "text": "안내", "correct": True},
            {"id": "slot.extra", "label": "2", "text": "추가", "correct": False},
        ],
    }
    save_answer_review("ko/shared", source)
    save_answer_review("uk/shared", {
        **source,
        "note": "Українська нотатка",
        "choices": [
            {"id": "slot.extra", "label": "2", "text": "Додатково", "correct": True},
            {"id": "slot.caption", "label": "1", "text": "Локалізована інструкція", "correct": False},
        ],
    })

    response = client.post(
        "/api/editor/problems/ko/shared/answer-review-sync/",
        data=json.dumps({"languages": ["uk"]}),
        content_type="application/json",
    )

    assert response.status_code == 200
    assert response.json()["results"][0]["status"] == "success"
    assert client.post("/api/editor/problems/uk/shared/build/").json()["ok"]
    semantic = json.loads(
        (paths["uk"] / "problem.semantic.json").read_text(encoding="utf-8")
    )
    saved = semantic["answer"]["presentation"]["review"]
    assert [(choice["text"], choice["correct"]) for choice in saved["choices"]] == [
        ("Локалізована інструкція", True),
        ("Додатково", False),
    ]
    assert saved["note"] == "Українська нотатка"


def test_answer_review_sync_builds_missing_ukrainian_artifacts(tmp_path: Path) -> None:
    from modu_math_web.editor.services.answer_review import save_answer_review

    client = _setup_django(tmp_path)
    _placement_sync_problem(tmp_path, "ko")
    target = _placement_sync_problem(tmp_path, "uk")
    with (target / "problem.dsl.py").open("a", encoding="utf-8") as stream:
        stream.write(
            '\nSEMANTIC_OVERRIDE = {"answer": {"choices": '
            '[{"id": "c1", "text": "Альфа"}, {"id": "c2", "text": "Бета"}]}}\n'
        )
    save_answer_review("ko/shared", {
        "mode": "choice",
        "status": "verified",
        "note": "",
        "answers": [],
        "choices": [
            {"id": "c1", "label": "1", "text": "가", "correct": True},
            {"id": "c2", "label": "2", "text": "나", "correct": False},
        ],
    })

    response = client.post(
        "/api/editor/problems/ko/shared/answer-review-sync/",
        data=json.dumps({"languages": ["uk"]}),
        content_type="application/json",
    )

    assert response.status_code == 200
    assert response.json()["results"][0]["status"] == "success"
    semantic = json.loads(
        (target / "problem.semantic.json").read_text(encoding="utf-8")
    )
    assert semantic["answer"]["value"] == "Альфа"


def test_answer_review_sync_rejects_unrelated_language(tmp_path: Path) -> None:
    client = _setup_django(tmp_path)
    _placement_sync_problem(tmp_path, "ko")
    for languages in (["unsupported"], ["ko"], []):
        response = client.post(
            "/api/editor/problems/ko/shared/answer-review-sync/",
            data=json.dumps({"languages": languages}),
            content_type="application/json",
        )
        assert response.status_code == 400


def test_legacy_editor_route_is_removed_and_returns_404(tmp_path: Path) -> None:
    client = _setup_django(tmp_path)

    response = client.get("/editor/")

    assert response.status_code == 404
    assert not Path("src/modu_math_web/editor/templates").exists()
    assert not Path("src/modu_math_web/editor/static").exists()


def test_editor_konva_uses_konva_assets_and_editor_next_is_removed(
    tmp_path: Path,
) -> None:
    client = _setup_django(tmp_path)

    response = client.get("/editor-konva/")

    assert response.status_code == 200
    html = response.content.decode("utf-8")
    assert 'id="root" data-editor-mode="konva"' in html
    assert 'href="/static/editor_next/konva_assets/editor-konva.css?v=' in html
    assert 'type="module" src="/static/editor_next/konva_assets/editor-konva.js?v=' in html
    assert 'src="/static/editor/js/editor-app.js"' not in html
    assert 'href="/static/editor/css/editor.css"' not in html
    assert client.get("/editor-next/").status_code == 404
    assert client.get("/editor-next/" + "tl" + "draw/").status_code == 404


def test_list_endpoint_includes_0001_if_present(tmp_path: Path) -> None:
    client = _setup_django(tmp_path)
    _write_problem(tmp_path, "0001", "PROBLEM_TEMPLATE = None\n")
    response = client.get("/api/editor/problems/")
    assert response.status_code == 200
    body = response.json()
    ids = {p["problem_id"] for p in body["problems"]}
    assert "0001" in ids


def test_local_offline_drafts_keep_versions_and_expose_korean_prompt(tmp_path: Path) -> None:
    client = _setup_django(tmp_path)
    prefix = "drafts/offline/S3_초등_6_002778/"
    flat_id = "drafts/offline/S3_초등_6_010262"
    ids = [flat_id, *(prefix + version for version in ("751c53e2fdcccaeb", "8e15d190e3911437"))]
    for key in ids:
        directory = _write_problem(tmp_path, key, "PROBLEM_TEMPLATE = None")
        semantic = {"metadata": {"title": "한 변의 길이", "presentation_prompt": "몇 m인지 구해 보세요."}}
        (directory / "problem.semantic.json").write_text(json.dumps(semantic), encoding="utf-8")
    _write_problem(tmp_path, prefix + "tmp/draft", "PROBLEM_TEMPLATE = None")
    _write_problem(tmp_path, "drafts/offline/.staging-abc/draft", "PROBLEM_TEMPLATE = None")
    _write_problem(tmp_path, "drafts/offline/.replacing-S3_초등_6_010262", "PROBLEM_TEMPLATE = None")
    _write_problem(tmp_path, "drafts/other", "PROBLEM_TEMPLATE = None")
    rows = {p["problem_id"]: p for p in client.get("/api/editor/problems/").json()["problems"]}
    assert set(rows) == {*ids, "drafts/other"}
    assert rows["drafts/other"]["language"] is None
    assert rows[flat_id]["offline_draft"]["source_id"] == "S3_초등_6_010262"
    for key in ids:
        assert rows[key]["language"] == "ko"
        assert rows[key]["offline_draft"]["prompt"] == "몇 m인지 구해 보세요."
        assert client.get(f"/api/editor/problems/{quote(key)}/").json()["problem_id"] == key


def test_list_endpoint_marks_language_equivalents(tmp_path: Path) -> None:
    client = _setup_django(tmp_path)
    problems_root = tmp_path / "examples" / "problems"
    for language in ("ko", "uk"):
        (problems_root / language).mkdir(parents=True)
    (problems_root / "ko" / "same.dsl.py").write_text(
        "PROBLEM_TEMPLATE = None\n", encoding="utf-8"
    )
    (problems_root / "ko" / "only_ko.dsl.py").write_text(
        "PROBLEM_TEMPLATE = None\n", encoding="utf-8"
    )
    (problems_root / "uk" / "same_uk.dsl.py").write_text(
        "PROBLEM_TEMPLATE = None\n", encoding="utf-8"
    )
    response = client.get("/api/editor/problems/")

    assert response.status_code == 200
    problems = {p["problem_id"]: p for p in response.json()["problems"]}
    assert problems["ko/same.dsl.py"]["language"] == "ko"
    assert problems["ko/same.dsl.py"]["canonical_problem_id"] == "same"
    assert problems["ko/same.dsl.py"]["equivalent_problem_ids"] == {
        "ko": "ko/same.dsl.py",
        "uk": "uk/same_uk.dsl.py",
    }
    assert problems["uk/same_uk.dsl.py"]["language"] == "uk"
    assert problems["uk/same_uk.dsl.py"]["canonical_problem_id"] == "same"
    assert problems["ko/only_ko.dsl.py"]["equivalent_problem_ids"] == {
        "ko": "ko/only_ko.dsl.py"
    }


def test_detail_reads_dsl_and_missing_artifact_is_null(tmp_path: Path) -> None:
    client = _setup_django(tmp_path)
    dsl_text = "from modu_math.dsl import TextSlot\n"
    _write_problem(tmp_path, "0001", dsl_text)
    response = client.get("/api/editor/problems/0001/")
    assert response.status_code == 200
    body = response.json()
    assert body["dsl"] == dsl_text
    assert body["semantic"] is None
    assert body["solvable"] is None


def test_detail_resolves_manifest_short_id_to_nested_dsl_file(tmp_path: Path) -> None:
    client = _setup_django(tmp_path)
    problems_root = tmp_path / "examples" / "problems"
    problem_dir = problems_root / "ko" / "3-1" / "1_덧셈과_뺄셈"
    problem_dir.mkdir(parents=True, exist_ok=True)
    dsl_path = problem_dir / "S3_초등_3_008730.dsl.py"
    dsl_text = "PROBLEM_TEMPLATE = None\n"
    dsl_path.write_text(dsl_text, encoding="utf-8")
    (problem_dir / "S3_초등_3_008730.layout.json").write_text(
        json.dumps({"problem_id": "S3_초등_3_008730"}),
        encoding="utf-8",
    )
    (problem_dir / "S3_초등_3_008730.svg").write_text(
        "<svg></svg>",
        encoding="utf-8",
    )
    (problems_root / "manifest.json").write_text(
        json.dumps(
            {
                "problems": [
                    {
                        "id": "S3_초등_3_008730",
                        "path": "examples/problems/ko/3-1/1_덧셈과_뺄셈",
                        "filePrefix": "S3_초등_3_008730",
                    }
                ]
            },
            ensure_ascii=False,
        ),
        encoding="utf-8",
    )

    response = client.get(f"/api/editor/problems/{quote('S3_초등_3_008730')}/")

    assert response.status_code == 200
    body = response.json()
    assert body["problem_id"] == "ko/3-1/1_덧셈과_뺄셈/S3_초등_3_008730.dsl.py"
    assert body["dsl"] == dsl_text
    assert body["layout"] == {"problem_id": "S3_초등_3_008730"}
    assert body["svg_url"] is not None

    asset_problem_id = quote(body["problem_id"], safe="")
    asset_response = client.get(f"{body['svg_url']}")
    assert asset_response.status_code == 200
    explicit_asset_response = client.get(
        f"/api/editor/assets/{asset_problem_id}/S3_%EC%B4%88%EB%93%B1_3_008730.svg"
    )
    assert explicit_asset_response.status_code == 200


def test_list_and_detail_include_golden_dsl_files(tmp_path: Path) -> None:
    client = _setup_django(tmp_path)
    dsl_text = "from modu_math.dsl import TextSlot\n"
    _write_golden_dsl(tmp_path, "S3_초등_3_008540", dsl_text)

    response = client.get("/api/editor/problems/")
    assert response.status_code == 200
    body = response.json()
    ids = {p["problem_id"] for p in body["problems"]}
    assert "golden/S3_초등_3_008540.dsl.py" in ids

    detail = client.get("/api/editor/problems/golden/S3_초등_3_008540.dsl.py/")
    assert detail.status_code == 200
    assert detail.json()["dsl"] == dsl_text


def test_layout_patch_updates_textslot_fields(tmp_path: Path) -> None:
    client = _setup_django(tmp_path)
    dsl_text = """
from modu_math.dsl import TextSlot

SLOTS = (
    TextSlot(id="slot.q1", text="A", x=10.0, y=20.0, font_size=12),
)
""".lstrip()
    problem_dir = _write_problem(tmp_path, "0001", dsl_text)

    payload = {
        "patches": [
            {
                "target": "slot.q1",
                "op": "update",
                "value": {"x": 120.0, "y": 80.0, "font_size": 28},
            }
        ]
    }
    response = client.post(
        "/api/editor/problems/0001/layout-patch/",
        data=json.dumps(payload),
        content_type="application/json",
    )
    assert response.status_code == 200
    updated = (problem_dir / "problem.dsl.py").read_text(encoding="utf-8")
    assert "x=120.0" in updated
    assert "y=80.0" in updated
    assert "font_size=28" in updated


def test_layout_patch_removes_textslot_max_width(tmp_path: Path) -> None:
    client = _setup_django(tmp_path)
    dsl_text = """
from modu_math.dsl import TextSlot

SLOTS = (
    TextSlot(id="slot.q1", text="A", x=10.0, y=20.0, font_size=12, max_width=30),
)
""".lstrip()
    problem_dir = _write_problem(tmp_path, "0001", dsl_text)

    payload = {
        "patches": [
            {
                "target": "slot.q1",
                "op": "update",
                "value": {"x": 120.0, "max_width": None},
            }
        ]
    }
    response = client.post(
        "/api/editor/problems/0001/layout-patch/",
        data=json.dumps(payload),
        content_type="application/json",
    )
    assert response.status_code == 200
    updated = (problem_dir / "problem.dsl.py").read_text(encoding="utf-8")
    assert "x=120.0" in updated
    assert "max_width" not in updated


def test_layout_patch_ignores_polygon_path_d_compat_field(tmp_path: Path) -> None:
    client = _setup_django(tmp_path)
    dsl_text = """
from modu_math.dsl import PolygonSlot

SLOTS = (
    PolygonSlot(id="slot.poly", points=((0, 0), (10, 0), (0, 10)), stroke="#111111"),
)
""".lstrip()
    problem_dir = _write_problem(tmp_path, "0001", dsl_text)

    payload = {
        "patches": [
            {
                "target": "slot.poly",
                "op": "update",
                "value": {
                    "points": [[1, 2], [11, 2], [1, 12]],
                    "d": "M 1 2 L 11 2 L 1 12 Z",
                },
            }
        ]
    }
    response = client.post(
        "/api/editor/problems/0001/layout-patch/",
        data=json.dumps(payload),
        content_type="application/json",
    )

    assert response.status_code == 200
    updated = (problem_dir / "problem.dsl.py").read_text(encoding="utf-8")
    assert "points = [[1, 2], [11, 2], [1, 12]]" in updated
    assert 'd="M 1 2 L 11 2 L 1 12 Z"' not in updated


def test_layout_patch_can_skip_formatting_for_fast_drag_save(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    client = _setup_django(tmp_path)
    dsl_text = """
from modu_math.dsl import TextSlot

SLOTS = (
    TextSlot(id="slot.q1", text="A", x=10.0, y=20.0, font_size=12),
)
""".lstrip()
    problem_dir = _write_problem(tmp_path, "0001", dsl_text)

    from modu_math_web.editor.services import dsl_patch

    def fail_format(_: str) -> str:
        raise AssertionError("formatter should be skipped")

    monkeypatch.setattr(dsl_patch, "format_dsl_source", fail_format)

    response = client.post(
        "/api/editor/problems/0001/layout-patch/",
        data=json.dumps(
            {
                "format": False,
                "patches": [
                    {
                        "target": "slot.q1",
                        "op": "update",
                        "value": {"x": 15.0, "y": 25.0},
                    }
                ],
            }
        ),
        content_type="application/json",
    )

    assert response.status_code == 200
    updated = (problem_dir / "problem.dsl.py").read_text(encoding="utf-8")
    assert "x = 15.0" in updated
    assert "y = 25.0" in updated


def test_layout_patch_reports_dsl_syntax_error_as_bad_request(tmp_path: Path) -> None:
    client = _setup_django(tmp_path)
    _write_problem(
        tmp_path,
        "0001",
        """
from modu_math.dsl import TextSlot

SLOTS = (
    TextSlot(id="slot.q1", text="A", x=10.0, y=20.0, font_size=12),
)
00123
""".lstrip(),
    )

    response = client.post(
        "/api/editor/problems/0001/layout-patch/",
        data=json.dumps(
            {
                "patches": [
                    {
                        "target": "slot.q1",
                        "op": "update",
                        "value": {"x": 15.0},
                    }
                ],
            }
        ),
        content_type="application/json",
    )

    assert response.status_code == 400
    payload = response.json()
    assert payload["ok"] is False
    assert "DSL syntax error" in payload["error"]


def test_layout_patch_add_slot_falls_back_to_first_region_when_no_diagram_region(
    tmp_path: Path,
) -> None:
    client = _setup_django(tmp_path)
    problem_dir = _write_problem(
        tmp_path,
        "0001",
        """
from modu_math.dsl import ProblemTemplate, Region, TextSlot

PROBLEM_TEMPLATE = ProblemTemplate(
    id="p",
    title="p",
    regions=(Region(id="region.stem", role="stem", flow="absolute", slot_ids=("slot.q1",)),),
    slots=(TextSlot(id="slot.q1", text="A", x=10, y=20, font_size=12),),
)
""".lstrip(),
    )

    response = client.post(
        "/api/editor/problems/0001/layout-patch/",
        data=json.dumps(
            {
                "patches": [
                    {
                        "target": "slot.editor_next.rect.1",
                        "op": "add",
                        "value": {
                            "kind": "rect",
                            "content": {
                                "x": 30,
                                "y": 40,
                                "width": 50,
                                "height": 60,
                                "fill": "none",
                                "stroke": "#111827",
                            },
                        },
                    }
                ],
            }
        ),
        content_type="application/json",
    )

    assert response.status_code == 200
    updated = (problem_dir / "problem.dsl.py").read_text(encoding="utf-8")
    assert "slot.editor_next.rect.1" in updated
    assert '"slot.q1", "slot.editor_next.rect.1"' in updated


def test_layout_patch_add_polygon_ignores_path_d_compat_field(tmp_path: Path) -> None:
    client = _setup_django(tmp_path)
    problem_dir = _write_problem(
        tmp_path,
        "0001",
        """
from modu_math.dsl import Canvas, ProblemTemplate, Region

PROBLEM_TEMPLATE = ProblemTemplate(
    id="p",
    title="p",
    canvas=Canvas(width=100, height=100),
    regions=(Region(id="region.diagram", role="diagram", flow="absolute", slot_ids=()),),
    slots=(),
)
""".lstrip(),
    )

    response = client.post(
        "/api/editor/problems/0001/layout-patch/",
        data=json.dumps(
            {
                "patches": [
                    {
                        "target": "slot.poly",
                        "op": "add",
                        "value": {
                            "kind": "polygon",
                            "region_id": "region.diagram",
                            "content": {
                                "points": [[1, 2], [11, 2], [1, 12]],
                                "d": "M 1 2 L 11 2 L 1 12 Z",
                                "stroke": "#111111",
                            },
                        },
                    }
                ]
            }
        ),
        content_type="application/json",
    )

    assert response.status_code == 200
    updated = (problem_dir / "problem.dsl.py").read_text(encoding="utf-8")
    assert "PolygonSlot" in updated
    assert "points=[[1, 2], [11, 2], [1, 12]]" in updated
    assert 'd="M 1 2 L 11 2 L 1 12 Z"' not in updated


def test_layout_patch_groups_and_ungroups_slots(tmp_path: Path) -> None:
    client = _setup_django(tmp_path)
    problem_dir = _write_problem(
        tmp_path,
        "0001",
        """
from modu_math.dsl import Canvas, ProblemTemplate, Region, TextSlot

PROBLEM_TEMPLATE = ProblemTemplate(
    id="p",
    title="p",
    canvas=Canvas(width=100, height=100),
    regions=(Region(id="region.diagram", role="diagram", flow="absolute", slot_ids=("slot.a", "slot.b")),),
    slots=(
        TextSlot(id="slot.a", text="A", x=10, y=20),
        TextSlot(id="slot.b", text="B", x=40, y=20),
    ),
)
""".lstrip(),
    )

    response = client.post(
        "/api/editor/problems/0001/layout-patch/",
        data=json.dumps(
            {
                "patches": [
                    {
                        "target": "group.editor",
                        "op": "group",
                        "value": {
                            "member_ids": ["slot.a", "slot.b"],
                            "role": "custom",
                        },
                    }
                ]
            }
        ),
        content_type="application/json",
    )

    assert response.status_code == 200
    grouped = (problem_dir / "problem.dsl.py").read_text(encoding="utf-8")
    assert "Group" in grouped
    assert 'id="group.editor"' in grouped
    assert 'member_ids=("slot.a", "slot.b")' in grouped

    response = client.post(
        "/api/editor/problems/0001/layout-patch/",
        data=json.dumps({"patches": [{"target": "group.editor", "op": "ungroup"}]}),
        content_type="application/json",
    )

    assert response.status_code == 200
    ungrouped = (problem_dir / "problem.dsl.py").read_text(encoding="utf-8")
    assert 'id="group.editor"' not in ungrouped
    assert "slot.a" in ungrouped
    assert "slot.b" in ungrouped


def test_layout_patch_group_with_prior_fast_override_preserves_position(tmp_path: Path) -> None:
    """ED-05: grouping via DSL path after a prior fast override preserves both group and override position."""
    client = _setup_django(tmp_path)
    problem_dir = _write_problem(
        tmp_path,
        "0001",
        """
from modu_math.dsl import Canvas, ProblemTemplate, Region, TextSlot

PROBLEM_TEMPLATE = ProblemTemplate(
    id="p",
    title="p",
    canvas=Canvas(width=100, height=100),
    regions=(Region(id="region.diagram", role="diagram", flow="absolute", slot_ids=("slot.a", "slot.b")),),
    slots=(
        TextSlot(id="slot.a", text="A", x=10, y=20),
        TextSlot(id="slot.b", text="B", x=40, y=20),
    ),
)
""".lstrip(),
    )

    move_res = client.post(
        "/api/editor/problems/0001/layout-patch/",
        data=json.dumps({
            "format": False,
            "fast": True,
            "patches": [{"target": "slot.a", "op": "update", "value": {"x": 55, "y": 65}}],
        }),
        content_type="application/json",
    )
    assert move_res.status_code == 200
    assert (problem_dir / "problem.editor_overrides.json").is_file()

    group_res = client.post(
        "/api/editor/problems/0001/layout-patch/",
        data=json.dumps({
            "format": False,
            "fast": True,
            "patches": [{
                "target": "group.editor",
                "op": "group",
                "value": {"member_ids": ["slot.a", "slot.b"], "role": "custom"},
            }],
        }),
        content_type="application/json",
    )
    assert group_res.status_code == 200

    build_res = client.post("/api/editor/problems/0001/build/", data="{}", content_type="application/json")
    assert build_res.status_code == 200
    layout = json.loads((problem_dir / "problem.layout.json").read_text(encoding="utf-8"))
    assert any(g.get("id") == "group.editor" for g in layout.get("groups", []))
    slot_a = next(s for s in layout["slots"] if s["id"] == "slot.a")
    assert slot_a["content"]["x"] == 55
    assert slot_a["content"]["y"] == 65


def test_copy_group_in_exported_template(tmp_path: Path) -> None:
    client = _setup_django(tmp_path)
    directory = _write_problem(tmp_path, "0001", """from modu_math.dsl import Canvas, Group, LineSlot, PolygonSlot, ProblemTemplate, Region

def build_problem_template():
    slots = (
        PolygonSlot(id="a", points=((10, 10), (20, 20), (10, 20))),
        LineSlot(id="b", x1=20, y1=20, x2=30, y2=10),
    )
    regions = (Region(id="diagram", role="diagram", slot_ids=("a", "b")),)
    groups = (Group(id="editor.original", member_ids=("a", "b")),)
    return ProblemTemplate(id="p", title="p", canvas=Canvas(width=100, height=100),
                           slots=slots, regions=regions, groups=groups)

PROBLEM_TEMPLATE = build_problem_template()
""")
    patches = [
        {"op": "add", "target": target, "value": {
            "kind": "line", "region_id": "diagram",
            "content": {"x1": x, "y1": 10, "x2": x+10, "y2": 20, "flow_block": None},
        }}
        for target, x in [("c", 30), ("d", 40)]
    ]
    patches.insert(0, {"op": "update", "target": "a", "value": {"d": "M 12 12 L 22 22 L 12 22 Z"}})
    patches.append({"op": "group", "target": "editor.copy", "value": {"member_ids": ["c", "d"]}})
    response = client.post("/api/editor/problems/0001/layout-patch/",
                           data=json.dumps({"patches": patches, "fast": True, "format": False}),
                           content_type="application/json")
    assert response.status_code == 200, response.content
    import runpy
    template = runpy.run_path(str(directory / "problem.dsl.py"))["PROBLEM_TEMPLATE"]
    assert [g.member_ids for g in template.groups] == [("a", "b"), ("c", "d")]
    assert list(template.slots[0].points[0]) == [12, 12]
    assert template.regions[0].slot_ids == ("a", "b", "c", "d")
    assert [slot.id for slot in template.slots] == ["a", "b", "c", "d"]


def test_build_endpoint_generates_artifacts_without_shell_script(
    tmp_path: Path,
) -> None:
    client = _setup_django(tmp_path)
    dsl_text = """
from modu_math.dsl import Canvas, ProblemTemplate, Region, TextSlot

PROBLEM_TEMPLATE = ProblemTemplate(
    id="p_build",
    title="build",
    canvas=Canvas(width=300, height=200),
    regions=(Region(id="region.stem", role="stem", slot_ids=("slot.q",)),),
    slots=(TextSlot(id="slot.q", text="2 + 3 = ?", x=20, y=40),),
)
""".lstrip()
    problem_dir = _write_problem(tmp_path, "0001", dsl_text)

    response = client.post("/api/editor/problems/0001/build/")

    assert response.status_code == 200
    body = response.json()
    assert body["ok"] is True
    assert "build_ok" in body["stdout"]
    assert (problem_dir / "problem.layout.json").exists()
    assert (problem_dir / "problem.renderer.json").exists()
    assert not (problem_dir / "problem.svg").exists()


def test_failed_build_returns_the_error_without_stale_artifacts(
    tmp_path: Path,
) -> None:
    client = _setup_django(tmp_path)
    problem_dir = _write_problem(
        tmp_path,
        "0001",
        "BROKEN = true\n",
    )
    (problem_dir / "problem.semantic.json").write_text(
        json.dumps({"problem_id": "stale"}), encoding="utf-8"
    )
    (problem_dir / "problem.svg").write_text(
        "<svg>" + ("A" * 50_000) + "</svg>", encoding="utf-8"
    )

    response = client.post("/api/editor/problems/0001/build/")

    assert response.status_code == 500
    body = response.json()
    assert body["ok"] is False
    assert body["error"] == "name 'true' is not defined"
    assert body["artifacts"] == {}
    assert len(response.content) < 1_000


@pytest.mark.parametrize("review_mode", [None, "panel_input", "canvas_slots"])
def test_build_endpoint_preserves_deleted_blank_answer_slot_override(
    tmp_path: Path, review_mode: str | None,
) -> None:
    client = _setup_django(tmp_path)
    dsl_text = """
from modu_math.dsl import BlankSlot, Canvas, ProblemTemplate, Region

ANSWER = {
    "value": 7,
    "unit": "",
    "blanks": [{"id": "slot.answer", "slot_id": "slot.answer", "expected": 7}],
    "choices": [],
    "answer_key": [{"slot_id": "slot.answer", "value": 7}],
}

PROBLEM_TEMPLATE = ProblemTemplate(
    id="p_deleted_answer",
    title="deleted answer",
    canvas=Canvas(width=300, height=200),
    regions=(Region(id="region.stem", role="stem", slot_ids=("slot.answer",)),),
    slots=(BlankSlot(
        id="slot.answer",
        answer_key="7",
        placeholder="?",
    ),),
)

SEMANTIC_OVERRIDE = {
    "problem_id": "p_deleted_answer",
    "problem_type": "numeric",
    "metadata": {"required_layout_ids": ["slot.answer"]},
    "domain": {"objects": [], "relations": []},
    "answer": ANSWER,
}
""".lstrip()
    if review_mode:
        review = {
            "mode": review_mode,
            "status": "verified",
            "answers": [{"ref": "slot.answer", "value": "7", "unit": "명"}],
        }
        dsl_text += f"\nEDITOR_ANSWER_REVIEW = {review!r}\n"
    problem_dir = _write_problem(tmp_path, "0001", dsl_text)
    overrides_path = problem_dir / "problem.editor_overrides.json"
    overrides_path.write_text(
        json.dumps(
            {"version": 1, "deleted_slots": ["slot.answer"]}, ensure_ascii=False
        ),
        encoding="utf-8",
    )

    response = client.post("/api/editor/problems/0001/build/")

    assert response.status_code == 200
    body = response.json()
    assert body["ok"] is True
    assert body["artifacts"]["semantic"]["metadata"]["required_layout_ids"] == []
    layout = json.loads((problem_dir / "problem.layout.json").read_text())
    assert all(slot.get("id") != "slot.answer" for slot in layout["slots"])
    overrides = json.loads(overrides_path.read_text(encoding="utf-8"))
    assert overrides["deleted_slots"] == ["slot.answer"]
    if review_mode:
        answer = body["artifacts"]["semantic"]["answer"]
        assert answer["presentation"]["mode"] == "panel_input"
        assert answer["presentation"]["review"]["answers"] == [{"value": "7", "unit": "명"}]
        assert answer["answer_key"] == [{"value": "7", "unit": "명"}]


def test_build_endpoint_normalizes_solvable_plan_string(tmp_path: Path) -> None:
    client = _setup_django(tmp_path)
    dsl_text = """
from modu_math.dsl import Canvas, ProblemTemplate, Region, TextSlot

PROBLEM_TEMPLATE = ProblemTemplate(
    id="p_plan",
    title="build",
    canvas=Canvas(width=300, height=200),
    regions=(Region(id="region.stem", role="stem", slot_ids=("slot.q",)),),
    slots=(TextSlot(id="slot.q", text="2 + 3 = ?", x=20, y=40),),
)

SEMANTIC_OVERRIDE = {
    "problem_id": "p_plan",
    "answer": {"blanks": [], "choices": [], "answer_key": [], "value": 5, "unit": ""},
}

SOLVABLE = {
    "schema": "modu.solvable.v1.2",
    "problem_id": "p_plan",
    "problem_type": "addition",
    "inputs": {"target_label": "sum", "unit": ""},
    "given": [{"ref": "input.a", "value": 2}, {"ref": "input.b", "value": 3}],
    "target": {"ref": "answer.value", "type": "number"},
    "understanding": {
        "summary": "Find the total by adding two given numbers.",
        "facts": [
            {"ref": "input.a", "label": "first number", "value": 2, "unit": "", "source": "explicit"},
            {"ref": "input.b", "label": "second number", "value": 3, "unit": "", "source": "explicit"},
        ],
        "unknowns": [
            {"ref": "answer.value", "label": "sum", "unit": ""}
        ],
        "relation": {
            "type": "part_part_whole",
            "statement": "Add the two parts to get the whole.",
            "symbolic": "input.a + input.b = answer.value",
        },
        "diagnostic_questions": [
            {
                "id": "understand.target",
                "type": "multiple_choice",
                "prompt": "What should we find?",
                "choices": ["first number", "second number", "sum"],
                "answer_index": 2,
            }
        ],
    },
    "method": "addition",
    "plan": "Add the two numbers.",
    "steps": [{"id": "step.1", "expr": "2 + 3", "value": 5}],
    "checks": [{"id": "check.1", "expr": "5 == 5", "expected": True, "actual": True, "pass": True}],
    "answer": {"blanks": [], "choices": [], "answer_key": [], "value": 5, "unit": ""},
}
""".lstrip()
    problem_dir = _write_problem(tmp_path, "0001", dsl_text)

    response = client.post("/api/editor/problems/0001/build/")

    assert response.status_code == 200
    body = response.json()
    assert body["ok"] is True
    solvable = json.loads(
        (problem_dir / "problem.solvable.v1.2.json").read_text(encoding="utf-8")
    )
    assert solvable["plan"] == ["Add the two numbers."]


def test_build_attaches_single_submit_slot_to_scalar_answers() -> None:
    from modu_math_web.editor.services.build import _attach_single_submit_slot_answer

    layout = {
        "slots": [
            {
                "id": "slot.answer.visual",
                "kind": "rect",
                "content": {
                    "interaction": {
                        "type": "input",
                        "role": "answer",
                        "include_in_submission": True,
                    }
                },
            },
            {"id": "slot.answer.legacy", "kind": "blank", "content": {}},
        ]
    }
    semantic = {
        "answer": {
            "type": "numeric",
            "value": 490,
            "blanks": [
                {
                    "id": "slot.answer.legacy",
                    "slot_id": "slot.answer.legacy",
                    "expected": "490",
                }
            ],
        }
    }
    solvable = {"answer": {"type": "numeric", "value": 490}}

    semantic, solvable = _attach_single_submit_slot_answer(
        layout=layout, semantic=semantic, solvable=solvable
    )

    expected_key = [{"slot_id": "slot.answer.visual", "value": 490}]
    assert semantic["answer"]["answer_key"] == expected_key
    assert solvable["answer"]["answer_key"] == expected_key
    assert semantic["answer"]["blanks"][0]["slot_id"] == "slot.answer.visual"
    assert solvable["answer"]["blanks"][0]["slot_id"] == "slot.answer.visual"


def test_detail_rewrites_relative_svg_image_assets(tmp_path: Path) -> None:
    client = _setup_django(tmp_path)
    dsl_text = "from modu_math.dsl import TextSlot\n"
    problem_dir = _write_problem(tmp_path, "0001", dsl_text)
    (problem_dir / "local.png").write_bytes(b"png")
    (problem_dir / "problem.svg").write_text(
        '<svg><image href="local.png" /><image href="data:image/png;base64,AAA" /></svg>',
        encoding="utf-8",
    )

    response = client.get("/api/editor/problems/0001/")

    assert response.status_code == 200
    svg = response.json()["svg"]
    assert 'href="/api/editor/assets/0001/local.png"' in svg
    assert 'href="data:image/png;base64,AAA"' in svg


def test_problem_asset_serves_file_from_problem_folder(tmp_path: Path) -> None:
    client = _setup_django(tmp_path)
    problem_dir = _write_problem(
        tmp_path, "0001", "from modu_math.dsl import TextSlot\n"
    )
    (problem_dir / "local.png").write_bytes(b"png")

    response = client.get("/api/editor/assets/0001/local.png")

    assert response.status_code == 200
    assert b"".join(response.streaming_content) == b"png"


def test_problem_asset_input_png_falls_back_to_stem_png_with_and_without_dsl_file(tmp_path: Path) -> None:
    client = _setup_django(tmp_path)
    unit_dir = tmp_path / "examples" / "problems" / "ko" / "unit_01"
    unit_dir.mkdir(parents=True, exist_ok=True)

    # Case 1: .dsl.py + <stem>.png on disk
    (unit_dir / "P3_1_01_00040_02135.dsl.py").write_text("from modu_math.dsl import TextSlot\n", encoding="utf-8")
    (unit_dir / "P3_1_01_00040_02135.png").write_bytes(b"stem-png-with-dsl")

    res_with_dsl = client.get("/api/editor/assets/ko/unit_01/P3_1_01_00040_02135.dsl.py/input.png")
    assert res_with_dsl.status_code == 200
    assert b"".join(res_with_dsl.streaming_content) == b"stem-png-with-dsl"

    # list_problem_directories(include_artifacts=True) also marks has_input_png=True for <stem>.png
    res_list = client.get("/api/editor/problems/?artifacts=1")
    assert res_list.status_code == 200
    matched = [p for p in res_list.json()["problems"] if p["problem_id"] == "ko/unit_01/P3_1_01_00040_02135.dsl.py"]
    assert matched and matched[0]["has_input_png"] is True

    # Case 2: Problem Bank item where .dsl.py is in DB (not on disk), only <stem>.png is on disk
    (unit_dir / "P3_1_01_00040_07646.png").write_bytes(b"stem-png-db-only")
    (unit_dir / "secret.txt").write_text("nope", encoding="utf-8")

    res_db_only = client.get("/api/editor/assets/ko/unit_01/P3_1_01_00040_07646.dsl.py/input.png")
    assert res_db_only.status_code == 200
    assert b"".join(res_db_only.streaming_content) == b"stem-png-db-only"

    # Non-image files must remain blocked when .dsl.py does not exist on disk
    res_non_image = client.get("/api/editor/assets/ko/unit_01/P3_1_01_00040_07646.dsl.py/secret.txt")
    assert res_non_image.status_code == 404


def test_layout_patch_updates_textboxslot_box_fields(tmp_path: Path) -> None:
    client = _setup_django(tmp_path)
    dsl_text = """
from modu_math.dsl import TextBoxSlot

SLOTS = (
    TextBoxSlot(id="slot.tb", text="A", x=10.0, y=20.0, width=80.0, height=30.0, font_size=12),
)
""".lstrip()
    problem_dir = _write_problem(tmp_path, "0001", dsl_text)

    payload = {
        "patches": [
            {
                "target": "slot.tb",
                "op": "update",
                "value": {"x": 12.0, "y": 24.0, "width": 120.0, "height": 48.0},
            }
        ]
    }
    response = client.post(
        "/api/editor/problems/0001/layout-patch/",
        data=json.dumps(payload),
        content_type="application/json",
    )
    assert response.status_code == 200
    updated = (problem_dir / "problem.dsl.py").read_text(encoding="utf-8")
    assert "x=12.0" in updated
    assert "y=24.0" in updated
    assert "width=120.0" in updated
    assert "height=48.0" in updated


def test_layout_patch_converts_textslot_to_textboxslot_when_width_patched(
    tmp_path: Path,
) -> None:
    client = _setup_django(tmp_path)
    dsl_text = """
from modu_math.dsl import TextSlot

SLOTS = (
    TextSlot(id="slot.q1", text="Sample question", x=10.0, y=20.0, font_size=28),
)
""".lstrip()
    problem_dir = _write_problem(tmp_path, "0001", dsl_text)

    payload = {
        "patches": [
            {
                "target": "slot.q1",
                "op": "update",
                "value": {
                    "x": 35.0,
                    "y": 45.0,
                    "width": 780.0,
                    "height": 110.0,
                    "align": "left",
                    "line_height": 1.25,
                },
            }
        ]
    }
    response = client.post(
        "/api/editor/problems/0001/layout-patch/",
        data=json.dumps(payload),
        content_type="application/json",
    )
    assert response.status_code == 200
    updated = (problem_dir / "problem.dsl.py").read_text(encoding="utf-8")
    assert "TextBoxSlot" in updated
    assert "width=780.0" in updated
    assert "height=110.0" in updated
    assert "x=35.0" in updated
    assert "y=45.0" in updated


def test_layout_patch_updates_anchored_textslot_without_converting_to_textbox(
    tmp_path: Path,
) -> None:
    client = _setup_django(tmp_path)
    dsl_text = """
from modu_math.dsl import Canvas, ProblemTemplate, Region, TextSlot

PROBLEM_TEMPLATE = ProblemTemplate(
    id="P3_1_01_00040_02155_2",
    title="테스트",
    canvas=Canvas(width=760, height=250),
    regions=(Region(id="region.diagram", role="diagram", flow="absolute", slot_ids=("slot.addend_2_1", "slot.label_1")),),
    slots=(
        TextSlot(id="slot.label_1", text="(1)", prompt="번호", x=40.0, y=88.0, font_size=24, anchor="start", fill="#111111"),
        TextSlot(id="slot.addend_2_1", text="654", prompt="위 수", x=396.0, y=88.0, font_size=28, anchor="end", fill="#111111"),
    ),
)
""".lstrip()
    problem_dir = _write_problem(tmp_path, "02155_2", dsl_text)

    payload = {
        "patches": [
            {
                "target": "slot.addend_2_1",
                "op": "update",
                "value": {
                    "text": "789",
                    "x": 400.0,
                    "y": 90.0,
                    "font_size": 30,
                },
            }
        ]
    }
    response = client.post(
        "/api/editor/problems/02155_2/layout-patch/",
        data=json.dumps(payload),
        content_type="application/json",
    )
    assert response.status_code == 200
    updated = (problem_dir / "problem.dsl.py").read_text(encoding="utf-8")
    assert 'text="789"' in updated
    assert "x=400.0" in updated
    assert "y=90.0" in updated
    assert "font_size=30" in updated
    assert 'anchor="end"' in updated
    assert "TextSlot" in updated

    # Verify building problem succeeds without any errors
    spec = importlib.util.spec_from_file_location(
        "test_dsl", problem_dir / "problem.dsl.py"
    )
    assert spec and spec.loader
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)
    assert mod.PROBLEM_TEMPLATE is not None


def test_layout_patch_converts_anchored_textslot_to_textbox_cleanly_without_invalid_kwargs(
    tmp_path: Path,
) -> None:
    client = _setup_django(tmp_path)
    dsl_text = """
from modu_math.dsl import Canvas, ProblemTemplate, Region, TextSlot

PROBLEM_TEMPLATE = ProblemTemplate(
    id="P3_1_01_00040_02155_2",
    title="테스트",
    canvas=Canvas(width=760, height=250),
    regions=(Region(id="region.diagram", role="diagram", flow="absolute", slot_ids=("slot.addend_2_1",)),),
    slots=(
        TextSlot(id="slot.addend_2_1", text="654", prompt="위 수", x=396.0, y=88.0, font_size=28, anchor="end", fill="#111111"),
    ),
)
""".lstrip()
    problem_dir = _write_problem(tmp_path, "02155_2", dsl_text)

    payload = {
        "patches": [
            {
                "target": "slot.addend_2_1",
                "op": "update",
                "value": {
                    "width": 100.0,
                    "height": 40.0,
                    "align": "right",
                    "kind": "text_box",
                },
            }
        ]
    }
    response = client.post(
        "/api/editor/problems/02155_2/layout-patch/",
        data=json.dumps(payload),
        content_type="application/json",
    )
    assert response.status_code == 200
    updated = (problem_dir / "problem.dsl.py").read_text(encoding="utf-8")
    assert "TextBoxSlot" in updated
    assert 'anchor="end"' not in updated
    assert "width=100.0" in updated
    assert "height=40.0" in updated
    assert 'align="right"' in updated

    # Verify building problem succeeds without any errors
    spec = importlib.util.spec_from_file_location(
        "test_dsl_tb", problem_dir / "problem.dsl.py"
    )
    assert spec and spec.loader
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)
    assert mod.PROBLEM_TEMPLATE is not None


def test_layout_patch_and_build_p3_1_01_00040_02155_3(tmp_path: Path) -> None:
    client = _setup_django(tmp_path)
    dsl_text = """
from modu_math.dsl import Canvas, ProblemTemplate, Region, TextSlot

PROBLEM_TEMPLATE = ProblemTemplate(
    id="P3_1_01_00040_02155_3",
    title="세 자리 수의 덧셈 계산",
    canvas=Canvas(width=760, height=250),
    regions=(Region(id="region.problems", role="diagram", flow="absolute", slot_ids=("slot.label_3", "slot.addend_3_1", "slot.plus_3", "slot.addend_3_2")),),
    slots=(
        TextSlot(id="slot.label_3", text="(3)", prompt="세 번째 계산 번호", x=480, y=88, font_size=24, anchor="start", fill="#111111"),
        TextSlot(id="slot.addend_3_1", text="296", prompt="세 번째 덧셈의 위 수 296", x=616, y=88, font_size=28, anchor="end", fill="#111111"),
        TextSlot(id="slot.plus_3", text="+", prompt="세 번째 덧셈 기호", x=551, y=135, font_size=28, anchor="middle", fill="#111111"),
        TextSlot(id="slot.addend_3_2", text="758", prompt="세 번째 덧셈의 아래 수 758", x=616, y=135, font_size=28, anchor="end", fill="#111111"),
    ),
)
""".lstrip()
    problem_dir = _write_problem(tmp_path, "02155_3", dsl_text)

    # Patch multiple text slots like in the web editor
    payload = {
        "patches": [
            {
                "target": "slot.addend_3_1",
                "op": "update",
                "value": {
                    "text": "300",
                    "x": 620.0,
                    "y": 90.0,
                },
            },
            {
                "target": "slot.plus_3",
                "op": "update",
                "value": {
                    "x": 555.0,
                    "y": 138.0,
                },
            },
        ]
    }
    response = client.post(
        "/api/editor/problems/02155_3/layout-patch/",
        data=json.dumps(payload),
        content_type="application/json",
    )
    assert response.status_code == 200
    updated = (problem_dir / "problem.dsl.py").read_text(encoding="utf-8")
    assert 'text="300"' in updated
    assert "x=620.0" in updated
    assert 'anchor="end"' in updated
    assert "x=555.0" in updated
    assert 'anchor="middle"' in updated

    # Build and verify no errors
    spec = importlib.util.spec_from_file_location(
        "test_dsl_02155_3", problem_dir / "problem.dsl.py"
    )
    assert spec and spec.loader
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)
    assert mod.PROBLEM_TEMPLATE is not None


def test_layout_patch_and_build_p3_1_01_00040_15612_with_textboxslot_kind(
    tmp_path: Path,
) -> None:
    client = _setup_django(tmp_path)
    dsl_text = """
from modu_math.dsl import Canvas, ProblemTemplate, Region, TextBoxSlot

PROBLEM_TEMPLATE = ProblemTemplate(
    id="P3_1_01_00040_15612",
    title="합이 가장 큰 식 찾기",
    canvas=Canvas(width=900, height=220),
    regions=(Region(id="region.stem", role="stem", flow="absolute", slot_ids=("konva_1786192274303_paste_953794_0",)),),
    slots=(
        TextBoxSlot(id="konva_1786192274303_paste_953794_0", text="(   )", x=311.853, y=159.18, font_size=21, fill="#202124", width=47.295, height=35.0, align="left", line_height=1.25),
    ),
)
""".lstrip()
    problem_dir = _write_problem(tmp_path, "15612", dsl_text)

    # Patch with kind: "text_box" (as sent by Konva/web editor)
    payload = {
        "patches": [
            {
                "target": "konva_1786192274303_paste_953794_0",
                "op": "update",
                "value": {
                    "kind": "text_box",
                    "text": "(   )",
                    "x": 320.0,
                    "y": 160.0,
                    "width": 50.0,
                    "height": 36.0,
                    "font_size": 22,
                    "fill": "#202124",
                    "align": "left",
                    "line_height": 1.25,
                },
            }
        ]
    }
    response = client.post(
        "/api/editor/problems/15612/layout-patch/",
        data=json.dumps(payload),
        content_type="application/json",
    )
    assert response.status_code == 200
    updated = (problem_dir / "problem.dsl.py").read_text(encoding="utf-8")
    assert "TextBoxSlot" in updated
    assert "x=320.0" in updated
    assert "y=160.0" in updated
    assert "width=50.0" in updated
    assert "height=36.0" in updated
    assert "kind=" not in updated

    # Build and verify no errors
    spec = importlib.util.spec_from_file_location(
        "test_dsl_15612", problem_dir / "problem.dsl.py"
    )
    assert spec and spec.loader
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)
    assert mod.PROBLEM_TEMPLATE is not None


def test_layout_patch_saves_override_for_helper_generated_slot_p3_1_01_00040_15726(
    tmp_path: Path,
) -> None:
    client = _setup_django(tmp_path)
    dsl_text = """
from modu_math.dsl import Canvas, ProblemTemplate, Region, TextSlot

def _helper_slots(prefix: str):
    return (TextSlot(id=f"slot.{prefix}.label", text="262", x=96, y=90, font_size=12, anchor="middle"),)

PROBLEM_TEMPLATE = ProblemTemplate(
    id="P3_1_01_00040_15726",
    title="수 모형",
    canvas=Canvas(width=400, height=200),
    regions=(Region(id="region.models", role="diagram", flow="absolute", slot_ids=("slot.model262.label",)),),
    slots=(*_helper_slots("model262"),),
)
""".lstrip()
    problem_dir = _write_problem(tmp_path, "15726", dsl_text)

    payload = {
        "patches": [
            {
                "target": "slot.model262.label",
                "op": "update",
                "value": {
                    "kind": "text",
                    "x": 100.0,
                    "y": 95.0,
                    "font_size": 14,
                },
            }
        ]
    }
    response = client.post(
        "/api/editor/problems/15726/layout-patch/",
        data=json.dumps(payload),
        content_type="application/json",
    )
    assert response.status_code == 200
    override_file = problem_dir / "problem.editor_overrides.json"
    assert override_file.exists()
    override_data = json.loads(override_file.read_text(encoding="utf-8"))
    assert "slot.model262.label" in override_data.get("slots", {})
    assert override_data["slots"]["slot.model262.label"]["x"] == 100.0
    assert override_data["slots"]["slot.model262.label"]["y"] == 95.0


def test_layout_patch_updates_rectslot_size_fields(tmp_path: Path) -> None:
    client = _setup_django(tmp_path)
    dsl_text = """
from modu_math.dsl import RectSlot

SLOTS = (
    RectSlot(id="slot.box", x=10.0, y=20.0, width=30.0, height=40.0),
)
""".lstrip()
    problem_dir = _write_problem(tmp_path, "0001", dsl_text)

    payload = {
        "patches": [
            {
                "target": "slot.box",
                "op": "update",
                "value": {"x": 5.0, "y": 15.0, "width": 120.0, "height": 80.0},
            }
        ]
    }
    response = client.post(
        "/api/editor/problems/0001/layout-patch/",
        data=json.dumps(payload),
        content_type="application/json",
    )
    assert response.status_code == 200
    updated = (problem_dir / "problem.dsl.py").read_text(encoding="utf-8")
    assert "x=5.0" in updated
    assert "y=15.0" in updated
    assert "width=120.0" in updated
    assert "height=80.0" in updated


def test_layout_patch_clears_stale_override_fields_after_dsl_slot_update(
    tmp_path: Path,
) -> None:
    client = _setup_django(tmp_path)
    dsl_text = """
from modu_math.dsl import RectSlot

SLOTS = (
    RectSlot(id="slot.box", x=10.0, y=20.0, width=30.0, height=40.0),
)
""".lstrip()
    problem_dir = _write_problem(tmp_path, "0001", dsl_text)
    overrides_path = problem_dir / "problem.editor_overrides.json"
    overrides_path.write_text(
        json.dumps(
            {
                "version": 1,
                "slots": {
                    "slot.box": {
                        "x": 99.0,
                        "y": 88.0,
                        "width": 77.0,
                        "height": 66.0,
                        "fill": "#ffffff",
                    }
                },
            }
        ),
        encoding="utf-8",
    )

    payload = {
        "patches": [
            {
                "target": "slot.box",
                "op": "update",
                "value": {"x": 5.0, "y": 15.0, "width": 120.0},
            }
        ]
    }
    response = client.post(
        "/api/editor/problems/0001/layout-patch/",
        data=json.dumps(payload),
        content_type="application/json",
    )

    assert response.status_code == 200
    updated = (problem_dir / "problem.dsl.py").read_text(encoding="utf-8")
    assert "x=5.0" in updated
    assert "y=15.0" in updated
    assert "width=120.0" in updated
    overrides = json.loads(overrides_path.read_text(encoding="utf-8"))
    assert overrides["slots"]["slot.box"] == {"height": 66.0, "fill": "#ffffff"}


def test_layout_patch_for_suffixed_split_problem_prefers_editor_overrides(
    tmp_path: Path,
) -> None:
    client = _setup_django(tmp_path)
    dsl_text = """
from modu_math.dsl import Canvas, ProblemTemplate, Region, TextSlot

PROBLEM_TEMPLATE = ProblemTemplate(
    id="P3_1_01_00040_02163",
    title="split",
    canvas=Canvas(width=300, height=120),
    regions=(Region(id="region.diagram", role="diagram", flow="absolute", slot_ids=("slot.plus_2",)),),
    slots=(TextSlot(id="slot.plus_2", text="+", x=185.0, y=79.0),),
)
""".lstrip()
    problem_dir = tmp_path / "examples" / "problems" / "ko"
    problem_dir.mkdir(parents=True)
    dsl_path = problem_dir / "P3_1_01_00040_02163_2.dsl.py"
    dsl_path.write_text(dsl_text, encoding="utf-8")

    payload = {
        "patches": [
            {
                "target": "slot.plus_2",
                "op": "update",
                "value": {"x": 150.0, "y": 105.8},
            }
        ]
    }
    response = client.post(
        "/api/editor/problems/ko/P3_1_01_00040_02163_2.dsl.py/layout-patch/",
        data=json.dumps(payload),
        content_type="application/json",
    )

    assert response.status_code == 200
    assert dsl_path.read_text(encoding="utf-8") == dsl_text
    overrides = json.loads(
        (problem_dir / "P3_1_01_00040_02163_2.editor_overrides.json").read_text(
            encoding="utf-8"
        )
    )
    assert overrides["slots"]["slot.plus_2"] == {"x": 150.0, "y": 105.8}


def test_fast_layout_patch_adds_new_text_and_answer_slots_as_overrides(
    tmp_path: Path,
) -> None:
    client = _setup_django(tmp_path)
    dsl_text = """
from modu_math.dsl import Canvas, ProblemTemplate, Region, TextSlot

PROBLEM_TEMPLATE = ProblemTemplate(
    id="p_fast_add",
    title="fast add",
    canvas=Canvas(width=500, height=240),
    regions=(
        Region(id="region.stem", role="stem", flow="absolute", slot_ids=("slot.q",)),
        Region(id="region.diagram", role="diagram", flow="absolute", slot_ids=()),
    ),
    slots=(TextSlot(id="slot.q", text="A", x=10, y=20, font_size=24),),
)
""".lstrip()
    problem_dir = _write_problem(tmp_path, "0001", dsl_text)

    payload = {
        "format": False,
        "fast": True,
        "patches": [
            {
                "target": "konva_text_1",
                "op": "add",
                "value": {
                    "kind": "text_box",
                    "region_id": "region.diagram",
                    "content": {
                        "text": "보기",
                        "x": 120.0,
                        "y": 60.0,
                        "width": 70.0,
                        "height": 36.0,
                        "font_size": 24,
                        "align": "center",
                    },
                },
            },
            {
                "target": "konva_answer_1",
                "op": "add",
                "value": {
                    "kind": "rect",
                    "region_id": "region.diagram",
                    "content": {
                        "x": 220.0,
                        "y": 120.0,
                        "width": 90.0,
                        "height": 42.0,
                        "fill": "none",
                        "stroke": "#111827",
                        "interaction": {
                            "type": "input",
                            "role": "answer",
                            "include_in_submission": True,
                        },
                    },
                },
            },
        ],
    }

    response = client.post(
        "/api/editor/problems/0001/layout-patch/",
        data=json.dumps(payload),
        content_type="application/json",
    )

    assert response.status_code == 200
    assert (problem_dir / "problem.dsl.py").read_text(encoding="utf-8") == dsl_text
    overrides = json.loads(
        (problem_dir / "problem.editor_overrides.json").read_text(encoding="utf-8")
    )
    assert overrides["slots"]["konva_text_1"]["text"] == "보기"
    assert overrides["slots"]["konva_answer_1"]["interaction"]["role"] == "answer"
    assert overrides["slot_regions"] == {
        "konva_text_1": "region.diagram",
        "konva_answer_1": "region.diagram",
    }

    layout = {
        "regions": [
            {"id": "region.stem", "slot_ids": ["slot.q"]},
            {"id": "region.diagram", "slot_ids": []},
        ],
        "slots": [
            {
                "id": "slot.q",
                "kind": "text",
                "content": {"text": "A", "x": 10, "y": 20},
            }
        ],
        "reading_order": ["slot.q"],
    }
    applied = apply_editor_overrides(layout, overrides)
    slots = {slot["id"]: slot for slot in applied["slots"]}
    assert slots["konva_text_1"]["kind"] == "text_box"
    assert slots["konva_answer_1"]["kind"] == "rect"
    assert "konva_text_1" in applied["regions"][1]["slot_ids"]
    assert "konva_answer_1" in applied["regions"][1]["slot_ids"]


def test_layout_patch_adds_image_slot_and_import(tmp_path: Path) -> None:
    client = _setup_django(tmp_path)
    dsl_text = """
from modu_math.dsl import Canvas, ProblemTemplate, Region, TextSlot

PROBLEM_TEMPLATE = ProblemTemplate(
    id="p_image_add",
    title="image add",
    canvas=Canvas(width=300, height=200),
    regions=(Region(id="region.diagram", role="diagram", flow="absolute", slot_ids=()),),
    slots=(TextSlot(id="slot.title", text="A"),),
)
""".lstrip()
    problem_dir = _write_problem(tmp_path, "0001", dsl_text)

    payload = {
        "patches": [
            {
                "target": "slot.image_1",
                "op": "add",
                "value": {
                    "kind": "image",
                    "region_id": "region.diagram",
                    "content": {
                        "href": "data:image/png;base64,AAAA",
                        "x": 10.0,
                        "y": 20.0,
                        "width": 80.0,
                        "height": 60.0,
                        "preserve_aspect_ratio": "xMidYMid meet",
                    },
                },
            }
        ]
    }
    response = client.post(
        "/api/editor/problems/0001/layout-patch/",
        data=json.dumps(payload),
        content_type="application/json",
    )

    assert response.status_code == 200
    updated = (problem_dir / "problem.dsl.py").read_text(encoding="utf-8")
    assert "ImageSlot" in updated
    assert "ImageSlot(" in updated
    assert "slot.image_1" in updated
    assert "data:image/png;base64,AAAA" in updated
    namespace: dict[str, object] = {}
    exec(updated, namespace)


def test_layout_patch_adds_image_slot_answer_metadata(tmp_path: Path) -> None:
    client = _setup_django(tmp_path)
    dsl_text = """
from modu_math.dsl import Canvas, ProblemTemplate, Region

PROBLEM_TEMPLATE = ProblemTemplate(
    id="p_image_answer_add",
    title="image answer add",
    canvas=Canvas(width=300, height=200),
    regions=(Region(id="region.diagram", role="diagram", flow="absolute", slot_ids=()),),
    slots=(),
)
""".lstrip()
    problem_dir = _write_problem(tmp_path, "0001", dsl_text)

    payload = {
        "patches": [
            {
                "target": "slot.image_answer",
                "op": "add",
                "value": {
                    "kind": "image",
                    "region_id": "region.diagram",
                    "content": {
                        "href": "data:image/png;base64,AAAA",
                        "x": 10.0,
                        "y": 20.0,
                        "width": 80.0,
                        "height": 60.0,
                        "interaction": {
                            "type": "input",
                            "role": "answer",
                            "value_type": "integer",
                        },
                        "input_style": {"font_size_mode": "auto"},
                    },
                },
            }
        ]
    }
    response = client.post(
        "/api/editor/problems/0001/layout-patch/",
        data=json.dumps(payload),
        content_type="application/json",
    )

    assert response.status_code == 200
    updated = (problem_dir / "problem.dsl.py").read_text(encoding="utf-8")
    assert "ImageSlot" in updated
    assert '"role": "answer"' in updated
    assert '"font_size_mode": "auto"' in updated


def test_layout_patch_add_clears_conflicting_deleted_slot_override(
    tmp_path: Path,
) -> None:
    client = _setup_django(tmp_path)
    dsl_text = """
from modu_math.dsl import Canvas, ProblemTemplate, Region

PROBLEM_TEMPLATE = ProblemTemplate(
    id="p_fraction_restore",
    title="fraction restore",
    canvas=Canvas(width=300, height=200),
    regions=(Region(id="region.diagram", role="diagram", flow="absolute", slot_ids=()),),
    slots=(),
)
""".lstrip()
    problem_dir = _write_problem(tmp_path, "0001", dsl_text)
    overrides_path = problem_dir / "problem.editor_overrides.json"
    overrides_path.write_text(
        json.dumps(
            {"deleted_slots": ["slot.math.fraction"], "version": 1}, ensure_ascii=False
        ),
        encoding="utf-8",
    )

    payload = {
        "patches": [
            {
                "target": "slot.math.fraction.num",
                "op": "add",
                "value": {
                    "kind": "text",
                    "region_id": "region.diagram",
                    "content": {"text": "1", "x": 100.0, "y": 80.0, "font_size": 30},
                },
            }
        ]
    }
    response = client.post(
        "/api/editor/problems/0001/layout-patch/",
        data=json.dumps(payload),
        content_type="application/json",
    )

    assert response.status_code == 200
    overrides = json.loads(overrides_path.read_text(encoding="utf-8"))
    assert "deleted_slots" not in overrides


def test_layout_patch_add_clears_stale_slot_override_for_same_target(
    tmp_path: Path,
) -> None:
    client = _setup_django(tmp_path)
    dsl_text = """
from modu_math.dsl import Canvas, ProblemTemplate, Region

PROBLEM_TEMPLATE = ProblemTemplate(
    id="p_image_restore",
    title="image restore",
    canvas=Canvas(width=300, height=200),
    regions=(Region(id="region.diagram", role="diagram", flow="absolute", slot_ids=()),),
    slots=(),
)
""".lstrip()
    problem_dir = _write_problem(tmp_path, "0001", dsl_text)
    overrides_path = problem_dir / "problem.editor_overrides.json"
    overrides_path.write_text(
        json.dumps(
            {
                "slots": {
                    "slot.inserted.image.1": {
                        "href": "data:image/png;base64,OLD",
                        "x": 1,
                        "y": 2,
                    }
                },
                "version": 1,
            },
            ensure_ascii=False,
        ),
        encoding="utf-8",
    )

    payload = {
        "patches": [
            {
                "target": "slot.inserted.image.1",
                "op": "add",
                "value": {
                    "kind": "image",
                    "region_id": "region.diagram",
                    "content": {
                        "href": "data:image/png;base64,NEW",
                        "x": 10.0,
                        "y": 20.0,
                        "width": 80.0,
                        "height": 60.0,
                    },
                },
            }
        ]
    }
    response = client.post(
        "/api/editor/problems/0001/layout-patch/",
        data=json.dumps(payload),
        content_type="application/json",
    )

    assert response.status_code == 200
    updated = (problem_dir / "problem.dsl.py").read_text(encoding="utf-8")
    assert "data:image/png;base64,NEW" in updated
    overrides = json.loads(overrides_path.read_text(encoding="utf-8"))
    assert "slots" not in overrides


def test_fast_layout_patch_add_records_default_region_for_inserted_avatar(
    tmp_path: Path,
) -> None:
    client = _setup_django(tmp_path)
    dsl_text = """
from modu_math.dsl import Canvas, ProblemTemplate, Region

PROBLEM_TEMPLATE = ProblemTemplate(
    id="p_fast_avatar",
    title="fast avatar",
    canvas=Canvas(width=300, height=200),
    regions=(Region(id="region.diagram", role="diagram", flow="absolute", slot_ids=()),),
    slots=(),
)
""".lstrip()
    problem_dir = _write_problem(tmp_path, "0001", dsl_text)
    (problem_dir / "problem.layout.json").write_text(
        json.dumps(
            {
                "canvas": {"width": 300, "height": 200},
                "regions": [
                    {
                        "id": "region.diagram",
                        "role": "diagram",
                        "slot_ids": [],
                    }
                ],
                "slots": [],
                "reading_order": [],
            },
            ensure_ascii=False,
        ),
        encoding="utf-8",
    )

    payload = {
        "fast": True,
        "patches": [
            {
                "target": "konva_100_avatar_200",
                "op": "add",
                "value": {
                    "kind": "image",
                    "content": {
                        "href": "data:image/svg+xml;base64,AAAA",
                        "x": 10,
                        "y": 20,
                        "width": 80,
                        "height": 90,
                    },
                },
            }
        ],
    }
    response = client.post(
        "/api/editor/problems/0001/layout-patch/",
        data=json.dumps(payload),
        content_type="application/json",
    )

    assert response.status_code == 200
    overrides = json.loads(
        (problem_dir / "problem.editor_overrides.json").read_text(encoding="utf-8")
    )
    assert overrides["slot_regions"] == {
        "konva_100_avatar_200": "region.diagram"
    }


def test_avatar_replacement_survives_save_and_repeated_build(tmp_path: Path) -> None:
    from modu_math.dsl.characters import person_slots

    client = _setup_django(tmp_path)
    problem_dir = _write_problem(tmp_path, "0001", '''
from modu_math.dsl import Canvas, ProblemTemplate, Region, TextSlot
from modu_math.dsl.characters import person_slots

person = person_slots("slot.person.right", cx=150, head_cy=70,
                      hair="#C77A22", shirt="#ffcc00", bow="#D487D8", pigtails=True)
PROBLEM_TEMPLATE = ProblemTemplate(
    id="p_avatar_replace", title="avatar replacement", canvas=Canvas(width=300, height=220),
    regions=(Region(id="region.diagram", role="diagram", flow="absolute",
                    slot_ids=(*(slot.id for slot in person), "slot.name")),),
    slots=(*person, TextSlot(id="slot.name", text="Name", x=150, y=190)),
)
'''.lstrip())
    assert client.post("/api/editor/problems/0001/build/").status_code == 200
    old_ids = {slot.id for slot in person_slots(
        "slot.person.right", cx=150, head_cy=70,
        hair="#C77A22", shirt="#ffcc00", bow="#D487D8", pigtails=True,
    )}
    avatar_id = "konva_100_avatar_200"
    response = client.post(
        "/api/editor/problems/0001/layout-patch/",
        data=json.dumps({"fast": True, "patches": [
            {"target": avatar_id, "op": "add", "value": {
                "kind": "image", "region_id": "region.diagram", "content": {
                    "href": "data:image/svg+xml;base64,PHN2Zy8+",
                    "x": 100, "y": 40, "width": 100, "height": 110,
                },
            }},
            *({"target": slot_id, "op": "delete"} for slot_id in sorted(old_ids)),
        ]}), content_type="application/json",
    )
    assert response.status_code == 200
    for _ in range(2):
        response = client.post("/api/editor/problems/0001/build/")
        assert response.status_code == 200
        assert response.json()["ok"] is True
        layout = json.loads((problem_dir / "problem.layout.json").read_text(encoding="utf-8"))
        slot_ids = {slot["id"] for slot in layout["slots"]}
        assert not (old_ids & slot_ids)
        assert {avatar_id, "slot.name"} <= slot_ids


def test_layout_patch_adds_table_slots_and_imports(tmp_path: Path) -> None:
    client = _setup_django(tmp_path)
    dsl_text = """
from modu_math.dsl import Canvas, ProblemTemplate, Region

PROBLEM_TEMPLATE = ProblemTemplate(
    id="p_table_add",
    title="table add",
    canvas=Canvas(width=300, height=200),
    regions=(Region(id="region.diagram", role="diagram", flow="absolute", slot_ids=()),),
    slots=(),
)
""".lstrip()
    problem_dir = _write_problem(tmp_path, "0001", dsl_text)

    payload = {
        "patches": [
            {
                "target": "slot.table.outer",
                "op": "add",
                "value": {
                    "kind": "rect",
                    "region_id": "region.diagram",
                    "content": {"x": 10.0, "y": 20.0, "width": 120.0, "height": 80.0},
                },
            },
            {
                "target": "slot.table.v1",
                "op": "add",
                "value": {
                    "kind": "line",
                    "region_id": "region.diagram",
                    "content": {"x1": 70.0, "y1": 20.0, "x2": 70.0, "y2": 100.0},
                },
            },
            {
                "target": "slot.table.r1c1",
                "op": "add",
                "value": {
                    "kind": "text",
                    "region_id": "region.diagram",
                    "content": {
                        "text": "",
                        "x": 20.0,
                        "y": 45.0,
                        "style_role": "table",
                    },
                },
            },
        ]
    }
    response = client.post(
        "/api/editor/problems/0001/layout-patch/",
        data=json.dumps(payload),
        content_type="application/json",
    )

    assert response.status_code == 200
    updated = (problem_dir / "problem.dsl.py").read_text(encoding="utf-8")
    assert "RectSlot" in updated
    assert "LineSlot" in updated
    assert "TextSlot" in updated
    assert "slot.table.outer" in updated
    assert "slot.table.v1" in updated
    assert "slot.table.r1c1" in updated
    namespace: dict[str, object] = {}
    exec(updated, namespace)


def test_layout_patch_moves_table_group(tmp_path: Path) -> None:
    client = _setup_django(tmp_path)
    dsl_text = """
from modu_math.dsl import Canvas, LineSlot, ProblemTemplate, RectSlot, Region, TextSlot

PROBLEM_TEMPLATE = ProblemTemplate(
    id="p_table_move",
    title="table move",
    canvas=Canvas(width=300, height=200),
    regions=(Region(id="region.diagram", role="diagram", flow="absolute", slot_ids=("slot.table.outer", "slot.table.v1", "slot.table.r1c1")),),
    slots=(
        RectSlot(id="slot.table.outer", prompt="", x=10.0, y=20.0, width=120.0, height=80.0),
        LineSlot(id="slot.table.v1", prompt="", x1=70.0, y1=20.0, x2=70.0, y2=100.0),
        TextSlot(id="slot.table.r1c1", prompt="", text="", x=20.0, y=45.0, style_role="table"),
    ),
)
""".lstrip()
    problem_dir = _write_problem(tmp_path, "0001", dsl_text)

    payload = {
        "patches": [
            {
                "target": "slot.table",
                "op": "update",
                "value": {"move_dx": 5.0, "move_dy": -3.0},
            }
        ]
    }
    response = client.post(
        "/api/editor/problems/0001/layout-patch/",
        data=json.dumps(payload),
        content_type="application/json",
    )

    assert response.status_code == 200
    updated = (problem_dir / "problem.dsl.py").read_text(encoding="utf-8")
    assert "x=(10.0) + (5.0)" in updated
    assert "y=(20.0) + (-3.0)" in updated
    assert "x1=(70.0) + (5.0)" in updated
    assert "y1=(20.0) + (-3.0)" in updated
    assert "x=(20.0) + (5.0)" in updated
    assert "y=(45.0) + (-3.0)" in updated


def test_layout_patch_moves_direct_path_slot_with_delta(tmp_path: Path) -> None:
    client = _setup_django(tmp_path)
    dsl_text = """
from modu_math.dsl import Canvas, PathSlot, ProblemTemplate, Region

PROBLEM_TEMPLATE = ProblemTemplate(
    id="p_path_move",
    title="path move",
    canvas=Canvas(width=300, height=200),
    regions=(Region(id="region.diagram", role="diagram", flow="absolute", slot_ids=("slot.path",)),),
    slots=(
        PathSlot(id="slot.path", prompt="", d="M 10 20 Q 30 40 50 60", fill="none", stroke="#111111"),
    ),
)
""".lstrip()
    problem_dir = _write_problem(tmp_path, "0001", dsl_text)

    payload = {
        "patches": [
            {
                "target": "slot.path",
                "op": "update",
                "value": {"move_dx": 5.0, "move_dy": -3.0},
            }
        ]
    }
    response = client.post(
        "/api/editor/problems/0001/layout-patch/",
        data=json.dumps(payload),
        content_type="application/json",
    )

    assert response.status_code == 200
    updated = (problem_dir / "problem.dsl.py").read_text(encoding="utf-8")
    assert 'd="M 15 17 Q 35 37 55 57"' in updated


def test_layout_patch_falls_back_to_editor_overrides_for_generated_slot(
    tmp_path: Path,
) -> None:
    client = _setup_django(tmp_path)
    dsl_text = """
from modu_math.dsl import ProblemTemplate
""".lstrip()
    problem_dir = _write_problem(tmp_path, "0001", dsl_text)

    payload = {
        "patches": [
            {
                "target": "slot.generated.body",
                "op": "update",
                "value": {"x": 15.0, "y": 25.0, "width": 40.0, "height": 50.0},
            }
        ]
    }
    response = client.post(
        "/api/editor/problems/0001/layout-patch/",
        data=json.dumps(payload),
        content_type="application/json",
    )
    assert response.status_code == 200
    overrides = json.loads(
        (problem_dir / "problem.editor_overrides.json").read_text(encoding="utf-8")
    )
    assert overrides["slots"]["slot.generated.body"] == {
        "x": 15.0,
        "y": 25.0,
        "width": 40.0,
        "height": 50.0,
    }


def test_layout_patch_rejects_empty_dsl_before_saving_overrides(tmp_path: Path) -> None:
    client = _setup_django(tmp_path)
    problem_dir = _write_problem(tmp_path, "0001", "")

    payload = {
        "patches": [
            {
                "target": "slot.q.num",
                "op": "delete",
            }
        ]
    }
    response = client.post(
        "/api/editor/problems/0001/layout-patch/",
        data=json.dumps(payload),
        content_type="application/json",
    )

    assert response.status_code == 400
    assert "DSL file is empty" in response.json()["error"]
    assert not (problem_dir / "problem.editor_overrides.json").exists()


def test_save_dsl_rejects_empty_dsl(tmp_path: Path) -> None:
    client = _setup_django(tmp_path)
    problem_dir = _write_problem(
        tmp_path, "0001", "from modu_math.dsl import TextSlot\n"
    )

    response = client.post(
        "/api/editor/problems/0001/dsl/",
        data=json.dumps({"dsl": "   \n"}),
        content_type="application/json",
    )

    assert response.status_code == 400
    assert "must not be empty" in response.json()["error"]
    assert (problem_dir / "problem.dsl.py").read_text(
        encoding="utf-8"
    ) == "from modu_math.dsl import TextSlot\n"


def test_save_dsl_formats_python_source(tmp_path: Path) -> None:
    client = _setup_django(tmp_path)
    problem_dir = _write_problem(tmp_path, "0001", "VALUE=1\n")
    dsl = (
        "VALUE=Foo(alpha=1,beta=2,gamma=3,delta=4,epsilon=5,"
        "zeta=6,eta=7,theta=8,iota=9,kappa=10)\n"
    )

    response = client.post(
        "/api/editor/problems/0001/dsl/",
        data=json.dumps({"dsl": dsl}),
        content_type="application/json",
    )

    assert response.status_code == 200
    saved = (problem_dir / "problem.dsl.py").read_text(encoding="utf-8")
    assert "VALUE = Foo(" in saved
    assert "alpha=1, beta=2" in saved
    assert response.json()["dsl"] == saved


def test_format_dsl_endpoint_formats_existing_source(tmp_path: Path) -> None:
    client = _setup_django(tmp_path)
    problem_dir = _write_problem(
        tmp_path,
        "0001",
        "VALUE=Foo(alpha=1,beta=2,gamma=3,delta=4,epsilon=5,zeta=6,eta=7,theta=8,iota=9,kappa=10)\n",
    )

    response = client.post("/api/editor/problems/0001/dsl/format/")

    assert response.status_code == 200
    saved = (problem_dir / "problem.dsl.py").read_text(encoding="utf-8")
    assert "VALUE = Foo(" in saved
    assert "iota=9, kappa=10" in saved
    assert response.json()["dsl"] == saved


def test_apply_editor_overrides_updates_layout_slot_content() -> None:
    layout = {
        "canvas": {"width": 100, "height": 100},
        "slots": [
            {
                "id": "slot.generated.body",
                "kind": "rect",
                "content": {"x": 1.0, "y": 2.0, "width": 3.0},
            },
            {"id": "slot.other", "kind": "text", "content": {"x": 9.0}},
        ],
    }
    overrides = {"slots": {"slot.generated.body": {"x": 15.0, "height": 50.0}}}

    apply_editor_overrides(layout, overrides)

    assert layout["slots"][0]["content"] == {
        "x": 15.0,
        "y": 2.0,
        "width": 3.0,
        "height": 50.0,
    }
    assert layout["slots"][1]["content"] == {"x": 9.0}


def test_apply_editor_overrides_line_geometry_removes_stale_transform() -> None:
    layout = {
        "canvas": {"width": 100, "height": 100},
        "slots": [
            {
                "id": "slot.line",
                "kind": "line",
                "content": {
                    "x1": 10.0,
                    "y1": 20.0,
                    "x2": 40.0,
                    "y2": 50.0,
                    "transform": "rotate(-15 25 35)",
                },
            }
        ],
    }
    overrides = {
        "slots": {"slot.line": {"x1": 12.0, "y1": 22.0, "x2": 42.0, "y2": 52.0}}
    }

    apply_editor_overrides(layout, overrides)

    assert layout["slots"][0]["content"] == {
        "x1": 12.0,
        "y1": 22.0,
        "x2": 42.0,
        "y2": 52.0,
    }


def test_prune_editor_overrides_preserves_authored_text_box_height() -> None:
    layout = {
        "regions": [
            {"id": "region.stem", "role": "stem", "slot_ids": ["slot.question"]}
        ],
        "slots": [
            {
                "id": "slot.question",
                "kind": "text_box",
                "content": {
                    "text": "동민이는 구슬을 215개 가지고 있고, 가희는 구슬을 132개 가지고 있습니다.",
                    "width": 240,
                    "height": 120,
                    "font_size": 30,
                    "line_height": 1.25,
                },
            }
        ],
    }
    overrides = {"slots": {"slot.question": {"height": 69}}}

    cleaned, changed = prune_editor_overrides(layout, overrides)

    assert changed is False
    assert cleaned["slots"]["slot.question"]["height"] == 69


def test_prune_editor_overrides_preserves_edits_that_remove_dsl_spacing() -> None:
    layout = {
        "regions": [
            {"id": "region.problem", "role": "diagram", "slot_ids": ["slot.addend"]}
        ],
        "slots": [
            {
                "id": "slot.addend",
                "kind": "text",
                "content": {"text": "2 3 5", "x": 100.0, "y": 60.0, "font_size": 21},
            }
        ],
    }
    overrides = {"slots": {"slot.addend": {"text": "235", "x": 105.0}}}

    cleaned, changed = prune_editor_overrides(layout, overrides)

    assert changed is False
    assert cleaned["slots"]["slot.addend"] == {"text": "235", "x": 105.0}


def test_prune_editor_overrides_keeps_text_that_adds_editor_spacing() -> None:
    layout = {
        "regions": [
            {"id": "region.problem", "role": "diagram", "slot_ids": ["slot.addend"]}
        ],
        "slots": [
            {
                "id": "slot.addend",
                "kind": "text",
                "content": {"text": "235", "x": 100.0, "y": 60.0, "font_size": 21},
            }
        ],
    }
    overrides = {"slots": {"slot.addend": {"text": "2 3 5", "x": 105.0}}}

    cleaned, changed = prune_editor_overrides(layout, overrides)

    assert changed is False
    assert cleaned == overrides


def test_prune_editor_overrides_keeps_explicit_answer_slot_delete() -> None:
    layout = {
        "regions": [
            {
                "id": "region.stem",
                "role": "stem",
                "slot_ids": ["slot.question", "slot.answer"],
            }
        ],
        "slots": [
            {"id": "slot.question", "kind": "text_box", "content": {"text": "Prompt"}},
            {
                "id": "slot.answer",
                "kind": "blank",
                "content": {"answer_key": "377", "placeholder": "대"},
            },
        ],
    }
    overrides = {"deleted_slots": ["slot.answer"]}

    cleaned, changed = prune_editor_overrides(layout, overrides)

    assert changed is False
    assert cleaned == overrides


def test_prune_deleted_legacy_answer_slots_keeps_delete_without_visual_answer() -> None:
    layout = {
        "regions": [
            {
                "id": "region.stem",
                "role": "stem",
                "slot_ids": ["slot.question", "slot.answer"],
            }
        ],
        "slots": [
            {"id": "slot.question", "kind": "text_box", "content": {"text": "Prompt"}},
            {
                "id": "slot.answer",
                "kind": "blank",
                "content": {"answer_key": "377", "placeholder": ""},
            },
        ],
    }
    overrides = {"deleted_slots": ["slot.answer"], "version": 1}
    answer = {"value": 377, "answer_key": [{"slot_id": "slot.answer", "value": 377}]}

    cleaned, changed = prune_deleted_legacy_answer_slots(layout, overrides, answer)

    assert changed is False
    assert cleaned == overrides


def test_prune_deleted_legacy_answer_slots_drops_blank_delete_with_visual_answer() -> (
    None
):
    layout = {
        "regions": [
            {
                "id": "region.stem",
                "role": "stem",
                "slot_ids": ["slot.question", "slot.answer", "slot.drawn.answer"],
            }
        ],
        "slots": [
            {"id": "slot.question", "kind": "text_box", "content": {"text": "Prompt"}},
            {
                "id": "slot.answer",
                "kind": "blank",
                "content": {"answer_key": "377", "placeholder": ""},
            },
            {
                "id": "slot.drawn.answer",
                "kind": "rect",
                "content": {
                    "interaction": {
                        "type": "input",
                        "role": "answer",
                        "include_in_submission": True,
                    }
                },
            },
        ],
    }
    overrides = {"deleted_slots": ["slot.answer"], "version": 1}
    answer = {"value": 377, "answer_key": [{"slot_id": "slot.answer", "value": 377}]}

    cleaned, changed = prune_deleted_legacy_answer_slots(layout, overrides, answer)

    assert changed is True
    assert cleaned == {"version": 1}


def test_prune_legacy_answer_blank_slots_removes_duplicate_visual_answer_box() -> None:
    layout = {
        "regions": [
            {
                "id": "region.stem",
                "role": "stem",
                "slot_ids": ["slot.question", "slot.answer", "slot.drawn.answer"],
            }
        ],
        "slots": [
            {"id": "slot.question", "kind": "text_box", "content": {"text": "Prompt"}},
            {"id": "slot.answer", "kind": "blank", "content": {"placeholder": ""}},
            {
                "id": "slot.drawn.answer",
                "kind": "rect",
                "content": {
                    "interaction": {
                        "type": "input",
                        "role": "answer",
                        "include_in_submission": True,
                    },
                },
            },
        ],
        "reading_order": [
            "region.stem",
            "slot.question",
            "slot.answer",
            "slot.drawn.answer",
        ],
    }
    answer = {"type": "numeric", "value": 490}

    cleaned, removed = prune_legacy_answer_blank_slots(layout, answer)

    assert removed == {"slot.answer"}
    assert [slot["id"] for slot in cleaned["slots"]] == [
        "slot.question",
        "slot.drawn.answer",
    ]
    assert cleaned["regions"][0]["slot_ids"] == ["slot.question", "slot.drawn.answer"]
    assert cleaned["reading_order"] == [
        "region.stem",
        "slot.question",
        "slot.drawn.answer",
    ]


def test_prune_legacy_answer_blank_slots_removes_expression_box_when_visual_answer_owns_contract() -> (
    None
):
    layout = {
        "regions": [
            {
                "id": "region.stem",
                "role": "stem",
                "slot_ids": [
                    "slot.question",
                    "slot.expression",
                    "konva.answer",
                    "slot.unit",
                ],
            }
        ],
        "slots": [
            {"id": "slot.question", "kind": "text_box", "content": {"text": "Prompt"}},
            {
                "id": "slot.expression",
                "kind": "blank",
                "prompt": "식",
                "content": {"placeholder": ""},
            },
            {
                "id": "konva.answer",
                "kind": "rect",
                "content": {
                    "interaction": {
                        "type": "input",
                        "role": "answer",
                        "include_in_submission": True,
                    },
                },
            },
            {"id": "slot.unit", "kind": "text_box", "content": {"text": "개"}},
        ],
        "reading_order": [
            "region.stem",
            "slot.question",
            "slot.expression",
            "konva.answer",
            "slot.unit",
        ],
    }
    answer = {
        "type": "numeric",
        "value": 377,
        "unit": "개",
    }

    cleaned, removed = prune_legacy_answer_blank_slots(layout, answer)

    assert removed == {"slot.expression"}
    assert [slot["id"] for slot in cleaned["slots"]] == [
        "slot.question",
        "konva.answer",
        "slot.unit",
    ]
    assert cleaned["regions"][0]["slot_ids"] == [
        "slot.question",
        "konva.answer",
        "slot.unit",
    ]
    assert cleaned["reading_order"] == [
        "region.stem",
        "slot.question",
        "konva.answer",
        "slot.unit",
    ]


def test_prune_legacy_answer_blank_slots_removes_multi_blank_boxes_when_visual_answers_own_contract() -> (
    None
):
    layout = {
        "regions": [
            {
                "id": "region.calculation",
                "role": "diagram",
                "slot_ids": [
                    "slot.top.blank_tens.rect",
                    "slot.top.blank_ones.rect",
                    "slot.blank.top_tens",
                    "slot.blank.top_ones",
                ],
            }
        ],
        "slots": [
            {
                "id": "slot.top.blank_tens.rect",
                "kind": "rect",
                "content": {
                    "interaction": {
                        "type": "input",
                        "role": "answer",
                        "include_in_submission": True,
                        "order": 0,
                    },
                },
            },
            {
                "id": "slot.top.blank_ones.rect",
                "kind": "rect",
                "content": {
                    "interaction": {
                        "type": "input",
                        "role": "answer",
                        "include_in_submission": True,
                        "order": 1,
                    },
                },
            },
            {
                "id": "slot.blank.top_tens",
                "kind": "blank",
                "content": {"placeholder": "숫자 카드"},
            },
            {
                "id": "slot.blank.top_ones",
                "kind": "blank",
                "content": {"placeholder": "숫자 카드"},
            },
        ],
        "reading_order": [
            "region.calculation",
            "slot.top.blank_tens.rect",
            "slot.top.blank_ones.rect",
            "slot.blank.top_tens",
            "slot.blank.top_ones",
        ],
    }
    answer = {
        "type": "multi_value",
        "value": [5, 2],
        "values": [
            {"value": 5, "target_ref": "answer.top_tens"},
            {"value": 2, "target_ref": "answer.top_ones"},
        ],
    }

    cleaned, removed = prune_legacy_answer_blank_slots(layout, answer)

    assert removed == {"slot.blank.top_tens", "slot.blank.top_ones"}
    assert [slot["id"] for slot in cleaned["slots"]] == [
        "slot.top.blank_tens.rect",
        "slot.top.blank_ones.rect",
    ]
    assert cleaned["regions"][0]["slot_ids"] == [
        "slot.top.blank_tens.rect",
        "slot.top.blank_ones.rect",
    ]


def test_normalize_answer_for_deleted_slots_keeps_remaining_multi_answer() -> None:
    answer = {
        "value": [">", "="],
        "values": [">", "="],
        "unit": "",
        "blanks": [
            {"id": "slot.first", "slot_id": "slot.first", "expected": ">"},
            {"id": "slot.second", "slot_id": "slot.second", "expected": "="},
        ],
        "answer_key": [
            {"slot_id": "slot.first", "value": ">"},
            {"slot_id": "slot.second", "value": "="},
        ],
    }

    normalized, removed = normalize_answer_for_deleted_slots(answer, {"slot.second"})

    assert removed == {"slot.second"}
    assert normalized["value"] == [">"]
    assert normalized["values"] == [">"]
    assert normalized["blanks"] == [
        {"id": "slot.first", "slot_id": "slot.first", "expected": ">"}
    ]
    assert normalized["answer_key"] == [{"slot_id": "slot.first", "value": ">"}]


def test_normalize_answer_for_deleted_slots_clears_empty_answer_lists() -> None:
    answer = {
        "value": 7,
        "blanks": [{"id": "slot.answer", "slot_id": "slot.answer", "expected": 7}],
        "answer_key": [{"slot_id": "slot.answer", "value": 7}],
    }

    normalized, removed = normalize_answer_for_deleted_slots(answer, {"slot.answer"})

    assert removed == {"slot.answer"}
    assert normalized["blanks"] == []
    assert normalized["answer_key"] == []


def test_panel_input_presentation_ignores_stale_canvas_submit_slots() -> None:
    layout = {
        "slots": [
            {
                "id": "slot.visual-answer",
                "content": {
                    "interaction": {
                        "type": "input",
                        "role": "answer",
                        "include_in_submission": True,
                    }
                },
            }
        ]
    }
    semantic = {
        "answer": {
            "value": 1012,
            "unit": "개",
            "answer_key": [{"value": 1012, "unit": "개"}],
            "presentation": {"mode": "panel_input", "show_canvas": False},
        }
    }

    validate_answer_slot_contract(layout=layout, semantic=semantic)

    semantic["answer"]["presentation"]["mode"] = "canvas_slots"
    with pytest.raises(ValueError, match="missing submitted answer slot"):
        validate_answer_slot_contract(layout=layout, semantic=semantic)


def test_normalize_answer_for_submit_slots_remaps_multi_answer_values() -> None:
    answer = {
        "value": [721, 1316],
        "unit": "",
        "blanks": [
            {"id": "slot.answer_1", "type": "number", "value": 721},
            {"id": "slot.answer_2", "type": "number", "value": 1316},
        ],
        "answer_key": [
            {"blank_id": "slot.answer_1", "value": 721},
            {"blank_id": "slot.answer_2", "value": 1316},
        ],
    }

    normalized, changed = normalize_answer_for_submit_slots(
        answer, ["konva.a", "konva.b"]
    )

    assert changed is True
    assert normalized["blanks"] == [
        {"id": "konva.a", "slot_id": "konva.a", "expected": 721, "unit": ""},
        {"id": "konva.b", "slot_id": "konva.b", "expected": 1316, "unit": ""},
    ]
    assert normalized["answer_key"] == [
        {"slot_id": "konva.a", "value": 721, "unit": ""},
        {"slot_id": "konva.b", "value": 1316, "unit": ""},
    ]


def test_normalize_answer_for_submit_slots_uses_answer_key_index_subset() -> None:
    answer = {
        "value": [1234, 1412, 1054],
        "unit": "",
        "answer_key": [
            {"blank_id": "slot.answer_1", "value": 1234},
            {"blank_id": "slot.answer_2", "value": 1412},
            {"blank_id": "slot.answer_3", "value": 1054},
        ],
    }

    normalized, changed = normalize_answer_for_submit_slots(
        answer,
        [
            {
                "slot_id": "konva.answer_2",
                "answer_key_index": 1,
                "answer_ref": "answer_key[1]",
            }
        ],
    )

    assert changed is True
    assert normalized["value"] == [1412]
    assert normalized["answer_key"] == [
        {"slot_id": "konva.answer_2", "value": 1412, "unit": ""}
    ]


def test_normalize_answer_for_submit_slots_uses_submit_order_subset() -> None:
    answer = {
        "value": [395, 599],
        "values": [395, 599],
        "unit": "",
        "answer_key": [],
        "blanks": [],
    }

    normalized, changed = normalize_answer_for_submit_slots(
        answer,
        [{"slot_id": "konva.answer_1", "order": 0}],
    )

    assert changed is True
    assert normalized["value"] == [395]
    assert normalized["values"] == [395]
    assert normalized["blanks"] == [
        {
            "id": "konva.answer_1",
            "slot_id": "konva.answer_1",
            "expected": 395,
            "unit": "",
        }
    ]
    assert normalized["answer_key"] == [
        {"slot_id": "konva.answer_1", "value": 395, "unit": ""}
    ]


def test_normalize_answer_for_single_submit_slot_keeps_single_value_despite_order() -> None:
    answer = {
        "value": [934],
        "unit": "",
        "answer_key": [{"slot_id": "old.answer", "value": 934}],
    }

    normalized, changed = normalize_answer_for_submit_slots(
        answer,
        [{"slot_id": "konva.answer_3", "order": 2}],
    )

    assert changed is True
    assert normalized["value"] == [934]
    assert normalized["answer_key"] == [
        {"slot_id": "konva.answer_3", "value": 934, "unit": ""}
    ]


def test_normalize_answer_value_units_strips_unit_from_numeric_values() -> None:
    answer = {
        "type": "numeric",
        "value": "438 개",
        "unit": "개",
        "blanks": [
            {"id": "slot.answer", "slot_id": "slot.answer", "expected": "438개"}
        ],
        "answer_key": [{"slot_id": "slot.answer", "value": "438 개", "unit": "개"}],
    }

    normalized, changed = normalize_answer_value_units(answer)

    assert changed is True
    assert normalized["value"] == 438
    assert normalized["unit"] == "개"
    assert normalized["blanks"] == [
        {"id": "slot.answer", "slot_id": "slot.answer", "expected": 438}
    ]
    assert normalized["answer_key"] == [
        {"slot_id": "slot.answer", "value": 438, "unit": "개"}
    ]


def test_build_accepts_choice_answer_key_ids_that_are_not_layout_slots(
    tmp_path: Path,
) -> None:
    client = _setup_django(tmp_path)
    dsl_text = """
from modu_math.dsl import Canvas, ProblemTemplate, Region, TextSlot

ANSWER = {
    "blanks": [],
    "choices": [
        {"id": "choice.diameter", "value": "지름"},
        {"id": "choice.radius", "value": "반지름"},
    ],
    "answer_key": [{"id": "choice.diameter", "value": "지름"}],
    "value": "지름",
    "unit": "",
}

PROBLEM_TEMPLATE = ProblemTemplate(
    id="p_choice_answer",
    title="choice answer",
    canvas=Canvas(width=300, height=200),
    regions=(Region(id="region.stem", role="stem", slot_ids=("slot.q",)),),
    slots=(TextSlot(id="slot.q", text="Choose one", x=20, y=40),),
)

SEMANTIC_OVERRIDE = {
    "problem_id": "p_choice_answer",
    "problem_type": "concept_choice",
    "domain": {"objects": [], "relations": []},
    "answer": ANSWER,
}

SOLVABLE = {
    "schema": "modu.solvable.v1.1",
    "problem_id": "p_choice_answer",
    "problem_type": "concept_choice",
    "inputs": {"target_label": "지름", "target_count": 1, "unit": ""},
    "given": [],
    "target": {"ref": "answer.target", "type": "concept_name"},
    "method": "concept_matching",
    "plan": ["Choose the matching concept."],
    "steps": [{"id": "step.1", "expr": "diameter", "value": "지름"}],
    "checks": [{"id": "check.1", "expr": "diameter", "expected": True, "actual": True, "pass": True}],
    "answer": ANSWER,
}
""".lstrip()
    _write_problem(tmp_path, "0001", dsl_text)

    response = client.post("/api/editor/problems/0001/build/")

    assert response.status_code == 200
    assert response.json()["ok"] is True


def test_apply_editor_overrides_converts_polygon_d_override_to_points() -> None:
    layout = {
        "canvas": {"width": 100, "height": 100},
        "slots": [
            {
                "id": "slot.house_roof",
                "kind": "polygon",
                "content": {
                    "points": [[0.0, 0.0], [10.0, 0.0], [5.0, 8.0]],
                    "fill": "#ddd",
                },
            },
        ],
    }
    overrides = {"slots": {"slot.house_roof": {"d": "M 12.5 20 L 28 10 L 43.5 20 Z"}}}

    apply_editor_overrides(layout, overrides)

    assert layout["slots"][0]["content"]["points"] == [
        [12.5, 20.0],
        [28.0, 10.0],
        [43.5, 20.0],
    ]
    assert "d" not in layout["slots"][0]["content"]


def test_apply_editor_overrides_adds_missing_override_slot_to_matching_region() -> None:
    layout = {
        "regions": [
            {"id": "region.stem", "role": "stem", "slot_ids": ["slot.q.text"]},
            {
                "id": "region.choices",
                "role": "diagram",
                "slot_ids": ["slot.choice.box"],
            },
        ],
        "slots": [
            {"id": "slot.q.text", "kind": "text", "content": {"text": "Question"}},
            {"id": "slot.choice.box", "kind": "rect", "content": {"x": 1.0, "y": 2.0}},
        ],
        "reading_order": [
            "region.stem",
            "slot.q.text",
            "region.choices",
            "slot.choice.box",
        ],
    }
    overrides = {
        "slots": {
            "slot.choice.a.text": {"text": "①", "x": 105.0, "y": 146.0, "font_size": 28}
        }
    }

    apply_editor_overrides(layout, overrides)

    added = next(slot for slot in layout["slots"] if slot["id"] == "slot.choice.a.text")
    assert added["kind"] == "text"
    assert added["content"]["text"] == "①"
    assert "slot.choice.a.text" in layout["regions"][1]["slot_ids"]
    assert layout["reading_order"][-1] == "slot.choice.a.text"


def test_apply_editor_overrides_infers_missing_text_box_slot_when_box_fields_exist() -> (
    None
):
    layout = {
        "regions": [
            {"id": "region.stem", "role": "stem", "slot_ids": ["slot.prompt"]},
        ],
        "slots": [
            {"id": "slot.prompt", "kind": "text", "content": {"text": "Prompt"}},
        ],
    }
    overrides = {
        "slots": {
            "slot.answer.box": {
                "text": "□",
                "x": 108.0,
                "y": 58.0,
                "width": 32.0,
                "height": 48.0,
                "align": "center",
                "line_height": 1.25,
                "font_size": 32,
            }
        }
    }

    apply_editor_overrides(layout, overrides)

    added = next(slot for slot in layout["slots"] if slot["id"] == "slot.answer.box")
    assert added["kind"] == "text_box"
    assert added["content"]["y"] == 58.0
    assert added["content"]["height"] == 48.0


def test_prune_editor_overrides_recovers_inserted_plain_text_from_text_box_metadata() -> (
    None
):
    layout = {
        "regions": [
            {"id": "region.stem", "role": "stem", "slot_ids": ["slot.prompt"]},
        ],
        "slots": [
            {"id": "slot.prompt", "kind": "text", "content": {"text": "Prompt"}},
        ],
        "reading_order": ["region.stem", "slot.prompt"],
    }
    slot_id = "konva_1788083991421_text_492324"
    overrides = {
        "slot_regions": {slot_id: "region.stem"},
        "slots": {
            slot_id: {
                "text": "Long inserted stem",
                "x": 26.5,
                "y": 9.0,
                "width": 860.0,
                "height": 83.0,
                "align": "left",
                "line_height": 1.25,
                "font_size": 30,
            }
        },
    }

    pruned, changed = prune_editor_overrides(layout, overrides)
    assert changed is True
    assert pruned is not None
    content = pruned["slots"][slot_id]
    assert content["kind"] == "text"
    assert content["y"] == 39.0
    assert "width" not in content
    assert "height" not in content

    apply_editor_overrides(layout, pruned)

    added = next(slot for slot in layout["slots"] if slot["id"] == slot_id)
    assert added["kind"] == "text"
    assert added["content"]["y"] == 39.0
    assert "width" not in added["content"]
    assert "height" not in added["content"]
    assert slot_id in layout["regions"][0]["slot_ids"]


def test_apply_editor_overrides_infers_missing_path_slot_when_d_field_exists() -> None:
    layout = {
        "regions": [
            {
                "id": "region.diagram",
                "role": "diagram",
                "slot_ids": ["slot.shape.anchor"],
            },
        ],
        "slots": [
            {
                "id": "slot.shape.anchor",
                "kind": "rect",
                "content": {"x": 0.0, "y": 0.0},
            },
        ],
    }
    overrides = {
        "slots": {"slot.shape.roof": {"d": "M 0 0 L 10 0 L 5 8 Z", "fill": "none"}}
    }

    apply_editor_overrides(layout, overrides)

    added = next(slot for slot in layout["slots"] if slot["id"] == "slot.shape.roof")
    assert added["kind"] == "path"


def test_apply_editor_overrides_does_not_revive_stale_missing_slot_without_matching_prefix() -> (
    None
):
    layout = {
        "regions": [
            {"id": "region.stem", "role": "stem", "slot_ids": ["slot.instruction"]},
            {"id": "region.problem_1", "role": "question", "slot_ids": []},
        ],
        "slots": [
            {
                "id": "slot.instruction",
                "kind": "text_box",
                "content": {"text": "Prompt"},
            },
        ],
    }
    overrides = {
        "slots": {
            "slot.problem_1_number": {
                "text": "(1)",
                "x": 30,
                "y": 112,
                "width": 48,
                "height": 38,
                "font_size": 24,
            }
        }
    }

    apply_editor_overrides(layout, overrides)

    assert [slot["id"] for slot in layout["slots"]] == ["slot.instruction"]
    assert layout["regions"][0]["slot_ids"] == ["slot.instruction"]
    assert layout["regions"][1]["slot_ids"] == []


def test_apply_editor_overrides_does_not_revive_unanchored_single_region_text_slot() -> (
    None
):
    layout = {
        "regions": [
            {
                "id": "region.process",
                "role": "diagram",
                "slot_ids": ["slot.stage2.top"],
            },
        ],
        "slots": [
            {
                "id": "slot.stage2.top",
                "kind": "text",
                "content": {"text": "554", "x": 355.0, "y": 133.0},
            },
        ],
    }
    overrides = {
        "slots": {
            "konva_123_paste_1": {
                "text": "5 5 4",
                "x": 251.0,
                "y": 104.0,
                "width": 104.0,
                "height": 36.0,
                "font_size": 29,
            }
        }
    }

    apply_editor_overrides(layout, overrides)

    assert [slot["id"] for slot in layout["slots"]] == ["slot.stage2.top"]
    assert layout["regions"][0]["slot_ids"] == ["slot.stage2.top"]


def test_prune_editor_overrides_removes_stale_missing_slots() -> None:
    layout = {
        "regions": [
            {"id": "region.stem", "role": "stem", "slot_ids": ["slot.instruction"]},
            {"id": "region.problem_1", "role": "question", "slot_ids": []},
        ],
        "slots": [
            {
                "id": "slot.instruction",
                "kind": "text_box",
                "content": {"text": "Prompt"},
            },
        ],
    }
    overrides = {
        "version": 1,
        "canvas": {"width": 600, "height": 300},
        "slots": {
            "slot.instruction": {"x": 30},
            "slot.problem_1_number": {"text": "(1)", "x": 30, "y": 112},
        },
        "region_slot_orders": {
            "region.stem": ["slot.instruction", "slot.problem_1_number"],
        },
    }

    cleaned, changed = prune_editor_overrides(layout, overrides)

    assert changed is True
    assert cleaned["slots"] == {"slot.instruction": {"x": 30}}
    assert cleaned["region_slot_orders"] == {"region.stem": ["slot.instruction"]}
    assert cleaned["canvas"] == {"width": 600, "height": 300}


def test_prune_editor_overrides_normalizes_polygon_d_override() -> None:
    layout = {
        "regions": [
            {
                "id": "region.diagram",
                "role": "diagram",
                "slot_ids": ["slot.house_roof"],
            },
        ],
        "slots": [
            {
                "id": "slot.house_roof",
                "kind": "polygon",
                "content": {"points": [[0.0, 0.0], [10.0, 0.0], [5.0, 8.0]]},
            },
        ],
    }
    overrides = {
        "version": 1,
        "slots": {"slot.house_roof": {"d": "M 12 20 L 28 10 L 44 20 Z"}},
    }

    cleaned, changed = prune_editor_overrides(layout, overrides)

    assert changed is True
    assert cleaned["slots"]["slot.house_roof"] == {
        "points": [[12.0, 20.0], [28.0, 10.0], [44.0, 20.0]]
    }


def test_prune_editor_overrides_keeps_missing_slots_with_matching_prefix() -> None:
    layout = {
        "regions": [
            {
                "id": "region.choices",
                "role": "diagram",
                "slot_ids": ["slot.choice.box"],
            },
        ],
        "slots": [
            {"id": "slot.choice.box", "kind": "rect", "content": {"x": 1.0, "y": 2.0}},
        ],
    }
    overrides = {
        "slots": {
            "slot.choice.a.text": {
                "text": "A",
                "x": 105.0,
                "y": 146.0,
                "font_size": 28,
            },
        }
    }

    cleaned, changed = prune_editor_overrides(layout, overrides)

    assert changed is False
    assert cleaned == overrides


def test_prune_editor_overrides_drops_unanchored_single_region_text_slot() -> None:
    layout = {
        "regions": [
            {
                "id": "region.process",
                "role": "diagram",
                "slot_ids": ["slot.stage2.top"],
            },
        ],
        "slots": [
            {
                "id": "slot.stage2.top",
                "kind": "text",
                "content": {"text": "554", "x": 355.0, "y": 133.0},
            },
        ],
    }
    overrides = {
        "slots": {
            "konva_123_paste_1": {
                "text": "5 5 4",
                "x": 251.0,
                "y": 104.0,
                "width": 104.0,
                "height": 36.0,
                "font_size": 29,
            },
        },
        "region_slot_orders": {
            "region.process": ["slot.stage2.top", "konva_123_paste_1"],
        },
    }

    cleaned, changed = prune_editor_overrides(layout, overrides)

    assert changed is True
    assert "slots" not in cleaned
    assert cleaned["region_slot_orders"] == {"region.process": ["slot.stage2.top"]}


def test_prune_editor_overrides_keeps_unanchored_inserted_avatar_assets() -> None:
    layout = {
        "regions": [
            {"id": "region.stem", "role": "stem", "slot_ids": ["slot.question"]},
            {
                "id": "region.diagram",
                "role": "diagram",
                "slot_ids": [],
            },
        ],
        "slots": [
            {
                "id": "slot.question",
                "kind": "text",
                "content": {"text": "Prompt", "x": 10, "y": 20},
            },
        ],
        "reading_order": ["slot.question"],
    }
    overrides = {
        "slots": {
            "konva_100_avatar_200": {
                "href": "data:image/svg+xml;base64,AAAA",
                "x": 120,
                "y": 40,
                "width": 140,
                "height": 150,
            },
            "konva_100_bubble_201": {
                "d": "M 10 10 L 120 10 L 120 50 L 10 50 Z",
                "fill": "#ffffff",
                "stroke": "#1e293b",
                "stroke_width": 2,
            },
            "konva_100_text_202": {
                "text": "Hello",
                "x": 24,
                "y": 22,
                "width": 90,
                "height": 32,
                "font_size": 15,
            },
        },
        "version": 1,
    }

    cleaned, changed = prune_editor_overrides(layout, overrides)

    assert changed is False
    assert cleaned == overrides
    applied = apply_editor_overrides(layout, cleaned)
    slot_ids = {slot["id"] for slot in applied["slots"]}
    assert {
        "konva_100_avatar_200",
        "konva_100_bubble_201",
        "konva_100_text_202",
    }.issubset(slot_ids)
    diagram_region = next(
        region for region in applied["regions"] if region["id"] == "region.diagram"
    )
    assert diagram_region["slot_ids"] == [
        "konva_100_avatar_200",
        "konva_100_bubble_201",
        "konva_100_text_202",
    ]


def test_prune_editor_overrides_preserves_inserted_avatar() -> None:
    layout = {
        "regions": [
            {
                "id": "region.stem",
                "role": "stem",
                "slot_ids": [
                    "slot.q1",
                    "slot.left.bubble",
                    "slot.left.person.body",
                    "slot.left.person.head",
                    "slot.left.person.hair.cap",
                    "slot.left.person.smile",
                ],
            },
        ],
        "slots": [
            {
                "id": "slot.q1",
                "kind": "text",
                "content": {"text": "Question", "x": 10, "y": 20},
            },
            {
                "id": "slot.left.bubble",
                "kind": "path",
                "content": {"d": "M 10 10", "x": 10, "y": 10},
            },
            {
                "id": "slot.left.person.body",
                "kind": "polygon",
                "content": {"points": [[0, 0], [10, 0], [10, 10], [0, 10]]},
            },
            {
                "id": "slot.left.person.head",
                "kind": "circle",
                "content": {"cx": 50, "cy": 50, "r": 20},
            },
            {
                "id": "slot.left.person.hair.cap",
                "kind": "path",
                "content": {"d": "M 0 0", "x": 0, "y": 0},
            },
            {
                "id": "slot.left.person.smile",
                "kind": "path",
                "content": {"d": "M 0 0", "x": 0, "y": 0},
            },
        ],
        "reading_order": ["slot.q1"],
    }
    overrides = {
        "slots": {
            "konva_100_avatar_200": {
                "href": "data:image/svg+xml;base64,AAAA",
                "x": 120,
                "y": 40,
                "width": 140,
                "height": 150,
            },
        },
        "slot_regions": {
            "konva_100_avatar_200": "region.stem",
        },
        "version": 1,
    }

    cleaned, changed = prune_editor_overrides(layout, overrides)

    assert "slots" in cleaned and "konva_100_avatar_200" in cleaned["slots"]
    assert "slot_regions" in cleaned and "konva_100_avatar_200" in cleaned["slot_regions"]
    applied = apply_editor_overrides(layout, cleaned)
    slot_ids = {slot["id"] for slot in applied["slots"]}
    assert "konva_100_avatar_200" in slot_ids
    assert "slot.left.person.head" in slot_ids
    assert "slot.left.person.body" in slot_ids


def test_prune_editor_overrides_keeps_missing_single_region_answer_slot() -> None:
    layout = {
        "regions": [
            {
                "id": "region.process",
                "role": "diagram",
                "slot_ids": ["slot.stage2.top"],
            },
        ],
        "slots": [
            {
                "id": "slot.stage2.top",
                "kind": "text",
                "content": {"text": "554", "x": 355.0, "y": 133.0},
            },
        ],
    }
    overrides = {
        "slots": {
            "konva_123_answer": {
                "x": 144.0,
                "y": 218.0,
                "width": 25.0,
                "height": 25.0,
                "interaction": {
                    "type": "input",
                    "role": "answer",
                    "value_type": "digit",
                },
            },
        },
    }

    cleaned, changed = prune_editor_overrides(layout, overrides)

    assert changed is False
    assert cleaned == overrides


def test_prune_editor_overrides_keeps_missing_slot_with_explicit_slot_region() -> None:
    layout = {
        "regions": [
            {"id": "region.stem", "slot_ids": ["slot.q"]},
            {"id": "region.answer", "role": "answer", "slot_ids": []},
        ],
        "slots": [
            {"id": "slot.q", "kind": "text", "content": {"text": "Prompt"}},
        ],
    }
    overrides = {
        "slots": {
            "konva_answer_1": {
                "x": 320,
                "y": 310,
                "width": 90,
                "height": 42,
                "interaction": {
                    "type": "input",
                    "role": "answer",
                    "include_in_submission": True,
                },
            }
        },
        "slot_regions": {"konva_answer_1": "region.answer"},
        "version": 1,
    }

    cleaned, changed = prune_editor_overrides(layout, overrides)

    assert changed is False
    assert cleaned == overrides


def test_prune_editor_overrides_keeps_missing_path_with_explicit_slot_region() -> None:
    layout = {
        "regions": [
            {"id": "region.stem", "slot_ids": ["slot.q"]},
            {"id": "region.diagram", "role": "diagram", "slot_ids": []},
        ],
        "slots": [
            {"id": "slot.q", "kind": "text", "content": {"text": "Prompt"}},
        ],
    }
    overrides = {
        "slots": {
            "konva_arrow_1": {
                "d": "M 10 20 L 80 20 M 80 20 L 70 15 M 80 20 L 70 25",
                "fill": "none",
                "stroke": "#111827",
                "stroke_width": 1.2,
            }
        },
        "slot_regions": {"konva_arrow_1": "region.diagram"},
        "version": 1,
    }

    cleaned, changed = prune_editor_overrides(layout, overrides)

    assert changed is False
    assert cleaned == overrides


def test_layout_patch_delete_falls_back_to_editor_overrides(tmp_path: Path) -> None:
    client = _setup_django(tmp_path)
    dsl_text = """
from modu_math.dsl import ProblemTemplate
""".lstrip()
    problem_dir = _write_problem(tmp_path, "0001", dsl_text)

    payload = {"patches": [{"target": "slot.generated.body", "op": "delete"}]}
    response = client.post(
        "/api/editor/problems/0001/layout-patch/",
        data=json.dumps(payload),
        content_type="application/json",
    )
    assert response.status_code == 200
    overrides = json.loads(
        (problem_dir / "problem.editor_overrides.json").read_text(encoding="utf-8")
    )
    assert overrides["deleted_slots"] == ["slot.generated.body"]


def test_layout_patch_delete_accepts_renderer_element_id(tmp_path: Path) -> None:
    client = _setup_django(tmp_path)
    dsl_text = """
from modu_math.dsl import Canvas, CircleSlot, ProblemTemplate, Region

PROBLEM_TEMPLATE = ProblemTemplate(
    id="p",
    canvas=Canvas(width=100, height=100),
    regions=(Region(id="region.diagram", role="diagram", slot_ids=("slot.editor_next.circle.1",)),),
    slots=(CircleSlot(id="slot.editor_next.circle.1", cx=20, cy=20, r=10),),
)
""".lstrip()
    problem_dir = _write_problem(tmp_path, "0001", dsl_text)

    payload = {
        "patches": [{"target": "slot.editor_next.circle.1.circle", "op": "delete"}]
    }
    response = client.post(
        "/api/editor/problems/0001/layout-patch/",
        data=json.dumps(payload),
        content_type="application/json",
    )

    assert response.status_code == 200
    updated = (problem_dir / "problem.dsl.py").read_text(encoding="utf-8")
    assert "slot.editor_next.circle.1" not in updated


def test_layout_patch_delete_accepts_blank_renderer_element_id(tmp_path: Path) -> None:
    client = _setup_django(tmp_path)
    dsl_text = """
from modu_math.dsl import BlankSlot, Canvas, ProblemTemplate, Region

PROBLEM_TEMPLATE = ProblemTemplate(
    id="p",
    canvas=Canvas(width=100, height=100),
    regions=(Region(id="region.diagram", role="diagram", slot_ids=("slot.answer",)),),
    slots=(BlankSlot(id="slot.answer", answer_key="7"),),
)
""".lstrip()
    problem_dir = _write_problem(tmp_path, "0001", dsl_text)

    payload = {"patches": [{"target": "slot.answer.blank", "op": "delete"}]}
    response = client.post(
        "/api/editor/problems/0001/layout-patch/",
        data=json.dumps(payload),
        content_type="application/json",
    )

    assert response.status_code == 200
    updated = (problem_dir / "problem.dsl.py").read_text(encoding="utf-8")
    assert "slot.answer" not in updated


def test_apply_editor_overrides_removes_deleted_slots() -> None:
    layout = {
        "regions": [{"id": "region.diagram", "slot_ids": ["slot.keep", "slot.delete"]}],
        "slots": [
            {"id": "slot.keep", "kind": "rect", "content": {}},
            {"id": "slot.delete", "kind": "circle", "content": {}},
        ],
        "reading_order": ["region.diagram", "slot.keep", "slot.delete"],
    }
    overrides = {"deleted_slots": ["slot.delete"]}

    apply_editor_overrides(layout, overrides)

    assert [slot["id"] for slot in layout["slots"]] == ["slot.keep"]
    assert layout["regions"][0]["slot_ids"] == ["slot.keep"]
    assert layout["reading_order"] == ["region.diagram", "slot.keep"]


def test_apply_editor_overrides_removes_deleted_prefix_when_exact_slot_missing() -> (
    None
):
    layout = {
        "regions": [
            {
                "id": "region.stem",
                "slot_ids": ["slot.q.num", "slot.q.text", "slot.other"],
            }
        ],
        "slots": [
            {"id": "slot.q.num", "kind": "text", "content": {"text": "81."}},
            {"id": "slot.q.text", "kind": "text", "content": {"text": "Question"}},
            {"id": "slot.other", "kind": "text", "content": {}},
        ],
        "reading_order": ["region.stem", "slot.q.num", "slot.q.text", "slot.other"],
    }
    overrides = {"deleted_slots": ["slot.q"]}

    apply_editor_overrides(layout, overrides)

    assert [slot["id"] for slot in layout["slots"]] == ["slot.other"]
    assert layout["regions"][0]["slot_ids"] == ["slot.other"]
    assert layout["reading_order"] == ["region.stem", "slot.other"]


def test_apply_editor_overrides_keeps_children_when_exact_deleted_slot_exists() -> None:
    layout = {
        "regions": [{"id": "region.stem", "slot_ids": ["slot.q", "slot.q.num"]}],
        "slots": [
            {"id": "slot.q", "kind": "text", "content": {}},
            {"id": "slot.q.num", "kind": "text", "content": {}},
        ],
        "reading_order": ["region.stem", "slot.q", "slot.q.num"],
    }
    overrides = {"deleted_slots": ["slot.q"]}

    apply_editor_overrides(layout, overrides)

    assert [slot["id"] for slot in layout["slots"]] == ["slot.q.num"]
    assert layout["regions"][0]["slot_ids"] == ["slot.q.num"]
    assert layout["reading_order"] == ["region.stem", "slot.q.num"]


def test_layout_patch_layer_order_falls_back_to_editor_overrides(
    tmp_path: Path,
) -> None:
    client = _setup_django(tmp_path)
    dsl_text = "from modu_math.dsl import ProblemTemplate\n"
    problem_dir = _write_problem(tmp_path, "0001", dsl_text)

    payload = {
        "patches": [
            {
                "target": "__layer__",
                "op": "layer",
                "value": {
                    "region_id": "region.diagram",
                    "slot_ids": ["slot.back", "slot.front"],
                },
            }
        ]
    }
    response = client.post(
        "/api/editor/problems/0001/layout-patch/",
        data=json.dumps(payload),
        content_type="application/json",
    )

    assert response.status_code == 200
    overrides = json.loads(
        (problem_dir / "problem.editor_overrides.json").read_text(encoding="utf-8")
    )
    assert overrides["region_slot_orders"]["region.diagram"] == [
        "slot.back",
        "slot.front",
    ]


def test_layout_patch_layer_order_updates_problem_layout(tmp_path: Path) -> None:
    client = _setup_django(tmp_path)
    problem_dir = _write_problem(
        tmp_path,
        "0001",
        """
from modu_math.dsl import Canvas, ProblemTemplate, Region, TextSlot

PROBLEM_TEMPLATE = ProblemTemplate(
    id="p",
    title="p",
    canvas=Canvas(width=100, height=100),
    regions=(Region(id="region.diagram", role="diagram", flow="absolute", slot_ids=("slot.a", "slot.b", "slot.c")),),
    slots=(
        TextSlot(id="slot.a", text="A", x=10, y=20),
        TextSlot(id="slot.b", text="B", x=30, y=20),
        TextSlot(id="slot.c", text="C", x=50, y=20),
    ),
)
""".lstrip(),
    )

    response = client.post(
        "/api/editor/problems/0001/layout-patch/",
        data=json.dumps(
            {
                "patches": [
                    {
                        "target": "__layer__",
                        "op": "layer",
                        "value": {
                            "region_id": "region.diagram",
                            "slot_ids": ["slot.c", "slot.a", "slot.b"],
                        },
                    }
                ]
            }
        ),
        content_type="application/json",
    )

    assert response.status_code == 200
    overrides = json.loads(
        (problem_dir / "problem.editor_overrides.json").read_text(encoding="utf-8")
    )
    assert overrides["region_slot_orders"]["region.diagram"] == [
        "slot.c",
        "slot.a",
        "slot.b",
    ]


def test_apply_editor_overrides_reorders_region_slots() -> None:
    layout = {
        "regions": [
            {"id": "region.diagram", "slot_ids": ["slot.a", "slot.b", "slot.c"]}
        ],
        "slots": [{"id": "slot.a"}, {"id": "slot.b"}, {"id": "slot.c"}],
        "reading_order": ["region.diagram", "slot.a", "slot.b", "slot.c"],
    }
    overrides = {
        "region_slot_orders": {"region.diagram": ["slot.c", "slot.a", "slot.b"]}
    }

    apply_editor_overrides(layout, overrides)

    assert layout["regions"][0]["slot_ids"] == ["slot.c", "slot.a", "slot.b"]


def test_layout_patch_updates_opened_circle_helper_size(tmp_path: Path) -> None:
    client = _setup_django(tmp_path)
    dsl_text = """
from modu_math.dsl import opened_circle_with_fold_slots

SLOTS = (
    *opened_circle_with_fold_slots("slot.opened", cx=612.0, cy=153.0, r=59.0),
)
""".lstrip()
    problem_dir = _write_problem(tmp_path, "0001", dsl_text)

    payload = {
        "patches": [
            {
                "target": "slot.opened.paper",
                "op": "update",
                "value": {"cx": 620.0, "cy": 160.0, "r": 72.0},
            }
        ]
    }
    response = client.post(
        "/api/editor/problems/0001/layout-patch/",
        data=json.dumps(payload),
        content_type="application/json",
    )
    assert response.status_code == 200
    updated = (problem_dir / "problem.dsl.py").read_text(encoding="utf-8")
    assert "cx=620.0" in updated
    assert "cy=160.0" in updated
    assert "r=72.0" in updated


def test_layout_patch_updates_folded_half_helper_size_from_path(tmp_path: Path) -> None:
    client = _setup_django(tmp_path)
    dsl_text = """
from modu_math.dsl import folded_half_circle_slots

SLOTS = (
    *folded_half_circle_slots("slot.folded", cx=345.0, cy=153.0, r=59.0),
)
""".lstrip()
    problem_dir = _write_problem(tmp_path, "0001", dsl_text)

    payload = {
        "patches": [
            {
                "target": "slot.folded.paper",
                "op": "update",
                "value": {"d": "M 280 150 C 290 220, 400 220, 420 150 L 280 150 Z"},
            }
        ]
    }
    response = client.post(
        "/api/editor/problems/0001/layout-patch/",
        data=json.dumps(payload),
        content_type="application/json",
    )
    assert response.status_code == 200
    updated = (problem_dir / "problem.dsl.py").read_text(encoding="utf-8")
    assert "cx=350.0" in updated
    assert "cy=150.0" in updated
    assert "r=70.0" in updated


def test_layout_patch_overrides_folded_edge_generated_by_wrapper(
    tmp_path: Path,
) -> None:
    client = _setup_django(tmp_path)
    dsl_text = """
from dataclasses import replace

from modu_math.dsl import folded_half_circle_slots


def _folded_half_slots() -> tuple:
    slots = folded_half_circle_slots("slot.folded", cx=345.0, cy=153.0, r=59.0)
    return tuple(replace(slot, transform="rotate(180 345 153)") for slot in slots)


SLOTS = (*_folded_half_slots(),)
""".lstrip()
    problem_dir = _write_problem(tmp_path, "0001", dsl_text)

    payload = {
        "patches": [
            {
                "target": "slot.folded.edge",
                "op": "update",
                "value": {
                    "d": "M 290 160 C 320 230, 390 225, 410 160",
                    "transform": "rotate(180 345 153)",
                },
            }
        ]
    }
    response = client.post(
        "/api/editor/problems/0001/layout-patch/",
        data=json.dumps(payload),
        content_type="application/json",
    )
    assert response.status_code == 200
    updated = (problem_dir / "problem.dsl.py").read_text(encoding="utf-8")
    assert 'slot.id == "slot.folded.edge"' in updated
    assert 'd="M 290 160 C 320 230, 390 225, 410 160"' in updated
    assert 'transform="rotate(180 345 153)"' in updated

    payload["patches"][0]["value"]["d"] = "M 300 170 C 330 240, 395 230, 420 170"
    response = client.post(
        "/api/editor/problems/0001/layout-patch/",
        data=json.dumps(payload),
        content_type="application/json",
    )
    assert response.status_code == 200
    updated = (problem_dir / "problem.dsl.py").read_text(encoding="utf-8")
    assert updated.count('slot.id == "slot.folded.edge"') == 1
    assert "M 300 170 C 330 240, 395 230, 420 170" in updated
    assert "M 290 160 C 320 230, 390 225, 410 160" not in updated


def test_layout_patch_updates_transform_field(tmp_path: Path) -> None:
    client = _setup_django(tmp_path)
    dsl_text = """
from modu_math.dsl import LineSlot

SLOTS = (
    LineSlot(id="slot.line", x1=10.0, y1=20.0, x2=80.0, y2=20.0),
)
""".lstrip()
    problem_dir = _write_problem(tmp_path, "0001", dsl_text)

    payload = {
        "patches": [
            {
                "target": "slot.line",
                "op": "update",
                "value": {"transform": "rotate(25 45 20)"},
            }
        ]
    }
    response = client.post(
        "/api/editor/problems/0001/layout-patch/",
        data=json.dumps(payload),
        content_type="application/json",
    )

    assert response.status_code == 200
    updated = (problem_dir / "problem.dsl.py").read_text(encoding="utf-8")
    assert 'transform="rotate(25 45 20)"' in updated


def test_layout_patch_updates_line_slot_answer_metadata(tmp_path: Path) -> None:
    client = _setup_django(tmp_path)
    dsl_text = """
from modu_math.dsl import LineSlot

SLOTS = (
    LineSlot(id="slot.line", x1=10.0, y1=20.0, x2=80.0, y2=20.0),
)
""".lstrip()
    problem_dir = _write_problem(tmp_path, "0001", dsl_text)

    payload = {
        "patches": [
            {
                "target": "slot.line",
                "op": "update",
                "value": {
                    "interaction": {
                        "type": "input",
                        "role": "answer",
                        "value_type": "integer",
                    },
                    "input_style": {"font_size_mode": "auto"},
                },
            }
        ]
    }
    response = client.post(
        "/api/editor/problems/0001/layout-patch/",
        data=json.dumps(payload),
        content_type="application/json",
    )

    assert response.status_code == 200
    updated = (problem_dir / "problem.dsl.py").read_text(encoding="utf-8")
    assert '"role": "answer"' in updated
    assert '"font_size_mode": "auto"' in updated


def test_layout_patch_updates_person_slots_helper_anchor(tmp_path: Path) -> None:
    client = _setup_django(tmp_path)
    dsl_text = """
from modu_math.dsl import CircleSlot

def person_slots(prefix: str, *, cx: float, head_cy: float):
    return (
        CircleSlot(id=f"{prefix}.head", cx=cx, cy=head_cy, r=28),
        CircleSlot(id=f"{prefix}.eye1", cx=cx - 8, cy=head_cy - 3, r=3.5),
    )

SLOTS = (
    *person_slots("slot.figure.left", cx=200.0, head_cy=70.0),
)
""".lstrip()
    problem_dir = _write_problem(tmp_path, "0001", dsl_text)

    payload = {
        "patches": [
            {
                "target": "slot.figure.left.head",
                "op": "update",
                "value": {"cx": 220.0, "cy": 85.0, "r": 28},
            }
        ]
    }
    response = client.post(
        "/api/editor/problems/0001/layout-patch/",
        data=json.dumps(payload),
        content_type="application/json",
    )

    assert response.status_code == 200
    updated = (problem_dir / "problem.dsl.py").read_text(encoding="utf-8")
    assert 'person_slots("slot.figure.left", cx=220.0, head_cy=85.0)' in updated


def test_layout_patch_moves_card_character_group(tmp_path: Path) -> None:
    client = _setup_django(tmp_path)
    dsl_text = """
from modu_math.dsl import RectSlot, TextSlot, character_body_slots, character_hand_slots

SLOTS = (
    *character_body_slots("slot.person_left", cx=100.0, head_cy=70.0, hair="#111", shirt="#eee"),
    RectSlot(id="slot.name_left_box", x=20.0, y=30.0, width=50.0, height=20.0),
    TextSlot(id="slot.name_left", text="A", x=25.0, y=45.0),
    RectSlot(id="slot.card_left", x=80.0, y=120.0, width=70.0, height=30.0),
    *character_hand_slots("slot.person_left", card_x=80.0, card_y=120.0, card_width=70.0),
    TextSlot(id="slot.card_left_text", text="1", x=90.0, y=140.0),
)
""".lstrip()
    problem_dir = _write_problem(tmp_path, "0001", dsl_text)

    payload = {
        "patches": [
            {
                "target": "slot.character.left",
                "op": "update",
                "value": {"move_dx": 7.0, "move_dy": 11.0},
            }
        ]
    }
    response = client.post(
        "/api/editor/problems/0001/layout-patch/",
        data=json.dumps(payload),
        content_type="application/json",
    )

    assert response.status_code == 200
    updated = (problem_dir / "problem.dsl.py").read_text(encoding="utf-8")
    assert "character_body_slots(" in updated
    assert '"slot.person_left"' in updated
    assert "cx=(100.0) + (7.0)" in updated
    assert "head_cy=(70.0) + (11.0)" in updated
    assert "character_hand_slots(" in updated
    assert "card_x=(80.0) + (7.0)" in updated
    assert "card_y=(120.0) + (11.0)" in updated
    assert (
        'RectSlot(id="slot.card_left", x=(80.0) + (7.0), y=(120.0) + (11.0)' in updated
    )


def test_layout_patch_moves_base_ten_figure_helper(tmp_path: Path) -> None:
    client = _setup_django(tmp_path)
    dsl_text = """
from modu_math.dsl import RectSlot

def _base_ten_model(slot_id: str, *, x: float, y: float, rods: int, ones: int):
    return (
        RectSlot(id=f"{slot_id}.rod.1.front", x=x, y=y, width=10, height=80),
    )

def _partition_box(slot_id: str, *, x: float, y: float):
    return (
        RectSlot(id=f"{slot_id}.box", x=x, y=y, width=80, height=100),
    )

SLOTS = (
    *_base_ten_model("slot.figure.top", x=100.0, y=50.0, rods=6, ones=9),
    *_partition_box("slot.figure.group1", x=200.0, y=150.0),
)
""".lstrip()
    problem_dir = _write_problem(tmp_path, "0001", dsl_text)

    payload = {
        "patches": [
            {
                "target": "slot.figure.top",
                "op": "update",
                "value": {"move_dx": 15.0, "move_dy": 25.0},
            },
            {
                "target": "slot.figure.group1",
                "op": "update",
                "value": {"move_dx": -5.0, "move_dy": 10.0},
            },
        ]
    }
    response = client.post(
        "/api/editor/problems/0001/layout-patch/",
        data=json.dumps(payload),
        content_type="application/json",
    )

    assert response.status_code == 200
    updated = (problem_dir / "problem.dsl.py").read_text(encoding="utf-8")
    assert (
        '_base_ten_model("slot.figure.top", x=(100.0) + (15.0), y=(50.0) + (25.0)'
        in updated
    )
    assert (
        '_partition_box("slot.figure.group1", x=(200.0) + (-5.0), y=(150.0) + (10.0))'
        in updated
    )


def test_layout_patch_moves_one_bar_model_bar(tmp_path: Path) -> None:
    client = _setup_django(tmp_path)
    dsl_text = """
from modu_math.dsl import LineSlot, RectSlot

SLOTS = (
    RectSlot(id="slot.figure.bar_model_1.bar1.shade1", x=10.0, y=20.0, width=50, height=30),
    RectSlot(id="slot.figure.bar_model_1.bar1.outline", x=10.0, y=20.0, width=150, height=30, fill="none"),
    LineSlot(id="slot.figure.bar_model_1.bar1.div1", x1=60.0, y1=20.0, x2=60.0, y2=50.0),
    RectSlot(id="slot.figure.bar_model_1.bar2.shade1", x=10.0, y=70.0, width=50, height=30),
    RectSlot(id="slot.figure.bar_model_1.bar2.outline", x=10.0, y=70.0, width=150, height=30, fill="none"),
)
""".lstrip()
    problem_dir = _write_problem(tmp_path, "0001", dsl_text)

    payload = {
        "patches": [
            {
                "target": "slot.figure.bar_model_1.bar1",
                "op": "update",
                "value": {"move_dx": 12.0, "move_dy": -5.0},
            },
        ]
    }
    response = client.post(
        "/api/editor/problems/0001/layout-patch/",
        data=json.dumps(payload),
        content_type="application/json",
    )

    assert response.status_code == 200
    updated = (problem_dir / "problem.dsl.py").read_text(encoding="utf-8")
    assert 'id="slot.figure.bar_model_1.bar1.shade1"' in updated
    assert "x=(10.0) + (12.0)" in updated
    assert "y=(20.0) + (-5.0)" in updated
    assert 'id="slot.figure.bar_model_1.bar1.div1"' in updated
    assert "x1=(60.0) + (12.0)" in updated
    assert "y1=(20.0) + (-5.0)" in updated
    assert (
        'RectSlot(id="slot.figure.bar_model_1.bar2.shade1", x=10.0, y=70.0' in updated
    )


def test_layout_patch_moves_one_tick_bar_row(tmp_path: Path) -> None:
    client = _setup_django(tmp_path)
    dsl_text = """
from modu_math.dsl import LineSlot, TextSlot

SLOTS = (
    TextSlot(id="slot.figure.tick_bar_1.row1.label", text="9/7 m", x=10.0, y=20.0),
    LineSlot(id="slot.figure.tick_bar_1.row1.axis", x1=120.0, y1=30.0, x2=300.0, y2=30.0),
    LineSlot(id="slot.figure.tick_bar_1.row1.fill", x1=120.0, y1=30.0, x2=240.0, y2=30.0, stroke="#2563eb"),
    LineSlot(id="slot.figure.tick_bar_1.row1.tick0", x1=120.0, y1=20.0, x2=120.0, y2=40.0),
    TextSlot(id="slot.figure.tick_bar_1.row2.label", text="1 3/7 m", x=10.0, y=80.0),
    LineSlot(id="slot.figure.tick_bar_1.row2.axis", x1=120.0, y1=90.0, x2=300.0, y2=90.0),
)
""".lstrip()
    problem_dir = _write_problem(tmp_path, "0001", dsl_text)

    payload = {
        "patches": [
            {
                "target": "slot.figure.tick_bar_1.row1",
                "op": "update",
                "value": {"move_dx": 6.0, "move_dy": 8.0},
            },
        ]
    }
    response = client.post(
        "/api/editor/problems/0001/layout-patch/",
        data=json.dumps(payload),
        content_type="application/json",
    )

    assert response.status_code == 200
    updated = (problem_dir / "problem.dsl.py").read_text(encoding="utf-8")
    assert 'id="slot.figure.tick_bar_1.row1.axis"' in updated
    assert "x1=(120.0) + (6.0)" in updated
    assert "y1=(30.0) + (8.0)" in updated
    assert (
        'TextSlot(id="slot.figure.tick_bar_1.row2.label", text="1 3/7 m", x=10.0, y=80.0)'
        in updated
    )


def test_layout_patch_moves_circle_fold_sequence_helper(tmp_path: Path) -> None:
    client = _setup_django(tmp_path)
    dsl_text = """
from modu_math.dsl import circle_fold_sequence_slots

SLOTS = (
    *circle_fold_sequence_slots("slot.fold", x=40.0, y=245.0, r=56.0, gap=105.0),
)
""".lstrip()
    problem_dir = _write_problem(tmp_path, "0001", dsl_text)

    payload = {
        "patches": [
            {
                "target": "slot.fold",
                "op": "update",
                "value": {"move_dx": 12.0, "move_dy": -8.0},
            },
        ]
    }
    response = client.post(
        "/api/editor/problems/0001/layout-patch/",
        data=json.dumps(payload),
        content_type="application/json",
    )

    assert response.status_code == 200
    updated = (problem_dir / "problem.dsl.py").read_text(encoding="utf-8")
    assert "circle_fold_sequence_slots(" in updated
    assert '"slot.fold"' in updated
    assert "x=(40.0) + (12.0)" in updated
    assert "y=(245.0) + (-8.0)" in updated


def test_layout_patch_moves_grid_and_candidate_helpers(tmp_path: Path) -> None:
    client = _setup_django(tmp_path)
    dsl_text = """
from modu_math.dsl import CircleSlot, LineSlot, TextSlot

def _grid_slots(prefix: str, *, x: float, y: float, step: float = 30.0):
    return (
        LineSlot(id=f"{prefix}.v0", x1=x, y1=y, x2=x, y2=y + step),
    )

def _candidate_slots(prefix: str, *, origin_x: float, origin_y: float, step: float = 30.0):
    return (
        CircleSlot(id=f"{prefix}.point", cx=origin_x, cy=origin_y, r=4),
        TextSlot(id=f"{prefix}.label", text="ㄹ", x=origin_x + 8, y=origin_y + 18),
    )

SLOTS = (
    *_grid_slots("slot.grid", x=100.0, y=50.0, step=30.0),
    *_candidate_slots("slot.pt.rieul", origin_x=140.0, origin_y=80.0, step=30.0),
)
""".lstrip()
    problem_dir = _write_problem(tmp_path, "0001", dsl_text)

    payload = {
        "patches": [
            {
                "target": "slot.grid",
                "op": "update",
                "value": {"move_dx": 11.0, "move_dy": -7.0},
            },
            {
                "target": "slot.pt.rieul",
                "op": "update",
                "value": {"move_dx": -5.0, "move_dy": 13.0},
            },
        ]
    }
    response = client.post(
        "/api/editor/problems/0001/layout-patch/",
        data=json.dumps(payload),
        content_type="application/json",
    )

    assert response.status_code == 200
    updated = (problem_dir / "problem.dsl.py").read_text(encoding="utf-8")
    assert (
        '_grid_slots("slot.grid", x=(100.0) + (11.0), y=(50.0) + (-7.0), step=30.0)'
        in updated
    )
    assert "_candidate_slots(" in updated
    assert '"slot.pt.rieul"' in updated
    assert "origin_x=(140.0) + (-5.0)" in updated
    assert "origin_y=(80.0) + (13.0)" in updated


def test_layout_patch_moves_compass_on_ruler_helper(tmp_path: Path) -> None:
    client = _setup_django(tmp_path)
    dsl_text = """
from modu_math.dsl import compass_on_ruler_slots

SLOTS = (
    *compass_on_ruler_slots(
        "slot.choice1",
        x=198.0,
        y=181.0,
        unit_width=30.0,
        needle_mark=0,
        pencil_mark=3,
    ),
)
""".lstrip()
    problem_dir = _write_problem(tmp_path, "0001", dsl_text)

    payload = {
        "patches": [
            {
                "target": "slot.choice1",
                "op": "update",
                "value": {"move_dx": 10.0, "move_dy": -5.0},
            },
        ]
    }
    response = client.post(
        "/api/editor/problems/0001/layout-patch/",
        data=json.dumps(payload),
        content_type="application/json",
    )

    assert response.status_code == 200
    updated = (problem_dir / "problem.dsl.py").read_text(encoding="utf-8")
    assert "x=(198.0) + (10.0)" in updated
    assert "y=(181.0) + (-5.0)" in updated


def test_layout_patch_rejects_compass_on_ruler_child_override(tmp_path: Path) -> None:
    client = _setup_django(tmp_path)
    dsl_text = """
from modu_math.dsl import compass_on_ruler_slots

SLOTS = (
    *compass_on_ruler_slots("slot.choice1", x=198.0, y=181.0, unit_width=30.0),
)
""".lstrip()
    problem_dir = _write_problem(tmp_path, "0001", dsl_text)

    payload = {
        "patches": [
            {
                "target": "slot.choice1.ruler.body",
                "op": "update",
                "value": {"x": 115.0, "y": 235.0},
            },
        ]
    }
    response = client.post(
        "/api/editor/problems/0001/layout-patch/",
        data=json.dumps(payload),
        content_type="application/json",
    )

    assert response.status_code == 400
    assert not (problem_dir / "problem.editor_overrides.json").exists()


def test_layout_patch_moves_speaker_character_group(tmp_path: Path) -> None:
    client = _setup_django(tmp_path)
    dsl_text = """
from modu_math.dsl import SpeakerSpec

SPEAKERS = (
    SpeakerSpec(key="left", cx=245.0, bubble_cy=211.0, head_cy=322.0, text="A", name="B", hair="#111", shirt="#eee", tail_y=267.0),
)
""".lstrip()
    problem_dir = _write_problem(tmp_path, "0001", dsl_text)

    payload = {
        "patches": [
            {
                "target": "slot.character.left",
                "op": "update",
                "value": {"move_dx": 7.0, "move_dy": 11.0},
            }
        ]
    }
    response = client.post(
        "/api/editor/problems/0001/layout-patch/",
        data=json.dumps(payload),
        content_type="application/json",
    )

    assert response.status_code == 200
    updated = (problem_dir / "problem.dsl.py").read_text(encoding="utf-8")
    assert "SpeakerSpec(" in updated
    assert 'key="left"' in updated
    assert "cx=(245.0) + (7.0)" in updated
    assert "bubble_cy=(211.0) + (11.0)" in updated
    assert "head_cy=(322.0) + (11.0)" in updated
    assert "tail_y=(267.0) + (11.0)" in updated
    assert "name_y=394.0" in updated


def test_layout_patch_adds_copied_slot_to_slots_and_region(tmp_path: Path) -> None:
    client = _setup_django(tmp_path)
    dsl_text = """
from modu_math.dsl import Canvas, ProblemTemplate, Region, TextSlot

PROBLEM_TEMPLATE = ProblemTemplate(
    id="0001",
    title="copy",
    canvas=Canvas(width=100, height=100),
    regions=(Region(id="region.main", role="diagram", flow="absolute", slot_ids=("slot.a",)),),
    slots=(TextSlot(id="slot.a", prompt="", text="A", x=10, y=20, font_size=12),),
)
""".lstrip()
    problem_dir = _write_problem(tmp_path, "0001", dsl_text)

    payload = {
        "patches": [
            {
                "target": "slot.a.copy1",
                "op": "add",
                "value": {
                    "kind": "text",
                    "region_id": "region.main",
                    "content": {
                        "text": "A",
                        "x": 20,
                        "y": 30,
                        "font_size": 12,
                        "fill": "#111111",
                    },
                },
            }
        ]
    }
    response = client.post(
        "/api/editor/problems/0001/layout-patch/",
        data=json.dumps(payload),
        content_type="application/json",
    )

    assert response.status_code == 200
    updated = (problem_dir / "problem.dsl.py").read_text(encoding="utf-8")
    assert "slot.a.copy1" in updated
    assert "TextSlot" in updated
    assert 'fill="#111111"' in updated


def test_layout_patch_updates_canvas_size(tmp_path: Path) -> None:
    client = _setup_django(tmp_path)
    dsl_text = """
from modu_math.dsl import Canvas, ProblemTemplate

PROBLEM_TEMPLATE = ProblemTemplate(
    id="0001",
    title="canvas",
    canvas=Canvas(width=100, height=120),
    regions=(),
    slots=(),
)
""".lstrip()
    problem_dir = _write_problem(tmp_path, "0001", dsl_text)

    payload = {
        "patches": [
            {
                "target": "__canvas__",
                "op": "update",
                "value": {"width": 180, "height": 160},
            }
        ]
    }
    response = client.post(
        "/api/editor/problems/0001/layout-patch/",
        data=json.dumps(payload),
        content_type="application/json",
    )

    assert response.status_code == 200
    updated = (problem_dir / "problem.dsl.py").read_text(encoding="utf-8")
    assert "Canvas(width=180, height=160)" in updated


def test_fast_layout_patch_updates_canvas_size_in_editor_overrides(
    tmp_path: Path,
) -> None:
    client = _setup_django(tmp_path)
    dsl_text = """
from modu_math.dsl import Canvas, ProblemTemplate

PROBLEM_TEMPLATE = ProblemTemplate(
    id="0001",
    title="canvas",
    canvas=Canvas(width=100, height=120),
    regions=(),
    slots=(),
)
""".lstrip()
    problem_dir = _write_problem(tmp_path, "0001", dsl_text)
    overrides_path = problem_dir / "problem.editor_overrides.json"
    overrides_path.write_text(
        json.dumps(
            {"version": 1, "canvas": {"width": 140, "height": 150}, "slots": {}}
        ),
        encoding="utf-8",
    )

    payload = {
        "fast": True,
        "patches": [
            {
                "target": "__canvas__",
                "op": "update",
                "value": {"width": 180, "height": 160},
            }
        ],
    }
    response = client.post(
        "/api/editor/problems/0001/layout-patch/",
        data=json.dumps(payload),
        content_type="application/json",
    )

    assert response.status_code == 200
    updated = (problem_dir / "problem.dsl.py").read_text(encoding="utf-8")
    assert "Canvas(width=100, height=120)" in updated
    overrides = json.loads(overrides_path.read_text(encoding="utf-8"))
    assert overrides["canvas"] == {"width": 180, "height": 160}


def test_fast_layout_patch_preserves_inferred_role_provenance(
    tmp_path: Path,
) -> None:
    client = _setup_django(tmp_path)
    dsl_text = """
from modu_math.dsl import TextSlot

SLOTS = (
    TextSlot(id="slot.label", text="1번", x=10, y=20),
)
""".lstrip()
    problem_dir = _write_problem(tmp_path, "0001", dsl_text)

    response = client.post(
        "/api/editor/problems/0001/layout-patch/",
        data=json.dumps({
            "fast": True,
            "patches": [{
                "target": "slot.label",
                "op": "update",
                "value": {
                    "semantic_role": "question",
                    "semantic_role_source": "inferred",
                },
            }],
        }),
        content_type="application/json",
    )

    assert response.status_code == 200, response.content
    overrides = json.loads(
        (problem_dir / "problem.editor_overrides.json").read_text(encoding="utf-8")
    )
    assert overrides["slots"]["slot.label"] == {
        "semantic_role": "question",
        "semantic_role_source": "inferred",
    }

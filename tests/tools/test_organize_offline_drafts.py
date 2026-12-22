from pathlib import Path
import json

import pytest


@pytest.fixture
def organizer(monkeypatch):
    monkeypatch.syspath_prepend(str(Path(__file__).resolve().parents[2] / "scripts"))
    import build_source_index
    import organize_offline_drafts

    return build_source_index.build_index, organize_offline_drafts.organize_offline_drafts


def test_organize_offline_drafts_copies_problem_png_and_links_uk_locale(tmp_path, organizer):
    build_index, organize = organizer
    problems_root = tmp_path / "examples/problems"
    png = problems_root / "ko/TS_01.초등학교 3학년_01.객관식/1학기_01단원_덧셈/S3_elem_3_0001.png"
    png.parent.mkdir(parents=True)
    png.write_bytes(b"fake-png-bytes")
    build_index(problems_root)

    draft = problems_root / "drafts/offline/S3_elem_3_0001/abcdef0123456789"
    draft.mkdir(parents=True)
    (draft / "problem.dsl.py").write_text("# dsl\n", encoding="utf-8")
    (draft / "problem.layout.json").write_text("{}", encoding="utf-8")

    uk_locale = tmp_path / "locales/uk/S3_elem_3_0001.json"
    uk_locale.parent.mkdir(parents=True)
    uk_locale.write_text('{"version": 1}', encoding="utf-8")

    dry = organize(tmp_path, apply=False)
    assert len(dry["drafts"]) == 1
    assert dry["drafts"][0]["input_png_status"] == "would_copy"
    assert dry["drafts"][0]["has_uk_locale"] is True
    assert not (draft / "input.png").exists()

    applied = organize(tmp_path, apply=True)
    assert applied["drafts"][0]["input_png_status"] == "copied"
    assert (draft / "input.png").read_bytes() == b"fake-png-bytes"
    manifest = json.loads((problems_root / "drafts/offline/workspace_index.json").read_text(encoding="utf-8"))
    assert manifest[0]["problem_id"] == "S3_elem_3_0001"
    assert manifest[0]["uk_locale_path"] == "locales/uk/S3_elem_3_0001.json"


def test_organize_offline_drafts_warns_on_duplicate_versions_and_missing_png(tmp_path, organizer):
    _, organize = organizer
    problems_root = tmp_path / "examples/problems"
    for ver in ("1111111111111111", "2222222222222222"):
        d = problems_root / "drafts/offline/S3_missing_999" / ver
        d.mkdir(parents=True)
        (d / "problem.dsl.py").write_text("# dsl\n", encoding="utf-8")

    report = organize(tmp_path, apply=False)
    assert len(report["warnings"]) == 1
    assert "버전 폴더가 2개" in report["warnings"][0]
    assert report["drafts"][0]["input_png_status"] == "missing_source"

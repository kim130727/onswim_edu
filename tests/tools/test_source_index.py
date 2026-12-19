import sqlite3
from pathlib import Path

import pytest


@pytest.fixture
def index(monkeypatch):
    monkeypatch.syspath_prepend(str(Path(__file__).resolve().parents[2] / "scripts"))
    import build_source_index
    import find_source

    return build_source_index.build_index, find_source.find_source


def test_source_index_refresh_and_duplicates(tmp_path, index):
    build, find = index
    png = tmp_path / "ko/분수의 나눗셈/S3_초등_6_002777.png"
    png.parent.mkdir(parents=True)
    png.touch()
    assert build(tmp_path) == 1
    expected = {"id": png.stem, "source": png.relative_to(tmp_path).as_posix()}
    assert find(png.stem, tmp_path) == expected
    with pytest.raises(LookupError):
        find("002777", tmp_path)
    other = tmp_path / "ko" / png.name
    other.touch()
    with pytest.raises(ValueError, match="Duplicate"):
        build(tmp_path)
    assert find(png.stem, tmp_path) == expected
    png.unlink()
    with pytest.raises(LookupError):
        find(png.stem, tmp_path)
    assert build(tmp_path) == 1
    assert find(png.stem, tmp_path)["source"] == f"ko/{other.name}"


def test_source_index_missing_is_read_only(tmp_path, index):
    _, find = index
    (tmp_path / ".modu-cache").mkdir()
    with pytest.raises(sqlite3.OperationalError):
        find("missing", tmp_path)
    assert not list((tmp_path / ".modu-cache").iterdir())

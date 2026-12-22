from PIL import Image, ImageDraw

from modu_math_web.editor.services.visual_comparison import compare_preview, inspect_source


def test_visual_comparison(tmp_path):
    png = tmp_path / "input.png"
    source = Image.new("RGB", (100, 100), "white")
    ImageDraw.Draw(source).rectangle((20, 20, 79, 79), fill="black")
    source.save(png)
    before = png.read_bytes()
    svg = '<svg xmlns="http://www.w3.org/2000/svg" width="100" height="100"><rect x="20" y="20" width="60" height="60"/></svg>'
    assert compare_preview(png, svg)["status"] == "MATCH"
    assert compare_preview(png, svg.replace('width="60"', 'width="10"'))["status"] == "REVIEW"
    assert compare_preview(png, "")["status"] == "NOT_CHECKED"
    assert compare_preview(png, svg.replace("<rect", '<image href="http://example.com/x"'))["status"] == "NOT_CHECKED"
    assert png.read_bytes() == before


def test_visual_comparison_renders_hangul_with_bundled_font(tmp_path):
    import subprocess
    from modu_math_web.editor.services.visual_comparison import EDITOR, RASTERIZE

    ga_svg = (
        '<svg xmlns="http://www.w3.org/2000/svg" width="120" height="80">'
        "<style>@font-face { font-family: 'X'; src: url('https://example.com/x.ttf'); }</style>"
        '<text x="20" y="55" font-family="\'Noto Sans KR\', sans-serif" font-size="40">가</text>'
        "</svg>"
    )
    ha_svg = ga_svg.replace(">가<", ">하<")
    raster = subprocess.run(
        ["node", "-e", RASTERIZE],
        input=ga_svg.replace(
            "<style>@font-face { font-family: 'X'; src: url('https://example.com/x.ttf'); }</style>", ""
        ).replace('font-family="\'Noto Sans KR\', sans-serif"', 'font-family="Poor Story"').encode("utf-8"),
        cwd=EDITOR,
        capture_output=True,
        timeout=8,
        check=True,
    )
    png = tmp_path / "ga.png"
    png.write_bytes(raster.stdout)
    same = compare_preview(png, ga_svg)
    diff = compare_preview(png, ha_svg)
    assert same["status"] == "MATCH" and same["ink_difference"] == 0.0
    assert diff["status"] in {"MATCH", "REVIEW"} and diff["ink_difference"] > 0.05


def test_blank_and_invalid_sources(tmp_path):
    png = tmp_path / "blank.png"
    Image.new("RGB", (100, 50), "white").save(png)
    assert inspect_source(png)["status"] == "BLANK"
    png.write_bytes(b"not png")
    assert inspect_source(png)["status"] == "ERROR"


def test_inventory_separates_sources_and_authored(tmp_path, monkeypatch):
    from pathlib import Path
    monkeypatch.syspath_prepend(str(Path(__file__).resolve().parents[1] / "scripts"))
    from audit_author_contracts import source_inventory

    folder = tmp_path / "ko"
    folder.mkdir()
    for name in ["a", "b"]:
        Image.new("RGB", (12, 12), "white").save(folder / f"{name}.png")
    result = source_inventory(tmp_path, {"a"})
    assert result["source_only"] == 1
    assert result["counts"] == {"BLANK": 2}

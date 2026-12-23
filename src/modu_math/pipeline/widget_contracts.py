"""Validate explicit widget values before renderer defaults can mask bad input."""
from math import isfinite

from .math_contracts import Violation
from .validate_contracts import _collect_renderer_elements


def _require(condition, field):
    if not condition:
        raise Violation(f"INVALID_WIDGET {field}")


def _numeric(value):
    return type(value) in (int, float) and isfinite(value)


def _graph(props):
    axis = props.get("yAxis", {})
    _require(isinstance(axis, dict), "yAxis")
    for field in ("min", "max", "majorStep", "minorStep"):
        if field in axis:
            _require(_numeric(axis[field]), field)
    if "min" in axis and "max" in axis:
        _require(axis["max"] > axis["min"], "max must exceed min")
    major, minor = axis.get("majorStep"), axis.get("minorStep")
    _require(major is None or major > 0, "majorStep")
    _require(minor is None or (minor > 0 and (major is None or minor <= major)), "minorStep")
    x = props.get("xAxis", {})
    _require(isinstance(x, dict), "xAxis")
    categories = x.get("categories")
    if categories is not None:
        _require(isinstance(categories, list) and len(categories) > 0, "categories")
    count = len(categories) if categories else None
    _require(isinstance(props.get("series", []), list), "series")
    for item in props.get("series", []):
        _require(isinstance(item, dict), "series entry")
        values = item.get("values")
        _require(isinstance(values, list) and values, "series.values")
        if count is None:
            count = len(values)
        _require(len(values) == count, "series length differs from category count")
        _require(all(v is None or _numeric(v) for v in values), "series.values")


def _geometry(props):
    preset = props.get("preset", "triangle")
    _require(preset in ("triangle", "angle", "circle", "reflection"), "preset")
    points = props.get("points")
    if points is None:
        return
    _require(isinstance(points, list) and len(points) >= (2 if preset == "circle" else 3), "points")
    coords = []
    for p in points:
        _require(isinstance(p, dict) and all(_numeric(p.get(k)) for k in ("x", "y")), "point")
        coords.append((p["x"], p["y"]))
    _require(len(set(coords)) == len(coords), "duplicate points")
    if preset == "triangle":
        (x, y), (a, b), (c, d) = coords[:3]
        _require((a-x)*(d-y) != (b-y)*(c-x), "collinear triangle")


def _voxel(props):
    axes = ("gridCols", "maxLayers", "gridRows")
    for key in axes:
        if key in props:
            _require(type(props[key]) is int and (1 if key == "maxLayers" else 2) <= props[key] <= 6, key)
    groups = [props.get("baseBlocks", [])]
    _require(isinstance(props.get("compareShapes", []), list), "compareShapes")
    for shape in props.get("compareShapes", []):
        _require(isinstance(shape, dict), "compareShapes")
        groups.append(shape.get("blocks"))
    for blocks in groups:
        _require(isinstance(blocks, list), "blocks")
        seen = set()
        for block in blocks:
            _require(isinstance(block, list) and len(block) == 3, "voxel coordinates")
            _require(all(type(n) is int and 0 <= n < props.get(k, 6)
                         for n, k in zip(block, axes)), "voxel outside grid")
            _require(tuple(block) not in seen, "duplicate voxel")
            seen.add(tuple(block))


_SOLID_SHAPES = frozenset({
    "cuboid", "cube", "cylinder", "prism", "pyramid", "cone", "sphere", "slanted_prism",
})


def _solid(props):
    if "initialView" in props:
        _require(props["initialView"] in ("3d", "net"), "solid.initialView")
    _require(isinstance(props.get("solids", []), list), "solids")
    for solid in props.get("solids", []):
        _require(isinstance(solid, dict), "solid")
        if "shape" in solid:
            _require(solid["shape"] in _SOLID_SHAPES, "solid.shape")
        if "baseSides" in solid:
            sides = solid["baseSides"]
            _require(type(sides) is int and 3 <= sides <= 12, "solid.baseSides")
        if "basePolygon" in solid:
            bp = solid["basePolygon"]
            _require(
                isinstance(bp, list) and len(bp) >= 3
                and all(isinstance(p, list) and len(p) >= 2 and _numeric(p[0]) and _numeric(p[1]) for p in bp),
                "solid.basePolygon",
            )
        for idx_key in ("baseAttachIndex", "topAttachIndex", "bottomAttachIndex"):
            if idx_key in solid:
                idx = solid[idx_key]
                _require(type(idx) is int and 0 <= idx <= 11, f"solid.{idx_key}")
        if "lateralWidths" in solid:
            lw = solid["lateralWidths"]
            _require(isinstance(lw, list) and len(lw) >= 3 and all(_numeric(v) and v > 0 for v in lw), "solid.lateralWidths")
        if "netVertexLabels" in solid:
            nl = solid["netVertexLabels"]
            _require(isinstance(nl, list) and all(isinstance(v, str) for v in nl), "solid.netVertexLabels")
        if "rotation" in solid:
            rot = solid["rotation"]
            _require(isinstance(rot, dict) and all(_numeric(rot[k]) for k in ("x", "y", "z") if k in rot), "solid.rotation")
        if "vertexLabels" in solid:
            labels = solid["vertexLabels"]
            _require(
                isinstance(labels, list) and all(isinstance(v, str) and v.strip() for v in labels),
                "solid.vertexLabels",
            )
        dims = solid.get("dimensions", {})
        _require(isinstance(dims, dict), "dimensions")
        sides = [dims[k] for k in ("w", "d", "h") if k in dims]
        _require(all(_numeric(n) and n > 0 for n in sides), "positive dimensions")
        if solid.get("shape") == "cube":
            _require(len(set(sides)) <= 1, "cube edge lengths must match")


def _protractor(props):
    tool = props.get("protractor", {})
    _require(isinstance(tool, dict), "protractor")
    if "radius" in tool:
        _require(_numeric(tool["radius"]) and tool["radius"] > 0, "protractor.radius")
    line = props.get("baseLine", {})
    _require(isinstance(line, dict), "baseLine")
    keys = ("x1", "y1", "x2", "y2")
    _require(all(_numeric(line[k]) for k in keys if k in line), "baseLine coordinates")
    if all(k in line for k in keys):
        _require((line["x1"], line["y1"]) != (line["x2"], line["y2"]), "baseLine length")


CHECKS = {"graph_2d": _graph, "geometry_2d": _geometry, "voxel_3d": _voxel,
          "solid_3d": _solid, "protractor_2d": _protractor}


def validate_widget(widget):
    _require(isinstance(widget, dict) and isinstance(widget.get("kind"), str), "kind")
    check = CHECKS.get(widget["kind"])
    _require(check is not None, "unknown kind")
    props = widget.get("props", {})
    _require(isinstance(props, dict), "props")
    check(props)


def renderer_widgets(renderer):
    for element in _collect_renderer_elements(renderer):
        if element.get("type") == "interactive_widget":
            try:
                validate_widget(element.get("widget"))
            except Violation as exc:
                raise Violation(f"{element.get('id')}: {exc}") from exc

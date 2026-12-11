"""Build merge candidates for independent layout edits without approving them."""

from .editor_core import compile_layout_patches, validate
from .repository import encode

_VISUAL_FIELDS = {
    "x", "y", "width", "height", "font_size", "font_family", "font_weight", "font_style",
    "color", "fill", "stroke", "stroke_width", "align", "text_align", "border_color",
    "border_width", "opacity", "rx", "ry", "padding", "background", "line_height",
}


class StudioMergeConflict(ValueError):
    def __init__(self, conflicts):
        super().__init__("The revisions need manual conflict resolution.")
        self.conflicts = conflicts


def _slots(layout):
    slots = {}
    for slot in layout["slots"]:
        identity = slot["id"]
        if identity in slots:
            raise StudioMergeConflict([{"target": identity, "reason": "duplicate_slot"}])
        slots[identity] = slot
    return slots


def merge_layout_revision(base, authored, current):
    """Replay only compatible visual field changes onto a newer approved revision."""
    unmergeable = (base.keys() | authored.keys()) - {"layout", "renderer", "svg"}
    if any(encode(base.get(key)) != encode(authored.get(key)) for key in unmergeable):
        raise StudioMergeConflict([{"target": "content", "reason": "nonvisual_change"}])
    base_layout, changed_layout, current_layout = (item["layout"] for item in (base, authored, current))
    if any(
        encode(base_layout.get(key)) != encode(changed_layout.get(key))
        for key in (base_layout.keys() | changed_layout.keys()) - {"slots"}
    ):
        raise StudioMergeConflict([{"target": "layout", "reason": "layout_structure"}])

    original, changed, latest = map(_slots, (base_layout, changed_layout, current_layout))
    if list(original) != list(changed):
        raise StudioMergeConflict([{"target": "slots", "reason": "slot_order_or_membership"}])
    patches = []
    conflicts = []
    base_patches = []
    for identity, before in original.items():
        after = changed[identity]
        if encode(before) == encode(after):
            continue
        if identity not in latest:
            conflicts.append({"target": identity, "reason": "deleted_slot"})
            continue
        theirs = latest[identity]
        if any(
            encode(before.get(key)) != encode(after.get(key)) or encode(before.get(key)) != encode(theirs.get(key))
            for key in (before.keys() | after.keys() | theirs.keys()) - {"content"}
        ):
            conflicts.append({"target": identity, "reason": "slot_structure"})
            continue
        patch, expected = {}, {}
        a, b, c = (slot["content"] for slot in (before, after, theirs))
        for field in sorted(a.keys() | b.keys()):
            if field in a and field in b and encode(a[field]) == encode(b[field]):
                continue
            if field not in _VISUAL_FIELDS or field not in b:
                conflicts.append({"target": identity, "field": field, "reason": "manual_field"})
                continue
            expected[field] = b[field]
            if field in c and encode(c[field]) == encode(b[field]):
                continue
            unchanged = (field in a and field in c and encode(a[field]) == encode(c[field]))
            if unchanged or field not in a and field not in c:
                patch[field] = b[field]
            else:
                conflicts.append({"target": identity, "field": field, "reason": "both_edited"})
        if expected:
            base_patches.append({"op": "update", "target": identity, "value": expected})
        if patch:
            patches.append({"op": "update", "target": identity, "value": patch})
    if conflicts:
        raise StudioMergeConflict(conflicts)

    expected_artifacts, _ = compile_layout_patches(base, base_patches)
    if encode(expected_artifacts["renderer"]) != encode(authored["renderer"]):
        raise StudioMergeConflict([{"target": "renderer", "reason": "renderer_not_derived_from_layout"}])
    merged, _ = compile_layout_patches(current, patches)
    validate(merged)
    return merged

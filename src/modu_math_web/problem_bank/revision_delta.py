"""Deterministic JSON deltas, with component lists addressed by stable IDs."""

from .repository import encode


def _indexed_components(items):
    indexed = {}
    for item in items:
        if not isinstance(item, dict):
            return None
        key = item.get("id")
        if not isinstance(key, str) or not key or key in indexed:
            return None
        indexed[key] = item
    return indexed


def make_delta(before, after):
    if isinstance(before, dict) and isinstance(after, dict):
        return _mapping_delta(before, after)
    if isinstance(before, list) and isinstance(after, list):
        old = _indexed_components(before)
        new = _indexed_components(after)
        if old is not None and new is not None:
            patch = _mapping_delta(old, new) or {}
            if list(old) != list(new):
                patch["order"] = list(new)
            return {"components": patch} if patch else None
    return None if encode(before) == encode(after) else {"value": after}


def _mapping_delta(before, after):
    changed = {}
    for key, value in after.items():
        patch = make_delta(before[key], value) if key in before else {"value": value}
        if patch is not None:
            changed[key] = patch
    removed = sorted(before.keys() - after.keys())
    return {"fields": changed, "remove": removed} if changed or removed else None


def apply_delta(before, patch):
    if "value" in patch:
        return patch["value"]
    if "components" in patch:
        components = patch["components"]
        indexed = _indexed_components(before)
        if indexed is None:
            raise ValueError("Delta requires unique component IDs")
        changed = _apply_fields(indexed, components)
        order = components.get("order", list(indexed))
        if len(order) != len(changed) or set(order) != changed.keys():
            raise ValueError("Delta has an invalid component order")
        return [changed[key] for key in order]
    return _apply_fields(before, patch)


def _apply_fields(before, patch):
    result = dict(before)
    for key in patch.get("remove", []):
        del result[key]
    for key, change in patch.get("fields", {}).items():
        result[key] = apply_delta(result.get(key), change)
    return result

"""Persist explicit review decisions in the DSL, independently of layout inference."""
from copy import deepcopy

import libcst as cst
from modu_math.dsl import BlankSlot, ChoiceSlot

from .dsl_patch import (
    TutorRendererFlowUpdater,
    _arg_value_to_cst,
    _call_name,
    _keyword_arg,
)
from .problems import resolve_problem_paths


class AnswerSlotKeyUpdater(cst.CSTTransformer):
    """Keep explicit DSL answer slots aligned with the editor review contract."""

    def __init__(self, review):
        self.blank_keys, self.choice_keys = _review_slot_answer_keys(review)
        self.updated_slots = set()

    def leave_Call(self, original_node, updated_node):
        slot_type = _call_name(original_node)
        if slot_type not in {"BlankSlot", "ChoiceSlot"}:
            return updated_node
        id_arg = _keyword_arg(original_node, "id")
        if id_arg is None or not isinstance(id_arg.value, cst.SimpleString):
            return updated_node
        try:
            slot_id = id_arg.value.evaluated_value
        except Exception:
            return updated_node
        answer_key = (
            self.blank_keys.get(slot_id)
            if slot_type == "BlankSlot"
            else self.choice_keys.get(slot_id)
        )
        if answer_key is None:
            return updated_node

        args = list(updated_node.args)
        replacement = cst.Arg(
            keyword=cst.Name("answer_key"), value=_arg_value_to_cst(answer_key)
        )
        for index, arg in enumerate(args):
            if arg.keyword and arg.keyword.value == "answer_key":
                args[index] = replacement
                break
        else:
            args.append(replacement)
        self.updated_slots.add(slot_id)
        return updated_node.with_changes(args=tuple(args))


def _review_slot_answer_keys(review):
    blank_keys = {}
    choice_candidates = {}
    if review["mode"] not in {"choice", "canvas_select", "grouped_choice"}:
        for answer in review["answers"]:
            ref = answer.get("ref", "")
            if ref.startswith("slot."):
                blank_keys[ref] = answer["value"]
    elif review["mode"] in {"choice", "canvas_select"}:
        for choice in review["choices"]:
            for ref in choice.get("sourceRefs", []):
                if ref.startswith("slot."):
                    choice_candidates.setdefault(ref, []).append(choice)
        # A real ChoiceSlot is referenced by all of its choices. A single
        # reference normally points at a visual TextSlot and must not be edited.
        choice_keys = {
            ref: tuple(item["text"] for item in choices if item["correct"])
            for ref, choices in choice_candidates.items()
            if len(choices) >= 2 and any(item["correct"] for item in choices)
        }
        return blank_keys, choice_keys
    else:
        choice_keys = {}
        for group in review.get("groups", []):
            selected = group["choices"][group["correct_index"]]
            for ref in group.get("source_refs", []):
                if ref.startswith("slot."):
                    choice_keys[ref] = (selected,)
        return blank_keys, choice_keys
    return blank_keys, {}


def normalize_review(value):
    if not isinstance(value, dict):
        raise ValueError("검수 설정이 올바르지 않습니다.")
    mode = value.get("mode")
    status = value.get("status", "pending")
    show_canvas = value.get("show_canvas", True)
    if mode not in {"panel_input", "choice", "canvas_select", "ox", "canvas_slots", "grouped_choice"}:
        raise ValueError("응답 방식을 선택하세요.")
    if status not in {"pending", "needs_changes", "verified"}:
        raise ValueError("검수 상태가 올바르지 않습니다.")
    if type(show_canvas) is not bool:
        raise ValueError("Flutter 캔버스 표시 설정이 올바르지 않습니다.")
    if mode in {"canvas_slots", "canvas_select"} and not show_canvas:
        raise ValueError("캔버스 입력·선택 방식에서는 Flutter 캔버스를 숨길 수 없습니다.")
    note = value.get("note", "")
    answers = value.get("answers", [])
    choices = value.get("choices", [])
    if not isinstance(note, str) or len(note) > 10000:
        raise ValueError("검수 메모는 10000자 이내로 입력하세요.")
    if not isinstance(answers, list) or len(answers) > 100 or any(
        not isinstance(a, dict) or not isinstance(a.get("value"), str)
        or not a["value"].strip() or not isinstance(a.get("ref", ""), str)
        or not isinstance(a.get("unit", ""), str) or len(a.get("unit", "")) > 100
        or not isinstance(a.get("label", ""), str) or len(a.get("label", "")) > 300
        for a in answers
    ):
        raise ValueError("각 입력 항목의 정답을 입력하세요.")
    if not isinstance(choices, list) or len(choices) > 100:
        raise ValueError("선택지 형식이 올바르지 않습니다.")
    ids = set()
    cleaned = []
    for choice in choices:
        if not isinstance(choice, dict) or any(not isinstance(choice.get(k), str) or not choice[k].strip() for k in ("id", "text")):
            raise ValueError("선택지 내용과 ID가 필요합니다.")
        if choice["id"] in ids or type(choice.get("correct")) is not bool:
            raise ValueError("선택지 ID와 정답 표시를 확인하세요.")
        if not isinstance(choice.get("label", ""), str):
            raise ValueError("선택지 번호가 올바르지 않습니다.")
        refs = choice.get("sourceRefs", [])
        if not isinstance(refs, list) or any(not isinstance(ref, str) for ref in refs):
            raise ValueError("선택지 연결이 올바르지 않습니다.")
        ids.add(choice["id"])
        cleaned.append({k: choice[k] for k in ("id", "text", "correct")} | {"label": choice.get("label", ""), "sourceRefs": refs})
    if status == "verified" and mode in {"choice", "canvas_select"} and (len(cleaned) < 2 or not any(c["correct"] for c in cleaned)):
        raise ValueError("선택지를 두 개 이상 작성하고 정답을 선택하세요.")
    if status == "verified" and mode not in {"choice", "canvas_select", "grouped_choice"} and not answers:
        raise ValueError("정답을 하나 이상 입력하세요.")
    if mode == "ox" and any(a["value"] not in {"O", "X"} for a in answers):
        raise ValueError("OX 정답은 O 또는 X로 지정하세요.")
    result = {"mode": mode, "show_canvas": show_canvas, "status": status, "note": note, "answers": answers, "choices": cleaned}
    accept_any_order = value.get("accept_any_order", False)
    if type(accept_any_order) is not bool:
        raise ValueError("정답 입력 순서 설정이 올바르지 않습니다.")
    if accept_any_order:
        if mode not in {"canvas_slots", "panel_input"} or len(answers) < 2:
            raise ValueError("입력 순서 허용은 정답 빈칸이 두 개 이상일 때 설정할 수 있습니다.")
        result["accept_any_order"] = True
    if mode == "grouped_choice":
        from .choice_groups import normalize_choice_groups
        result["groups"] = normalize_choice_groups(value.get("groups"))
        if not result["groups"]:
            raise ValueError("소문항을 하나 이상 작성하세요.")
    panel_layout = value.get("panel_layout")
    if panel_layout is not None:
        if not isinstance(panel_layout, dict):
            raise ValueError("정답 영역 배치 설정이 올바르지 않습니다.")
        cols = panel_layout.get("columns", "auto")
        if cols != "auto" and (type(cols) is not int or cols < 1 or cols > 5):
            raise ValueError("열 배치는 자동 또는 1~5 사이의 정수여야 합니다.")
        if cols != "auto":
            result["panel_layout"] = {"columns": cols}
    panel_blocks = value.get("panel_blocks")
    if panel_blocks is not None:
        if not isinstance(panel_blocks, list) or len(panel_blocks) > 40:
            raise ValueError("정답 영역 블록은 최대 40개까지 추가할 수 있습니다.")
        allowed_block_types = {
            "math_box",
            "text",
            "table",
            "vertical_arithmetic",
            "number_line",
            "fraction_bar",
            "math_flow",
            "number_bond",
            "widget",
        }
        cleaned_blocks = []
        for block in panel_blocks:
            if not isinstance(block, dict):
                raise ValueError("정답 영역 블록 형식이 올바르지 않습니다.")
            b_id = block.get("id")
            b_type = block.get("type")
            if not isinstance(b_id, str) or not b_id.strip() or b_type not in allowed_block_types:
                raise ValueError("정답 영역 블록의 ID 또는 종류가 올바르지 않습니다.")
            cleaned_blocks.append(deepcopy(block))
        if cleaned_blocks:
            result["panel_blocks"] = cleaned_blocks
    return result


def save_answer_review(problem_id, value):
    from modu_math.dsl.variants import read_source, write_source
    review = normalize_review(value)
    paths = resolve_problem_paths(problem_id)
    module = cst.parse_module(read_source(paths.dsl_path))
    module = module.visit(AnswerSlotKeyUpdater(review))
    updater = TutorRendererFlowUpdater(review, variable_name="EDITOR_ANSWER_REVIEW")
    write_source(paths.dsl_path, module.visit(updater).code)
    return review


def review_with_slot_answer_keys(value, problem, *, deleted_slot_ids=()):
    """Overlay explicit BlankSlot/ChoiceSlot keys for review hydration.

    Review saves write these keys at the same time, so this mainly handles a
    human changing an answer_key directly in problem.dsl.py.
    """
    review = deepcopy(normalize_review(value))
    slots = getattr(problem, "slots", ())
    if review["mode"] not in {"choice", "canvas_select", "grouped_choice"}:
        explicit = {
            slot.id: slot.answer_key
            for slot in slots
            if isinstance(slot, BlankSlot)
            and slot.id not in deleted_slot_ids
            and isinstance(slot.answer_key, str)
            and slot.answer_key.strip()
        }
        if explicit:
            by_ref = {answer.get("ref"): answer for answer in review["answers"]}
            if (len(explicit) == 1 and len(review["answers"]) == 1
                    and not review["answers"][0].get("ref", "").startswith("slot.")):
                slot_id, answer_key = next(iter(explicit.items()))
                review["answers"][0] = {**review["answers"][0], "ref": slot_id, "value": answer_key}
                by_ref = {slot_id: review["answers"][0]}
            for slot_id, answer_key in explicit.items():
                if slot_id in by_ref:
                    by_ref[slot_id]["value"] = answer_key
                else:
                    review["answers"].append({"ref": slot_id, "value": answer_key})
    elif review["mode"] in {"choice", "canvas_select"}:
        keys = {
            slot.id: set(slot.answer_key)
            for slot in slots
            if isinstance(slot, ChoiceSlot) and slot.answer_key
        }
        for choice in review["choices"]:
            refs = choice.get("sourceRefs", [])
            matching = [keys[ref] for ref in refs if ref in keys]
            if matching:
                choice["correct"] = any(choice["text"] in values for values in matching)
    else:
        keys = {
            slot.id: tuple(slot.answer_key)
            for slot in slots
            if isinstance(slot, ChoiceSlot) and slot.answer_key
        }
        for group in review.get("groups", []):
            values = [
                value
                for ref in group.get("source_refs", [])
                for value in keys.get(ref, ())
            ]
            indexes = [
                index
                for index, choice in enumerate(group["choices"])
                if choice in values
            ]
            if len(indexes) == 1:
                group["correct_index"] = indexes[0]
    return normalize_review(review)


def _review_after_slot_deletion(review, deleted_slot_ids, submitted_slot_ids):
    if not deleted_slot_ids or review["mode"] not in {"panel_input", "canvas_slots", "ox"}:
        return review

    def was_deleted(answer):
        ref = answer.get("ref", "")
        # A deletion of a parent can leave an explicitly authored child alive.
        return ref not in submitted_slot_ids and (
            ref in deleted_slot_ids
            or any(ref.startswith(f"{slot_id}.") for slot_id in deleted_slot_ids)
        )

    if not any(was_deleted(answer) for answer in review["answers"]):
        return review

    review = dict(review)
    if review["mode"] == "canvas_slots" and submitted_slot_ids:
        review["answers"] = [
            answer for answer in review["answers"] if not was_deleted(answer)
        ]
    else:
        if review["mode"] == "canvas_slots":
            review["mode"] = "panel_input"
        review["answers"] = [
            {key: value for key, value in answer.items() if key != "ref"}
            if was_deleted(answer) else answer
            for answer in review["answers"]
        ]
    if review["mode"] != "canvas_slots" or len(review["answers"]) < 2:
        review.pop("accept_any_order", None)
    return normalize_review(review)


def apply_answer_review(
    semantic, solvable, value, *, deleted_slot_ids=(), submitted_slot_ids=()
):
    review = normalize_review(value)
    review = _review_after_slot_deletion(review, deleted_slot_ids, submitted_slot_ids)
    semantic, solvable = deepcopy((semantic, solvable))
    for artifact in (semantic, solvable):
        if not isinstance(artifact, dict):
            continue
        answer = artifact.setdefault("answer", {})
        answer["presentation"] = {
            "mode": {"ox": "panel_input", "grouped_choice": "choice"}.get(review["mode"], review["mode"]),
            "show_canvas": review["show_canvas"],
            "editor_managed": True,
            **({"panel_layout": deepcopy(review["panel_layout"])} if review.get("panel_layout") else {}),
            **({"panel_blocks": deepcopy(review["panel_blocks"])} if review.get("panel_blocks") else {}),
            "review": deepcopy(review),
        }
        answer.pop("choice_groups", None)
        answer.pop("values", None)
        if review["mode"] == "grouped_choice":
            answer["choice_groups"] = deepcopy(review["groups"])
            answer["choices"] = []
            keys = [{"id": g["id"], "value": g["choices"][g["correct_index"]]} for g in review["groups"]]
        elif review["mode"] in {"choice", "canvas_select"}:
            answer["choices"] = [{"id": c["id"], "label": c["label"], "text": c["text"], "source_refs": c["sourceRefs"]} for c in review["choices"]]
            keys = [{"id": c["id"], "value": c["text"]} for c in review["choices"] if c["correct"]]
            target = answer.get("target")
            if len(keys) > 1:
                answer["target"] = {**(target if isinstance(target, dict) else {}), "type": "multiple_choice_set"}
            elif isinstance(target, dict) and target.get("type") == "multiple_choice_set":
                answer["target"] = {**target, "type": "choice"}
        else:
            answer["choices"] = []
            include_slot_id = review["mode"] == "canvas_slots"
            keys = [
                {
                    "value": a["value"],
                    **({"label": a["label"].strip()} if a.get("label", "").strip() else {}),
                    **({"unit": a["unit"].strip()} if a.get("unit", "").strip() else {}),
                    **(
                        {"slot_id": a["ref"]}
                        if include_slot_id and a.get("ref", "").startswith(("slot.", "konva_"))
                        else {}
                    ),
                }
                for a in review["answers"]
            ]
        answer["answer_key"] = keys
        answer["value"] = keys[0]["value"] if len(keys) == 1 else [k["value"] for k in keys]
        answer["blanks"] = []
    return semantic, solvable

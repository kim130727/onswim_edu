"""Build a Ukrainian preview from trusted local DSL and private Studio translations."""
import argparse
import json
import os
from pathlib import Path
import re
import sqlite3
import tempfile

from modu_math_web.problem_bank.pg_repository import PostgresRepository
from modu_math_web.problem_bank.repository import digest
from modu_math_web.problem_bank.studio_locales import SCHEMA, append_draft, offline_unit, read_draft
from tools.extract_dsl_localization import extract_localization, load_dsl_module

ROOT = Path(__file__).resolve().parents[1]
UK_NAMES = {
    "곱셈": "Множення", "나눗셈": "Ділення", "원": "Коло",
    "분수": "Дроби", "분수와 소수": "Звичайні та десяткові дроби",
    "들이와 무게": "Місткість і маса",
}


def source_unit(editor_id):
    grade = re.search(r"(\d+)학년", editor_id)
    match = re.search(r"/([12])학기_(\d+)단원_([^/]+)/", editor_id)
    if not grade or not match:
        raise ValueError(f"Unknown Korean curriculum path: {editor_id}")
    semester, number, topic = match.groups()
    return {"grade": int(grade[1]), "semester": int(semester), "number": int(number),
            "topic": topic, "label": UK_NAMES[topic]}


def editable(module, catalog):
    extracted = extract_localization(module)
    review = getattr(module, "EDITOR_ANSWER_REVIEW", None)
    if review and review.get("mode") == "grouped_choice":
        for group in review["groups"]:
            extracted[f"review.groups.{group['id']}.label"] = {"source": group["label"]}
    # A legacy blank instruction has an explicit Ukrainian description.
    key = "semantic.metadata.instruction"
    if key in catalog and catalog[key]["source"] == "" and key not in extracted:
        extracted[key] = {"source": ""}
    result = {}
    for key, entry in extracted.items():
        source = entry["source"]
        if source and not re.search("[가-힣]", source):
            continue
        existing = catalog.get(key, {})
        translation = existing.get("translation", "") if existing.get("source") == source else ""
        result[key] = {"source": source, "translation": translation}
    return result


def prepare(master, pid, editor_id, folder):
    root = folder / "examples/problems"
    (folder / "pyproject.toml").touch()
    sources = master.execute(
        """SELECT path, bytes FROM problem_files JOIN source_files USING(path)
           WHERE editor_id=? AND (path LIKE '%.dsl.py' OR path LIKE 'overrides/%')""", (editor_id,)
    )
    dsls = []
    for name, data in sources:
        path = (folder / name).resolve()
        if not path.is_relative_to(folder):
            raise ValueError("Invalid source path")
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_bytes(data)
        if name.endswith(".dsl.py"):
            dsls.append(path)
    dsl, = dsls
    stored = master.execute(
        """SELECT bytes FROM problem_files JOIN source_files USING(path)
           WHERE editor_id=? AND path=?""", (editor_id, f"locales/uk/{pid}.json")
    ).fetchone()
    doc = json.loads(stored[0] if stored else (ROOT / "locales/uk" / f"{pid}.json").read_bytes())
    if (doc["problem_id"], doc["source_language"], doc["target_language"]) != (pid, "ko", "uk"):
        raise ValueError("Incorrect locale identity")
    strings = editable(load_dsl_module(dsl), doc["strings"])
    source_id = dsl.relative_to(root).as_posix()
    unit = offline_unit(source_id) if stored else source_unit(source_id)
    if unit["topic"] in UK_NAMES:
        unit["label"] = UK_NAMES[unit["topic"]]
    return source_id, digest(dsl.read_bytes()), unit, doc, strings


def build(folder, editor_id, source_id, doc, strings):
    from modu_math_web.editor.services.build import compile_problem_artifacts
    from modu_math_web.editor.services.content_store import paths_for

    root = folder / "examples/problems"
    locale = folder / "locales/uk" / (doc["problem_id"] + ".json")
    locale.parent.mkdir(parents=True, exist_ok=True)
    doc["strings"].update(strings)
    locale.write_text(json.dumps(doc, ensure_ascii=False), encoding="utf8")
    ko, uk = [compile_problem_artifacts(paths_for(root, key), include_svg=False)
              for key in (source_id, editor_id)]
    if any(not v["translation"].strip() for v in strings.values()):
        raise ValueError(f"Missing translation for {editor_id}")
    metadata = uk["semantic"]["metadata"]
    visible = [metadata.get(k, "") for k in ("title", "question", "instruction")]
    visible.extend(item.get("text", "") for item in uk["renderer"]["elements"])
    if any(re.search("[가-힣]", str(value)) for value in visible):
        raise ValueError(f"Korean text remains in {editor_id}")
    for section in ("semantic", "solvable"):
        if answer_ids(ko[section]["answer"]) != answer_ids(uk[section]["answer"]):
            raise ValueError(f"Answer mapping changed for {editor_id}")
    return uk


def answer_ids(answer):
    if answer.get("choice_groups") and all("correct_index" in g for g in answer["choice_groups"]):
        return [(group["id"], group["correct_index"]) for group in answer["choice_groups"]]
    if not answer.get("answer_key"):
        return [answer.get("value")]
    result = []
    for value in answer["answer_key"]:
        if isinstance(value, dict) and value.get("id"):
            result.append(value["id"])
        elif isinstance(value, str) and re.match("[①-⑳]", value):
            result.append(value[0])
        else:
            result.append(value)
    return result


def run(master, output, db=None, seed=False):
    if seed:
        db.execute(SCHEMA)
    rows = master.execute("SELECT problem_id, editor_id FROM problems WHERE language='uk' ORDER BY problem_id")
    for pid, editor_id in rows:
        if not re.fullmatch(r"[\w-]+", pid) or editor_id != f"uk/{pid}.dsl.py":
            raise ValueError("Unexpected pilot identity")
        with tempfile.TemporaryDirectory() as temp:
            folder = Path(temp).resolve()
            source_id, sha, unit, doc, strings = prepare(master, pid, editor_id, folder)
            version = None
            if db is not None:
                head, draft = read_draft(db, editor_id, lock=seed)
                if (head["source_id"], head["source_digest"]) != (source_id, sha):
                    raise ValueError(f"Different DSL for {pid}")
                if draft:
                    previous = draft["strings"]
                    if any(k not in strings or v["source"] != strings[k]["source"] for k, v in previous.items()):
                        raise ValueError(f"Translation keys changed for {pid}")
                    strings.update(previous)
                    if previous.keys() == strings.keys():
                        version = draft["id"]
                    elif not seed:
                        raise ValueError(f"Seed new keys for {pid} first")
                elif not seed:
                    raise ValueError(f"No draft for {pid}")
            bundle = build(folder, editor_id, source_id, doc, strings)
            if seed and version is None:
                version = append_draft(db, head, unit, strings, "uk-pilot")
            output.mkdir(parents=True, exist_ok=True)
            (output / f"{pid}.json").write_text(json.dumps({
                "status": "draft", "version": version, "unit": unit,
                "locale": doc, "artifacts": bundle,
            }, ensure_ascii=False, indent=2), encoding="utf8")
            print(pid, len(strings), "strings", version or "local")


def main():
    import django
    os.environ.setdefault("DJANGO_SETTINGS_MODULE", "modu_math_web.settings")
    django.setup()
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--master", type=Path, default=ROOT / "data/problem-bank/master.sqlite")
    parser.add_argument("--output", type=Path, default=ROOT / ".tmp/uk-preview")
    parser.add_argument("--mode", choices=["local", "seed", "fetch"], default="local")
    args = parser.parse_args()
    with sqlite3.connect(args.master.resolve().as_uri() + "?mode=ro", uri=True) as master:
        if args.mode == "local":
            run(master, args.output)
        else:
            repo = PostgresRepository(os.environ["PROBLEM_BANK_DATABASE_URL"])
            with repo.connection(write=args.mode == "seed") as db:
                run(master, args.output, db, args.mode == "seed")


if __name__ == "__main__":
    main()

"""Local Ukrainian drafts from trusted Korean DSL. No writes to the source bank."""
import argparse
from contextlib import closing
from functools import lru_cache
import json
import os
from pathlib import Path
import re
import sqlite3
import time
from urllib.parse import urlencode
from urllib.request import urlopen

from modu_math.dsl.localization import PROTECTED_TOKENS as TOKEN
from modu_math.dsl.problem_store import atomic_write, locale_path, file_lock
from modu_math.dsl.symbol_roles import is_symbol_marker_text
from tools.extract_dsl_localization import load_dsl_module
from tools.studio_uk_catalog import ROOT, editable, answer_ids

WORK = ROOT / ".tmp" / "uk-review"
BANK = ROOT / "data/problem-bank/master.sqlite"
HANGUL = re.compile("[가-힣]")


@lru_cache(maxsize=4096)
def google(text):
    query = urlencode(dict(client="gtx", sl="ko", tl="uk", dt="t", q=text))
    if len(query) > 7000:
        raise ValueError("Sentence too long for Google Translate")
    time.sleep(0.6)
    with urlopen("https://translate.googleapis.com/translate_a/single?" + query, timeout=15) as response:
        result = json.load(response)
    return "".join(part[0] for part in result[0] if part[0])


def translate(source, send, *, mask_numbers=False):
    tokens = []
    def mask(match):
        tokens.append(match[0])
        return f"ZXQ{len(tokens)}XZ"

    result = []
    for line in source.splitlines(keepends=True):
        if not HANGUL.search(line):
            result.append(line)
            continue
        masked = TOKEN.sub(lambda m: m[0] if not mask_numbers and m[0].isdecimal() else mask(m), line.strip())
        translated = send(masked).strip()
        markers = r"ZXQ\d+XZ"
        if (not re.search("[А-Яа-яІіЇїЄєҐґ]", translated) or HANGUL.search(translated)
                or re.findall(markers, translated) != re.findall(markers, masked)):
            raise ValueError(f"Check translation and protected markers: {line!r} -> {translated!r}")
        restored = re.sub(markers, lambda m: tokens[int(m[0][3:-2])-1], translated)
        if TOKEN.findall(restored) != TOKEN.findall(line):
            if not mask_numbers and re.search(r"\d", line):
                result.append(translate(line, send, mask_numbers=True))
                continue
            raise ValueError(f"Changed numbers or symbols in {line!r}")
        result.append(line.replace(line.strip(), restored))
    return "".join(result)


def fill(strings, previous, send):
    merged = dict(previous)
    for key, row in strings.items():
        old = previous.get(key, {})
        if old.get("translation"):
            if old.get("source") != row["source"]:
                raise ValueError(f"Source changed at {key}. Review existing translation.")
            continue
        if row["source"]:
            merged[key] = {"source": row["source"], "translation": translate(row["source"], send)}
    return merged


def sources(files):
    if files:
        for path in sorted((ROOT / "examples/problems/ko").rglob("*.dsl.py")):
            yield path.name.removesuffix(".dsl.py"), path
    else:
        with closing(sqlite3.connect(BANK.as_uri() + "?mode=ro", uri=True)) as db:
            for pid, key in db.execute("SELECT problem_id,editor_id FROM problems WHERE language='ko' ORDER BY problem_id"):
                yield pid, key


def stage(folder, pid, origin):
    if not re.fullmatch(r"[\w-]+", pid):
        raise ValueError("Invalid problem id")
    if origin is None:
        from modu_math_web.editor.offline_transfer import canonical_source, package
        item = package(ROOT / "examples/problems", pid, include_uk=False)
        name = Path("examples/problems") / Path(item["source"]).with_suffix(".dsl.py")
        files = [(name.as_posix(), canonical_source(item["artifacts"]).encode())]
    elif isinstance(origin, Path):
        files = [(origin.relative_to(ROOT).as_posix(), origin.read_bytes())]
    else:
        with closing(sqlite3.connect(BANK.as_uri() + "?mode=ro", uri=True)) as db:
            files = db.execute("""SELECT path,bytes FROM problem_files JOIN source_files USING(path)
                WHERE editor_id=? AND (path LIKE '%.dsl.py' OR path LIKE 'overrides/ko/%'
                OR path LIKE '%.editor_overrides.json')""", (origin,)).fetchall()
    dsls = []
    for name, data in files:
        path = (folder / name).resolve()
        if not any(path.is_relative_to(folder / prefix) for prefix in ("examples/problems/ko", "overrides/ko")):
            raise ValueError("Unexpected problem path")
        if path.exists() and path.read_bytes() != data:
            raise ValueError("Local copy differs. Review draft before refreshing.")
        if not path.exists():
            atomic_write(path, data)
        if name.endswith(".dsl.py"):
            dsls.append(path)
    dsl, = dsls
    if dsl.name != pid + ".dsl.py":
        raise ValueError("Problem identity mismatch")
    return dsl


def draft(folder, pid, origin, send):
    root = folder / "examples/problems"
    dsl = stage(folder, pid, origin)
    target = locale_path(dsl, "uk")
    seed = locale_path(ROOT / dsl.relative_to(folder), "uk")
    before = target.read_bytes() if target.exists() else None
    identity = dict(version=1, problem_id=pid, source_language="ko", target_language="uk")
    doc = dict(identity, strings={})
    if before is not None or seed.exists():
        doc = json.loads(before if before is not None else seed.read_bytes())
        if any(doc.get(k) != v for k,v in identity.items()):
            raise ValueError("Invalid catalog identity")
    rows = editable(load_dsl_module(dsl), doc["strings"])
    if not rows:
        raise ValueError("No translatable Korean text")
    doc["strings"] = fill(rows, doc["strings"], send)
    relative = dsl.relative_to(root / "ko").as_posix()
    with file_lock(target):
        if (target.read_bytes() if target.exists() else None) != before:
            raise ValueError("Concurrent translation edit")
        if before is not None and json.loads(before) == doc:
            verify(root, relative, pid)
            return "uk/" + relative
        content = json.dumps(doc, ensure_ascii=False, indent=2).encode()
        atomic_write(target, content)
        try:
            verify(root, relative, pid)
        except Exception:
            if target.read_bytes() == content:
                if before is None:
                    target.unlink()
                else:
                    atomic_write(target, before)
            raise
    return "uk/" + relative


def verify(root, relative, pid):
    from modu_math_web.editor.services.build import compile_problem_artifacts
    from modu_math_web.editor.services.content_store import paths_for

    ko, uk = [compile_problem_artifacts(paths_for(root, lang + "/" + relative), include_svg=False)
              for lang in ("ko", "uk")]
    for section in ("semantic", "solvable"):
        if not ko[section] and not uk[section]:
            print(pid, "no", section, "- visual review only")
            continue
        if answer_ids(ko[section]["answer"]) != answer_ids(uk[section]["answer"]):
            raise ValueError("Answer changed")
    visible = [uk["semantic"]["metadata"].get(k) for k in ("title","instruction","question")]
    visible.extend(item.get("text") for item in uk["renderer"]["elements"])
    if any(HANGUL.search(str(value)) and not is_symbol_marker_text(str(value)) for value in visible):
        raise ValueError("Korean text remains in preview")


def setup(folder):
    import django
    folder.mkdir(parents=True, exist_ok=True)
    (folder / "pyproject.toml").touch()
    os.environ.update(MODU_LOCAL_OFFLINE="1", STORAGE_BACKEND="local", DJANGO_DEBUG="1",
                      MODU_PROBLEM_BANK_WEB_EDITOR="0", MODU_PROBLEMS_ROOT=str(folder / "examples/problems"),
                      DATABASE_URL="sqlite:///" + (ROOT / "db.sqlite3").as_posix(),
                      DJANGO_SETTINGS_MODULE="modu_math_web.settings")
    for key in ("PROBLEM_BANK_DATABASE_URL","REVIEW_DATABASE_URL","MODU_STUDIO_POSTGRES_URL",
                "MODU_PROBLEM_BANK_DB","MODU_STUDIO_DB"):
        os.environ.pop(key, None)
    django.setup()


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    inputs = parser.add_mutually_exclusive_group()
    inputs.add_argument("--files", action="store_true", help="Use examples/problems/ko instead of master.sqlite")
    inputs.add_argument("--offline", action="store_true", help="Translate saved offline MCP drafts")
    parser.add_argument("--id", action="append")
    parser.add_argument("--limit", type=int, default=3)
    mode = parser.add_mutually_exclusive_group()
    mode.add_argument("--google", action="store_true", help="Send missing Korean sentences to Google Translate")
    mode.add_argument("--pilot", action="store_true", help="Load existing translations without network calls")
    parser.add_argument("--serve", action="store_true")
    args = parser.parse_args()
    setup(WORK)
    errors = 0
    if args.google or args.pilot or not args.serve:
        if args.offline:
            items = {p.name: None for p in sorted((ROOT / "examples/problems/drafts/offline").glob("*"))
                     if p.is_dir() and re.fullmatch(r"[\w-]+", p.name)}
        else:
            items = dict(sources(args.files))
        known = {p.stem for folder in (ROOT, WORK) for p in (folder / "locales/uk").rglob("*.json")}
        failed = WORK / "failed"
        pending = [pid for pid in items if pid not in known and not (failed / (pid + ".txt")).exists()]
        selected = args.id or pending[:max(0, args.limit)]
        if args.pilot:
            selected = [p.stem for p in (ROOT / "locales/uk").glob("*.json") if p.stem in items]
        print(len(items), "sources,", len(pending), "pending")
        def offline(text):
            raise ValueError("Missing pilot translation")
        for pid in selected:
            if pid not in items or not re.fullmatch(r"[\w-]+", pid):
                parser.error(f"Unknown problem {pid}")
            if not args.google and not args.pilot:
                print(pid)
                continue
            report = failed / (pid + ".txt")
            try:
                print("needs_review", draft(WORK, pid, items[pid], offline if args.pilot else google), flush=True)
                report.unlink(missing_ok=True)
            except OSError as exc:
                print("Stopped:", exc)
                errors += 1
                break
            except Exception as exc:
                atomic_write(report, str(exc).encode())
                print(pid, "failed:", exc)
                errors += 1
    if args.serve:
        from tools.uk_review import serve
        serve(WORK)
    return int(bool(errors))


if __name__ == "__main__":
    raise SystemExit(main())

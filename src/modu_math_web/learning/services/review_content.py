"""Identity of the content the Cloudflare reviewer actually receives."""

import hashlib
import json
import re


BUILD_ID_PATTERN = re.compile(r"[a-zA-Z0-9][a-zA-Z0-9_-]{0,99}")


def review_content_version(content, answer):
    rendered = {
        key: content.get(key)
        for key in (
            "problem_id", "language", "problem_type", "prompt", "presentation", "choices",
            "renderer_data", "layout_data", "input_schema", "owner_name", "source_credit", "rights_note",
        )
    }
    return hashlib.sha256(
        json.dumps([rendered, answer], ensure_ascii=False, sort_keys=True, separators=(",", ":")).encode()
    ).hexdigest()

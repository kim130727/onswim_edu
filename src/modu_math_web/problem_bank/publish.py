"""Request publication after a successful editor save."""

import json
import logging
import os
from http.client import HTTPException
from urllib.request import Request, urlopen

logger = logging.getLogger(__name__)


def request_publication():
    token = os.environ.get("PROBLEM_BANK_PUBLISH_TOKEN")
    if not token:
        return

    request = Request(
        "https://api.github.com/repos/kim130727/onswim_edu/actions/workflows/"
        "publish-problem-bank.yml/dispatches",
        data=json.dumps({"ref": "main", "inputs": {"editor_save": True}}).encode(),
        headers={
            "Accept": "application/vnd.github+json",
            "Authorization": f"Bearer {token}",
            "Content-Type": "application/json",
            "X-GitHub-Api-Version": "2022-11-28",
        },
    )
    try:
        with urlopen(request, timeout=3):
            pass
    except (OSError, HTTPException) as exc:
        logger.warning(
            "Problem bank publication dispatch failed: %s",
            getattr(exc, "code", type(exc).__name__),
        )

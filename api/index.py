import os
import sys
from urllib.parse import urlsplit


PROJECT_ROOT = os.path.dirname(os.path.dirname(__file__))
if PROJECT_ROOT not in sys.path:
    sys.path.insert(0, PROJECT_ROOT)

from app import app as flask_app


FUNCTION_PREFIX = "/api/index"


def _strip_function_prefix(path: str) -> str:
    if path == FUNCTION_PREFIX:
        return "/"
    if path.startswith(f"{FUNCTION_PREFIX}/"):
        return path[len(FUNCTION_PREFIX):] or "/"
    if not path.startswith("/"):
        return f"/{path}"
    return path or "/"


def _uri_path(value: str) -> str:
    if not value:
        return ""
    parsed = urlsplit(value)
    return parsed.path if parsed.scheme or parsed.netloc else value.split("?", 1)[0]


def _public_path(environ: dict) -> str:
    path = str(environ.get("PATH_INFO") or "")

    # Vercel rewrites and proxies may expose either the original public URI or
    # the internal function URI. Prefer explicit original-URI headers, but
    # accept the WSGI/request URI candidates as fallbacks.
    explicit_headers = (
        "HTTP_X_ORIGINAL_URI",
        "HTTP_X_FORWARDED_URI",
        "HTTP_X_MATCHED_PATH",
    )
    for header in explicit_headers:
        candidate = _uri_path(str(environ.get(header) or "").strip())
        if candidate:
            return _strip_function_prefix(candidate)

    request_uri = next(
        (
            str(environ.get(name) or "")
            for name in (
                "HTTP_X_REWRITE_URL",
                "RAW_URI",
                "REQUEST_URI",
            )
            if environ.get(name)
        ),
        "",
    )
    candidate = _uri_path(request_uri)
    if candidate:
        return _strip_function_prefix(candidate)

    return _strip_function_prefix(path)


def app(environ, start_response):
    original_path = str(environ.get("PATH_INFO") or "")
    script_name = str(environ.get("SCRIPT_NAME") or "")
    public_path = _public_path(environ)

    environ["SCRIPT_NAME"] = ""
    environ["PATH_INFO"] = public_path
    if environ.get("REQUEST_URI"):
        environ["REQUEST_URI"] = public_path
    if os.environ.get("VERCEL") and os.environ.get("VERCEL_PATH_DEBUG") == "1":
        print(
            "Vercel WSGI path:",
            {
                "original_path": original_path,
                "script_name": script_name,
                "public_path": public_path,
            },
            flush=True,
        )
    return flask_app(environ, start_response)


__all__ = ["app"]

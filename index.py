import os
import sys
from urllib.parse import urlsplit


PROJECT_ROOT = os.path.dirname(os.path.dirname(__file__))
if PROJECT_ROOT not in sys.path:
    sys.path.insert(0, PROJECT_ROOT)

from app import app as flask_app


def app(environ, start_response):
    path = str(environ.get("PATH_INFO") or "")
    script_name = str(environ.get("SCRIPT_NAME") or "")
    original_path = path
    request_uri = next(
        (
            str(environ.get(name) or "")
            for name in (
                "HTTP_X_ORIGINAL_URI",
                "HTTP_X_FORWARDED_URI",
                "HTTP_X_REWRITE_URL",
                "RAW_URI",
                "REQUEST_URI",
            )
            if environ.get(name)
        ),
        "",
    )
    uri_path = urlsplit(request_uri).path if request_uri else ""

    if uri_path and not uri_path.startswith("/api/index"):
        public_path = uri_path
    elif path in ("/api", "/api/", "/api/index", "/api/index/"):
        public_path = "/"
    elif path.startswith("/api/index/"):
        public_path = path[len("/api/index"):] or "/"
    elif script_name.startswith("/api/index"):
        public_path = path or "/"
    else:
        public_path = path or "/"

    if not public_path.startswith("/"):
        public_path = f"/{public_path}"

    environ["SCRIPT_NAME"] = ""
    environ["PATH_INFO"] = public_path
    if os.environ.get("VERCEL") and os.environ.get("VERCEL_PATH_DEBUG") == "1":
        print(
            "Vercel WSGI path:",
            {
                "original_path": original_path,
                "script_name": script_name,
                "request_uri": request_uri,
                "public_path": public_path,
            },
            flush=True,
        )
    return flask_app(environ, start_response)


__all__ = ["app"]

import os
import sys


PROJECT_ROOT = os.path.dirname(os.path.dirname(__file__))
if PROJECT_ROOT not in sys.path:
    sys.path.insert(0, PROJECT_ROOT)

from app import app as flask_app


def app(environ, start_response):
    path = environ.get("PATH_INFO", "")
    function_prefix = "/api/index"

    if path == function_prefix:
        public_path = "/"
    elif path.startswith(function_prefix + "/"):
        public_path = path[len(function_prefix):] or "/"
    else:
        public_path = path or "/"

    environ["SCRIPT_NAME"] = ""
    environ["PATH_INFO"] = public_path
    return flask_app(environ, start_response)


__all__ = ["app"]

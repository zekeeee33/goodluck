import importlib
import unittest


class VercelAdapterTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.adapter = importlib.import_module("api.index")

    def invoke(self, environ):
        captured = {}

        def flask_app(fake_environ, start_response):
            captured["path"] = fake_environ["PATH_INFO"]
            captured["script_name"] = fake_environ["SCRIPT_NAME"]
            start_response("200 OK", [("Content-Type", "text/plain")])
            return [b""]

        original = self.adapter.flask_app
        self.adapter.flask_app = flask_app
        try:
            result = self.adapter.app(environ, lambda *_args, **_kwargs: None)
            list(result)
        finally:
            self.adapter.flask_app = original
        return captured

    def test_internal_root_path_is_mapped_to_root(self):
        captured = self.invoke({"PATH_INFO": "/api/index", "SCRIPT_NAME": ""})
        self.assertEqual(captured["path"], "/")
        self.assertEqual(captured["script_name"], "")

    def test_internal_favicon_path_is_mapped_publicly(self):
        captured = self.invoke({"PATH_INFO": "/api/index/favicon.ico", "SCRIPT_NAME": ""})
        self.assertEqual(captured["path"], "/favicon.ico")

    def test_original_uri_takes_precedence(self):
        captured = self.invoke({
            "PATH_INFO": "/api/index/favicon.ico",
            "SCRIPT_NAME": "",
            "HTTP_X_ORIGINAL_URI": "/favicon.ico",
        })
        self.assertEqual(captured["path"], "/favicon.ico")

    def test_request_uri_is_mapped_when_it_is_internal(self):
        captured = self.invoke({
            "PATH_INFO": "/",
            "SCRIPT_NAME": "",
            "REQUEST_URI": "/api/index/static/app.js",
        })
        self.assertEqual(captured["path"], "/static/app.js")


if __name__ == "__main__":
    unittest.main()

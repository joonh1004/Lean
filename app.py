from pathlib import Path

from flask import Flask, send_from_directory

from lean_local import local_tools

ROOT = Path(__file__).resolve().parent
BUILD = ROOT / "dist-flask"


def create_app():
    app = Flask(__name__, static_folder=None)
    app.register_blueprint(local_tools)

    @app.get("/")
    def index():
        if not (BUILD / "index.html").is_file():
            return "Lean 빌드가 필요합니다. npm.cmd run build:flask를 실행하세요.", 503
        return send_from_directory(BUILD, "index.html")

    @app.get("/assets/<path:filename>")
    def asset(filename):
        return send_from_directory(BUILD / "assets", filename)

    return app


app = create_app()

if __name__ == "__main__":
    if not (BUILD / "index.html").is_file():
        raise SystemExit("Lean 빌드가 필요합니다. npm.cmd run build:flask를 실행하세요.")
    app.run(host="127.0.0.1", port=5173)

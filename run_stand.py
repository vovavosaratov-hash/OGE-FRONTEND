"""Launch the local OGE stand. Python 3.11+; the release archive includes dist/."""

import argparse
import os
from pathlib import Path
import secrets
import shutil
import subprocess
import sys
import time
import urllib.request
import venv
import webbrowser
from threading import Thread

ROOT = Path(__file__).resolve().parent
SERVER = ROOT / "server"
STATE = ROOT / ".stand"


def run(command, cwd, env=None):
    subprocess.run(command, cwd=cwd, env=env, check=True)


def open_when_ready(url):
    for _ in range(60):
        try:
            with urllib.request.urlopen(
                url + "/api/v1/health/live", timeout=1
            ) as response:
                if response.status == 200:
                    webbrowser.open(url)
                    return
        except OSError:
            time.sleep(0.5)


def main():
    args = argparse.ArgumentParser()
    args.add_argument("--no-browser", action="store_true")
    args.add_argument("--port", type=int, default=8000)
    args = args.parse_args()
    if sys.version_info < (3, 11):
        sys.exit("Install Python 3.11 or 3.12.")
    if not (ROOT / "dist/index.html").exists():
        npm = shutil.which("npm")
        if not npm:
            sys.exit("Install Node.js 22 and npm to build the frontend.")
        run([npm, "ci"], ROOT)
        run([npm, "run", "build"], ROOT)
    STATE.mkdir(exist_ok=True)
    target = STATE / "venv"
    python = target / ("Scripts/python.exe" if os.name == "nt" else "bin/python")
    if not python.exists():
        venv.create(target, with_pip=True)
    requirements = (SERVER / "requirements.txt").read_bytes()
    stamp = STATE / "installed.txt"
    if not stamp.exists() or stamp.read_bytes() != requirements:
        run([python, "-m", "pip", "install", "-r", "requirements.txt"], SERVER)
        stamp.write_bytes(requirements)
    key = STATE / "secret"
    if not key.exists():
        with key.open("x") as f:
            f.write(secrets.token_urlsafe(48))
        key.chmod(0o600)
    env = dict(
        os.environ,
        DATABASE_URL="sqlite+aiosqlite:///" + (STATE / "exam.db").as_posix(),
        JWT_SECRET=key.read_text(),
        PYTHONUTF8="1",
    )
    run([python, "-m", "alembic", "upgrade", "head"], SERVER, env)
    run([python, "prepare.py"], SERVER, env)
    url = f"http://127.0.0.1:{args.port}"
    print(f"OGE: {url}", flush=True)
    if not args.no_browser:
        Thread(target=open_when_ready, args=(url,), daemon=True).start()
    run(
        [
            python,
            "-m",
            "uvicorn",
            "stand:app",
            "--host",
            "127.0.0.1",
            "--port",
            str(args.port),
        ],
        SERVER,
        env,
    )


if __name__ == "__main__":
    main()

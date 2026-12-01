"""Run against an isolated, newly seeded SQLite database. Requires Playwright Chromium."""

import os
from pathlib import Path
import socket
import subprocess
import sys
import tempfile
import time
import urllib.request
from check_operations import check as check_operations
from playwright.sync_api import sync_playwright, expect

ROOT = Path(__file__).resolve().parents[1]
SERVER = ROOT / "server"


def check(url):
    with sync_playwright() as playwright:
        browser = playwright.chromium.launch(
            executable_path=os.getenv("CHROMIUM_EXECUTABLE") or None,
            args=["--no-sandbox"],
        )
        context = browser.new_context()
        page = context.new_page()
        errors = []
        page.on("pageerror", lambda error: errors.append(str(error)))
        page.on("dialog", lambda dialog: dialog.accept())

        def button(name):
            return page.get_by_role("button", name=name, exact=True)

        def enter(role):
            page.goto(url)
            page.get_by_label("Логин", exact=True).fill(role)
            page.get_by_label("Пароль", exact=True).fill("Demo-only-ChangeMe-123!")
            button("Войти").click()
            expect(button("Выйти")).to_be_visible()

        def leave():
            button("Выйти").click()
            expect(page.get_by_text("Вход в кабинет")).to_be_visible()

        def card(name):
            return page.locator("article").filter(has_text=name)

        enter("student")
        expect(card("Математика")).to_contain_text("25 заданий")
        expect(card("Физика")).to_contain_text("22 заданий")
        card("Физика").get_by_role("button").click()
        page.get_by_label("Код аудитории").fill("000000")
        button("Подтвердить начало").click()
        expect(page.get_by_role("alert")).to_contain_text("Код аудитории неверен")
        page.get_by_label("Код аудитории").fill("410101")
        button("Подтвердить начало").click()
        expect(page.get_by_label("Ваш ответ")).to_be_enabled()
        expect(page.locator(".material img").first).to_be_visible()
        context.set_offline(True)
        page.get_by_label("Ваш ответ").fill("532")
        expect(page.get_by_role("status")).to_contain_text("Ожидают отправки")
        context.set_offline(False)
        expect(page.get_by_role("status")).to_contain_text(
            "Все изменения сохранены", timeout=12000
        )
        page.reload()
        card("Физика").get_by_role("button").click()
        expect(page.get_by_label("Ваш ответ")).to_have_value("532")
        button("Завершить экзамен").click()
        button("Подтвердить сдачу").click()
        expect(card("Физика")).to_contain_text("Открыть результат")
        card("Физика").get_by_role("button").click()
        expect(page.get_by_role("status")).to_contain_text("Работа принята")
        leave()
        for who in ("expert1", "expert2"):
            enter(who)
            for _ in range(6):
                button("Открыть проверку").first.click()
                page.locator("select").select_option("1")
                button("Завершить проверку").click()
                expect(page.get_by_text("Очередь работ")).to_be_visible()
            leave()
        enter("admin")
        button("Опубликовать").first.click()
        button("Подтвердить публикацию").click()
        expect(page.get_by_text("Нет работ, ожидающих публикации.")).to_be_visible()
        leave()
        enter("student")
        card("Физика").get_by_role("button").click()
        expect(page.get_by_role("heading", name="Результат экзамена")).to_be_visible()
        expect(page.locator(".paper")).to_contain_text("7 из 28")
        page.get_by_text("Баллы по заданиям").click()
        expect(page.get_by_text("Задание 22 · 1 / 2", exact=True)).to_be_visible()
        leave()
        enter("organizer")
        expect(
            page.get_by_role("heading", name="Аудитория", exact=True)
        ).to_be_visible()
        expect(page.get_by_text("Физика · student")).to_be_visible()
        leave()
        enter("auditor")
        expect(page.get_by_text("RESULT_PUBLISHED", exact=True)).to_be_visible()
        assert not errors, errors
        browser.close()


def main():
    with tempfile.TemporaryDirectory() as tmp:
        with socket.socket() as sock:
            sock.bind(("127.0.0.1", 0))
            port = sock.getsockname()[1]
        url = f"http://127.0.0.1:{port}"
        env = dict(
            os.environ,
            DATABASE_URL="sqlite+aiosqlite:///" + (Path(tmp) / "smoke.db").as_posix(),
            SEED_PASSWORD="Demo-only-ChangeMe-123!",
        )

        def run(args):
            subprocess.run([sys.executable, *args], env=env, cwd=SERVER, check=True)

        run(["-m", "alembic", "upgrade", "head"])
        run(["prepare.py"])
        run(["prepare.py"])
        with subprocess.Popen(
            [sys.executable, "-m", "uvicorn", "stand:app", "--port", str(port)],
            cwd=SERVER,
            env=env,
        ) as server:
            try:
                for _ in range(100):
                    try:
                        with urllib.request.urlopen(
                            url + "/api/v1/health/ready", timeout=1
                        ):
                            break
                    except OSError:
                        time.sleep(0.1)
                check(url)
                check_operations(url)
            finally:
                server.terminate()
    print(
        "PASS: login, exam, offline sync, reload, two experts, publication, 7/28 points, room and audit."
    )


if __name__ == "__main__":
    main()

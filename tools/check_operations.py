"""Exercise room controls against the disposable server started by browser_smoke."""

import httpx


def check(url):
    base = url + "/api/v1"

    def login(name):
        response = httpx.post(
            base + "/auth/login",
            trust_env=False,
            json={"login": name, "password": "Demo-only-ChangeMe-123!"},
        )
        response.raise_for_status()
        return {"Authorization": "Bearer " + response.json()["access_token"]}

    admin, staff, student = (login(n) for n in ("admin", "organizer", "student"))

    def send(method, path, auth, expected=200, **kwargs):
        response = httpx.request(
            method, base + path, trust_env=False, headers=auth, **kwargs
        )
        assert response.status_code == expected, (
            method,
            path,
            response.status_code,
            response.text,
        )
        return response.json()

    send("GET", "/stand/accounts", student, 403)
    send(
        "POST",
        "/admin/users",
        admin,
        201,
        json={
            "login": "second",
            "password": "Example-run-Stand-12",
            "roles": ["STUDENT"],
        },
    )
    group = {
        "subject": "MATH",
        "minutes": 60,
        "room": "А-102",
        "participants": [
            {"login": "student", "seat": 1},
            {"login": "second", "seat": 2},
        ],
    }
    assert (
        send("POST", "/stand/group", admin, json={**group, "preview": True})["count"]
        == 2
    )
    before = len(send("GET", "/stand/room", staff))
    send(
        "POST",
        "/stand/group",
        admin,
        409,
        json={
            **group,
            "participants": [
                {"login": "student", "seat": 1},
                {"login": "second", "seat": 1},
            ],
            "preview": False,
        },
    )
    assert len(send("GET", "/stand/room", staff)) == before
    exam_id = send("POST", "/stand/group", admin, json={**group, "preview": False})[
        "examId"
    ]
    row = next(
        r for r in send("GET", "/stand/my-exams", student) if r["examId"] == exam_id
    )
    assign = row["assignmentId"]
    send("PUT", f"/stand/desks/{assign}", staff, 409, json={"seat": 2})
    send("PUT", f"/stand/desks/{assign}", staff, json={"seat": 3})
    old = next(
        r["code"] for r in send("GET", "/stand/rooms", staff) if r["name"] == "А-102"
    )
    new = send("POST", "/stand/rooms/А-102/code", staff)["code"]
    assert old != new
    start = f"/exams/{exam_id}/sessions"
    send("POST", start, {**student, "X-Room-Code": old}, 403)
    send("PUT", f"/stand/exams/{exam_id}/admission", staff, json={"available": False})
    send("POST", start, {**student, "X-Room-Code": new}, 409)
    send("PUT", f"/stand/exams/{exam_id}/admission", staff, json={"available": True})
    session = send("POST", start, {**student, "X-Room-Code": new}, 201)
    assert len(session["tasks"]) == 25
    task = session["tasks"][0]
    assert (
        task["body"]["images"]
        and "correctKey" not in task["body"]
        and "key" not in task
    )
    sid = session["id"]
    send(
        "PUT", "/stand/rooms/А-102/announcement", staff, json={"text": "Проверка связи"}
    )
    op = f"/stand/attempts/{sid}/intervention"
    send(
        "POST",
        op,
        staff,
        json={"action": "extend", "minutes": 5, "reason": "Замена рабочего места"},
    )
    clock = send("GET", f"/stand/sessions/{sid}/clock", student)
    assert (
        clock["remainingSeconds"] > 3800 and clock["announcement"] == "Проверка связи"
    )
    send(
        "POST",
        op,
        staff,
        json={"action": "finish", "reason": "Досрочное завершение по заявлению"},
    )
    assert send("GET", f"/sessions/{sid}", student)["status"] != "ACTIVE"
    print(
        "PASS: role checks, CSV allocation and rollback, seat transfer, rotated room code, admission, 25 math tasks, compensation, notice and staff submission."
    )

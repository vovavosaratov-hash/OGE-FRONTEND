"""Same-origin web stand and the views missing from the upstream server."""

import os
import secrets
from datetime import datetime, timedelta
from pathlib import Path
from typing import Annotated, Literal

from fastapi import Depends
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, Field
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.audit import record_audit
from app.auth import require_roles
from app.db import get_db, utcnow
from app.errors import not_found, conflict
from app.auth import aware_utc
from app.models.review import ResultVersion
from app.session import _finalize
from app.main import app
from events import router as events_router
from app.models.room import Room, Desk
from app.models.auth import Role, User, UserRole
from app.models.content import Exam, ExamAssignment, ExamVariant, ExamVariantTask
from app.models.session import Answer, ExamSession

Db = Annotated[AsyncSession, Depends(get_db)]
Student = Annotated[User, Depends(require_roles("STUDENT"))]
Staff = Annotated[User, Depends(require_roles("ADMIN", "ORGANIZER"))]
Admin = Annotated[User, Depends(require_roles("ADMIN"))]
app.state.stand = True
app.include_router(events_router)
os.environ["OGE_MANUAL_PUBLICATION"] = "1"
prefix = "/api/v1/stand"


def overview():
    return (
        select(
            Exam,
            ExamVariant.subject,
            User.login,
            ExamSession,
            Desk,
            select(func.count())
            .where(ExamVariantTask.variant_id == Exam.variant_id)
            .correlate(Exam)
            .scalar_subquery(),
            select(func.count())
            .where(Answer.session_id == ExamSession.id)
            .correlate(ExamSession)
            .scalar_subquery(),
        )
        .select_from(ExamAssignment)
        .join(Exam, Exam.id == ExamAssignment.exam_id)
        .join(ExamVariant, ExamVariant.id == Exam.variant_id)
        .join(User, User.id == ExamAssignment.student_id)
        .outerjoin(ExamSession, ExamSession.assignment_id == ExamAssignment.id)
        .outerjoin(Desk, Desk.assignment_id == ExamAssignment.id)
        .order_by(Exam.opens_at.desc(), User.login)
    )


async def rows(db, query):
    return [
        dict(
            examId=e.id,
            subject=sub,
            login=login,
            sessionId=s.id if s else None,
            status=s.status if s else "ASSIGNED",
            available=e.status == "SCHEDULED",
            assignmentId=desk.assignment_id if desk else None,
            room=desk.room if desk else None,
            seat=desk.seat if desk else None,
            zoom=desk.zoom if desk else 100,
            contrast=desk.contrast if desk else False,
            opensAt=aware_utc(e.opens_at),
            duration=e.duration_seconds,
            count=n,
            saved=saved,
        )
        for e, sub, login, s, desk, n, saved in await db.execute(query)
    ]


@app.get(prefix + "/my-exams")
async def my_exams(db: Db, user: Student):
    return await rows(db, overview().where(ExamAssignment.student_id == user.id))


@app.get(prefix + "/room")
async def room(db: Db, user: Staff):
    return await rows(db, overview())


class Gate(BaseModel):
    available: bool


@app.put(prefix + "/exams/{exam_id}/admission")
async def admission(exam_id: str, data: Gate, db: Db, user: Staff):
    exam = await db.get(Exam, exam_id, with_for_update=True)
    if not exam:
        raise not_found("Экзамен не найден")
    exam.status = "SCHEDULED" if data.available else "CLOSED"
    record_audit(
        db,
        "ADMISSION_CHANGED",
        "Exam",
        exam.id,
        actor_id=user.id,
        context={"available": data.available},
    )
    await db.commit()
    return {"available": data.available}


class Assignment(BaseModel):
    login: str = Field(min_length=1, max_length=255)
    subject: Literal["MATH", "PHYS"]
    minutes: int = Field(ge=1, le=300)
    room: str = Field(default="А-101", min_length=1, max_length=40)
    seat: int = Field(default=1, ge=1, le=150)
    zoom: int = Field(default=100, ge=100, le=200)
    contrast: bool = False
    startsAt: datetime | None = None


@app.post(prefix + "/assignments", status_code=201)
async def assign(data: Assignment, db: Db, user: Admin):
    return await create_group(data, [Seat(login=data.login, seat=data.seat)], db, user)


class Seat(BaseModel):
    login: str = Field(min_length=1, max_length=255)
    seat: int = Field(ge=1, le=150)


class Group(Assignment):
    login: str = ""
    participants: list[Seat] = Field(min_length=1, max_length=150)
    preview: bool = True


@app.post(prefix + "/group")
async def group(data: Group, db: Db, user: Admin):
    return await create_group(data, data.participants, db, user, preview=data.preview)


async def create_group(data, seats, db, user, preview=False):
    names = [s.login.strip().casefold() for s in seats]
    if len(set(names)) != len(names) or len({s.seat for s in seats}) != len(seats):
        raise conflict("DUPLICATE_SEAT", "В списке повторяется участник или место")
    students = {
        u.login: u
        for u in await db.scalars(
            select(User)
            .join(UserRole, UserRole.user_id == User.id)
            .join(Role, Role.id == UserRole.role_id)
            .where(User.login.in_(names), User.is_active.is_(True), Role.name == "STUDENT")
        )
    }
    missing = [name for name in names if name not in students]
    if missing:
        raise not_found("Не найдены активные участники: " + ", ".join(missing))
    template = await db.scalar(
        select(Exam)
        .join(ExamVariant)
        .where(ExamVariant.subject == data.subject)
        .order_by(Exam.opens_at.desc())
        .limit(1)
    )
    if template is None:
        raise not_found("Нет варианта по предмету")
    if data.startsAt and data.startsAt.tzinfo is None:
        raise conflict("TIMEZONE", "Укажите часовой пояс")
    if preview:
        return {"count": len(seats)}
    now = data.startsAt or utcnow()
    exam = Exam(
        variant_id=template.variant_id,
        scoring_rule_id=template.scoring_rule_id,
        opens_at=now,
        closes_at=now + timedelta(days=7),
        duration_seconds=data.minutes * 60,
        status="SCHEDULED",
    )
    db.add(exam)
    room = await db.get(Room, data.room)
    if not room:
        room = Room(name=data.room, code=f"{secrets.randbelow(1000000):06}", announcement="")
        db.add(room)
    await db.flush()
    for name, seat in zip(names, seats, strict=True):
        assignment = ExamAssignment(exam_id=exam.id, student_id=students[name].id)
        db.add(assignment)
        await db.flush()
        db.add(
            Desk(
                assignment_id=assignment.id,
                room=room.name,
                seat=seat.seat,
                zoom=data.zoom,
                contrast=data.contrast,
            )
        )
    record_audit(
        db, "EXAM_ASSIGNED", "Exam", exam.id, actor_id=user.id, context={"count": len(seats)}
    )
    await db.commit()
    return {"examId": exam.id, "count": len(seats)}


class Move(BaseModel):
    seat: int = Field(ge=1, le=150)


@app.put(prefix + "/desks/{assignment_id}")
async def move(assignment_id: str, data: Move, db: Db, user: Staff):
    assignment = await db.get(ExamAssignment, assignment_id)
    desk = await db.get(Desk, assignment_id)
    if not assignment or not desk:
        raise not_found("Место не найдено")
    await db.get(Exam, assignment.exam_id, with_for_update=True)
    occupied = await db.scalar(
        select(Desk.assignment_id)
        .join(ExamAssignment)
        .where(
            ExamAssignment.exam_id == assignment.exam_id,
            Desk.room == desk.room,
            Desk.seat == data.seat,
            Desk.assignment_id != assignment_id,
        )
    )
    if occupied:
        raise conflict("SEAT_TAKEN", "Место занято другим участником этого экзамена")
    desk.seat = data.seat
    record_audit(
        db,
        "DESK_CHANGED",
        "ExamAssignment",
        assignment_id,
        actor_id=user.id,
        context={"seat": data.seat},
    )
    await db.commit()
    return {"seat": data.seat}


@app.get(prefix + "/accounts")
async def accounts(db: Db, user: Admin):
    records = {}
    for u, role in await db.execute(
        select(User, Role.name)
        .join(UserRole, UserRole.user_id == User.id)
        .join(Role, Role.id == UserRole.role_id)
        .order_by(User.login, Role.name)
    ):
        item = records.setdefault(u.id, dict(id=u.id, login=u.login, active=u.is_active, roles=[]))
        item["roles"].append(role)
    return list(records.values())


@app.get(prefix + "/rooms")
async def list_rooms(db: Db, user: Staff):
    return [
        dict(name=r.name, code=r.code, announcement=r.announcement)
        for r in await db.scalars(select(Room).order_by(Room.name))
    ]


@app.post(prefix + "/rooms/{name}/code")
async def rotate_code(name: str, db: Db, user: Staff):
    room = await db.get(Room, name, with_for_update=True)
    if not room:
        raise not_found("Аудитория не найдена")
    room.code = f"{(int(room.code)+1+secrets.randbelow(999999))%1000000:06}"
    record_audit(db, "ROOM_CODE_CHANGED", "Room", name, actor_id=user.id)
    await db.commit()
    return {"code": room.code}


class Announcement(BaseModel):
    text: str = Field(max_length=500)


@app.put(prefix + "/rooms/{name}/announcement")
async def announce(name: str, data: Announcement, db: Db, user: Staff):
    room = await db.get(Room, name, with_for_update=True)
    if not room:
        raise not_found("Аудитория не найдена")
    room.announcement = data.text
    record_audit(db, "ROOM_ANNOUNCEMENT", "Room", name, actor_id=user.id)
    await db.commit()
    return {"text": data.text}


@app.get(prefix + "/publication")
async def publication(db: Db, user: Admin):
    query = (
        select(ResultVersion, User.login, ExamVariant.subject)
        .join(ExamSession, ExamSession.id == ResultVersion.session_id)
        .join(ExamAssignment, ExamAssignment.id == ExamSession.assignment_id)
        .join(User, User.id == ExamAssignment.student_id)
        .join(Exam, Exam.id == ExamAssignment.exam_id)
        .join(ExamVariant, ExamVariant.id == Exam.variant_id)
        .where(ResultVersion.published_at.is_(None))
        .order_by(ResultVersion.created_at)
    )
    return [
        dict(
            id=r.id,
            login=login,
            subject=subject,
            version=r.version,
            score=r.primary_score,
            maximum=r.max_score,
        )
        for r, login, subject in await db.execute(query)
    ]


@app.post(prefix + "/publication/{result_id}")
async def publish(result_id: str, db: Db, user: Admin):
    result = await db.get(ResultVersion, result_id, with_for_update=True)
    if result is None:
        raise not_found("Версия результата не найдена")
    if result.published_at is None:
        result.published_at = utcnow()
        record_audit(db, "RESULT_PUBLISHED", "ResultVersion", result.id, actor_id=user.id)
        await db.commit()
    return {"id": result_id}


class Intervention(BaseModel):
    action: Literal["extend", "finish"]
    minutes: int = Field(default=5, ge=1, le=60)
    reason: str = Field(min_length=3, max_length=255)


@app.post(prefix + "/attempts/{session_id}/intervention")
async def intervene(session_id: str, data: Intervention, db: Db, user: Staff):
    attempt = await db.get(ExamSession, session_id, with_for_update=True)
    if not attempt:
        raise not_found("Попытка не найдена")
    now = utcnow()
    if attempt.status != "ACTIVE" or aware_utc(attempt.deadline_at) <= now:
        raise conflict("SESSION_CLOSED", "Попытка уже закрыта")
    if data.action == "extend":
        attempt.deadline_at = aware_utc(attempt.deadline_at) + timedelta(minutes=data.minutes)
    else:
        await _finalize(db, attempt, expired=False, now=now)
    record_audit(
        db,
        "TIME_EXTENDED" if data.action == "extend" else "STAFF_SUBMITTED",
        "ExamSession",
        attempt.id,
        actor_id=user.id,
        context=data.model_dump(),
    )
    await db.commit()
    return {"status": attempt.status}


@app.get(prefix + "/sessions/{session_id}/clock")
async def clock(session_id: str, db: Db, user: Student):
    attempt = await db.scalar(
        select(ExamSession)
        .join(ExamAssignment)
        .where(ExamSession.id == session_id, ExamAssignment.student_id == user.id)
    )
    if not attempt:
        raise not_found("Попытка не найдена")
    announcement = await db.scalar(
        select(Room.announcement)
        .join(Desk, Desk.room == Room.name)
        .where(Desk.assignment_id == attempt.assignment_id)
    )
    return {
        "announcement": announcement or "",
        "status": attempt.status,
        "remainingSeconds": max(
            0, int((aware_utc(attempt.deadline_at) - utcnow()).total_seconds())
        ),
    }


@app.middleware("http")
async def web_headers(request, call_next):
    response = await call_next(request)
    response.headers["Referrer-Policy"] = "same-origin"
    response.headers["X-Content-Type-Options"] = "nosniff"
    response.headers["X-Frame-Options"] = "DENY"
    if request.url.path.startswith("/api/"):
        response.headers["Cache-Control"] = "no-store"
    elif request.url.path in {"/", "/index.html"}:
        response.headers["Cache-Control"] = "no-cache"
        response.headers["Content-Security-Policy"] = (
            "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; "
            "img-src 'self' data:; font-src 'self' data:; connect-src 'self'; object-src 'none'; frame-ancestors 'none'"
        )
    return response


dist = Path(__file__).resolve().parents[1] / "dist"
if dist.is_dir():
    app.mount("/", StaticFiles(directory=dist, html=True), name="frontend")

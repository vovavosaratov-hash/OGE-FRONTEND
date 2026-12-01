"""Notify authorized staff when their view needs a fresh REST snapshot."""

import asyncio
from urllib.parse import urlsplit

from fastapi import APIRouter, WebSocket, WebSocketDisconnect
from sqlalchemy import select

from app.auth import decode_access_token, get_current_user, role_names
from app.db import SessionLocal
from app.errors import ApiError
from app.models.auth import RefreshSession
from app.models.review import AuditEvent

router = APIRouter()
staff_roles = {"ADMIN", "ORGANIZER", "EXPERT", "SENIOR_EXPERT", "AUDITOR"}


@router.websocket("/api/v1/stand/events")
async def events(socket: WebSocket):
    origin = socket.headers.get("origin")
    if origin and urlsplit(origin).netloc != socket.headers.get("host"):
        await socket.close(code=1008)
        return
    await socket.accept()
    try:
        payload = await asyncio.wait_for(socket.receive_json(), timeout=8)
        if not isinstance(payload, dict) or not isinstance(payload.get("access_token"), str):
            await socket.close(code=1008)
            return
        token = payload["access_token"]
        previous = None
        while True:
            claims = decode_access_token(token)
            async with SessionLocal() as db:
                user = await get_current_user(claims, db)
                roles = await role_names(db, user.id)
                session = await db.get(RefreshSession, claims["sid"])
                if not roles.intersection(staff_roles) or not session or session.revoked_at:
                    await socket.close(code=1008)
                    return
                query = select(AuditEvent.id)
                if not roles.intersection({"ADMIN", "AUDITOR"}):
                    actions = (
                        {
                            "REVIEW_CLAIMED",
                            "SESSION_SUBMITTED",
                            "REVIEW_FINALIZED",
                            "DISPUTE_RESOLVED",
                        }
                        if roles.intersection({"EXPERT", "SENIOR_EXPERT"})
                        else {
                            "ANSWER_SAVED",
                            "SESSION_STARTED",
                            "SESSION_SUBMITTED",
                            "SESSION_EXPIRED",
                            "DESK_CHANGED",
                            "TIME_EXTENDED",
                            "EXAM_ASSIGNED",
                            "ADMISSION_CHANGED",
                            "PROCTOR_EVENT_RECORDED",
                        }
                    )
                    query = query.where(AuditEvent.action.in_(actions))
                event = await db.scalar(
                    query.order_by(AuditEvent.created_at.desc(), AuditEvent.id.desc()).limit(1)
                )
            if event and event != previous:
                previous = event
                await socket.send_json({"eventId": event, "type": "REFRESH"})
            try:
                msg = await asyncio.wait_for(socket.receive(), timeout=2)
                if msg["type"] == "websocket.disconnect":
                    return
            except TimeoutError:
                continue
    except (ApiError, TimeoutError, ValueError):
        await socket.close(code=1008)
    except WebSocketDisconnect:
        return
